import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { AppDatabaseState, MatchStatusCode } from '../types/exam';
import {
  formatScoreVN,
  MATCH_STATUS_LABELS,
  reconcileStudentsForTransfer,
} from '../utils/examEngine';
import { exportReconciliationIssuesExcel } from '../utils/excelService';

interface ReconciliationViewProps {
  db: AppDatabaseState;
  onSelectBatch: (batchId: string) => void;
  onSelectSubject: (subjectId: string) => void;
  onNavigate: (tab: string) => void;
}

export const ReconciliationView: React.FC<ReconciliationViewProps> = ({
  db,
  onSelectBatch,
  onSelectSubject,
  onNavigate,
}) => {
  const [statusFilter, setStatusFilter] = useState<'ALL' | MatchStatusCode>('ALL');
  const [roomFilter, setRoomFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const activeBatch = db.batches.find((b) => b.id === db.activeBatchId) || db.batches[0];
  const batchSubjects = db.subjects.filter((s) => s.batchId === db.activeBatchId);
  const activeSubject =
    batchSubjects.find((s) => s.id === db.activeSubjectId) || batchSubjects[0] || db.subjects[0];

  const scoreKey = activeBatch && activeSubject ? `${activeBatch.id}__${activeSubject.id}` : '';
  const currentScoresMap = useMemo(
    () => db.scoresByBatchSubject[scoreKey] || {},
    [db.scoresByBatchSubject, scoreKey]
  );

  const rooms = useMemo(
    () =>
      Array.from(new Set(db.roomStudents.map((s) => s.room)))
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b, 'vi', { numeric: true, sensitivity: 'base' })),
    [db.roomStudents]
  );

  const scopedRoomStudents = useMemo(
    () =>
      roomFilter === 'ALL'
        ? db.roomStudents
        : db.roomStudents.filter((s) => s.room === roomFilter),
    [db.roomStudents, roomFilter]
  );

  const reconciliationItems = useMemo(() => {
    if (!activeSubject) return [];
    return reconcileStudentsForTransfer({
      roomStudents: scopedRoomStudents,
      classStudents: db.classStudents,
      scoresMap: currentScoresMap,
      subjectId: activeSubject.id,
    });
  }, [scopedRoomStudents, db.classStudents, currentScoresMap, activeSubject]);

  // 7 chỉ số thống kê bắt buộc trước khi kết chuyển (Mục VII)
  const summaryMetrics = useMemo(() => {
    const totalRoomStudents = reconciliationItems.length;
    const totalScoredStudents = reconciliationItems.filter((i) => i.score !== null).length;
    const exactMatchedCount = reconciliationItems.filter(
      (i) => i.status === 'MATCHED' || i.status === 'SCORE_EXISTS' || i.status === 'NO_SCORE'
    ).length;
    const unmatchedCount = reconciliationItems.filter(
      (i) =>
        i.status === 'NOT_FOUND' ||
        i.status === 'WRONG_DOB' ||
        i.status === 'WRONG_GENDER' ||
        i.status === 'WRONG_CLASS' ||
        i.status === 'MISSING_DATA'
    ).length;
    const duplicateCount = reconciliationItems.filter((i) => i.status === 'DUPLICATE').length;
    const unscoredCount = reconciliationItems.filter((i) => i.score === null).length;
    const eligibleForTransferCount = reconciliationItems.filter((i) => i.canTransfer).length;

    const byStatus: Record<MatchStatusCode, number> = {
      MATCHED: 0,
      SCORE_EXISTS: 0,
      NO_SCORE: 0,
      NOT_FOUND: 0,
      WRONG_DOB: 0,
      WRONG_GENDER: 0,
      WRONG_CLASS: 0,
      DUPLICATE: 0,
      MISSING_DATA: 0,
    };
    for (const item of reconciliationItems) {
      byStatus[item.status] = (byStatus[item.status] || 0) + 1;
    }

    return {
      totalRoomStudents,
      totalScoredStudents,
      exactMatchedCount,
      unmatchedCount,
      duplicateCount,
      unscoredCount,
      eligibleForTransferCount,
      byStatus,
    };
  }, [reconciliationItems]);

  const displayedItems = useMemo(() => {
    const q = searchQuery.normalize('NFC').trim().toLowerCase();
    return reconciliationItems.filter((item) => {
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.roomStudent.sbd.toLowerCase().includes(q) ||
        item.roomStudent.fullName.normalize('NFC').toLowerCase().includes(q) ||
        item.roomStudent.className.toLowerCase().includes(q)
      );
    });
  }, [reconciliationItems, statusFilter, searchQuery]);

  if (db.roomStudents.length === 0 || db.classStudents.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
        <ShieldAlert className="w-10 h-10 text-amber-600 mx-auto" />
        <h2 className="text-lg font-bold text-slate-900">
          Cần đầy đủ cả 2 File dữ liệu để thực hiện Đối chiếu 4 Thông tin
        </h2>
        <p className="text-sm text-slate-600 max-w-lg mx-auto">
          Hiện tại hệ thống đang có <strong>{db.roomStudents.length}</strong> học sinh phòng thi và{' '}
          <strong>{db.classStudents.length}</strong> học sinh theo lớp. Vui lòng tải đủ cả 2 file tại mục Dữ liệu đầu vào.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('data-input')}
          className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
        >
          Đến mục Dữ liệu đầu vào
        </button>
      </div>
    );
  }

  const statusOrder: MatchStatusCode[] = [
    'MATCHED',
    'SCORE_EXISTS',
    'NO_SCORE',
    'NOT_FOUND',
    'WRONG_DOB',
    'WRONG_GENDER',
    'WRONG_CLASS',
    'DUPLICATE',
    'MISSING_DATA',
  ];

  return (
    <div className="space-y-6">
      {/* Header & Quy tắc 4 trường bắt buộc */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <span className="text-xs font-bold text-blue-700">
              KIỂM TRA ĐỐI CHIẾU NGHIÊM NGẶT TRƯỚC KHI KẾT CHUYỂN
            </span>
            <h1 className="text-xl font-bold text-slate-900 mt-0.5">
              Đối Chiếu 4 Thông Tin Học Sinh (Họ tên · Ngày sinh · Giới tính · Lớp)
            </h1>
            <p className="text-xs text-slate-600 mt-1">
              Chỉ tự động xác nhận đủ điều kiện kết chuyển khi cả 4 thông tin khớp tuyệt đối với duy nhất 1 học sinh trong danh sách lớp. Tuyệt đối không ghép theo thứ tự dòng hoặc chỉ theo họ tên/SBD.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                exportReconciliationIssuesExcel({
                  reconciliationItems,
                  subjectName: activeSubject?.name || 'Mon',
                  mode: 'MISMATCH_OR_DUPLICATE',
                })
              }
              className="px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-amber-700" />
              Xuất DS trùng / sai thông tin
            </button>
            <button
              type="button"
              onClick={() => onNavigate('transfer')}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              Xác nhận Kết chuyển ({summaryMetrics.eligibleForTransferCount} HS đủ ĐK)
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Bộ chọn Đợt thi, Môn thi, Phòng thi */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label htmlFor="rec-batch" className="block text-xs font-semibold text-slate-700 mb-1">
              Đợt thi
            </label>
            <select
              id="rec-batch"
              value={activeBatch?.id || ''}
              onChange={(e) => onSelectBatch(e.target.value)}
              className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-300 rounded-lg text-slate-900"
            >
              {db.batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="rec-subject" className="block text-xs font-semibold text-slate-700 mb-1">
              Môn thi đối chiếu
            </label>
            <select
              id="rec-subject"
              value={activeSubject?.id || ''}
              onChange={(e) => onSelectSubject(e.target.value)}
              className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-300 rounded-lg text-slate-900"
            >
              {batchSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  Môn {s.name} (Cột đích: {s.targetColumnName})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="rec-room" className="block text-xs font-semibold text-slate-700 mb-1">
              Phạm vi phòng thi
            </label>
            <select
              id="rec-room"
              value={roomFilter}
              onChange={(e) => setRoomFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-300 rounded-lg text-slate-900"
            >
              <option value="ALL">Toàn bộ các phòng thi ({db.roomStudents.length} HS)</option>
              {rooms.map((r) => (
                <option key={r} value={r}>
                  Phòng thi {r}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* 7 CHỈ SỐ THỐNG KÊ TRƯỚC KHI KẾT CHUYỂN (MỤC VII) */}
      <section className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] font-semibold text-slate-500">1. TỔNG HS PHÒNG THI</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {summaryMetrics.totalRoomStudents}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] font-semibold text-slate-500">2. ĐÃ NHẬP ĐIỂM</div>
          <div className="text-xl font-bold font-mono tabular-nums text-blue-700 mt-1">
            {summaryMetrics.totalScoredStudents}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] font-semibold text-slate-500">3. KHỚP CHÍNH XÁC</div>
          <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
            {summaryMetrics.exactMatchedCount}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] font-semibold text-slate-500">4. CHƯA KHỚP / SAI LỆCH</div>
          <div className="text-xl font-bold font-mono tabular-nums text-amber-700 mt-1">
            {summaryMetrics.unmatchedCount}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] font-semibold text-slate-500">5. TRÙNG THÔNG TIN</div>
          <div className="text-xl font-bold font-mono tabular-nums text-red-700 mt-1">
            {summaryMetrics.duplicateCount}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] font-semibold text-slate-500">6. CHƯA NHẬP ĐIỂM</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-700 mt-1">
            {summaryMetrics.unscoredCount}
          </div>
        </div>

        <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-3.5">
          <div className="text-[11px] font-bold text-emerald-900">7. ĐỦ ĐK KẾT CHUYỂN</div>
          <div className="text-xl font-bold font-mono tabular-nums text-emerald-800 mt-1">
            {summaryMetrics.eligibleForTransferCount}
          </div>
        </div>
      </section>

      {/* BỘ LỌC 9 TRẠNG THÁI & BẢNG ĐỐI CHIẾU CHI TIẾT */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setStatusFilter('ALL')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                statusFilter === 'ALL'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              Tất cả ({reconciliationItems.length})
            </button>
            {statusOrder.map((stCode) => {
              const count = summaryMetrics.byStatus[stCode] || 0;
              return (
                <button
                  key={stCode}
                  type="button"
                  onClick={() => setStatusFilter(stCode)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    statusFilter === stCode
                      ? 'bg-blue-700 text-white border-blue-700'
                      : count > 0
                      ? 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
                      : 'bg-slate-50 text-slate-400 border-slate-200'
                  }`}
                >
                  {MATCH_STATUS_LABELS[stCode]} ({count})
                </button>
              );
            })}
          </div>

          <div className="relative w-full lg:w-64 shrink-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm SBD, họ tên, lớp..."
              aria-label="Tìm kiếm trong bảng đối chiếu"
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-900"
            />
          </div>
        </div>

        {/* BẢNG KIỂM TRA ĐỐI CHIẾU: | STT | SBD | Họ tên | Ngày sinh | Giới tính | Lớp | Điểm | Kết quả | */}
        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
                <th className="py-2.5 px-3 w-12">STT</th>
                <th className="py-2.5 px-3 w-24">SBD</th>
                <th className="py-2.5 px-3">Họ tên</th>
                <th className="py-2.5 px-3 w-28">Ngày sinh</th>
                <th className="py-2.5 px-3 w-20">Giới tính</th>
                <th className="py-2.5 px-3 w-20">Lớp</th>
                <th className="py-2.5 px-3 w-24 text-right">Điểm</th>
                <th className="py-2.5 px-3">Kết quả đối chiếu 4 thông tin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {displayedItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-xs text-slate-500">
                    Không có học sinh nào thuộc trạng thái lọc này.
                  </td>
                </tr>
              ) : (
                displayedItems.map((item, idx) => {
                  const isOk = item.status === 'MATCHED';
                  const isOverwrite = item.status === 'SCORE_EXISTS';
                  const isNoScore = item.status === 'NO_SCORE';

                  return (
                    <tr
                      key={item.roomStudent.id}
                      className={`hover:bg-slate-50 ${
                        !isOk && !isOverwrite && !isNoScore ? 'bg-red-50/30' : ''
                      }`}
                    >
                      <td className="py-2.5 px-3 font-mono tabular-nums text-xs text-slate-500 whitespace-nowrap">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {item.roomStudent.sbd}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-900 whitespace-nowrap">
                        {item.roomStudent.fullName || <span className="text-red-600 italic">(Trống)</span>}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {item.roomStudent.dob || <span className="text-red-600 italic">(Trống)</span>}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                        {item.roomStudent.gender || <span className="text-red-600 italic">(Trống)</span>}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums font-medium text-slate-800 whitespace-nowrap">
                        {item.roomStudent.className || <span className="text-red-600 italic">(Trống)</span>}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold whitespace-nowrap">
                        {item.score !== null ? (
                          <span className="text-slate-900">{formatScoreVN(item.score)}</span>
                        ) : (
                          <span className="text-xs font-normal text-slate-400">Chưa nhập</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-xs">
                        <div className="flex items-start gap-1.5">
                          {isOk ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                          ) : isOverwrite ? (
                            <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                          ) : (
                            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                          )}
                          <div>
                            <span
                              className={`font-bold ${
                                isOk
                                  ? 'text-emerald-800'
                                  : isOverwrite
                                  ? 'text-blue-800'
                                  : isNoScore
                                  ? 'text-slate-700'
                                  : 'text-red-800'
                              }`}
                            >
                              {item.statusLabel}
                            </span>
                            <span className="text-slate-500 ml-1.5">— {item.statusReason}</span>
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

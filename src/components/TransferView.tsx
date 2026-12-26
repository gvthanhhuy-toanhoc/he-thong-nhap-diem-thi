import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  Eye,
  FileSpreadsheet,
  History,
  ShieldCheck,
} from 'lucide-react';
import {
  AppDatabaseState,
  ClassListStudent,
  TransferAuditLogEntry,
} from '../types/exam';
import {
  executeScoreTransfer,
  formatScoreVN,
  reconcileStudentsForTransfer,
} from '../utils/examEngine';
import { exportClassListWithTransferredScoresExcel } from '../utils/excelService';

interface TransferViewProps {
  db: AppDatabaseState;
  onSelectBatch: (batchId: string) => void;
  onSelectSubject: (subjectId: string) => void;
  onCommitTransfer: (params: {
    updatedClassStudents: ClassListStudent[];
    auditEntries: TransferAuditLogEntry[];
  }) => void;
  onNavigate: (tab: string) => void;
}

export const TransferView: React.FC<TransferViewProps> = ({
  db,
  onSelectBatch,
  onSelectSubject,
  onCommitTransfer,
  onNavigate,
}) => {
  const [transferScope, setTransferScope] = useState<
    'SINGLE_ROOM' | 'ALL_ROOMS' | 'ALL_SUBJECTS_IN_BATCH'
  >('ALL_ROOMS');
  const [selectedRoom, setSelectedRoom] = useState<string>('');
  const [allowOverwrite, setAllowOverwrite] = useState<boolean>(false);
  const [previewClassFilter, setPreviewClassFilter] = useState<string>('ALL');
  const [lastSuccessMessage, setLastSuccessMessage] = useState<string | null>(null);
  const [activeLogTab, setActiveLogTab] = useState<'TRANSFER_LOG' | 'EDIT_LOG'>('TRANSFER_LOG');

  const activeBatch = db.batches.find((b) => b.id === db.activeBatchId) || db.batches[0];
  const batchSubjects = db.subjects.filter((s) => s.batchId === db.activeBatchId);
  const activeSubject =
    batchSubjects.find((s) => s.id === db.activeSubjectId) || batchSubjects[0] || db.subjects[0];

  const rooms = useMemo(
    () =>
      Array.from(new Set(db.roomStudents.map((s) => s.room)))
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b, 'vi', { numeric: true, sensitivity: 'base' })),
    [db.roomStudents]
  );

  const classes = useMemo(
    () =>
      Array.from(new Set(db.classStudents.map((s) => s.className)))
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b, 'vi', { numeric: true, sensitivity: 'base' })),
    [db.classStudents]
  );

  const currentRoom = selectedRoom && rooms.includes(selectedRoom) ? selectedRoom : rooms[0] || '';

  // Danh sách học sinh phòng thi theo phạm vi đang chọn
  const scopedRoomStudents = useMemo(() => {
    if (transferScope === 'SINGLE_ROOM' && currentRoom) {
      return db.roomStudents.filter((s) => s.room === currentRoom);
    }
    return db.roomStudents;
  }, [db.roomStudents, transferScope, currentRoom]);

  // Các môn thi sẽ được thực hiện kết chuyển
  const targetSubjects = useMemo(() => {
    if (transferScope === 'ALL_SUBJECTS_IN_BATCH') {
      return batchSubjects;
    }
    return activeSubject ? [activeSubject] : [];
  }, [transferScope, batchSubjects, activeSubject]);

  // Mô phỏng kết quả kết chuyển (Preview) trước khi giáo viên bấm nút Xác nhận chính thức
  const simulation = useMemo(() => {
    let workingClassStudents = [...db.classStudents];
    let totalNewMatched = 0;
    let totalOverwriteCandidates = 0;
    let totalWillUpdate = 0;
    let totalUntransferred = 0;

    for (const subj of targetSubjects) {
      const scoreKey = activeBatch ? `${activeBatch.id}__${subj.id}` : '';
      const scoresMap = db.scoresByBatchSubject[scoreKey] || {};
      const recItems = reconcileStudentsForTransfer({
        roomStudents: scopedRoomStudents,
        classStudents: workingClassStudents,
        scoresMap,
        subjectId: subj.id,
      });

      const matchedNew = recItems.filter((i) => i.status === 'MATCHED' && i.canTransfer).length;
      const overwriteExist = recItems.filter(
        (i) => i.status === 'SCORE_EXISTS' && i.canTransfer
      ).length;

      totalNewMatched += matchedNew;
      totalOverwriteCandidates += overwriteExist;

      const execRes = executeScoreTransfer({
        classStudents: workingClassStudents,
        reconciliationItems: recItems,
        subjectId: subj.id,
        targetColumnName: subj.targetColumnName || `Điểm ${subj.name}`,
        allowOverwrite,
      });

      workingClassStudents = execRes.updatedClassStudents;
      totalWillUpdate += execRes.transferredCount;
      totalUntransferred += execRes.untransferredCount;
    }

    return {
      previewClassStudents: workingClassStudents,
      totalNewMatched,
      totalOverwriteCandidates,
      totalWillUpdate,
      totalUntransferred,
    };
  }, [
    db.classStudents,
    db.scoresByBatchSubject,
    scopedRoomStudents,
    targetSubjects,
    activeBatch,
    allowOverwrite,
  ]);

  // Thực thi kết chuyển chính thức và ghi Nhật ký
  const handleConfirmTransfer = () => {
    if (!activeBatch || targetSubjects.length === 0) return;

    let workingClassStudents = [...db.classStudents];
    const auditEntries: TransferAuditLogEntry[] = [];
    let grandTransferred = 0;
    let grandOverwritten = 0;

    for (const subj of targetSubjects) {
      const scoreKey = `${activeBatch.id}__${subj.id}`;
      const scoresMap = db.scoresByBatchSubject[scoreKey] || {};
      const recItems = reconcileStudentsForTransfer({
        roomStudents: scopedRoomStudents,
        classStudents: workingClassStudents,
        scoresMap,
        subjectId: subj.id,
      });

      const execRes = executeScoreTransfer({
        classStudents: workingClassStudents,
        reconciliationItems: recItems,
        subjectId: subj.id,
        targetColumnName: subj.targetColumnName || `Điểm ${subj.name}`,
        allowOverwrite,
      });

      workingClassStudents = execRes.updatedClassStudents;
      grandTransferred += execRes.transferredCount;
      grandOverwritten += execRes.overwrittenCount;

      const scopeDesc =
        transferScope === 'SINGLE_ROOM'
          ? `Phòng thi ${currentRoom} — Môn ${subj.name}`
          : transferScope === 'ALL_SUBJECTS_IN_BATCH'
          ? `Toàn bộ đợt thi (${activeBatch.name}) — Môn ${subj.name}`
          : `Toàn bộ ${rooms.length} phòng thi — Môn ${subj.name}`;

      auditEntries.push({
        id: `transfer_${Date.now()}_${subj.id}`,
        timestamp: new Date().toISOString(),
        batchId: activeBatch.id,
        batchName: activeBatch.name,
        subjectId: subj.id,
        subjectName: subj.name,
        scopeDescription: scopeDesc,
        roomsIncluded: transferScope === 'SINGLE_ROOM' ? [currentRoom] : rooms,
        transferredCount: execRes.transferredCount,
        overwrittenCount: execRes.overwrittenCount,
        untransferredCount: execRes.untransferredCount,
        verificationNeededCases: execRes.verificationNeededCases,
        overwrittenDetails: execRes.overwrittenDetails,
      });
    }

    onCommitTransfer({
      updatedClassStudents: workingClassStudents,
      auditEntries,
    });

    setLastSuccessMessage(
      `Đã kết chuyển thành công ${grandTransferred} lượt điểm học sinh (trong đó cập nhật thay thế ${grandOverwritten} điểm đã tồn tại) về đúng dòng trong Danh sách lớp.`
    );
  };

  const displayedPreviewStudents = useMemo(() => {
    const sorted = [...simulation.previewClassStudents].sort(
      (a, b) => a.originalRowIndex - b.originalRowIndex
    );
    if (previewClassFilter === 'ALL') return sorted;
    return sorted.filter((s) => s.className === previewClassFilter);
  }, [simulation.previewClassStudents, previewClassFilter]);

  if (db.roomStudents.length === 0 || db.classStudents.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
        <ArrowRightLeft className="w-10 h-10 text-slate-400 mx-auto" />
        <h2 className="text-lg font-bold text-slate-900">
          Chưa đủ dữ liệu Phòng thi và Danh sách lớp để kết chuyển
        </h2>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          Vui lòng tải đủ File 1 (Danh sách phòng thi) và File 2 (Danh sách học sinh theo lớp) trước khi thực hiện kết chuyển điểm.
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

  return (
    <div className="space-y-6">
      {/* Bảng cấu hình & xác nhận kết chuyển */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <span className="text-xs font-bold text-blue-700">
              KẾT CHUYỂN AN TOÀN TUYỆT ĐỐI · BẢO TOÀN 100% THỨ TỰ & CẤU TRÚC LỚP
            </span>
            <h1 className="text-xl font-bold text-slate-900 mt-0.5">
              Kết Chuyển Điểm Từ Phòng Thi Về Danh Sách Lớp
            </h1>
            <p className="text-xs text-slate-600 mt-1">
              Chỉ kết chuyển những học sinh đã khớp chính xác cả 4 trường thông tin (Họ tên, Ngày sinh, Giới tính, Lớp). Giữ nguyên thứ tự học sinh và toàn bộ thông tin gốc trong danh sách lớp.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                exportClassListWithTransferredScoresExcel({
                  classStudents: db.classStudents,
                  classRawHeaders: db.classRawHeaders,
                  subjects: batchSubjects,
                  subjectFilterId: activeSubject?.id,
                })
              }
              className="px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 text-blue-700" />
              Xuất Excel Danh sách lớp (Môn {activeSubject?.name})
            </button>
          </div>
        </div>

        {lastSuccessMessage && (
          <div className="p-4 bg-emerald-50 border border-emerald-300 rounded-xl flex items-center justify-between text-xs text-emerald-950">
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>{lastSuccessMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setLastSuccessMessage(null)}
              className="text-emerald-800 underline font-bold ml-4"
            >
              Đóng
            </button>
          </div>
        )}

        {/* Chọn chế độ kết chuyển: Từng phòng / Toàn bộ phòng / Toàn bộ đợt thi */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label htmlFor="trans-batch" className="block text-xs font-semibold text-slate-700 mb-1">
              1. Đợt thi
            </label>
            <select
              id="trans-batch"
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
            <label htmlFor="trans-scope" className="block text-xs font-semibold text-slate-700 mb-1">
              2. Hình thức kết chuyển
            </label>
            <select
              id="trans-scope"
              value={transferScope}
              onChange={(e) =>
                setTransferScope(
                  e.target.value as 'SINGLE_ROOM' | 'ALL_ROOMS' | 'ALL_SUBJECTS_IN_BATCH'
                )
              }
              className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-300 rounded-lg text-slate-900"
            >
              <option value="ALL_ROOMS">Toàn bộ các phòng thi (Theo môn đang chọn)</option>
              <option value="SINGLE_ROOM">Từng phòng thi riêng lẻ</option>
              <option value="ALL_SUBJECTS_IN_BATCH">
                Toàn bộ kết quả tất cả các môn của đợt thi
              </option>
            </select>
          </div>

          <div>
            {transferScope === 'SINGLE_ROOM' ? (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="trans-subj-single" className="block text-xs font-semibold text-slate-700 mb-1">
                    Môn thi
                  </label>
                  <select
                    id="trans-subj-single"
                    value={activeSubject?.id || ''}
                    onChange={(e) => onSelectSubject(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-semibold bg-slate-50 border border-slate-300 rounded-lg text-slate-900"
                  >
                    {batchSubjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="trans-room-single" className="block text-xs font-semibold text-slate-700 mb-1">
                    Phòng thi
                  </label>
                  <select
                    id="trans-room-single"
                    value={currentRoom}
                    onChange={(e) => setSelectedRoom(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-semibold bg-slate-50 border border-slate-300 rounded-lg text-slate-900"
                  >
                    {rooms.map((r) => (
                      <option key={r} value={r}>
                        Phòng {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : transferScope === 'ALL_ROOMS' ? (
              <div>
                <label htmlFor="trans-subj-all" className="block text-xs font-semibold text-slate-700 mb-1">
                  3. Chọn môn thi kết chuyển
                </label>
                <select
                  id="trans-subj-all"
                  value={activeSubject?.id || ''}
                  onChange={(e) => onSelectSubject(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-300 rounded-lg text-slate-900"
                >
                  {batchSubjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      Môn {s.name} → Ghi vào cột "{s.targetColumnName}"
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="h-full flex items-end pb-1">
                <span className="text-xs font-medium text-blue-800">
                  Kết chuyển đồng loạt {batchSubjects.length} môn: {batchSubjects.map((s) => s.name).join(', ')}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Cảnh báo nếu có học sinh đã tồn tại điểm trong danh sách lớp */}
        {simulation.totalOverwriteCandidates > 0 && (
          <div className="p-4 bg-amber-50 border border-amber-300 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs text-amber-950">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <strong className="font-bold">
                  Phát hiện {simulation.totalOverwriteCandidates} học sinh đã có điểm từ trước trong danh sách lớp!
                </strong>
                <p className="text-amber-900 mt-0.5">
                  Theo quy định an toàn dữ liệu, hệ thống không tự động ghi đè điểm cũ trừ khi bạn đánh dấu xác nhận cho phép thay thế điểm bên dưới.
                </p>
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs font-bold text-amber-950 bg-white px-3 py-2 rounded-lg border border-amber-300 shrink-0 cursor-pointer">
              <input
                type="checkbox"
                checked={allowOverwrite}
                onChange={(e) => setAllowOverwrite(e.target.checked)}
                className="rounded text-blue-700"
              />
              Xác nhận cho phép thay thế ({simulation.totalOverwriteCandidates} HS)
            </label>
          </div>
        )}

        {/* Khung xác nhận & nút thực thi kết chuyển */}
        <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1 text-xs">
            <div className="font-bold text-slate-900 text-sm flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-700" />
              Thông báo xác nhận trước khi kết chuyển:
            </div>
            <p className="text-slate-600">
              • Số học sinh khớp mới sẽ được ghi điểm:{' '}
              <strong className="font-mono tabular-nums text-emerald-700">
                {simulation.totalNewMatched}
              </strong>{' '}
              học sinh.
              {simulation.totalOverwriteCandidates > 0 && (
                <span>
                  {' '}
                  · Số học sinh đã có điểm cũ:{' '}
                  <strong className="font-mono tabular-nums text-amber-700">
                    {simulation.totalOverwriteCandidates}
                  </strong>{' '}
                  ({allowOverwrite ? 'Sẽ cập nhật ghi đè' : 'Giữ nguyên điểm cũ'}).
                </span>
              )}
            </p>
            <p className="text-slate-600">
              • Tổng số lượt điểm sẽ được cập nhật vào Danh sách lớp:{' '}
              <strong className="font-mono tabular-nums text-blue-700 text-sm">
                {simulation.totalWillUpdate}
              </strong>{' '}
              lượt điểm.
            </p>
          </div>

          <button
            type="button"
            disabled={simulation.totalWillUpdate === 0}
            onClick={handleConfirmTransfer}
            className={`px-5 py-2.5 rounded-lg text-xs font-bold flex items-center gap-2 transition-colors shrink-0 ${
              simulation.totalWillUpdate > 0
                ? 'bg-blue-700 hover:bg-blue-800 text-white cursor-pointer'
                : 'bg-slate-200 text-slate-500 cursor-not-allowed'
            }`}
          >
            <ArrowRightLeft className="w-4 h-4" />
            Xác nhận Kết chuyển ({simulation.totalWillUpdate} học sinh)
          </button>
        </div>
      </section>

      {/* XEM TRƯỚC KẾT QUẢ DANH SÁCH LỚP SAU KẾT CHUYỂN (CHỈ HIỂN THỊ CỘT ĐIỂM MÔN ĐÃ CHỌN) */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Eye className="w-4 h-4 text-blue-700" />
              Xem Trước Kết Quả Danh Sách Lớp Sau Kết Chuyển — Môn {activeSubject?.name}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Giữ nguyên 100% thứ tự dòng học sinh, Họ tên, Ngày sinh, Giới tính, Lớp và chỉ hiển thị duy nhất cột điểm môn đã chọn ({activeSubject?.targetColumnName || `Điểm ${activeSubject?.name}`}).
            </p>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="preview-class-filter" className="text-xs font-semibold text-slate-700">
              Lọc theo lớp:
            </label>
            <select
              id="preview-class-filter"
              value={previewClassFilter}
              onChange={(e) => setPreviewClassFilter(e.target.value)}
              className="px-3 py-1.5 text-xs font-semibold bg-slate-50 border border-slate-300 rounded-lg text-slate-900"
            >
              <option value="ALL">Tất cả các lớp ({db.classStudents.length} HS)</option>
              {classes.map((c) => (
                <option key={c} value={c}>
                  Lớp {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto max-h-96 border border-slate-200 rounded-lg">
          <table className="w-full text-left border-collapse text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700 sticky top-0">
              <tr>
                <th className="py-2.5 px-3 w-14">STT gốc</th>
                <th className="py-2.5 px-3">Mã HS</th>
                <th className="py-2.5 px-3">Họ và tên (Danh sách lớp)</th>
                <th className="py-2.5 px-3">Ngày sinh</th>
                <th className="py-2.5 px-3">Giới tính</th>
                <th className="py-2.5 px-3">Lớp</th>
                {activeSubject && (
                  <th className="py-2.5 px-3 text-right text-blue-800">
                    {activeSubject.targetColumnName || `Điểm ${activeSubject.name}`}
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {displayedPreviewStudents.map((st) => {
                const val = activeSubject ? st.subjectScores?.[activeSubject.id] : null;
                const committedVal = activeSubject
                  ? db.classStudents.find((c) => c.id === st.id)?.subjectScores?.[activeSubject.id]
                  : null;
                const isNewlySimulated =
                  val !== null && val !== undefined && val !== committedVal;

                return (
                  <tr key={st.id} className="hover:bg-slate-50">
                    <td className="py-2 px-3 font-mono tabular-nums text-xs text-slate-500">
                      {st.stt}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-xs text-slate-600">
                      {st.studentCode || '—'}
                    </td>
                    <td className="py-2 px-3 font-medium text-slate-900">{st.fullName}</td>
                    <td className="py-2 px-3 font-mono tabular-nums text-slate-700">{st.dob}</td>
                    <td className="py-2 px-3 text-slate-700">{st.gender}</td>
                    <td className="py-2 px-3 font-mono tabular-nums font-medium text-slate-800">
                      {st.className}
                    </td>
                    {activeSubject && (
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-bold">
                        {val !== null && val !== undefined && Number.isFinite(val) ? (
                          <span
                            className={
                              isNewlySimulated ? 'text-blue-700 underline' : 'text-emerald-800'
                            }
                          >
                            {formatScoreVN(val)}
                            {isNewlySimulated ? ' (mới)' : ''}
                          </span>
                        ) : (
                          <span className="text-xs font-normal text-slate-300">—</span>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* NHẬT KÝ KẾT CHUYỂN & NHẬT KÝ SỬA ĐIỂM (MỤC VIII & XI) */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-blue-700" />
            <h2 className="text-base font-bold text-slate-900">
              Nhật Ký Kết Chuyển Điểm & Lịch Sử Sửa / Thay Thế Điểm
            </h2>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveLogTab('TRANSFER_LOG')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                activeLogTab === 'TRANSFER_LOG'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Nhật ký kết chuyển ({db.transferLogs.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveLogTab('EDIT_LOG')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                activeLogTab === 'EDIT_LOG'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Nhật ký nhập / sửa điểm ({db.scoreEditLogs.length})
            </button>
          </div>
        </div>

        {activeLogTab === 'TRANSFER_LOG' ? (
          db.transferLogs.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">
              Chưa có lịch sử kết chuyển điểm nào được ghi nhận.
            </p>
          ) : (
            <div className="space-y-3 max-h-80 overflow-y-auto">
              {db.transferLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">{log.scopeDescription}</span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {new Date(log.timestamp).toLocaleString('vi-VN')}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono tabular-nums text-slate-700">
                    <span>
                      Đã kết chuyển: <strong className="text-emerald-700">{log.transferredCount}</strong>
                    </span>
                    <span>·</span>
                    <span>
                      Ghi đè điểm cũ: <strong className="text-blue-700">{log.overwrittenCount}</strong>
                    </span>
                    <span>·</span>
                    <span>
                      Chưa kết chuyển: <strong className="text-amber-700">{log.untransferredCount}</strong>
                    </span>
                    <span>·</span>
                    <span>
                      Cần xác minh: <strong>{log.verificationNeededCases.length}</strong>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : db.scoreEditLogs.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">
            Chưa có lịch sử sửa hoặc nhập điểm nào.
          </p>
        ) : (
          <div className="overflow-x-auto max-h-80 border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                <tr>
                  <th className="py-2 px-2.5">Thời gian</th>
                  <th className="py-2 px-2.5">Môn thi</th>
                  <th className="py-2 px-2.5">Phòng</th>
                  <th className="py-2 px-2.5">SBD</th>
                  <th className="py-2 px-2.5">Họ và tên</th>
                  <th className="py-2 px-2.5">Thao tác</th>
                  <th className="py-2 px-2.5 text-right">Điểm cũ → Điểm mới</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {db.scoreEditLogs.slice(0, 60).map((entry) => (
                  <tr key={entry.id}>
                    <td className="py-1.5 px-2.5 font-mono tabular-nums text-slate-500">
                      {new Date(entry.timestamp).toLocaleTimeString('vi-VN')}
                    </td>
                    <td className="py-1.5 px-2.5 font-medium">{entry.subjectName}</td>
                    <td className="py-1.5 px-2.5 font-mono tabular-nums">{entry.room}</td>
                    <td className="py-1.5 px-2.5 font-mono tabular-nums">{entry.sbd}</td>
                    <td className="py-1.5 px-2.5 font-medium text-slate-900">
                      {entry.studentName}
                    </td>
                    <td className="py-1.5 px-2.5">
                      {entry.action === 'NHAP_MOI'
                        ? 'Nhập mới'
                        : entry.action === 'SUA_DIEM'
                        ? 'Sửa điểm'
                        : 'Xóa điểm'}
                    </td>
                    <td className="py-1.5 px-2.5 text-right font-mono tabular-nums font-semibold">
                      {entry.oldScore !== null ? formatScoreVN(entry.oldScore) : 'Trống'} →{' '}
                      {entry.newScore !== null ? formatScoreVN(entry.newScore) : 'Trống'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};

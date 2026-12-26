import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  DatabaseBackup,
  Download,
  FileSpreadsheet,
  FlaskConical,
  Upload,
  AlertTriangle,
} from 'lucide-react';
import { AppDatabaseState } from '../types/exam';
import { reconcileStudentsForTransfer } from '../utils/examEngine';
import {
  exportClassListWithTransferredScoresExcel,
  exportReconciliationIssuesExcel,
  exportRoomScoresExcel,
  exportStatisticsExcel,
} from '../utils/excelService';
import { exportDatabaseBackupJson } from '../utils/storageService';
import { runAllTwelveSelfTests, SelfTestScenarioResult } from '../utils/selfTestRunner';

interface ReportsExportViewProps {
  db: AppDatabaseState;
  onSelectBatch: (batchId: string) => void;
  onSelectSubject: (subjectId: string) => void;
  onRestoreDatabase: (newState: AppDatabaseState) => void;
}

export const ReportsExportView: React.FC<ReportsExportViewProps> = ({
  db,
  onSelectBatch,
  onSelectSubject,
  onRestoreDatabase,
}) => {
  const [selectedRoomForReport, setSelectedRoomForReport] = useState<string>('');
  const [selectedClassForExport, setSelectedClassForExport] = useState<string>('');
  const [selectedSubjectForClassExport, setSelectedSubjectForClassExport] = useState<string>('ALL');

  const [restorePendingData, setRestorePendingData] = useState<AppDatabaseState | null>(null);
  const [restoreMessage, setRestoreMessage] = useState<string | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  const [testResults, setTestResults] = useState<SelfTestScenarioResult[] | null>(null);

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

  const classes = useMemo(
    () =>
      Array.from(new Set(db.classStudents.map((s) => s.className)))
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b, 'vi', { numeric: true, sensitivity: 'base' })),
    [db.classStudents]
  );

  const currentRoom =
    selectedRoomForReport && rooms.includes(selectedRoomForReport)
      ? selectedRoomForReport
      : rooms[0] || '';
  const currentClass =
    selectedClassForExport && classes.includes(selectedClassForExport)
      ? selectedClassForExport
      : classes[0] || '';

  const reconciliationItems = useMemo(() => {
    if (!activeSubject) return [];
    return reconcileStudentsForTransfer({
      roomStudents: db.roomStudents,
      classStudents: db.classStudents,
      scoresMap: currentScoresMap,
      subjectId: activeSubject.id,
    });
  }, [db.roomStudents, db.classStudents, currentScoresMap, activeSubject]);

  const handleBackupFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRestoreError(null);
    setRestoreMessage(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as AppDatabaseState;
      if (!parsed || !Array.isArray(parsed.batches) || !Array.isArray(parsed.subjects)) {
        setRestoreError('File sao lưu không đúng cấu trúc dữ liệu của hệ thống.');
        return;
      }
      setRestorePendingData(parsed);
    } catch {
      setRestoreError('Không thể đọc file sao lưu (.json). Vui lòng kiểm tra lại file.');
    }
  };

  const confirmRestore = () => {
    if (!restorePendingData) return;
    onRestoreDatabase(restorePendingData);
    setRestorePendingData(null);
    setRestoreMessage('Đã phục hồi toàn bộ dữ liệu kỳ thi, điểm thi và danh sách lớp thành công.');
  };

  const handleRunTwelveTests = () => {
    setTestResults(runAllTwelveSelfTests());
  };

  return (
    <div className="space-y-6">
      {/* Header & chọn Đợt thi / Môn thi xuất báo cáo */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Báo Cáo, Xuất File Excel (.xlsx) & Sao Lưu Phục Hồi Dữ Liệu
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Xuất đầy đủ 7 loại báo cáo Excel chuẩn nhà trường. File Danh sách lớp sau kết chuyển giữ nguyên 100% các cột, thứ tự học sinh và thông tin gốc.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div>
              <select
                aria-label="Chọn đợt thi xuất báo cáo"
                value={activeBatch?.id || ''}
                onChange={(e) => onSelectBatch(e.target.value)}
                className="px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-300 rounded-lg text-slate-900"
              >
                {db.batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <select
                aria-label="Chọn môn thi xuất báo cáo"
                value={activeSubject?.id || ''}
                onChange={(e) => onSelectSubject(e.target.value)}
                className="px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-300 rounded-lg text-slate-900"
              >
                {batchSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    Môn {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* MỤC ĐẶC BIỆT (BÁO CÁO SỐ 7): XUẤT DANH SÁCH LỚP ĐÃ ĐƯỢC BỔ SUNG ĐIỂM */}
        <div className="p-5 bg-blue-50/50 border border-blue-200 rounded-xl space-y-4">
          <div>
            <span className="text-xs font-bold text-blue-700">
              BÁO CÁO TRỌNG TÂM · CHỈ HIỂN THỊ CỘT ĐIỂM MÔN ĐÃ CHỌN ({activeSubject?.targetColumnName || `Điểm ${activeSubject?.name}`})
            </span>
            <h2 className="text-base font-bold text-slate-900 mt-0.5">
              7. Xuất File Danh Sách Lớp Đã Được Bổ Sung Điểm — Môn {activeSubject?.name} (.xlsx)
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Giữ nguyên thứ tự học sinh, họ tên, ngày sinh, giới tính, lớp và toàn bộ các cột thông tin gốc. Nội dung xuất điểm các lớp chỉ hiển thị duy nhất cột điểm môn đã chọn nhập điểm (<strong>{activeSubject?.targetColumnName || `Điểm ${activeSubject?.name}`}</strong>).
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
            {/* Xuất 1 file tổng hợp toàn trường (chỉ cột môn đã chọn) */}
            <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between space-y-3">
              <div>
                <div className="text-xs font-bold text-slate-900">
                  A. Xuất 1 File Excel Tổng hợp Toàn trường (Môn {activeSubject?.name})
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Bao gồm sheet Danh sách gốc toàn trường và các sheet từng lớp, chỉ hiển thị cột <strong>{activeSubject?.targetColumnName}</strong>.
                </p>
              </div>
              <button
                type="button"
                disabled={db.classStudents.length === 0}
                onClick={() =>
                  exportClassListWithTransferredScoresExcel({
                    classStudents: db.classStudents,
                    classRawHeaders: db.classRawHeaders,
                    subjects: batchSubjects,
                    subjectFilterId: activeSubject?.id,
                  })
                }
                className="w-full py-2 px-3 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-200 disabled:text-slate-400 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                Tải Excel Toàn trường — Môn {activeSubject?.name}
              </button>
            </div>

            {/* Xuất file Excel riêng từng lớp (chỉ cột môn đã chọn) */}
            <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between space-y-3">
              <div>
                <div className="text-xs font-bold text-slate-900">
                  B. Xuất File Excel Riêng Từng Lớp (Môn {activeSubject?.name})
                </div>
                <select
                  aria-label="Chọn lớp cần xuất Excel"
                  value={currentClass}
                  onChange={(e) => setSelectedClassForExport(e.target.value)}
                  className="mt-2 w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded text-slate-900 font-semibold"
                >
                  {classes.length === 0 ? (
                    <option value="">Chưa có lớp</option>
                  ) : (
                    classes.map((c) => (
                      <option key={c} value={c}>
                        Lớp {c} (Cột {activeSubject?.targetColumnName})
                      </option>
                    ))
                  )}
                </select>
              </div>
              <button
                type="button"
                disabled={!currentClass || db.classStudents.length === 0}
                onClick={() =>
                  exportClassListWithTransferredScoresExcel({
                    classStudents: db.classStudents,
                    classRawHeaders: db.classRawHeaders,
                    subjects: batchSubjects,
                    classFilter: currentClass,
                    subjectFilterId: activeSubject?.id,
                  })
                }
                className="w-full py-2 px-3 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 disabled:opacity-50 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4 text-blue-700" />
                Tải Excel Lớp {currentClass || '...'} — Môn {activeSubject?.name}
              </button>
            </div>

            {/* Đổi môn và xuất file Excel riêng từng môn thi */}
            <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between space-y-3">
              <div>
                <div className="text-xs font-bold text-slate-900">
                  C. Chọn Môn & Xuất Điểm Các Lớp Theo Môn
                </div>
                <select
                  aria-label="Chọn môn cần xuất trong danh sách lớp"
                  value={activeSubject?.id || ''}
                  onChange={(e) => {
                    setSelectedSubjectForClassExport(e.target.value);
                    onSelectSubject(e.target.value);
                  }}
                  className="mt-2 w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded text-slate-900 font-semibold"
                >
                  {batchSubjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      Chỉ xuất cột: {s.targetColumnName} ({s.name})
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                disabled={db.classStudents.length === 0}
                onClick={() =>
                  exportClassListWithTransferredScoresExcel({
                    classStudents: db.classStudents,
                    classRawHeaders: db.classRawHeaders,
                    subjects: batchSubjects,
                    subjectFilterId: activeSubject?.id,
                  })
                }
                className="w-full py-2 px-3 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 disabled:opacity-50 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4 text-blue-700" />
                Tải Excel DS Lớp ({activeSubject?.targetColumnName})
              </button>
            </div>
          </div>
        </div>

        {/* 6 LOẠI BÁO CÁO EXCEL CÒN LẠI THEO MỤC IX */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
          {/* 1. Danh sách điểm từng phòng thi */}
          <div className="border border-slate-200 rounded-xl p-4 flex flex-col justify-between space-y-3">
            <div>
              <div className="text-xs font-bold text-slate-900">
                1. Danh sách điểm từng phòng thi
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Xuất bảng điểm chi tiết của một phòng thi đang chọn (môn {activeSubject?.name}).
              </p>
              <select
                aria-label="Chọn phòng thi cần xuất báo cáo 1"
                value={currentRoom}
                onChange={(e) => setSelectedRoomForReport(e.target.value)}
                className="mt-2 w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded text-slate-900 font-semibold"
              >
                {rooms.length === 0 ? (
                  <option value="">Chưa có phòng thi</option>
                ) : (
                  rooms.map((r) => (
                    <option key={r} value={r}>
                      Phòng thi {r}
                    </option>
                  ))
                )}
              </select>
            </div>
            <button
              type="button"
              disabled={!currentRoom || db.roomStudents.length === 0}
              onClick={() =>
                exportRoomScoresExcel({
                  roomStudents: db.roomStudents,
                  scoresMap: currentScoresMap,
                  subjectName: activeSubject?.name || 'Mon',
                  batchName: activeBatch?.name || 'DotThi',
                  roomFilter: currentRoom,
                })
              }
              className="w-full py-2 px-3 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 disabled:opacity-50 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-blue-700" />
              Xuất điểm Phòng {currentRoom || '...'}
            </button>
          </div>

          {/* 2. Danh sách điểm toàn bộ phòng thi */}
          <div className="border border-slate-200 rounded-xl p-4 flex flex-col justify-between space-y-3">
            <div>
              <div className="text-xs font-bold text-slate-900">
                2. Danh sách điểm toàn bộ phòng thi
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Xuất 1 file Excel gồm sheet tổng hợp tất cả phòng thi và các sheet riêng cho từng phòng.
              </p>
            </div>
            <button
              type="button"
              disabled={db.roomStudents.length === 0}
              onClick={() =>
                exportRoomScoresExcel({
                  roomStudents: db.roomStudents,
                  scoresMap: currentScoresMap,
                  subjectName: activeSubject?.name || 'Mon',
                  batchName: activeBatch?.name || 'DotThi',
                })
              }
              className="w-full py-2 px-3 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 disabled:opacity-50 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-blue-700" />
              Xuất điểm toàn bộ phòng thi
            </button>
          </div>

          {/* 3. Bảng thống kê phân loại điểm từng phòng */}
          <div className="border border-slate-200 rounded-xl p-4 flex flex-col justify-between space-y-3">
            <div>
              <div className="text-xs font-bold text-slate-900">
                3. Bảng thống kê phân loại điểm từng phòng
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Thống kê 6 khoảng điểm, tỷ lệ %, điểm TB, cao nhất, thấp nhất theo từng phòng thi.
              </p>
            </div>
            <button
              type="button"
              disabled={db.roomStudents.length === 0}
              onClick={() =>
                exportStatisticsExcel({
                  roomStudents: db.roomStudents,
                  scoresMap: currentScoresMap,
                  subjectName: activeSubject?.name || 'Mon',
                  batchName: activeBatch?.name || 'DotThi',
                  mode: 'BY_ROOM',
                })
              }
              className="w-full py-2 px-3 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 disabled:opacity-50 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-blue-700" />
              Xuất thống kê từng phòng
            </button>
          </div>

          {/* 4. Bảng thống kê phân loại điểm toàn trường */}
          <div className="border border-slate-200 rounded-xl p-4 flex flex-col justify-between space-y-3">
            <div>
              <div className="text-xs font-bold text-slate-900">
                4. Bảng thống kê phân loại điểm toàn trường
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Tổng hợp phân loại 6 khoảng điểm toàn trường và theo từng khối/lớp.
              </p>
            </div>
            <button
              type="button"
              disabled={db.roomStudents.length === 0}
              onClick={() =>
                exportStatisticsExcel({
                  roomStudents: db.roomStudents,
                  scoresMap: currentScoresMap,
                  subjectName: activeSubject?.name || 'Mon',
                  batchName: activeBatch?.name || 'DotThi',
                  mode: 'WHOLE_SCHOOL',
                })
              }
              className="w-full py-2 px-3 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 disabled:opacity-50 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-blue-700" />
              Xuất thống kê toàn trường
            </button>
          </div>

          {/* 5. Danh sách học sinh chưa kết chuyển */}
          <div className="border border-slate-200 rounded-xl p-4 flex flex-col justify-between space-y-3">
            <div>
              <div className="text-xs font-bold text-slate-900">
                5. Danh sách học sinh chưa kết chuyển
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Bao gồm các học sinh chưa nhập điểm hoặc chưa đủ điều kiện đối chiếu 4 thông tin.
              </p>
            </div>
            <button
              type="button"
              disabled={db.roomStudents.length === 0}
              onClick={() =>
                exportReconciliationIssuesExcel({
                  reconciliationItems,
                  subjectName: activeSubject?.name || 'Mon',
                  mode: 'UNTRANSFERRED',
                })
              }
              className="w-full py-2 px-3 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 disabled:opacity-50 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-amber-700" />
              Xuất DS chưa kết chuyển
            </button>
          </div>

          {/* 6. Danh sách học sinh bị trùng hoặc sai thông tin */}
          <div className="border border-slate-200 rounded-xl p-4 flex flex-col justify-between space-y-3">
            <div>
              <div className="text-xs font-bold text-slate-900">
                6. Danh sách HS bị trùng hoặc sai thông tin
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Liệt kê chi tiết các trường hợp sai ngày sinh, sai giới tính, sai lớp, thiếu dữ liệu hoặc trùng 4 trường.
              </p>
            </div>
            <button
              type="button"
              disabled={db.roomStudents.length === 0}
              onClick={() =>
                exportReconciliationIssuesExcel({
                  reconciliationItems,
                  subjectName: activeSubject?.name || 'Mon',
                  mode: 'MISMATCH_OR_DUPLICATE',
                })
              }
              className="w-full py-2 px-3 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 disabled:opacity-50 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-red-700" />
              Xuất DS trùng / sai thông tin
            </button>
          </div>
        </div>
      </section>

      {/* SAO LƯU & PHỤC HỒI DỮ LIỆU AN TOÀN (MỤC I.8, I.9, XI) */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <DatabaseBackup className="w-5 h-5 text-blue-700" />
          <h2 className="text-base font-bold text-slate-900">
            Sao Lưu và Phục Hồi Toàn Bộ Dữ Liệu Hệ Thống
          </h2>
        </div>
        <p className="text-xs text-slate-600">
          Dữ liệu học sinh và điểm thi chỉ được xử lý trên máy tính của người sử dụng, tự động lưu trên trình duyệt và có thể xuất ra file sao lưu dự phòng bất kỳ lúc nào.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-bold text-slate-900">Tải file Sao lưu toàn bộ (.json)</div>
              <p className="text-xs text-slate-500 mt-0.5">
                Lưu trữ toàn bộ danh sách phòng thi, danh sách lớp, điểm các môn và nhật ký kết chuyển.
              </p>
            </div>
            <button
              type="button"
              onClick={() => exportDatabaseBackupJson(db)}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg shrink-0 flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Sao lưu dữ liệu
            </button>
          </div>

          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-bold text-slate-900">Phục hồi từ file Sao lưu (.json)</div>
              <p className="text-xs text-slate-500 mt-0.5">
                Khôi phục lại trạng thái làm việc từ file sao lưu đã tải về trước đó.
              </p>
            </div>
            <label className="px-4 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg shrink-0 flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-blue-700" />
              Chọn file phục hồi
              <input
                type="file"
                accept=".json"
                onChange={handleBackupFileSelect}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        {restorePendingData && (
          <div className="p-4 bg-amber-50 border border-amber-300 rounded-xl space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-950">
              <AlertTriangle className="w-4 h-4 text-amber-700" />
              Cảnh báo xác nhận trước khi phục hồi ghi đè dữ liệu hiện tại
            </div>
            <p className="text-xs text-amber-900">
              File sao lưu chứa <strong>{restorePendingData.roomStudents?.length || 0}</strong> học sinh phòng thi và{' '}
              <strong>{restorePendingData.classStudents?.length || 0}</strong> học sinh theo lớp. Bạn có chắc chắn muốn phục hồi không?
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={confirmRestore}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-amber-800 hover:bg-amber-900 rounded-lg cursor-pointer"
              >
                Xác nhận phục hồi
              </button>
              <button
                type="button"
                onClick={() => setRestorePendingData(null)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer"
              >
                Hủy
              </button>
            </div>
          </div>
        )}

        {restoreMessage && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
            <span>{restoreMessage}</span>
          </div>
        )}

        {restoreError && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 font-semibold">
            {restoreError}
          </div>
        )}
      </section>

      {/* BỘ KIỂM THỬ TỰ ĐỘNG 12 KỊCH BẢN BẮT BUỘC (MỤC XII) */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <FlaskConical className="w-5 h-5 text-blue-700" />
              <h2 className="text-base font-bold text-slate-900">
                Kiểm Thử Tự Động 12 Trường Hợp Thực Tế (Theo Mục XII)
              </h2>
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              Chạy kiểm thử độc lập bộ thuật toán đối chiếu 4 trường, xử lý trùng họ tên, lệch ngày sinh/giới tính/lớp, điểm thập phân và kết chuyển nhiều phòng thi (không ảnh hưởng đến dữ liệu thực tế của bạn).
            </p>
          </div>
          <button
            type="button"
            onClick={handleRunTwelveTests}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg shrink-0 cursor-pointer"
          >
            Chạy kiểm thử 12 kịch bản
          </button>
        </div>

        {testResults && (
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold">
                <tr>
                  <th className="py-2 px-3 w-12">Mã</th>
                  <th className="py-2 px-3">Kịch bản kiểm thử (Mục XII)</th>
                  <th className="py-2 px-3">Kết quả thực tế</th>
                  <th className="py-2 px-3 w-28 text-center">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {testResults.map((tr) => (
                  <tr key={tr.id} className="hover:bg-slate-50">
                    <td className="py-2 px-3 font-mono tabular-nums font-bold text-slate-600">
                      #{tr.id}
                    </td>
                    <td className="py-2 px-3">
                      <div className="font-semibold text-slate-900">{tr.title}</div>
                      <div className="text-slate-500 mt-0.5">{tr.description}</div>
                    </td>
                    <td className="py-2 px-3 font-mono text-slate-700">{tr.actualSummary}</td>
                    <td className="py-2 px-3 text-center">
                      {tr.passed ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5" /> ĐẠT 100%
                        </span>
                      ) : (
                        <span className="text-red-700 font-bold">LỖI</span>
                      )}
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

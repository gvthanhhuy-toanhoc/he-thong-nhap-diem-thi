import React, { useState } from 'react';
import {
  BookOpen,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  FileSpreadsheet,
  FolderKanban,
  Lock,
  Plus,
  ShieldCheck,
  Users,
  ArrowRight,
  GraduationCap,
} from 'lucide-react';
import { AppDatabaseState, ExamBatch, ExamSubject } from '../types/exam';
import { calculateScoreStatistics, formatScoreVN, reconcileStudentsForTransfer } from '../utils/examEngine';

interface HomeViewProps {
  db: AppDatabaseState;
  onNavigate: (tab: string) => void;
  onSelectBatch: (batchId: string) => void;
  onSelectSubject: (subjectId: string) => void;
  onAddBatch: (batch: ExamBatch) => void;
  onAddSubject: (subject: ExamSubject) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  db,
  onNavigate,
  onSelectBatch,
  onSelectSubject,
  onAddBatch,
  onAddSubject,
}) => {
  const [showAddBatch, setShowAddBatch] = useState(false);
  const [newBatchName, setNewBatchName] = useState('');
  const [newBatchYear, setNewBatchYear] = useState('2026 - 2027');
  const [newBatchSemester, setNewBatchSemester] = useState('Học kỳ I');

  const [showAddSubject, setShowAddSubject] = useState(false);
  const [newSubjectName, setNewSubjectName] = useState('');
  const [newSubjectCode, setNewSubjectCode] = useState('');
  const [newSubjectColumn, setNewSubjectColumn] = useState('');

  const activeBatch = db.batches.find((b) => b.id === db.activeBatchId) || db.batches[0];
  const batchSubjects = db.subjects.filter((s) => s.batchId === db.activeBatchId);
  const activeSubject =
    batchSubjects.find((s) => s.id === db.activeSubjectId) || batchSubjects[0] || db.subjects[0];

  const scoreKey = activeBatch && activeSubject ? `${activeBatch.id}__${activeSubject.id}` : '';
  const currentScoresMap = db.scoresByBatchSubject[scoreKey] || {};

  const rooms = Array.from(new Set(db.roomStudents.map((s) => s.room)))
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, 'vi', { numeric: true, sensitivity: 'base' }));
  const classesInClassList = Array.from(new Set(db.classStudents.map((s) => s.className)))
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, 'vi', { numeric: true, sensitivity: 'base' }));
  const classesInRoomList = Array.from(new Set(db.roomStudents.map((s) => s.className)))
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, 'vi', { numeric: true, sensitivity: 'base' }));
  const totalClasses =
    classesInClassList.length > 0 ? classesInClassList.length : classesInRoomList.length;

  const stats = calculateScoreStatistics(
    db.roomStudents.map((s) => currentScoresMap[s.id] ?? null)
  );
  const progressPercent =
    stats.totalStudents > 0 ? Math.round((stats.scoredCount / stats.totalStudents) * 100) : 0;

  const reconciliation =
    db.roomStudents.length > 0 && db.classStudents.length > 0 && activeSubject
      ? reconcileStudentsForTransfer({
          roomStudents: db.roomStudents,
          classStudents: db.classStudents,
          scoresMap: currentScoresMap,
          subjectId: activeSubject.id,
        })
      : [];

  const matchedReadyCount = reconciliation.filter((r) => r.canTransfer).length;
  const mismatchCount = reconciliation.filter(
    (r) =>
      r.status !== 'MATCHED' &&
      r.status !== 'SCORE_EXISTS' &&
      r.status !== 'NO_SCORE'
  ).length;

  const handleCreateBatch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBatchName.trim()) return;
    const id = `batch_${Date.now()}`;
    onAddBatch({
      id,
      name: newBatchName.trim(),
      schoolYear: newBatchYear.trim() || '2026 - 2027',
      semester: newBatchSemester.trim() || 'Học kỳ I',
      createdAt: new Date().toISOString(),
    });
    setNewBatchName('');
    setShowAddBatch(false);
  };

  const handleCreateSubject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubjectName.trim() || !activeBatch) return;
    const cleanName = newSubjectName.trim();
    const code =
      newSubjectCode.trim().toUpperCase() ||
      cleanName
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9]/g, '')
        .toUpperCase()
        .slice(0, 8);
    const colName = newSubjectColumn.trim() || `Điểm ${cleanName}`;
    onAddSubject({
      id: `subj_${Date.now()}`,
      batchId: activeBatch.id,
      name: cleanName,
      code,
      targetColumnName: colName,
      minScore: 0,
      maxScore: 10,
    });
    setNewSubjectName('');
    setNewSubjectCode('');
    setNewSubjectColumn('');
    setShowAddSubject(false);
  };

  return (
    <div className="space-y-6">
      {/* Banner thông tin kỳ thi & chọn Đợt thi / Môn thi làm việc */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <p className="text-xs font-medium text-blue-700 tracking-wide">
              PHẦN MỀM QUẢN LÝ KHẢO THÍ TRƯỜNG THCS · XỬ LÝ CỤC BỘ AN TOÀN 100%
            </p>
            <h1 className="text-2xl font-bold text-slate-900 mt-1">
              Tổng quan Kỳ thi, Tiến độ Nhập điểm & Kết chuyển Danh sách Lớp
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Đối chiếu nghiêm ngặt 4 thông tin bắt buộc (Họ và tên · Ngày tháng năm sinh · Giới tính · Lớp) trước khi kết chuyển điểm.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('data-input')}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Tải file Excel đầu vào
            </button>
            <button
              type="button"
              onClick={() => onNavigate('score-entry')}
              className="px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              Vào bảng nhập điểm
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Bộ chọn Đợt thi và Môn thi đang làm việc */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-5">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="home-batch-select"
                className="text-xs font-semibold text-slate-700 flex items-center gap-1.5"
              >
                <FolderKanban className="w-4 h-4 text-blue-700" />
                Đợt thi / Kỳ kiểm tra đang chọn
              </label>
              <button
                type="button"
                onClick={() => setShowAddBatch(!showAddBatch)}
                className="text-xs font-medium text-blue-700 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Thêm đợt thi mới
              </button>
            </div>
            <select
              id="home-batch-select"
              value={activeBatch?.id || ''}
              onChange={(e) => onSelectBatch(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {db.batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.semester} · Năm học {b.schoolYear})
                </option>
              ))}
            </select>

            {showAddBatch && (
              <form
                onSubmit={handleCreateBatch}
                className="mt-3 p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5"
              >
                <div className="text-xs font-semibold text-slate-800">Tạo đợt thi mới</div>
                <input
                  type="text"
                  placeholder="Tên đợt thi (VD: Khảo sát chất lượng lớp 9)"
                  value={newBatchName}
                  onChange={(e) => setNewBatchName(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
                  required
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Năm học (VD: 2026 - 2027)"
                    value={newBatchYear}
                    onChange={(e) => setNewBatchYear(e.target.value)}
                    className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
                  />
                  <input
                    type="text"
                    placeholder="Học kỳ"
                    value={newBatchSemester}
                    onChange={(e) => setNewBatchSemester(e.target.value)}
                    className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddBatch(false)}
                    className="px-2.5 py-1 text-xs text-slate-600 hover:text-slate-900"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    className="px-3 py-1 text-xs font-semibold text-white bg-blue-700 rounded hover:bg-blue-800"
                  >
                    Lưu đợt thi
                  </button>
                </div>
              </form>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="home-subject-select"
                className="text-xs font-semibold text-slate-700 flex items-center gap-1.5"
              >
                <BookOpen className="w-4 h-4 text-blue-700" />
                Môn thi đang làm việc (Lưu điểm độc lập từng môn)
              </label>
              <button
                type="button"
                onClick={() => setShowAddSubject(!showAddSubject)}
                className="text-xs font-medium text-blue-700 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Thêm môn thi
              </button>
            </div>
            <select
              id="home-subject-select"
              value={activeSubject?.id || ''}
              onChange={(e) => onSelectSubject(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {batchSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  Môn {s.name} — Cột kết chuyển: "{s.targetColumnName}" (Thang {s.minScore}–{s.maxScore})
                </option>
              ))}
            </select>

            {showAddSubject && (
              <form
                onSubmit={handleCreateSubject}
                className="mt-3 p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5"
              >
                <div className="text-xs font-semibold text-slate-800">
                  Thêm môn thi cho đợt "{activeBatch?.name}"
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    placeholder="Tên môn (VD: Tin học)"
                    value={newSubjectName}
                    onChange={(e) => setNewSubjectName(e.target.value)}
                    className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
                    required
                  />
                  <input
                    type="text"
                    placeholder="Mã môn (VD: TIN)"
                    value={newSubjectCode}
                    onChange={(e) => setNewSubjectCode(e.target.value)}
                    className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
                  />
                  <input
                    type="text"
                    placeholder="Cột ghi lớp (VD: Điểm Tin)"
                    value={newSubjectColumn}
                    onChange={(e) => setNewSubjectColumn(e.target.value)}
                    className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddSubject(false)}
                    className="px-2.5 py-1 text-xs text-slate-600 hover:text-slate-900"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    className="px-3 py-1 text-xs font-semibold text-white bg-blue-700 rounded hover:bg-blue-800"
                  >
                    Lưu môn thi
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </section>

      {/* Lưới 4 chỉ số tổng quan cốt lõi */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>TỔNG SỐ PHÒNG THI</span>
            <Building2 className="w-4 h-4 text-blue-700" />
          </div>
          <div className="text-3xl font-bold text-slate-900 font-mono tabular-nums mt-2">
            {rooms.length}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {db.roomFileName ? `Nguồn: ${db.roomFileName}` : 'Chưa tải file danh sách phòng thi'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>HỌC SINH PHÒNG THI / THEO LỚP</span>
            <Users className="w-4 h-4 text-blue-700" />
          </div>
          <div className="text-3xl font-bold text-slate-900 font-mono tabular-nums mt-2">
            {db.roomStudents.length}{' '}
            <span className="text-lg font-normal text-slate-400">/ {db.classStudents.length}</span>
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Tổng số lớp nhận diện: <strong className="font-mono tabular-nums text-slate-700">{totalClasses}</strong> lớp
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>TIẾN ĐỘ NHẬP ĐIỂM ({activeSubject?.name.toUpperCase()})</span>
            <ClipboardCheck className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="text-3xl font-bold text-slate-900 font-mono tabular-nums mt-2">
            {stats.scoredCount}
            <span className="text-lg font-normal text-slate-400">/{stats.totalStudents}</span>
            <span className="ml-2 text-sm font-semibold text-blue-700">({progressPercent}%)</span>
          </div>
          <div className="w-full bg-slate-100 h-2 rounded-full mt-2 overflow-hidden">
            <div
              className="bg-blue-700 h-full transition-all duration-200"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>ĐỦ ĐIỀU KIỆN KẾT CHUYỂN (4 TRƯỜNG)</span>
            <ShieldCheck className="w-4 h-4 text-blue-700" />
          </div>
          <div className="text-3xl font-bold text-slate-900 font-mono tabular-nums mt-2">
            {matchedReadyCount}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Cần xác minh thông tin:{' '}
            <strong className="font-mono tabular-nums text-amber-700">{mismatchCount}</strong> trường hợp
          </div>
        </div>
      </section>

      {/* Bảng tiến độ nhập điểm theo từng phòng thi */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Tiến độ nhập điểm theo từng phòng thi — Môn {activeSubject?.name}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Nhấn vào phòng thi bất kỳ để chuyển thẳng tới màn hình nhập điểm của phòng đó.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('rooms')}
              className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
            >
              Xem quản lý phòng thi
            </button>
          </div>

          {rooms.length === 0 ? (
            <div className="border border-dashed border-slate-300 rounded-lg p-8 text-center bg-slate-50">
              <GraduationCap className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-800">
                Chưa có dữ liệu danh sách phòng thi
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                Vui lòng vào mục <strong>2. Dữ liệu đầu vào</strong> để tải lên File 1 (Danh sách phòng thi) và File 2 (Danh sách học sinh theo lớp) hoặc tải file Excel mẫu để bắt đầu.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('data-input')}
                className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer"
              >
                Đến mục Dữ liệu đầu vào
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600 bg-slate-50">
                    <th className="py-2.5 px-3">Phòng thi</th>
                    <th className="py-2.5 px-3 text-right">Tổng số HS</th>
                    <th className="py-2.5 px-3 text-right">Đã nhập</th>
                    <th className="py-2.5 px-3 text-right">Chưa nhập</th>
                    <th className="py-2.5 px-3 text-right">Điểm TB</th>
                    <th className="py-2.5 px-3 text-center">Trạng thái khóa</th>
                    <th className="py-2.5 px-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {rooms.map((roomName) => {
                    const rStudents = db.roomStudents.filter((s) => s.room === roomName);
                    const rStats = calculateScoreStatistics(
                      rStudents.map((s) => currentScoresMap[s.id] ?? null)
                    );
                    const lockKey = `${activeBatch?.id}__${activeSubject?.id}__${roomName}`;
                    const isLocked = !!db.lockedRooms[lockKey];
                    return (
                      <tr key={roomName} className="hover:bg-slate-50 transition-colors">
                        <td className="py-2.5 px-3 font-semibold text-slate-900 font-mono tabular-nums">
                          Phòng {roomName}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                          {rStats.totalStudents}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                          {rStats.scoredCount}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-700">
                          {rStats.unscoredCount}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                          {rStats.averageScore !== null ? formatScoreVN(rStats.averageScore) : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-center text-xs">
                          {isLocked ? (
                            <span className="inline-flex items-center gap-1 text-amber-800 font-semibold">
                              <Lock className="w-3.5 h-3.5" /> Đã khóa
                            </span>
                          ) : (
                            <span className="text-slate-500">Đang mở</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => onNavigate('score-entry')}
                            className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                          >
                            Nhập điểm →
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Quy trình 5 bước chuẩn & An toàn dữ liệu */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-bold text-slate-900">
            Quy trình chuẩn Kết chuyển Điểm
          </h2>
          <ol className="space-y-3 text-xs text-slate-600">
            <li className="flex items-start gap-2.5">
              <span className="font-mono font-bold text-blue-700 shrink-0">01.</span>
              <div>
                <strong className="text-slate-900">Tải 2 File Excel đầu vào:</strong> File 1 (Danh sách phòng thi) và File 2 (Danh sách học sinh theo lớp).
              </div>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="font-mono font-bold text-blue-700 shrink-0">02.</span>
              <div>
                <strong className="text-slate-900">Nhập điểm theo phòng thi:</strong> Hỗ trợ phím Enter chuyển dòng nhanh, lưu tự động và khóa điểm phòng thi.
              </div>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="font-mono font-bold text-blue-700 shrink-0">03.</span>
              <div>
                <strong className="text-slate-900">Thống kê 6 khoảng điểm:</strong> Tự động phân loại bài thi và vẽ biểu đồ theo phòng, môn, lớp, toàn trường.
              </div>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="font-mono font-bold text-blue-700 shrink-0">04.</span>
              <div>
                <strong className="text-slate-900">Đối chiếu 4 trường bắt buộc:</strong> Họ tên, Ngày sinh, Giới tính, Lớp. Tách riêng các trường hợp trùng hoặc lệch thông tin.
              </div>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="font-mono font-bold text-blue-700 shrink-0">05.</span>
              <div>
                <strong className="text-slate-900">Kết chuyển & Xuất Excel:</strong> Giữ nguyên 100% thứ tự và các cột gốc của danh sách lớp, chỉ điền đúng cột môn thi.
              </div>
            </li>
          </ol>

          <div className="pt-3 border-t border-slate-200 text-xs text-slate-500 space-y-1.5">
            <div className="flex items-center gap-1.5 text-emerald-700 font-semibold">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Tự động lưu trên trình duyệt máy tính</span>
            </div>
            <p>
              Lần lưu tự động gần nhất:{' '}
              <span className="font-mono tabular-nums text-slate-700">
                {new Date(db.lastSavedAt).toLocaleString('vi-VN')}
              </span>
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};

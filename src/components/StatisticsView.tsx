import React, { useMemo, useState } from 'react';
import { BarChart3, FileSpreadsheet } from 'lucide-react';
import { AppDatabaseState } from '../types/exam';
import { calculateScoreStatistics, formatScoreVN } from '../utils/examEngine';
import { exportStatisticsExcel } from '../utils/excelService';

interface StatisticsViewProps {
  db: AppDatabaseState;
  onSelectBatch: (batchId: string) => void;
  onSelectSubject: (subjectId: string) => void;
}

export const StatisticsView: React.FC<StatisticsViewProps> = ({
  db,
  onSelectBatch,
  onSelectSubject,
}) => {
  const [scopeMode, setScopeMode] = useState<'ALL_ROOMS' | 'BY_ROOM' | 'BY_CLASS'>('ALL_ROOMS');
  const [selectedRoom, setSelectedRoom] = useState<string>('');
  const [selectedClass, setSelectedClass] = useState<string>('');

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
      Array.from(new Set(db.roomStudents.map((s) => s.className)))
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b, 'vi', { numeric: true, sensitivity: 'base' })),
    [db.roomStudents]
  );

  const currentRoomFilter = selectedRoom && rooms.includes(selectedRoom) ? selectedRoom : rooms[0] || '';
  const currentClassFilter =
    selectedClass && classes.includes(selectedClass) ? selectedClass : classes[0] || '';

  const filteredStudents = useMemo(() => {
    if (scopeMode === 'BY_ROOM' && currentRoomFilter) {
      return db.roomStudents.filter((s) => s.room === currentRoomFilter);
    }
    if (scopeMode === 'BY_CLASS' && currentClassFilter) {
      return db.roomStudents.filter((s) => s.className === currentClassFilter);
    }
    return db.roomStudents;
  }, [db.roomStudents, scopeMode, currentRoomFilter, currentClassFilter]);

  const stats = useMemo(
    () =>
      calculateScoreStatistics(
        filteredStudents.map((s) => currentScoresMap[s.id] ?? null)
      ),
    [filteredStudents, currentScoresMap]
  );

  const maxBracketCount = useMemo(
    () => Math.max(1, ...stats.brackets.map((b) => b.count)),
    [stats.brackets]
  );

  const sumSixBrackets = useMemo(
    () => stats.brackets.reduce((sum, b) => sum + b.count, 0),
    [stats.brackets]
  );

  return (
    <div className="space-y-6">
      {/* Header & bộ lọc chế độ thống kê */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Thống Kê Phân Loại Điểm Tự Động (6 Khoảng Điểm Chuẩn)
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Tổng số bài ở 6 khoảng điểm luôn bằng tổng số bài đã nhập điểm hợp lệ. Không tính học sinh chưa có điểm.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                exportStatisticsExcel({
                  roomStudents: db.roomStudents,
                  scoresMap: currentScoresMap,
                  subjectName: activeSubject?.name || 'Mon',
                  batchName: activeBatch?.name || 'DotThi',
                  mode: scopeMode === 'BY_ROOM' ? 'BY_ROOM' : 'WHOLE_SCHOOL',
                })
              }
              className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Xuất Excel Thống kê phân loại điểm
            </button>
          </div>
        </div>

        {/* Bộ lọc Đợt thi, Môn thi, Phạm vi thống kê */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <label htmlFor="stat-batch" className="block text-xs font-semibold text-slate-700 mb-1">
              Đợt thi
            </label>
            <select
              id="stat-batch"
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
            <label htmlFor="stat-subject" className="block text-xs font-semibold text-slate-700 mb-1">
              Theo môn thi
            </label>
            <select
              id="stat-subject"
              value={activeSubject?.id || ''}
              onChange={(e) => onSelectSubject(e.target.value)}
              className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-300 rounded-lg text-slate-900"
            >
              {batchSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  Môn {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Phạm vi xem thống kê
            </label>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'ALL_ROOMS', label: 'Tất cả phòng' },
                  { id: 'BY_ROOM', label: 'Từng phòng' },
                  { id: 'BY_CLASS', label: 'Từng lớp' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setScopeMode(m.id)}
                  className={`flex-1 py-1.5 px-2.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    scopeMode === m.id
                      ? 'bg-white text-slate-900 shadow-xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            {scopeMode === 'BY_ROOM' && (
              <>
                <label htmlFor="stat-room-select" className="block text-xs font-semibold text-slate-700 mb-1">
                  Chọn phòng thi
                </label>
                <select
                  id="stat-room-select"
                  value={currentRoomFilter}
                  onChange={(e) => setSelectedRoom(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-300 rounded-lg text-slate-900"
                >
                  {rooms.map((r) => (
                    <option key={r} value={r}>
                      Phòng thi {r}
                    </option>
                  ))}
                </select>
              </>
            )}
            {scopeMode === 'BY_CLASS' && (
              <>
                <label htmlFor="stat-class-select" className="block text-xs font-semibold text-slate-700 mb-1">
                  Chọn lớp
                </label>
                <select
                  id="stat-class-select"
                  value={currentClassFilter}
                  onChange={(e) => setSelectedClass(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-300 rounded-lg text-slate-900"
                >
                  {classes.map((c) => (
                    <option key={c} value={c}>
                      Lớp {c}
                    </option>
                  ))}
                </select>
              </>
            )}
            {scopeMode === 'ALL_ROOMS' && (
              <div className="h-full flex items-end pb-1">
                <span className="text-xs text-slate-500">
                  Đang tổng hợp toàn bộ {rooms.length} phòng thi ({db.roomStudents.length} HS)
                </span>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 5 Chỉ số tổng hợp bổ sung */}
      <section className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-semibold text-slate-500">ĐÃ NHẬP ĐIỂM HỢP LỆ</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
            {stats.scoredCount}{' '}
            <span className="text-sm font-normal text-slate-400">/ {stats.totalStudents}</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-semibold text-slate-500">CHƯA NHẬP ĐIỂM</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-1">
            {stats.unscoredCount}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-semibold text-slate-500">ĐIỂM TRUNG BÌNH</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-blue-700 mt-1">
            {stats.averageScore !== null ? formatScoreVN(stats.averageScore) : '—'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-semibold text-slate-500">ĐIỂM CAO NHẤT</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {stats.highestScore !== null ? formatScoreVN(stats.highestScore) : '—'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-semibold text-slate-500">ĐIỂM THẤP NHẤT</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {stats.lowestScore !== null ? formatScoreVN(stats.lowestScore) : '—'}
          </div>
        </div>
      </section>

      {/* Bảng 6 khoảng điểm & Biểu đồ cột */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* BẢNG PHÂN LOẠI 6 KHOẢNG ĐIỂM */}
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-base font-bold text-slate-900 mb-1">
            Bảng Thống kê 6 Khoảng điểm — Môn {activeSubject?.name}
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            {scopeMode === 'ALL_ROOMS'
              ? 'Phạm vi: Tổng hợp tất cả các phòng thi'
              : scopeMode === 'BY_ROOM'
              ? `Phạm vi: Phòng thi ${currentRoomFilter}`
              : `Phạm vi: Lớp ${currentClassFilter}`}
          </p>

          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
                  <th className="py-2.5 px-3 w-14">STT</th>
                  <th className="py-2.5 px-3">Khoảng điểm</th>
                  <th className="py-2.5 px-3">Quy định</th>
                  <th className="py-2.5 px-3 text-right">Số bài</th>
                  <th className="py-2.5 px-3 text-right">Tỷ lệ (%)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {stats.brackets.map((b) => (
                  <tr key={b.index} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-mono tabular-nums text-xs text-slate-500">
                      {b.index}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-slate-900">{b.label}</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-xs text-slate-500">
                      {b.inclusiveMax
                        ? `${formatScoreVN(b.min)} ≤ điểm ≤ ${formatScoreVN(b.max)}`
                        : `${formatScoreVN(b.min)} ≤ điểm < ${formatScoreVN(b.max)}`}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                      {b.count}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-blue-700 font-semibold">
                      {formatScoreVN(b.percentage)}%
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 border-t-2 border-slate-300 font-bold text-xs text-slate-900">
                  <td colSpan={3} className="py-2.5 px-3">
                    TỔNG SỐ BÀI Ở 6 KHOẢNG ĐIỂM (= SỐ BÀI ĐÃ NHẬP HỢP LỆ)
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-sm text-emerald-800">
                    {sumSixBrackets}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {stats.scoredCount > 0 ? '100%' : '0%'}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        {/* BIỂU ĐỒ CỘT THỂ HIỆN SỐ LƯỢNG BÀI THI Ở TỪNG KHOẢNG ĐIỂM */}
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-1">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-blue-700" />
                Biểu đồ Cột Phân loại 6 Khoảng điểm
              </h2>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                Tổng {stats.scoredCount} bài có điểm
              </span>
            </div>
            <p className="text-xs text-slate-500 mb-6">
              Tự động cập nhật tức thời khi giáo viên nhập, sửa hoặc xóa điểm.
            </p>

            <div
              data-testid="score-distribution-chart"
              className="h-64 pt-6 pb-2 px-4 bg-slate-50 border border-slate-200 rounded-xl flex items-end justify-between gap-3"
            >
              {stats.brackets.map((b) => {
                const heightPct =
                  stats.scoredCount > 0
                    ? Math.max((b.count / maxBracketCount) * 100, b.count > 0 ? 10 : 2)
                    : 2;
                return (
                  <div
                    key={b.index}
                    className="flex-1 flex flex-col items-center h-full justify-end group"
                  >
                    <div className="text-xs font-mono tabular-nums font-bold text-slate-900 mb-1">
                      {b.count}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-500 mb-1.5">
                      ({formatScoreVN(b.percentage)}%)
                    </div>
                    <div className="w-full max-w-14 bg-slate-200/70 rounded-t-md h-40 flex items-end overflow-hidden">
                      <div
                        className="w-full bg-blue-700 group-hover:bg-blue-800 transition-all duration-200 rounded-t-md"
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <div className="mt-2 text-center">
                      <div className="text-xs font-mono font-bold text-slate-800">
                        {b.shortLabel}
                      </div>
                      <div className="text-[11px] text-slate-500 hidden sm:block">
                        Nhóm {b.index}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between text-xs text-slate-600 gap-2">
            <span>
              Tỷ lệ từ 5,0 điểm trở lên:{' '}
              <strong className="font-mono tabular-nums text-emerald-700">
                {formatScoreVN(
                  Math.round(
                    (stats.brackets[3].percentage +
                      stats.brackets[4].percentage +
                      stats.brackets[5].percentage) *
                      100
                  ) / 100
                )}
                %
              </strong>
            </span>
            <span>
              Tỷ lệ dưới 5,0 điểm:{' '}
              <strong className="font-mono tabular-nums text-amber-700">
                {formatScoreVN(
                  Math.round(
                    (stats.brackets[0].percentage +
                      stats.brackets[1].percentage +
                      stats.brackets[2].percentage) *
                      100
                  ) / 100
                )}
                %
              </strong>
            </span>
          </div>
        </section>
      </div>

      {/* Bảng tổng hợp so sánh tất cả các phòng thi & tất cả các lớp */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 className="text-base font-bold text-slate-900">
          Bảng Tổng hợp Phân loại Điểm theo Từng Phòng thi & Từng Lớp
        </h2>

        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-700">
                <th className="py-2.5 px-3">Đơn vị (Phòng / Lớp)</th>
                <th className="py-2.5 px-2.5 text-right">Sĩ số</th>
                <th className="py-2.5 px-2.5 text-right">Đã nhập</th>
                <th className="py-2.5 px-2.5 text-right">Chưa nhập</th>
                <th className="py-2.5 px-2.5 text-right">[0; 2)</th>
                <th className="py-2.5 px-2.5 text-right">[2; 3,5)</th>
                <th className="py-2.5 px-2.5 text-right">[3,5; 5)</th>
                <th className="py-2.5 px-2.5 text-right">[5; 6,5)</th>
                <th className="py-2.5 px-2.5 text-right">[6,5; 8)</th>
                <th className="py-2.5 px-2.5 text-right">[8; 10]</th>
                <th className="py-2.5 px-3 text-right">Điểm TB</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {rooms.map((r) => {
                const rList = db.roomStudents.filter((s) => s.room === r);
                const st = calculateScoreStatistics(
                  rList.map((s) => currentScoresMap[s.id] ?? null)
                );
                return (
                  <tr key={`room_${r}`} className="hover:bg-slate-50 font-mono tabular-nums">
                    <td className="py-2 px-3 font-sans font-semibold text-blue-800">
                      Phòng thi {r}
                    </td>
                    <td className="py-2 px-2.5 text-right">{st.totalStudents}</td>
                    <td className="py-2 px-2.5 text-right text-emerald-700 font-semibold">
                      {st.scoredCount}
                    </td>
                    <td className="py-2 px-2.5 text-right text-amber-700">{st.unscoredCount}</td>
                    {st.brackets.map((b) => (
                      <td key={b.index} className="py-2 px-2.5 text-right">
                        {b.count}
                      </td>
                    ))}
                    <td className="py-2 px-3 text-right font-bold text-slate-900">
                      {st.averageScore !== null ? formatScoreVN(st.averageScore) : '—'}
                    </td>
                  </tr>
                );
              })}
              {classes.map((cls) => {
                const cList = db.roomStudents.filter((s) => s.className === cls);
                const st = calculateScoreStatistics(
                  cList.map((s) => currentScoresMap[s.id] ?? null)
                );
                return (
                  <tr key={`cls_${cls}`} className="hover:bg-slate-50 font-mono tabular-nums bg-slate-50/40">
                    <td className="py-2 px-3 font-sans font-semibold text-slate-800">
                      Lớp {cls}
                    </td>
                    <td className="py-2 px-2.5 text-right">{st.totalStudents}</td>
                    <td className="py-2 px-2.5 text-right text-emerald-700 font-semibold">
                      {st.scoredCount}
                    </td>
                    <td className="py-2 px-2.5 text-right text-amber-700">{st.unscoredCount}</td>
                    {st.brackets.map((b) => (
                      <td key={b.index} className="py-2 px-2.5 text-right">
                        {b.count}
                      </td>
                    ))}
                    <td className="py-2 px-3 text-right font-bold text-slate-900">
                      {st.averageScore !== null ? formatScoreVN(st.averageScore) : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

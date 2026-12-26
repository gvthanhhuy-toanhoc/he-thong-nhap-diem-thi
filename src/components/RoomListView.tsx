import React, { useMemo, useState } from 'react';
import { Building2, Search, ArrowRight, FileSpreadsheet } from 'lucide-react';
import { AppDatabaseState } from '../types/exam';
import { extractGradeFromClassName, formatScoreVN } from '../utils/examEngine';
import { compareNaturalVN, exportRoomScoresExcel } from '../utils/excelService';

interface RoomListViewProps {
  db: AppDatabaseState;
  onSelectSubject: (subjectId: string) => void;
  onJumpToRoomScoreEntry: (roomName: string) => void;
  onNavigate: (tab: string) => void;
}

export const RoomListView: React.FC<RoomListViewProps> = ({
  db,
  onSelectSubject,
  onJumpToRoomScoreEntry,
  onNavigate,
}) => {
  const [selectedRoom, setSelectedRoom] = useState<string>('ALL');
  const [selectedGrade, setSelectedGrade] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [scoreFilter, setScoreFilter] = useState<'ALL' | 'SCORED' | 'UNSCORED'>('ALL');

  const activeBatch = db.batches.find((b) => b.id === db.activeBatchId) || db.batches[0];
  const batchSubjects = db.subjects.filter((s) => s.batchId === db.activeBatchId);
  const activeSubject =
    batchSubjects.find((s) => s.id === db.activeSubjectId) || batchSubjects[0] || db.subjects[0];

  const scoreKey = activeBatch && activeSubject ? `${activeBatch.id}__${activeSubject.id}` : '';
  const currentScoresMap = db.scoresByBatchSubject[scoreKey] || {};

  // Danh sách các phòng thi, số lượng học sinh và cơ cấu 2 khối thi trong mỗi phòng
  const roomSummaries = useMemo(() => {
    const map = new Map<string, { total: number; scored: number; grades: Map<string, number> }>();
    for (const st of db.roomStudents) {
      const r = st.room || 'P01';
      const entry = map.get(r) || { total: 0, scored: 0, grades: new Map() };
      entry.total++;
      const g = extractGradeFromClassName(st.className);
      if (g) {
        entry.grades.set(g, (entry.grades.get(g) || 0) + 1);
      }
      const sc = currentScoresMap[st.id];
      if (sc !== null && sc !== undefined && Number.isFinite(sc)) {
        entry.scored++;
      }
      map.set(r, entry);
    }
    return Array.from(map.entries())
      .map(([roomName, counts]) => {
        const gradeBreakdown = Array.from(counts.grades.entries())
          .sort((a, b) => compareNaturalVN(a[0], b[0]))
          .map(([g, c]) => `${g.replace('Khối ', 'K')}:${c}`)
          .join('+');
        return {
          roomName,
          total: counts.total,
          scored: counts.scored,
          gradeBreakdown,
        };
      })
      .sort((a, b) => compareNaturalVN(a.roomName, b.roomName));
  }, [db.roomStudents, currentScoresMap]);

  const availableGrades = useMemo(() => {
    const set = new Set<string>();
    for (const st of db.roomStudents) {
      if (selectedRoom !== 'ALL' && st.room !== selectedRoom) continue;
      const g = extractGradeFromClassName(st.className);
      if (g) set.add(g);
    }
    return Array.from(set).sort(compareNaturalVN);
  }, [db.roomStudents, selectedRoom]);

  // Lọc học sinh theo phòng thi, khối thi, tìm kiếm (SBD, Họ tên, Lớp) và giữ nguyên thứ tự gốc
  const filteredStudents = useMemo(() => {
    const q = searchQuery.normalize('NFC').trim().toLowerCase();
    return [...db.roomStudents]
      .sort((a, b) => a.originalRowIndex - b.originalRowIndex)
      .filter((st) => {
        if (selectedRoom !== 'ALL' && st.room !== selectedRoom) return false;
        if (selectedGrade !== 'ALL' && extractGradeFromClassName(st.className) !== selectedGrade) {
          return false;
        }
        const sc = currentScoresMap[st.id];
        const hasScore = sc !== null && sc !== undefined && Number.isFinite(sc);
        if (scoreFilter === 'SCORED' && !hasScore) return false;
        if (scoreFilter === 'UNSCORED' && hasScore) return false;
        if (!q) return true;
        return (
          st.sbd.toLowerCase().includes(q) ||
          st.fullName.normalize('NFC').toLowerCase().includes(q) ||
          st.className.toLowerCase().includes(q) ||
          (st.studentCode && st.studentCode.toLowerCase().includes(q))
        );
      });
  }, [db.roomStudents, selectedRoom, selectedGrade, searchQuery, scoreFilter, currentScoresMap]);

  if (db.roomStudents.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
        <Building2 className="w-10 h-10 text-slate-400 mx-auto mb-3" />
        <h2 className="text-lg font-bold text-slate-900">Chưa có danh sách phòng thi</h2>
        <p className="text-sm text-slate-600 mt-1 max-w-md mx-auto">
          Hãy tải lên <strong>File 1: Danh sách phòng thi (.xlsx)</strong> tại mục Dữ liệu đầu vào để hệ thống tự động phân chia học sinh theo từng phòng thi.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('data-input')}
          className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
        >
          Tải file Danh sách phòng thi
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & chọn môn thi để đối chiếu trạng thái điểm */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Quản lý Danh sách Phòng thi ({roomSummaries.length} phòng · {db.roomStudents.length} học sinh)
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Mỗi phòng thi hỗ trợ đầy đủ học sinh của cả 2 khối thi trong phòng. Giữ nguyên Số báo danh và thứ tự học sinh theo file gốc.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label htmlFor="room-list-subject" className="text-xs font-semibold text-slate-700">
              Môn thi:
            </label>
            <select
              id="room-list-subject"
              value={activeSubject?.id || ''}
              onChange={(e) => onSelectSubject(e.target.value)}
              className="px-3 py-1.5 text-xs font-semibold bg-slate-50 border border-slate-300 rounded-lg text-slate-900"
            >
              {batchSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  Môn {s.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() =>
                exportRoomScoresExcel({
                  roomStudents: db.roomStudents,
                  scoresMap: currentScoresMap,
                  subjectName: activeSubject?.name || 'Mon',
                  batchName: activeBatch?.name || 'DotThi',
                  roomFilter: selectedRoom === 'ALL' ? undefined : selectedRoom,
                })
              }
              className="px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-blue-700" />
              Xuất Excel {selectedRoom === 'ALL' ? 'tất cả phòng' : `phòng ${selectedRoom}`}
            </button>
          </div>
        </div>

        {/* Danh sách các thẻ phòng thi */}
        <div className="mt-5 pt-4 border-t border-slate-200">
          <div className="text-xs font-semibold text-slate-600 mb-2.5">
            CHỌN PHÒNG THI ĐỂ XEM DANH SÁCH ({roomSummaries.length} PHÒNG):
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setSelectedRoom('ALL');
                setSelectedGrade('ALL');
              }}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                selectedRoom === 'ALL'
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
              }`}
            >
              Tất cả phòng ({db.roomStudents.length} HS)
            </button>
            {roomSummaries.map((r) => (
              <button
                key={r.roomName}
                type="button"
                onClick={() => {
                  setSelectedRoom(r.roomName);
                  setSelectedGrade('ALL');
                }}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer flex items-center gap-2 ${
                  selectedRoom === r.roomName
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <span>Phòng {r.roomName}</span>
                <span className="font-mono tabular-nums opacity-85">
                  ({r.scored}/{r.total} HS{r.gradeBreakdown ? ` · ${r.gradeBreakdown}` : ''})
                </span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Thanh công cụ Tìm kiếm & Bộ lọc */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm kiếm theo Số báo danh, Họ và tên hoặc Lớp..."
              aria-label="Tìm kiếm theo Số báo danh, Họ và tên hoặc Lớp"
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {availableGrades.length > 0 && (
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setSelectedGrade('ALL')}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    selectedGrade === 'ALL'
                      ? 'bg-white text-slate-900 shadow-xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Tất cả khối
                </button>
                {availableGrades.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setSelectedGrade(g)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      selectedGrade === g
                        ? 'bg-white text-blue-700 shadow-xs font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            )}
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'ALL', label: 'Tất cả' },
                  { id: 'SCORED', label: 'Đã nhập điểm' },
                  { id: 'UNSCORED', label: 'Chưa nhập điểm' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setScoreFilter(item.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    scoreFilter === item.id
                      ? 'bg-white text-slate-900 shadow-xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {selectedRoom !== 'ALL' && (
              <button
                type="button"
                onClick={() => onJumpToRoomScoreEntry(selectedRoom)}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg flex items-center gap-1.5 cursor-pointer"
              >
                Nhập điểm Phòng {selectedRoom}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Bảng danh sách học sinh phòng thi */}
        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-3 w-14">STT</th>
                <th className="py-2.5 px-3">Số báo danh</th>
                <th className="py-2.5 px-3">Họ và tên học sinh</th>
                <th className="py-2.5 px-3">Ngày sinh</th>
                <th className="py-2.5 px-3">Giới tính</th>
                <th className="py-2.5 px-3">Lớp</th>
                <th className="py-2.5 px-3">Phòng thi</th>
                <th className="py-2.5 px-3 text-right">Điểm ({activeSubject?.name})</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-xs text-slate-500">
                    Không tìm thấy học sinh nào phù hợp với điều kiện lọc.
                  </td>
                </tr>
              ) : (
                filteredStudents.map((st, idx) => {
                  const sc = currentScoresMap[st.id];
                  const hasScore = sc !== null && sc !== undefined && Number.isFinite(sc);
                  return (
                    <tr key={st.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-2 px-3 font-mono tabular-nums text-xs text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums font-semibold text-slate-900">
                        {st.sbd}
                      </td>
                      <td className="py-2 px-3 font-medium text-slate-900">{st.fullName}</td>
                      <td className="py-2 px-3 font-mono tabular-nums text-slate-700">{st.dob}</td>
                      <td className="py-2 px-3 text-slate-700">{st.gender}</td>
                      <td className="py-2 px-3 font-mono tabular-nums font-medium text-slate-800">
                        {st.className}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-blue-700 font-semibold">
                        {st.room}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {hasScore ? (
                          <span className="font-bold text-slate-900">{formatScoreVN(sc)}</span>
                        ) : (
                          <span className="text-xs text-slate-400">Chưa nhập</span>
                        )}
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

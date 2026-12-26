import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  KeyRound,
  Lock,
  Search,
  Unlock,
  FileSpreadsheet,
  Save,
  Eraser,
} from 'lucide-react';
import { AppDatabaseState } from '../types/exam';
import {
  autoFormatScoreTyping,
  calculateScoreStatistics,
  extractGradeFromClassName,
  formatScoreVN,
  parseScoreInput,
} from '../utils/examEngine';
import { compareNaturalVN, exportRoomScoresExcel } from '../utils/excelService';

interface ScoreEntryViewProps {
  db: AppDatabaseState;
  initialRoom?: string;
  onSelectBatch: (batchId: string) => void;
  onSelectSubject: (subjectId: string) => void;
  onUpdateScore: (params: {
    batchId: string;
    subjectId: string;
    studentId: string;
    newScore: number | null;
  }) => void;
  onToggleRoomLock: (params: {
    batchId: string;
    subjectId: string;
    roomName: string;
    locked: boolean;
  }) => void;
  onClearScores: (params: {
    batchId: string;
    subjectId: string;
    studentIds: string[];
  }) => number;
  onSaveNow: () => boolean;
  onUpdateManagerPin: (newPin: string) => void;
  onNavigate: (tab: string) => void;
}

export const ScoreEntryView: React.FC<ScoreEntryViewProps> = ({
  db,
  initialRoom,
  onSelectBatch,
  onSelectSubject,
  onUpdateScore,
  onClearScores,
  onSaveNow,
  onToggleRoomLock,
  onUpdateManagerPin,
  onNavigate,
}) => {
  const rooms = useMemo(
    () =>
      Array.from(new Set(db.roomStudents.map((s) => s.room || 'P01')))
        .filter(Boolean)
        .sort((a, b) => compareNaturalVN(a, b)),
    [db.roomStudents]
  );

  const [selectedRoom, setSelectedRoom] = useState<string>(initialRoom || rooms[0] || 'ALL');
  const [gradeFilter, setGradeFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'UNSCORED' | 'SCORED'>('ALL');

  // Lưu chuỗi đang gõ của từng ô input để giáo viên gõ tự động thêm dấu phẩy "85" -> "8,5" hoặc "6,75" mượt mà
  const [draftInputs, setDraftInputs] = useState<Record<string, string>>({});
  // Lưu lỗi ngoài thang điểm hoặc sai định dạng của từng dòng
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});

  // Mở khóa bằng mã quản lý
  const [showUnlockPrompt, setShowUnlockPrompt] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

  // Đổi mã PIN quản lý
  const [showChangePinModal, setShowChangePinModal] = useState(false);
  const [currentPinCheck, setCurrentPinCheck] = useState('');
  const [newPinValue, setNewPinValue] = useState('');
  const [changePinMessage, setChangePinMessage] = useState<string | null>(null);

  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  useEffect(() => {
    if (initialRoom && rooms.includes(initialRoom)) {
      setSelectedRoom(initialRoom);
    } else if (selectedRoom !== 'ALL' && !rooms.includes(selectedRoom) && rooms.length > 0) {
      setSelectedRoom(rooms[0]);
    }
  }, [initialRoom, rooms, selectedRoom]);

  const activeBatch = db.batches.find((b) => b.id === db.activeBatchId) || db.batches[0];
  const batchSubjects = db.subjects.filter((s) => s.batchId === db.activeBatchId);
  const activeSubject =
    batchSubjects.find((s) => s.id === db.activeSubjectId) || batchSubjects[0] || db.subjects[0];

  const scoreKey = activeBatch && activeSubject ? `${activeBatch.id}__${activeSubject.id}` : '';
  const currentScoresMap = useMemo(
    () => db.scoresByBatchSubject[scoreKey] || {},
    [db.scoresByBatchSubject, scoreKey]
  );

  // Khi đổi đợt thi / môn thi / phòng thi thì đồng bộ lại draftInputs từ điểm đã lưu
  useEffect(() => {
    const nextDrafts: Record<string, string> = {};
    for (const st of db.roomStudents) {
      const sc = currentScoresMap[st.id];
      if (sc !== null && sc !== undefined && Number.isFinite(sc)) {
        nextDrafts[st.id] = formatScoreVN(sc);
      } else {
        nextDrafts[st.id] = '';
      }
    }
    setDraftInputs(nextDrafts);
    setRowErrors({});
  }, [scoreKey, db.roomStudents, currentScoresMap]);

  const activeRoomName = selectedRoom === 'ALL' ? rooms[0] || 'P01' : selectedRoom;
  const lockKey = `${activeBatch?.id}__${activeSubject?.id}__${activeRoomName}`;
  const isCurrentRoomLocked = selectedRoom !== 'ALL' && !!db.lockedRooms[lockKey];

  const currentRoomIndex = selectedRoom === 'ALL' ? -1 : rooms.indexOf(selectedRoom);
  const prevRoom = currentRoomIndex > 0 ? rooms[currentRoomIndex - 1] : null;
  const nextRoom =
    currentRoomIndex >= 0 && currentRoomIndex < rooms.length - 1
      ? rooms[currentRoomIndex + 1]
      : null;

  const roomStudentsOnly = useMemo(
    () =>
      selectedRoom === 'ALL'
        ? db.roomStudents
        : db.roomStudents.filter((s) => s.room === selectedRoom),
    [db.roomStudents, selectedRoom]
  );

  // Danh sách các khối thi có trong phòng đang chọn (1 phòng thi có 2 khối thi)
  const gradesInSelectedRoom = useMemo(() => {
    const map = new Map<string, number>();
    for (const st of roomStudentsOnly) {
      const g = extractGradeFromClassName(st.className);
      if (g) {
        map.set(g, (map.get(g) || 0) + 1);
      }
    }
    return Array.from(map.entries())
      .map(([gradeName, count]) => ({ gradeName, count }))
      .sort((a, b) => compareNaturalVN(a.gradeName, b.gradeName));
  }, [roomStudentsOnly]);

  useEffect(() => {
    if (gradeFilter !== 'ALL' && !gradesInSelectedRoom.some((g) => g.gradeName === gradeFilter)) {
      setGradeFilter('ALL');
    }
  }, [gradesInSelectedRoom, gradeFilter]);

  // Trạng thái nút "Lưu điểm" và "Xóa điểm"
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [confirmClearScores, setConfirmClearScores] = useState(false);

  useEffect(() => {
    setConfirmClearScores(false);
  }, [selectedRoom, scoreKey]);

  useEffect(() => {
    if (!saveNotice) return;
    const timer = setTimeout(() => setSaveNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [saveNotice]);

  // Số học sinh đã có điểm trong phạm vi đang chọn (1 phòng hoặc tất cả phòng)
  const scoredCountInScope = useMemo(
    () =>
      roomStudentsOnly.filter((st) => {
        const sc = currentScoresMap[st.id];
        return sc !== null && sc !== undefined && Number.isFinite(sc);
      }).length,
    [roomStudentsOnly, currentScoresMap]
  );

  const handleSaveNowClick = () => {
    const ok = onSaveNow();
    const gio = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    setSaveNotice(
      ok
        ? `Đã lưu ${scoredCountInScope} điểm lúc ${gio}${
            selectedRoom === 'ALL' ? ' (tất cả phòng)' : ` (Phòng ${selectedRoom})`
          }.`
        : 'LOI_LUU'
    );
  };

  const handleClearScoresClick = () => {
    if (!confirmClearScores) {
      setConfirmClearScores(true);
      return;
    }
    setConfirmClearScores(false);
    if (!activeBatch || !activeSubject) return;

    // Bỏ qua học sinh thuộc phòng đã khóa điểm
    const ids = roomStudentsOnly
      .filter((st) => !db.lockedRooms[`${activeBatch.id}__${activeSubject.id}__${st.room}`])
      .map((st) => st.id);

    const soDaXoa = onClearScores({
      batchId: activeBatch.id,
      subjectId: activeSubject.id,
      studentIds: ids,
    });
    const soBoQua = roomStudentsOnly.length - ids.length;
    setSaveNotice(
      `Đã xóa ${soDaXoa} điểm môn ${activeSubject.name}` +
        (selectedRoom === 'ALL' ? ' của tất cả phòng' : ` của Phòng ${selectedRoom}`) +
        (soBoQua > 0 ? ` · Bỏ qua ${soBoQua} HS thuộc phòng đã khóa.` : '.')
    );
  };

  // Danh sách học sinh hiển thị trong bảng nhập điểm (giữ nguyên thứ tự gốc)
  const displayedStudents = useMemo(() => {
    const q = searchQuery.normalize('NFC').trim().toLowerCase();
    return [...db.roomStudents]
      .sort((a, b) => a.originalRowIndex - b.originalRowIndex)
      .filter((st) => {
        if (selectedRoom !== 'ALL' && st.room !== selectedRoom) return false;
        if (gradeFilter !== 'ALL' && extractGradeFromClassName(st.className) !== gradeFilter) {
          return false;
        }
        const sc = currentScoresMap[st.id];
        const hasScore = sc !== null && sc !== undefined && Number.isFinite(sc);
        if (statusFilter === 'SCORED' && !hasScore) return false;
        if (statusFilter === 'UNSCORED' && hasScore) return false;
        if (!q) return true;
        return (
          st.sbd.toLowerCase().includes(q) ||
          st.fullName.normalize('NFC').toLowerCase().includes(q) ||
          st.className.toLowerCase().includes(q)
        );
      });
  }, [db.roomStudents, selectedRoom, gradeFilter, searchQuery, statusFilter, currentScoresMap]);

  const roomStats = useMemo(
    () =>
      calculateScoreStatistics(
        roomStudentsOnly.map((s) => currentScoresMap[s.id] ?? null)
      ),
    [roomStudentsOnly, currentScoresMap]
  );

  // Xử lý khi giáo viên gõ điểm trực tiếp trên bảng (Tự động thêm dấu phẩy: VD gõ 85 -> 8,5)
  const handleInputChange = (studentId: string, rawVal: string, studentRoom: string) => {
    const studentLockKey = `${activeBatch?.id}__${activeSubject?.id}__${studentRoom}`;
    if (db.lockedRooms[studentLockKey]) return;

    const prevDraft = draftInputs[studentId] ?? '';
    const formattedVal = autoFormatScoreTyping(
      rawVal,
      prevDraft,
      activeSubject?.maxScore ?? 10
    );

    setDraftInputs((prev) => ({ ...prev, [studentId]: formattedVal }));

    const trimmed = formattedVal.trim();
    if (trimmed === '') {
      setRowErrors((prev) => {
        const next = { ...prev };
        delete next[studentId];
        return next;
      });
      if (activeBatch && activeSubject) {
        onUpdateScore({
          batchId: activeBatch.id,
          subjectId: activeSubject.id,
          studentId,
          newScore: null,
        });
      }
      return;
    }

    // Nếu giáo viên đang gõ dở dấu phẩy hoặc dấu chấm ở cuối (VD: "6," hoặc "8.") thì đợi gõ tiếp chữ số thập phân
    if (/^\d+[,.]$/.test(trimmed)) {
      return;
    }

    const parsed = parseScoreInput(
      trimmed,
      activeSubject?.minScore ?? 0,
      activeSubject?.maxScore ?? 10
    );

    if (!parsed.isValid) {
      setRowErrors((prev) => ({
        ...prev,
        [studentId]: parsed.errorMessage || 'Điểm không hợp lệ',
      }));
      return;
    }

    // Hợp lệ -> xóa lỗi và tự động lưu ngay lập tức
    setRowErrors((prev) => {
      const next = { ...prev };
      delete next[studentId];
      return next;
    });

    if (activeBatch && activeSubject) {
      onUpdateScore({
        batchId: activeBatch.id,
        subjectId: activeSubject.id,
        studentId,
        newScore: parsed.value,
      });
    }
  };

  // Chuẩn hóa hiển thị khi rời ô input (onBlur)
  const handleInputBlur = (studentId: string) => {
    const rawVal = draftInputs[studentId] ?? '';
    const parsed = parseScoreInput(
      rawVal,
      activeSubject?.minScore ?? 0,
      activeSubject?.maxScore ?? 10
    );
    if (!parsed.isEmpty && parsed.isValid && parsed.value !== null) {
      setDraftInputs((prev) => ({
        ...prev,
        [studentId]: formatScoreVN(parsed.value),
      }));
    }
  };

  // Nhấn Enter hoặc mũi tên xuống -> chuyển xuống học sinh tiếp theo
  const handleInputKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    currentIndex: number,
    studentId: string
  ) => {
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      handleInputBlur(studentId);
      const nextStudent = displayedStudents[currentIndex + 1];
      if (nextStudent) {
        const nextEl = inputRefs.current[nextStudent.id];
        if (nextEl) {
          nextEl.focus();
          nextEl.select();
        }
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      handleInputBlur(studentId);
      const prevStudent = displayedStudents[currentIndex - 1];
      if (prevStudent) {
        const prevEl = inputRefs.current[prevStudent.id];
        if (prevEl) {
          prevEl.focus();
          prevEl.select();
        }
      }
    }
  };

  const handleUnlockSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pinInput.trim() === db.managerPin) {
      if (activeBatch && activeSubject && selectedRoom !== 'ALL') {
        onToggleRoomLock({
          batchId: activeBatch.id,
          subjectId: activeSubject.id,
          roomName: selectedRoom,
          locked: false,
        });
      }
      setPinInput('');
      setPinError(null);
      setShowUnlockPrompt(false);
    } else {
      setPinError('Mã quản lý không chính xác (Mã mặc định: 1234).');
    }
  };

  const handleChangePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (currentPinCheck.trim() !== db.managerPin) {
      setChangePinMessage('Mã quản lý hiện tại không đúng.');
      return;
    }
    if (newPinValue.trim().length < 4) {
      setChangePinMessage('Mã quản lý mới phải có ít nhất 4 ký tự.');
      return;
    }
    onUpdateManagerPin(newPinValue.trim());
    setCurrentPinCheck('');
    setNewPinValue('');
    setChangePinMessage('Đã cập nhật mã mở khóa của người quản lý thành công.');
  };

  if (db.roomStudents.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
        <h2 className="text-lg font-bold text-slate-900">
          Chưa có danh sách học sinh phòng thi để nhập điểm
        </h2>
        <p className="text-sm text-slate-600 mt-1 max-w-md mx-auto">
          Vui lòng tải lên <strong>File 1: Danh sách phòng thi (.xlsx)</strong> tại mục Dữ liệu đầu vào trước khi nhập điểm.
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
    <div className="space-y-5">
      {/* Thanh điều khiển Đợt thi, Môn thi, Phòng thi & Khóa điểm */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Nhập Điểm Thi Theo Phòng Thi — Môn {activeSubject?.name}
            </h1>
            <p className="text-xs text-slate-600 mt-1">
              Ô nhập điểm <strong>tự động thêm dấu phẩy</strong> khi gõ số có 2–3 chữ số (VD: gõ <code className="font-mono font-bold text-blue-700">85</code> tự thành <code className="font-mono font-bold text-blue-700">8,5</code> · gõ <code className="font-mono font-bold text-blue-700">675</code> tự thành <code className="font-mono font-bold text-blue-700">6,75</code> · gõ <code className="font-mono font-bold text-blue-700">10</code> giữ nguyên <code className="font-mono font-bold text-blue-700">10</code>) · Nhấn <strong>Enter</strong> để chuyển xuống học sinh tiếp theo.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowChangePinModal(!showChangePinModal)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5 text-slate-600" />
              Mã quản lý (PIN)
            </button>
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
              Xuất bảng điểm phòng
            </button>
            <button
              type="button"
              onClick={handleSaveNowClick}
              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 border border-blue-700 rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              Lưu điểm
            </button>
            {confirmClearScores ? (
              <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-red-50 border border-red-300 rounded-lg">
                <span className="text-xs font-semibold text-red-700">
                  Xóa {scoredCountInScope} điểm{' '}
                  {selectedRoom === 'ALL' ? 'tất cả phòng' : `Phòng ${selectedRoom}`}?
                </span>
                <button
                  type="button"
                  onClick={handleClearScoresClick}
                  className="px-2.5 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded cursor-pointer"
                >
                  Xóa
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearScores(false)}
                  className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded cursor-pointer"
                >
                  Hủy
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleClearScoresClick}
                disabled={scoredCountInScope === 0}
                className="px-3.5 py-1.5 text-xs font-semibold text-red-700 bg-white hover:bg-red-50 border border-red-300 rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-white"
              >
                <Eraser className="w-3.5 h-3.5" />
                Xóa điểm
              </button>
            )}
          </div>
        </div>

        {saveNotice && (
          <div
            className={`px-3.5 py-2 rounded-lg border text-xs font-medium flex items-center gap-2 ${
              saveNotice === 'LOI_LUU'
                ? 'bg-red-50 border-red-300 text-red-800'
                : 'bg-emerald-50 border-emerald-300 text-emerald-900'
            }`}
          >
            {saveNotice === 'LOI_LUU' ? (
              <>
                <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
                <span>
                  Trình duyệt không cho lưu dữ liệu trên máy này. Điểm vẫn dùng được trong phiên làm
                  việc, nhưng sẽ mất khi đóng trình duyệt — hãy bấm{' '}
                  <strong>Xuất bảng điểm phòng</strong> để giữ lại.
                </span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>{saveNotice}</span>
              </>
            )}
          </div>
        )}

        {showChangePinModal && (
          <form
            onSubmit={handleChangePinSubmit}
            className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center gap-3 text-xs"
          >
            <span className="font-semibold text-slate-800">Đổi mã mở khóa Quản lý:</span>
            <input
              type="password"
              placeholder="Mã hiện tại (mặc định: 1234)"
              value={currentPinCheck}
              onChange={(e) => setCurrentPinCheck(e.target.value)}
              className="px-2.5 py-1.5 bg-white border border-slate-300 rounded"
              required
            />
            <input
              type="password"
              placeholder="Mã mới (tối thiểu 4 ký tự)"
              value={newPinValue}
              onChange={(e) => setNewPinValue(e.target.value)}
              className="px-2.5 py-1.5 bg-white border border-slate-300 rounded"
              required
            />
            <button
              type="submit"
              className="px-3 py-1.5 font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded cursor-pointer"
            >
              Cập nhật mã
            </button>
            <button
              type="button"
              onClick={() => {
                setShowChangePinModal(false);
                setChangePinMessage(null);
              }}
              className="px-2.5 py-1.5 text-slate-600 hover:text-slate-900"
            >
              Đóng
            </button>
            {changePinMessage && (
              <span className="text-blue-700 font-medium">{changePinMessage}</span>
            )}
          </form>
        )}

        {/* Bộ chọn Đợt thi, Môn thi, Phòng thi */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label htmlFor="score-batch-select" className="block text-xs font-semibold text-slate-700 mb-1">
              1. Chọn đợt thi
            </label>
            <select
              id="score-batch-select"
              value={activeBatch?.id || ''}
              onChange={(e) => onSelectBatch(e.target.value)}
              className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-300 rounded-lg text-slate-900"
            >
              {db.batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.schoolYear})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="score-subject-select" className="block text-xs font-semibold text-slate-700 mb-1">
              2. Chọn môn thi (Thang điểm {activeSubject?.minScore ?? 0} – {activeSubject?.maxScore ?? 10})
            </label>
            <select
              id="score-subject-select"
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
            <label htmlFor="score-room-select" className="block text-xs font-semibold text-slate-700 mb-1">
              3. Chọn phòng thi ({rooms.length} phòng)
            </label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!prevRoom}
                onClick={() => prevRoom && setSelectedRoom(prevRoom)}
                title={prevRoom ? `Chuyển về Phòng ${prevRoom}` : 'Đang ở phòng đầu tiên'}
                aria-label="Phòng trước"
                className="px-2.5 py-2 text-xs font-semibold bg-slate-100 hover:bg-slate-200 disabled:opacity-40 border border-slate-300 rounded-lg text-slate-700 flex items-center cursor-pointer disabled:cursor-not-allowed shrink-0"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <select
                id="score-room-select"
                value={selectedRoom}
                onChange={(e) => setSelectedRoom(e.target.value)}
                className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-300 rounded-lg text-slate-900"
              >
                {rooms.map((r) => (
                  <option key={r} value={r}>
                    Phòng thi {r} ({db.roomStudents.filter((s) => s.room === r).length} học sinh)
                  </option>
                ))}
                <option value="ALL">Tất cả các phòng thi ({db.roomStudents.length} học sinh)</option>
              </select>
              <button
                type="button"
                disabled={!nextRoom}
                onClick={() => nextRoom && setSelectedRoom(nextRoom)}
                title={nextRoom ? `Chuyển sang Phòng ${nextRoom}` : 'Đang ở phòng cuối cùng'}
                aria-label="Phòng tiếp theo"
                className="px-2.5 py-2 text-xs font-semibold bg-slate-100 hover:bg-slate-200 disabled:opacity-40 border border-slate-300 rounded-lg text-slate-700 flex items-center cursor-pointer disabled:cursor-not-allowed shrink-0"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Thanh chọn nhanh 8 môn nhập điểm: Toán, Văn, KHTN, LSĐL, C Nghệ, GDCD, Tin, Tiếng Anh */}
        <div className="pt-2 border-t border-slate-100">
          <div className="text-xs font-semibold text-slate-600 mb-2">
            Chọn nhanh môn nhập điểm:
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {batchSubjects.map((s) => {
              const isSelectedSubj = activeSubject?.id === s.id;
              const sKey = `${activeBatch?.id}__${s.id}`;
              const sMap = db.scoresByBatchSubject[sKey] || {};
              const sScoredCount = db.roomStudents.filter(
                (st) => sMap[st.id] !== null && sMap[st.id] !== undefined && Number.isFinite(sMap[st.id])
              ).length;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onSelectSubject(s.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    isSelectedSubj
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <span>{s.name}</span>
                  <span className="font-mono tabular-nums text-[11px] opacity-80">
                    ({sScoredCount}/{db.roomStudents.length})
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Danh sách đầy đủ TẤT CẢ các phòng thi để giáo viên chọn nhanh & Khóa/Mở khóa điểm */}
        <div className="pt-3 border-t border-slate-100 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-slate-700">
              Danh sách tất cả các phòng thi ({rooms.length} phòng — Nhấn chọn phòng để nhập điểm):
            </div>
            {/* Nút khóa / mở khóa điểm phòng đang chọn */}
            {selectedRoom !== 'ALL' && activeBatch && activeSubject && (
              <div className="flex items-center gap-2">
                {isCurrentRoomLocked ? (
                  <button
                    type="button"
                    onClick={() => {
                      setShowUnlockPrompt(true);
                      setPinError(null);
                    }}
                    className="px-3.5 py-1.5 text-xs font-semibold text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-lg flex items-center gap-1.5 cursor-pointer"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    Mở khóa điểm Phòng {selectedRoom} (Quản lý)
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      onToggleRoomLock({
                        batchId: activeBatch.id,
                        subjectId: activeSubject.id,
                        roomName: selectedRoom,
                        locked: true,
                      })
                    }
                    className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-900 rounded-lg flex items-center gap-1.5 cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Khóa điểm Phòng {selectedRoom}
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {rooms.map((r) => {
              const rKey = `${activeBatch?.id}__${activeSubject?.id}__${r}`;
              const rLocked = !!db.lockedRooms[rKey];
              const rStudents = db.roomStudents.filter((s) => s.room === r);
              const rScored = rStudents.filter(
                (s) =>
                  currentScoresMap[s.id] !== null &&
                  currentScoresMap[s.id] !== undefined &&
                  Number.isFinite(currentScoresMap[s.id])
              ).length;
              const isCompleted = rStudents.length > 0 && rScored === rStudents.length;
              return (
                <button
                  key={r}
                  type="button"
                  onClick={() => setSelectedRoom(r)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    selectedRoom === r
                      ? 'bg-blue-700 text-white border-blue-700'
                      : isCompleted
                      ? 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {rLocked ? (
                    <Lock className="w-3 h-3 shrink-0" />
                  ) : isCompleted ? (
                    <CheckCircle2 className="w-3 h-3 shrink-0 text-emerald-600" />
                  ) : null}
                  <span>Phòng {r}</span>
                  <span className="font-mono tabular-nums opacity-85">
                    ({rScored}/{rStudents.length})
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setSelectedRoom('ALL')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                selectedRoom === 'ALL'
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <span>Tất cả phòng</span>
              <span className="font-mono tabular-nums opacity-85">
                ({db.roomStudents.length} HS)
              </span>
            </button>
          </div>
        </div>

        {/* Hộp thoại nhập mã Quản lý để mở khóa sửa điểm */}
        {showUnlockPrompt && (
          <form
            onSubmit={handleUnlockSubmit}
            className="p-4 bg-amber-50 border border-amber-300 rounded-xl space-y-2.5"
          >
            <div className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
              <Lock className="w-4 h-4 text-amber-800" />
              Xác thực Người quản lý để mở khóa sửa điểm Phòng {selectedRoom}
            </div>
            <p className="text-xs text-amber-900">
              Chỉ người quản lý mới có thể mở khóa để sửa điểm sau khi phòng thi đã khóa. Nhập mã PIN quản lý (mặc định: <code className="font-mono font-bold">1234</code>):
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="password"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Nhập mã quản lý..."
                aria-label="Nhập mã quản lý để mở khóa"
                className="px-3 py-1.5 text-xs bg-white border border-amber-400 rounded-lg text-slate-900"
                autoFocus
              />
              <button
                type="submit"
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-amber-800 hover:bg-amber-900 rounded-lg cursor-pointer"
              >
                Xác nhận mở khóa
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowUnlockPrompt(false);
                  setPinInput('');
                  setPinError(null);
                }}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer"
              >
                Hủy
              </button>
            </div>
            {pinError && <p className="text-xs font-semibold text-red-700">{pinError}</p>}
          </form>
        )}
      </section>

      {/* Thanh trạng thái tiến độ phòng & tìm kiếm học sinh */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-200">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            <span className="font-semibold text-slate-900">
              {selectedRoom === 'ALL' ? 'Toàn bộ phòng thi' : `Phòng thi ${selectedRoom}`}
            </span>
            <span className="text-slate-300">·</span>
            <span className="text-slate-600">
              Tổng số:{' '}
              <strong className="font-mono tabular-nums text-slate-900">
                {roomStats.totalStudents}
              </strong>
            </span>
            <span className="text-slate-300">·</span>
            <span className="text-emerald-700 font-semibold">
              Đã nhập điểm:{' '}
              <strong className="font-mono tabular-nums">{roomStats.scoredCount}</strong>
            </span>
            <span className="text-slate-300">·</span>
            <span className="text-amber-700 font-semibold">
              Chưa nhập điểm:{' '}
              <strong className="font-mono tabular-nums">{roomStats.unscoredCount}</strong>
            </span>
            <span className="text-slate-300">·</span>
            <span className="text-slate-600">
              Điểm TB:{' '}
              <strong className="font-mono tabular-nums text-blue-700">
                {roomStats.averageScore !== null ? formatScoreVN(roomStats.averageScore) : '—'}
              </strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Bộ lọc nhanh theo Khối trong phòng thi (1 phòng thi có 2 khối thi) */}
            {gradesInSelectedRoom.length > 0 && (
              <div className="flex items-center gap-1 p-1 bg-blue-50 border border-blue-200 rounded-lg">
                <button
                  type="button"
                  onClick={() => setGradeFilter('ALL')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    gradeFilter === 'ALL'
                      ? 'bg-blue-700 text-white font-semibold'
                      : 'text-blue-900 hover:bg-blue-100'
                  }`}
                >
                  Cả {gradesInSelectedRoom.length} khối ({roomStudentsOnly.length})
                </button>
                {gradesInSelectedRoom.map((g) => (
                  <button
                    key={g.gradeName}
                    type="button"
                    onClick={() => setGradeFilter(g.gradeName)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      gradeFilter === g.gradeName
                        ? 'bg-blue-700 text-white font-semibold'
                        : 'text-blue-900 hover:bg-blue-100'
                    }`}
                  >
                    {g.gradeName} ({g.count})
                  </button>
                ))}
              </div>
            )}

            <div className="relative w-60">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm HS theo SBD, họ tên, lớp..."
                aria-label="Tìm học sinh để nhập hoặc sửa điểm"
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'ALL', label: 'Tất cả' },
                  { id: 'UNSCORED', label: 'Chưa nhập' },
                  { id: 'SCORED', label: 'Đã nhập' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setStatusFilter(t.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    statusFilter === t.id
                      ? 'bg-white text-slate-900 shadow-xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* BẢNG NHẬP ĐIỂM CHÍNH: | STT | SBD | Họ và tên | Ngày sinh | Giới tính | Lớp | Điểm | */}
        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
                <th className="py-2.5 px-3 w-14">STT</th>
                <th className="py-2.5 px-3 w-28">SBD</th>
                <th className="py-2.5 px-3">Họ và tên</th>
                <th className="py-2.5 px-3 w-32">Ngày sinh</th>
                <th className="py-2.5 px-3 w-24">Giới tính</th>
                <th className="py-2.5 px-3 w-24">Lớp</th>
                {selectedRoom === 'ALL' && <th className="py-2.5 px-3 w-24">Phòng</th>}
                <th className="py-2.5 px-3 w-44">Điểm ({activeSubject?.name})</th>
                <th className="py-2.5 px-3 w-44">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {displayedStudents.length === 0 ? (
                <tr>
                  <td colSpan={selectedRoom === 'ALL' ? 9 : 8} className="py-8 text-center text-xs text-slate-500">
                    Không có học sinh nào khớp với bộ lọc hiện tại.
                  </td>
                </tr>
              ) : (
                displayedStudents.map((st, idx) => {
                  const savedScore = currentScoresMap[st.id];
                  const hasSavedScore =
                    savedScore !== null &&
                    savedScore !== undefined &&
                    Number.isFinite(savedScore);
                  const draftVal = draftInputs[st.id] ?? '';
                  const errText = rowErrors[st.id];
                  const rowLockKey = `${activeBatch?.id}__${activeSubject?.id}__${st.room}`;
                  const isRowLocked = !!db.lockedRooms[rowLockKey];

                  return (
                    <tr
                      key={st.id}
                      className={`transition-colors ${
                        errText
                          ? 'bg-red-50/70'
                          : hasSavedScore
                          ? 'hover:bg-slate-50'
                          : 'bg-amber-50/20 hover:bg-slate-50'
                      }`}
                    >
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
                      {selectedRoom === 'ALL' && (
                        <td className="py-2 px-3 font-mono tabular-nums text-blue-700 font-semibold">
                          {st.room}
                        </td>
                      )}
                      <td className="py-1.5 px-3">
                        <input
                          ref={(el) => {
                            inputRefs.current[st.id] = el;
                          }}
                          type="text"
                          inputMode="decimal"
                          disabled={isRowLocked}
                          value={draftVal}
                          aria-label={`Điểm môn ${activeSubject?.name} của ${st.fullName} SBD ${st.sbd}`}
                          placeholder={isRowLocked ? 'Đã khóa' : 'VD: 85 → 8,5'}
                          onChange={(e) => handleInputChange(st.id, e.target.value, st.room)}
                          onBlur={() => handleInputBlur(st.id)}
                          onKeyDown={(e) => handleInputKeyDown(e, idx, st.id)}
                          className={`w-28 px-2.5 py-1.5 text-sm font-mono tabular-nums font-bold text-right rounded-lg border transition-colors focus:outline-none focus:ring-2 ${
                            isRowLocked
                              ? 'bg-slate-100 text-slate-500 border-slate-200 cursor-not-allowed'
                              : errText
                              ? 'bg-white text-red-700 border-red-500 focus:ring-red-500'
                              : hasSavedScore
                              ? 'bg-white text-blue-900 border-blue-300 focus:ring-blue-600'
                              : 'bg-white text-slate-900 border-slate-300 focus:ring-blue-600'
                          }`}
                        />
                      </td>
                      <td className="py-2 px-3 text-xs">
                        {errText ? (
                          <div className="flex items-center gap-1 text-red-700 font-semibold">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>{errText}</span>
                          </div>
                        ) : isRowLocked ? (
                          <span className="inline-flex items-center gap-1 text-slate-500 font-medium">
                            <Lock className="w-3.5 h-3.5" /> Đã khóa ({hasSavedScore ? formatScoreVN(savedScore) : 'Trống'})
                          </span>
                        ) : hasSavedScore ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Đã nhập ({formatScoreVN(savedScore)})
                          </span>
                        ) : (
                          <span className="text-slate-400">Chưa nhập điểm</span>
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

import React, { useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  BarChart3,
  Building2,
  ClipboardEdit,
  Download,
  FileSpreadsheet,
  Home,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import {
  AppDatabaseState,
  ClassListStudent,
  ColumnMappingClass,
  ColumnMappingRoom,
  ExamBatch,
  ExamRoomStudent,
  ExamSubject,
  ScoreEditLogEntry,
  TransferAuditLogEntry,
} from './types/exam';
import {
  createStandardSubjectsForBatch,
  exportDatabaseBackupJson,
  loadDatabaseFromLocalStorage,
  saveDatabaseToLocalStorage,
} from './utils/storageService';
import { HomeView } from './components/HomeView';
import { DataInputView } from './components/DataInputView';
import { RoomListView } from './components/RoomListView';
import { ScoreEntryView } from './components/ScoreEntryView';
import { StatisticsView } from './components/StatisticsView';
import { ReconciliationView } from './components/ReconciliationView';
import { TransferView } from './components/TransferView';
import { ReportsExportView } from './components/ReportsExportView';

type NavTabId =
  | 'home'
  | 'data-input'
  | 'rooms'
  | 'score-entry'
  | 'statistics'
  | 'reconciliation'
  | 'transfer'
  | 'reports';

const NAV_ITEMS: { id: NavTabId; index: string; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'home', index: '01', label: 'Trang chủ', icon: Home },
  { id: 'data-input', index: '02', label: 'Dữ liệu đầu vào', icon: Upload },
  { id: 'rooms', index: '03', label: 'Danh sách phòng thi', icon: Building2 },
  { id: 'score-entry', index: '04', label: 'Nhập điểm', icon: ClipboardEdit },
  { id: 'statistics', index: '05', label: 'Thống kê điểm', icon: BarChart3 },
  { id: 'reconciliation', index: '06', label: 'Đối chiếu học sinh', icon: ShieldCheck },
  { id: 'transfer', index: '07', label: 'Kết chuyển điểm', icon: ArrowRightLeft },
  { id: 'reports', index: '08', label: 'Báo cáo và Xuất Excel', icon: FileSpreadsheet },
];

export default function App() {
  const [db, setDb] = useState<AppDatabaseState>(() => loadDatabaseFromLocalStorage());
  const [activeTab, setActiveTab] = useState<NavTabId>('home');
  const [jumpRoom, setJumpRoom] = useState<string | undefined>(undefined);

  // Tự động lưu xuống localStorage mỗi khi dữ liệu thay đổi
  useEffect(() => {
    saveDatabaseToLocalStorage(db);
  }, [db]);

  const handleSelectBatch = (batchId: string) => {
    setDb((prev) => {
      const batchSubjects = prev.subjects.filter((s) => s.batchId === batchId);
      const nextSubjId = batchSubjects[0]?.id || prev.activeSubjectId;
      return {
        ...prev,
        activeBatchId: batchId,
        activeSubjectId: nextSubjId,
        lastSavedAt: new Date().toISOString(),
      };
    });
  };

  const handleSelectSubject = (subjectId: string) => {
    setDb((prev) => ({
      ...prev,
      activeSubjectId: subjectId,
      lastSavedAt: new Date().toISOString(),
    }));
  };

  const handleAddBatch = (newBatch: ExamBatch) => {
    const defaultSubjectsForBatch = createStandardSubjectsForBatch(newBatch.id, false);

    setDb((prev) => ({
      ...prev,
      batches: [newBatch, ...prev.batches],
      activeBatchId: newBatch.id,
      subjects: [...prev.subjects, ...defaultSubjectsForBatch],
      activeSubjectId: defaultSubjectsForBatch[0].id,
      lastSavedAt: new Date().toISOString(),
    }));
  };

  const handleAddSubject = (newSubject: ExamSubject) => {
    setDb((prev) => ({
      ...prev,
      subjects: [...prev.subjects, newSubject],
      activeSubjectId: newSubject.id,
      lastSavedAt: new Date().toISOString(),
    }));
  };

  const handleConfirmRoomData = (params: {
    students: ExamRoomStudent[];
    headers: string[];
    fileName: string;
    mapping: ColumnMappingRoom;
  }) => {
    setDb((prev) => ({
      ...prev,
      roomStudents: params.students,
      roomRawHeaders: params.headers,
      roomFileName: params.fileName,
      roomColumnMapping: params.mapping,
      lastSavedAt: new Date().toISOString(),
    }));
  };

  const handleConfirmClassData = (params: {
    students: ClassListStudent[];
    headers: string[];
    fileName: string;
    mapping: ColumnMappingClass;
  }) => {
    setDb((prev) => ({
      ...prev,
      classStudents: params.students,
      classRawHeaders: params.headers,
      classFileName: params.fileName,
      classColumnMapping: params.mapping,
      lastSavedAt: new Date().toISOString(),
    }));
  };

  const handleClearRoomData = () => {
    setDb((prev) => ({
      ...prev,
      roomStudents: [],
      roomRawHeaders: [],
      roomFileName: '',
      scoresByBatchSubject: {},
      lockedRooms: {},
      lastSavedAt: new Date().toISOString(),
    }));
  };

  const handleClearClassData = () => {
    setDb((prev) => ({
      ...prev,
      classStudents: [],
      classRawHeaders: [],
      classFileName: '',
      lastSavedAt: new Date().toISOString(),
    }));
  };

  // Lưu ngay xuống bộ nhớ trình duyệt (ngoài cơ chế tự lưu sau mỗi thay đổi)
  const handleSaveNow = (): boolean => saveDatabaseToLocalStorage(db);

  // Xóa điểm hàng loạt của các học sinh được chọn (1 phòng hoặc toàn bộ phòng)
  const handleClearScores = (params: {
    batchId: string;
    subjectId: string;
    studentIds: string[];
  }): number => {
    const { batchId, subjectId, studentIds } = params;
    let clearedCount = 0;
    setDb((prev) => {
      const key = `${batchId}__${subjectId}`;
      const existingMap = prev.scoresByBatchSubject[key] || {};
      const nextMap = { ...existingMap };
      const subject = prev.subjects.find((s) => s.id === subjectId);
      const newLogs: ScoreEditLogEntry[] = [];

      for (const studentId of studentIds) {
        const oldScore = existingMap[studentId] ?? null;
        if (oldScore === null || oldScore === undefined) continue;
        nextMap[studentId] = null;
        clearedCount += 1;
        const student = prev.roomStudents.find((s) => s.id === studentId);
        if (student && subject) {
          newLogs.push({
            id: `edit_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            timestamp: new Date().toISOString(),
            batchId,
            subjectId,
            subjectName: subject.name,
            room: student.room,
            sbd: student.sbd,
            studentName: student.fullName,
            oldScore,
            newScore: null,
            action: 'XOA_DIEM',
          });
        }
      }

      if (clearedCount === 0) return prev;

      return {
        ...prev,
        scoresByBatchSubject: { ...prev.scoresByBatchSubject, [key]: nextMap },
        scoreEditLogs: [...newLogs, ...prev.scoreEditLogs].slice(0, 300),
      };
    });
    return clearedCount;
  };

  const handleUpdateScore = (params: {
    batchId: string;
    subjectId: string;
    studentId: string;
    newScore: number | null;
  }) => {
    const { batchId, subjectId, studentId, newScore } = params;
    setDb((prev) => {
      const key = `${batchId}__${subjectId}`;
      const existingMap = prev.scoresByBatchSubject[key] || {};
      const oldScore = existingMap[studentId] ?? null;
      if (oldScore === newScore) return prev;

      const student = prev.roomStudents.find((s) => s.id === studentId);
      const subject = prev.subjects.find((s) => s.id === subjectId);

      let nextEditLogs = prev.scoreEditLogs;
      if (student && subject) {
        const logEntry: ScoreEditLogEntry = {
          id: `edit_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          timestamp: new Date().toISOString(),
          batchId,
          subjectId,
          subjectName: subject.name,
          room: student.room,
          sbd: student.sbd,
          studentName: student.fullName,
          oldScore,
          newScore,
          action:
            oldScore === null && newScore !== null
              ? 'NHAP_MOI'
              : newScore === null
              ? 'XOA_DIEM'
              : 'SUA_DIEM',
        };
        nextEditLogs = [logEntry, ...prev.scoreEditLogs].slice(0, 300);
      }

      return {
        ...prev,
        scoresByBatchSubject: {
          ...prev.scoresByBatchSubject,
          [key]: {
            ...existingMap,
            [studentId]: newScore,
          },
        },
        scoreEditLogs: nextEditLogs,
        lastSavedAt: new Date().toISOString(),
      };
    });
  };

  const handleToggleRoomLock = (params: {
    batchId: string;
    subjectId: string;
    roomName: string;
    locked: boolean;
  }) => {
    const lockKey = `${params.batchId}__${params.subjectId}__${params.roomName}`;
    setDb((prev) => ({
      ...prev,
      lockedRooms: {
        ...prev.lockedRooms,
        [lockKey]: params.locked,
      },
      lastSavedAt: new Date().toISOString(),
    }));
  };

  const handleUpdateManagerPin = (newPin: string) => {
    setDb((prev) => ({
      ...prev,
      managerPin: newPin,
      lastSavedAt: new Date().toISOString(),
    }));
  };

  const handleCommitTransfer = (params: {
    updatedClassStudents: ClassListStudent[];
    auditEntries: TransferAuditLogEntry[];
  }) => {
    setDb((prev) => ({
      ...prev,
      classStudents: params.updatedClassStudents,
      transferLogs: [...params.auditEntries, ...prev.transferLogs],
      lastSavedAt: new Date().toISOString(),
    }));
  };

  const handleRestoreDatabase = (newState: AppDatabaseState) => {
    setDb({
      ...newState,
      lastSavedAt: new Date().toISOString(),
    });
  };

  const handleJumpToRoomScoreEntry = (roomName: string) => {
    setJumpRoom(roomName);
    setActiveTab('score-entry');
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="flex items-center justify-between gap-8 px-6 py-3.5 bg-white border-b border-slate-200 sticky top-0 z-20">
        <a
          href="#trang-chu"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('home');
          }}
          className="text-base font-bold tracking-tight text-blue-900 whitespace-nowrap shrink-0"
        >
          HỆ THỐNG NHẬP ĐIỂM THI & KẾT CHUYỂN LỚP THCS
        </a>

        <nav
          aria-label="Điều hướng nhanh"
          className="hidden xl:flex items-center gap-6 text-sm font-medium text-slate-600"
        >
          <a
            href="#du-lieu"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('data-input');
            }}
            className="hover:text-blue-700 hover:underline transition-colors whitespace-nowrap shrink-0"
          >
            Dữ liệu đầu vào
          </a>
          <a
            href="#nhap-diem"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('score-entry');
            }}
            className="hover:text-blue-700 hover:underline transition-colors whitespace-nowrap shrink-0"
          >
            Nhập điểm
          </a>
          <a
            href="#doi-chieu"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('reconciliation');
            }}
            className="hover:text-blue-700 hover:underline transition-colors whitespace-nowrap shrink-0"
          >
            Đối chiếu 4 trường
          </a>
          <a
            href="#ket-chuyen"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('transfer');
            }}
            className="hover:text-blue-700 hover:underline transition-colors whitespace-nowrap shrink-0"
          >
            Kết chuyển điểm
          </a>
          <a
            href="#xuat-excel"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('reports');
            }}
            className="hover:text-blue-700 hover:underline transition-colors whitespace-nowrap shrink-0"
          >
            Xuất Excel
          </a>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => exportDatabaseBackupJson(db)}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Sao lưu dữ liệu
          </button>
        </div>
      </header>

      {/* Workspace Canvas: Sidebar navigation (260px) + Main content viewport */}
      <div className="flex-1 flex flex-col lg:flex-row">
        <aside className="w-full lg:w-64 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 shrink-0">
          <div className="p-4">
            <div className="text-[11px] font-bold text-slate-400 tracking-wider mb-2 px-2">
              DANH MỤC CHỨC NĂNG (8 MỤC)
            </div>
            <nav aria-label="Danh mục chính" className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-1 gap-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-semibold transition-colors text-left cursor-pointer whitespace-nowrap ${
                      isActive
                        ? 'bg-blue-700 text-white'
                        : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-blue-700'}`} />
                    <span className="font-mono text-[11px] opacity-75">{item.index}.</span>
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        </aside>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {activeTab === 'home' && (
            <HomeView
              db={db}
              onNavigate={(tab) => setActiveTab(tab as NavTabId)}
              onSelectBatch={handleSelectBatch}
              onSelectSubject={handleSelectSubject}
              onAddBatch={handleAddBatch}
              onAddSubject={handleAddSubject}
            />
          )}

          {activeTab === 'data-input' && (
            <DataInputView
              db={db}
              onConfirmRoomData={handleConfirmRoomData}
              onConfirmClassData={handleConfirmClassData}
              onClearRoomData={handleClearRoomData}
              onClearClassData={handleClearClassData}
            />
          )}

          {activeTab === 'rooms' && (
            <RoomListView
              db={db}
              onSelectSubject={handleSelectSubject}
              onJumpToRoomScoreEntry={handleJumpToRoomScoreEntry}
              onNavigate={(tab) => setActiveTab(tab as NavTabId)}
            />
          )}

          {activeTab === 'score-entry' && (
            <ScoreEntryView
              db={db}
              initialRoom={jumpRoom}
              onSelectBatch={handleSelectBatch}
              onSelectSubject={handleSelectSubject}
              onUpdateScore={handleUpdateScore}
              onClearScores={handleClearScores}
              onSaveNow={handleSaveNow}
              onToggleRoomLock={handleToggleRoomLock}
              onUpdateManagerPin={handleUpdateManagerPin}
              onNavigate={(tab) => setActiveTab(tab as NavTabId)}
            />
          )}

          {activeTab === 'statistics' && (
            <StatisticsView
              db={db}
              onSelectBatch={handleSelectBatch}
              onSelectSubject={handleSelectSubject}
            />
          )}

          {activeTab === 'reconciliation' && (
            <ReconciliationView
              db={db}
              onSelectBatch={handleSelectBatch}
              onSelectSubject={handleSelectSubject}
              onNavigate={(tab) => setActiveTab(tab as NavTabId)}
            />
          )}

          {activeTab === 'transfer' && (
            <TransferView
              db={db}
              onSelectBatch={handleSelectBatch}
              onSelectSubject={handleSelectSubject}
              onCommitTransfer={handleCommitTransfer}
              onNavigate={(tab) => setActiveTab(tab as NavTabId)}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsExportView
              db={db}
              onSelectBatch={handleSelectBatch}
              onSelectSubject={handleSelectSubject}
              onRestoreDatabase={handleRestoreDatabase}
            />
          )}
        </main>
      </div>
    </div>
  );
}

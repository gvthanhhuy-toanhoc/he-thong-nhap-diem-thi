import { AppDatabaseState, ExamBatch, ExamSubject } from '../types/exam';

const STORAGE_KEY = 'THCS_EXAM_SCORE_MANAGEMENT_DB_V1';

export const STANDARD_SUBJECT_DEFINITIONS: {
  idSuffix: string;
  name: string;
  code: string;
  targetColumnName: string;
}[] = [
  { idSuffix: 'toan', name: 'Toán', code: 'TOAN', targetColumnName: 'Điểm Toán' },
  { idSuffix: 'van', name: 'Văn', code: 'VAN', targetColumnName: 'Điểm Văn' },
  { idSuffix: 'khtn', name: 'KHTN', code: 'KHTN', targetColumnName: 'Điểm KHTN' },
  { idSuffix: 'lsdl', name: 'LSĐL', code: 'LSDL', targetColumnName: 'Điểm LSĐL' },
  { idSuffix: 'cnghe', name: 'C Nghệ', code: 'CNGHE', targetColumnName: 'Điểm C Nghệ' },
  { idSuffix: 'gdcd', name: 'GDCD', code: 'GDCD', targetColumnName: 'Điểm GDCD' },
  { idSuffix: 'tin', name: 'Tin', code: 'TIN', targetColumnName: 'Điểm Tin' },
  { idSuffix: 'tienganh', name: 'Tiếng Anh', code: 'ANH', targetColumnName: 'Điểm Tiếng Anh' },
];

export function createStandardSubjectsForBatch(batchId: string, isDefaultBatch = false): ExamSubject[] {
  return STANDARD_SUBJECT_DEFINITIONS.map((def) => ({
    id: isDefaultBatch ? `subj_${def.idSuffix}` : `subj_${def.idSuffix}_${batchId}`,
    batchId,
    name: def.name,
    code: def.code,
    targetColumnName: def.targetColumnName,
    minScore: 0,
    maxScore: 10,
  }));
}

/**
 * Đồng bộ danh sách môn thi của mỗi đợt thi để luôn có đủ 8 môn chuẩn:
 * Toán, Văn, KHTN, LSĐL, C Nghệ, GDCD, Tin, Tiếng Anh
 * đồng thời giữ nguyên các môn tự thêm hoặc dữ liệu điểm đã nhập.
 */
function normalizeSubjectsList(batches: ExamBatch[], existingSubjects: ExamSubject[]): ExamSubject[] {
  const defaultBatchId = batches[0]?.id || 'batch_hk1_cuoi';
  const result: ExamSubject[] = [];

  for (const batch of batches) {
    const isDefault = batch.id === 'batch_hk1_cuoi' || batch.id === defaultBatchId;
    const batchExisting = existingSubjects.filter((s) => s.batchId === batch.id);

    for (const std of STANDARD_SUBJECT_DEFINITIONS) {
      const expectedId = isDefault ? `subj_${std.idSuffix}` : `subj_${std.idSuffix}_${batch.id}`;
      // Tìm môn tương ứng nếu đã tồn tại từ phiên bản trước (VD: subj_nguvan -> subj_van)
      const found = batchExisting.find(
        (s) =>
          s.id === expectedId ||
          s.code === std.code ||
          (std.idSuffix === 'van' && s.id.includes('nguvan'))
      );

      if (found) {
        result.push({
          ...found,
          name: std.name,
          code: std.code,
          targetColumnName: std.targetColumnName,
        });
      } else {
        result.push({
          id: expectedId,
          batchId: batch.id,
          name: std.name,
          code: std.code,
          targetColumnName: std.targetColumnName,
          minScore: 0,
          maxScore: 10,
        });
      }
    }

    // Giữ lại các môn tùy chỉnh khác nếu người dùng đã tự thêm ngoài 8 môn chuẩn
    for (const s of batchExisting) {
      const alreadyIncluded = result.some((r) => r.id === s.id && r.batchId === batch.id);
      if (!alreadyIncluded) {
        result.push(s);
      }
    }
  }

  return result;
}

export function createInitialDatabaseState(): AppDatabaseState {
  const defaultBatchId = 'batch_hk1_cuoi';
  const defaultBatches: ExamBatch[] = [
    {
      id: defaultBatchId,
      name: 'Kiểm tra Cuối Học kỳ I',
      schoolYear: '2026 - 2027',
      semester: 'Học kỳ I',
      createdAt: new Date().toISOString(),
    },
    {
      id: 'batch_hk1_giua',
      name: 'Kiểm tra Giữa Học kỳ I',
      schoolYear: '2026 - 2027',
      semester: 'Học kỳ I',
      createdAt: new Date().toISOString(),
    },
    {
      id: 'batch_hk2_giua',
      name: 'Kiểm tra Giữa Học kỳ II',
      schoolYear: '2026 - 2027',
      semester: 'Học kỳ II',
      createdAt: new Date().toISOString(),
    },
    {
      id: 'batch_hk2_cuoi',
      name: 'Kiểm tra Cuối Học kỳ II',
      schoolYear: '2026 - 2027',
      semester: 'Học kỳ II',
      createdAt: new Date().toISOString(),
    },
  ];

  const allSubjects: ExamSubject[] = [];
  defaultBatches.forEach((b, idx) => {
    allSubjects.push(...createStandardSubjectsForBatch(b.id, idx === 0));
  });

  return {
    version: 2,
    lastSavedAt: new Date().toISOString(),
    managerPin: '1234',
    batches: defaultBatches,
    activeBatchId: defaultBatchId,
    subjects: allSubjects,
    activeSubjectId: 'subj_toan',
    roomStudents: [],
    roomRawHeaders: [],
    roomFileName: '',
    roomColumnMapping: {
      sbd: '',
      fullName: '',
      dob: '',
      gender: '',
      className: '',
      room: '',
      studentCode: '',
    },
    classStudents: [],
    classRawHeaders: [],
    classFileName: '',
    classColumnMapping: {
      stt: '',
      fullName: '',
      dob: '',
      gender: '',
      className: '',
      studentCode: '',
    },
    scoresByBatchSubject: {},
    lockedRooms: {},
    scoreEditLogs: [],
    transferLogs: [],
  };
}

export function loadDatabaseFromLocalStorage(): AppDatabaseState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return createInitialDatabaseState();
    }
    const parsed = JSON.parse(raw) as Partial<AppDatabaseState>;
    const base = createInitialDatabaseState();
    const batches =
      Array.isArray(parsed.batches) && parsed.batches.length > 0 ? parsed.batches : base.batches;
    const rawSubjects =
      Array.isArray(parsed.subjects) && parsed.subjects.length > 0
        ? parsed.subjects
        : base.subjects;
    const normalizedSubjects = normalizeSubjectsList(batches, rawSubjects);
    const activeBatchId = parsed.activeBatchId || base.activeBatchId;
    const activeBatchSubjects = normalizedSubjects.filter((s) => s.batchId === activeBatchId);
    const activeSubjectId =
      activeBatchSubjects.find((s) => s.id === parsed.activeSubjectId)?.id ||
      activeBatchSubjects[0]?.id ||
      base.activeSubjectId;

    return {
      ...base,
      ...parsed,
      version: 2,
      batches,
      activeBatchId,
      subjects: normalizedSubjects,
      activeSubjectId,
      roomStudents: Array.isArray(parsed.roomStudents) ? parsed.roomStudents : [],
      classStudents: Array.isArray(parsed.classStudents) ? parsed.classStudents : [],
      scoresByBatchSubject: parsed.scoresByBatchSubject || {},
      lockedRooms: parsed.lockedRooms || {},
      scoreEditLogs: Array.isArray(parsed.scoreEditLogs) ? parsed.scoreEditLogs : [],
      transferLogs: Array.isArray(parsed.transferLogs) ? parsed.transferLogs : [],
    };
  } catch {
    return createInitialDatabaseState();
  }
}

export function saveDatabaseToLocalStorage(state: AppDatabaseState): boolean {
  try {
    const payload: AppDatabaseState = {
      ...state,
      lastSavedAt: new Date().toISOString(),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function exportDatabaseBackupJson(state: AppDatabaseState) {
  const payload = JSON.stringify(
    {
      ...state,
      exportedAt: new Date().toISOString(),
      appTitle: 'HỆ THỐNG NHẬP ĐIỂM THI – THỐNG KÊ – KẾT CHUYỂN ĐIỂM THEO DANH SÁCH LỚP',
    },
    null,
    2
  );
  const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateStr = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `Sao_luu_He_thong_Diem_thi_THCS_${dateStr}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

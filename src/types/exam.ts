export interface ExamRoomStudent {
  /** Internal unique row ID in the imported room file */
  id: string;
  /** Original row index in the Excel sheet (0-based data row) */
  originalRowIndex: number;
  /** Số báo danh (preserved exactly as original) */
  sbd: string;
  /** Họ và tên học sinh (preserved exactly as original) */
  fullName: string;
  /** Ngày tháng năm sinh (preserved as original display string) */
  dob: string;
  /** Giới tính (preserved as original display string) */
  gender: string;
  /** Lớp (preserved as original display string) */
  className: string;
  /** Phòng thi (preserved as original display string) */
  room: string;
  /** Mã học sinh / Mã định danh nếu có */
  studentCode?: string;
  /** Toàn bộ dữ liệu gốc của dòng trong file Excel Danh sách phòng thi */
  rawRow: Record<string, unknown>;
}

export interface ClassListStudent {
  /** Internal unique row ID in the imported class list file */
  id: string;
  /** Original row index in the Excel sheet (0-based data row) */
  originalRowIndex: number;
  /** STT trong danh sách lớp gốc */
  stt: string | number;
  /** Họ và tên học sinh gốc */
  fullName: string;
  /** Ngày tháng năm sinh gốc */
  dob: string;
  /** Giới tính gốc */
  gender: string;
  /** Lớp gốc */
  className: string;
  /** Mã học sinh hoặc mã định danh nếu có */
  studentCode?: string;
  /** Điểm các môn đã được kết chuyển hoặc có sẵn trong danh sách lớp: { [subjectKey]: number } */
  subjectScores: Record<string, number | null>;
  /** Toàn bộ dữ liệu gốc của dòng trong file Excel Danh sách học sinh theo lớp */
  rawRow: Record<string, unknown>;
}

export interface ColumnMappingRoom {
  sbd: string;
  fullName: string;
  dob: string;
  gender: string;
  className: string;
  room: string;
  studentCode: string;
}

export interface ColumnMappingClass {
  stt: string;
  fullName: string;
  dob: string;
  gender: string;
  className: string;
  studentCode: string;
}

export interface ExamBatch {
  id: string;
  name: string;
  schoolYear: string;
  semester: string;
  createdAt: string;
}

export interface ExamSubject {
  id: string;
  batchId: string;
  name: string;
  code: string;
  /** Tên cột sẽ ghi vào file Danh sách lớp khi kết chuyển (VD: "Điểm Toán", "Toán") */
  targetColumnName: string;
  minScore: number;
  maxScore: number;
}

/**
 * 9 trạng thái đối chiếu theo đúng Mục VII:
 * - MATCHED: Đã khớp chính xác
 * - NOT_FOUND: Không tìm thấy học sinh
 * - WRONG_DOB: Sai ngày sinh
 * - WRONG_GENDER: Sai giới tính
 * - WRONG_CLASS: Sai lớp
 * - DUPLICATE: Trùng thông tin (từ 2 HS lớp cùng khớp 4 trường, hoặc HS xuất hiện nhiều lần trong phòng thi của cùng môn, hoặc mã định danh mâu thuẫn)
 * - MISSING_DATA: Thiếu dữ liệu (thiếu bất kỳ trường nào trong 4 trường bắt buộc ở phòng thi)
 * - NO_SCORE: Chưa nhập điểm
 * - SCORE_EXISTS: Điểm đã tồn tại trong danh sách lớp (nhưng 4 trường thông tin khớp chính xác 1-1)
 */
export type MatchStatusCode =
  | 'MATCHED'
  | 'SCORE_EXISTS'
  | 'NO_SCORE'
  | 'NOT_FOUND'
  | 'WRONG_DOB'
  | 'WRONG_GENDER'
  | 'WRONG_CLASS'
  | 'DUPLICATE'
  | 'MISSING_DATA';

export interface StudentReconciliationItem {
  roomStudent: ExamRoomStudent;
  score: number | null;
  status: MatchStatusCode;
  statusLabel: string;
  statusReason: string;
  matchedClassStudent: ClassListStudent | null;
  existingClassScore: number | null;
  canTransfer: boolean;
  needsOverwriteConfirm: boolean;
  candidateClassStudents: ClassListStudent[];
}

export interface ScoreBracketStat {
  index: number;
  label: string;
  shortLabel: string;
  min: number;
  max: number;
  inclusiveMax: boolean;
  count: number;
  percentage: number;
}

export interface ScoreStatisticsSummary {
  totalStudents: number;
  scoredCount: number;
  unscoredCount: number;
  averageScore: number | null;
  highestScore: number | null;
  lowestScore: number | null;
  brackets: ScoreBracketStat[];
}

export interface ScoreEditLogEntry {
  id: string;
  timestamp: string;
  batchId: string;
  subjectId: string;
  subjectName: string;
  room: string;
  sbd: string;
  studentName: string;
  oldScore: number | null;
  newScore: number | null;
  action: 'NHAP_MOI' | 'SUA_DIEM' | 'XOA_DIEM';
}

export interface TransferAuditLogEntry {
  id: string;
  timestamp: string;
  batchId: string;
  batchName: string;
  subjectId: string;
  subjectName: string;
  scopeDescription: string;
  roomsIncluded: string[];
  transferredCount: number;
  overwrittenCount: number;
  untransferredCount: number;
  verificationNeededCases: {
    sbd: string;
    fullName: string;
    className: string;
    room: string;
    statusLabel: string;
    reason: string;
  }[];
  overwrittenDetails: {
    sbd: string;
    fullName: string;
    className: string;
    oldScore: number;
    newScore: number;
  }[];
}

export interface AppDatabaseState {
  version: number;
  lastSavedAt: string;
  managerPin: string;
  batches: ExamBatch[];
  activeBatchId: string;
  subjects: ExamSubject[];
  activeSubjectId: string;
  /** Danh sách HS phòng thi */
  roomStudents: ExamRoomStudent[];
  roomRawHeaders: string[];
  roomFileName: string;
  roomColumnMapping: ColumnMappingRoom;
  /** Danh sách HS theo lớp */
  classStudents: ClassListStudent[];
  classRawHeaders: string[];
  classFileName: string;
  classColumnMapping: ColumnMappingClass;
  /**
   * Điểm thi lưu độc lập theo từng đợt thi + từng môn thi + từng học sinh phòng thi:
   * key: `${batchId}__${subjectId}` -> Record<roomStudentId, number | null>
   */
  scoresByBatchSubject: Record<string, Record<string, number | null>>;
  /**
   * Trạng thái khóa điểm theo từng đợt thi + môn thi + phòng thi:
   * key: `${batchId}__${subjectId}__${roomName}` -> boolean
   */
  lockedRooms: Record<string, boolean>;
  /** Nhật ký sửa điểm */
  scoreEditLogs: ScoreEditLogEntry[];
  /** Nhật ký kết chuyển điểm */
  transferLogs: TransferAuditLogEntry[];
}

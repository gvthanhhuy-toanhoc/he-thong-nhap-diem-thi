import {
  ClassListStudent,
  ExamRoomStudent,
  MatchStatusCode,
  ScoreBracketStat,
  ScoreStatisticsSummary,
  StudentReconciliationItem,
} from '../types/exam';

/**
 * Chuẩn hóa họ và tên học sinh:
 * - Đưa về chuẩn Unicode NFC (tránh lệch dựng sẵn vs tổ hợp tiếng Việt)
 * - Loại bỏ khoảng trắng thừa ở đầu và cuối
 * - Chuẩn hóa khoảng trắng giữa các từ (1 khoảng trắng duy nhất)
 * - Không phân biệt chữ hoa và chữ thường
 */
export function normalizeName(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  const str = String(raw).normalize('NFC').trim();
  if (!str) return '';
  return str.replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Chuẩn hóa ngày tháng năm sinh để so sánh cùng một ngày thực tế.
 * Không tự suy đoán khi dữ liệu thiếu.
 * Hỗ trợ:
 * - DD/MM/YYYY, D/M/YYYY, DD-MM-YYYY, DD.MM.YYYY
 * - YYYY-MM-DD, YYYY/MM/DD
 * - Số serial ngày của Excel (ví dụ 40500)
 */
export function normalizeDob(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 10000 && raw < 60000) {
    // Excel serial date (base 1899-12-30)
    const utcDays = Math.floor(raw - 25569);
    const utcValue = utcDays * 86400 * 1000;
    const dateInfo = new Date(utcValue);
    if (!Number.isNaN(dateInfo.getTime())) {
      const d = String(dateInfo.getUTCDate()).padStart(2, '0');
      const m = String(dateInfo.getUTCMonth() + 1).padStart(2, '0');
      const y = String(dateInfo.getUTCFullYear());
      return `${d}/${m}/${y}`;
    }
  }

  const str = String(raw).normalize('NFC').trim();
  if (!str) return '';

  // Check if numeric string representing Excel date serial
  if (/^\d{5}$/.test(str)) {
    const num = Number(str);
    if (num > 15000 && num < 55000) {
      return normalizeDob(num);
    }
  }

  // Match DD/MM/YYYY or D/M/YYYY with /, -, .
  const dmyMatch = str.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12 && year >= 1990 && year <= 2035) {
      return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
    }
  }

  // Match YYYY-MM-DD or YYYY/MM/DD
  const ymdMatch = str.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})$/);
  if (ymdMatch) {
    const year = Number(ymdMatch[1]);
    const month = Number(ymdMatch[2]);
    const day = Number(ymdMatch[3]);
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12 && year >= 1990 && year <= 2035) {
      return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
    }
  }

  // Return normalized whitespace lowercase string if it does not match standard full date
  // Note: If only year or partial string, keep it exact so it won't falsely match a full date
  return str.replace(/\s+/g, '');
}

/**
 * Chuẩn hóa cách ghi giới tính như Nam/Nữ nếu hai cách ghi tương đương.
 * Không tự suy đoán nếu trống hoặc không rõ.
 */
export function normalizeGender(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  const str = String(raw).normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
  if (!str) return '';
  if (str === 'nam' || str === 'male' || str === 'm') return 'nam';
  if (str === 'nữ' || str === 'nu' || str === 'female' || str === 'f') return 'nữ';
  return str;
}

/**
 * Chuẩn hóa khoảng trắng của tên lớp nhưng không được nhầm giữa các lớp khác nhau.
 * Ví dụ: " 6A1 " -> "6a1", "6 A1" -> "6 a1", "Lớp 6A1" -> "6a1"
 */
export function normalizeClassName(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  let str = String(raw).normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
  if (!str) return '';
  if (str.startsWith('lớp ')) {
    str = str.slice(4).trim();
  } else if (str.startsWith('lop ')) {
    str = str.slice(4).trim();
  }
  return str.replace(/\s+/g, '');
}

/**
 * Chuẩn hóa mã định danh / mã học sinh (nếu có)
 */
export function normalizeStudentCode(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  return String(raw).normalize('NFC').trim().replace(/\s+/g, '').toUpperCase();
}

/**
 * Suy luận Khối thi (Khối 6, Khối 7, Khối 8, Khối 9) từ tên lớp (VD: "6A1" -> "Khối 6", "8A2" -> "Khối 8")
 */
export function extractGradeFromClassName(rawClassName: unknown): string {
  const clean = normalizeClassName(rawClassName);
  if (!clean) return '';
  const m = clean.match(/^([6789])/);
  if (m) return `Khối ${m[1]}`;
  const m2 = String(rawClassName ?? '')
    .normalize('NFC')
    .trim()
    .match(/khối\s*([6789])/i);
  if (m2) return `Khối ${m2[1]}`;
  return '';
}

/**
 * Tự động thêm dấu phẩy thập phân khi giáo viên gõ nhanh điểm (VD: gõ "85" -> "8,5", "675" -> "6,75", "05" -> "0,5", "10" -> "10")
 */
export function autoFormatScoreTyping(
  rawInput: string,
  previousDraft = '',
  maxScore = 10
): string {
  const trimmed = rawInput.replace(/\s+/g, '');
  if (trimmed === '') return '';

  // Đổi dấu chấm sang dấu phẩy để hiển thị thống nhất kiểu Việt Nam
  const withComma = trimmed.replace(/\./g, ',');

  // Nếu người dùng vừa nhấn Backspace xóa chữ số sau dấu phẩy (VD: từ "8,5" xóa còn "8,") -> xóa luôn dấu phẩy thành "8"
  if (
    previousDraft.includes(',') &&
    withComma.length < previousDraft.length &&
    /^\d+,$/.test(withComma)
  ) {
    return withComma.slice(0, -1);
  }

  // Nếu chuỗi chỉ gồm các chữ số (không có dấu phẩy, không có dấu trừ) và thang điểm 10
  if (maxScore === 10 && /^\d+$/.test(withComma)) {
    if (withComma.length === 2) {
      if (withComma === '10') return '10';
      return `${withComma[0]},${withComma[1]}`;
    }
    if (withComma.length === 3) {
      if (withComma === '100') return '10';
      return `${withComma[0]},${withComma.slice(1)}`;
    }
  }

  return withComma;
}

/**
 * Phân tích chuỗi điểm nhập vào (hỗ trợ cả dấu chấm, dấu phẩy thập phân và kiểu gõ tắt tự thêm dấu phẩy: "85" -> 8.5, "675" -> 6.75, "4,5", "0", "10")
 */
export function parseScoreInput(
  rawInput: string | number | null | undefined,
  minScore = 0,
  maxScore = 10
): {
  isEmpty: boolean;
  isValid: boolean;
  value: number | null;
  errorMessage: string | null;
} {
  if (rawInput === null || rawInput === undefined) {
    return { isEmpty: true, isValid: true, value: null, errorMessage: null };
  }
  const str = String(rawInput).trim();
  if (str === '') {
    return { isEmpty: true, isValid: true, value: null, errorMessage: null };
  }

  // Hỗ trợ tự động hiểu số có 2-3 chữ số nguyên trên thang 10 (VD: "85" -> "8,5", "675" -> "6,75", "05" -> "0,5")
  const autoFormatted =
    typeof rawInput === 'string' && maxScore === 10 && /^\d{2,3}$/.test(str)
      ? autoFormatScoreTyping(str, '', maxScore)
      : str;

  const normalized = autoFormatted.replace(/,/g, '.');
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) {
    return {
      isEmpty: false,
      isValid: false,
      value: null,
      errorMessage: 'Điểm nhập vào không đúng định dạng số (ví dụ hợp lệ: 8, 85 -> 8,5, 6,75).',
    };
  }

  const num = Number(normalized);
  if (!Number.isFinite(num)) {
    return {
      isEmpty: false,
      isValid: false,
      value: null,
      errorMessage: 'Giá trị điểm không hợp lệ.',
    };
  }

  if (num < minScore || num > maxScore) {
    return {
      isEmpty: false,
      isValid: false,
      value: num,
      errorMessage: `Điểm nằm ngoài thang điểm quy định (${minScore} đến ${maxScore}).`,
    };
  }

  const rounded = Math.round(num * 100) / 100;
  return {
    isEmpty: false,
    isValid: true,
    value: rounded,
    errorMessage: null,
  };
}

/**
 * Định dạng hiển thị điểm theo chuẩn tiếng Việt (dùng dấu phẩy cho số thập phân, VD: 6,75)
 */
export function formatScoreVN(score: number | null | undefined): string {
  if (score === null || score === undefined || !Number.isFinite(score)) return '';
  return String(Math.round(score * 100) / 100).replace('.', ',');
}

/**
 * Thống kê phân loại điểm tự động theo đúng 6 khoảng điểm quy định (Mục V):
 * - Nhóm 1: 0 <= điểm < 2 ("Từ 0 đến dưới 2")
 * - Nhóm 2: 2 <= điểm < 3,5 ("Từ 2 đến dưới 3,5")
 * - Nhóm 3: 3,5 <= điểm < 5 ("Từ 3,5 đến dưới 5")
 * - Nhóm 4: 5 <= điểm < 6,5 ("Từ 5 đến dưới 6,5")
 * - Nhóm 5: 6,5 <= điểm < 8 ("Từ 6,5 đến dưới 8")
 * - Nhóm 6: 8 <= điểm <= 10 ("Từ 8 đến 10")
 *
 * Tổng số bài ở 6 khoảng điểm bằng tổng số bài đã nhập điểm hợp lệ. Không tính học sinh chưa có điểm.
 */
export function calculateScoreStatistics(
  scores: (number | null | undefined)[]
): ScoreStatisticsSummary {
  const brackets: ScoreBracketStat[] = [
    {
      index: 1,
      label: 'Từ 0 đến dưới 2',
      shortLabel: '[0; 2)',
      min: 0,
      max: 2,
      inclusiveMax: false,
      count: 0,
      percentage: 0,
    },
    {
      index: 2,
      label: 'Từ 2 đến dưới 3,5',
      shortLabel: '[2; 3,5)',
      min: 2,
      max: 3.5,
      inclusiveMax: false,
      count: 0,
      percentage: 0,
    },
    {
      index: 3,
      label: 'Từ 3,5 đến dưới 5',
      shortLabel: '[3,5; 5)',
      min: 3.5,
      max: 5,
      inclusiveMax: false,
      count: 0,
      percentage: 0,
    },
    {
      index: 4,
      label: 'Từ 5 đến dưới 6,5',
      shortLabel: '[5; 6,5)',
      min: 5,
      max: 6.5,
      inclusiveMax: false,
      count: 0,
      percentage: 0,
    },
    {
      index: 5,
      label: 'Từ 6,5 đến dưới 8',
      shortLabel: '[6,5; 8)',
      min: 6.5,
      max: 8,
      inclusiveMax: false,
      count: 0,
      percentage: 0,
    },
    {
      index: 6,
      label: 'Từ 8 đến 10',
      shortLabel: '[8; 10]',
      min: 8,
      max: 10,
      inclusiveMax: true,
      count: 0,
      percentage: 0,
    },
  ];

  const validScores: number[] = [];
  let unscoredCount = 0;

  for (const s of scores) {
    if (s === null || s === undefined || !Number.isFinite(s)) {
      unscoredCount++;
      continue;
    }
    if (s >= 0 && s <= 10) {
      validScores.push(s);
      if (s >= 0 && s < 2) {
        brackets[0].count++;
      } else if (s >= 2 && s < 3.5) {
        brackets[1].count++;
      } else if (s >= 3.5 && s < 5) {
        brackets[2].count++;
      } else if (s >= 5 && s < 6.5) {
        brackets[3].count++;
      } else if (s >= 6.5 && s < 8) {
        brackets[4].count++;
      } else if (s >= 8 && s <= 10) {
        brackets[5].count++;
      }
    } else {
      unscoredCount++;
    }
  }

  const scoredCount = validScores.length;
  const totalStudents = scores.length;

  for (const b of brackets) {
    b.percentage = scoredCount > 0 ? Math.round((b.count / scoredCount) * 10000) / 100 : 0;
  }

  let averageScore: number | null = null;
  let highestScore: number | null = null;
  let lowestScore: number | null = null;

  if (scoredCount > 0) {
    let sum = 0;
    let max = validScores[0];
    let min = validScores[0];
    for (const v of validScores) {
      sum += v;
      if (v > max) max = v;
      if (v < min) min = v;
    }
    averageScore = Math.round((sum / scoredCount) * 100) / 100;
    highestScore = max;
    lowestScore = min;
  }

  return {
    totalStudents,
    scoredCount,
    unscoredCount,
    averageScore,
    highestScore,
    lowestScore,
    brackets,
  };
}

export const MATCH_STATUS_LABELS: Record<MatchStatusCode, string> = {
  MATCHED: 'Đã khớp chính xác',
  SCORE_EXISTS: 'Điểm đã tồn tại trong danh sách lớp',
  NO_SCORE: 'Chưa nhập điểm',
  NOT_FOUND: 'Không tìm thấy học sinh',
  WRONG_DOB: 'Sai ngày sinh',
  WRONG_GENDER: 'Sai giới tính',
  WRONG_CLASS: 'Sai lớp',
  DUPLICATE: 'Trùng thông tin',
  MISSING_DATA: 'Thiếu dữ liệu',
};

/**
 * Kiểm tra đầy đủ 4 thông tin bắt buộc của 1 học sinh (Họ tên, Ngày sinh, Giới tính, Lớp)
 */
export function hasCompleteFourFields(student: {
  fullName: string;
  dob: string;
  gender: string;
  className: string;
}): { complete: boolean; missingFields: string[] } {
  const missing: string[] = [];
  if (!normalizeName(student.fullName)) missing.push('Họ và tên');
  if (!normalizeDob(student.dob)) missing.push('Ngày sinh');
  if (!normalizeGender(student.gender)) missing.push('Giới tính');
  if (!normalizeClassName(student.className)) missing.push('Lớp');
  return {
    complete: missing.length === 0,
    missingFields: missing,
  };
}

/**
 * Tạo khóa định danh 4 trường chuẩn hóa
 */
export function makeFourFieldKey(student: {
  fullName: string;
  dob: string;
  gender: string;
  className: string;
}): string {
  return [
    normalizeName(student.fullName),
    normalizeDob(student.dob),
    normalizeGender(student.gender),
    normalizeClassName(student.className),
  ].join('||');
}

/**
 * ĐỐI CHIẾU HỌC SINH TRƯỚC KHI KẾT CHUYỂN ĐIỂM (Mục VI & Mục VII)
 *
 * Quy tắc ghép dữ liệu bắt buộc:
 * - Kiểm tra đầy đủ cả 4 trường: Họ và tên, Ngày tháng năm sinh, Giới tính, Lớp.
 * - Chỉ tự động xác nhận khi cả 4 thông tin khớp với cùng một học sinh duy nhất trong danh sách lớp.
 * - Không chỉ căn cứ vào họ tên, SBD, hoặc số thứ tự dòng.
 * - Không tự suy đoán ngày sinh, giới tính hoặc lớp khi dữ liệu thiếu.
 * - Nếu có mã học sinh / mã định danh ở cả 2 bên, kiểm tra chéo (nếu mâu thuẫn -> cảnh báo trùng/cần xác minh).
 * - Xử lý đầy đủ 8 trường hợp đặc biệt ở Mục VI và 9 trạng thái ở Mục VII.
 */
export function reconcileStudentsForTransfer(params: {
  roomStudents: ExamRoomStudent[];
  classStudents: ClassListStudent[];
  scoresMap: Record<string, number | null | undefined>;
  subjectId: string;
}): StudentReconciliationItem[] {
  const { roomStudents, classStudents, scoresMap, subjectId } = params;

  // 1. Đếm số lần xuất hiện của cùng 1 học sinh (khớp 4 trường) hoặc cùng SBD hoặc cùng Mã HS trong danh sách phòng thi nguồn
  const roomFourFieldCounts = new Map<string, number>();
  const roomSbdCounts = new Map<string, number>();
  const roomCodeCounts = new Map<string, number>();

  for (const rs of roomStudents) {
    const check = hasCompleteFourFields(rs);
    if (check.complete) {
      const key = makeFourFieldKey(rs);
      roomFourFieldCounts.set(key, (roomFourFieldCounts.get(key) || 0) + 1);
    }
    const sbdNorm = String(rs.sbd || '').trim().toUpperCase();
    if (sbdNorm) {
      roomSbdCounts.set(sbdNorm, (roomSbdCounts.get(sbdNorm) || 0) + 1);
    }
    const codeNorm = normalizeStudentCode(rs.studentCode);
    if (codeNorm) {
      roomCodeCounts.set(codeNorm, (roomCodeCounts.get(codeNorm) || 0) + 1);
    }
  }

  // 2. Chuẩn bị dữ liệu chuẩn hóa của danh sách lớp
  const preparedClassStudents = classStudents.map((cs) => ({
    raw: cs,
    nameNorm: normalizeName(cs.fullName),
    dobNorm: normalizeDob(cs.dob),
    genderNorm: normalizeGender(cs.gender),
    classNorm: normalizeClassName(cs.className),
    codeNorm: normalizeStudentCode(cs.studentCode),
    completeCheck: hasCompleteFourFields(cs),
  }));

  // 3. Đối chiếu từng học sinh trong danh sách phòng thi
  return roomStudents.map((rs): StudentReconciliationItem => {
    const rawScore = scoresMap[rs.id];
    const hasValidScore =
      rawScore !== null &&
      rawScore !== undefined &&
      Number.isFinite(rawScore) &&
      rawScore >= 0 &&
      rawScore <= 10;
    const score = hasValidScore ? rawScore : null;

    // Kiểm tra trường hợp 6: Thiếu bất kỳ thông tin bắt buộc nào trong 4 trường
    const roomFieldCheck = hasCompleteFourFields(rs);
    if (!roomFieldCheck.complete) {
      return {
        roomStudent: rs,
        score,
        status: 'MISSING_DATA',
        statusLabel: MATCH_STATUS_LABELS.MISSING_DATA,
        statusReason: `Thiếu thông tin bắt buộc trên danh sách phòng thi: ${roomFieldCheck.missingFields.join(', ')}.`,
        matchedClassStudent: null,
        existingClassScore: null,
        canTransfer: false,
        needsOverwriteConfirm: false,
        candidateClassStudents: [],
      };
    }

    const rName = normalizeName(rs.fullName);
    const rDob = normalizeDob(rs.dob);
    const rGender = normalizeGender(rs.gender);
    const rClass = normalizeClassName(rs.className);
    const rCode = normalizeStudentCode(rs.studentCode);
    const rSbd = String(rs.sbd || '').trim().toUpperCase();
    const fourKey = makeFourFieldKey(rs);

    // Kiểm tra trường hợp 8: Một học sinh xuất hiện nhiều lần trong dữ liệu nguồn của cùng môn thi
    if ((roomFourFieldCounts.get(fourKey) || 0) > 1) {
      return {
        roomStudent: rs,
        score,
        status: 'DUPLICATE',
        statusLabel: MATCH_STATUS_LABELS.DUPLICATE,
        statusReason:
          'Học sinh xuất hiện nhiều lần (trùng cả 4 thông tin) trong danh sách phòng thi nguồn của cùng môn thi. Không tự động ghi điểm.',
        matchedClassStudent: null,
        existingClassScore: null,
        canTransfer: false,
        needsOverwriteConfirm: false,
        candidateClassStudents: [],
      };
    }

    if (rSbd && (roomSbdCounts.get(rSbd) || 0) > 1) {
      return {
        roomStudent: rs,
        score,
        status: 'DUPLICATE',
        statusLabel: MATCH_STATUS_LABELS.DUPLICATE,
        statusReason: `Số báo danh "${rs.sbd}" bị trùng lặp nhiều lần trong danh sách phòng thi nguồn.`,
        matchedClassStudent: null,
        existingClassScore: null,
        canTransfer: false,
        needsOverwriteConfirm: false,
        candidateClassStudents: [],
      };
    }

    if (rCode && (roomCodeCounts.get(rCode) || 0) > 1) {
      return {
        roomStudent: rs,
        score,
        status: 'DUPLICATE',
        statusLabel: MATCH_STATUS_LABELS.DUPLICATE,
        statusReason: `Mã định danh "${rs.studentCode}" xuất hiện nhiều lần trong danh sách phòng thi nguồn.`,
        matchedClassStudent: null,
        existingClassScore: null,
        canTransfer: false,
        needsOverwriteConfirm: false,
        candidateClassStudents: [],
      };
    }

    // Tìm các học sinh trong danh sách lớp có cùng HỌ VÀ TÊN (sau chuẩn hóa)
    const sameNameCandidates = preparedClassStudents.filter((cs) => cs.nameNorm === rName);

    // Kiểm tra trường hợp 7: Không tìm thấy học sinh tương ứng trong danh sách lớp
    if (sameNameCandidates.length === 0) {
      return {
        roomStudent: rs,
        score,
        status: 'NOT_FOUND',
        statusLabel: MATCH_STATUS_LABELS.NOT_FOUND,
        statusReason: `Không tìm thấy học sinh có họ tên "${rs.fullName}" trong danh sách lớp.`,
        matchedClassStudent: null,
        existingClassScore: null,
        canTransfer: false,
        needsOverwriteConfirm: false,
        candidateClassStudents: [],
      };
    }

    // Kiểm tra các học sinh trong danh sách lớp khớp cả 4 thông tin
    const exactFourMatches = sameNameCandidates.filter(
      (cs) =>
        cs.completeCheck.complete &&
        cs.nameNorm === rName &&
        cs.dobNorm === rDob &&
        cs.genderNorm === rGender &&
        cs.classNorm === rClass
    );

    // Trường hợp 5: Có từ hai học sinh trong danh sách lớp cùng khớp cả 4 trường
    if (exactFourMatches.length > 1) {
      return {
        roomStudent: rs,
        score,
        status: 'DUPLICATE',
        statusLabel: MATCH_STATUS_LABELS.DUPLICATE,
        statusReason: `Phát hiện ${exactFourMatches.length} học sinh trong danh sách lớp cùng khớp cả 4 thông tin (Họ tên, Ngày sinh, Giới tính, Lớp). Yêu cầu kiểm tra thủ công.`,
        matchedClassStudent: null,
        existingClassScore: null,
        canTransfer: false,
        needsOverwriteConfirm: false,
        candidateClassStudents: exactFourMatches.map((c) => c.raw),
      };
    }

    // Trường hợp 1: Có đúng 1 học sinh khớp cả 4 thông tin
    if (exactFourMatches.length === 1) {
      const matched = exactFourMatches[0];

      // Nếu cả hai bên đều có Mã học sinh / Mã định danh thì kiểm tra chéo
      if (rCode && matched.codeNorm && rCode !== matched.codeNorm) {
        return {
          roomStudent: rs,
          score,
          status: 'DUPLICATE',
          statusLabel: MATCH_STATUS_LABELS.DUPLICATE,
          statusReason: `Khớp 4 trường thông tin nhưng Mã học sinh không khớp (Phòng thi: ${rs.studentCode} ≠ Danh sách lớp: ${matched.raw.studentCode}). Không tự động ghép.`,
          matchedClassStudent: null,
          existingClassScore: null,
          canTransfer: false,
          needsOverwriteConfirm: false,
          candidateClassStudents: [matched.raw],
        };
      }

      const existingScore = matched.raw.subjectScores?.[subjectId] ?? null;

      // Nếu học sinh chưa được nhập điểm ở phòng thi
      if (score === null) {
        return {
          roomStudent: rs,
          score: null,
          status: 'NO_SCORE',
          statusLabel: MATCH_STATUS_LABELS.NO_SCORE,
          statusReason: 'Đã khớp đúng học sinh trong danh sách lớp nhưng chưa nhập điểm thi.',
          matchedClassStudent: matched.raw,
          existingClassScore: existingScore,
          canTransfer: false,
          needsOverwriteConfirm: false,
          candidateClassStudents: [matched.raw],
        };
      }

      // Nếu học sinh trong danh sách lớp đã có điểm từ trước cho môn này
      if (existingScore !== null && existingScore !== undefined && Number.isFinite(existingScore)) {
        return {
          roomStudent: rs,
          score,
          status: 'SCORE_EXISTS',
          statusLabel: MATCH_STATUS_LABELS.SCORE_EXISTS,
          statusReason: `Khớp chính xác 4 thông tin. Học sinh đã có điểm (${formatScoreVN(existingScore)}) trong danh sách lớp — cần xác nhận nếu muốn ghi đè bằng điểm mới (${formatScoreVN(score)}).`,
          matchedClassStudent: matched.raw,
          existingClassScore: existingScore,
          canTransfer: true,
          needsOverwriteConfirm: true,
          candidateClassStudents: [matched.raw],
        };
      }

      return {
        roomStudent: rs,
        score,
        status: 'MATCHED',
        statusLabel: MATCH_STATUS_LABELS.MATCHED,
        statusReason: 'Khớp chính xác tuyệt đối cả 4 thông tin bắt buộc (1-1). Đủ điều kiện kết chuyển.',
        matchedClassStudent: matched.raw,
        existingClassScore: null,
        canTransfer: true,
        needsOverwriteConfirm: false,
        candidateClassStudents: [matched.raw],
      };
    }

    // Nếu không có học sinh nào khớp trọn vẹn cả 4 trường, nhưng có học sinh trùng Họ và tên:
    // Phân tích nguyên nhân lệch theo thứ tự ưu tiên rõ ràng để báo đúng trạng thái:
    // - Kiểm tra xem bản ghi bên danh sách lớp có bị thiếu trường dữ liệu nào không
    const incompleteClassCandidates = sameNameCandidates.filter((cs) => !cs.completeCheck.complete);
    if (incompleteClassCandidates.length > 0 && sameNameCandidates.length === incompleteClassCandidates.length) {
      return {
        roomStudent: rs,
        score,
        status: 'MISSING_DATA',
        statusLabel: MATCH_STATUS_LABELS.MISSING_DATA,
        statusReason: `Học sinh "${rs.fullName}" trong danh sách lớp bị thiếu thông tin (${incompleteClassCandidates[0].completeCheck.missingFields.join(', ')}). Không tự suy đoán.`,
        matchedClassStudent: null,
        existingClassScore: null,
        canTransfer: false,
        needsOverwriteConfirm: false,
        candidateClassStudents: incompleteClassCandidates.map((c) => c.raw),
      };
    }

    // Trường hợp 4: Trùng họ tên, ngày sinh và giới tính nhưng khác lớp -> WRONG_CLASS
    const sameNameDobGender = sameNameCandidates.filter(
      (cs) => cs.dobNorm === rDob && cs.genderNorm === rGender && cs.classNorm !== rClass
    );
    if (sameNameDobGender.length > 0) {
      const foundClasses = sameNameDobGender.map((c) => c.raw.className).join(', ');
      return {
        roomStudent: rs,
        score,
        status: 'WRONG_CLASS',
        statusLabel: MATCH_STATUS_LABELS.WRONG_CLASS,
        statusReason: `Trùng họ tên, ngày sinh và giới tính nhưng khác Lớp (Phòng thi: "${rs.className}" ≠ Danh sách lớp: "${foundClasses}"). Không tự động ghép.`,
        matchedClassStudent: null,
        existingClassScore: null,
        canTransfer: false,
        needsOverwriteConfirm: false,
        candidateClassStudents: sameNameDobGender.map((c) => c.raw),
      };
    }

    // Trường hợp 3: Trùng họ tên và ngày sinh nhưng khác giới tính -> WRONG_GENDER
    const sameNameDob = sameNameCandidates.filter(
      (cs) => cs.dobNorm === rDob && cs.genderNorm !== rGender
    );
    if (sameNameDob.length > 0) {
      const foundGenders = sameNameDob.map((c) => `${c.raw.gender} (Lớp ${c.raw.className})`).join(', ');
      return {
        roomStudent: rs,
        score,
        status: 'WRONG_GENDER',
        statusLabel: MATCH_STATUS_LABELS.WRONG_GENDER,
        statusReason: `Trùng họ tên và ngày sinh nhưng khác Giới tính (Phòng thi: "${rs.gender}" ≠ Danh sách lớp: "${foundGenders}"). Không tự động ghép.`,
        matchedClassStudent: null,
        existingClassScore: null,
        canTransfer: false,
        needsOverwriteConfirm: false,
        candidateClassStudents: sameNameDob.map((c) => c.raw),
      };
    }

    // Trường hợp 2: Trùng họ tên nhưng khác ngày sinh -> WRONG_DOB
    const sameNameDiffDob = sameNameCandidates.filter((cs) => cs.dobNorm !== rDob);
    if (sameNameDiffDob.length > 0) {
      const foundDobs = sameNameDiffDob.map((c) => `${c.raw.dob} (Lớp ${c.raw.className})`).join(', ');
      return {
        roomStudent: rs,
        score,
        status: 'WRONG_DOB',
        statusLabel: MATCH_STATUS_LABELS.WRONG_DOB,
        statusReason: `Trùng họ tên nhưng khác Ngày sinh (Phòng thi: "${rs.dob}" ≠ Danh sách lớp: "${foundDobs}"). Không được ghép nhầm.`,
        matchedClassStudent: null,
        existingClassScore: null,
        canTransfer: false,
        needsOverwriteConfirm: false,
        candidateClassStudents: sameNameDiffDob.map((c) => c.raw),
      };
    }

    return {
      roomStudent: rs,
      score,
      status: 'NOT_FOUND',
      statusLabel: MATCH_STATUS_LABELS.NOT_FOUND,
      statusReason: 'Không tìm thấy học sinh khớp đầy đủ 4 thông tin trong danh sách lớp.',
      matchedClassStudent: null,
      existingClassScore: null,
      canTransfer: false,
      needsOverwriteConfirm: false,
      candidateClassStudents: [],
    };
  });
}

/**
 * Thực hiện kết chuyển điểm về danh sách lớp (Mục VIII)
 * - Giữ nguyên thứ tự học sinh, họ tên, ngày sinh, giới tính, lớp và các cột thông tin gốc.
 * - Chỉ ghi điểm vào đúng học sinh đã khớp chính xác 4 thông tin.
 * - Nếu điểm đã tồn tại trong danh sách lớp, chỉ ghi đè khi allowOverwrite = true.
 */
export function executeScoreTransfer(params: {
  classStudents: ClassListStudent[];
  reconciliationItems: StudentReconciliationItem[];
  subjectId: string;
  targetColumnName: string;
  allowOverwrite: boolean;
}): {
  updatedClassStudents: ClassListStudent[];
  transferredCount: number;
  overwrittenCount: number;
  skippedOverwriteCount: number;
  untransferredCount: number;
  overwrittenDetails: {
    sbd: string;
    fullName: string;
    className: string;
    oldScore: number;
    newScore: number;
  }[];
  verificationNeededCases: {
    sbd: string;
    fullName: string;
    className: string;
    room: string;
    statusLabel: string;
    reason: string;
  }[];
} {
  const {
    classStudents,
    reconciliationItems,
    subjectId,
    targetColumnName,
    allowOverwrite,
  } = params;

  const updatesByClassStudentId = new Map<
    string,
    { newScore: number; sbd: string; oldScore: number | null }
  >();
  const overwrittenDetails: {
    sbd: string;
    fullName: string;
    className: string;
    oldScore: number;
    newScore: number;
  }[] = [];
  const verificationNeededCases: {
    sbd: string;
    fullName: string;
    className: string;
    room: string;
    statusLabel: string;
    reason: string;
  }[] = [];

  let transferredCount = 0;
  let overwrittenCount = 0;
  let skippedOverwriteCount = 0;
  let untransferredCount = 0;

  for (const item of reconciliationItems) {
    if (
      (item.status === 'MATCHED' || item.status === 'SCORE_EXISTS') &&
      item.canTransfer &&
      item.matchedClassStudent &&
      item.score !== null
    ) {
      if (item.status === 'SCORE_EXISTS') {
        if (!allowOverwrite) {
          skippedOverwriteCount++;
          untransferredCount++;
          continue;
        }
        overwrittenCount++;
        if (item.existingClassScore !== null) {
          overwrittenDetails.push({
            sbd: item.roomStudent.sbd,
            fullName: item.roomStudent.fullName,
            className: item.roomStudent.className,
            oldScore: item.existingClassScore,
            newScore: item.score,
          });
        }
      }
      updatesByClassStudentId.set(item.matchedClassStudent.id, {
        newScore: item.score,
        sbd: item.roomStudent.sbd,
        oldScore: item.existingClassScore,
      });
      transferredCount++;
    } else {
      untransferredCount++;
      if (item.status !== 'NO_SCORE') {
        verificationNeededCases.push({
          sbd: item.roomStudent.sbd,
          fullName: item.roomStudent.fullName,
          className: item.roomStudent.className,
          room: item.roomStudent.room,
          statusLabel: item.statusLabel,
          reason: item.statusReason,
        });
      }
    }
  }

  // Giữ nguyên hoàn toàn thứ tự và thông tin gốc của danh sách lớp
  const updatedClassStudents = classStudents.map((cs) => {
    const update = updatesByClassStudentId.get(cs.id);
    if (!update) return cs;

    return {
      ...cs,
      subjectScores: {
        ...cs.subjectScores,
        [subjectId]: update.newScore,
      },
      rawRow: {
        ...cs.rawRow,
        [targetColumnName]: update.newScore,
      },
    };
  });

  return {
    updatedClassStudents,
    transferredCount,
    overwrittenCount,
    skippedOverwriteCount,
    untransferredCount,
    overwrittenDetails,
    verificationNeededCases,
  };
}

import * as XLSX from 'xlsx';
import {
  ClassListStudent,
  ColumnMappingClass,
  ColumnMappingRoom,
  ExamRoomStudent,
  ExamSubject,
  ScoreStatisticsSummary,
  StudentReconciliationItem,
} from '../types/exam';
import {
  calculateScoreStatistics,
  formatScoreVN,
  hasCompleteFourFields,
  makeFourFieldKey,
  normalizeDob,
  normalizeStudentCode,
} from './examEngine';

export interface ParsedExcelSheet {
  sheetNames: string[];
  activeSheetName: string;
  headers: string[];
  rows: Record<string, unknown>[];
  headerRowIndex: number;
  detectedRoomsSummary?: string[];
}

/**
 * So sánh thứ tự tên phòng / tên lớp theo số tự nhiên (VD: Phòng 1, Phòng 2, ..., Phòng 10)
 */
export function compareNaturalVN(a: string, b: string): number {
  return String(a || '').localeCompare(String(b || ''), 'vi', {
    numeric: true,
    sensitivity: 'base',
  });
}

/**
 * Chuẩn hóa tên phòng thi:
 * - Gộp các hậu tố khối thi trong cùng 1 phòng (VD: "Phòng 1 - Khối 6" & "Phòng 1 - Khối 8" -> "P01", "P01 (K6,8)" -> "P01")
 * - Chuẩn hóa "Phòng 1", "P1", "1", "01" -> "P01"; "Phòng 28", "28" -> "P28"
 */
export function normalizeRoomToken(rawRoom: unknown): string {
  const clean = String(rawRoom ?? '')
    .normalize('NFC')
    .trim();
  if (!clean) return '';

  // Loại bỏ hậu tố khối/lớp đính kèm sau tên phòng (vì 1 phòng thi có 2 khối thi)
  const strippedGrade = clean
    .replace(/[\s_\-–—/(]+(?:khối|khoi|k)\s*[6789](?:[\s,&+\-–—/]*(?:khối|khoi|k)?\s*[6789])*[\s)]*$/i, '')
    .replace(/\s*\([^)]*(?:khối|khoi|k\s*[6789])[^)]*\)\s*$/i, '')
    .trim();

  const target = strippedGrade || clean;

  // Khớp "Phòng thi số 01", "Phòng 1", "P01", "P1", "PT01", "01", "28"
  const m = target.match(
    /^(?:phòng\s*thi(?:\s*số)?|phòng\s*kiểm\s*tra|phòng\s*số|phòng|phong|p\.?\s*thi|pt|p)?[\s_.\-:]*0*(\d{1,3})$/i
  );
  if (m && m[1]) {
    const num = m[1];
    return `P${num.padStart(2, '0')}`;
  }

  // Nếu chuỗi bắt đầu bằng "Phòng 01..." hoặc "P01..." có số phòng ở đầu
  const mPrefix = target.match(
    /^(?:phòng\s*thi(?:\s*số)?|phòng\s*số|phòng|phong|p\.?\s*thi|pt|p)[\s_.\-:]*0*(\d{1,3})\b/i
  );
  if (mPrefix && mPrefix[1]) {
    return `P${mPrefix[1].padStart(2, '0')}`;
  }

  return target;
}

/**
 * Điền giá trị cho các ô bị gộp (merged cells) trong sheet Excel
 * để tránh trường hợp cột "Phòng thi" hoặc "Lớp" gộp ô chỉ có dòng đầu tiên có chữ.
 */
function expandMergedCellsInPlace(worksheet: XLSX.WorkSheet) {
  const merges = worksheet['!merges'];
  if (!Array.isArray(merges) || merges.length === 0) return;

  for (const range of merges) {
    // Chỉ sao chép cho vùng gộp dọc (tránh nhân bản dòng tiêu đề gộp ngang ra nhiều ô)
    if (range.e.r <= range.s.r) continue;
    const startAddr = XLSX.utils.encode_cell(range.s);
    const masterCell = worksheet[startAddr];
    if (!masterCell || masterCell.v === undefined || masterCell.v === null) continue;

    for (let r = range.s.r; r <= range.e.r; r++) {
      for (let c = range.s.c; c <= range.e.c; c++) {
        if (r === range.s.r && c === range.s.c) continue;
        const addr = XLSX.utils.encode_cell({ r, c });
        if (!worksheet[addr] || worksheet[addr].v === '' || worksheet[addr].v === undefined) {
          worksheet[addr] = { ...masterCell };
        }
      }
    }
  }
}

/**
 * Nhận diện tên phòng thi từ dòng tiêu đề phụ (VD: "PHÒNG THI SỐ: 01", "Phòng thi: P02", "Phòng: 03")
 * Tuyệt đối tránh nhầm với "PHÒNG GIÁO DỤC VÀ ĐÀO TẠO" ở góc trái tiêu đề phiếu.
 */
function extractRoomFromBannerRow(row: unknown[]): string | null {
  const nonEmptyCells = Array.from(
    new Set(
      row
        .map((c) => String(c ?? '').normalize('NFC').trim())
        .filter((s) => s !== '')
    )
  );

  // Dòng tiêu đề phòng thường chỉ có 1-4 ô có chữ khác nhau
  if (nonEmptyCells.length === 0 || nonEmptyCells.length > 4) return null;

  for (const cellText of nonEmptyCells) {
    // Bỏ qua các ô tiêu đề cơ quan hành chính
    if (/(?:phòng\s*giáo\s*dục|phòng\s*gd|đào\s*tạo|ubnd|ủy\s*ban)/i.test(cellText)) {
      continue;
    }
    const match = cellText.match(
      /(?:phòng\s*thi(?:\s*số)?|phòng\s*kiểm\s*tra|phòng\s*số|^phòng)\s*[:\-]?\s*([A-Za-z0-9_.\-]+)/i
    );
    if (match && match[1]) {
      const candidate = match[1].trim();
      // Mã phòng thi hợp lệ từ banner phải chứa ít nhất 1 chữ số (VD: 01, P01, 1, 28)
      if (/\d/.test(candidate)) {
        return normalizeRoomToken(candidate);
      }
    }
  }

  return null;
}

/**
 * Nhận diện tên lớp từ dòng tiêu đề phụ (VD: "LỚP: 6A1", "Danh sách học sinh lớp 7A2")
 */
function extractClassFromBannerRow(row: unknown[]): string | null {
  const nonEmptyCells = Array.from(
    new Set(
      row
        .map((c) => String(c ?? '').normalize('NFC').trim())
        .filter((s) => s !== '')
    )
  );
  if (nonEmptyCells.length === 0 || nonEmptyCells.length > 3) return null;

  const joined = nonEmptyCells.join(' ');
  const match = joined.match(/(?:danh\s*sách.*lớp|^lớp)\s*[:\-]?\s*([6789][A-Za-z0-9_.\-]*)/i);
  if (match && match[1]) {
    return match[1].trim();
  }
  return null;
}

/**
 * Suy luận tên phòng thi từ tên Sheet (VD: "Phòng 01" -> "P01", "P28" -> "P28", "1" -> "P01", "Sheet1" -> "")
 */
function inferRoomFromSheetName(sheetName: string, sheetIndex?: number): string {
  const clean = sheetName.normalize('NFC').trim();
  if (!clean) {
    return sheetIndex !== undefined ? `P${String(sheetIndex + 1).padStart(2, '0')}` : '';
  }
  // Bỏ qua các tên sheet mang tính tổng hợp chung
  if (/^(tổng\s*hợp|tat_ca|tất\s*cả|danh_sach_chung|data)$/i.test(clean)) {
    return '';
  }
  // Nếu tên sheet là Sheet1, Sheet2, ... thì dùng thứ tự sheet làm số phòng (khi file chia nhiều sheet theo phòng)
  const sheetDefaultMatch = clean.match(/^sheet\s*0*(\d+)$/i);
  if (sheetDefaultMatch && sheetDefaultMatch[1]) {
    return sheetIndex !== undefined
      ? `P${String(sheetIndex + 1).padStart(2, '0')}`
      : `P${sheetDefaultMatch[1].padStart(2, '0')}`;
  }

  const normalized = normalizeRoomToken(clean);
  if (normalized) return normalized;
  return clean;
}

/**
 * Kiểm tra xem 1 dòng trong sheet có phải là dòng tiêu đề bảng học sinh (Header Row) hay không.
 * Hỗ trợ nhận diện dòng tiêu đề của cả Khối thứ nhất và Khối thứ hai trong cùng 1 phòng thi.
 */
function scoreRowAsTableHeader(row: unknown[]): { isHeader: boolean; score: number } {
  if (!Array.isArray(row)) return { isHeader: false, score: 0 };
  const exactHeaderPatterns = [
    /^(stt|tt|số\s*thứ\s*tự)$/i,
    /^(sbd|số\s*báo\s*danh|mã\s*sbd|số\s*bd)$/i,
    /^(họ\s*và\s*tên|họ\s*tên|họ\s*và\s*tên\s*học\s*sinh|tên\s*học\s*sinh|thí\s*sinh|họ\s*và\s*đệm|họ\s*đệm|họ\s*và\s*chữ\s*đệm)$/i,
    /^tên$/i,
    /^(ngày\s*sinh|ngày\s*tháng\s*năm\s*sinh|năm\s*sinh|sinh\s*ngày)$/i,
    /^(giới\s*tính|gt|nam\s*\/\s*nữ|phái)$/i,
    /^(lớp|lớp\s*học|tên\s*lớp)$/i,
    /^(phòng\s*thi|phòng|số\s*phòng|mã\s*phòng)$/i,
  ];

  let matchedCols = 0;
  let hasNameOrSbd = false;

  for (const cell of row) {
    const val = String(cell ?? '')
      .normalize('NFC')
      .trim()
      .replace(/\s+/g, ' ');
    if (!val || val.length > 35) continue;
    for (let i = 0; i < exactHeaderPatterns.length; i++) {
      if (exactHeaderPatterns[i].test(val)) {
        matchedCols++;
        if (i === 1 || i === 2) {
          hasNameOrSbd = true;
        }
        break;
      }
    }
  }

  return {
    isHeader: hasNameOrSbd && matchedCols >= 2,
    score: matchedCols * 3 + (hasNameOrSbd ? 4 : 0),
  };
}

/**
 * Tìm dòng tiêu đề bảng ĐẦU TIÊN trong sheet Excel (để không bao giờ bỏ sót bảng của Khối thứ nhất ở đầu sheet)
 */
function findFirstHeaderRowIndex(aoa: unknown[][]): number {
  const limit = Math.min(aoa.length, 40);
  for (let i = 0; i < limit; i++) {
    const check = scoreRowAsTableHeader(aoa[i]);
    if (check.isHeader) {
      return i;
    }
  }

  // Dự phòng: tìm theo từ khóa chứa bên trong ô
  const keywords = [
    'họ và tên',
    'họ tên',
    'họ và đệm',
    'họ đệm',
    'số báo danh',
    'sbd',
    'ngày sinh',
    'giới tính',
    'lớp',
  ];
  let bestIndex = 0;
  let bestScore = -1;
  for (let i = 0; i < limit; i++) {
    const row = aoa[i];
    if (!Array.isArray(row)) continue;
    let score = 0;
    for (const cell of row) {
      const cellLower = String(cell ?? '').normalize('NFC').trim().toLowerCase();
      if (!cellLower || cellLower.length > 40) continue;
      for (const kw of keywords) {
        if (cellLower.includes(kw)) score += 3;
      }
    }
    if (score >= 6 && score > bestScore) {
      bestScore = score;
      bestIndex = i;
      break; // Dừng ngay ở bảng đầu tiên tìm thấy
    }
  }
  return bestIndex;
}

/**
 * Kiểm tra xem 1 dòng có phải là dòng rác / tiêu đề phụ / dòng tổng cộng / chữ ký giữa 2 bảng khối thi hay không
 */
function isNonStudentMetaRow(rowArr: unknown[]): boolean {
  const nonEmpty = rowArr
    .map((c) => String(c ?? '').normalize('NFC').trim())
    .filter((s) => s !== '');
  if (nonEmpty.length <= 1) return true;

  const firstText = nonEmpty[0];
  const joined = nonEmpty.join(' ');

  if (
    /^(tổng\s*số|tổng\s*cộng|cộng\s*:|danh\s*sách\s*này|người\s*lập|hiệu\s*trưởng|chủ\s*tịch|trưởng\s*ban|ngày\s*\d+|감\s*thị|giám\s*thị|cán\s*bộ\s*coi\s*thi)/i.test(
      firstText
    )
  ) {
    return true;
  }

  if (
    /(?:cộng\s*hòa\s*xã\s*hội|độc\s*lập\s*-\s*tự\s*do|phòng\s*giáo\s*dục\s*và\s*đào\s*tạo|danh\s*sách\s*thí\s*sinh|danh\s*sách\s*phòng\s*thi)/i.test(
      joined
    ) &&
    nonEmpty.length <= 3
  ) {
    return true;
  }

  return false;
}

interface SubTableDescriptor {
  colMap: { colIndex: number; headerName: string }[];
  firstNameCol?: string;
  lastNameCol?: string;
  hasFullNameCol: boolean;
}

/**
 * Phân tích 1 dòng Header thành 1 hoặc nhiều bảng (hỗ trợ cả trường hợp 2 khối thi đặt song song Trái - Phải trên cùng 1 sheet)
 */
function buildSubTablesFromHeaderRow(rawHeaderRow: unknown[]): {
  canonicalHeaders: string[];
  subTables: SubTableDescriptor[];
} {
  // Tìm vị trí các cột bắt đầu bằng STT hoặc SBD khi có từ 2 bảng song song ngang nhau
  const nameColIndices: number[] = [];
  for (let c = 0; c < rawHeaderRow.length; c++) {
    const val = String(rawHeaderRow[c] ?? '').normalize('NFC').trim();
    if (/^(họ\s*và\s*tên|họ\s*tên|họ\s*và\s*đệm|họ\s*đệm|họ\s*và\s*chữ\s*đệm|tên\s*học\s*sinh|thí\s*sinh)$/i.test(val)) {
      nameColIndices.push(c);
    }
  }

  const slices: { start: number; end: number }[] = [];
  if (nameColIndices.length >= 2) {
    // Phát hiện 2 bảng đặt ngang song song (VD: Khối 6 bên trái, Khối 8 bên phải)
    for (let i = 0; i < nameColIndices.length; i++) {
      const start =
        i === 0
          ? 0
          : Math.max(
              nameColIndices[i - 1] + 2,
              // Lùi lại tìm cột STT hoặc SBD ngay trước cột Họ tên thứ 2
              (() => {
                for (let k = nameColIndices[i] - 1; k > nameColIndices[i - 1]; k--) {
                  const v = String(rawHeaderRow[k] ?? '').normalize('NFC').trim();
                  if (/^(stt|tt|số\s*thứ\s*tự)$/i.test(v)) return k;
                }
                for (let k = nameColIndices[i] - 1; k > nameColIndices[i - 1]; k--) {
                  const v = String(rawHeaderRow[k] ?? '').normalize('NFC').trim();
                  if (/^(sbd|số\s*báo\s*danh)$/i.test(v)) return k;
                }
                return nameColIndices[i];
              })()
            );
      const end = i + 1 < nameColIndices.length ? rawHeaderRow.length : rawHeaderRow.length;
      slices.push({ start, end });
    }
    // Điều chỉnh end của slice trước bằng start của slice sau
    for (let i = 0; i < slices.length - 1; i++) {
      slices[i].end = slices[i + 1].start;
    }
  } else {
    slices.push({ start: 0, end: rawHeaderRow.length });
  }

  const canonicalHeaders: string[] = [];
  const subTables: SubTableDescriptor[] = [];

  for (const slice of slices) {
    const usedNames = new Map<string, number>();
    const colMap: { colIndex: number; headerName: string }[] = [];
    for (let c = slice.start; c < slice.end; c++) {
      let colName = String(rawHeaderRow[c] ?? '').normalize('NFC').trim();
      if (!colName) {
        colName = `Cột_${c - slice.start + 1}`;
      }
      const count = usedNames.get(colName) || 0;
      usedNames.set(colName, count + 1);
      if (count > 0) {
        colName = `${colName} (${count + 1})`;
      }
      colMap.push({ colIndex: c, headerName: colName });
      if (!canonicalHeaders.includes(colName)) {
        canonicalHeaders.push(colName);
      }
    }

    const sliceHeaderNames = colMap.map((m) => m.headerName);
    const firstNameCol = sliceHeaderNames.find((h) =>
      /^(họ\s*và\s*đệm|họ\s*đệm|họ\s*và\s*chữ\s*đệm|họ)$/i.test(h.trim())
    );
    const lastNameCol = sliceHeaderNames.find((h) => /^tên$/i.test(h.trim()));
    const hasFullNameCol = sliceHeaderNames.some((h) =>
      /(họ\s*và\s*tên|họ\s*tên|tên\s*học\s*sinh|thí\s*sinh)/i.test(h.trim())
    );

    if (firstNameCol && lastNameCol && !hasFullNameCol && !canonicalHeaders.includes('Họ và tên')) {
      canonicalHeaders.push('Họ và tên');
    }

    subTables.push({
      colMap,
      firstNameCol,
      lastNameCol,
      hasFullNameCol,
    });
  }

  return { canonicalHeaders, subTables };
}

/**
 * Đọc 1 sheet đơn lẻ thành danh sách dòng chuẩn hóa.
 * Hỗ trợ đầy đủ trường hợp 1 phòng thi (1 sheet) có 2 khối thi (xếp dọc 2 bảng nối tiếp hoặc xếp ngang 2 bảng song song).
 */
function parseSingleSheet(
  worksheet: XLSX.WorkSheet,
  sheetName: string,
  forcedSheetRoom?: string
): {
  headers: string[];
  rows: Record<string, unknown>[];
  headerRowIndex: number;
} {
  expandMergedCellsInPlace(worksheet);
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
    header: 1,
    defval: '',
    blankrows: false,
  });

  if (aoa.length === 0) {
    return { headers: [], rows: [], headerRowIndex: 0 };
  }

  const headerRowIndex = findFirstHeaderRowIndex(aoa);
  const rawHeaderRow = aoa[headerRowIndex] || [];

  // Tìm thông tin phòng thi và lớp từ tên Sheet hoặc dòng tiêu đề phía trên bảng đầu tiên
  let currentSectionRoom = forcedSheetRoom || inferRoomFromSheetName(sheetName);
  let currentSectionClass = '';
  for (let r = 0; r < headerRowIndex; r++) {
    const rowArr = aoa[r];
    if (!Array.isArray(rowArr)) continue;
    if (!forcedSheetRoom) {
      const bannerRoom = extractRoomFromBannerRow(rowArr);
      if (bannerRoom) currentSectionRoom = bannerRoom;
    }
    const bannerCls = extractClassFromBannerRow(rowArr);
    if (bannerCls) currentSectionClass = bannerCls;
  }

  let { canonicalHeaders: headers, subTables: activeSubTables } =
    buildSubTablesFromHeaderRow(rawHeaderRow);

  const hasExplicitRoomCol = headers.some((h) =>
    /(phòng\s*thi|^phòng$|số\s*phòng|mã\s*phòng|p\.?\s*thi)/i.test(h.trim())
  );

  // Tách danh sách học sinh theo từng subTable (để nếu xếp ngang 2 khối thì lấy hết khối trái rồi tới khối phải)
  const rowsBySubTable: Record<string, unknown>[][] = activeSubTables.map(() => []);

  for (let r = headerRowIndex + 1; r < aoa.length; r++) {
    const rowArr = aoa[r];
    if (!Array.isArray(rowArr)) continue;

    const hasValue = rowArr.some(
      (cell) => cell !== null && cell !== undefined && String(cell).trim() !== ''
    );
    if (!hasValue) continue;

    // Kiểm tra xem dòng này có phải là dòng tiêu đề bảng lặp lại của Khối thứ 2 trong cùng 1 phòng thi hay không
    const headerCheck = scoreRowAsTableHeader(rowArr);
    if (headerCheck.isHeader) {
      const rebuilt = buildSubTablesFromHeaderRow(rowArr);
      activeSubTables = rebuilt.subTables;
      for (const h of rebuilt.canonicalHeaders) {
        if (!headers.includes(h)) headers.push(h);
      }
      while (rowsBySubTable.length < activeSubTables.length) {
        rowsBySubTable.push([]);
      }
      continue;
    }

    // Kiểm tra xem dòng này có phải là banner chuyển sang phòng thi hoặc lớp/khối mới
    if (!forcedSheetRoom) {
      const bannerRoom = extractRoomFromBannerRow(rowArr);
      if (bannerRoom) {
        currentSectionRoom = bannerRoom;
        continue;
      }
    }
    const bannerCls = extractClassFromBannerRow(rowArr);
    if (bannerCls) {
      currentSectionClass = bannerCls;
      continue;
    }

    // Bỏ qua các dòng tiêu đề phụ / dòng tổng cộng / chữ ký ở giữa 2 khối hoặc cuối trang
    if (isNonStudentMetaRow(rowArr)) {
      continue;
    }

    activeSubTables.forEach((sub, subIdx) => {
      const rowObj: Record<string, unknown> = {};
      for (const { colIndex, headerName } of sub.colMap) {
        rowObj[headerName] =
          rowArr[colIndex] !== undefined && rowArr[colIndex] !== null ? rowArr[colIndex] : '';
      }

      // Nếu tách cột Họ đệm + Tên thì ghép tự động vào cột "Họ và tên"
      if (sub.firstNameCol && sub.lastNameCol && !sub.hasFullNameCol) {
        const hoDem = String(rowObj[sub.firstNameCol] ?? '').trim();
        const ten = String(rowObj[sub.lastNameCol] ?? '').trim();
        rowObj['Họ và tên'] = `${hoDem} ${ten}`.trim();
      }

      const targetRoom = forcedSheetRoom || currentSectionRoom;
      if (targetRoom) {
        rowObj.__inferredRoom = targetRoom;
        if (forcedSheetRoom) {
          rowObj.__sheetRoom = forcedSheetRoom;
          rowObj['Phòng thi'] = forcedSheetRoom;
        } else if (!hasExplicitRoomCol) {
          rowObj['Phòng thi'] = targetRoom;
        }
      }
      if (currentSectionClass) {
        rowObj.__inferredClass = currentSectionClass;
      }

      // Kiểm tra dòng có ít nhất 2 ô dữ liệu thật (không tính các trường nội bộ __)
      const nonEmptyCellsCount = Object.entries(rowObj).filter(
        ([k, v]) => !k.startsWith('__') && k !== 'Phòng thi' && String(v ?? '').trim() !== ''
      ).length;
      if (nonEmptyCellsCount < 2) return;

      rowsBySubTable[subIdx].push(rowObj);
    });
  }

  const rows = rowsBySubTable.flat();

  if ((forcedSheetRoom || !hasExplicitRoomCol) && rows.some((r) => r['Phòng thi']) && !headers.includes('Phòng thi')) {
    headers.push('Phòng thi');
  }

  return { headers, rows, headerRowIndex };
}

/**
 * Đọc file Excel (.xlsx, .xls, .csv) từ ArrayBuffer.
 * Hỗ trợ đọc TẤT CẢ CÁC SHEET (__ALL_SHEETS__) mặc định:
 * Nếu file có N sheet phòng thi (VD: 28 sheet) thì nhận diện đúng N phòng thi (28 phòng),
 * lấy đầy đủ cả 2 khối thi trong mỗi phòng.
 */
export function parseExcelBuffer(
  buffer: ArrayBuffer,
  preferredSheetName?: string
): ParsedExcelSheet {
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: false, raw: false });
  const sheetNames = workbook.SheetNames;

  if (sheetNames.length === 0) {
    return {
      sheetNames: [],
      activeSheetName: '',
      headers: [],
      rows: [],
      headerRowIndex: 0,
    };
  }

  const effectiveSelection =
    preferredSheetName &&
    (preferredSheetName === '__ALL_SHEETS__' || sheetNames.includes(preferredSheetName))
      ? preferredSheetName
      : sheetNames.length > 1
      ? '__ALL_SHEETS__'
      : sheetNames[0];

  if (effectiveSelection !== '__ALL_SHEETS__') {
    const sheetIdx = Math.max(0, sheetNames.indexOf(effectiveSelection));
    const singleRoomName =
      sheetNames.length > 1 ? inferRoomFromSheetName(effectiveSelection, sheetIdx) : undefined;
    const single = parseSingleSheet(
      workbook.Sheets[effectiveSelection],
      effectiveSelection,
      singleRoomName
    );
    return {
      sheetNames,
      activeSheetName: effectiveSelection,
      headers: single.headers,
      rows: single.rows,
      headerRowIndex: single.headerRowIndex,
    };
  }

  // Khi đọc TẤT CẢ CÁC SHEET (__ALL_SHEETS__):
  // Chỉ loại bỏ các sheet có tên rõ ràng là Tổng hợp / Thống kê / Hướng dẫn (nếu trong file đã có các sheet phòng/lớp riêng)
  const summarySheetPattern =
    /^(tat_ca_phong_thi|danh_sach_lop_toan_truong|tổng\s*hợp|tong_hop|thống\s*kê|thong_ke|bìa|bia|hướng\s*dẫn|huong_dan)$/i;
  const nonSummarySheets = sheetNames.filter((s) => !summarySheetPattern.test(s.trim()));
  const sheetsToRead = nonSummarySheets.length > 0 ? nonSummarySheets : sheetNames;

  // Đảm bảo mỗi sheet trong sheetsToRead nhận 1 mã phòng duy nhất (VD: 28 sheet -> 28 phòng P01..P28)
  const usedRoomNames = new Set<string>();
  const resolvedSheetRoomNames = sheetsToRead.map((sName, idx) => {
    let candidate = inferRoomFromSheetName(sName, idx);
    if (!candidate || usedRoomNames.has(candidate)) {
      candidate = `P${String(idx + 1).padStart(2, '0')}`;
    }
    if (usedRoomNames.has(candidate)) {
      candidate = `${candidate}_${sName.trim()}`;
    }
    usedRoomNames.add(candidate);
    return candidate;
  });

  const combinedHeaders: string[] = [];
  const combinedRows: Record<string, unknown>[] = [];
  let firstHeaderRowIndex = 0;

  sheetsToRead.forEach((sName, idx) => {
    const forcedRoom = sheetsToRead.length > 1 ? resolvedSheetRoomNames[idx] : undefined;
    const parsed = parseSingleSheet(workbook.Sheets[sName], sName, forcedRoom);
    if (idx === 0) {
      firstHeaderRowIndex = parsed.headerRowIndex;
    }
    for (const h of parsed.headers) {
      if (!combinedHeaders.includes(h)) {
        combinedHeaders.push(h);
      }
    }
    combinedRows.push(...parsed.rows);
  });

  return {
    sheetNames,
    activeSheetName: '__ALL_SHEETS__',
    headers: combinedHeaders,
    rows: combinedRows,
    headerRowIndex: firstHeaderRowIndex,
    detectedRoomsSummary: resolvedSheetRoomNames,
  };
}

/**
 * Tự động nhận diện các cột trong FILE 1: DANH SÁCH PHÒNG THI
 */
export function autoDetectRoomColumns(headers: string[]): ColumnMappingRoom {
  const findCol = (patterns: RegExp[]): string => {
    for (const p of patterns) {
      const found = headers.find((h) => p.test(h.normalize('NFC').trim().toLowerCase()));
      if (found) return found;
    }
    return '';
  };

  return {
    sbd: findCol([
      /^sbd$/i,
      /số báo danh/i,
      /so bao danh/i,
      /mã sbd/i,
      /báo danh/i,
      /số bd/i,
    ]),
    fullName: findCol([
      /^họ và tên$/i,
      /^họ tên$/i,
      /họ và tên học sinh/i,
      /họ tên học sinh/i,
      /ho va ten/i,
      /tên học sinh/i,
      /họ và tên/i,
      /họ tên/i,
      /thí sinh/i,
    ]),
    dob: findCol([
      /ngày tháng năm sinh/i,
      /ngày sinh/i,
      /ngay sinh/i,
      /năm sinh/i,
      /sinh ngày/i,
      /dob/i,
    ]),
    gender: findCol([/giới tính/i, /gioi tinh/i, /^gt$/i, /nam\/nữ/i, /phái/i]),
    className: findCol([/^lớp$/i, /lớp học/i, /tên lớp/i, /^lop$/i, /lớp/i]),
    room: findCol([
      /^phòng thi$/i,
      /phòng thi/i,
      /phong thi/i,
      /^phòng$/i,
      /số phòng/i,
      /mã phòng/i,
      /p\.?\s*thi/i,
      /^pt$/i,
    ]),
    studentCode: findCol([
      /mã học sinh/i,
      /mã định danh/i,
      /mã hs/i,
      /ma hoc sinh/i,
      /ma dinh danh/i,
    ]),
  };
}

/**
 * Tự động nhận diện các cột trong FILE 2: DANH SÁCH HỌC SINH THEO LỚP
 */
export function autoDetectClassColumns(headers: string[]): ColumnMappingClass {
  const findCol = (patterns: RegExp[]): string => {
    for (const p of patterns) {
      const found = headers.find((h) => p.test(h.normalize('NFC').trim().toLowerCase()));
      if (found) return found;
    }
    return '';
  };

  return {
    stt: findCol([/^stt$/i, /số thứ tự/i, /^tt$/i, /thứ tự/i]),
    fullName: findCol([
      /^họ và tên$/i,
      /^họ tên$/i,
      /họ và tên học sinh/i,
      /họ tên học sinh/i,
      /ho va ten/i,
      /tên học sinh/i,
      /họ và tên/i,
      /họ tên/i,
    ]),
    dob: findCol([
      /ngày tháng năm sinh/i,
      /ngày sinh/i,
      /ngay sinh/i,
      /năm sinh/i,
      /sinh ngày/i,
      /dob/i,
    ]),
    gender: findCol([/giới tính/i, /gioi tinh/i, /^gt$/i, /nam\/nữ/i, /phái/i]),
    className: findCol([/^lớp$/i, /lớp học/i, /tên lớp/i, /^lop$/i, /lớp/i]),
    studentCode: findCol([
      /mã học sinh/i,
      /mã định danh/i,
      /mã hs/i,
      /ma hoc sinh/i,
      /ma dinh danh/i,
    ]),
  };
}

/**
 * Chuyển đổi các dòng Excel thô sang danh sách ExamRoomStudent theo cấu hình cột đã chọn.
 * Tự động ưu tiên phòng theo Sheet khi file có nhiều sheet (VD: 28 sheet -> 28 phòng, mỗi phòng gồm 2 khối thi).
 */
export function buildExamRoomStudents(
  rows: Record<string, unknown>[],
  mapping: ColumnMappingRoom
): ExamRoomStudent[] {
  let lastValidRoom = '';
  let lastValidClass = '';
  const result: ExamRoomStudent[] = [];

  rows.forEach((row) => {
    const fullName = mapping.fullName ? String(row[mapping.fullName] ?? '').trim() : '';
    // Bỏ qua các dòng tiêu đề phụ / dòng tổng kết không có tên học sinh hợp lệ
    if (
      rows.length > 1 &&
      (!fullName ||
        /^(stt|sbd|số\s*báo\s*danh|họ\s*và\s*tên|họ\s*tên|tổng\s*số|tổng\s*cộng|cộng|người\s*lập|hiệu\s*trưởng|chủ\s*tịch|ubnd|phòng\s*giáo\s*dục|danh\s*sách)/i.test(
          fullName
        ))
    ) {
      return;
    }

    const rawDob = mapping.dob ? row[mapping.dob] : '';
    const formattedDob = normalizeDob(rawDob) || String(rawDob ?? '').trim();

    const sheetRoom = String(row.__sheetRoom ?? '').trim();
    const explicitRoom = mapping.room ? normalizeRoomToken(row[mapping.room]) : '';
    const inferredRoom = normalizeRoomToken(row.__inferredRoom);

    // Nếu file có nhiều sheet (mỗi sheet là 1 phòng thi có 2 khối thi) thì ưu tiên cố định theo sheetRoom
    const resolvedRoom = sheetRoom || explicitRoom || inferredRoom || lastValidRoom || 'P01';
    if (resolvedRoom) {
      lastValidRoom = resolvedRoom;
    }

    const explicitClass = mapping.className ? String(row[mapping.className] ?? '').trim() : '';
    const inferredClass = String(row.__inferredClass ?? '').trim();
    const resolvedClass = explicitClass || inferredClass || lastValidClass || '';
    if (explicitClass || inferredClass) {
      lastValidClass = explicitClass || inferredClass;
    }

    const cleanRawRow = { ...row };
    delete cleanRawRow.__sheetRoom;
    delete cleanRawRow.__inferredRoom;
    delete cleanRawRow.__inferredClass;

    const idx = result.length;
    result.push({
      id: `room_row_${idx + 1}`,
      originalRowIndex: idx,
      sbd: mapping.sbd ? String(row[mapping.sbd] ?? '').trim() : String(idx + 1).padStart(3, '0'),
      fullName,
      dob: formattedDob,
      gender: mapping.gender ? String(row[mapping.gender] ?? '').trim() : '',
      className: resolvedClass,
      room: resolvedRoom,
      studentCode: mapping.studentCode ? String(row[mapping.studentCode] ?? '').trim() : '',
      rawRow: cleanRawRow,
    });
  });

  return result;
}

/**
 * Chuyển đổi các dòng Excel thô sang danh sách ClassListStudent theo cấu hình cột đã chọn
 */
export function buildClassListStudents(
  rows: Record<string, unknown>[],
  mapping: ColumnMappingClass
): ClassListStudent[] {
  let lastValidClass = '';

  return rows.map((row, idx) => {
    const rawDob = mapping.dob ? row[mapping.dob] : '';
    const formattedDob = normalizeDob(rawDob) || String(rawDob ?? '').trim();

    const explicitClass = mapping.className ? String(row[mapping.className] ?? '').trim() : '';
    const inferredClass = String(row.__inferredClass ?? '').trim();
    const resolvedClass = explicitClass || inferredClass || lastValidClass || '';
    if (explicitClass || inferredClass) {
      lastValidClass = explicitClass || inferredClass;
    }

    const cleanRawRow = { ...row };
    delete cleanRawRow.__inferredRoom;
    delete cleanRawRow.__inferredClass;

    return {
      id: `class_row_${idx + 1}`,
      originalRowIndex: idx,
      stt: mapping.stt && row[mapping.stt] !== '' ? String(row[mapping.stt]).trim() : idx + 1,
      fullName: mapping.fullName ? String(row[mapping.fullName] ?? '').trim() : '',
      dob: formattedDob,
      gender: mapping.gender ? String(row[mapping.gender] ?? '').trim() : '',
      className: resolvedClass,
      studentCode: mapping.studentCode ? String(row[mapping.studentCode] ?? '').trim() : '',
      subjectScores: {},
      rawRow: cleanRawRow,
    };
  });
}

export interface DataValidationReport {
  totalRows: number;
  missingInfoCount: number;
  duplicateCount: number;
  invalidDateCount: number;
  issues: {
    rowNumber: number;
    studentName: string;
    type: 'MISSING' | 'DUPLICATE' | 'FORMAT';
    detail: string;
  }[];
}

/**
 * Kiểm tra dữ liệu trùng lặp, thiếu thông tin và sai định dạng khi nhập File 1 hoặc File 2 (Mục II)
 */
export function validateImportedStudents(
  students: {
    fullName: string;
    dob: string;
    gender: string;
    className: string;
    sbd?: string;
    studentCode?: string;
  }[]
): DataValidationReport {
  const issues: DataValidationReport['issues'] = [];
  let missingInfoCount = 0;
  let duplicateCount = 0;
  let invalidDateCount = 0;

  const fourKeySeen = new Map<string, number>();
  const sbdSeen = new Map<string, number>();
  const codeSeen = new Map<string, number>();

  students.forEach((st, idx) => {
    const rowNumber = idx + 1;
    const fieldCheck = hasCompleteFourFields(st);
    if (!fieldCheck.complete) {
      missingInfoCount++;
      issues.push({
        rowNumber,
        studentName: st.fullName || '(Trống họ tên)',
        type: 'MISSING',
        detail: `Thiếu thông tin bắt buộc: ${fieldCheck.missingFields.join(', ')}`,
      });
    } else {
      const key = makeFourFieldKey(st);
      const prevRow = fourKeySeen.get(key);
      if (prevRow !== undefined) {
        duplicateCount++;
        issues.push({
          rowNumber,
          studentName: st.fullName,
          type: 'DUPLICATE',
          detail: `Trùng toàn bộ 4 thông tin (Họ tên, Ngày sinh, Giới tính, Lớp) với dòng STT ${prevRow}`,
        });
      } else {
        fourKeySeen.set(key, rowNumber);
      }
    }

    if (st.dob && !/^\d{2}\/\d{2}\/\d{4}$/.test(normalizeDob(st.dob))) {
      invalidDateCount++;
      issues.push({
        rowNumber,
        studentName: st.fullName || `(Dòng ${rowNumber})`,
        type: 'FORMAT',
        detail: `Ngày sinh "${st.dob}" không đúng chuẩn ngày/tháng/năm (DD/MM/YYYY)`,
      });
    }

    if (st.sbd) {
      const sbdNorm = st.sbd.trim().toUpperCase();
      if (sbdNorm) {
        const prevSbd = sbdSeen.get(sbdNorm);
        if (prevSbd !== undefined) {
          duplicateCount++;
          issues.push({
            rowNumber,
            studentName: st.fullName,
            type: 'DUPLICATE',
            detail: `Trùng Số báo danh "${st.sbd}" với dòng STT ${prevSbd}`,
          });
        } else {
          sbdSeen.set(sbdNorm, rowNumber);
        }
      }
    }

    if (st.studentCode) {
      const codeNorm = normalizeStudentCode(st.studentCode);
      if (codeNorm) {
        const prevCode = codeSeen.get(codeNorm);
        if (prevCode !== undefined) {
          duplicateCount++;
          issues.push({
            rowNumber,
            studentName: st.fullName,
            type: 'DUPLICATE',
            detail: `Trùng Mã học sinh "${st.studentCode}" với dòng STT ${prevCode}`,
          });
        } else {
          codeSeen.set(codeNorm, rowNumber);
        }
      }
    }
  });

  return {
    totalRows: students.length,
    missingInfoCount,
    duplicateCount,
    invalidDateCount,
    issues,
  };
}

/**
 * Xuất Workbook ra file .xlsx tải về trình duyệt
 */
function downloadWorkbook(wb: XLSX.WorkBook, fileName: string) {
  const safeName = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
  const claudeApi: any = (globalThis as any).claude;
  if (claudeApi && typeof claudeApi.use === 'function') {
    const raw = XLSX.write(wb, {bookType: 'xlsx', type: 'array'}) as ArrayBuffer;
    const blob = new Blob([raw], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    void (async () => {
      try {
        const downloads = await claudeApi.use('downloads');
        if (downloads) {
          await downloads.save({filename: safeName, data: blob});
          return;
        }
      } catch (err) {
        console.error('[downloads] save failed', err);
      }
      try {
        XLSX.writeFile(wb, safeName);
      } catch (err) {
        console.error('[downloads] fallback failed', err);
      }
    })();
    return;
  }
  XLSX.writeFile(wb, safeName);
}

/**
 * Báo cáo 1 & 2: Xuất danh sách điểm từng phòng thi hoặc toàn bộ phòng thi
 */
export function exportRoomScoresExcel(params: {
  roomStudents: ExamRoomStudent[];
  scoresMap: Record<string, number | null | undefined>;
  subjectName: string;
  batchName: string;
  roomFilter?: string;
}) {
  const { roomStudents, scoresMap, subjectName, batchName, roomFilter } = params;
  const wb = XLSX.utils.book_new();

  const filtered = roomFilter
    ? roomStudents.filter((s) => s.room === roomFilter)
    : roomStudents;

  const makeRows = (list: ExamRoomStudent[]) =>
    list.map((st, idx) => {
      const score = scoresMap[st.id];
      return {
        STT: idx + 1,
        'Số báo danh': st.sbd,
        'Họ và tên': st.fullName,
        'Ngày sinh': st.dob,
        'Giới tính': st.gender,
        Lớp: st.className,
        'Phòng thi': st.room,
        [`Điểm ${subjectName}`]: score !== null && score !== undefined ? score : '',
        'Ghi chú': score !== null && score !== undefined ? 'Đã nhập điểm' : 'Chưa nhập điểm',
      };
    });

  if (roomFilter) {
    const ws = XLSX.utils.json_to_sheet(makeRows(filtered));
    XLSX.utils.book_append_sheet(wb, ws, `Phong_${roomFilter}`.slice(0, 31));
    downloadWorkbook(wb, `Danh_sach_diem_Phong_${roomFilter}_${subjectName}.xlsx`);
    return;
  }

  // Sheet Tổng hợp toàn bộ phòng thi
  const allWs = XLSX.utils.json_to_sheet(makeRows(filtered));
  XLSX.utils.book_append_sheet(wb, allWs, 'Tat_ca_phong_thi');

  // Từng phòng thi 1 sheet riêng
  const rooms = Array.from(new Set(roomStudents.map((s) => s.room))).sort(compareNaturalVN);
  for (const r of rooms) {
    const roomList = roomStudents.filter((s) => s.room === r);
    const ws = XLSX.utils.json_to_sheet(makeRows(roomList));
    const sheetName = `Phong_${r}`.replace(/[\\/?*[\]]/g, '_').slice(0, 31);
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
  }

  downloadWorkbook(wb, `Danh_sach_diem_toan_bo_phong_thi_${subjectName}_${batchName}.xlsx`);
}

/**
 * Báo cáo 3 & 4: Xuất bảng thống kê phân loại điểm từng phòng hoặc toàn trường
 */
export function exportStatisticsExcel(params: {
  roomStudents: ExamRoomStudent[];
  scoresMap: Record<string, number | null | undefined>;
  subjectName: string;
  batchName: string;
  mode: 'BY_ROOM' | 'WHOLE_SCHOOL';
}) {
  const { roomStudents, scoresMap, subjectName, batchName, mode } = params;
  const wb = XLSX.utils.book_new();

  // Sheet 1: Bảng phân loại 6 khoảng điểm tổng hợp
  const allScores = roomStudents.map((s) => scoresMap[s.id] ?? null);
  const overallStats: ScoreStatisticsSummary = calculateScoreStatistics(allScores);

  const bracketRows = overallStats.brackets.map((b) => ({
    STT: b.index,
    'Khoảng điểm': b.label,
    'Ký hiệu đoạn': b.shortLabel,
    'Số bài': b.count,
    'Tỷ lệ (%)': b.percentage,
  }));

  bracketRows.push({
    STT: 7,
    'Khoảng điểm': 'TỔNG SỐ BÀI ĐÃ NHẬP ĐIỂM HỢP LỆ',
    'Ký hiệu đoạn': '[0; 10]',
    'Số bài': overallStats.scoredCount,
    'Tỷ lệ (%)': overallStats.scoredCount > 0 ? 100 : 0,
  });

  const summarySheetRows = [
    ...bracketRows,
    {
      STT: '',
      'Khoảng điểm': 'Tổng số bài chưa nhập điểm',
      'Ký hiệu đoạn': '',
      'Số bài': overallStats.unscoredCount,
      'Tỷ lệ (%)': '',
    },
    {
      STT: '',
      'Khoảng điểm': 'Điểm trung bình',
      'Ký hiệu đoạn': '',
      'Số bài': overallStats.averageScore ?? '',
      'Tỷ lệ (%)': '',
    },
    {
      STT: '',
      'Khoảng điểm': 'Điểm cao nhất',
      'Ký hiệu đoạn': '',
      'Số bài': overallStats.highestScore ?? '',
      'Tỷ lệ (%)': '',
    },
    {
      STT: '',
      'Khoảng điểm': 'Điểm thấp nhất',
      'Ký hiệu đoạn': '',
      'Số bài': overallStats.lowestScore ?? '',
      'Tỷ lệ (%)': '',
    },
  ];

  const wsOverall = XLSX.utils.json_to_sheet(summarySheetRows);
  XLSX.utils.book_append_sheet(wb, wsOverall, 'Thong_ke_toan_truong');

  // Sheet 2: Thống kê chi tiết theo từng phòng thi
  const rooms = Array.from(new Set(roomStudents.map((s) => s.room))).sort(compareNaturalVN);
  const byRoomRows = rooms.map((roomName, idx) => {
    const rStudents = roomStudents.filter((s) => s.room === roomName);
    const rStats = calculateScoreStatistics(rStudents.map((s) => scoresMap[s.id] ?? null));
    return {
      STT: idx + 1,
      'Phòng thi': roomName,
      'Tổng HS': rStats.totalStudents,
      'Đã nhập điểm': rStats.scoredCount,
      'Chưa nhập điểm': rStats.unscoredCount,
      'Từ 0 đến < 2': rStats.brackets[0].count,
      'Tỷ lệ 0-<2 (%)': rStats.brackets[0].percentage,
      'Từ 2 đến < 3,5': rStats.brackets[1].count,
      'Tỷ lệ 2-<3,5 (%)': rStats.brackets[1].percentage,
      'Từ 3,5 đến < 5': rStats.brackets[2].count,
      'Tỷ lệ 3,5-<5 (%)': rStats.brackets[2].percentage,
      'Từ 5 đến < 6,5': rStats.brackets[3].count,
      'Tỷ lệ 5-<6,5 (%)': rStats.brackets[3].percentage,
      'Từ 6,5 đến < 8': rStats.brackets[4].count,
      'Tỷ lệ 6,5-<8 (%)': rStats.brackets[4].percentage,
      'Từ 8 đến 10': rStats.brackets[5].count,
      'Tỷ lệ 8-10 (%)': rStats.brackets[5].percentage,
      'Điểm TB': rStats.averageScore ?? '',
      'Cao nhất': rStats.highestScore ?? '',
      'Thấp nhất': rStats.lowestScore ?? '',
    };
  });
  const wsByRoom = XLSX.utils.json_to_sheet(byRoomRows);
  XLSX.utils.book_append_sheet(wb, wsByRoom, 'Thong_ke_theo_phong');

  // Sheet 3: Thống kê chi tiết theo từng lớp
  const classes = Array.from(new Set(roomStudents.map((s) => s.className))).sort(compareNaturalVN);
  const byClassRows = classes.map((clsName, idx) => {
    const cStudents = roomStudents.filter((s) => s.className === clsName);
    const cStats = calculateScoreStatistics(cStudents.map((s) => scoresMap[s.id] ?? null));
    return {
      STT: idx + 1,
      Lớp: clsName,
      'Tổng HS dự thi': cStats.totalStudents,
      'Đã nhập điểm': cStats.scoredCount,
      'Chưa nhập điểm': cStats.unscoredCount,
      'Từ 0 đến < 2': cStats.brackets[0].count,
      'Từ 2 đến < 3,5': cStats.brackets[1].count,
      'Từ 3,5 đến < 5': cStats.brackets[2].count,
      'Từ 5 đến < 6,5': cStats.brackets[3].count,
      'Từ 6,5 đến < 8': cStats.brackets[4].count,
      'Từ 8 đến 10': cStats.brackets[5].count,
      'Điểm TB': cStats.averageScore ?? '',
      'Cao nhất': cStats.highestScore ?? '',
      'Thấp nhất': cStats.lowestScore ?? '',
    };
  });
  const wsByClass = XLSX.utils.json_to_sheet(byClassRows);
  XLSX.utils.book_append_sheet(wb, wsByClass, 'Thong_ke_theo_lop');

  const filePrefix =
    mode === 'BY_ROOM'
      ? `Thong_ke_phan_loai_diem_theo_phong_${subjectName}`
      : `Thong_ke_phan_loai_diem_toan_truong_${subjectName}_${batchName}`;
  downloadWorkbook(wb, `${filePrefix}.xlsx`);
}

/**
 * Báo cáo 5 & 6: Xuất danh sách học sinh chưa kết chuyển hoặc bị trùng/sai thông tin
 */
export function exportReconciliationIssuesExcel(params: {
  reconciliationItems: StudentReconciliationItem[];
  subjectName: string;
  mode: 'UNTRANSFERRED' | 'MISMATCH_OR_DUPLICATE';
}) {
  const { reconciliationItems, subjectName, mode } = params;
  const wb = XLSX.utils.book_new();

  const filtered = reconciliationItems.filter((item) => {
    if (mode === 'UNTRANSFERRED') {
      return !item.canTransfer;
    }
    return (
      item.status === 'NOT_FOUND' ||
      item.status === 'WRONG_DOB' ||
      item.status === 'WRONG_GENDER' ||
      item.status === 'WRONG_CLASS' ||
      item.status === 'DUPLICATE' ||
      item.status === 'MISSING_DATA'
    );
  });

  const rows = filtered.map((item, idx) => ({
    STT: idx + 1,
    'Số báo danh': item.roomStudent.sbd,
    'Họ và tên (Phòng thi)': item.roomStudent.fullName,
    'Ngày sinh (Phòng thi)': item.roomStudent.dob,
    'Giới tính (Phòng thi)': item.roomStudent.gender,
    'Lớp (Phòng thi)': item.roomStudent.className,
    'Phòng thi': item.roomStudent.room,
    [`Điểm ${subjectName}`]:
      item.score !== null && item.score !== undefined ? item.score : 'Chưa nhập',
    'Trạng thái đối chiếu': item.statusLabel,
    'Chi tiết nguyên nhân cần xác minh': item.statusReason,
  }));

  const ws = XLSX.utils.json_to_sheet(
    rows.length > 0
      ? rows
      : [
          {
            'Thông báo':
              'Không có học sinh nào nằm trong danh sách lỗi/chưa kết chuyển.',
          },
        ]
  );
  XLSX.utils.book_append_sheet(wb, ws, 'Danh_sach_can_xac_minh');

  const fileName =
    mode === 'UNTRANSFERRED'
      ? `Danh_sach_HS_chua_ket_chuyen_${subjectName}.xlsx`
      : `Danh_sach_HS_trung_hoac_sai_thong_tin_${subjectName}.xlsx`;
  downloadWorkbook(wb, fileName);
}

/**
 * Báo cáo 7 (QUAN TRỌNG NHẤT - Mục IX):
 * Xuất Danh sách lớp đã được bổ sung điểm.
 * Giữ nguyên toàn bộ các cột gốc, thứ tự học sinh và thông tin gốc.
 * Chỉ hiển thị duy nhất cột điểm của môn đã chọn nhập điểm.
 */
export function exportClassListWithTransferredScoresExcel(params: {
  classStudents: ClassListStudent[];
  classRawHeaders: string[];
  subjects: ExamSubject[];
  classFilter?: string;
  subjectFilterId?: string;
}) {
  const { classStudents, classRawHeaders, subjects, classFilter, subjectFilterId } = params;
  const wb = XLSX.utils.book_new();

  const targetSubjects = subjectFilterId
    ? subjects.filter((s) => s.id === subjectFilterId)
    : subjects.slice(0, 1);

  const selectedSubjNames = new Set(
    targetSubjects.map((s) => (s.targetColumnName || `Điểm ${s.name}`).trim().toLowerCase())
  );
  const allKnownSubjectColumns = new Set(
    subjects.map((s) => (s.targetColumnName || `Điểm ${s.name}`).trim().toLowerCase())
  );

  const rawBaseHeaders =
    classRawHeaders.length > 0
      ? [...classRawHeaders]
      : ['STT', 'Mã học sinh', 'Họ và tên', 'Ngày sinh', 'Giới tính', 'Lớp'];

  const baseHeaders = rawBaseHeaders.filter((h) => {
    const hNorm = h.trim().toLowerCase();
    if (allKnownSubjectColumns.has(hNorm) && !selectedSubjNames.has(hNorm)) {
      return false;
    }
    return true;
  });

  const finalHeaders = [...baseHeaders];
  for (const subj of targetSubjects) {
    const colName = subj.targetColumnName || `Điểm ${subj.name}`;
    if (!finalHeaders.includes(colName)) {
      finalHeaders.push(colName);
    }
  }

  const sortedStudents = [...classStudents].sort(
    (a, b) => a.originalRowIndex - b.originalRowIndex
  );

  const filteredStudents = classFilter
    ? sortedStudents.filter((s) => s.className === classFilter)
    : sortedStudents;

  const buildSheetFromStudents = (list: ClassListStudent[]) => {
    const aoa: unknown[][] = [finalHeaders];
    for (const st of list) {
      const rowData: Record<string, unknown> = {
        STT: st.stt,
        'Mã học sinh': st.studentCode || '',
        'Họ và tên': st.fullName,
        'Ngày sinh': st.dob,
        'Giới tính': st.gender,
        Lớp: st.className,
        ...st.rawRow,
      };
      for (const subj of targetSubjects) {
        const colName = subj.targetColumnName || `Điểm ${subj.name}`;
        const val = st.subjectScores?.[subj.id];
        if (val !== null && val !== undefined && Number.isFinite(val)) {
          rowData[colName] = val;
        } else {
          rowData[colName] = '';
        }
      }
      const rowArr = finalHeaders.map((h) =>
        rowData[h] !== undefined && rowData[h] !== null ? rowData[h] : ''
      );
      aoa.push(rowArr);
    }
    return XLSX.utils.aoa_to_sheet(aoa);
  };

  const subjSuffix =
    targetSubjects.length > 0 ? `_Mon_${targetSubjects[0].name}` : '';

  if (classFilter) {
    const ws = buildSheetFromStudents(filteredStudents);
    XLSX.utils.book_append_sheet(wb, ws, `Lop_${classFilter}`.slice(0, 31));
    downloadWorkbook(wb, `Danh_sach_lop_${classFilter}${subjSuffix}.xlsx`);
    return;
  }

  const wsAll = buildSheetFromStudents(filteredStudents);
  XLSX.utils.book_append_sheet(wb, wsAll, 'Danh_sach_lop_toan_truong');

  const classes = Array.from(new Set(sortedStudents.map((s) => s.className)))
    .filter(Boolean)
    .sort(compareNaturalVN);
  for (const cls of classes) {
    const clsList = sortedStudents.filter((s) => s.className === cls);
    const wsCls = buildSheetFromStudents(clsList);
    const safeSheet = `Lop_${cls}`.replace(/[\\/?*[\]]/g, '_').slice(0, 31);
    XLSX.utils.book_append_sheet(wb, wsCls, safeSheet);
  }

  downloadWorkbook(wb, `Danh_sach_lop_da_bo_sung_diem${subjSuffix}.xlsx`);
}

/**
 * Tạo và tải về File Excel mẫu chuẩn cấu trúc (File 1: Danh sách phòng thi với nhiều phòng P01..P04 hoặc File 2: Danh sách lớp)
 */
export function downloadTemplateExcelFile(type: 'ROOM_TEMPLATE' | 'CLASS_TEMPLATE') {
  const wb = XLSX.utils.book_new();

  if (type === 'ROOM_TEMPLATE') {
    const sampleRoomRows = [
      {
        STT: 1,
        'Số báo danh': 'THCS001',
        'Mã học sinh': 'HS6A1_01',
        'Họ và tên': 'Nguyễn Văn An',
        'Ngày tháng năm sinh': '10/05/2012',
        'Giới tính': 'Nam',
        Lớp: '6A1',
        'Phòng thi': 'P01',
      },
      {
        STT: 2,
        'Số báo danh': 'THCS002',
        'Mã học sinh': 'HS6A1_02',
        'Họ và tên': 'Nguyễn Văn An',
        'Ngày tháng năm sinh': '22/08/2012',
        'Giới tính': 'Nam',
        Lớp: '6A1',
        'Phòng thi': 'P01',
      },
      {
        STT: 3,
        'Số báo danh': 'THCS003',
        'Mã học sinh': 'HS6A1_03',
        'Họ và tên': 'Trần Ngọc Bích',
        'Ngày tháng năm sinh': '14/03/2012',
        'Giới tính': 'Nữ',
        Lớp: '6A1',
        'Phòng thi': 'P01',
      },
      {
        STT: 4,
        'Số báo danh': 'THCS004',
        'Mã học sinh': 'HS6A2_01',
        'Họ và tên': 'Lê Hoàng Minh',
        'Ngày tháng năm sinh': '05/11/2012',
        'Giới tính': 'Nam',
        Lớp: '6A2',
        'Phòng thi': 'P02',
      },
      {
        STT: 5,
        'Số báo danh': 'THCS005',
        'Mã học sinh': 'HS6A2_02',
        'Họ và tên': 'Phạm Thu Hà',
        'Ngày tháng năm sinh': '19/09/2012',
        'Giới tính': 'Nữ',
        Lớp: '6A2',
        'Phòng thi': 'P02',
      },
      {
        STT: 6,
        'Số báo danh': 'THCS006',
        'Mã học sinh': 'HS6A2_03',
        'Họ và tên': 'Hoàng Đức Anh',
        'Ngày tháng năm sinh': '28/02/2012',
        'Giới tính': 'Nam',
        Lớp: '6A2',
        'Phòng thi': 'P03',
      },
      {
        STT: 7,
        'Số báo danh': 'THCS007',
        'Mã học sinh': 'HS7A1_01',
        'Họ và tên': 'Vũ Minh Châu',
        'Ngày tháng năm sinh': '02/06/2011',
        'Giới tính': 'Nữ',
        Lớp: '7A1',
        'Phòng thi': 'P03',
      },
      {
        STT: 8,
        'Số báo danh': 'THCS008',
        'Mã học sinh': 'HS7A1_02',
        'Họ và tên': 'Đặng Quốc Khánh',
        'Ngày tháng năm sinh': '02/09/2011',
        'Giới tính': 'Nam',
        Lớp: '7A1',
        'Phòng thi': 'P04',
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sampleRoomRows);
    XLSX.utils.book_append_sheet(wb, ws, 'Danh_sach_phong_thi');
    downloadWorkbook(wb, 'Mau_File_1_Danh_Sach_Phong_Thi_THCS.xlsx');
  } else {
    const sampleClassRows = [
      {
        STT: 1,
        'Mã học sinh': 'HS6A1_01',
        'Họ và tên': 'Nguyễn Văn An',
        'Ngày tháng năm sinh': '10/05/2012',
        'Giới tính': 'Nam',
        Lớp: '6A1',
        'Ghi chú GVCN': 'Con thương binh',
      },
      {
        STT: 2,
        'Mã học sinh': 'HS6A1_02',
        'Họ và tên': 'Nguyễn Văn An',
        'Ngày tháng năm sinh': '22/08/2012',
        'Giới tính': 'Nam',
        Lớp: '6A1',
        'Ghi chú GVCN': 'Trùng họ tên với STT 1 nhưng khác ngày sinh',
      },
      {
        STT: 3,
        'Mã học sinh': 'HS6A1_03',
        'Họ và tên': 'Trần Ngọc Bích',
        'Ngày tháng năm sinh': '14/03/2012',
        'Giới tính': 'Nữ',
        Lớp: '6A1',
        'Ghi chú GVCN': 'Lớp trưởng',
      },
      {
        STT: 4,
        'Mã học sinh': 'HS6A2_01',
        'Họ và tên': 'Lê Hoàng Minh',
        'Ngày tháng năm sinh': '05/11/2012',
        'Giới tính': 'Nam',
        Lớp: '6A2',
        'Ghi chú GVCN': '',
      },
      {
        STT: 5,
        'Mã học sinh': 'HS6A2_02',
        'Họ và tên': 'Phạm Thu Hà',
        'Ngày tháng năm sinh': '19/09/2012',
        'Giới tính': 'Nữ',
        Lớp: '6A2',
        'Ghi chú GVCN': '',
      },
      {
        STT: 6,
        'Mã học sinh': 'HS6A2_03',
        'Họ và tên': 'Hoàng Đức Anh',
        'Ngày tháng năm sinh': '28/02/2012',
        'Giới tính': 'Nam',
        Lớp: '6A2',
        'Ghi chú GVCN': '',
      },
      {
        STT: 7,
        'Mã học sinh': 'HS7A1_01',
        'Họ và tên': 'Vũ Minh Châu',
        'Ngày tháng năm sinh': '02/06/2011',
        'Giới tính': 'Nữ',
        Lớp: '7A1',
        'Ghi chú GVCN': '',
      },
      {
        STT: 8,
        'Mã học sinh': 'HS7A1_02',
        'Họ và tên': 'Đặng Quốc Khánh',
        'Ngày tháng năm sinh': '02/09/2011',
        'Giới tính': 'Nam',
        Lớp: '7A1',
        'Ghi chú GVCN': '',
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sampleClassRows);
    XLSX.utils.book_append_sheet(wb, ws, 'Danh_sach_lop');
    downloadWorkbook(wb, 'Mau_File_2_Danh_Sach_Hoc_Sinh_Theo_Lop_THCS.xlsx');
  }
}

export { formatScoreVN };

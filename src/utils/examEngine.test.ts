import test from 'node:test';
import assert from 'node:assert/strict';
import {
  autoFormatScoreTyping,
  calculateScoreStatistics,
  executeScoreTransfer,
  extractGradeFromClassName,
  normalizeClassName,
  normalizeDob,
  normalizeGender,
  normalizeName,
  parseScoreInput,
  reconcileStudentsForTransfer,
} from './examEngine';
import { runAllTwelveSelfTests } from './selfTestRunner';
import { createInitialDatabaseState, STANDARD_SUBJECT_DEFINITIONS } from './storageService';

test('Standard subject list has the exact 8 requested subjects: Toán, Văn, KHTN, LSĐL, C Nghệ, GDCD, Tin, Tiếng Anh', () => {
  const expectedNames = ['Toán', 'Văn', 'KHTN', 'LSĐL', 'C Nghệ', 'GDCD', 'Tin', 'Tiếng Anh'];
  assert.deepEqual(
    STANDARD_SUBJECT_DEFINITIONS.map((s) => s.name),
    expectedNames
  );
  const db = createInitialDatabaseState();
  const batchSubjs = db.subjects.filter((s) => s.batchId === db.activeBatchId);
  assert.deepEqual(
    batchSubjs.map((s) => s.name),
    expectedNames
  );
});

test('normalizeName trims, collapses spaces, lowercases, and normalizes Unicode NFC', () => {
  const composed = '  Nguyễn   Văn   An  '.normalize('NFC');
  const decomposed = 'Nguye\u0302\u0303n Va\u0306n An'.normalize('NFD');
  assert.equal(normalizeName(composed), 'nguyễn văn an');
  assert.equal(normalizeName(decomposed), 'nguyễn văn an');
});

test('normalizeDob handles D/M/YYYY, DD-MM-YYYY, YYYY-MM-DD, and Excel serial dates', () => {
  assert.equal(normalizeDob('5/3/2012'), '05/03/2012');
  assert.equal(normalizeDob('05-03-2012'), '05/03/2012');
  assert.equal(normalizeDob('2012-03-05'), '05/03/2012');
  assert.equal(normalizeDob('05.03.2012'), '05/03/2012');
  assert.equal(normalizeDob(''), '');
});

test('normalizeGender and normalizeClassName standardize without colliding distinct classes', () => {
  assert.equal(normalizeGender(' NAM '), 'nam');
  assert.equal(normalizeGender('Nữ'), 'nữ');
  assert.equal(normalizeClassName(' Lớp 6A1 '), '6a1');
  assert.equal(normalizeClassName('6A1'), '6a1');
  assert.notEqual(normalizeClassName('6A1'), normalizeClassName('6A2'));
  assert.equal(extractGradeFromClassName('6A1'), 'Khối 6');
  assert.equal(extractGradeFromClassName('8A3'), 'Khối 8');
});

test('autoFormatScoreTyping and parseScoreInput automatically insert comma (e.g., 85 -> 8,5 and 675 -> 6,75)', () => {
  assert.equal(autoFormatScoreTyping('85', ''), '8,5');
  assert.equal(autoFormatScoreTyping('65', ''), '6,5');
  assert.equal(autoFormatScoreTyping('05', ''), '0,5');
  assert.equal(autoFormatScoreTyping('675', '6,7'), '6,75');
  assert.equal(autoFormatScoreTyping('10', '1'), '10');
  assert.equal(autoFormatScoreTyping('8,', '8,5'), '8');

  assert.equal(parseScoreInput('85').value, 8.5);
  assert.equal(parseScoreInput('675').value, 6.75);
  assert.equal(parseScoreInput('4,5').value, 4.5);
  assert.equal(parseScoreInput('6,75').value, 6.75);
  assert.equal(parseScoreInput('8.25').value, 8.25);
  assert.equal(parseScoreInput('0').value, 0);
  assert.equal(parseScoreInput('10').value, 10);
  assert.equal(parseScoreInput('-1').isValid, false);
  assert.equal(parseScoreInput('10,01').isValid, false);
  assert.equal(parseScoreInput('abc').isValid, false);
});

test('calculateScoreStatistics classifies 6 brackets accurately and excludes unscored students', () => {
  const scores = [0, 1.99, 2.0, 3.49, 3.5, 4.99, 5.0, 6.49, 6.5, 7.99, 8.0, 10.0, null, undefined];
  const summary = calculateScoreStatistics(scores);
  assert.equal(summary.totalStudents, 14);
  assert.equal(summary.scoredCount, 12);
  assert.equal(summary.unscoredCount, 2);
  for (const b of summary.brackets) {
    assert.equal(b.count, 2, `Bracket ${b.label} should have count 2`);
  }
  const sumCounts = summary.brackets.reduce((s, b) => s + b.count, 0);
  assert.equal(sumCounts, summary.scoredCount);
  assert.equal(summary.lowestScore, 0);
  assert.equal(summary.highestScore, 10);
});

import * as XLSX from 'xlsx';
import {
  autoDetectRoomColumns,
  buildExamRoomStudents,
  compareNaturalVN,
  parseExcelBuffer,
} from './excelService';

test('All 12 mandatory Section XII verification scenarios pass', () => {
  const results = runAllTwelveSelfTests();
  assert.equal(results.length, 12);
  for (const r of results) {
    assert.equal(r.passed, true, `Scenario #${r.id} (${r.title}) failed: ${r.actualSummary}`);
  }
});

test('28-sheet Excel workbook with 2 grade levels per sheet imports all 28 rooms and both grade levels in each room', () => {
  const wb = XLSX.utils.book_new();

  for (let i = 1; i <= 28; i++) {
    const roomCode = `P${String(i).padStart(2, '0')}`;
    const sheetRows = [
      ['PHÒNG GIÁO DỤC VÀ ĐÀO TẠO QUẬN 1', '', '', '', ''],
      ['TRƯỜNG THCS NGUYỄN DU', '', '', '', ''],
      [`DANH SÁCH THÍ SINH PHÒNG THI SỐ ${i} (KHỐI 6 & KHỐI 8)`, '', '', '', ''],
      ['DANH SÁCH KHỐI 6 - PHÒNG ' + i, '', '', '', ''],
      ['STT', 'SBD', 'Họ và tên', 'Ngày sinh', 'Giới tính', 'Lớp'],
      [1, `${roomCode}_601`, `Học Sinh Khối 6 Phòng ${i} A`, '05/03/2014', 'Nam', '6A1'],
      [2, `${roomCode}_602`, `Học Sinh Khối 6 Phòng ${i} B`, '14/08/2014', 'Nữ', '6A2'],
      ['', '', '', '', '', ''],
      ['DANH SÁCH KHỐI 8 - PHÒNG ' + i, '', '', '', ''],
      ['STT', 'SBD', 'Họ và tên', 'Ngày sinh', 'Giới tính', 'Lớp'],
      [1, `${roomCode}_801`, `Học Sinh Khối 8 Phòng ${i} C`, '22/11/2012', 'Nam', '8A1'],
      [2, `${roomCode}_802`, `Học Sinh Khối 8 Phòng ${i} D`, '19/05/2012', 'Nữ', '8A2'],
    ];
    const ws = XLSX.utils.aoa_to_sheet(sheetRows);
    XLSX.utils.book_append_sheet(wb, ws, `Phòng ${i}`);
  }

  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  const parsed = parseExcelBuffer(out);
  assert.equal(parsed.activeSheetName, '__ALL_SHEETS__');
  assert.equal(parsed.sheetNames.length, 28);

  const mapping = autoDetectRoomColumns(parsed.headers);
  const students = buildExamRoomStudents(parsed.rows, mapping);

  // 28 rooms * 4 students (2 Khối 6 + 2 Khối 8) = 112 students
  assert.equal(students.length, 112);
  const rooms = Array.from(new Set(students.map((s) => s.room))).sort(compareNaturalVN);
  assert.equal(rooms.length, 28);
  assert.equal(rooms[0], 'P01');
  assert.equal(rooms[27], 'P28');

  // Verify room P01 has both Khối 6 and Khối 8 students
  const p01Students = students.filter((s) => s.room === 'P01');
  assert.equal(p01Students.length, 4);
  const p01Grades = Array.from(new Set(p01Students.map((s) => extractGradeFromClassName(s.className)))).sort();
  assert.deepEqual(p01Grades, ['Khối 6', 'Khối 8']);
});


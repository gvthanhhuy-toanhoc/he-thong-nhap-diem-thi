import {
  calculateScoreStatistics,
  executeScoreTransfer,
  parseScoreInput,
  reconcileStudentsForTransfer,
} from './examEngine';
import { ClassListStudent, ExamRoomStudent } from '../types/exam';

export interface SelfTestScenarioResult {
  id: number;
  title: string;
  description: string;
  passed: boolean;
  expectedSummary: string;
  actualSummary: string;
}

/**
 * Thực thi tự động toàn bộ 12 kịch bản kiểm thử bắt buộc theo Mục XII.
 */
export function runAllTwelveSelfTests(): SelfTestScenarioResult[] {
  const results: SelfTestScenarioResult[] = [];

  // Kịch bản 1: Hai học sinh trùng họ tên nhưng khác ngày sinh
  {
    const classList: ClassListStudent[] = [
      {
        id: 'c1',
        originalRowIndex: 0,
        stt: 1,
        fullName: 'Nguyễn Văn An',
        dob: '10/05/2012',
        gender: 'Nam',
        className: '6A1',
        subjectScores: {},
        rawRow: { STT: 1, 'Họ và tên': 'Nguyễn Văn An', 'Ngày sinh': '10/05/2012', 'Giới tính': 'Nam', Lớp: '6A1' },
      },
      {
        id: 'c2',
        originalRowIndex: 1,
        stt: 2,
        fullName: 'Nguyễn Văn An',
        dob: '22/08/2012',
        gender: 'Nam',
        className: '6A1',
        subjectScores: {},
        rawRow: { STT: 2, 'Họ và tên': 'Nguyễn Văn An', 'Ngày sinh': '22/08/2012', 'Giới tính': 'Nam', Lớp: '6A1' },
      },
    ];

    const roomList: ExamRoomStudent[] = [
      {
        id: 'r1',
        originalRowIndex: 0,
        sbd: '001',
        fullName: 'Nguyễn Văn An',
        dob: '15/09/2012', // Khác ngày sinh với cả 2 HS trong lớp
        gender: 'Nam',
        className: '6A1',
        room: 'P01',
        rawRow: {},
      },
      {
        id: 'r2',
        originalRowIndex: 1,
        sbd: '002',
        fullName: 'Nguyễn Văn An',
        dob: '22/08/2012', // Khớp chính xác với HS thứ 2 (c2)
        gender: 'Nam',
        className: '6A1',
        room: 'P01',
        rawRow: {},
      },
    ];

    const rec = reconcileStudentsForTransfer({
      roomStudents: roomList,
      classStudents: classList,
      scoresMap: { r1: 8.5, r2: 9.0 },
      subjectId: 'TOAN',
    });

    const passed =
      rec[0].status === 'WRONG_DOB' &&
      rec[0].canTransfer === false &&
      rec[1].status === 'MATCHED' &&
      rec[1].matchedClassStudent?.id === 'c2';

    results.push({
      id: 1,
      title: 'Hai học sinh trùng họ tên nhưng khác ngày sinh',
      description: 'Kiểm tra không ghép nhầm điểm giữa hai học sinh cùng tên Nguyễn Văn An nhưng khác ngày sinh.',
      passed,
      expectedSummary: 'HS lệch ngày sinh báo "Sai ngày sinh" (không chuyển); HS đúng ngày sinh 22/08/2012 ghép đúng dòng c2.',
      actualSummary: `SBD 001: ${rec[0].statusLabel} (chuyển=${rec[0].canTransfer}); SBD 002: ${rec[1].statusLabel} -> khớp ID ${rec[1].matchedClassStudent?.id}`,
    });
  }

  // Kịch bản 2: Hai học sinh trùng họ tên và ngày sinh nhưng khác giới tính
  {
    const classList: ClassListStudent[] = [
      {
        id: 'c1',
        originalRowIndex: 0,
        stt: 1,
        fullName: 'Trần Minh Anh',
        dob: '12/04/2012',
        gender: 'Nữ',
        className: '7A2',
        subjectScores: {},
        rawRow: {},
      },
    ];
    const roomList: ExamRoomStudent[] = [
      {
        id: 'r1',
        originalRowIndex: 0,
        sbd: '003',
        fullName: 'Trần Minh Anh',
        dob: '12/04/2012',
        gender: 'Nam', // Khác giới tính
        className: '7A2',
        room: 'P01',
        rawRow: {},
      },
    ];
    const rec = reconcileStudentsForTransfer({
      roomStudents: roomList,
      classStudents: classList,
      scoresMap: { r1: 7.5 },
      subjectId: 'TOAN',
    });
    const passed = rec[0].status === 'WRONG_GENDER' && rec[0].canTransfer === false;
    results.push({
      id: 2,
      title: 'Hai học sinh trùng họ tên và ngày sinh nhưng khác giới tính',
      description: 'Trần Minh Anh (12/04/2012) nhưng phòng thi ghi Nam, danh sách lớp ghi Nữ.',
      passed,
      expectedSummary: 'Trạng thái "Sai giới tính", khóa kết chuyển tự động (canTransfer = false).',
      actualSummary: `${rec[0].statusLabel} — ${rec[0].statusReason}`,
    });
  }

  // Kịch bản 3: Hai học sinh trùng họ tên, ngày sinh, giới tính nhưng khác lớp
  {
    const classList: ClassListStudent[] = [
      {
        id: 'c1',
        originalRowIndex: 0,
        stt: 1,
        fullName: 'Lê Hoàng Nam',
        dob: '05/11/2011',
        gender: 'Nam',
        className: '8A1',
        subjectScores: {},
        rawRow: {},
      },
    ];
    const roomList: ExamRoomStudent[] = [
      {
        id: 'r1',
        originalRowIndex: 0,
        sbd: '004',
        fullName: 'Lê Hoàng Nam',
        dob: '05/11/2011',
        gender: 'Nam',
        className: '8A2', // Khác lớp
        room: 'P02',
        rawRow: {},
      },
    ];
    const rec = reconcileStudentsForTransfer({
      roomStudents: roomList,
      classStudents: classList,
      scoresMap: { r1: 8.0 },
      subjectId: 'TOAN',
    });
    const passed = rec[0].status === 'WRONG_CLASS' && rec[0].canTransfer === false;
    results.push({
      id: 3,
      title: 'Hai học sinh trùng họ tên, ngày sinh, giới tính nhưng khác lớp',
      description: 'Lê Hoàng Nam (05/11/2011, Nam) nhưng phòng thi ghi 8A2, danh sách lớp là 8A1.',
      passed,
      expectedSummary: 'Trạng thái "Sai lớp", không tự động kết chuyển.',
      actualSummary: `${rec[0].statusLabel} — ${rec[0].statusReason}`,
    });
  }

  // Kịch bản 4: Hai học sinh trùng toàn bộ 4 thông tin
  {
    const classList: ClassListStudent[] = [
      {
        id: 'c1',
        originalRowIndex: 0,
        stt: 1,
        fullName: 'Phạm Gia Huy',
        dob: '01/01/2013',
        gender: 'Nam',
        className: '6A3',
        subjectScores: {},
        rawRow: {},
      },
      {
        id: 'c2',
        originalRowIndex: 1,
        stt: 2,
        fullName: 'Phạm Gia Huy',
        dob: '01/01/2013',
        gender: 'Nam',
        className: '6A3',
        subjectScores: {},
        rawRow: {},
      },
    ];
    const roomList: ExamRoomStudent[] = [
      {
        id: 'r1',
        originalRowIndex: 0,
        sbd: '005',
        fullName: 'Phạm Gia Huy',
        dob: '01/01/2013',
        gender: 'Nam',
        className: '6A3',
        room: 'P02',
        rawRow: {},
      },
    ];
    const rec = reconcileStudentsForTransfer({
      roomStudents: roomList,
      classStudents: classList,
      scoresMap: { r1: 9.5 },
      subjectId: 'TOAN',
    });
    const passed = rec[0].status === 'DUPLICATE' && rec[0].canTransfer === false;
    results.push({
      id: 4,
      title: 'Hai học sinh trùng toàn bộ 4 thông tin',
      description: 'Có 2 học sinh trong cùng lớp 6A3 trùng cả Họ tên, Ngày sinh, Giới tính, Lớp.',
      passed,
      expectedSummary: 'Trạng thái "Trùng thông tin", yêu cầu kiểm tra thủ công, không tự động ghép.',
      actualSummary: `${rec[0].statusLabel} — ${rec[0].statusReason}`,
    });
  }

  // Kịch bản 5: Học sinh có thông tin thiếu
  {
    const classList: ClassListStudent[] = [
      {
        id: 'c1',
        originalRowIndex: 0,
        stt: 1,
        fullName: 'Vũ Thị Mai',
        dob: '19/05/2012',
        gender: 'Nữ',
        className: '7A1',
        subjectScores: {},
        rawRow: {},
      },
    ];
    const roomList: ExamRoomStudent[] = [
      {
        id: 'r1',
        originalRowIndex: 0,
        sbd: '006',
        fullName: 'Vũ Thị Mai',
        dob: '', // Thiếu ngày sinh
        gender: 'Nữ',
        className: '7A1',
        room: 'P01',
        rawRow: {},
      },
    ];
    const rec = reconcileStudentsForTransfer({
      roomStudents: roomList,
      classStudents: classList,
      scoresMap: { r1: 7.0 },
      subjectId: 'TOAN',
    });
    const passed = rec[0].status === 'MISSING_DATA' && rec[0].canTransfer === false;
    results.push({
      id: 5,
      title: 'Học sinh có thông tin thiếu (thiếu ngày sinh/giới tính/lớp)',
      description: 'Học sinh Vũ Thị Mai bị bỏ trống Ngày sinh trên danh sách phòng thi.',
      passed,
      expectedSummary: 'Trạng thái "Thiếu dữ liệu", đưa vào danh sách cần xác minh, không suy đoán.',
      actualSummary: `${rec[0].statusLabel} — ${rec[0].statusReason}`,
    });
  }

  // Kịch bản 6: Học sinh không có trong danh sách lớp
  {
    const classList: ClassListStudent[] = [
      {
        id: 'c1',
        originalRowIndex: 0,
        stt: 1,
        fullName: 'Đặng Quốc Bảo',
        dob: '02/09/2010',
        gender: 'Nam',
        className: '9A1',
        subjectScores: {},
        rawRow: {},
      },
    ];
    const roomList: ExamRoomStudent[] = [
      {
        id: 'r1',
        originalRowIndex: 0,
        sbd: '007',
        fullName: 'Hoàng Thanh Tùng',
        dob: '14/02/2010',
        gender: 'Nam',
        className: '9A1',
        room: 'P03',
        rawRow: {},
      },
    ];
    const rec = reconcileStudentsForTransfer({
      roomStudents: roomList,
      classStudents: classList,
      scoresMap: { r1: 6.5 },
      subjectId: 'TOAN',
    });
    const passed = rec[0].status === 'NOT_FOUND' && rec[0].canTransfer === false;
    results.push({
      id: 6,
      title: 'Học sinh không có trong danh sách lớp',
      description: 'Học sinh Hoàng Thanh Tùng có trong phòng thi nhưng không tồn tại trong danh sách lớp.',
      passed,
      expectedSummary: 'Trạng thái "Không tìm thấy học sinh", không kết chuyển.',
      actualSummary: `${rec[0].statusLabel} — ${rec[0].statusReason}`,
    });
  }

  // Kịch bản 7: Học sinh đã có điểm từ trước
  {
    const classList: ClassListStudent[] = [
      {
        id: 'c1',
        originalRowIndex: 0,
        stt: 1,
        fullName: 'Bùi Phương Thảo',
        dob: '20/10/2011',
        gender: 'Nữ',
        className: '8A1',
        subjectScores: { TOAN: 7.0 },
        rawRow: { 'Điểm Toán': 7.0 },
      },
    ];
    const roomList: ExamRoomStudent[] = [
      {
        id: 'r1',
        originalRowIndex: 0,
        sbd: '008',
        fullName: 'Bùi Phương Thảo',
        dob: '20/10/2011',
        gender: 'Nữ',
        className: '8A1',
        room: 'P01',
        rawRow: {},
      },
    ];
    const rec = reconcileStudentsForTransfer({
      roomStudents: roomList,
      classStudents: classList,
      scoresMap: { r1: 8.5 },
      subjectId: 'TOAN',
    });
    // Kiểm tra khi không cho phép ghi đè (allowOverwrite = false) và khi xác nhận ghi đè (allowOverwrite = true)
    const noOverwrite = executeScoreTransfer({
      classStudents: classList,
      reconciliationItems: rec,
      subjectId: 'TOAN',
      targetColumnName: 'Điểm Toán',
      allowOverwrite: false,
    });
    const withOverwrite = executeScoreTransfer({
      classStudents: classList,
      reconciliationItems: rec,
      subjectId: 'TOAN',
      targetColumnName: 'Điểm Toán',
      allowOverwrite: true,
    });
    const passed =
      rec[0].status === 'SCORE_EXISTS' &&
      rec[0].needsOverwriteConfirm === true &&
      noOverwrite.updatedClassStudents[0].subjectScores.TOAN === 7.0 &&
      withOverwrite.updatedClassStudents[0].subjectScores.TOAN === 8.5 &&
      withOverwrite.overwrittenCount === 1;
    results.push({
      id: 7,
      title: 'Học sinh đã có điểm từ trước trong danh sách lớp',
      description: 'Cảnh báo trạng thái "Điểm đã tồn tại trong danh sách lớp" và chỉ thay thế khi xác nhận ghi đè.',
      passed,
      expectedSummary: 'Trạng thái SCORE_EXISTS; giữ nguyên 7,0 nếu từ chối ghi đè; cập nhật 8,5 và ghi nhật ký nếu xác nhận.',
      actualSummary: `Trạng thái: ${rec[0].statusLabel}; Chưa xác nhận=${noOverwrite.updatedClassStudents[0].subjectScores.TOAN}; Đã xác nhận=${withOverwrite.updatedClassStudents[0].subjectScores.TOAN}`,
    });
  }

  // Kịch bản 8: Điểm 0 và điểm 10 + Ngoài thang điểm
  {
    const p0 = parseScoreInput('0');
    const p10 = parseScoreInput('10');
    const pNeg = parseScoreInput('-0.5');
    const pOver = parseScoreInput('10.5');
    const stats = calculateScoreStatistics([0, 10]);
    const passed =
      p0.isValid &&
      p0.value === 0 &&
      p10.isValid &&
      p10.value === 10 &&
      !pNeg.isValid &&
      !pOver.isValid &&
      stats.brackets[0].count === 1 && // Điểm 0 ở nhóm [0; 2)
      stats.brackets[5].count === 1 && // Điểm 10 ở nhóm [8; 10]
      stats.lowestScore === 0 &&
      stats.highestScore === 10;
    results.push({
      id: 8,
      title: 'Kiểm thử biên điểm 0, điểm 10 và cảnh báo ngoài thang điểm',
      description: 'Điểm 0 xếp vào nhóm [0; 2), điểm 10 xếp vào nhóm [8; 10], điểm <0 hoặc >10 bị chặn cảnh báo.',
      passed,
      expectedSummary: '0 và 10 hợp lệ; -0,5 và 10,5 báo lỗi ngoài thang điểm; thống kê min=0, max=10.',
      actualSummary: `Điểm 0=${p0.value} (Nhóm 1: ${stats.brackets[0].count}), Điểm 10=${p10.value} (Nhóm 6: ${stats.brackets[5].count}), Ngoài thang chặn=${!pNeg.isValid && !pOver.isValid}`,
    });
  }

  // Kịch bản 9: Điểm thập phân như 4,5; 6,75; 8,25
  {
    const s1 = parseScoreInput('4,5');
    const s2 = parseScoreInput('6,75');
    const s3 = parseScoreInput('8,25');
    const stats = calculateScoreStatistics([s1.value, s2.value, s3.value, null]);
    const sumBrackets = stats.brackets.reduce((acc, b) => acc + b.count, 0);
    const passed =
      s1.value === 4.5 &&
      s2.value === 6.75 &&
      s3.value === 8.25 &&
      stats.brackets[2].count === 1 && // 4,5 thuộc [3,5; 5)
      stats.brackets[4].count === 1 && // 6,75 thuộc [6,5; 8)
      stats.brackets[5].count === 1 && // 8,25 thuộc [8; 10]
      stats.scoredCount === 3 &&
      stats.unscoredCount === 1 &&
      sumBrackets === stats.scoredCount &&
      stats.averageScore === 6.5;
    results.push({
      id: 9,
      title: 'Điểm thập phân 4,5; 6,75; 8,25 và thống kê 6 khoảng điểm',
      description: 'Hỗ trợ nhập dấu phẩy/chấm thập phân, phân loại đúng vào 6 nhóm điểm và tính ĐTB chính xác.',
      passed,
      expectedSummary: '4,5 -> Nhóm 3; 6,75 -> Nhóm 5; 8,25 -> Nhóm 6; Tổng 6 nhóm = 3 bài có điểm; ĐTB = 6,5.',
      actualSummary: `Giá trị: ${s1.value}, ${s2.value}, ${s3.value} | Tổng 6 nhóm=${sumBrackets}/${stats.scoredCount} | ĐTB=${stats.averageScore}`,
    });
  }

  // Kịch bản 10: Sửa điểm sau khi đã nhập và tự động cập nhật thống kê
  {
    const scoresMap: Record<string, number | null> = { r1: 4.5, r2: 7.0 };
    const beforeStats = calculateScoreStatistics(Object.values(scoresMap));
    // Giáo viên sửa điểm r1 từ 4,5 lên 8,5
    scoresMap.r1 = 8.5;
    const afterStats = calculateScoreStatistics(Object.values(scoresMap));
    const passed =
      beforeStats.brackets[2].count === 1 &&
      beforeStats.brackets[5].count === 0 &&
      afterStats.brackets[2].count === 0 &&
      afterStats.brackets[5].count === 1 &&
      afterStats.averageScore === 7.75;
    results.push({
      id: 10,
      title: 'Sửa điểm sau khi đã nhập và cập nhật lại phân loại tự động',
      description: 'Khi sửa điểm từ 4,5 lên 8,5, số bài nhóm [3,5; 5) giảm 1, nhóm [8; 10] tăng 1, ĐTB cập nhật 7,75.',
      passed,
      expectedSummary: 'Trước sửa: Nhóm 3 = 1, ĐTB = 5,75. Sau sửa: Nhóm 6 = 1, ĐTB = 7,75.',
      actualSummary: `Trước sửa ĐTB=${beforeStats.averageScore}; Sau sửa ĐTB=${afterStats.averageScore} (Nhóm 6=${afterStats.brackets[5].count})`,
    });
  }

  // Kịch bản 11: Kết chuyển nhiều phòng thi vào cùng một danh sách lớp (bảo toàn thứ tự và dữ liệu gốc)
  {
    const classList: ClassListStudent[] = [
      {
        id: 'c1',
        originalRowIndex: 0,
        stt: 1,
        fullName: 'Đỗ Gia Bảo',
        dob: '03/02/2012',
        gender: 'Nam',
        className: '6A1',
        subjectScores: {},
        rawRow: { STT: 1, 'Họ và tên': 'Đỗ Gia Bảo', 'Ghi chú': 'Lớp trưởng' },
      },
      {
        id: 'c2',
        originalRowIndex: 1,
        stt: 2,
        fullName: 'Nguyễn Khánh Linh',
        dob: '18/07/2012',
        gender: 'Nữ',
        className: '6A1',
        subjectScores: {},
        rawRow: { STT: 2, 'Họ và tên': 'Nguyễn Khánh Linh', 'Ghi chú': 'Học sinh giỏi' },
      },
      {
        id: 'c3',
        originalRowIndex: 2,
        stt: 3,
        fullName: 'Trần Quốc Tuấn',
        dob: '29/11/2012',
        gender: 'Nam',
        className: '6A1',
        subjectScores: {},
        rawRow: { STT: 3, 'Họ và tên': 'Trần Quốc Tuấn', 'Ghi chú': '' },
      },
    ];

    // Phòng thi bị đảo thứ tự hoàn toàn và chia ở 2 phòng P01, P02
    const roomList: ExamRoomStudent[] = [
      {
        id: 'r_tuan',
        originalRowIndex: 0,
        sbd: '105',
        fullName: '  trần quốc tuấn ', // Khác hoa thường & khoảng trắng
        dob: '29-11-2012', // Khác dấu phân cách ngày sinh
        gender: 'NAM',
        className: 'Lớp 6A1',
        room: 'P02',
        rawRow: {},
      },
      {
        id: 'r_bao',
        originalRowIndex: 1,
        sbd: '012',
        fullName: 'Đỗ Gia Bảo',
        dob: '3/2/2012', // Ngày 1 chữ số
        gender: 'Nam',
        className: '6A1',
        room: 'P01',
        rawRow: {},
      },
    ];

    const rec = reconcileStudentsForTransfer({
      roomStudents: roomList,
      classStudents: classList,
      scoresMap: { r_tuan: 9.25, r_bao: 8.0 },
      subjectId: 'TOAN',
    });

    const transferRes = executeScoreTransfer({
      classStudents: classList,
      reconciliationItems: rec,
      subjectId: 'TOAN',
      targetColumnName: 'Điểm Toán',
      allowOverwrite: false,
    });

    const updated = transferRes.updatedClassStudents;
    const passed =
      updated.length === 3 &&
      updated[0].id === 'c1' &&
      updated[0].fullName === 'Đỗ Gia Bảo' &&
      updated[0].subjectScores.TOAN === 8.0 &&
      updated[0].rawRow['Ghi chú'] === 'Lớp trưởng' &&
      updated[1].id === 'c2' &&
      updated[1].subjectScores.TOAN === undefined &&
      updated[2].id === 'c3' &&
      updated[2].fullName === 'Trần Quốc Tuấn' &&
      updated[2].subjectScores.TOAN === 9.25;

    results.push({
      id: 11,
      title: 'Kết chuyển nhiều phòng thi vào cùng danh sách lớp & giữ nguyên thứ tự gốc',
      description: 'Học sinh ở P01 và P02 đảo thứ tự, khác cách định dạng ngày/chữ hoa thường vẫn về đúng dòng trong lớp, giữ nguyên cột Ghi chú.',
      passed,
      expectedSummary: 'Thứ tự c1, c2, c3 giữ nguyên; Đỗ Gia Bảo nhận 8,0; Trần Quốc Tuấn nhận 9,25; cột Ghi chú bảo toàn.',
      actualSummary: `Thứ tự: [${updated.map((u) => `${u.fullName}:${u.subjectScores.TOAN ?? '-'}`).join(', ')}]`,
    });
  }

  // Kịch bản 12: Phát hiện học sinh xuất hiện nhiều lần trong dữ liệu nguồn phòng thi của cùng môn
  {
    const classList: ClassListStudent[] = [
      {
        id: 'c1',
        originalRowIndex: 0,
        stt: 1,
        fullName: 'Phan Thanh Hà',
        dob: '08/03/2011',
        gender: 'Nữ',
        className: '8A4',
        subjectScores: {},
        rawRow: {},
      },
    ];
    const roomList: ExamRoomStudent[] = [
      {
        id: 'r1',
        originalRowIndex: 0,
        sbd: '201',
        fullName: 'Phan Thanh Hà',
        dob: '08/03/2011',
        gender: 'Nữ',
        className: '8A4',
        room: 'P01',
        rawRow: {},
      },
      {
        id: 'r2',
        originalRowIndex: 1,
        sbd: '209',
        fullName: 'Phan Thanh Hà',
        dob: '08/03/2011',
        gender: 'Nữ',
        className: '8A4',
        room: 'P02',
        rawRow: {},
      },
    ];
    const rec = reconcileStudentsForTransfer({
      roomStudents: roomList,
      classStudents: classList,
      scoresMap: { r1: 7.0, r2: 8.0 },
      subjectId: 'TOAN',
    });
    const passed =
      rec[0].status === 'DUPLICATE' &&
      rec[1].status === 'DUPLICATE' &&
      rec[0].canTransfer === false &&
      rec[1].canTransfer === false;
    results.push({
      id: 12,
      title: 'Chặn tự động ghi điểm khi 1 học sinh xuất hiện 2 lần ở dữ liệu nguồn phòng thi',
      description: 'Học sinh Phan Thanh Hà xuất hiện ở cả P01 và P02 trong cùng môn thi -> cảnh báo trùng và chặn tự động ghi điểm.',
      passed,
      expectedSummary: 'Cả 2 dòng nguồn đều báo "Trùng thông tin" và canTransfer = false.',
      actualSummary: `Dòng 1: ${rec[0].statusLabel} (chuyển=${rec[0].canTransfer}); Dòng 2: ${rec[1].statusLabel} (chuyển=${rec[1].canTransfer})`,
    });
  }

  return results;
}

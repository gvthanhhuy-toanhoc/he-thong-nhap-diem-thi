import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
  Eye,
  Trash2,
  Info,
} from 'lucide-react';
import {
  AppDatabaseState,
  ClassListStudent,
  ColumnMappingClass,
  ColumnMappingRoom,
  ExamRoomStudent,
} from '../types/exam';
import {
  autoDetectClassColumns,
  autoDetectRoomColumns,
  buildClassListStudents,
  buildExamRoomStudents,
  compareNaturalVN,
  downloadTemplateExcelFile,
  parseExcelBuffer,
  ParsedExcelSheet,
  validateImportedStudents,
} from '../utils/excelService';
import { extractGradeFromClassName } from '../utils/examEngine';

interface DataInputViewProps {
  db: AppDatabaseState;
  onConfirmRoomData: (params: {
    students: ExamRoomStudent[];
    headers: string[];
    fileName: string;
    mapping: ColumnMappingRoom;
  }) => void;
  onConfirmClassData: (params: {
    students: ClassListStudent[];
    headers: string[];
    fileName: string;
    mapping: ColumnMappingClass;
  }) => void;
  onClearRoomData: () => void;
  onClearClassData: () => void;
}

export const DataInputView: React.FC<DataInputViewProps> = ({
  db,
  onConfirmRoomData,
  onConfirmClassData,
  onClearRoomData,
  onClearClassData,
}) => {
  // Trạng thái xem trước FILE 1: Danh sách phòng thi
  const [roomBuffer, setRoomBuffer] = useState<ArrayBuffer | null>(null);
  const [roomParsed, setRoomParsed] = useState<ParsedExcelSheet | null>(null);
  const [roomDraftFileName, setRoomDraftFileName] = useState('');
  const [roomMapping, setRoomMapping] = useState<ColumnMappingRoom>(db.roomColumnMapping);
  const [roomUploadError, setRoomUploadError] = useState<string | null>(null);
  const [roomOverwritePrompt, setRoomOverwritePrompt] = useState(false);
  const [previewRoomFilter, setPreviewRoomFilter] = useState<string>('ALL');
  const [confirmedRoomFilter, setConfirmedRoomFilter] = useState<string>('ALL');

  // Trạng thái xem trước FILE 2: Danh sách học sinh theo lớp
  const [classBuffer, setClassBuffer] = useState<ArrayBuffer | null>(null);
  const [classParsed, setClassParsed] = useState<ParsedExcelSheet | null>(null);
  const [classDraftFileName, setClassDraftFileName] = useState('');
  const [classMapping, setClassMapping] = useState<ColumnMappingClass>(db.classColumnMapping);
  const [classUploadError, setClassUploadError] = useState<string | null>(null);
  const [classOverwritePrompt, setClassOverwritePrompt] = useState(false);

  const [confirmClearRoom, setConfirmClearRoom] = useState(false);
  const [confirmClearClass, setConfirmClearClass] = useState(false);
  const [bannerNotice, setBannerNotice] = useState<string | null>(null);

  // Xử lý chọn file Excel Danh sách phòng thi
  const handleRoomFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRoomUploadError(null);
    setRoomOverwritePrompt(false);
    setPreviewRoomFilter('ALL');
    try {
      const buffer = await file.arrayBuffer();
      const parsed = parseExcelBuffer(buffer);
      if (parsed.headers.length === 0 || parsed.rows.length === 0) {
        setRoomUploadError('File Excel không có dữ liệu hoặc bảng trống. Vui lòng kiểm tra lại file.');
        return;
      }
      const detected = autoDetectRoomColumns(parsed.headers);
      setRoomBuffer(buffer);
      setRoomParsed(parsed);
      setRoomDraftFileName(file.name);
      setRoomMapping(detected);
    } catch (err) {
      setRoomUploadError(
        `Không thể đọc file Excel: ${err instanceof Error ? err.message : 'Định dạng không hợp lệ'}`
      );
    }
  };

  const handleRoomSheetSwitch = (sheetName: string) => {
    if (!roomBuffer) return;
    const parsed = parseExcelBuffer(roomBuffer, sheetName);
    const detected = autoDetectRoomColumns(parsed.headers);
    setRoomParsed(parsed);
    setRoomMapping(detected);
    setPreviewRoomFilter('ALL');
  };

  // Xử lý chọn file Excel Danh sách học sinh theo lớp
  const handleClassFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setClassUploadError(null);
    setClassOverwritePrompt(false);
    try {
      const buffer = await file.arrayBuffer();
      const parsed = parseExcelBuffer(buffer);
      if (parsed.headers.length === 0 || parsed.rows.length === 0) {
        setClassUploadError('File Excel không có dữ liệu hoặc bảng trống. Vui lòng kiểm tra lại file.');
        return;
      }
      const detected = autoDetectClassColumns(parsed.headers);
      setClassBuffer(buffer);
      setClassParsed(parsed);
      setClassDraftFileName(file.name);
      setClassMapping(detected);
    } catch (err) {
      setClassUploadError(
        `Không thể đọc file Excel: ${err instanceof Error ? err.message : 'Định dạng không hợp lệ'}`
      );
    }
  };

  const handleClassSheetSwitch = (sheetName: string) => {
    if (!classBuffer) return;
    const parsed = parseExcelBuffer(classBuffer, sheetName);
    const detected = autoDetectClassColumns(parsed.headers);
    setClassParsed(parsed);
    setClassMapping(detected);
  };

  // Dữ liệu xem trước & kiểm tra lỗi của FILE 1
  const previewRoomStudents = roomParsed
    ? buildExamRoomStudents(roomParsed.rows, roomMapping)
    : [];
  const roomValidation = validateImportedStudents(previewRoomStudents);
  const previewRoomSummaries = React.useMemo(() => {
    const counts = new Map<string, { count: number; grades: Map<string, number> }>();
    for (const s of previewRoomStudents) {
      const r = s.room || 'P01';
      const entry = counts.get(r) || { count: 0, grades: new Map() };
      entry.count++;
      const g = extractGradeFromClassName(s.className);
      if (g) {
        entry.grades.set(g, (entry.grades.get(g) || 0) + 1);
      }
      counts.set(r, entry);
    }
    return Array.from(counts.entries())
      .map(([roomName, data]) => {
        const gradeLabels = Array.from(data.grades.entries())
          .sort((a, b) => compareNaturalVN(a[0], b[0]))
          .map(([g, c]) => `${g.replace('Khối ', 'K')}:${c}`)
          .join('+');
        return { roomName, count: data.count, gradeLabels };
      })
      .sort((a, b) => compareNaturalVN(a.roomName, b.roomName));
  }, [previewRoomStudents]);
  const previewRoomsCount = previewRoomSummaries.length;
  const previewRoomClassesCount = new Set(
    previewRoomStudents.map((s) => s.className).filter(Boolean)
  ).size;
  const filteredPreviewRoomStudents =
    previewRoomFilter === 'ALL'
      ? previewRoomStudents
      : previewRoomStudents.filter((s) => s.room === previewRoomFilter);

  // Dữ liệu xem trước & kiểm tra lỗi của FILE 2
  const previewClassStudents = classParsed
    ? buildClassListStudents(classParsed.rows, classMapping)
    : [];
  const classValidation = validateImportedStudents(previewClassStudents);
  const previewClassesCount = new Set(
    previewClassStudents.map((s) => s.className).filter(Boolean)
  ).size;

  // Xác nhận lưu FILE 1
  const triggerConfirmRoomImport = (forceOverwrite = false) => {
    if (!roomParsed) return;
    if (!roomMapping.fullName || !roomMapping.dob || !roomMapping.gender || !roomMapping.className) {
      setRoomUploadError(
        'Vui lòng chọn đầy đủ 4 cột bắt buộc: Họ và tên, Ngày tháng năm sinh, Giới tính, Lớp.'
      );
      return;
    }
    if (db.roomStudents.length > 0 && !forceOverwrite) {
      setRoomOverwritePrompt(true);
      return;
    }
    onConfirmRoomData({
      students: previewRoomStudents,
      headers: roomParsed.headers,
      fileName: roomDraftFileName,
      mapping: roomMapping,
    });
    setRoomParsed(null);
    setRoomBuffer(null);
    setRoomOverwritePrompt(false);
    setConfirmedRoomFilter('ALL');
    setBannerNotice(
      `Đã nhập thành công ${previewRoomStudents.length} học sinh thuộc đầy đủ ${previewRoomsCount} phòng thi (${previewRoomSummaries.map((r) => r.roomName).join(', ')}) từ file "${roomDraftFileName}".`
    );
  };

  // Xác nhận lưu FILE 2
  const triggerConfirmClassImport = (forceOverwrite = false) => {
    if (!classParsed) return;
    if (
      !classMapping.fullName ||
      !classMapping.dob ||
      !classMapping.gender ||
      !classMapping.className
    ) {
      setClassUploadError(
        'Vui lòng chọn đầy đủ 4 cột bắt buộc: Họ và tên, Ngày tháng năm sinh, Giới tính, Lớp.'
      );
      return;
    }
    if (db.classStudents.length > 0 && !forceOverwrite) {
      setClassOverwritePrompt(true);
      return;
    }
    onConfirmClassData({
      students: previewClassStudents,
      headers: classParsed.headers,
      fileName: classDraftFileName,
      mapping: classMapping,
    });
    setClassParsed(null);
    setClassBuffer(null);
    setClassOverwritePrompt(false);
    setBannerNotice(
      `Đã nhập thành công ${previewClassStudents.length} học sinh (${previewClassesCount} lớp) từ file "${classDraftFileName}".`
    );
  };

  const confirmedRoomSummaries = React.useMemo(() => {
    const counts = new Map<string, { count: number; grades: Map<string, number> }>();
    for (const s of db.roomStudents) {
      const r = s.room || 'P01';
      const entry = counts.get(r) || { count: 0, grades: new Map() };
      entry.count++;
      const g = extractGradeFromClassName(s.className);
      if (g) {
        entry.grades.set(g, (entry.grades.get(g) || 0) + 1);
      }
      counts.set(r, entry);
    }
    return Array.from(counts.entries())
      .map(([roomName, data]) => {
        const gradeLabels = Array.from(data.grades.entries())
          .sort((a, b) => compareNaturalVN(a[0], b[0]))
          .map(([g, c]) => `${g.replace('Khối ', 'K')}:${c}`)
          .join('+');
        return { roomName, count: data.count, gradeLabels };
      })
      .sort((a, b) => compareNaturalVN(a.roomName, b.roomName));
  }, [db.roomStudents]);

  const currentRoomsCount = confirmedRoomSummaries.length;
  const currentRoomClassesCount = new Set(
    db.roomStudents.map((s) => s.className).filter(Boolean)
  ).size;
  const currentClassListClassesCount = new Set(
    db.classStudents.map((s) => s.className).filter(Boolean)
  ).size;

  const filteredConfirmedRoomStudents =
    confirmedRoomFilter === 'ALL'
      ? db.roomStudents
      : db.roomStudents.filter((s) => s.room === confirmedRoomFilter);

  const existingRoomValidation = validateImportedStudents(db.roomStudents);
  const existingClassValidation = validateImportedStudents(db.classStudents);

  return (
    <div className="space-y-6">
      {/* Header & Nút tải file Excel mẫu */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Nhập và Quản lý Dữ liệu Đầu vào (Excel .xlsx)
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Tải lên <strong>File 1: Danh sách phòng thi</strong> và{' '}
              <strong>File 2: Danh sách học sinh theo lớp</strong>. Hệ thống tự động quét <strong>toàn bộ các Sheet và tất cả các phòng thi</strong> trong file Excel để giáo viên dễ dàng chọn phòng nhập điểm.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => downloadTemplateExcelFile('ROOM_TEMPLATE')}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-blue-700" />
              Tải mẫu File 1 (Phòng thi .xlsx)
            </button>
            <button
              type="button"
              onClick={() => downloadTemplateExcelFile('CLASS_TEMPLATE')}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-blue-700" />
              Tải mẫu File 2 (Danh sách lớp .xlsx)
            </button>
          </div>
        </div>

        {bannerNotice && (
          <div className="mt-4 p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between text-xs text-emerald-900">
            <div className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>{bannerNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setBannerNotice(null)}
              className="text-emerald-700 hover:underline font-semibold ml-4"
            >
              Đóng
            </button>
          </div>
        )}
      </section>

      {/* Thống kê tổng hợp dữ liệu đã xác nhận trong hệ thống */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-semibold text-slate-500">TỔNG SỐ HỌC SINH ĐÃ NHẬP</div>
          <div className="mt-1 flex items-baseline gap-3">
            <div>
              <span className="text-xs text-slate-500">Phòng thi: </span>
              <strong className="text-xl font-bold font-mono tabular-nums text-slate-900">
                {db.roomStudents.length}
              </strong>
            </div>
            <span className="text-slate-300">·</span>
            <div>
              <span className="text-xs text-slate-500">Danh sách lớp: </span>
              <strong className="text-xl font-bold font-mono tabular-nums text-blue-700">
                {db.classStudents.length}
              </strong>
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-semibold text-slate-500">SỐ PHÒNG THI ĐÃ NHẬN DIỆN</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
            {currentRoomsCount} phòng thi
          </div>
          {confirmedRoomSummaries.length > 0 && (
            <div className="mt-1 text-[11px] text-slate-500 truncate">
              Các phòng: {confirmedRoomSummaries.map((r) => r.roomName).join(', ')}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-semibold text-slate-500">SỐ LỚP HỌC ĐÃ NHẬN DIỆN</div>
          <div className="mt-1 flex items-baseline gap-3">
            <div>
              <span className="text-xs text-slate-500">Trong DS lớp: </span>
              <strong className="text-xl font-bold font-mono tabular-nums text-slate-900">
                {currentClassListClassesCount}
              </strong>
            </div>
            <span className="text-slate-300">·</span>
            <div>
              <span className="text-xs text-slate-500">Trong phòng thi: </span>
              <strong className="text-xl font-bold font-mono tabular-nums text-slate-700">
                {currentRoomClassesCount}
              </strong>
            </div>
          </div>
        </div>
      </section>

      {/* KHU VỰC 2 CỘT: FILE 1 (DANH SÁCH PHÒNG THI) & FILE 2 (DANH SÁCH HỌC SINH THEO LỚP) */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* FILE 1: DANH SÁCH PHÒNG THI */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <span className="text-xs font-bold text-blue-700">FILE 1 · DỮ LIỆU NGUỒN PHÒNG THI</span>
                <h2 className="text-lg font-bold text-slate-900 mt-0.5">
                  Danh sách Phòng thi (.xlsx)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tự động lấy hết tất cả các phòng thi (từ cột Phòng thi, dòng tiêu đề phòng hoặc từ tất cả các Sheet trong file Excel).
                </p>
              </div>
              {db.roomStudents.length > 0 && (
                <div className="text-right shrink-0">
                  <span className="text-xs font-semibold text-emerald-700 block">
                    Đã nạp {db.roomStudents.length} HS ({currentRoomsCount} phòng)
                  </span>
                  <span className="text-xs text-slate-500 block truncate max-w-44">
                    {db.roomFileName}
                  </span>
                </div>
              )}
            </div>

            {/* Ô chọn file Excel File 1 */}
            <div className="border-2 border-dashed border-slate-300 hover:border-blue-600 rounded-xl p-5 bg-slate-50 transition-colors">
              <label
                htmlFor="upload-room-excel"
                className="flex flex-col items-center justify-center cursor-pointer text-center"
              >
                <Upload className="w-7 h-7 text-blue-700 mb-2" />
                <span className="text-sm font-semibold text-slate-900">
                  Chọn file Excel Danh sách Phòng thi (.xlsx, .xls)
                </span>
                <span className="text-xs text-slate-500 mt-1">
                  Nhấn vào đây để chọn file từ máy tính (hỗ trợ cả file 1 sheet nhiều phòng và file nhiều sheet mỗi phòng 1 sheet)
                </span>
                <input
                  id="upload-room-excel"
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleRoomFileChange}
                  className="sr-only"
                />
              </label>
            </div>

            {roomUploadError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{roomUploadError}</span>
              </div>
            )}

            {/* Nếu người dùng vừa tải file lên -> Hiển thị ghép cột + Kiểm tra lỗi + Xem trước trước khi xác nhận */}
            {roomParsed && (
              <div className="border border-blue-200 bg-blue-50/40 rounded-xl p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-200 pb-3">
                  <div className="flex items-center gap-2">
                    <Eye className="w-4 h-4 text-blue-700" />
                    <span className="text-xs font-bold text-slate-900">
                      Xem trước & Ghép cột File 1: {roomDraftFileName}
                    </span>
                  </div>
                  {roomParsed.sheetNames.length > 1 && (
                    <div className="flex items-center gap-1.5 text-xs">
                      <label htmlFor="room-sheet-select" className="font-medium text-slate-700">
                        Chế độ đọc Sheet:
                      </label>
                      <select
                        id="room-sheet-select"
                        value={roomParsed.activeSheetName}
                        onChange={(e) => handleRoomSheetSwitch(e.target.value)}
                        className="px-2 py-1 bg-white border border-slate-300 rounded text-xs font-semibold text-blue-900"
                      >
                        <option value="__ALL_SHEETS__">
                          Tất cả các Sheet ({roomParsed.sheetNames.length} sheet — Lấy toàn bộ phòng)
                        </option>
                        {roomParsed.sheetNames.map((s) => (
                          <option key={s} value={s}>
                            Chỉ đọc Sheet: {s}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {/* Bảng chọn / điều chỉnh cột tương ứng */}
                <div>
                  <p className="text-xs font-semibold text-slate-700 mb-2">
                    Nhận diện cột dữ liệu (có thể tự chọn lại cột tương ứng nếu tên cột trong Excel khác mẫu):
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    {[
                      { key: 'sbd', label: 'Số báo danh (SBD)', required: false },
                      { key: 'fullName', label: 'Họ và tên học sinh (*)', required: true },
                      { key: 'dob', label: 'Ngày tháng năm sinh (*)', required: true },
                      { key: 'gender', label: 'Giới tính (*)', required: true },
                      { key: 'className', label: 'Lớp (*)', required: true },
                      { key: 'room', label: 'Phòng thi (*)', required: false },
                      { key: 'studentCode', label: 'Mã học sinh / Định danh (nếu có)', required: false },
                    ].map((field) => (
                      <div key={field.key} className="flex flex-col gap-1">
                        <label className="text-slate-700 font-medium">{field.label}</label>
                        <select
                          value={roomMapping[field.key as keyof ColumnMappingRoom] || ''}
                          onChange={(e) =>
                            setRoomMapping({
                              ...roomMapping,
                              [field.key]: e.target.value,
                            })
                          }
                          className="px-2.5 py-1.5 bg-white border border-slate-300 rounded text-slate-900"
                        >
                          <option value="">-- Chưa chọn / Không có --</option>
                          {roomParsed.headers.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Tóm tắt kiểm tra dữ liệu & Danh sách TẤT CẢ các phòng thi nhận diện được */}
                <div className="p-3 bg-white border border-slate-200 rounded-lg text-xs space-y-2.5">
                  <div className="font-semibold text-slate-900">
                    Kết quả kiểm tra dữ liệu trước khi nhập:
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-700 font-mono tabular-nums">
                    <span>Tổng HS: <strong>{previewRoomStudents.length}</strong></span>
                    <span>·</span>
                    <span>Tổng số phòng thi: <strong className="text-blue-700">{previewRoomsCount} phòng</strong></span>
                    <span>·</span>
                    <span>Số lớp: <strong>{previewRoomClassesCount}</strong></span>
                    <span>·</span>
                    <span className={roomValidation.missingInfoCount > 0 ? 'text-amber-700 font-bold' : ''}>
                      Thiếu thông tin: {roomValidation.missingInfoCount}
                    </span>
                    <span>·</span>
                    <span className={roomValidation.duplicateCount > 0 ? 'text-red-700 font-bold' : ''}>
                      Trùng lặp: {roomValidation.duplicateCount}
                    </span>
                  </div>

                  {/* Hiển thị toàn bộ các phòng thi để giáo viên kiểm tra đủ phòng */}
                  {previewRoomSummaries.length > 0 && (
                    <div className="pt-2 border-t border-slate-100">
                      <div className="text-[11px] font-semibold text-slate-600 mb-1.5">
                        Danh sách tất cả các phòng thi trong file ({previewRoomSummaries.length} phòng — nhấn để xem trước từng phòng):
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPreviewRoomFilter('ALL')}
                          className={`px-2.5 py-1 rounded text-xs font-semibold border cursor-pointer ${
                            previewRoomFilter === 'ALL'
                              ? 'bg-blue-700 text-white border-blue-700'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          Tất cả ({previewRoomStudents.length} HS)
                        </button>
                        {previewRoomSummaries.map((rm) => (
                          <button
                            key={rm.roomName}
                            type="button"
                            onClick={() => setPreviewRoomFilter(rm.roomName)}
                            className={`px-2.5 py-1 rounded text-xs font-semibold border cursor-pointer font-mono tabular-nums ${
                              previewRoomFilter === rm.roomName
                                ? 'bg-blue-700 text-white border-blue-700'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            Phòng {rm.roomName} ({rm.count} HS{rm.gradeLabels ? ` · ${rm.gradeLabels}` : ''})
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {roomValidation.issues.length > 0 && (
                    <div className="mt-2 max-h-28 overflow-y-auto border-t border-slate-100 pt-2 space-y-1 text-amber-800">
                      {roomValidation.issues.slice(0, 8).map((iss, idx) => (
                        <div key={idx}>
                          • Dòng {iss.rowNumber} ({iss.studentName}): {iss.detail}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Bảng xem trước các dòng của phòng đang chọn */}
                <div className="overflow-x-auto max-h-56 border border-slate-200 rounded-lg bg-white">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="py-2 px-2.5">SBD</th>
                        <th className="py-2 px-2.5">Họ và tên</th>
                        <th className="py-2 px-2.5">Ngày sinh</th>
                        <th className="py-2 px-2.5">Giới tính</th>
                        <th className="py-2 px-2.5">Lớp</th>
                        <th className="py-2 px-2.5">Phòng</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredPreviewRoomStudents.slice(0, 50).map((st) => (
                        <tr key={st.id}>
                          <td className="py-1.5 px-2.5 font-mono tabular-nums">{st.sbd}</td>
                          <td className="py-1.5 px-2.5 font-medium text-slate-900">{st.fullName}</td>
                          <td className="py-1.5 px-2.5 font-mono tabular-nums">{st.dob}</td>
                          <td className="py-1.5 px-2.5">{st.gender}</td>
                          <td className="py-1.5 px-2.5 font-mono tabular-nums">{st.className}</td>
                          <td className="py-1.5 px-2.5 font-mono tabular-nums font-semibold text-blue-700">{st.room}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {roomOverwritePrompt ? (
                  <div className="p-3 bg-amber-50 border border-amber-300 rounded-lg space-y-2">
                    <p className="text-xs font-semibold text-amber-900">
                      Cảnh báo: Hệ thống đang có {db.roomStudents.length} học sinh phòng thi. Bạn có chắc chắn muốn thay thế bằng file mới này không?
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => triggerConfirmRoomImport(true)}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded cursor-pointer"
                      >
                        Đồng ý ghi đè
                      </button>
                      <button
                        type="button"
                        onClick={() => setRoomOverwritePrompt(false)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded cursor-pointer"
                      >
                        Hủy
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setRoomParsed(null);
                        setRoomBuffer(null);
                      }}
                      className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
                    >
                      Hủy xem trước
                    </button>
                    <button
                      type="button"
                      onClick={() => triggerConfirmRoomImport(false)}
                      className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
                    >
                      Xác nhận nhập Danh sách phòng thi ({previewRoomStudents.length} HS · {previewRoomsCount} phòng)
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Bảng dữ liệu FILE 1 đã xác nhận hiện tại */}
            {db.roomStudents.length > 0 && !roomParsed && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span>
                    Đang lưu: <strong>{db.roomStudents.length} học sinh</strong> ·{' '}
                    <strong className="text-blue-700">{currentRoomsCount} phòng thi</strong>
                    {existingRoomValidation.issues.length > 0 && (
                      <span className="text-amber-700 font-semibold ml-2">
                        ({existingRoomValidation.issues.length} cảnh báo dữ liệu)
                      </span>
                    )}
                  </span>
                  {confirmClearRoom ? (
                    <span className="flex items-center gap-2">
                      <span className="text-red-700 font-semibold">Xác nhận xóa DS phòng?</span>
                      <button
                        type="button"
                        onClick={() => {
                          onClearRoomData();
                          setConfirmClearRoom(false);
                        }}
                        className="text-red-700 underline font-bold cursor-pointer"
                      >
                        Có, xóa
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearRoom(false)}
                        className="text-slate-600 underline cursor-pointer"
                      >
                        Không
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClearRoom(true)}
                      className="text-red-600 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Xóa danh sách phòng
                    </button>
                  )}
                </div>

                {/* Danh sách toàn bộ các phòng thi đã nhập */}
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                  <div className="text-xs font-semibold text-slate-700">
                    Danh sách tất cả các phòng thi đã nhập ({confirmedRoomSummaries.length} phòng):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setConfirmedRoomFilter('ALL')}
                      className={`px-2.5 py-1 rounded text-xs font-semibold border cursor-pointer ${
                        confirmedRoomFilter === 'ALL'
                          ? 'bg-blue-700 text-white border-blue-700'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      Tất cả ({db.roomStudents.length} HS)
                    </button>
                    {confirmedRoomSummaries.map((rm) => (
                      <button
                        key={rm.roomName}
                        type="button"
                        onClick={() => setConfirmedRoomFilter(rm.roomName)}
                        className={`px-2.5 py-1 rounded text-xs font-semibold border cursor-pointer font-mono tabular-nums ${
                          confirmedRoomFilter === rm.roomName
                            ? 'bg-blue-700 text-white border-blue-700'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        Phòng {rm.roomName} ({rm.count} HS{rm.gradeLabels ? ` · ${rm.gradeLabels}` : ''})
                      </button>
                    ))}
                  </div>
                </div>

                <div className="overflow-x-auto max-h-60 border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                      <tr>
                        <th className="py-2 px-2.5">SBD</th>
                        <th className="py-2 px-2.5">Họ và tên</th>
                        <th className="py-2 px-2.5">Ngày sinh</th>
                        <th className="py-2 px-2.5">Giới tính</th>
                        <th className="py-2 px-2.5">Lớp</th>
                        <th className="py-2 px-2.5">Phòng</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredConfirmedRoomStudents.slice(0, 100).map((st) => (
                        <tr key={st.id} className="hover:bg-slate-50">
                          <td className="py-1.5 px-2.5 font-mono tabular-nums">{st.sbd}</td>
                          <td className="py-1.5 px-2.5 font-medium text-slate-900">{st.fullName}</td>
                          <td className="py-1.5 px-2.5 font-mono tabular-nums">{st.dob}</td>
                          <td className="py-1.5 px-2.5">{st.gender}</td>
                          <td className="py-1.5 px-2.5 font-mono tabular-nums">{st.className}</td>
                          <td className="py-1.5 px-2.5 font-mono tabular-nums font-semibold text-blue-700">{st.room}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* FILE 2: DANH SÁCH HỌC SINH THEO LỚP */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <span className="text-xs font-bold text-blue-700">FILE 2 · DỮ LIỆU ĐÍCH DANH SÁCH LỚP</span>
                <h2 className="text-lg font-bold text-slate-900 mt-0.5">
                  Danh sách Học sinh theo Lớp (.xlsx)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Các trường: STT, Họ và tên học sinh, Ngày tháng năm sinh, Giới tính, Lớp, Mã định danh (nếu có) và các cột gốc.
                </p>
              </div>
              {db.classStudents.length > 0 && (
                <div className="text-right shrink-0">
                  <span className="text-xs font-semibold text-emerald-700 block">
                    Đã nạp {db.classStudents.length} HS
                  </span>
                  <span className="text-xs text-slate-500 block truncate max-w-44">
                    {db.classFileName}
                  </span>
                </div>
              )}
            </div>

            {/* Ô chọn file Excel File 2 */}
            <div className="border-2 border-dashed border-slate-300 hover:border-blue-600 rounded-xl p-5 bg-slate-50 transition-colors">
              <label
                htmlFor="upload-class-excel"
                className="flex flex-col items-center justify-center cursor-pointer text-center"
              >
                <FileSpreadsheet className="w-7 h-7 text-blue-700 mb-2" />
                <span className="text-sm font-semibold text-slate-900">
                  Chọn file Excel Danh sách Học sinh theo Lớp (.xlsx, .xls)
                </span>
                <span className="text-xs text-slate-500 mt-1">
                  Hệ thống giữ nguyên 100% thứ tự dòng và tất cả các cột gốc của danh sách lớp
                </span>
                <input
                  id="upload-class-excel"
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleClassFileChange}
                  className="sr-only"
                />
              </label>
            </div>

            {classUploadError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{classUploadError}</span>
              </div>
            )}

            {/* Xem trước & Ghép cột FILE 2 */}
            {classParsed && (
              <div className="border border-blue-200 bg-blue-50/40 rounded-xl p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-200 pb-3">
                  <div className="flex items-center gap-2">
                    <Eye className="w-4 h-4 text-blue-700" />
                    <span className="text-xs font-bold text-slate-900">
                      Xem trước & Ghép cột File 2: {classDraftFileName}
                    </span>
                  </div>
                  {classParsed.sheetNames.length > 1 && (
                    <div className="flex items-center gap-1.5 text-xs">
                      <label htmlFor="class-sheet-select" className="font-medium text-slate-700">
                        Chế độ đọc Sheet:
                      </label>
                      <select
                        id="class-sheet-select"
                        value={classParsed.activeSheetName}
                        onChange={(e) => handleClassSheetSwitch(e.target.value)}
                        className="px-2 py-1 bg-white border border-slate-300 rounded text-xs font-semibold text-blue-900"
                      >
                        <option value="__ALL_SHEETS__">
                          Tất cả các Sheet ({classParsed.sheetNames.length} sheet — Lấy toàn bộ lớp)
                        </option>
                        {classParsed.sheetNames.map((s) => (
                          <option key={s} value={s}>
                            Chỉ đọc Sheet: {s}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <div>
                  <p className="text-xs font-semibold text-slate-700 mb-2">
                    Nhận diện cột dữ liệu trong Danh sách lớp:
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    {[
                      { key: 'stt', label: 'Số thứ tự (STT)', required: false },
                      { key: 'fullName', label: 'Họ và tên học sinh (*)', required: true },
                      { key: 'dob', label: 'Ngày tháng năm sinh (*)', required: true },
                      { key: 'gender', label: 'Giới tính (*)', required: true },
                      { key: 'className', label: 'Lớp (*)', required: true },
                      { key: 'studentCode', label: 'Mã học sinh / Định danh (nếu có)', required: false },
                    ].map((field) => (
                      <div key={field.key} className="flex flex-col gap-1">
                        <label className="text-slate-700 font-medium">{field.label}</label>
                        <select
                          value={classMapping[field.key as keyof ColumnMappingClass] || ''}
                          onChange={(e) =>
                            setClassMapping({
                              ...classMapping,
                              [field.key]: e.target.value,
                            })
                          }
                          className="px-2.5 py-1.5 bg-white border border-slate-300 rounded text-slate-900"
                        >
                          <option value="">-- Chưa chọn / Không có --</option>
                          {classParsed.headers.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Kiểm tra dữ liệu FILE 2 */}
                <div className="p-3 bg-white border border-slate-200 rounded-lg text-xs space-y-1.5">
                  <div className="font-semibold text-slate-900">
                    Kết quả kiểm tra dữ liệu Danh sách lớp:
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-700 font-mono tabular-nums">
                    <span>Tổng HS: <strong>{previewClassStudents.length}</strong></span>
                    <span>·</span>
                    <span>Số lớp: <strong>{previewClassesCount}</strong></span>
                    <span>·</span>
                    <span className={classValidation.missingInfoCount > 0 ? 'text-amber-700 font-bold' : ''}>
                      Thiếu thông tin: {classValidation.missingInfoCount}
                    </span>
                    <span>·</span>
                    <span className={classValidation.duplicateCount > 0 ? 'text-red-700 font-bold' : ''}>
                      Trùng 4 trường: {classValidation.duplicateCount}
                    </span>
                  </div>
                  {classValidation.issues.length > 0 && (
                    <div className="mt-2 max-h-28 overflow-y-auto border-t border-slate-100 pt-2 space-y-1 text-amber-800">
                      {classValidation.issues.slice(0, 8).map((iss, idx) => (
                        <div key={idx}>
                          • Dòng {iss.rowNumber} ({iss.studentName}): {iss.detail}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Bảng xem trước 6 dòng đầu */}
                <div className="overflow-x-auto border border-slate-200 rounded-lg bg-white">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <th className="py-2 px-2.5">STT</th>
                        <th className="py-2 px-2.5">Họ và tên</th>
                        <th className="py-2 px-2.5">Ngày sinh</th>
                        <th className="py-2 px-2.5">Giới tính</th>
                        <th className="py-2 px-2.5">Lớp</th>
                        <th className="py-2 px-2.5">Mã HS</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {previewClassStudents.slice(0, 6).map((st) => (
                        <tr key={st.id}>
                          <td className="py-1.5 px-2.5 font-mono tabular-nums">{st.stt}</td>
                          <td className="py-1.5 px-2.5 font-medium text-slate-900">{st.fullName}</td>
                          <td className="py-1.5 px-2.5 font-mono tabular-nums">{st.dob}</td>
                          <td className="py-1.5 px-2.5">{st.gender}</td>
                          <td className="py-1.5 px-2.5 font-mono tabular-nums">{st.className}</td>
                          <td className="py-1.5 px-2.5 font-mono tabular-nums">{st.studentCode || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {classOverwritePrompt ? (
                  <div className="p-3 bg-amber-50 border border-amber-300 rounded-lg space-y-2">
                    <p className="text-xs font-semibold text-amber-900">
                      Cảnh báo: Hệ thống đang có {db.classStudents.length} học sinh trong danh sách lớp. Bạn có chắc chắn muốn thay thế bằng file mới này không?
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => triggerConfirmClassImport(true)}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded cursor-pointer"
                      >
                        Đồng ý ghi đè
                      </button>
                      <button
                        type="button"
                        onClick={() => setClassOverwritePrompt(false)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded cursor-pointer"
                      >
                        Hủy
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setClassParsed(null);
                        setClassBuffer(null);
                      }}
                      className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
                    >
                      Hủy xem trước
                    </button>
                    <button
                      type="button"
                      onClick={() => triggerConfirmClassImport(false)}
                      className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
                    >
                      Xác nhận nhập Danh sách lớp ({previewClassStudents.length} HS)
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Bảng dữ liệu FILE 2 đã xác nhận hiện tại */}
            {db.classStudents.length > 0 && !classParsed && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span>
                    Đang lưu: <strong>{db.classStudents.length} học sinh</strong> ·{' '}
                    <strong>{currentClassListClassesCount} lớp</strong>
                    {existingClassValidation.issues.length > 0 && (
                      <span className="text-amber-700 font-semibold ml-2">
                        ({existingClassValidation.issues.length} cảnh báo dữ liệu)
                      </span>
                    )}
                  </span>
                  {confirmClearClass ? (
                    <span className="flex items-center gap-2">
                      <span className="text-red-700 font-semibold">Xác nhận xóa DS lớp?</span>
                      <button
                        type="button"
                        onClick={() => {
                          onClearClassData();
                          setConfirmClearClass(false);
                        }}
                        className="text-red-700 underline font-bold cursor-pointer"
                      >
                        Có, xóa
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearClass(false)}
                        className="text-slate-600 underline cursor-pointer"
                      >
                        Không
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClearClass(true)}
                      className="text-red-600 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Xóa danh sách lớp
                    </button>
                  )}
                </div>

                <div className="overflow-x-auto max-h-60 border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                      <tr>
                        <th className="py-2 px-2.5">STT</th>
                        <th className="py-2 px-2.5">Họ và tên</th>
                        <th className="py-2 px-2.5">Ngày sinh</th>
                        <th className="py-2 px-2.5">Giới tính</th>
                        <th className="py-2 px-2.5">Lớp</th>
                        <th className="py-2 px-2.5">Mã HS</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {db.classStudents.slice(0, 25).map((st) => (
                        <tr key={st.id} className="hover:bg-slate-50">
                          <td className="py-1.5 px-2.5 font-mono tabular-nums">{st.stt}</td>
                          <td className="py-1.5 px-2.5 font-medium text-slate-900">{st.fullName}</td>
                          <td className="py-1.5 px-2.5 font-mono tabular-nums">{st.dob}</td>
                          <td className="py-1.5 px-2.5">{st.gender}</td>
                          <td className="py-1.5 px-2.5 font-mono tabular-nums">{st.className}</td>
                          <td className="py-1.5 px-2.5 font-mono tabular-nums">{st.studentCode || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Ghi chú bảo toàn cấu trúc dữ liệu */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 flex items-start gap-3 text-xs text-slate-600">
        <Info className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
        <div>
          <strong className="text-slate-900">Cam kết giữ nguyên cấu trúc file gốc:</strong> Hệ thống lưu trữ toàn bộ các cột bổ sung trong file Excel gốc của nhà trường (như Dân tộc, Nơi sinh, Ghi chú GVCN, Mã định danh Bộ GD&ĐT...) và bảo toàn tuyệt đối thứ tự dòng học sinh khi xuất lại file Excel sau kết chuyển.
        </div>
      </section>
    </div>
  );
};

# Đóng gói bản offline (1 file HTML duy nhất)

Bản offline gộp toàn bộ JavaScript và CSS vào một file `.html`,
mở trực tiếp bằng trình duyệt, không cần cài đặt và không cần mạng.

## Các bước

```bash
npm install --legacy-peer-deps
npx vite build --config vite.config.offline.ts
```

Sau đó gộp file bằng lệnh:

```bash
node -e "
const fs=require('fs'),p='dist-offline/';
let h=fs.readFileSync(p+'index.html','utf8');
const js=fs.readdirSync(p+'assets').find(f=>f.endsWith('.js'));
const css=fs.readdirSync(p+'assets').find(f=>f.endsWith('.css'));
h=h.replace(/\s*<script type=\"module\"[^>]*><\/script>/,'')
   .replace(/\s*<link rel=\"stylesheet\" crossorigin[^>]*>/,'')
   .replace('</head>','<style>'+fs.readFileSync(p+'assets/'+css,'utf8')+'</style></head>')
   .replace('</body>','<script>'+fs.readFileSync(p+'assets/'+js,'utf8')+'</script></body>');
fs.writeFileSync('He-thong-nhap-diem-thi-OFFLINE.html',h);
console.log('Da tao file offline');
"
```

## Lưu ý kỹ thuật

- Bản offline build ở định dạng **IIFE** (không phải ES module) vì trình duyệt
  chặn ES module khi mở file từ ổ đĩa (giao thức `file://`).
- Hàm `downloadWorkbook` trong `src/utils/excelService.ts` tự nhận biết môi
  trường: trên nền tảng artifact thì dùng cơ chế tải file của nền tảng, còn khi
  chạy offline thì dùng `XLSX.writeFile` của trình duyệt.
- Dữ liệu lưu trong `localStorage` của từng máy. Dùng nút **Sao lưu dữ liệu**
  để xuất ra file phòng khi xoá lịch sử trình duyệt.

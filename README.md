# Tự động hóa 4 tab

> **Bản nháp để học và demo, cần kỹ sư duyệt trước khi dùng thật. Mạch dừng khẩn thật phải được thiết kế bằng phần cứng an toàn.**

Web app chạy hoàn toàn trong trình duyệt để người mới học tự động hóa làm quen với 4 bước: chọn thiết bị, dựng máy ảo PLC, kiểm lỗi logic và lập danh sách cảnh báo. Không có backend, không có cơ sở dữ liệu, không gọi API AI/LLM — mọi kết quả sinh từ code và dữ liệu luật cố định.

## 4 tab

| Tab | Nội dung |
| --- | --- |
| **0 · Trang đầu** | Hướng dẫn 3 bước, 3 dự án mẫu bấm là mở, tóm tắt dự án hiện tại. |
| **1 · Chọn thiết bị** | Nhập môi trường (vị trí, nhiệt độ, bụi, nước, hóa chất, rung, nguy cơ cháy nổ). Web tính mã IP tối thiểu, gợi ý vật liệu vỏ và 2–3 phương án cảm biến kèm lý do chọn/loại. Có nguy cơ cháy nổ thì **chặn toàn bộ đề xuất** và yêu cầu đánh giá chuyên gia. |
| **2 · Máy ảo PLC** | Thêm/sửa thiết bị và luật bằng form, câu luật tiếng Việt, bảng tín hiệu có địa chỉ duy nhất, code ST (IEC 61131-3), sơ đồ trạng thái đầu ra. Mô phỏng theo chu kỳ quét 100 ms: chạy/tạm dừng/bước, công tắc cảm biến, thanh trượt tương tự, giả lập lỗi (kẹt giá trị, mất tín hiệu), dừng khẩn. Xuất CSV bảng tín hiệu và file `.st`. |
| **3 · Kiểm lỗi logic** | Đọc luật từ tab 2, duyệt không gian trạng thái có giới hạn trong Web Worker để tìm: lệnh ngược nhau, luật không bao giờ xảy ra, luật thừa, đầu ra bật mà không tắt được, đầu ra không được điều khiển, trạng thái kẹt, dao động, thiếu dừng khẩn, dừng khẩn không đưa về an toàn, cảm biến mâu thuẫn, và báo rõ khi **chưa duyệt hết** không gian trạng thái. Mỗi phát hiện có mức độ, giải thích, cách sửa và nút phát lại trên mô phỏng. |
| **4 · Cảnh báo** | Sinh cảnh báo từ thiết bị tab 2 (tag, điều kiện, ngưỡng, deadband, độ trễ, ưu tiên, hậu quả, thao tác người vận hành). Ưu tiên lấy từ ma trận hậu quả × thời gian phản ứng được hiển thị ngay trên trang. Sửa tay từng cảnh báo và xuất CSV. |

## 3 dự án mẫu

1. **Bơm nước vào bồn** — phao thấp/cao, cảm biến mức liên tục, bơm, van, đèn báo, luật xử lý hai phao cùng báo.
2. **Băng tải phân loại** — nút khởi động/dừng, dừng khẩn, cảm biến kim loại, động cơ băng tải, xi lanh đẩy, đèn tháp.
3. **Quạt thông gió nhà xưởng** — cảm biến khí, cảm biến nhiệt độ, hai quạt, còi báo.

Mỗi mẫu chạy được ở cả 4 tab và đều có dừng khẩn cùng trạng thái an toàn cho mọi đầu ra.

## Chạy trên máy

Yêu cầu: Node.js 18+ và npm.

```bash
npm install
npm run dev      # mở http://localhost:5173
npm test         # 104 bài kiểm thử Vitest
npm run build    # tsc --noEmit + vite build, xuất ra dist/
npm run preview  # xem bản build
```

## Kiểm thử

`npm test` chạy 8 file, 104 bài:

- `src/data/samples.test.ts` — 3 mẫu hợp lệ, chạy được ở tab 1/2/3/4, dừng khẩn đưa mọi đầu ra về an toàn.
- `src/lib/lint.test.ts` — mỗi loại phát hiện của tab 3 có cặp **sai + đúng**; giới hạn không gian trạng thái.
- `src/lib/sim.test.ts` — quét, trễ luật, chốt/nhả/reset dừng khẩn, lỗi giả lập, phát lại.
- `src/lib/safety.test.ts` — dừng khẩn NC, lỗi/mất tín hiệu chốt và chặn Reset, ST xóa lệnh cũ, mặc định an toàn, so sánh mô phỏng với ST.
- `src/lib/signals.test.ts` — địa chỉ tín hiệu duy nhất, kể cả nhiều thiết bị cùng loại.
- `src/lib/project.test.ts` — xuất/nhập JSON, wrapper `meta`, lỗi rõ ràng, chống tag trùng, chặn lệnh vào đầu vào, giới hạn dòng lỗi.
- `src/lib/alarms.test.ts` — ma trận ưu tiên, phân dải phản ứng, cảnh báo quá nhiều mức cao nhất, CSV.
- `src/data/selectorRules.test.ts` — IP, vật liệu, 2–3 phương án/đại lượng, chặn khi có nguy cơ cháy nổ, nguồn “Chưa kiểm chứng”.

## Cấu trúc

```
src/
  types.ts                 Kiểu dữ liệu dùng chung + SCHEMA_VERSION + DISCLAIMER
  data/
    samples.ts             3 dự án mẫu
    selectorRules.ts       Luật chọn thiết bị tab 1 (dữ liệu tách riêng)
    glossary.ts            Thuật ngữ có chú thích
  lib/
    project.ts             Validate, localStorage, xuất/nhập JSON
    expr.ts                Tính điều kiện, câu tiếng Việt, toán hạng ST
    signals.ts             Cấp địa chỉ tín hiệu + kiểm tra duy nhất
    stcodegen.ts           Sinh ST từ cùng mô hình luật
    safety.ts              Quy ước NC + giá trị an toàn mặc định dùng chung
    sim.ts                 Máy ảo PLC, dừng khẩn, lỗi, phát lại
    lint.ts                Bộ kiểm lỗi tab 3
    lintClient.ts          Gọi Web Worker (có fallback)
    alarms.ts              Sinh cảnh báo, ma trận ưu tiên, CSV
    edit.ts                Đổi tag lan sang luật
  workers/lint.worker.ts   Chạy kiểm lỗi nền
  components/              UI 4 tab + component dùng chung
  test/fixtures.ts         Helper dựng dự án cho test
  App.tsx, main.tsx, styles.css
```

## Dữ liệu và lưu trữ

- Tự lưu vào `localStorage` với khóa `tu-dong-hoa-4-tab.project.v1` (debounce 400 ms).
- **Xuất JSON** tạo file có lớp bọc `{ meta, project }`; `meta` gồm thời điểm xuất, phiên bản schema và lưu ý an toàn.
- **Nhập JSON** chấp nhận cả file có lớp bọc lẫn object `Project` thuần. File sai định dạng, sai phiên bản, tag trùng, lệnh vào đầu vào… đều hiện lỗi cụ thể và **giữ nguyên dự án hiện tại**, không trắng trang.
- Xóa dữ liệu trong trình duyệt bằng nút **Xóa** trên header (có xác nhận). Hãy xuất JSON trước nếu cần giữ.

## Triển khai Vercel

Repo đã có `vercel.json` ở thư mục gốc với cấu hình cố định:

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "framework": "vite",
  "buildCommand": "npm run build",
  "outputDirectory": "dist",
  "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]
}
```

Cách làm:

1. Đẩy repo lên GitHub/GitLab.
2. Trên Vercel chọn **Add New → Project**, import repo. Giữ nguyên cấu hình lấy từ `vercel.json` (framework Vite, build `npm run build`, output `dist`).
3. Không cần biến môi trường, không cần backend hay database.
4. Bấm **Deploy**.

Hoặc dùng CLI:

```bash
npm i -g vercel
vercel        # preview
vercel --prod # production
```

Lưu ý: dữ liệu vẫn nằm trong `localStorage` của **từng trình duyệt và từng tên miền**. Đổi domain hoặc dùng máy khác sẽ không thấy dự án cũ; hãy dùng xuất/nhập JSON để chuyển.

## Giới hạn đã biết (đọc trước khi dùng)

- **Không phải hệ thống an toàn.** Dừng khẩn trong web chỉ là mô phỏng phần mềm. Mạch dừng khẩn thật phải dùng phần cứng an toàn, được thiết kế và duyệt bởi người có chuyên môn.
- **Nguồn tab 1 chưa kiểm chứng.** Các rule chọn thiết bị chỉ tham chiếu tên tiêu chuẩn/nguyên tắc chung và đều gắn nhãn “Chưa kiểm chứng”; không có giá, mã sản phẩm hay trích dẫn bịa. Cần đối chiếu datasheet, chứng nhận và thử thực tế.
- **Dừng khẩn dùng tiếp điểm thường đóng (NC) trong mô phỏng:** tín hiệu `TRUE` là bình thường, `FALSE` là nhấn nút hoặc đứt dây. Mất tín hiệu/kẹt giá trị cũng chốt dừng khẩn; Reset chỉ được khi tiếp điểm đã đóng lại và hết lỗi. Code ST và bộ kiểm lỗi dùng cùng quy ước. Đây vẫn chỉ là mô phỏng phần mềm.
- **Giá trị an toàn mặc định:** DO thiếu khai báo về `TẮT`, AO thiếu khai báo về `range.min`. Ba nơi (mô phỏng, ST, kiểm lỗi) dùng chung một hàm trong `src/lib/safety.ts`; bảng tín hiệu ghi rõ “(mặc định)”.
- **ST xóa lệnh cũ khi dừng khẩn:** cả `cmd_` lẫn đầu ra/PV được đặt về giá trị an toàn, nên Reset không khôi phục lệnh BẬT cũ.
- **Tab 3 bỏ qua thời gian trễ** khi duyệt trạng thái ổn định và không mô phỏng thời gian thực. Kết quả “0 phát hiện” không phải kết luận an toàn tuyệt đối.
- **Giới hạn duyệt:** 8.000 tổ hợp trạng thái, 8 giá trị mỗi cảm biến tương tự, 12 vòng lặp ổn định. Quá giới hạn sẽ báo “chưa duyệt hết” thay vì im lặng.
- **Tab 4 tham khảo cách tiếp cận ISA-18.2**, không tuyên bố tuân thủ tiêu chuẩn. Cảnh báo mặc định chỉ là gợi ý; hậu quả, thời gian phản ứng và thao tác phải do kỹ sư vận hành xác nhận.
- **Ngữ nghĩa đầu ra kiểu chốt:** đầu ra giữ giá trị cũ nếu không có luật nào tác động. Đây là quyết định thiết kế, xem `DECISIONS.md`.
- **npm audit (chỉ dev):** 3 cảnh báo (1 moderate, 2 critical) nằm trong `vitest`/`tinypool` dùng khi chạy test, không nằm trong bundle gửi lên Vercel; `npm audit --omit=dev` báo 0 lỗ hổng. Bản sửa yêu cầu nâng Vitest lên major mới, chưa thực hiện trong bản nháp này.

## Không có gì bị giả lập bằng nút giả

Mọi nút đều có tác dụng thật: mở tab, mở mẫu, chạy/dừng/bước mô phỏng, nhấn/nhả dừng khẩn, reset, thêm/sửa/xóa thiết bị và luật, chạy kiểm lỗi, phát lại, sửa cảnh báo, xuất CSV/ST/JSON, nhập JSON. Không có nút trang trí.

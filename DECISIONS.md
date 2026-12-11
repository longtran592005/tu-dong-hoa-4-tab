# Quyết định thiết kế

Ghi lại các quyết định đã chốt trong quá trình làm, để người đọc biết đâu là lựa chọn có chủ ý chứ không phải thiếu sót.

## 1. Công nghệ

- **React 19 + Vite 6 + TypeScript strict + Vitest 3**, không thêm thư viện UI/state management.
- Lý do: yêu cầu web tĩnh, không backend; ít phụ thuộc giúp bundle nhỏ và dễ kiểm tra.
- Không dùng AI/LLM API, không biến môi trường, không gọi mạng. Toàn bộ tính toán chạy tại chỗ, cùng đầu vào cho cùng đầu ra.

## 2. Một đối tượng `Project` dùng chung

- Cả 4 tab đọc/ghi cùng một `Project` (`schemaVersion = 1`): môi trường, thiết bị, luật.
- Tab 1 sửa `environment`, tab 2 sửa `devices`/`rules`, tab 3 chỉ đọc, tab 4 đọc thiết bị và ghi cấu hình cảnh báo vào chính thiết bị.
- Không có bản sao dữ liệu giữa các tab, tránh lệch trạng thái.

## 3. Đầu ra giữ giá trị cũ (latch)

- Nếu không có luật nào tác động trong một chu kỳ quét, đầu ra giữ nguyên giá trị trước đó.
- Lý do: mô phỏng gần với cuộn dây/van thực tế và làm rõ lỗi “bật được nhưng không tắt được” ở tab 3.
- Hệ quả: người viết luật phải có cả luật bật và luật tắt; tab 3 kiểm tra điều này.

## 4. Dừng khẩn

- Thiết bị `estop` bắt buộc là DI; nhấn → chốt (`estopLatched = true`), mọi đầu ra bị ép về trạng thái an toàn đã khai báo, luật bị bỏ qua.
- **Nhả nút không tự chạy lại.** Chỉ reset được khi nút đã nhả; sau reset, đầu ra vẫn an toàn cho tới chu kỳ quét kế tiếp.
- Đầu ra DO/AO không khai báo trạng thái an toàn sẽ bị tab 3 báo `estop-unsafe`.
- Đây là mô phỏng phần mềm. Mạch dừng khẩn thật phải là phần cứng an toàn — đã ghi trong disclaimer ở mọi trang và mọi file xuất.

## 5. Địa chỉ tín hiệu

- Địa chỉ được **cấp tự động theo thứ tự thiết bị**: DI `%I0.x`, DO `%Q0.x`, AI `%IWn`, AO `%QWn`.
- Người dùng không nhập tay địa chỉ, nên trùng địa chỉ là không thể về mặt cấu trúc; vẫn có hàm `assertUniqueAddresses` và test để chống hồi quy.
- Lý do: người mới rất dễ đặt trùng địa chỉ; tự cấp phát loại bỏ cả lớp lỗi này.

## 6. Xử lý xung đột luật

- Luật có **ưu tiên lớn hơn thắng**; bằng ưu tiên thì luật đứng trước thắng.
- Độ trễ mỗi luật dùng bộ đếm/TON riêng theo thời gian mô phỏng.
- Tab 3 phát hiện trường hợp hai luật cùng đúng nhưng ra lệnh khác nhau trên cùng đầu ra (`conflict`).

## 7. Kiểm lỗi tab 3

- Duyệt không gian trạng thái rời rạc: mỗi đầu vào số là bật/tắt; mỗi cảm biến tương tự được chia theo **các ngưỡng xuất hiện trong luật**, cộng min/max và điểm giữa.
- Giới hạn: **8.000 tổ hợp**, **8 giá trị mỗi AI**, **12 vòng lặp ổn định**. Vượt giới hạn → báo `state-limit` và nói rõ “chưa duyệt hết”, không im lặng coi là sạch.
- Bỏ qua thời gian trễ khi xét trạng thái ổn định (đã ghi rõ trên UI) để giữ không gian trạng thái hữu hạn.
- Dao động phát hiện bằng lặp điểm bất động trên đầu ra có phản hồi; không mô phỏng thời gian thực.
- Chạy trong **Web Worker** để không treo giao diện; có fallback chạy trên main thread nếu Worker không khả dụng.

## 8. Ưu tiên cảnh báo tab 4

- Ma trận hậu quả × thời gian phản ứng:

  | Hậu quả \ Phản ứng | ≤ 2 s | ≤ 10 s | ≤ 60 s | > 60 s |
  | --- | --- | --- | --- | --- |
  | Nghiêm trọng | 1 | 1 | 1 | 2 |
  | Nặng | 1 | 1 | 2 | 2 |
  | Trung bình | 2 | 2 | 3 | 3 |
  | Nhẹ | 3 | 3 | 4 | 4 |

- Cảnh báo “quá nhiều mức cao nhất” khi số cảnh báo mức 1 **> 5** hoặc **> 20%** tổng cảnh báo đang bật.
- Tham khảo **cách tiếp cận** của ISA-18.2, không tuyên bố tuân thủ tiêu chuẩn.

## 9. Dữ liệu chọn thiết bị tab 1

- Luật nằm trong file riêng `src/data/selectorRules.ts`, không rải trong component.
- **Mọi nguồn đều gắn `verified: false` và nhãn “Chưa kiểm chứng”**, chỉ nêu tên tiêu chuẩn/nguyên tắc chung; không bịa trích dẫn, URL hay số liệu.
- Không có giá, mã sản phẩm hay thương hiệu cụ thể.
- Có nguy cơ cháy nổ → chặn toàn bộ đề xuất, yêu cầu đánh giá chuyên gia (không tự chọn thiết bị phòng nổ).

## 10. Nhập/xuất JSON

- Xuất: `{ meta: { format, schemaVersion, exportedAt, disclaimer }, project }`.
- Nhập: chấp nhận cả file có lớp bọc lẫn `Project` thuần; kiểm tra schema, tag trùng (không phân biệt hoa thường), kiểu tín hiệu, lệnh chỉ vào đầu ra, kiểu giá trị hành động.
- Lỗi hiển thị tối đa 10 dòng + tổng số, giữ nguyên dự án hiện tại; không ném exception làm trắng trang.

## 11. Disclaimer

- Chuỗi cố định trong `src/types.ts`, hiển thị ở footer mọi trang và nhúng vào JSON, CSV cảnh báo, CSV tín hiệu, file ST.

## 12. Tự lưu

- `localStorage`, khóa `tu-dong-hoa-4-tab.project.v1`, debounce 400 ms.
- Nếu localStorage lỗi/đầy, hiện banner cảnh báo và khuyên xuất JSON; không mất dữ liệu đang có trên màn hình.

## 13. Ngoài phạm vi (cố ý không làm)

- Không kết nối PLC thật, không đọc/ghi I/O thật, không thay thế thiết kế an toàn.
- Không có đăng nhập, nhiều người dùng, đồng bộ đám mây.
- Không có gợi ý giá/mua hàng, không có mã sản phẩm.
- Không hứa tuân thủ tiêu chuẩn nào (IEC 61131-3 chỉ ở mức cú pháp ST tham khảo; ISA-18.2 chỉ là cách tiếp cận).

## 14. Vấn đề đã biết

- `npm audit` báo 3 lỗ hổng trong `vitest`/`tinypool` (dev-only, không vào bundle); bản sửa cần nâng Vitest major. `npm audit --omit=dev` = 0.
- Giao diện chỉ tiếng Việt.
- Chưa có E2E browser test tự động; đã kiểm tra thủ công 4 tab, mở mẫu, mô phỏng, dừng khẩn, thêm thiết bị, chạy kiểm lỗi, xem cảnh báo.

## 15. Sửa an toàn: dừng khẩn NC, xóa lệnh cũ trong ST, mặc định an toàn

Ba lỗi an toàn được sửa theo hướng **một quy ước dùng chung** trong `src/lib/safety.ts` cho mô phỏng, sinh ST và bộ kiểm lỗi:

- **Dừng khẩn dùng tiếp điểm thường đóng (NC).** Tín hiệu DI `TRUE` = mạch kín, bình thường; `FALSE` = nút bị nhấn hoặc đứt dây. Mô phỏng khởi tạo estop là `TRUE`. Mọi lỗi giả lập (`lost`, `stuck`) trên thiết bị dừng khẩn đều bị coi là nguy hiểm → chốt dừng khẩn. Reset bị chặn khi nút còn nhấn **hoặc** còn lỗi tín hiệu; phải xử lý lỗi và đóng lại tiếp điểm NC rồi mới Reset được. ST sinh `EStop_Pressed := NOT (<các tag estop nối AND>);` và có ghi chú NC. Bộ kiểm lỗi coi estop bình thường là `TRUE` khi đánh giá luật.
- **ST xóa lệnh cũ khi dừng khẩn.** Khi `EStop_Latched`, mỗi đầu ra đặt cả `cmd_<tag>` lẫn giá trị vật lý/PV về giá trị an toàn. Nhờ vậy sau Reset, lệnh BẬT/giá trị cũ không bị khôi phục; luật phải đúng lại mới ra lệnh mới. Giá trị khởi tạo `cmd_` và `PV` cũng bằng giá trị an toàn, khớp với trạng thái khởi tạo của mô phỏng.
- **Mặc định an toàn khi thiếu khai báo.** DO thiếu `safeState` → `FALSE`; AO thiếu `safeValue` → `range.min` (không có thang đo → `0`). Cùng một hàm được dùng trong mô phỏng, ST, bảng tín hiệu và bộ kiểm lỗi. Vì mặc định này luôn tồn tại, bộ kiểm lỗi không còn coi “thiếu khai báo” là lỗi `estop-unsafe`; thay vào đó nó hiển thị nhãn “(mặc định)” để người dùng biết mình chưa chủ động đặt giá trị.

Test hồi quy nằm trong `src/lib/safety.test.ts`, gồm cả so sánh hành vi mô phỏng với một trình thông dịch ST tối giản (`src/test/stInterpreter.ts`) qua chuỗi **chạy → dừng khẩn → nhả → Reset**. Test cũ được cập nhật sang quy ước NC (nhấn nút = `on: false`).

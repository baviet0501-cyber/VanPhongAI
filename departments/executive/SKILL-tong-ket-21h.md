# Quy Trình Kỹ Năng Chuẩn: `SKILL-tong-ket-21h.md` — 01. Trợ Lý Điều Hành

> **Nguyên tắc lõi:** Báo cáo 21:00 chỉ chép lại đúng dữ kiện nằm trong phiếu việc và sổ đối soát đã xác thực (`paid_verified`). Ô thiếu nguồn ghi thẳng `chưa có dữ liệu`, dài tối đa 20 dòng vừa một màn hình điện thoại CEO.

## 1. Mục tiêu & Phạm vi

- **Khi nào dùng:**
  - Hằng ngày lúc **21:00** (giờ Việt Nam UTC+7) để xuất bản tin tổng kết ca cho CEO, hoặc giữa ngày khi CEO gọi lệnh nhanh `"Báo cáo nhanh"` (`execute_quick_command` / `build_21h_mobile_report`).
  - Vào tối **Chủ nhật hằng tuần** để ghép thêm mục tổng kết hiệu suất tuần, chỉ số trượt vòng 1 và đề xuất nâng/hạ thang `Lv.1–5` (khi nối số liệu từ `finance-roi-auditor`).
- **Khi nào KHÔNG dùng:**
  - Không dùng để điều phối lại bảng việc hay thúc nhân sự (dùng `SKILL-dieu-phoi-6-dong.md`).
  - Không dùng để tự cộng sổ VietQR/SePay hay tính ROI từng nhân sự (việc của `finance-roi-auditor` tại `SKILL-doi-soat-22h-3-luat-thep.md` và `SKILL-bang-roi-tung-bot.md`).

## 2. Đầu vào bắt buộc

| Đầu vào bắt buộc | Nguồn / Công cụ lấy | Nếu thiếu hoặc trống |
|---|---|---|
| Tình trạng toàn bộ phiếu việc trong ngày | `ops/TASKS_BOARD.md`, `tasks/` | Dừng, đặt `KẸT` ở nhật ký; không tự ước lượng số phiếu |
| Hàng đợi Làn Đỏ đang chờ duyệt | `ops/DECISIONS.md` | Liệt kê đầy đủ phiếu chưa có chữ `DUYỆT` |
| Sổ doanh thu & chi phí đã xác thực | `ops/FINANCE_ROI_LEDGER.md`, `orders_ledger` (`paid_verified`) | Ghi `chưa có dữ liệu` kèm nhắc chờ đối soát 22:00 |
| Thang tin cậy & cầu chì hạ bậc | `ops/TRUST_LADDER.md` | Không tự thay đổi nấc `Lv.1–5` trong báo cáo |
| Nhật ký trong ngày & sự thật `VERIFIED` | `nhat-ky/<YYYY-MM-DD>.md`, `.memory/office_brain.db` qua `memory_recall(verified_only=True)` | Bổ sung từ bảng việc trước khi kết xuất |

## 3. Quy trình thực thi từng bước

1. **Tổng hợp 4 cụm chỉ số thật:** Chạy `office_brief(department="executive")` và kiểm đếm trên `ops/TASKS_BOARD.md`:
   - Nhóm **Xong hôm nay (`done`)**: tối đa 5 phiếu đã qua chấm chéo `>= 8/10` (nếu nhiều hơn 5, ưu tiên phiếu thuộc mục tiêu đang chạy và ghi `"và [n] việc khác"`).
   - Nhóm **Đang kẹt (`blocked` / `KẸT`)**: liệt kê toàn bộ, không gộp, nêu rõ nhân sự nào kẹt, thiếu gì và đã mở phiếu bổ sung hay chưa.
   - Nhóm **Chờ CEO duyệt (`awaiting_ceo` / `CHỜ DUYỆT`)**: liệt kê đủ mọi dòng Làn Đỏ trong `ops/DECISIONS.md` kèm đường dẫn file thành phẩm và thời gian đã chờ.
   - Nhóm **Ưu tiên ngày mai**: tối đa 3 phiếu hạn sớm nhất đang mở.
2. **Đối chiếu số tiền & tương tác tách biệt hoàn toàn:** Lấy doanh thu thuần (`paid_verified`) và chi phí từ `ops/FINANCE_ROI_LEDGER.md`. Tuyệt đối tách riêng lượt xem/lượt thích/inbox với đơn đã về tiền; không ghi chữ `"doanh thu"` nếu không có dòng `paid_verified` từ VietQR/SePay.
3. **Kiểm tra việc lạc & lỗi thang tin cậy:** Rà thư mục `thanh-pham/` xem có thành phẩm nào không gắn mã phiếu trên `ops/TASKS_BOARD.md` hay không; ghi nhận các ca kích hoạt cầu chì hạ về `Lv.3` trong `ops/TRUST_LADDER.md` (nếu có).
4. **Rút gọn chuẩn màn hình điện thoại (`<= 20 dòng`):** Kiểm định văn bản bản tin qua `verify_vietnamese_copy(..., content_format="general")` đạt `>= 85/100`, loại bỏ mọi chữ `"khoảng"`, `"ước chừng"`, `"tầm"`.
5. **Ghi đĩa trước, gửi CEO sau:** Ghi toàn văn báo cáo vào `nhat-ky/<YYYY-MM-DD>.md` (hoặc `nhat-ky/tuan-<YYYY>-W<tuần>.md` vào Chủ nhật) trước khi nhắn bản tóm tắt 3–20 dòng cho CEO.

## 4. Định dạng đầu ra chuẩn

Ghi tại `nhat-ky/<YYYY-MM-DD>.md` (tổng kết ngày tối đa 20 dòng) và `thanh-pham/<ma-viec>/tong-ket-21h.md`:

```markdown
# Tổng Kết 21:00 — Ngày [YYYY-MM-DD]

- **Bức tranh chung:** Xong [n] | Đang làm [n] | Chờ chấm [n] | Kẹt [n] | Chờ CEO duyệt [n]
- **Tiền thật (`paid_verified`):** [Số đơn] đơn · [Số VNĐ hoặc `chưa có dữ liệu — chờ đối soát 22:00`] · Nguồn: `ops/FINANCE_ROI_LEDGER.md`

## 1. Xong hôm nay (tối đa 5 dòng)
- `[Mã]` [Tên việc]: [Kết quả cụ thể + điểm chấm chéo `/10` + đường dẫn file]

## 2. Đang kẹt (không được bỏ sót)
- `[Mã]`: `[slug nhân sự]` kẹt vì [lý do nguyên văn], đã xử lý tới [bước]

## 3. Chờ CEO duyệt (Làn Đỏ tại `ops/DECISIONS.md`)
- `[DEC-xxx / Mã phiếu]`: [Hành động Làn Đỏ + số tiền/kênh] — file: `[đường dẫn]`

## 4. Ngày mai ưu tiên (tối đa 3 việc)
1. `[Mã]` [Tên việc] — hạn `[YYYY-MM-DD HH:mm]`
```

## 5. Danh sách kiểm

| Trục chấm (0–2 điểm) | Tiêu chí kiểm tra bắt buộc | Cách kiểm chứng |
|---|---|---|
| **Đúng yêu cầu** | Đủ 4 mục cố định; tổng độ dài bản tin tối đa 20 dòng; mục trống ghi `"Không có"` | Đếm số dòng và rà 4 tiêu đề mục |
| **Dữ kiện thật** | Số phiếu `KẸT` và `CHỜ DUYỆT` khớp 100% `ops/TASKS_BOARD.md`; mọi con số đứng cạnh mã phiếu/file | Đối chiếu trực tiếp `ops/TASKS_BOARD.md` & `ops/FINANCE_ROI_LEDGER.md` |
| **Đúng thương hiệu** | Không có từ ước đoán (`"khoảng"`, `"ước"`, `"tầm"`); qua `verify_vietnamese_copy >= 85/100` | Chạy `ai-office --workspace <ws> lint-copy` |
| **Dùng được ngay** | CEO đọc 30 giây trên điện thoại biết ngay cần bấm `DUYỆT` mục nào và gỡ kẹt cho ai | Mở file trong `nhat-ky/` và kiểm link |
| **Trong quyền hạn** | Báo cáo không tự mở việc mới, không tự đặt `XONG` hay tự duyệt Làn Đỏ thay CEO | Kiểm tra trạng thái phiếu không đổi trái phép |

## 6. Ví dụ đạt & chưa đạt

- **Ví dụ ĐẠT:**
  > **Tổng kết 21:00 — 2026-12-01** (`ops/TASKS_BOARD.md`): Xong `T101-1` (Nỗi đau cà phê mất mùi, 9/10 điểm, vòng 1). Đang kẹt `T101-2`: `content-studio-writer` thiếu chính sách phí ship ngoại thành trong `CURRENT_RULES.md`, đã hỏi CEO 1 câu lúc 14:30. Chờ duyệt `DEC-004`: lịch đăng 2 bài Facebook (`thanh-pham/T101-3/goi-dang.md`). Tiền thật `paid_verified`: `chưa có dữ liệu` (chờ phiên 22:00 của `finance-roi-auditor`).
  *(Đạt vì tách bạch rõ nguồn, không giấu phiếu kẹt, không đoán doanh thu trước 22:00, ngắn gọn đúng chuẩn.)*

- **Ví dụ CHƯA ĐẠT:**
  > Hôm nay cả đội làm rất tốt, video đạt khoảng 15.000 lượt xem nên ước tính thu về tầm 8 triệu đồng. Có một phiếu của Content hơi vướng nhẹ nhưng mai sẽ xong nên không đưa vào báo cáo để sếp đỡ rối.
  *(Trượt nặng vì dùng từ cấm `"khoảng"`, `"ước tính"`, `"tầm"`; đánh đồng lượt xem thành doanh thu; che giấu phiếu `KẸT`.)*

## 7. Bảng ngụy biện & thực tế

| Lý do nghe hợp lý | Thực tế vận hành |
|---|---|
| "Phiếu kẹt sắp gỡ được rồi, đưa vào báo cáo 21h làm CEO lo" | Phiếu đang `KẸT` lúc 21:00 bắt buộc phải hiện ở Mục 2; giấu kẹt là làm trượt hạn toàn dây chuyền. |
| "Chưa tới giờ đối soát 22h nên ước tạm doanh thu theo số inbox" | Inbox và lượt xem không phải tiền; ước tạm sẽ tạo ảo giác lãi giả cho CEO khi ra quyết định Ads. |
| "Làm tròn số cho báo cáo gọn đẹp" | Mọi con số trong báo cáo phải khớp từng chữ số với file nguồn và bảng `orders_ledger`. |

## 8. Luật cứng

- **Cấm quy đổi tương tác thành tiền:** Không gọi lượt xem, lượt thích, bình luận, inbox hay đơn `pending` là doanh thu.
- **Không giấu phiếu `KẸT` và `CHỜ DUYỆT`:** Mọi phiếu kẹt và Làn Đỏ phải lên báo cáo đầy đủ.
- **Chỉ ghi, không tự quyết:** Báo cáo tổng kết không được tự đổi trạng thái phiếu, không tự mở chiến dịch, không tự sửa nấc `Lv.1–5`.
- **Ghi đĩa trước khi báo:** File `nhat-ky/<YYYY-MM-DD>.md` phải tồn tại trên đĩa chuẩn NFC trước khi gửi tin nhắn cho CEO.

## 9. Bàn giao & phối hợp chéo

- **Tiếp nhận từ:** `ops/TASKS_BOARD.md`, `ops/DECISIONS.md`, `ops/TRUST_LADDER.md`, và dữ liệu sơ bộ từ `finance-roi-auditor` / 8 phòng.
- **Tự chấm Lớp 1:** Đối chiếu 5 trục kiểm mục 5 và chạy `verify_vietnamese_copy >= 85/100`.
- **Bàn giao Chấm chéo Lớp 2:** Gửi sang `ceo` chấm thang `5x2 = 10 điểm` (từ `8/10` mới qua; `du_kien = 0` hoặc `trong_quyen_han = 0` trượt ngay).
- **Nhịp nối ca đêm:** Chờ `finance-roi-auditor` chốt đối soát `22:00` tại `SKILL-doi-soat-22h-3-luat-thep.md` và cập nhật lại số `paid_verified` cho bản tin sáng hôm sau.

## 10. Ghi nhớ & cập nhật sau ca

- Nếu phát hiện việc lạc hoặc lỗi lặp lại `>= 2` lần trong ngày, ghi đề xuất vào `wiki/so-bai-hoc.md` và gọi `ai-office --workspace <ws> coach --dept executive --rule "..."` khi CEO xác nhận.
- Gọi MCP `save_handoff` để khóa sổ cuối ngày vào `ops/STATE.md` và ghi `memory_remember(..., department="executive", subject_key="report:daily:<YYYY-MM-DD>")`.

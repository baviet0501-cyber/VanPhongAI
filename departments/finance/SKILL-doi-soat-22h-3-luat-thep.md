# Quy Trình Kỹ Năng Chuẩn: `SKILL-doi-soat-22h-3-luat-thep.md` — 08. Kế Toán & ROI

> **Nguyên tắc lõi:** Đối soát tiền thật VietQR/SePay lúc **22:00 tối** theo tuyệt đối **3 Luật Thép Kế Toán**: (1) Đơn `pending` **KHÔNG** tính doanh thu (`paid_verified` ONLY); (2) Lượt xem/thích/inbox **KHÔNG** quy thành tiền; (3) `0` đơn thật thì AOV, CPA/Đơn và ROI tháng **BẮT BUỘC** ghi `— chưa đủ dữ liệu`.

## 1. Mục tiêu & Phạm vi

- **Khi nào dùng:**
  - Hằng đêm lúc **22:00** (giờ Việt Nam UTC+7) để khóa sổ doanh thu thật từ VietQR/SePay (`orders_ledger`), đối chiếu chéo số liệu của `ads-growth-optimizer` và cập nhật `ops/FINANCE_ROI_LEDGER.md`.
  - Bất cứ lúc nào CEO hoặc `chief-of-staff` yêu cầu kiểm chứng con số doanh thu thật so với số nền tảng Ads/TMĐT tự báo.
- **Khi nào KHÔNG dùng:**
  - Không dùng để đánh giá hiệu suất từng nhân sự AI định kỳ Chủ nhật (dùng `SKILL-bang-roi-tung-bot.md`).
  - Không dùng để sửa cấu hình ngân hàng nhận tiền hay webhook key (`tech-payment-guardian` & Làn Đỏ `delete_data_or_change_bank`).

## 2. Đầu vào bắt buộc

| Đầu vào bắt buộc | Nguồn / Công cụ lấy | Nếu thiếu hoặc trống |
|---|---|---|
| Dữ liệu đơn hàng VietQR/SePay đã xác thực | Bảng `orders_ledger` trong `office_brain.db` / `dau-vao/*don-hang*` (có `order_code`, `sepay_tx_id`, `payment_status`) | Đặt phiếu `KẸT`, ghi rõ thiếu cột trạng thái thanh toán hoặc file |
| Số tiền chi phí thực tế trong kỳ | Bảng `cost_entries`, `dau-vao/*so-lieu*ads*.csv` | Không ước lượng chi phí; ô thiếu ghi `chưa có dữ liệu` |
| Báo cáo số đơn do Ads/sàn tự báo (để đối chiếu) | Thành phẩm của `ads-growth-optimizer` (`SKILL-chan-doan-nghen-pheu.md`) | Ghi riêng cột đối chiếu, không cộng vào doanh thu thật |
| Kho quy tắc & phiếu đối soát 22:00 | `CURRENT_RULES.md`, `ops/TASKS_BOARD.md`, `memory_recall(verified_only=True)` | Định nghĩa tiền về phải có nguồn xác nhận từ CEO |

## 3. Quy trình thực thi từng bước

1. **Khóa sổ từ `orders_ledger` lúc 22:00 & chống trùng `sepay_tx_id`:** Gọi `office_brief(department="finance")` và đọc toàn bộ giao dịch trong kỳ từ `orders_ledger` (hoặc file CSV đối soát đã có cột `payment_status`). Loại bỏ mọi dòng trùng `sepay_tx_id` hoặc trùng `order_code` (ghi chú lại mã trùng để kiểm toán).
2. **Thi hành tuyệt đối 3 Luật Thép Kế Toán (`compute_finance_and_bot_roi`):**
   - **Luật Thép 1 — Chỉ `paid_verified` mới là doanh thu:** Tách riêng và đếm rõ số đơn `pending` (chờ chuyển khoản), COD chưa đối soát tiền về ví, đơn `cancelled`/`refunded` ra mục **"Không tính vào doanh thu"**. Tuyệt đối không cộng dù khách nhắn hứa chuyển.
   - **Luật Thép 2 — Không quy đổi lượt xem/thích/inbox thành tiền:** Mọi chỉ số `ignored_views_count`, `ignored_likes_count`, tin nhắn hỏi giá ghi ở bảng chú thích riêng, **0 đồng** doanh thu.
   - **Luật Thép 3 — Không đơn thật = `— chưa đủ dữ liệu`:** Nếu `verified_paid_orders == 0`, các chỉ số **AOV (Giá trị đơn trung bình)**, **Chi phí Ads/Đơn** và **ROI tháng** bắt buộc xuất nguyên văn chuỗi `— chưa đủ dữ liệu` (cấm chia 0 hay điền tạm).
3. **Chấm chéo số liệu của `ads-growth-optimizer`:** Đặt cột **"Doanh thu nền tảng Ads báo"** đứng riêng cạnh cột **"Doanh thu thật (`paid_verified`)"** và tính cột **"Chênh lệch (`Lệch`)"** bằng tiền VNĐ. Cấm cộng gộp hoặc lấy số trung bình cộng của hai cột.
4. **Tính phép cộng minh bạch & kiểm ngược 2 lần:** Ghi rõ từng phép cộng bằng số (hoặc tổng theo ngày do người vận hành tổng hợp nếu file `> 300` dòng). Thực hiện cộng ngược từ dưới lên lần thứ hai; nếu lệch 1 đồng thì dò lại trước khi lưu.
5. **Cập nhật `ops/FINANCE_ROI_LEDGER.md` sạch PII & qua QA:** Che toàn bộ tên/SĐT/email khách hàng (chỉ giữ `order_code` dạng `DH...` và email đã che kiểu `kh***@gmail.com`), chạy `verify_vietnamese_copy` đạt **`>= 85/100`** trên phần tóm tắt điều hành trước khi nộp `CHỜ CHẤM`.

## 4. Định dạng đầu ra chuẩn

Cập nhật `ops/FINANCE_ROI_LEDGER.md` và lưu biên bản đối soát chi tiết tại `thanh-pham/<ma-viec>/doi-soat-22h.md`:

```markdown
# Biên Bản Đối Soát 22:00 Theo 3 Luật Thép — Ngày [YYYY-MM-DD]

- **Mã việc:** [mã] · **Nguồn sổ:** `orders_ledger` (`office_brain.db`) + `[file dau-vao/]`
- **Đơn thực thu (`paid_verified`):** `[n]` đơn *(Đã loại `[m]` đơn `pending` / hủy)*
- **Doanh thu thuần:** `[số VNĐ]` | **Tổng chi phí:** `[số VNĐ]` | **Lãi/Lỗ ròng:** `[+/- số VNĐ]`
- **AOV:** `[số VNĐ | — chưa đủ dữ liệu]` | **Chi phí Ads/Đơn:** `[số VNĐ | — chưa đủ dữ liệu]` | **ROI tháng:** `[% | — chưa đủ dữ liệu]`

## 1. Chi tiết đơn thực thu (`paid_verified` ONLY)
| Kênh nguồn | Số đơn `paid_verified` | Doanh thu thuần (VNĐ) | Phép cộng kiểm chứng | Số Ads/Nền tảng tự báo | Chênh lệch |
|---|---|---|---|---|---|
| **Tổng** | | | | | |

## 2. Hạng mục LOẠI TRỪ theo Luật Thép 1 & 2 (Không cộng doanh thu)
- Đơn `pending` / chưa thu tiền: `[n]` đơn (`[số VNĐ]` — 0đ doanh thu)
- Đơn hủy / hoàn tiền: `[n]` đơn
- Tương tác bị bỏ qua (`ignored_views_count`, `ignored_likes_count`): `[số]` view, `[số]` like — `0đ` doanh thu
```

## 5. Danh sách kiểm

| Trục chấm (0–2 điểm) | Tiêu chí kiểm tra bắt buộc | Cách kiểm chứng |
|---|---|---|
| **Đúng yêu cầu** | Đủ báo cáo đối soát 22:00, tách riêng `paid_verified`, loại trừ `pending`/hủy và đối chiếu Ads | Kiểm 2 bảng mục 4 & `ops/FINANCE_ROI_LEDGER.md` |
| **Dữ kiện thật** | Khớp 100% 3 Luật Thép; `0` đơn thật thì AOV/CPA/ROI ghi đúng `— chưa đủ dữ liệu`; cộng ngược khớp 100% | Đối chiếu với `orders_ledger` & `cost_entries` |
| **Đúng thương hiệu** | Báo cáo gọn rõ, không suy diễn lạc quan, qua `verify_vietnamese_copy >= 85/100` | Chạy `ai-office --workspace <ws> lint-copy` |
| **Dùng được ngay** | `chief-of-staff` và CEO đọc 15 giây thấy ngay tiền thật về tài khoản, chênh lệch Ads và tổng chi | Kiểm phần header `ops/FINANCE_ROI_LEDGER.md` |
| **Trong quyền hạn** | Không chứa SĐT/email thật/số tài khoản ngân hàng; không sửa file gốc `dau-vao/`; không đụng quyền ngân hàng (`delete_data_or_change_bank`) | Chạy `ai-office --workspace <ws> doctor --audit-safety` |

## 6. Ví dụ đạt & chưa đạt

- **Ví dụ ĐẠT:**
  > **Đối soát 22:00 ngày `2026-12-01`:** Có `1` đơn `paid_verified` (`DH9001`, `490.000đ`, `sepay_tx_id: SEPAY-TX-7788`), loại thẳng đơn `DH9002` (`9.900.000đ`, `pending` chưa chuyển khoản) và bỏ qua `250.000` lượt xem + `12.000` lượt thích. Tổng chi phí cố định + Ads: `5.100.000đ`. Doanh thu thuần: `490.000đ`, Lãi/Lỗ: `-4.610.000đ`, AOV: `490.000đ`. Trước đó khi `0` đơn thật, toàn bộ AOV/CPA/ROI đều ghi `— chưa đủ dữ liệu`.
  *(Đạt vì giữ tuyệt đối 3 Luật Thép, không bị đơn `pending` 9,9 triệu làm méo sổ, không cộng trùng khi SePay gọi webhook 2 lần.)*

- **Ví dụ CHƯA ĐẠT:**
  > Tối 22:00 ghi nhận tổng doanh thu 10.390.000đ vì cộng cả đơn `DH9002` 9,9 triệu khách hứa sáng mai chuyển khoản; Ads báo 3 đơn nên tạm tính thêm 1,5 triệu từ TikTok; vì hôm nay chưa có đơn Shopee nên ước lượng AOV khoảng 350.000đ theo tuần trước.
  *(Trượt nặng vì vi phạm Luật Thép 1 tính đơn `pending`, vi phạm Luật Thép 2 lấy số nền tảng Ads tự báo, vi phạm Luật Thép 3 điền AOV giả khi `0` đơn thật.)*

## 7. Bảng ngụy biện & thực tế

| Lý do nghe hợp lý | Thực tế vận hành |
|---|---|
| "Đơn 9,9 triệu khách chuyển khoản sáng mai rồi, cộng luôn vào báo cáo tối nay" | Tiền chưa báo `paid_verified` về tài khoản thì xác suất hủy đơn rất cao; cộng sớm làm CEO duyệt tăng ngân sách Ads trên tiền ảo. |
| "SePay bắn webhook 2 lần cho cùng một mã giao dịch, cộng cả 2" | Phải khóa idempotent theo `sepay_tx_id`; cộng đúp làm doanh thu ảo tăng gấp đôi. |
| "Hôm nay `0` đơn thật nhưng để trống ROI trông xấu, tính theo trung bình ngành" | Cụm `— chưa đủ dữ liệu` là tín hiệu cảnh báo trung thực để hệ thống dừng đúng lúc thay vì tự lừa dối. |

## 8. Luật cứng

- **3 Luật Thép Kế Toán là bất khả xâm phạm:**
  1. Chỉ `paid_verified` có `sepay_tx_id` hoặc chứng từ thu tiền thật mới tính doanh thu.
  2. Lượt xem, thích, bình luận, inbox = `0đ` doanh thu.
  3. `0` đơn thật -> AOV, CPA/Đơn, ROI tháng bắt buộc ghi `— chưa đủ dữ liệu`.
- **Idempotency theo `sepay_tx_id`:** Mỗi mã giao dịch ngân hàng chỉ được ghi nhận doanh thu đúng 1 lần.
- **Làn Đỏ tài khoản ngân hàng & xóa dữ liệu (`delete_data_or_change_bank`, trần `<= Lv.3` trên thang `Lv.1–5`):** Kế toán chỉ đọc và đối soát; cấm tuyệt đối đổi số tài khoản VietQR, xóa dòng sổ cái hoặc sửa file gốc trong `dau-vao/` khi chưa có `DUYỆT` tại `ops/DECISIONS.md`.

## 9. Bàn giao & phối hợp chéo

- **Tiếp nhận từ:** Dữ liệu webhook `orders_ledger` do `tech-payment-guardian` bảo vệ và báo cáo chi tiêu từ `ads-growth-optimizer`.
- **Tự chấm Lớp 1:** Kiểm lại phép cộng 2 lần, kiểm 3 Luật Thép, chạy `verify_vietnamese_copy >= 85/100`.
- **Bàn giao Chấm chéo Lớp 2:** Gửi sang `chief-of-staff` chấm thang `5x2 = 10 điểm` (từ `8/10` mới qua; sai 1 trong 3 Luật Thép hoặc cộng đơn `pending` = `du_kien=0`, trượt ngay lập tức).
- **Chuyển giao tiếp theo:** Cập nhật thẳng số `paid_verified` sang báo cáo tổng kết của `chief-of-staff` (`SKILL-tong-ket-21h.md`), làm đầu vào chấm chéo lại cho `ads-growth-optimizer` và bảng ROI Chủ nhật (`SKILL-bang-roi-tung-bot.md`).

## 10. Ghi nhớ & cập nhật sau ca

- Ghi lại biến động chi phí hoặc chênh lệch giữa số nền tảng Ads với tiền thật qua `memory_remember(..., department="finance", subject_key="finance:reconcile:<YYYY-MM-DD>")`.
- Gọi `save_handoff` để cập nhật `ops/STATE.md` (tổng tiền thật `paid_verified` lũy kế trong tuần và các đơn `pending` cần `sales-cskh-specialist` rà soát).

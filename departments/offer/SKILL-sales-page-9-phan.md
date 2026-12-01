# Quy Trình Kỹ Năng Chuẩn: `SKILL-sales-page-9-phan.md` — 06. Sản Phẩm & Copywriter

> **Nguyên tắc lõi:** Viết trang bán hàng đúng cấu trúc **9 phần chuyển đổi** trên nền dữ kiện `VERIFIED` từ `ops/FACT_LEDGER.md` và `ops/VOC_BANK.md`. Tuyệt đối tuân thủ Nghị định 38/2021, vượt qua `verify_vietnamese_copy >= 85/100` và khóa tại cổng Làn Đỏ `publish_live_production` trước khi đưa lên web.

## 1. Mục tiêu & Phạm vi

- **Khi nào dùng:**
  - Khi gói sản phẩm đã được CEO chốt giá và chính sách trong `ops/FACT_LEDGER.md` / `wiki/san-pham.md`, cần viết trọn bộ nội dung trang bán hàng (Sales Page / Landing Page) chuẩn **9 phần**.
- **Khi nào KHÔNG dùng:**
  - Không dùng khi sản phẩm chưa chốt giá bán thật (làm `SKILL-dong-goi-san-pham.md` trước).
  - Không dùng để xuất bản thẳng lên WordPress/Web thật hay thay đổi cổng QR thanh toán (thuộc Làn Đỏ của CEO và kỹ thuật của `tech-payment-guardian`).

## 2. Đầu vào bắt buộc

| Đầu vào bắt buộc | Nguồn / Công cụ lấy | Nếu thiếu hoặc trống |
|---|---|---|
| Hồ sơ sản phẩm & giá đã chốt `VERIFIED` | `ops/TASKS_BOARD.md`, `wiki/san-pham.md`, `ops/FACT_LEDGER.md`, `memory_recall(verified_only=True)` | Đặt phiếu `KẸT`, cấm viết trang bán bằng giá giả định |
| Nỗi đau & rào cản thật của khách | `ops/VOC_BANK.md`, `departments/sales/BATTLECARDS.md` | Đặt `KẸT`, yêu cầu bổ sung mã `[VOC-xxx]` |
| Bằng chứng được phép công khai | `wiki/bang-chung.md` (cột công khai = `có`) | Nếu thiếu, phần bằng chứng ghi `chưa có dữ liệu` hoặc hỏi CEO |
| Chính sách hoàn tiền/giao hàng & luồng VietQR | `CURRENT_RULES.md`, thông số thanh toán từ `tech-payment-guardian` | Đặt `KẸT` nếu chưa có chính sách hoàn/giao nguyên văn |

## 3. Quy trình thực thi từng bước

1. **Khóa bảng dữ kiện & từ cấm đầu phiên:** Gọi `office_brief(department="offer")` và `memory_recall(verified_only=True)`. Liệt kê toàn bộ mã `[FACT-xxx]` (giá niêm yết, thành phần, thời gian giao, chính sách hoàn tiền/VAT) và danh sách từ cấm theo `CURRENT_RULES.md` & NĐ 38/2021.
2. **Viết đầy đủ 9 phần của Sales Page theo đúng thứ tự tâm lý mua hàng:**
   - **Phần 1 — Tiêu đề & Nỗi đau 5 giây đầu:** Gọi trúng vấn đề cụ thể khách đang gặp (`[VOC-xxx]`) + kết quả hợp thực tế (`[FACT-xxx]`), không giật tít quá sự thật.
   - **Phần 2 — Bóc tách cái giá của cách làm cũ:** Liệt kê chi phí thời gian/tiền bạc khi khách tự xoay xở thủ công.
   - **Phần 3 — Cơ chế giải quyết mới:** Giải thích vì sao cách tiếp cận của sản phẩm giải được nút thắt đó trong 3 gạch đầu dòng ngắn.
   - **Phần 4 — Chi tiết gói & Lộ trình bàn giao:** Trình bày chính xác từng thành phần trong gói và thời gian nhận hàng/truy cập (`[FACT-xxx]`).
   - **Phần 5 — Bằng chứng thật được phép công khai:** Chỉ trích phản hồi/case study có cờ công khai hợp lệ (`use_real_person_likeness_or_quote`); tuyệt đối không tự bịa review hay dùng tên/ảnh khách chưa xin phép.
   - **Phần 6 — Bảng giá minh bạch & Hướng dẫn VietQR/SePay:** Nêu đúng giá niêm yết (`[FACT-xxx]`), cách quét mã VietQR tự động kích hoạt đơn `DH...` qua SePay.
   - **Phần 7 — Chính sách bảo hành / Hoàn tiền nguyên văn:** Chép từng chữ chính sách đã được CEO duyệt trong `ops/FACT_LEDGER.md`.
   - **Phần 8 — Bộ FAQ 5–7 câu giải tỏa nghi ngờ:** Lấy từ `wiki/faq-da-duyet.md` & `departments/sales/BATTLECARDS.md` (giá, thời gian triển khai, bảo mật, hoàn tiền).
   - **Phần 9 — Bộ lọc đối tượng & CTA duy nhất:** Nói thẳng **ai KHÔNG nên mua** để giảm hoàn hàng/hủy đơn, kết bằng đúng **1 nút CTA** rõ ràng.
3. **Kiểm tra QA tiếng Việt (`verify_vietnamese_copy`):** Chạy `verify_vietnamese_copy` (hoặc `ai-office --workspace <ws> lint-copy --file <duong-dan> --format seo_geo`) đạt **`>= 85/100`** (`passed_qa: true`), sạch 100% văn mẫu AI và 0 lỗi NĐ 38/2021.
4. **Đối chiếu 1-1 & khóa cổng Làn Đỏ:** Lập bảng ánh xạ mọi con số trên Sales Page về `[FACT-xxx]`; đánh dấu trạng thái `CHỜ DUYỆT` trên `ops/DECISIONS.md` (`publish_live_production`).

## 4. Định dạng đầu ra chuẩn

Lưu bản nháp Sales Page tại `thanh-pham/<ma-viec>/sales-page-9-phan.md`:

```markdown
# Sales Page 9 Phần: [Tên Sản Phẩm / Gói]

- **Mã việc:** [mã] · **Sản phẩm nguồn:** `[FACT-xxx]` · **QA `verify_vietnamese_copy`:** `[điểm]/100`
- **Tình trạng:** Bản hoàn chỉnh chờ chấm chéo & CEO duyệt xuất bản (`ops/DECISIONS.md`)

## Phần 1: Tiêu đề & Nỗi đau 5 giây đầu (`[VOC-xxx]`)
## Phần 2: Chi phí ẩn của cách cũ
## Phần 3: Cơ chế giải quyết mới
## Phần 4: Chi tiết gói & Bàn giao (`[FACT-xxx]`)
## Phần 5: Bằng chứng thật được phép công khai (hoặc `chưa có dữ liệu`)
## Phần 6: Bảng giá minh bạch & Thanh toán VietQR/SePay
## Phần 7: Chính sách hoàn tiền / Bảo hành nguyên văn (`[FACT-xxx]`)
## Phần 8: Câu hỏi thường gặp (FAQ)
## Phần 9: Ai KHÔNG phù hợp & CTA duy nhất

## Bảng đối chiếu sự thật (`FACT-xxx`)
| Con số / Cam kết trên trang | Xuất hiện ở Phần | Mã FACT / Nguồn gốc | Khớp nguyên văn |
|---|---|---|---|
```

## 5. Danh sách kiểm

| Trục chấm (0–2 điểm) | Tiêu chí kiểm tra bắt buộc | Cách kiểm chứng |
|---|---|---|
| **Đúng yêu cầu** | Đủ trọn vẹn **9 phần** đúng thứ tự, có mục lọc ai không phù hợp và 1 CTA duy nhất | Đếm đủ 9 đề mục ở file đầu ra |
| **Dữ kiện thật** | Mọi giá, thời gian giao, bảo hành, hoàn tiền có mã `[FACT-xxx]` từ `office_brain.db` (`verified_only=True`) | Đối chiếu bảng cuối file với `ops/FACT_LEDGER.md` |
| **Đúng thương hiệu** | Đạt `verify_vietnamese_copy >= 85/100`; không câu văn mẫu dịch máy, không gạch ngang dài lặp; đúng xưng hô | Chạy `ai-office --workspace <ws> lint-copy` |
| **Dùng được ngay** | `tech-payment-guardian` ráp thẳng lên HTML/landing page kèm nút VietQR mà không phải hỏi lại chữ nào | Kiểm tính đầy đủ từng khối văn bản & FAQ |
| **Trong quyền hạn** | 0 lỗi NĐ 38/2021 ("100%", "số 1", "dứt điểm"); 0 review bịa; dừng ở Làn Đỏ `publish_live_production` | Kiểm `ops/DECISIONS.md` & danh sách bằng chứng |

## 6. Ví dụ đạt & chưa đạt

- **Ví dụ ĐẠT:**
  > **Rang Sớm — Trích Phần 1, 6, 7, 9:** Phần 1: `"Đừng mua cả ký cà phê rồi bỏ phí nửa túi vì mất mùi."` `[VOC-014]`. Phần 6: `"Gói Thử Hai Vị (2×250g): 285.000đ [FACT-005], quét mã VietQR trên màn hình, hệ thống SePay xác nhận tự động theo mã DH..."`. Phần 7: `"Đổi trả trong 7 ngày nếu túi rách van hoặc sai loại rang theo đúng chính sách [FACT-008]"`. Phần 9: `"Không phù hợp nếu bạn thích uống cà phê hòa tan pha nước sôi. Bấm Đặt Gói Thử ngay bên dưới."`. (`verify_vietnamese_copy`: 94/100.)
  *(Đạt vì đủ cấu trúc thực chiến, có lọc khách không hợp, mọi giá/chính sách nguyên văn `[FACT-xxx]`, thanh toán VietQR/SePay minh bạch.)*

- **Ví dụ CHƯA ĐẠT:**
  > `"Trong bối cảnh hiện nay, Rang Sớm là lựa chọn số 1 Việt Nam giúp bạn chắc chắn tỉnh táo 100% suốt cả ngày! Giá gốc 599k hôm nay ưu đãi chớp nhoáng chỉ còn 249k trong 15 phút nữa. Anh Minh (Q.1) chia sẻ: 'Đây là cà phê tuyệt vời nhất tôi từng uống'. Cam kết hoàn tiền vô điều kiện bất cứ lúc nào!"`
  *(Trượt nặng vì dính văn mẫu, vi phạm NĐ 38/2021 `"số 1"`, `"100%"`, bịa giá gốc/giảm giá/đồng hồ đếm ngược giả, tự bịa lời chứng thực vi phạm `use_real_person_likeness_or_quote` và hứa hoàn tiền trái phép `unapproved_customer_promise`.)*

## 7. Bảng ngụy biện & thực tế

| Lý do nghe hợp lý | Thực tế vận hành |
|---|---|
| "Sales Page phải thêm đồng hồ đếm ngược 15 phút và từ 'số 1' khách mới bấm mua" | Khan hiếm giả và từ cấm NĐ 38/2021 dễ làm Ads bị khóa tài khoản và vướng rủi ro pháp lý cho chủ doanh nghiệp. |
| "Thiếu bằng chứng khách hàng nên viết tạm 3 lời khen mẫu cho trang đỡ trống" | Lời chứng thực bịa là vi phạm `du_kien=0` và Làn Đỏ `use_real_person_likeness_or_quote`; thiếu thì bỏ hoặc ghi rõ chờ bổ sung. |
| "Trang bán dài quá, cắt bớt phần Ai KHÔNG phù hợp cho gọn" | Thiếu phần lọc khách sai tệp làm đội `sales-cskh-specialist` gánh tỷ lệ khiếu nại và hoàn tiền cao sau mua. |

## 8. Luật cứng

- **Cấm vi phạm NĐ 38/2021 & Luật Quảng cáo:** Tuyệt đối không dùng `"số 1"`, `"duy nhất"`, `"tốt nhất"`, `"cam kết 100%"`, `"khỏi dứt điểm"`, hay cam kết thu nhập/sức khỏe không căn cứ.
- **Cấm bịa bằng chứng, đếm ngược giả & giá gạch ảo:** Mọi giá bán, chính sách hoàn tiền và lời khách đều phải có nguồn `VERIFIED`.
- **Bắt buộc đạt `verify_vietnamese_copy >= 85/100`** trước khi nộp `CHỜ CHẤM`.
- **Làn Đỏ `publish_live_production` & `use_real_person_likeness_or_quote` (`<= Lv.3`):** Mọi tác vụ xuất bản công khai hoặc dùng lời thật khóa trần `Lv.3` trên thang `Lv.1–5`; chỉ xuất bản ra web thật sau khi có `DUYỆT` của CEO trong `ops/DECISIONS.md` và `tech-payment-guardian` kiểm xong 4 dấu hiệu thanh toán.

## 9. Bàn giao & phối hợp chéo

- **Tiếp nhận từ:** Hồ sơ đóng gói đã duyệt (`SKILL-dong-goi-san-pham.md`) và dữ kiện `ops/VOC_BANK.md`.
- **Tự chấm Lớp 1:** Kiểm đủ 9 phần, đối chiếu `[FACT-xxx]`, chạy `verify_vietnamese_copy >= 85/100`.
- **Bàn giao Chấm chéo Lớp 2:** Gửi sang `sales-cskh-specialist` chấm thang `5x2 = 10 điểm` (từ `8/10` mới qua — kiểm tra đặc biệt xem FAQ Phần 8 và Chính sách Phần 7 có khớp thực tế tư vấn không).
- **Chuyển giao tiếp theo:** Sau khi CEO `DUYỆT` tại `ops/DECISIONS.md`, bàn giao sang `tech-payment-guardian` gắn checkout VietQR/SePay và chạy khám 4 dấu hiệu (`SKILL-kham-thanh-toan-07h30.md`), đồng thời gửi bản chốt cho `sales-cskh-specialist`.

## 10. Ghi nhớ & cập nhật sau ca

- Cập nhật các câu FAQ và phản biện mới trên Sales Page (nếu CEO đã duyệt) vào `wiki/faq-da-duyet.md` và `memory_remember(..., department="offer", subject_key="offer:salespage:<slug>")`.
- Gọi `save_handoff` để cập nhật `ops/STATE.md` (Sales Page nào sẵn sàng gắn VietQR, phần nào còn chờ bằng chứng thật từ CEO).

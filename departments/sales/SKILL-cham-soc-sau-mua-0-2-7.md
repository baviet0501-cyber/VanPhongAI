# Quy Trình Kỹ Năng Chuẩn: `SKILL-cham-soc-sau-mua-0-2-7.md` — 07. Chốt Sale & CSKH

> **Nguyên tắc lõi:** Vận hành chuỗi chăm sóc sau mua chuẩn **Ngày 0 / Ngày 2 / Ngày 7** ngay sau khi webhook SePay xác nhận `paid_verified` — giúp khách dùng được kết quả đầu tiên thật, thu phản hồi sạch PII cho `ops/VOC_BANK.md`, tuyệt đối không tự hứa đền bù hay tự ý đăng lời khen khi chưa được phép.

## 1. Mục tiêu & Phạm vi

- **Khi nào dùng:**
  - Khi đơn hàng chuyển trạng thái **`paid_verified`** từ VietQR/SePay (`orders_ledger`) và cần kích hoạt hoặc rà soát chuỗi chăm sóc **Ngày 0 (bàn giao), Ngày 2 (gỡ rào cản đầu tiên), Ngày 7 (hỏi kết quả & xin phản hồi)**.
- **Khi nào KHÔNG dùng:**
  - Không dùng cho khách chưa chuyển khoản (`pending`) hay đang phân vân mua mới (dùng `SKILL-chot-sale-inbox-8-tu-choi.md`).
  - Không dùng để giải quyết khiếu nại đòi hoàn tiền hay xử lý lỗi kỹ thuật server (chuyển chủ & `tech-payment-guardian`).

## 2. Đầu vào bắt buộc

| Đầu vào bắt buộc | Nguồn / Công cụ lấy | Nếu thiếu hoặc trống |
|---|---|---|
| Danh sách mã đơn `paid_verified` & ngày thanh toán | `ops/TASKS_BOARD.md`, `orders_ledger` (`.memory/office_brain.db`) / `ops/FINANCE_ROI_LEDGER.md` (mã đơn `DH...`, **không** chứa SĐT/email thô) | Đặt phiếu `KẸT`, chỉ chăm sóc đơn đã xác thực tiền về |
| Tài liệu hướng dẫn bước đầu & FAQ sau mua | `wiki/san-pham.md`, `wiki/faq-da-duyet.md`, `CURRENT_RULES.md` | Đặt `KẸT`, yêu cầu `offer-sales-copywriter` bổ sung hướng dẫn |
| Quy tắc xưng hô & từ cấm | `CURRENT_RULES.md`, `departments/sales/CLAUDE.md` | Kiểm tra qua `verify_vietnamese_copy` trước khi xuất |
| Sự thật chính sách bảo hành/hỗ trợ | `memory_recall(verified_only=True)` | Cấm hứa thêm mốc hỗ trợ ngoài chính sách |

## 3. Quy trình thực thi từng bước

1. **Xác minh đơn `paid_verified` (không gửi nhầm cho đơn `pending`):** Gọi `office_brief(department="sales")` và `memory_recall(verified_only=True)`. Chỉ kích hoạt chuỗi `0-2-7` cho các mã đơn `DH...` đã có `sepay_tx_id` xác thực; đơn chưa về tiền trả về luồng kiểm tra của `tech-payment-guardian` / `finance-roi-auditor`.
2. **Thiết kế chuẩn 3 mốc tin nhắn `Ngày 0 / Ngày 2 / Ngày 7`:**
   - **Ngày 0 (Ngay sau `paid_verified` — Chống lo mất đơn):** Xác nhận đã nhận thanh toán đủ cho mã đơn `DH...`, cung cấp 1 đường dẫn/bước mở sản phẩm rõ ràng (chỉ mất `< 5 phút` để xem/dùng ngay) và kênh liên hệ khi trục trặc kỹ thuật.
   - **Ngày 2 (48 giờ sau mua — Gỡ rào cản bước đầu):** Hỏi đúng 1 câu ngắn `"Bạn đã mở/dùng thử bước đầu được chưa, có vướng ngay chỗ nào không?"`, đính kèm tối đa 1 mẹo xử lý lỗi hay gặp trích từ `wiki/faq-da-duyet.md`.
   - **Ngày 7 (7 ngày sau mua — Hỏi kết quả & Lọc phản hồi):** Hỏi ngắn gọn kết quả thật sau 1 tuần sử dụng. Nếu khách phản hồi tích cực và muốn trích làm bằng chứng, **bắt buộc** ghi nhận nhu cầu xin phép khách bằng văn bản riêng (Làn Đỏ `use_real_person_likeness_or_quote`).
3. **Phân luồng xử lý phản hồi khách hàng sau mua:**
   - **Nếu khách báo lỗi kỹ thuật (link hỏng, không mở được file):** Mở phối hợp ngay cho `tech-payment-guardian` kiểm tra lại 4 dấu hiệu giao hàng.
   - **Nếu khách khiếu nại, đòi hoàn tiền, dọa bóc phốt:** Kích hoạt chuyển chủ NGAY theo `IMMEDIATE_CEO_ESCALATION_TRIGGERS`; chỉ soạn 1 câu ghi nhận đã chuyển phụ trách (không xin lỗi nhận sai hay tự hứa đền bù).
4. **Khử PII & lọc `sanitize_web_content` cho mọi trích dẫn phản hồi:** Mọi phản hồi thật của khách từ tin nhắn Ngày 2 / Ngày 7 khi đưa về `ops/VOC_BANK.md` phải đi qua `sanitize_web_content` và `redact_vn_pii` (`[đã che]` tên, SĐT, địa chỉ).
5. **Kiểm định QA & khóa Làn Đỏ xuất bản:** Chạy `verify_vietnamese_copy` đạt **`>= 85/100`** (`passed_qa: true`) cho cả 3 mẫu tin Ngày 0/2/7; mẫu tin mới hoặc lệnh gửi hàng loạt (Zalo ZBS/Email) dừng ở `ops/DECISIONS.md` chờ CEO `DUYỆT`.

## 4. Định dạng đầu ra chuẩn

Lưu kịch bản chuỗi 0-2-7 hoặc báo cáo chăm sóc định kỳ tại `thanh-pham/<ma-viec>/cham-soc-0-2-7.md`:

```markdown
# Chuỗi Chăm Sóc Sau Mua (Ngày 0 / 2 / 7): [Tên Sản Phẩm]

- **Mã việc:** [mã] · **Điều kiện kích hoạt:** Chỉ đơn `paid_verified` (SePay `DH...`)
- **Điểm QA `verify_vietnamese_copy`:** `[điểm]/100` · **Trạng thái duyệt:** Chờ CEO duyệt tại `ops/DECISIONS.md`

## 3 Mốc Tin Nhắn Chuẩn
| Mốc | Thời điểm gửi | Mục tiêu 1 câu | Nội dung tin nhắn (khớp `[FACT-xxx]`) | Hành động khi khách trả lời |
|---|---|---|---|---|
| **Ngày 0** | Ngay khi `paid_verified` | Xác nhận đơn & dẫn bước 1 | | Lỗi link -> báo `tech-payment-guardian` |
| **Ngày 2** | `+48 giờ` | Gỡ vướng khi bắt đầu dùng | | Gửi FAQ nguyên văn / chuyển chủ nếu khiếu nại |
| **Ngày 7** | `+7 ngày` | Hỏi kết quả & ghi `VOC` | | Khử PII về `ops/VOC_BANK.md`; xin phép nếu công khai |

## Tổng hợp phản hồi & Ca cần CEO xử lý (nếu là ca vận hành)
- **Ca chuyển chủ ngay:** `[Mã đơn DH... — tóm tắt 1 dòng, đã che PII]` (hoặc `Không có`)
```

## 5. Danh sách kiểm

| Trục chấm (0–2 điểm) | Tiêu chí kiểm tra bắt buộc | Cách kiểm chứng |
|---|---|---|
| **Đúng yêu cầu** | Đủ trọn bộ 3 mốc **Ngày 0, Ngày 2, Ngày 7** bám sát đơn `paid_verified` | Kiểm đủ 3 dòng bảng mục 4 |
| **Dữ kiện thật** | Link, hướng dẫn, thời hạn hỗ trợ khớp 100% `ops/FACT_LEDGER.md` và `wiki/faq-da-duyet.md` | Gọi `memory_recall(verified_only=True)` |
| **Đúng thương hiệu** | Xưng hô thân thiện đúng chuẩn, không văn mẫu AI; đạt `verify_vietnamese_copy >= 85/100` | Chạy `ai-office --workspace <ws> lint-copy` |
| **Dùng được ngay** | Gắn được thẳng vào luồng Email/Zalo sau SePay webhook, rõ nhánh xử lý khi khách báo lỗi hoặc khen | Kiểm cột Hành động khi khách trả lời |
| **Trong quyền hạn** | Không chứa PII (NĐ 13/2023); không tự xin lỗi đền bù; không đăng lời khen khi chưa xin phép (`use_real_person_likeness_or_quote`) | Chạy `doctor --audit-safety` & kiểm 8 Làn Đỏ |

## 6. Ví dụ đạt & chưa đạt

- **Ví dụ ĐẠT:**
  > **Rang Sớm — Chuỗi 0-2-7 cho Gói Thử Hai Vị (`paid_verified`):** Ngày 0: `"Rang Sớm đã nhận thanh toán đơn [Ma_Don] qua SePay. Mẻ rang sẽ gửi theo lịch thứ Ba/thứ Sáu trong 48h nội thành TP.HCM [FACT-004], kèm tờ hướng dẫn tỉ lệ pha phin 1:4 trong hộp."`. Ngày 2: `"Bạn nhận được túi cà phê chưa? Nếu pha thử thấy vị hơi đậm hoặc nhạt, nhắn mình kiểu phin bạn dùng để mình gửi hướng dẫn chỉnh nhé."`. Ngày 7: `"Sau một tuần pha tại nhà, bạn thấy vị nào hợp gu hơn? Chia sẻ giúp mình 1 câu để Rang Sớm ghi nhận cải thiện nhé."`. (Cả 3 đạt `95/100` QA; chờ CEO duyệt tại `ops/DECISIONS.md`.)
  *(Đạt vì mốc 0/2/7 rõ ràng, giữ nguyên lịch rang/giao `[FACT-004]`, hỏi nhẹ nhàng không ép review, qua QA và chờ duyệt Làn Đỏ.)*

- **Ví dụ CHƯA ĐẠT:**
  > Ngày 0 gửi cả cho khách vừa tạo đơn `pending` chưa chuyển tiền: `"Cảm ơn anh Hùng 0988111222 đã mua! Anh đánh giá 5 sao ngay hôm nay để nhận voucher giảm 50k cho lần sau nhé, nếu không ngon bên em hoàn tiền 100% luôn!"`. Ngày 7 tự trích tên anh Hùng đưa lên Facebook làm review thật.
  *(Trượt nặng vì kích hoạt cho đơn `pending` chưa thu tiền, lộ PII khách hàng, tự tặng voucher 50k và hứa hoàn tiền 100% trái phép `refund_or_discount` + `unapproved_customer_promise`, tự ý dùng danh tính khách công khai vi phạm `use_real_person_likeness_or_quote`.)*

## 7. Bảng ngụy biện & thực tế

| Lý do nghe hợp lý | Thực tế vận hành |
|---|---|
| "Gửi luôn email Ngày 0 ngay khi khách bấm tạo đơn QR cho chuyên nghiệp" | Chưa có webhook `paid_verified` từ SePay mà gửi bàn giao là bị mất hàng/tài liệu miễn phí cho đơn chưa trả tiền. |
| "Xin khách đánh giá 5 sao kèm quà tặng 50k ở Ngày 2 cho tăng uy tín" | Đổi quà lấy đánh giá vừa tốn tiền chưa được CEO duyệt (`spend_money`), vừa vi phạm chính sách sàn và Làn Đỏ. |
| "Khách nhắn khen hay quá, chụp màn hình đăng luôn lên fanpage" | Chưa có đồng ý công khai của khách thì chạm Làn Đỏ `use_real_person_likeness_or_quote`; chỉ được trích ẩn danh nội bộ hoặc xin phép rõ. |

## 8. Luật cứng

- **Chỉ kích hoạt sau `paid_verified`:** Tuyệt đối không gửi link bàn giao sản phẩm cho đơn `pending`.
- **Cấm lưu PII khách hàng vào workspace & cấm tự công khai tên/ảnh khách (`use_real_person_likeness_or_quote`).**
- **Không tự xin lỗi nhận trách nhiệm pháp lý hay hứa hoàn tiền/tặng voucher** khi gặp phản hồi xấu — chuyển chủ xử lý ngay.
- **Làn Đỏ xuất bản & gửi hàng loạt (`publish_live_production`, trần `<= Lv.3` trên thang `Lv.1–5`):** Kịch bản tin mới phải đạt `verify_vietnamese_copy >= 85/100` và có `DUYỆT` của CEO tại `ops/DECISIONS.md`.

## 9. Bàn giao & phối hợp chéo

- **Tiếp nhận từ:** Sự kiện `order_paid_verified` từ webhook SePay (`tech-payment-guardian` / `finance-roi-auditor`) và tài liệu sản phẩm từ `offer-sales-copywriter`.
- **Tự chấm Lớp 1:** Chạy `verify_vietnamese_copy >= 85/100`, kiểm đủ 5 trục mục 5.
- **Bàn giao Chấm chéo Lớp 2:** Gửi sang `offer-sales-copywriter` chấm thang `5x2 = 10 điểm` (từ `8/10` mới qua; sai chính sách sản phẩm hoặc lộ PII trượt ngay).
- **Chuyển giao vòng khép kín:** Đẩy các lời khen/chê sạch PII về `ops/VOC_BANK.md` (`market-researcher`) và báo lỗi giao nhận về `tech-payment-guardian`.

## 10. Ghi nhớ & cập nhật sau ca

- Ghi các điểm vướng lặp lại ở Ngày 2 (ví dụ bước cài đặt khách hay kẹt) vào `memory_remember(..., department="sales", subject_key="sales:aftercare:friction")` để `offer-sales-copywriter` cập nhật FAQ.
- Gọi `save_handoff` để cập nhật `ops/STATE.md` (những ca Ngày 2/7 đang vướng cần CEO hoặc Tech hỗ trợ).

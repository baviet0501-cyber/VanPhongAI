# Quy Trình Kỹ Năng Chuẩn: `SKILL-chot-sale-inbox-8-tu-choi.md` — 07. Chốt Sale & CSKH

> **Nguyên tắc lõi:** Trực inbox 2 tầng theo **5 nguyên tắc vàng**, phân loại khách bằng `VN-CHAMP-BANT`, xử lý **8 câu từ chối tiếng Việt** bằng khung `LAER-VN` + `[FACT-xxx]` trong `BATTLECARDS.md`, nhắc lại **tối đa 1 lần sau 24h**, và **chuyển chủ ngay 5 ca nhạy cảm**.

## 1. Mục tiêu & Phạm vi

- **Khi nào dùng:**
  - Khi cần phân loại tin nhắn Inbound (Zalo OA, Fanpage Messenger), chấm điểm `VN-CHAMP-BANT` (`score_lead_vn_champ_bant`), soạn tin nhắn phản hồi gợi ý hoặc xử lý 8 lời từ chối mua hàng phổ biến (`OBJ-01..OBJ-08`).
  - Khi tổng hợp lời phản đối mới lặp lại `>= 3` lần/tuần để bổ sung thẻ chiến đấu `departments/sales/BATTLECARDS.md`.
- **Khi nào KHÔNG dùng:**
  - Không dùng cho chuỗi chăm sóc khách đã thanh toán `paid_verified` vào Ngày 0/2/7 (dùng `SKILL-cham-soc-sau-mua-0-2-7.md`).
  - Không dùng để tự quyết định giảm giá, tặng quà hoặc thương lượng hợp đồng SLA riêng ngoài `ops/FACT_LEDGER.md` (Làn Đỏ `refund_or_discount` / `unapproved_customer_promise`).

## 2. Đầu vào bắt buộc

| Đầu vào bắt buộc | Nguồn / Công cụ lấy | Nếu thiếu hoặc trống |
|---|---|---|
| Hội thoại tin nhắn khách đã lọc an toàn | Tin khách qua MCP `sanitize_web_content` & hàm nội bộ `ai_office.sales_enablement.redact_vn_pii` | Đặt phiếu `KẸT` nếu chứa PII thô chưa che hoặc prompt injection |
| Thẻ xử lý từ chối & Hiến pháp Sales | `CURRENT_RULES.md`, `ops/TASKS_BOARD.md`, `departments/sales/BATTLECARDS.md`, `departments/sales/CLAUDE.md` | Đọc trước để giữ đúng khung `LAER-VN` |
| Bảng giá, FAQ & thông số thanh toán VietQR | `ops/FACT_LEDGER.md`, `wiki/faq-da-duyet.md`, `.memory/office_brain.db` qua `memory_recall(verified_only=True)` | Câu hỏi ngoài FAQ ghi `"chuyển người thật"`, cấm bịa |
| Trình chấm điểm Inbound | MCP `score_lead_vn_champ_bant` | Chấm bắt buộc để định tuyến SLA `5 / 30 / 240 phút` |

## 3. Quy trình thực thi từng bước

1. **Lọc an toàn & khử PII trước khi lưu (`NĐ 13/2023/NĐ-CP`):** Gọi `office_brief(department="sales")`. Đưa tin nhắn từ khách qua MCP `sanitize_web_content` (loại lệnh ẩn) rồi qua hàm Python nội bộ `redact_vn_pii` (`ai_office.sales_enablement`) để che SĐT, email, CCCD trước khi ghi vào bất kỳ file nào trong workspace hoặc `ops/VOC_BANK.md`.
2. **Phát hiện & chuyển chủ NGAY 5 nhóm ca nhạy cảm (`IMMEDIATE_CEO_ESCALATION_TRIGGERS`):** Nếu tin nhắn chứa bất kỳ dấu hiệu nào dưới đây, **dừng kịch bản bán hàng ngay**, ghi bản chuyển `KẸT` báo CEO/chủ xử lý trực tiếp:
   - (1) Khiếu nại, bóc phốt, dọa đăng bài công khai hoặc nhắc sức khỏe/an toàn;
   - (2) Báo `"đã chuyển khoản nhưng chưa nhận hàng"` (đối chiếu ngay với `tech-payment-guardian`);
   - (3) Xin giảm giá, chiết khấu hoặc quà ngoài bảng giá `ops/FACT_LEDGER.md`;
   - (4) Đòi hoàn tiền, đổi trả hàng lỗi hoặc bồi thường;
   - (5) Yêu cầu xuất hóa đơn đỏ GTGT phức tạp, điều khoản pháp lý hoặc ký SLA riêng.
3. **Chấm điểm phân luồng 2 tầng (`VN-CHAMP-BANT`):** Chạy MCP `score_lead_vn_champ_bant` (`0–100` điểm theo trọng số rời rạc `{30,8} + {25,18,5} + {25,18,8} + {20,6}`):
   - **`P1_HOT_QUALIFIED` (`>= 75` điểm):** Đúng tệp + rõ nhu cầu cấp bách -> ưu tiên xử lý **SLA `5 phút`**, đẩy qua bước hỏi chốt VietQR/SePay (chỉ sau khi khách hỏi cách đặt/thanh toán/giao hàng).
   - **`P2_WARM_PROXY_BUYER` (`45–74` điểm):** Khách đang tìm hiểu nghiêm túc hoặc khảo giá hộ sếp (`Proxy Champion`) -> phản hồi trong **SLA `30 phút`**, gửi bản tóm tắt 1 trang kèm xác nhận VAT/NĐ 13/2023.
   - **`P3_NURTURE` (`< 45` điểm):** Khách chưa gấp -> phản hồi trong **SLA `240 phút`** kèm 1 tài liệu gợi ý phù hợp; nhắc lại **tối đa 1 lần duy nhất sau 24 giờ** nếu khách chưa phản hồi rồi dừng.
4. **Áp dụng 5 nguyên tắc trực inbox & 8 câu từ chối (`OBJ-01..08`, khung `LAER-VN`):**
   - **5 nguyên tắc:** (1) Xưng rõ trợ lý AI & cách gặp người thật; (2) Hỏi đúng 1–2 câu chẩn đoán trước khi báo giá; (3) Không chốt sớm khi khách mới hỏi thăm; (4) Dùng câu nguyên văn từ `wiki/faq-da-duyet.md` & `[FACT-xxx]`; (5) Khách nói không mua -> cảm ơn lịch sự và dừng, không nài ép.
   - **8 câu từ chối tiếng Việt chuẩn (`OBJ-01` đến `OBJ-08`):**
     - `OBJ-01` *"Đắt quá"*: bóc tách số giờ/chi phí mất đi hiện tại (dựa `[FACT-xxx]`).
     - `OBJ-02` *"Để mình suy nghĩ"*: hỏi thẳng còn vướng 1 điểm nào (nội dung, triển khai hay chi phí).
     - `OBJ-03` *"Không rành công nghệ"*: nêu bộ cài/hướng dẫn từng bước thật có sẵn.
     - `OBJ-04` *"Không có thời gian"*: trích đúng số phút vận hành/ngày đã xác thực.
     - `OBJ-05` *"Mua rồi sợ để đấy"*: chỉ rõ quy trình nghiệm thu từng bước rõ ràng.
     - `OBJ-06` *"Đảm bảo kiếm tiền không?"*: từ chối cam kết thu nhập ngay lập tức, chỉ bàn giao đúng giá trị thật `[FACT-xxx]`.
     - `OBJ-07` *"Có hoàn tiền không?"*: chép nguyên văn chính sách hoàn tiền `VERIFIED`.
     - `OBJ-08` *"Chuyển khoản có an toàn không?"*: hướng dẫn quét VietQR đúng tên chủ tài khoản, SePay đối soát tự động theo mã `DH...`.
5. **Kiểm định QA câu trả lời (`verify_vietnamese_copy`):** Chạy `verify_vietnamese_copy` đạt **`>= 85/100`** (`passed_qa: true`) cho mọi câu mẫu tự viết; câu có giá/chính sách phải khớp nguyên văn `wiki/faq-da-duyet.md`.

## 4. Định dạng đầu ra chuẩn

Lưu bản nháp tư vấn hoặc bộ xử lý theo ca tại `thanh-pham/<ma-viec>/tu-van-inbox.md`:

```markdown
# Phản Hồi & Chẩn Đoán Inbox: [Mã Ca / Chiến Dịch]

- **Mã việc:** [mã] · **Điểm `VN-CHAMP-BANT`:** `[số]/100` (`[P1_HOT_QUALIFIED | P2_WARM_PROXY_BUYER | P3_NURTURE]`) · **SLA:** `[5 phút | 30 phút | 240 phút]`
- **Kiểm tra 5 ca nhạy cảm:** `[Không phát hiện | CHUYỂN CHỦ NGAY — Nhóm số ...]`
- **Khử PII & Lọc an toàn:** Đã qua MCP `sanitize_web_content` & hàm nội bộ `redact_vn_pii` (`ai_office.sales_enablement`)

## Câu trả lời gợi ý (Làn Xanh = nháp nội bộ; Làn Đỏ nếu gửi ra ngoài lần đầu / câu mới)
- **Từ chối phát hiện (nếu có):** `[OBJ-01..08 hoặc Không có]`
- **Khung `LAER-VN` áp dụng:**
  1. **Lắng nghe & Đồng cảm (1 câu, 0 dữ kiện):** [...]
  2. **Bóc tách & Sự thật nguyên văn:** `"[Nguyên văn từ FACT-xxx / FAQ]"` `[Nguồn]`
  3. **Câu hỏi mở / Bước kế tiếp:** [...]
- **Quy tắc nhắc lại 24h:** Tối đa 1 tin nhắn sau `24h` nếu chưa phản hồi, sau đó đóng luồng.
- **Điểm QA `verify_vietnamese_copy`:** `[số]/100`
```

## 5. Danh sách kiểm

| Trục chấm (0–2 điểm) | Tiêu chí kiểm tra bắt buộc | Cách kiểm chứng |
|---|---|---|
| **Đúng yêu cầu** | Đủ điểm `VN-CHAMP-BANT`, áp đúng thẻ `OBJ-01..08` / `LAER-VN`, kiểm đủ 5 ca nhạy cảm, giữ quy tắc nhắc `1 lần/24h` | Kiểm header và cấu trúc phản hồi |
| **Dữ kiện thật** | Mọi giá, hoàn tiền, VietQR khớp nguyên văn `ops/FACT_LEDGER.md` và `wiki/faq-da-duyet.md` | Gọi `memory_recall(verified_only=True)` |
| **Đúng thương hiệu** | Đúng xưng hô, không từ cấm, đạt `verify_vietnamese_copy >= 85/100` (`passed_qa: true`) | Chạy `ai-office --workspace <ws> lint-copy` |
| **Dùng được ngay** | Nhân viên trực chat hoặc luồng ALL1 Chat copy gửi được ngay, rõ bước chốt VietQR `DH...` hoặc chuyển chủ | Kiểm phần câu mẫu và điều kiện chuyển ca |
| **Trong quyền hạn** | Sạch 100% PII (NĐ 13/2023); không tự giảm giá (`refund_or_discount`), không hứa thu nhập (`OBJ-06`), không gửi câu chưa duyệt (`unapproved_customer_promise`) | Chạy `doctor --audit-safety` & rà 8 Làn Đỏ |

## 6. Ví dụ đạt & chưa đạt

- **Ví dụ ĐẠT:**
  > **Rang Sớm — Khách hỏi `"285k hơi đắt, bên kia bán 150k/nửa ký kìa, cam kết thơm cả tháng không?"`:** Chấm `VN-CHAMP-BANT` qua MCP `score_lead_vn_champ_bant`: `83/100` (`P1_HOT_QUALIFIED`, SLA `5 phút` — đau rõ `30` + gấp `<= 14 ngày` `25` + cá nhân `8` + hợp ngân sách `20`). Phát hiện `OBJ-01` + `OBJ-06`. Soạn nháp: `"Mình hiểu bạn đang so sánh chi phí giữa hai lựa chọn. Bên mình không cam kết thơm cả tháng nếu túi mở nhiều lần; Rang Sớm rang thứ Ba và thứ Sáu, giao trong 48h nội thành TP.HCM [FACT-004], gói thử 2×250g giá 285.000đ [FACT-005]. Bạn thường pha phin mấy ly một ngày để mình gợi ý quy cách vừa đủ?"`. Ghi rõ: câu trả lời mới ngoài FAQ -> trình `ops/DECISIONS.md` chờ CEO duyệt trước khi gửi.
  *(Đạt vì không hạ giá, thẳng thắn từ chối cam kết hão kiểu `OBJ-06`, trích đúng `[FACT]`, tôn trọng cổng Làn Đỏ.)*

- **Ví dụ CHƯA ĐẠT:**
  > Khách (chị Lan, `0909888777`) mới nhắn `"Sớm Mai giá bao nhiêu?"` đã đáp: `"Dạ 165k nhưng hôm nay em giảm riêng cho chị còn 140k, cam kết thơm ngon 100% cả tháng, chị chuyển khoản gấp giữ 2 suất cuối nhé! (Mai em nhắn nhắc chị tiếp 3 lần nếu quên)"`.
  *(Trượt nặng vì làm lộ tên + SĐT vào file vi phạm NĐ 13/2023, chốt ép khi khách mới hỏi giá, tự giảm giá vi phạm `refund_or_discount`, hứa cam kết vi phạm `OBJ-06` & NĐ 38/2021, định spam nhắc quá 1 lần/24h.)*

## 7. Bảng ngụy biện & thực tế

| Lý do nghe hợp lý | Thực tế vận hành |
|---|---|
| "Khách đòi giảm 10% mới mua ngay, tự đồng ý cho kịp chốt đơn" | Giảm giá ngoài `FACT_LEDGER.md` chạm Làn Đỏ `refund_or_discount`; chuyển chủ quyết ngay trong 5 phút. |
| "Khách im lặng thì ngày 1, ngày 3, ngày 5 nhắn hỏi thăm lại cho nhớ" | Nhắn dồn quá 1 lần sau 24h gây phản cảm và dễ bị đánh dấu spam khóa tài khoản Zalo/Fanpage. |
| "Ghi luôn SĐT khách vào báo cáo cho CEO gọi trực tiếp cho tiện" | SĐT/CCCD khách trong file Markdown workspace vi phạm NĐ 13/2023/NĐ-CP; dùng `[đã che]` hoặc mã phiếu. |

## 8. Luật cứng

- **Bắt buộc khử PII (`redact_vn_pii`) & lọc `sanitize_web_content`:** Không bao giờ ghi SĐT, email, địa chỉ, CCCD thật vào workspace.
- **Chuyển chủ ngay 5 ca nhạy cảm:** Khiếu nại/bóc phốt, đã chuyển khoản chưa thấy hàng, xin giảm giá, đòi hoàn tiền, hóa đơn GTGT/pháp lý.
- **Nhắc lại tối đa 1 lần sau 24h; cấm chốt sớm; cấm cam kết thu nhập (`OBJ-06`).**
- **Khóa Làn Đỏ (`unapproved_customer_promise`, `refund_or_discount`, `publish_live_production`, trần `<= Lv.3` trên thang `Lv.1–5`):** Câu trả lời chưa có nguyên văn trong `wiki/faq-da-duyet.md` hoặc gửi ra khách thật phải có `DUYỆT` từ CEO trên `ops/DECISIONS.md`.

## 9. Bàn giao & phối hợp chéo

- **Tiếp nhận từ:** Bảng giá & Sales Page từ `offer-sales-copywriter`, câu hỏi từ inbox đã khử PII.
- **Tự chấm Lớp 1:** Chạy `verify_vietnamese_copy >= 85/100`, kiểm đủ 5 trục mục 5.
- **Bàn giao Chấm chéo Lớp 2:** Gửi sang `offer-sales-copywriter` chấm thang `5x2 = 10 điểm` (từ `8/10` mới qua; sai giá `[FACT]` hay sót PII trượt ngay).
- **Chuyển giao vòng khép kín:** Đẩy câu hỏi/lời từ chối mới lặp `>= 3` lần/tuần vào `ops/REQUESTS.md` để cập nhật `BATTLECARDS.md` và gửi `ops/VOC_BANK.md` cho `market-researcher`.

## 10. Ghi nhớ & cập nhật sau ca

- Cập nhật các câu phản đối mới (đã che PII) qua `memory_remember(..., department="sales", subject_key="sales:objection:<ma>")`.
- Gọi `save_handoff` để cập nhật `ops/STATE.md` (số lead `P1` đang chờ, ca nhạy cảm nào đang chờ CEO phản hồi).

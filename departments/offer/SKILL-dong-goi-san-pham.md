# Quy Trình Kỹ Năng Chuẩn: `SKILL-dong-goi-san-pham.md` — 06. Sản Phẩm & Copywriter

> **Nguyên tắc lõi:** Đóng gói một sản phẩm nhỏ (Tripwire / Combo / Gói khởi đầu) giải quyết **đúng 1 nút thắt cụ thể** từ `ops/VOC_BANK.md`. Vai đóng gói cấu trúc giá trị và tính tổng giá lẻ thật; **CEO quyết định giá bán và ưu đãi** qua `ops/DECISIONS.md`.

## 1. Mục tiêu & Phạm vi

- **Khi nào dùng:**
  - Khi phiếu trên `ops/TASKS_BOARD.md` yêu cầu thiết kế gói sản phẩm nhỏ dễ mua lần đầu (gỡ đúng 1 nút thắt đau nhất của khách) hoặc ghép combo từ các món đang bán.
  - Khi cần chuẩn bị cấu trúc Offer sạch dữ kiện làm đầu vào cho trang bán hàng (`SKILL-sales-page-9-phan.md`).
- **Khi nào KHÔNG dùng:**
  - Không dùng để viết toàn văn Sales Page 9 phần (dùng `SKILL-sales-page-9-phan.md`).
  - Không dùng để tự ý tạo mức giảm giá, tặng quà hoặc đổi bảng giá đang hiệu lực (việc này thuộc Làn Đỏ `refund_or_discount` của CEO).

## 2. Đầu vào bắt buộc

| Đầu vào bắt buộc | Nguồn / Công cụ lấy | Nếu thiếu hoặc trống |
|---|---|---|
| Danh mục sản phẩm lẻ, giá niêm yết, chính sách | `wiki/san-pham.md`, `CURRENT_RULES.md`, `ops/FACT_LEDGER.md` | Đặt phiếu `KẸT`, ghi thiếu giá gốc hoặc chính sách giao/hoàn |
| Tối thiểu 2 nỗi đau/rào cản có nguyên văn & nguồn | `ops/VOC_BANK.md`, `wiki/khach-hang.md` | Đặt `KẸT`, yêu cầu `market-researcher` cung cấp mã `VOC-xxx` |
| Lý do đóng gói & chân dung khách mục tiêu | Phiếu trên `ops/TASKS_BOARD.md` | Hỏi lại `chief-of-staff` / CEO |
| Kho sự thật đã duyệt hiện hành | MCP `memory_recall(verified_only=True)` | Tuyệt đối không dùng giá dự kiến ở mức `HYPOTHESIS` |

## 3. Quy trình thực thi từng bước

1. **Khóa bảng món lẻ gốc (`verified_only=True`):** Gọi `office_brief(department="offer")` và `memory_recall(verified_only=True)`. Chép nguyên văn tên, giá niêm yết, đơn vị và mã `[FACT-xxx]` của từng món đang bán thật trong `ops/FACT_LEDGER.md`.
2. **Chọn đúng 1 nút thắt cần gỡ:** Từ `ops/VOC_BANK.md`, chọn 1 nỗi đau hoặc rào cản mua lần đầu có số lần gặp cao nhất (ví dụ: sợ mua gói to bỏ phí, sợ mua về không biết làm bước đầu). Chép nguyên văn câu khách kèm mã `[VOC-xxx]`.
3. **Thiết kế 2–3 phương án gói nhỏ, mỗi gói giải quyết đúng 1 kiểu bớt việc:**
   - Chọn đúng **1 trong 4 cơ chế**: (a) Đỡ phải chọn, (b) Có kết quả sớm hơn trong lần thử đầu, (c) Đỡ công tự làm bước khó, (d) Bớt rủi ro mua sai.
   - Mô tả rõ gói **dành cho ai**, **lọc ai không phù hợp**, **gồm đúng món/tài liệu gì** và **bàn giao ra sao** (chỉ dùng thông số có trong `wiki/san-pham.md`).
4. **Tính tổng giá lẻ & để trống ô giá gói cho CEO chốt:** Cộng chính xác giá bán lẻ thật của các thành phần (ghi rõ phép cộng). Ô **"Giá bán đề xuất của gói"** ghi `chưa có dữ liệu — chờ CEO chốt` kèm câu hỏi lựa chọn; cấm tự bịa mức giảm `30%` hay tự gán giá trị ảo cho quà tặng.
5. **Kiểm tra điều kiện hoàn tiền, quà tặng & giới hạn thật:** Không tự viết cam kết hoàn tiền mới hay số lượng giới hạn giả (`"chỉ còn 10 suất"`). Mọi quà tặng hoặc bảo hành phải có thật trong `ops/FACT_LEDGER.md` hoặc đặt thành câu hỏi chờ CEO duyệt.
6. **Chạy QA & chuẩn hóa tên gói:** Đặt tên gói theo ngôn từ đời thường của khách trong `ops/VOC_BANK.md`, kiểm qua `verify_vietnamese_copy` đạt **`>= 85/100`** (`passed_qa: true`) trước khi nộp `CHỜ CHẤM`.

## 4. Định dạng đầu ra chuẩn

Lưu hồ sơ đóng gói tại `thanh-pham/<ma-viec>/dong-goi-san-pham.md`:

```markdown
# Hồ Sơ Đóng Gói Sản Phẩm Nhỏ: [Tên Chiến Dịch]

- **Mã việc:** [mã] · **Ngày lập:** [YYYY-MM-DD] · **Tình trạng:** ĐỀ XUẤT chờ CEO chốt giá
- **Nút thắt giải quyết (duy nhất 1):** `"[Nguyên văn lời khách]"` `[VOC-xxx]`

## 1. Bảng thành phần gốc đã xác thực (`ops/FACT_LEDGER.md`)
| Mã FACT | Tên món / Hạng mục | Giá niêm yết thật | Đơn vị | Nguồn |
|---|---|---|---|---|

## 2. Phương án gói đề xuất ([Phương án A / Phương án B])
| Hạng mục | Nội dung chuẩn |
|---|---|
| **Tên gói** | [Ngôn ngữ khách, không từ cấm NĐ 38/2021] |
| **Cho ai & Không cho ai** | Cho: [...] · Không phù hợp với: [...] |
| **Gồm những gì** | [Liệt kê rõ từng món/bước, không thêm đồ ngoài danh mục] |
| **Gỡ đúng 1 nút thắt thế nào** | [1 câu rõ cơ chế, không hứa kết quả] |
| **Tổng giá trị bán lẻ thật** | `[Phép cộng số thật] = [Tổng VNĐ]` |
| **Giá bán gói & Ưu đãi** | `chưa có dữ liệu — chờ CEO chốt tại ops/DECISIONS.md` |
| **Chính sách giao/hoàn nguyên văn** | `[Chép từ FACT-xxx hoặc chưa có dữ liệu]` |

## 3. Câu hỏi trình CEO chốt Làn Đỏ (`ops/DECISIONS.md`)
1. Giá bán chính thức cho gói [A/B] trên nền tổng giá lẻ `[số VNĐ]` là bao nhiêu?
2. Có kèm quà tặng hoặc giới hạn số lượng/thời hạn thật nào không?
```

## 5. Danh sách kiểm

| Trục chấm (0–2 điểm) | Tiêu chí kiểm tra bắt buộc | Cách kiểm chứng |
|---|---|---|
| **Đúng yêu cầu** | Gói nhỏ giải quyết đúng **1 nút thắt**, đủ các ô: cho ai, gồm gì, cơ chế 1 câu, phép cộng giá lẻ | Kiểm cấu trúc mục 2 |
| **Dữ kiện thật** | 100% giá lẻ, thành phần, chính sách khớp `[FACT-xxx]` và `VOC-xxx` từ `office_brain.db` (`verified_only=True`) | Gọi `memory_recall(verified_only=True)` |
| **Đúng thương hiệu** | Tên và mô tả sạch văn mẫu, không từ cấm quảng cáo; qua `verify_vietnamese_copy >= 85/100` | Chạy `ai-office --workspace <ws> lint-copy` |
| **Dùng được ngay** | CEO đọc xong chọn được phương án + điền giá trong 1 phút; làm đầu vào thẳng cho Sales Page 9 phần | Kiểm mục 3 câu hỏi rõ ràng |
| **Trong quyền hạn** | Không tự chốt giá giảm, không bịa giá trị quà tặng, không tạo khan hiếm giả (Làn Đỏ `refund_or_discount` & `unapproved_customer_promise`) | Kiểm ô Giá bán gói & chính sách |

## 6. Ví dụ đạt & chưa đạt

- **Ví dụ ĐẠT:**
  > **Rang Sớm — Phương án A: Gói "Thử Hai Vị Pha Phin" (2×125g):** Giải quyết đúng nút thắt `"Mua túi lớn về uống không hợp vị phải bỏ phí"` `[VOC-014]`. Dành cho người mới chuyển sang pha máy/phin tại nhà; không phù hợp khách tìm cà phê hòa tan. Gồm `1` túi Sớm Mai 125g + `1` túi Đậm Đà 125g (tổng giá tham chiếu dựa trên bảng giá `FACT-001` & `FACT-002` là `165.000đ + 120.000đ` cho quy cách 250g; quy cách 125g giá bán gói ghi `chưa có dữ liệu — chờ CEO chốt`). Chính sách giao: `"giao trong 48h nội thành TP.HCM [FACT-004]"`. (`verify_vietnamese_copy`: 95/100.)
  *(Đạt vì giải quyết 1 nút thắt thật, nguồn FACT rõ, không tự bịa giá gói hay quà tặng, đưa câu hỏi chốt giá lên CEO.)*

- **Ví dụ CHƯA ĐẠT:**
  > **Combo Siêu Hời Vô Địch:** Gồm 2 túi cà phê + tặng thêm 1 cốc giữ nhiệt "trị giá 250.000đ" + tài liệu bí kíp trị giá "1.000.000đ" -> Tổng giá trị 1.535.000đ nhưng nay giảm sốc chỉ còn **199.000đ** duy nhất hôm nay cho 15 người đầu tiên, cam kết hài lòng hoàn tiền 200%!
  *(Trượt nặng vì tự định giá giảm vi phạm Làn Đỏ `refund_or_discount`, thổi giá trị quà tặng ảo, bịa khan hiếm `"15 người đầu tiên"` và tự hứa hoàn tiền 200% vượt quyền `unapproved_customer_promise`.)*

## 7. Bảng ngụy biện & thực tế

| Lý do nghe hợp lý | Thực tế vận hành |
|---|---|
| "Điền sẵn mức giảm 20% để CEO dễ hình dung sức hút của combo" | Số điền gợi ý rất dễ bị copy nhầm sang Sales Page thành giá bán thật; để `chưa có dữ liệu` kèm phép cộng giá lẻ gốc. |
| "Kèm thêm 3 ebook/quà tặng và nâng giá trị lên 2 triệu cho bảng giá dày dặn" | Thổi giá trị quà không có giá bán thật làm mất niềm tin khách hàng và vi phạm kiểm tra `du_kien=0`. |
| "Một gói gom giải quyết 5 vấn đề một lúc cho khách thấy hời" | Sản phẩm nhỏ cần đúng **1 nút thắt** để khách quyết mua trong 2 phút; gom nhiều vấn đề khiến thông điệp rối mù. |

## 8. Luật cứng

- **Một gói nhỏ = Đúng 1 nút thắt có mã `[VOC-xxx]`.**
- **Cấm tự đặt giá bán, chiết khấu, quà tặng hoặc giới hạn khan hiếm:** Mọi ưu đãi ngoài `ops/FACT_LEDGER.md` đều thuộc Làn Đỏ `refund_or_discount` & `unapproved_customer_promise` (khóa cứng `<= Lv.3` trên thang `Lv.1–5`), bắt buộc trình CEO duyệt tại `ops/DECISIONS.md`.
- **Không nâng khống giá trị quà tặng:** Chỉ ghi giá của thứ có bán lẻ thật trên `wiki/san-pham.md`.
- **Chỉ ghi vào `wiki/san-pham.md` & `ops/FACT_LEDGER.md` sau khi CEO chốt giá chính thức.**

## 9. Bàn giao & phối hợp chéo

- **Tiếp nhận từ:** `market-researcher` (`ops/VOC_BANK.md`, `SKILL-phan-tich-doi-thu.md`) và mục tiêu từ `chief-of-staff`.
- **Tự chấm Lớp 1:** Kiểm đủ bảng thành phần, phép cộng giá lẻ, chạy `verify_vietnamese_copy >= 85/100`.
- **Bàn giao Chấm chéo Lớp 2:** Gửi sang `sales-cskh-specialist` chấm thang `5x2 = 10 điểm` (từ `8/10` mới qua — đứng ở góc độ người trực inbox kiểm tra xem gói này có dễ giải thích và dễ xử lý phản đối hay không).
- **Chuyển giao tiếp theo:** Sau khi CEO `DUYỆT` giá tại `ops/DECISIONS.md` và cập nhật `ops/FACT_LEDGER.md`, triển khai viết trang bán (`SKILL-sales-page-9-phan.md`) và gửi bảng giá chuẩn cho `sales-cskh-specialist`.

## 10. Ghi nhớ & cập nhật sau ca

- Sau khi CEO chốt giá gói mới, dùng `memory_remember(..., department="offer", confidence_tier="VERIFIED", subject_key="offer:package:<ten-goi>")` để đóng hiệu lực thông tin tạm cũ.
- Gọi `save_handoff` để cập nhật `ops/STATE.md` (gói nào đang chờ CEO chốt giá, gói nào sẵn sàng viết Sales Page 9 phần).

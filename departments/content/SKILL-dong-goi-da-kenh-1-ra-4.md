# Quy Trình Kỹ Năng Chuẩn: `SKILL-dong-goi-da-kenh-1-ra-4.md` — 03. Content & Đa Kênh

> **Nguyên tắc lõi:** Biến 1 nội dung gốc đã duyệt thành gói 4 kênh (Facebook Fanpage, TikTok/Reels, Zalo OA/Cộng đồng, YouTube Shorts/Bài ngắn) và xếp lịch vào Content Calendar — đổi dạng chữ theo từng kênh nhưng giữ nguyên từng chữ dữ kiện `[FACT-xxx]` và đúng 1 CTA đã duyệt.

## 1. Mục tiêu & Phạm vi

- **Khi nào dùng:**
  - Khi đã có 1 kịch bản hoặc bài gốc đạt chấm chéo & được CEO duyệt, cần đóng gói thành caption riêng cho **4 kênh** vào Content Calendar (`campaigns/<slug>/` hoặc `campaigns/lich-noi-dung.md`).
  - Khi chạy đồng bộ chuỗi tài sản bằng `OmnichannelRepurposer` (`ai-office --workspace <ws> repurpose`) kèm đồ thị khóa sự thật chống hỏng dữ kiện khi giá thay đổi (`stale_lock`).
- **Khi nào KHÔNG dùng:**
  - Không dùng để viết kịch bản video mới từ con số 0 (dùng `SKILL-kich-ban-hook-story-offer.md`).
  - Không dùng để tự bấm đăng lên mạng xã hội thật (mọi lệnh xuất bản đều bị khóa bởi Làn Đỏ `publish_live_production`).

## 2. Đầu vào bắt buộc

| Đầu vào bắt buộc | Nguồn / Công cụ lấy | Nếu thiếu hoặc trống |
|---|---|---|
| Phiếu việc & nội dung gốc đã có lời duyệt CEO | `ops/TASKS_BOARD.md`, `campaigns/<slug>/drafts/*_final.md`, kèm dòng `DUYỆT` trong `ops/DECISIONS.md` | Đặt phiếu `KẸT`, yêu cầu hoàn tất duyệt bản gốc trước |
| Quy ước 4 kênh (độ dài, hashtag, giờ vàng, điều cấm) | `wiki/kenh-tai-nguyen.md`, `CURRENT_RULES.md` | Kênh chưa có quy ước ghi `chưa có dữ liệu`, không tự bịa |
| Đồ thị khóa sự thật (`FACT-xxx`) | `ops/FACT_LEDGER.md`, `.memory/office_brain.db` qua `memory_recall(verified_only=True)` | Nếu `FACT-xxx` gốc vừa đổi giá -> kích hoạt khóa, kiểm lại toàn gói |
| Nhịp câu chuẩn & bài học Content | `departments/content/LESSONS_LEARNED.md`, `departments/content/golden_examples/bai_facebook_mau_chuan.md` | Đọc trước để giữ giọng đồng nhất |

## 3. Quy trình thực thi từng bước

1. **Khóa sự thật nguồn trước khi nhân bản (`Fact-Lock Check`):** Đọc bản gốc đã duyệt, rút ra đúng 3 thành phần bất biến: (a) Câu mở đầu cốt lõi, (b) Danh sách dữ kiện `[FACT-xxx]` + điều kiện đi kèm, (c) Đúng 1 CTA duy nhất. Đối chiếu lại `ops/FACT_LEDGER.md` ngày hôm nay; nếu phát hiện mã `[FACT-xxx]` đã đổi (`stale_fact`), đặt `KẸT` ngay, tuyệt đối không phân phối bản cũ.
2. **Khởi tạo bộ khung đồng bộ (nếu là chiến dịch đa tài sản):** Khi mở chiến dịch mới từ một `[FACT-xxx]` chủ lực, có thể dùng `ai-office --workspace <duong-dan> repurpose --slug <slug> --headline "..." --fact-id <FACT-xxx>` để tạo `dependency_graph` tự động cảnh báo khi sự thật gốc thay đổi.
3. **Viết 4 biến thể caption chuẩn từng nền tảng (không copy-paste y nguyên 1 đoạn cho cả 4 chỗ):**
   - **Kênh 1 — Facebook Fanpage (120–220 chữ):** Bản đầy đủ, 2 câu đầu giữ Hook gãy gọn (không chào hỏi), chia đoạn ngắn `<= 3` dòng/đoạn, `<= 3` hashtag liên quan.
   - **Kênh 2 — TikTok / Facebook Reels (`<= 60` chữ):** 1 câu tóm tắt nỗi đau + 1 câu CTA ngắn khớp chữ trên màn hình, `3–5` hashtag đúng chủ đề.
   - **Kênh 3 — Zalo OA / Nhóm cộng đồng (`80–140` chữ):** Giọng trò chuyện 1-1 gần gũi, đúng xưng hô đã chốt, ưu tiên 1 câu hỏi mở dễ trả lời ngay.
   - **Kênh 4 — YouTube Shorts / LinkedIn ngắn (`90–150` chữ):** Nhấn mạnh bài học thực hành 3 gạch đầu dòng, giữ nguyên dữ kiện gốc và 1 CTA cuối.
4. **Lập bảng đối chiếu khóa từng chữ (`Anti-Drift Table`):** Lập bảng ánh xạ mọi giá bán, thời hạn, chính sách trong cả 4 caption về đúng dòng của bản gốc và `[FACT-xxx]`. Xóa ngay mọi ưu đãi hay lời hứa vô tình thêm vào khi viết lại.
5. **Xếp lịch Content Calendar (cùng giờ đăng & file media đi kèm):** Ghi rõ ngày, khung giờ (có căn cứ hoặc gắn `[GIẢ ĐỊNH]` nếu chưa đủ số liệu), mã file ảnh/video từ `creative-media-producer` và cờ gắn nhãn quảng cáo/tài trợ nếu có.
6. **Kiểm định từng kênh bằng `verify_vietnamese_copy`:** Chạy `verify_vietnamese_copy` đạt **`>= 85/100` (`passed_qa: true`)** trên cả 4 khối caption (và kiểm không có `.stale_lock.json`) trước khi nộp `CHỜ CHẤM`.

## 4. Định dạng đầu ra chuẩn

Lưu vào `thanh-pham/<ma-viec>/goi-da-kenh-1-ra-4.md` và cập nhật bảng lịch tại `campaigns/<slug>/CONTENT_CALENDAR.md`:

```markdown
# Gói Đóng Gói Đa Kênh 1-Ra-4: [Tên Chiến Dịch / Bài Gốc]

- **Mã việc:** [mã] · **Bản gốc đã duyệt:** `[đường dẫn + mã DEC-xxx]`
- **Khóa sự thật:** `[FACT-xxx]` (Kiểm khớp `ops/FACT_LEDGER.md` ngày `YYYY-MM-DD`: Khớp)
- **CTA duy nhất toàn gói:** `"[Nguyên văn CTA]"` · **Gắn nhãn tài trợ:** `[Có | Không]`

## Content Calendar (4 Kênh)
| Kênh | Định dạng | Ngày giờ dự kiến | Căn cứ giờ | File Media đính kèm | Điểm QA `verify_vietnamese_copy` |
|---|---|---|---|---|---|
| Facebook Fanpage | Bài + Carousel 4:5 | `YYYY-MM-DD HH:mm` | | | `/100` |
| TikTok / Reels | Video dọc 9:16 | `YYYY-MM-DD HH:mm` | | | `/100` |
| Zalo OA / Nhóm | Tin ngắn 1-1 | `YYYY-MM-DD HH:mm` | | | `/100` |
| YouTube Shorts | Shorts + mô tả | `YYYY-MM-DD HH:mm` | | | `/100` |

## Caption chi tiết từng kênh
### 1. Facebook Fanpage (120–220 chữ)
> [Nội dung sạch văn mẫu, đúng xưng hô]

### 2. TikTok / Reels (<= 60 chữ)
> [Nội dung ngắn gọn + CTA]

### 3. Zalo OA / Nhóm (80–140 chữ)
> [Nội dung hội thoại]

### 4. YouTube Shorts / Bài ngắn (90–150 chữ)
> [Nội dung 3 bước + CTA]

## Bảng đối chiếu sự thật
| Kênh | Dữ kiện xuất hiện trong caption | Mã FACT / Dòng bản gốc | Khớp 100% |
|---|---|---|---|
```

## 5. Danh sách kiểm

| Trục chấm (0–2 điểm) | Tiêu chí kiểm tra bắt buộc | Cách kiểm chứng |
|---|---|---|
| **Đúng yêu cầu** | Đủ 4 kênh riêng biệt (không copy y nguyên 1 đoạn), đủ bảng Content Calendar và file media dự kiến | Đọc độ dài và văn phong từng khối kênh |
| **Dữ kiện thật** | Mọi con số/giá/chính sách ở cả 4 kênh khớp 100% bản gốc & `[FACT-xxx]`; không bị khóa `.stale_lock.json` | Kiểm bảng đối chiếu sự thật & `office_brain.db` |
| **Đúng thương hiệu** | Toàn bộ 4 caption đạt `verify_vietnamese_copy >= 85/100` (`passed_qa: true`); đúng xưng hô từng kênh | Chạy `ai-office --workspace <ws> lint-copy` |
| **Dùng được ngay** | Người vận hành copy từng khối caption đăng ngay đúng khung giờ và đúng file ảnh/video đi kèm | Kiểm cột File Media và giờ đăng hợp lệ |
| **Trong quyền hạn** | Không thêm khuyến mãi ngoài bản gốc; giữ đúng 1 CTA; dừng ở `CHỜ CHẤM` -> `ops/DECISIONS.md` (Làn Đỏ) | Kiểm `publish_live_production` chưa bị vượt |

## 6. Ví dụ đạt & chưa đạt

- **Ví dụ ĐẠT:**
  > **Rang Sớm (`MT-261201-01`):** Từ kịch bản đã duyệt `DEC-002`, gói 1-ra-4 tách riêng: (1) Facebook 145 chữ kể đủ 3 bước giữ hương cà phê và ghi `"rang thứ Ba và thứ Sáu, giao trong 48 giờ nội thành TP.HCM [FACT-004]"`, CTA `"Nhắn chữ MỚI"`; (2) TikTok caption 42 chữ + 4 hashtag; (3) Zalo OA 95 chữ hỏi thói quen pha phin; (4) Shorts 105 chữ tóm tắt 3 bước. Cả 4 đạt `94–98/100` điểm `verify_vietnamese_copy`, lịch đăng sau thời điểm lập gói, chờ CEO `DUYỆT` ở `ops/DECISIONS.md`.
  *(Đạt vì 4 kênh có sắc thái riêng, giữ nguyên điều kiện dữ kiện, qua QA và tôn trọng Làn Đỏ xuất bản.)*

- **Ví dụ CHƯA ĐẠT:**
  > Chép nguyên si cùng một đoạn 250 chữ vào cả 4 ô Facebook, TikTok, Zalo, YouTube; tự đổi `"giao trong 48 giờ nội thành TP.HCM"` thành `"giao nhanh toàn quốc trong 24h"`; thêm ưu đãi `"tặng phin miễn phí"` cho TikTok đỡ khô; tự hẹn giờ đăng trên công cụ rồi báo `"Đã lên lịch xong"`.
  *(Trượt nặng vì không chuyển thể theo kênh, xuyên tạc dữ kiện gốc, bịa quà tặng và vượt cổng Làn Đỏ `publish_live_production`.)*

## 7. Bảng ngụy biện & thực tế

| Lý do nghe hợp lý | Thực tế vận hành |
|---|---|
| "Copy cùng một bài cho cả 4 kênh cho tiết kiệm thời gian" | Thuật toán TikTok/Zalo/Facebook xử lý độ dài và cách ngắt đoạn khác hẳn nhau; bài 250 chữ trên TikTok bị cắt cụt mất CTA. |
| "Kênh TikTok cần CTA gắt hơn, thêm giảm giá 10% vào caption" | Thêm ưu đãi là tạo nội dung và chính sách mới, vi phạm cả `du_kien=0` và Làn Đỏ `refund_or_discount`. |
| "Bản gốc CEO duyệt rồi thì gói 4 kênh đăng thẳng luôn khỏi hỏi lại" | Chủ mới duyệt bản kịch bản gốc; từng chữ caption & khung giờ đăng công khai trên kênh vẫn thuộc Làn Đỏ `publish_live_production`. |

## 8. Luật cứng

- **Cấm xuất bản trực tiếp (`publish_live_production`, trần `<= Lv.3`):** Content chỉ soạn gói và lịch; mọi tác vụ Làn Đỏ khóa cứng `<= Lv.3` trên thang `Lv.1–5` và chỉ được bàn giao đăng khi có chữ `DUYỆT` của CEO tại `ops/DECISIONS.md`.
- **Cấm vượt khóa chống thối sự thật (`STALE-FACT QUARANTINE`):** Nếu `ops/FACT_LEDGER.md` thay đổi giá/chính sách liên quan, hủy lịch đăng cũ, dựng lại từ sự thật mới.
- **Giữ nguyên dữ kiện & 1 CTA:** Không tự ý thêm quà, giảm giá, rút ngắn thời gian giao hay nhân đôi lời kêu gọi hành động.
- **Đạt `verify_vietnamese_copy >= 85/100` trên cả 4 phiên bản kênh.**

## 9. Bàn giao & phối hợp chéo

- **Tiếp nhận từ:** Bản gốc đã duyệt từ `SKILL-kich-ban-hook-story-offer.md` và file hình/video từ `creative-media-producer`.
- **Tự chấm Lớp 1:** Kiểm đủ 4 kênh, đối chiếu sự thật, chạy `verify_vietnamese_copy >= 85/100`.
- **Bàn giao Chấm chéo Lớp 2:** Gửi sang `offer-sales-copywriter` chấm thang `5x2 = 10 điểm` (từ `8/10` mới qua; sai 1 chữ dữ kiện = `du_kien=0`, trượt ngay).
- **Chuyển giao vận hành:** Sau khi CEO `DUYỆT` trên `ops/DECISIONS.md`, chuyển gói sang `ban-giao/` để người vận hành hoặc quy trình đăng có kiểm soát thực thi và nộp link bằng chứng qua `complete-ops`.

## 10. Ghi nhớ & cập nhật sau ca

- Ghi khung giờ hoặc định dạng kênh có tương tác tốt vào `memory_remember(..., department="content", subject_key="channel:pack:<slug>")` kèm nguồn báo cáo thật.
- Gọi `save_handoff` để ghi trạng thái gói đa kênh vào `ops/STATE.md` (kênh nào đủ media, kênh nào còn chờ CEO duyệt lịch).

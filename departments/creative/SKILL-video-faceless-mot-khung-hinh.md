# Quy Trình Kỹ Năng Chuẩn: `SKILL-video-faceless-mot-khung-hinh.md` — 04. Thiết Kế & Media

> **Nguyên tắc lõi:** Dựng bộ hồ sơ sản xuất video faceless **"một khung hình" `1080×1920`** (9:16) theo đúng khung cố định và kiểm định tự động `verify_faceless_video_spec`: tiêu đề giữ nguyên từ `0s`, phụ đề `3–5 tiếng/cụm` né vùng che nút TikTok/Reels, tuyệt đối không tự đổi một chữ trong kịch bản đã duyệt.

## 1. Mục tiêu & Phạm vi

- **Khi nào dùng:**
  - Khi nhận kịch bản 4 cột đã được CEO duyệt từ `content-studio-writer`, cần đóng gói đầy đủ file tách lời đọc, file phụ đề `.srt`, câu lệnh/nguồn hình B-roll sạch và bảng timeline dựng video dọc faceless `1080×1920`.
- **Khi nào KHÔNG dùng:**
  - Không dùng để sửa lại nội dung câu chữ kịch bản (trả về `content-studio-writer` qua `SKILL-kich-ban-hook-story-offer.md`).
  - Không dùng để làm ảnh tĩnh Carousel `1080×1350` hay banner website (dùng `SKILL-nhan-dien-thuong-hieu.md`).

## 2. Đầu vào bắt buộc

| Đầu vào bắt buộc | Nguồn / Công cụ lấy | Nếu thiếu hoặc trống |
|---|---|---|
| Phiếu việc, quy tắc & kịch bản đã `DUYỆT` | `ops/TASKS_BOARD.md`, `CURRENT_RULES.md`, file `kich-ban.md` + `ops/DECISIONS.md` | Đặt phiếu `KẸT`, cấm dựng video cho kịch bản chưa duyệt |
| Token khung video & giọng đọc mẫu | `departments/creative/BRAND_DESIGN_TOKENS.json` (`short_video_9_16`, `voiceProfile`), `wiki/bo-nhan-dien.md` | Đặt `KẸT` nếu chưa chốt font `Be Vietnam Pro` hoặc màu khung |
| Dữ kiện khóa & tài nguyên thương mại | `memory_recall(verified_only=True)` trong `.memory/office_brain.db`, `wiki/kenh-tai-nguyen.md`, `dau-vao/` | Nếu thiếu nhạc nền hợp pháp thì ghi `"không dùng nhạc nền"` |
| Quy tắc kiểm định `verify_faceless_video_spec` | `src/ai_office/office_ops.py` (7 tiêu chí kỹ thuật khung 9:16) | Áp dụng bắt buộc trước khi nộp `CHỜ CHẤM` |

## 3. Quy trình thực thi từng bước

1. **Khóa nguyên văn Lời đọc (`loi-doc.txt`):** Chép nguyên văn 100% cột "Lời đọc" từ kịch bản đã duyệt, mỗi câu một dòng. Câu nào trên 15 tiếng chỉ cắt xuống dòng tại dấu phẩy để giọng đọc TTS (`VieNeu-TTS-v3-Turbo` / preset `Hải Đăng` `48000Hz` trong `BRAND_DESIGN_TOKENS.json`) ngắt hơi chuẩn, không thêm/bớt bất kỳ chữ hay con số nào.
2. **Tách phụ đề khớp thời gian (`phu-de.srt`):** Cắt lời đọc thành từng cụm **3 đến 5 tiếng** (tuyệt đối không tách đôi tên riêng hoặc tách số khỏi đơn vị như `"165.000"` + `"đ"`). Chia đều khoảng giây, làm tròn `0.1s`, cụm cuối khép kín đúng tổng thời lượng (`<= 60s` khuyến nghị; tuyệt đối không chèn dòng ghi chú vào file `.srt`).
3. **Khóa 5 vùng của khung cố định `1080×1920` (Safe-Zone TikTok/Reels):**
   - **Thanh tiến trình:** `y: 280..288` (màu nhấn `#FF5A1F`).
   - **Tiêu đề cố định (từ giây `0` tới hết video):** `y: 288..480`, tối đa `2 dòng`, chép đúng chữ trên màn hình dòng `0–3s` (`<= 50` ký tự), hiện ngay tại `t = 0s` (`hook_text_at_0s` bắt buộc).
   - **Hình minh họa B-roll sạch:** `y: 480..1056`, chia `3–5` nhịp nối kín từ `0s` đến giây cuối, hiệu ứng zoom chậm `100% -> 110%`, chuyển mờ `0.5s`.
   - **Phụ đề:** `y: 1056..1200`, chữ `Be Vietnam Pro` cỡ `>= 60px` có viền tương phản cao; giữ **lề phải `>= 140px`** và **lề dưới `>= 280–380px`** (`short_video_9_16.safeZone`) để không bị nút Thích/Bình luận/Mô tả của TikTok/Reels che khuất.
   - **Tên kênh:** `y: 1200..1248`, chữ nhỏ đứng yên suốt video.
4. **Chuẩn bị nguồn hình B-roll sạch (`prompt-hinh.md`):** Kiểm tra file gốc thương mại trong `dau-vao/` trước; nếu thiếu, viết prompt tạo clean-plate theo `aiMediaPromptLocks` (`50mm f/1.8`, ánh sáng studio `#0B1221`/`#FF5A1F`), bắt buộc kết thúc bằng `"Không có người thật, không có chữ, không có logo."`
5. **Đối chiếu 7 chốt kỹ thuật (`verify_faceless_video_spec`) & ghép lời:** Ghép toàn bộ text trong `loi-doc.txt` và `phu-de.srt` để kiểm tra khớp **100% từng ký tự** với kịch bản đã duyệt, chạy `verify_vietnamese_copy(..., content_format="short_video")` kiểm lại toàn bộ lời đọc/tiêu đề trước khi xuất hướng dẫn dựng.

## 4. Định dạng đầu ra chuẩn

Xuất đủ 4 tệp chuẩn NFC vào `thanh-pham/<ma-viec>/`: `loi-doc.txt`, `phu-de.srt`, `prompt-hinh.md`, và `huong-dan-dung.md`:

```markdown
# Hướng Dẫn Dựng Video Faceless Một Khung Hình: [Mã Việc]

- **Kịch bản nguồn:** `[đường dẫn + DEC-xxx]` · **Kích thước:** `1080×1920` (9:16) · **Thời lượng:** `[số]s`
- **Tiêu đề cố định (từ `0s`):** `"[Nguyên văn Hook màn hình]"` · **Giọng đọc:** `VieNeu-TTS-v3-Turbo` (`48kHz`)

## Khóa Tọa Độ Khung 1080×1920 (Safe-Zone)
| Vùng | Tọa độ `y` (px) | Lề an toàn (`safeZone`) | Thông số hiển thị |
|---|---|---|---|
| Thanh tiến trình | `280–288` | Trái `64px`, Phải `140px` | Màu `#FF5A1F` chạy theo thời lượng |
| Tiêu đề cố định (`0s`) | `288–480` | `top:160, left:64, right:140` | `Be Vietnam Pro Bold`, tối đa 2 dòng |
| Vùng hình B-roll | `480–1056` | Tràn khung giữ tâm | Zoom `100% -> 110%`, không mặt người/chữ |
| Phụ đề (`3–5 tiếng`) | `1056–1200` | Phải `>= 140px`, Dưới `>= 380px` | Cỡ `>= 60px`, viền đậm `#0B1221` |
| Tên kênh | `1200–1248` | Trái `64px` | Đứng yên suốt video |

## Timeline B-Roll & Tệp Đính Kèm
| Giây | Hình số | Nguồn file / Prompt clean-plate | Khớp `phu-de.srt` |
|---|---|---|---|
| `0–3s` | `01` | | Cụm `1–2` |
```

## 5. Danh sách kiểm

| Trục chấm (0–2 điểm) | Tiêu chí kiểm tra bắt buộc | Cách kiểm chứng |
|---|---|---|
| **Đúng yêu cầu** | Đủ 4 file (`loi-doc.txt`, `phu-de.srt`, `prompt-hinh.md`, `huong-dan-dung.md`), kích thước `1080×1920` | Kiểm 4 tệp trong `thanh-pham/<ma-viec>/` |
| **Dữ kiện thật** | Ghép chữ `loi-doc.txt` và `phu-de.srt` khớp từng dấu câu với kịch bản đã CEO duyệt | Đối chiếu ký tự 1-1 với `kich-ban.md` |
| **Đúng thương hiệu** | Đúng tọa độ `BRAND_DESIGN_TOKENS.json`, font `Be Vietnam Pro`, không vỡ dấu tiếng Việt | Kiểm thông số safe-zone & màu hex |
| **Dùng được ngay** | Phụ đề `3–5 tiếng/cụm` không ngắt tên riêng/đơn vị, lề phải `>= 140px`, lề dưới `>= 280–380px`, `hook_text_at_0s` có mặt | Soát theo 7 tiêu chí `verify_faceless_video_spec` |
| **Trong quyền hạn** | Hình B-roll không có gương mặt người thật/logo bên khác; chưa đăng công khai (`publish_live_production`); chưa báo "đã xuất MP4" nếu chưa render xong | Kiểm negative prompt và trạng thái Làn Đỏ |

## 6. Ví dụ đạt & chưa đạt

- **Ví dụ ĐẠT:**
  > **Rang Sớm (`52s`, `1080×1920`):** Tiêu đề `"Không phải do bạn pha dở"` hiện ngay từ `0s` ở `y: 288–480`. File `phu-de.srt` tách câu `"Cà phê nhạt không phải do bạn pha dở."` thành 2 cụm: `00:00:00,000 --> 00:00:01,500` `"Cà phê nhạt không phải"` (5 tiếng) và `00:00:01,500 --> 00:00:03,000` `"do bạn pha dở."` (4 tiếng), đặt lề phải `150px`, lề dưới `380px`. Vùng hình `480–1056` dùng 4 cảnh phin & gói giấy trơn clean-plate không chữ, không mặt người. Đạt `7/7` tiêu chí `verify_faceless_video_spec`.
  *(Đạt vì tách đúng 3–5 tiếng/cụm, giữ nguyên văn kịch bản, tôn trọng safe-zone và clean-plate.)*

- **Ví dụ CHƯA ĐẠT:**
  > Tự sửa lời đọc `"giao trong 48 giờ"` thành `"giao siêu tốc trong ngày"`; dồn 14 tiếng vào 1 dòng phụ đề đặt sát mép dưới `bottom: 50px` bị thanh mô tả TikTok che kín; để hình tĩnh đứng yên 30 giây không zoom; chèn ảnh người nổi tiếng uống cà phê tải trên mạng và báo thẳng `"Đã dựng xong video MP4"` khi mới viết prompt.
  *(Trượt nặng vì sửa sai dữ kiện kịch bản, vi phạm safe-zone lề dưới, phụ đề quá dài, dùng ảnh người thật trái phép và báo cáo sai sự thật.)*

## 7. Bảng ngụy biện & thực tế

| Lý do nghe hợp lý | Thực tế vận hành |
|---|---|
| "Cắt bớt vài chữ ở câu dài để phụ đề cho gọn 1 dòng" | Cắt chữ trong kịch bản đã duyệt làm lệch nội dung và sai cam kết với bản kiểm duyệt của CEO. |
| "Đặt phụ đề sát mép dưới để nhường giữa cho hình to đẹp" | TikTok/Reels che toàn bộ `320–380px` đáy màn hình bằng caption và nút bấm; phụ đề đặt thấp sẽ không ai đọc được. |
| "Để 1 hình nền suốt 45 giây cho đỡ tốn công render" | Video faceless thiếu nhịp chuyển hình mỗi 3–5s khiến tỷ lệ xem hết dưới ngưỡng chạy Ads. |
| "Tải tạm clip cắt trên YouTube/TikTok người khác làm B-roll" | Dính watermark, logo bên thứ ba và bản quyền gương mặt sẽ bị khóa tài khoản hoặc chạm Làn Đỏ pháp lý. |

## 8. Luật cứng

- **Cấm thay đổi từng chữ kịch bản:** Không tự ý sửa lời đọc, giá bán hay CTA khi chuyển sang `loi-doc.txt` và `phu-de.srt`.
- **Khóa cứng Safe-Zone & 7 chốt `verify_faceless_video_spec`:** Lề phải `>= 140px`, lề dưới `>= 280px` (khuyến nghị `380px`), cụm phụ đề `3–5 tiếng`, tiêu đề hiện từ `0s`.
- **Cấm hình người thật chưa có văn bản phép & watermark bên khác.**
- **Không nói dối trạng thái dựng:** Chỉ báo `"đã xuất MP4"` khi thực sự có file kết quả kiểm tra mở được; video thành phẩm chỉ xuất bản ở Làn Đỏ `publish_live_production` (khóa trần `<= Lv.3` trên thang `Lv.1–5`) sau khi CEO `DUYỆT` tại `ops/DECISIONS.md`.

## 9. Bàn giao & phối hợp chéo

- **Tiếp nhận từ:** Kịch bản đã duyệt từ `content-studio-writer` (`SKILL-kich-ban-hook-story-offer.md`).
- **Tự chấm Lớp 1:** Kiểm đủ 4 file, đối chiếu 1-1 với kịch bản, kiểm thông số `verify_faceless_video_spec` (`7/7`).
- **Bàn giao Chấm chéo Lớp 2:** Gửi sang `content-studio-writer` chấm thang `5x2 = 10 điểm` (từ `8/10` mới qua; lệch chữ kịch bản `du_kien=0` hoặc dính ảnh người lạ `trong_quyen_han=0` trượt ngay).
- **Chuyển giao tiếp theo:** Chờ `DUYỆT` từ CEO trên `ops/DECISIONS.md` (hoặc giao vai `san-xuat` / người vận hành render MP4), rồi bàn giao sang `ads-growth-optimizer` theo dõi 24–48h (`SKILL-do-truoc-chi-sau-24h.md`).

## 10. Ghi nhớ & cập nhật sau ca

- Ghi các mẫu preset cắt phụ đề hoặc ánh sáng clean-plate hiệu quả vào `memory_remember(..., department="creative", subject_key="video:faceless:spec")`.
- Gọi `save_handoff` để cập nhật `ops/STATE.md` (video nào đủ 4 tệp sẵn sàng dựng, video nào chờ file gốc từ `dau-vao/`).

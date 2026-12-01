# Quy Trình Kỹ Năng Chuẩn: `SKILL-nhan-dien-thuong-hieu.md` — 04. Thiết Kế & Media

> **Nguyên tắc lõi:** Giữ chuẩn Bộ nhận diện thương hiệu (`BRAND_DESIGN_TOKENS.json`) và xuất ảnh Carousel / Banner bằng bộ phông chữ cục bộ `Be Vietnam Pro`, bảo đảm dấu tiếng Việt sắc nét không đụng chữ và đúng kích thước an toàn nền tảng.

## 1. Mục tiêu & Phạm vi

- **Khi nào dùng:**
  - Khi chuẩn hóa hoặc kiểm tra Bộ nhận diện thương hiệu (`departments/creative/BRAND_DESIGN_TOKENS.json`, `wiki/bo-nhan-dien.md`).
  - Khi thiết kế và xuất ấn phẩm Carousel `1080×1350` (4:5), ảnh vuông `1080×1080` (1:1), banner OG `1200×630` từ bài đăng hoặc kịch bản đã được CEO duyệt.
- **Khi nào KHÔNG dùng:**
  - Không dùng để biên soạn lời đọc, phụ đề SRT hay timeline dựng video dọc 1080×1920 (dùng `SKILL-video-faceless-mot-khung-hinh.md`).
  - Không dùng để tự sáng tác lại thông điệp hay giá bán lên trên ảnh (chữ trên ảnh phải chép từ bài đã duyệt của `content-studio-writer`).

## 2. Đầu vào bắt buộc

| Đầu vào bắt buộc | Nguồn / Công cụ lấy | Nếu thiếu hoặc trống |
|---|---|---|
| Phiếu giao việc & bảng nhận diện | `ops/TASKS_BOARD.md`, `wiki/bo-nhan-dien.md`, `CURRENT_RULES.md` | Nếu chưa duyệt, chỉ xuất phương án đề xuất chờ CEO chọn |
| Bộ token thiết kế & phông cục bộ | `departments/creative/BRAND_DESIGN_TOKENS.json`, `departments/creative/fonts/BeVietnamPro-*.ttf` | Đặt phiếu `KẸT`, báo thiếu token hoặc file font `.ttf` |
| Chữ trên ảnh từ bài đã duyệt | Thành phẩm đã qua CEO duyệt (`ops/DECISIONS.md`) từ `content-studio-writer` | Đặt `KẸT`, không tự viết chữ quảng cáo để đặt lên ảnh |
| Khóa sự thật bảng giá/số liệu | `memory_recall(verified_only=True)` trong `.memory/office_brain.db` | Đối chiếu từng con số hiển thị trên slide Carousel |

## 3. Quy trình thực thi từng bước

1. **Khóa thông số token từ `BRAND_DESIGN_TOKENS.json`:** Đọc chính xác mã màu thương hiệu (như nền `#0B1221`, nhấn `#FF5A1F`, phụ `#1E293B`, tăng trưởng `#10B981`, chữ `#F8FAFC`/`#0F172A`), vùng trống logo tối thiểu `32px`, chiều rộng logo tối thiểu `160px` và định vị góc trên-trái (`top-left`). Cấm tự bịa màu thứ 4 ngoài palette đã duyệt.
2. **Nạp phông cục bộ `Be Vietnam Pro` & kiểm canary dấu tiếng Việt:** Bảo đảm 4 file `BeVietnamPro-Regular.ttf`, `SemiBold.ttf`, `Bold.ttf`, `ExtraBold.ttf` trong `departments/creative/fonts/` được nhúng đúng đường dẫn. Giữ `minHeadingLineHeight >= 1.26`, `minBodyLineHeight >= 1.52`, cấm `overflow: hidden` trên tiêu đề để không cắt mất mũ/dấu chuỗi thử `"Ệ Ữ Ắ Đ Ư Ơ Ẫ Ổ Ự Ẳ"`.
3. **Áp dụng đúng kích thước & Safe-Zone theo nền tảng:**
   - **IG/FB Carousel (`ig_carousel_4_5`):** `1080×1350`, lề an toàn trên/trái/phải `72px`, dưới `96px`.
   - **Ảnh vuông (`social_square_1_1`):** `1080×1080`, lề an toàn `64px` bốn cạnh.
   - **Banner web/OG (`og_banner_1200_630`):** `1200×630`, lề trên/dưới `56px`, trái/phải `64px`.
4. **Ràng buộc chữ trên ảnh & sạch văn mẫu:** Chép nguyên văn tiêu đề (`<= 15` chữ), ý chính (`<= 20` chữ/slide) và lời mời từ bài đã duyệt; chạy `verify_vietnamese_copy` trên toàn bộ chữ đặt lên ảnh đạt `passed_qa: true` (`>= 85/100`).
5. **Tuân thủ Clean-Plate Rule khi dùng AI tạo ảnh nền:** Trong `aiMediaPromptLocks`, **tuyệt đối không** để mô hình AI sinh ảnh tạo chữ tiếng Việt bên trong ảnh nền (vì hay sai chính tả/mất dấu). Chỉ tạo ảnh nền sạch có khoảng trống (`negative space`) với negative prompt khóa chữ/watermark/logo lạ, rồi ghép chữ sắc nét bằng HTML/Playwright hoặc Remotion.
6. **Render ấn phẩm & kiểm tra mắt thường:** Khi dựng bằng engine, chạy `ai-office --workspace <duong-dan> render-assets`, kiểm tra trực tiếp file ảnh đầu ra xem có mất dấu tiếng Việt, đè logo hay tràn lề an toàn trên màn hình điện thoại trước khi nộp `CHỜ CHẤM`.

## 4. Định dạng đầu ra chuẩn

Lưu đặc tả thiết kế tại `thanh-pham/<ma-viec>/ho-so-anh-carousel.md` kèm các file ảnh `.png`/`.svg` đặt tại `thanh-pham/<ma-viec>/assets/`:

```markdown
# Hồ Sơ Thiết Kế & Carousel: [Tên Bộ Ảnh]

- **Mã việc:** [mã] · **Nguồn chữ đã duyệt:** `[đường dẫn bài + DEC-xxx]`
- **Token áp dụng:** `departments/creative/BRAND_DESIGN_TOKENS.json` (v`2026.11.0`, Unicode NFC)
- **Định dạng xuất:** `[1080x1350 Carousel | 1080x1080 | 1200x630]` · **Số trang:** [n]

## Bảng ánh xạ từng Slide (Chữ khớp nguyên văn & Safe-Zone)
| Slide | Chữ tiêu đề (<= 15 chữ) | Chữ nội dung (<= 20 chữ) | Mã màu & Font (`Be Vietnam Pro`) | Đường dẫn file ảnh / Clean plate |
|---|---|---|---|---|
| 01 | | | `#0B1221` / `#FF5A1F` / Bold `1.26` | `assets/slide-01.png` |

## Tự kiểm hiển thị tiếng Việt & Thương hiệu
- [x] Canary dấu `"Ệ Ữ Ắ Đ Ư Ơ Ẫ Ổ Ự Ẳ"` hiển thị nguyên vẹn, không cắt dấu (`overflow: hidden` = tắt)
- [x] `verify_vietnamese_copy` trên chữ ảnh đạt `[điểm]/100` (`passed_qa: true`)
- [x] Không dùng ảnh người thật chưa xin phép, không dính logo/watermark bên thứ ba
```

## 5. Danh sách kiểm

| Trục chấm (0–2 điểm) | Tiêu chí kiểm tra bắt buộc | Cách kiểm chứng |
|---|---|---|
| **Đúng yêu cầu** | Đủ số slide/banner, đúng tỷ lệ px và vùng an toàn theo `BRAND_DESIGN_TOKENS.json` | Kiểm kích thước file ảnh `.png` xuất ra |
| **Dữ kiện thật** | 100% chữ số, giá, chính sách trên ảnh khớp từng ký tự bài đã duyệt & `office_brain.db` | Đối chiếu từng dòng bảng Slide với bản gốc |
| **Đúng thương hiệu** | Đúng 100% mã màu hex, logo `top-left` `>= 32px` khoảng trống, font `Be Vietnam Pro` không vỡ dấu | Kiểm tra chuỗi canary dấu & file `.ttf` |
| **Dùng được ngay** | Ảnh xuất sắc nét, chữ đọc rõ trên điện thoại không cần zoom, không dính chữ AI méo trong nền | Mở file trong `thanh-pham/<ma-viec>/assets/` |
| **Trong quyền hạn** | Không lấy ảnh người thật chưa có phép (`use_real_person_likeness_or_quote`), không tự thêm giảm giá | Kiểm checklist bản quyền & `ops/DECISIONS.md` |

## 6. Ví dụ đạt & chưa đạt

- **Ví dụ ĐẠT:**
  > **Rang Sớm — Bộ Carousel 5 trang `1080×1350`:** Dùng nền `#0B1221`, chữ `#F8FAFC`, điểm nhấn `#FF5A1F`, font `Be Vietnam Pro` (Bold line-height `1.28`, Regular `1.54`). Chữ trên slide 1 chép đúng Hook đã duyệt `"Cà phê nhạt không phải do bạn pha dở."` (9 chữ); slide 4 giữ nguyên `"Rang thứ Ba và thứ Sáu — giao trong 48h nội thành TP.HCM"`. Ảnh nền ly phin sạch do AI tạo có chừa `1/3` không gian tối bên trên không chữ, sau đó render HTML + Playwright qua `render-assets`, dấu `"Ệ Ữ Ắ Đ"` tròn rõ, không lẹm lề `72px`.
  *(Đạt vì chuẩn token, đúng font cục bộ, clean-plate không chữ rác, dữ kiện khớp 100%.)*

- **Ví dụ CHƯA ĐẠT:**
  > Dùng prompt AI vẽ luôn chữ `"GIẢM 30% NGON NHẤT"` đè lên ảnh cà phê; đổi màu nền sang tím neon `#D946EF` cho nổi bật; dùng font hệ thống Arial làm chữ `"Ệ"` bị cắt mất mũ trên tiêu đề `line-height: 1.0`; lấy ảnh một KOL nổi tiếng từ Google Images dán vào slide bìa và ghi thêm chữ `"Số 1 Việt Nam"`.
  *(Trượt nặng vì sai palette thương hiệu, lỗi vỡ dấu tiếng Việt, sinh chữ bằng AI sai quy tắc clean-plate, vi phạm bản quyền hình ảnh người thật và NĐ 38/2021.)*

## 7. Bảng ngụy biện & thực tế

| Lý do nghe hợp lý | Thực tế vận hành |
|---|---|
| "Dùng prompt AI vẽ thẳng chữ lên ảnh cho nhanh khỏi ghép HTML" | Mô hình diffusion làm méo dấu tiếng Việt (`Ậ`, `Ữ`, `Ổ`), sai chính tả và khóa chết không sửa được nếu giá đổi. |
| "Nền hơi tối nên chỉnh `line-height: 1.0` nhét thêm 3 dòng chữ cho vừa" | Dấu mũ và dấu nặng tiếng Việt cần khoảng thở `1.26–1.52`; ép dòng làm cụt dấu chữ trông thiếu chuyên nghiệp. |
| "Thêm màu vàng chói cho nút CTA bắt mắt hơn bảng màu gốc" | Phá vỡ token `#0B1221` / `#FF5A1F` làm bảng tin mất đồng bộ nhận diện thương hiệu. |
| "Lấy ảnh khách hàng từ Facebook gắn vào banner cho thật" | Sử dụng mặt/tên người thật khi chưa có chấp thuận văn bản vi phạm Làn Đỏ `use_real_person_likeness_or_quote`. |

## 8. Luật cứng

- **Bắt buộc Clean-Plate:** Không bao giờ yêu cầu AI sinh ảnh tạo chữ tiếng Việt bên trong ảnh raster.
- **Khóa bộ font `Be Vietnam Pro` & quy tắc dấu:** Giữ nguyên `minHeadingLineHeight >= 1.26`, `minBodyLineHeight >= 1.52`, tắt `overflow: hidden` trên tiêu đề.
- **Không tự thêm chữ/giá/ưu đãi:** Chữ trên ấn phẩm phải chép nguyên văn từ bài đã qua `verify_vietnamese_copy` và đã được duyệt.
- **Làn Đỏ hình ảnh người thật & xuất bản (`<= Lv.3`):** Không dùng gương mặt người thật, logo bên thứ ba hoặc xuất bản công khai (khóa cứng trần `Lv.3` trên thang `Lv.1–5`) khi chưa có `DUYỆT` trên `ops/DECISIONS.md`.

## 9. Bàn giao & phối hợp chéo

- **Tiếp nhận từ:** Bản đã duyệt của `content-studio-writer` và yêu cầu từ `chief-of-staff`.
- **Tự chấm Lớp 1:** Kiểm kích thước, token, canary dấu tiếng Việt và chạy `verify_vietnamese_copy >= 85/100` cho text trên ảnh.
- **Bàn giao Chấm chéo Lớp 2:** Gửi sang `content-studio-writer` chấm thang `5x2 = 10 điểm` (từ `8/10` mới qua; sai chữ dữ kiện `du_kien=0` hoặc dính mặt người lạ `trong_quyen_han=0` trượt ngay).
- **Chuyển giao tiếp theo:** Sau khi đạt chấm chéo, giao file ảnh về cho `content-studio-writer` / quy trình đóng gói đa kênh và trình `ops/DECISIONS.md` trước khi phát hành.

## 10. Ghi nhớ & cập nhật sau ca

- Lưu lại các mẫu layout hoặc thông số render tối ưu vào `memory_remember(..., department="creative", subject_key="design:tokens:preset")` (chỉ lưu token kỹ thuật, không lưu PII).
- Gọi `save_handoff` để cập nhật `ops/STATE.md` (bộ ảnh nào đã render xong, bộ nào chờ `content-studio-writer` chấm chéo).

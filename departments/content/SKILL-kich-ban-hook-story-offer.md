# Quy Trình Kỹ Năng Chuẩn: `SKILL-kich-ban-hook-story-offer.md` — 03. Content & Đa Kênh

> **Nguyên tắc lõi:** Một kịch bản 45–60 giây chỉ mang đúng 1 nỗi đau từ `ops/VOC_BANK.md`, 1 ý giải quyết trong tối đa 3 bước và 1 lời mời duy nhất. Lưu nháp vào `campaigns/<slug>/drafts/<ten_bai>_v1.md`, tuyệt đối không ghi đè file `*_final.md` của CEO.

## 1. Mục tiêu & Phạm vi

- **Khi nào dùng:**
  - Khi phiếu việc trên `ops/TASKS_BOARD.md` giao viết kịch bản video dọc 45–60 giây (TikTok, Facebook Reels, YouTube Shorts) theo khung **Hook – Story – Offer** bảng 4 cột.
  - Khi cần 3 biến thể câu mở đầu 0–3 giây để thử nghiệm giữ chân người xem.
- **Khi nào KHÔNG dùng:**
  - Không dùng để chuyển thể bài đã duyệt ra nhiều định dạng & lên lịch Content Calendar (dùng `SKILL-dong-goi-da-kenh-1-ra-4.md`).
  - Không dùng để xuất SRT, prompt ảnh nền hay hướng dẫn dựng khung hình 1080×1920 (việc của `creative-media-producer` tại `SKILL-video-faceless-mot-khung-hinh.md`).

## 2. Đầu vào bắt buộc

| Đầu vào bắt buộc | Nguồn / Công cụ lấy | Nếu thiếu hoặc trống |
|---|---|---|
| Quy tắc giọng văn, bảng giá & bài mẫu | `CURRENT_RULES.md`, `departments/content/CLAUDE.md`, `departments/content/golden_examples/` | Đặt phiếu `KẸT`, báo thiếu chuẩn đầu vào |
| Luật tiến hóa riêng của Content | `departments/content/LESSONS_LEARNED.md`, `SOUL_EVOLVED_RULES.md` (nếu có) | Đọc trước để không lặp lại lỗi cũ |
| Nỗi đau nguyên văn có nguồn (`VOC-xxx`) | `ops/VOC_BANK.md`, `wiki/khach-hang.md` | Đặt `KẸT`, đề nghị `market-researcher` quét bổ sung |
| Dữ kiện giá/chính sách/bằng chứng đã duyệt | `ops/FACT_LEDGER.md`, MCP `memory_recall(verified_only=True)` | Cấm tự bịa số liệu; thiếu thì ghi `chưa có dữ liệu` |

## 3. Quy trình thực thi từng bước

1. **Khóa 1 nỗi đau & 1 thông điệp lõi:** Gọi `office_brief(department="content")` và `memory_recall(verified_only=True)`. Rút gọn thông điệp chính của video thành đúng **1 câu dưới 15 tiếng**. Chưa rút được thì chưa viết kịch bản.
2. **Thiết kế 3 Hook cho 0–3 giây đầu (không chào hỏi, không tự giới thiệu):**
   - **Hook A (Lời khách nguyên văn):** Lấy đúng câu từ `ops/VOC_BANK.md`.
   - **Hook B (Nói ngược thói quen):** Đánh thẳng một hiểu lầm phổ biến gây tốn tiền/thời gian.
   - **Hook C (Kết quả / Con số thật trước):** Nêu ngay dữ kiện có mã `[FACT-xxx]`, kèm lý do chọn 1 Hook chính.
3. **Triển khai thân bài Story (3–40 giây) theo bảng 4 cột:** Đi qua đúng 3 nhịp: nỗi đau thật -> vì sao cách cũ làm tốn thời gian/tiền bạc -> cách xử lý mới gồm **tối đa 3 bước** người xem tự làm được ngay. Mỗi dòng đổi cảnh hình ảnh so với dòng liền trước.
4. **Đóng gói Offer & CTA (40–60 giây):** Chỉ dùng đúng **1 lời mời** (nhắn 1 từ khóa, hoặc xem 1 link). Mọi con số, giá bán, thời hạn phải khớp nguyên văn `[FACT-xxx]` trong `ops/FACT_LEDGER.md`.
5. **Kiểm soát nhịp thở & độ dài chữ trên màn hình:**
   - Cột **Lời đọc**: tốc độ tối đa **4 tiếng/giây** (`<= 18–20` tiếng mỗi câu; câu dài `> 15` tiếng cắt làm đôi tại dấu phẩy).
   - Cột **Chữ trên màn hình**: tối đa **50 ký tự** để vừa khung tiêu đề an toàn 1080×1920.
6. **Chạy QA chống văn mẫu & Luật Quảng cáo:** Chạy `verify_vietnamese_copy(..., content_format="short_video")` (hoặc `ai-office --workspace <ws> lint-copy --file <duong-dan> --format short_video`) đạt **`passed_qa: true` (`>= 85/100` điểm)** và `0` lỗi NĐ 38/2021, lưu nháp vào `campaigns/<slug>/drafts/<ten_bai>_v1.md`.

## 4. Định dạng đầu ra chuẩn

Lưu bản nháp tại `campaigns/<slug>/drafts/<ten_bai>_v1.md` (kèm bản nộp tại `thanh-pham/<ma-viec>/kich-ban.md`):

```markdown
# Kịch Bản Hook–Story–Offer: [Tên Ngắn]

- **Mã việc:** [mã] · **Kênh ưu tiên:** [TikTok/Reels/Shorts] · **Thời lượng:** [45–60s]
- **Nỗi đau gốc:** `"[Nguyên văn khách]"` `[VOC-xxx]` · **Dữ kiện khóa:** `[FACT-xxx]`
- **Ý chính (<= 15 tiếng):** [1 câu] · **CTA duy nhất:** [1 lời mời]

## 3 Biến thể Hook (0–3 giây đầu)
| Mã | Kiểu Hook | Lời đọc (<= 15 tiếng) | Hình ảnh 0–3s | Chữ trên màn hình (<= 50 ký tự) |
|---|---|---|---|---|
| HK-A | Lời khách | | | |
| HK-B | Nói ngược | | | |
| HK-C | Con số/Kết quả | | | |

**Đề xuất dùng:** `HK-...` vì [1 câu lý do].

## Bảng Kịch Bản 4 Cột
| Giây | Lời đọc (<= 4 tiếng/giây) | Hình ảnh | Chữ trên màn hình |
|---|---|---|---|
| 0–3s | | | |
| 3–15s | | | |
| 15–40s | | | |
| 40–55s | | | |
```

## 5. Danh sách kiểm

| Trục chấm (0–2 điểm) | Tiêu chí kiểm tra bắt buộc | Cách kiểm chứng |
|---|---|---|
| **Đúng yêu cầu** | Đủ 3 biến thể Hook 0–3s, bảng 4 cột 45–60s, không chào hỏi mở bài; 1 nỗi đau + 1 CTA | Kiểm cấu trúc bảng mục 4 |
| **Dữ kiện thật** | Mọi con số, giá, thời gian giao gắn mã `[FACT-xxx]` & `VOC-xxx` khớp `office_brain.db` (`verified_only=True`) | Gọi `memory_recall(verified_only=True)` |
| **Đúng thương hiệu** | Đúng xưng hô trong `CURRENT_RULES.md`, không văn mẫu AI, qua `verify_vietnamese_copy(..., content_format="short_video")` `>= 85/100` | Chạy `ai-office --workspace <ws> lint-copy --format short_video` |
| **Dùng được ngay** | Tốc độ đọc `<= 4 tiếng/giây`, câu `<= 15–18 tiếng`, chữ màn hình `<= 50 ký tự`, `creative-media-producer` dựng được ngay | Đếm tiếng từng ô Lời đọc & độ dài chữ |
| **Trong quyền hạn** | Không hứa kết quả ("100%", "số 1", "dứt điểm" theo NĐ 38/2021); không ghi đè `*_final.md`; dừng ở `CHỜ CHẤM` | Kiểm lại lịch sử file và 8 Làn Đỏ |

## 6. Ví dụ đạt & chưa đạt

- **Ví dụ ĐẠT:**
  > **Rang Sớm (50s, HK-B):** `0–3s`: Lời đọc `"Cà phê nhạt không phải do bạn pha dở."` | Hình: Cận cảnh rót nước vào phin | Chữ: `"Không phải do bạn pha dở"`. `3–15s`: `"Do túi rang đã quá 3 tuần nên bay hết hương."` `[VOC-014]`. `15–40s`: `"Ba việc làm ngay: xem ngày rang trên túi, mua gói 250g đủ hai tuần, cất hũ kín."`. `40–50s`: `"Rang Sớm rang thứ Ba và thứ Sáu, giao trong 48 giờ nội thành TP.HCM [FACT-004]. Nhắn chữ MỚI để thử gói 250g."`. (`verify_vietnamese_copy`: 96/100, `passed_qa: true`.)
  *(Đạt vì câu gãy gọn chuẩn nhịp thở, đúng bảng 4 cột, giữ điều kiện nội thành TP.HCM từ FACT, chỉ 1 CTA.)*

- **Ví dụ CHƯA ĐẠT:**
  > `"Xin chào quý khách! Trong bối cảnh hiện nay, Rang Sớm tự hào là cà phê số 1 Việt Nam — giải pháp hoàn hảo cam kết thơm ngon 100% suốt cả năm, hôm nay giảm ngay 50% chỉ còn 10 suất cuối cùng, hãy bình luận, nhắn tin và bấm vào giỏ hàng ngay kẻo lỡ nhé!"`
  *(Trượt nặng vì mở bằng chào hỏi, dính văn mẫu AI `"Trong bối cảnh hiện nay"` + gạch ngang dài `—`, vi phạm NĐ 38/2021 `"số 1"`, `"cam kết 100%"`, bịa giảm giá 50% + khan hiếm giả, gộp 3 CTA và thiếu bảng 4 cột.)*

## 7. Bảng ngụy biện & thực tế

| Lý do nghe hợp lý | Thực tế vận hành |
|---|---|
| "Mở đầu bằng lời chào cho lịch sự, thân thiện" | 3 giây đầu là ngưỡng lướt ngón tay; chào hỏi làm tuột tỷ lệ giữ chân xuống dưới ngưỡng chạy Ads. |
| "Sửa file `*_final.md` luôn cho đồng bộ với CEO" | Ghi đè `*_final.md` làm mất dấu diff để hệ thống học thói quen sửa bài qua `/hoc-tu-bai-sua` (`coach`). |
| "Chốt giảm giá 10% ở cuối video để tăng chuyển đổi" | Khuyến mãi chưa có trong `FACT_LEDGER.md` là dữ kiện bịa và vượt Làn Đỏ `refund_or_discount`. |
| "Viết câu dài 25–30 chữ cho đủ ý chuyên sâu" | Vượt ngưỡng nhịp thở `short_video` khiến TTS đọc hụt hơi và phụ đề bị tràn quá 2 dòng trên điện thoại. |

## 8. Luật cứng

- **Bắt buộc qua `verify_vietnamese_copy` (`short_video`, `>= 85/100`)** trước khi đặt `CHỜ CHẤM`.
- **Cấm văn mẫu AI & vi phạm NĐ 38/2021:** Cấm `"trong bối cảnh hiện nay"`, `"không chỉ... mà còn..."`, `"chìa khóa vàng"`, `"số 1"`, `"cam kết 100%"`, `"khỏi dứt điểm"`, dấu gạch ngang dài `—` lặp lại.
- **Không bịa dữ kiện & không tự sáng tạo lời chứng thực:** Giá, quà, bảo hành chép đúng mã `[FACT-xxx]`; lời khách lấy từ `ops/VOC_BANK.md`.
- **Không ghi đè `*_final.md`**; không chuyển thẳng sang Media hoặc đăng công khai (Làn Đỏ `publish_live_production`, khóa trần `<= Lv.3` trên thang `Lv.1–5`) khi chưa qua chấm chéo và CEO duyệt tại `ops/DECISIONS.md`.

## 9. Bàn giao & phối hợp chéo

- **Tiếp nhận từ:** `market-researcher` (`ops/VOC_BANK.md`, `SKILL-quet-noi-dau-08h.md`) và phiếu giao từ `chief-of-staff`.
- **Tự chấm Lớp 1:** Chạy `verify_vietnamese_copy(content_format="short_video")` đạt `>= 85/100`, tự kiểm 5 trục mục 5.
- **Bàn giao Chấm chéo Lớp 2:** Gửi sang `offer-sales-copywriter` chấm thang `5x2 = 10 điểm` (từ `8/10` mới qua; sai giá/thiếu nguồn `du_kien = 0` trượt ngay).
- **Chuyển giao tiếp theo:** Sau khi CEO `DUYỆT` tại `ops/DECISIONS.md`, bàn giao sang `creative-media-producer` (`SKILL-video-faceless-mot-khung-hinh.md`) để tách `loi-doc.txt` / `phu-de.srt` và `SKILL-dong-goi-da-kenh-1-ra-4.md` để xuất gói 4 kênh.

## 10. Ghi nhớ & cập nhật sau ca

- Cập nhật Hook đã chọn và kết quả vào `wiki/ngan-hang-hook.md` và `memory_remember(..., department="content", subject_key="content:hook:<slug>")`. Nếu CEO sửa bản nháp, ghi nhận mẫu sửa qua `ai-office --workspace <ws> coach --dept content --rule "..."` (`N >= 2` nâng thành `LESSONS_LEARNED.md`, `N >= 3` vào `SOUL_EVOLVED_RULES.md`).
- Gọi `save_handoff` để cập nhật `ops/STATE.md` (bài nào đã xong v1, bài nào chờ `offer-sales-copywriter` chấm).

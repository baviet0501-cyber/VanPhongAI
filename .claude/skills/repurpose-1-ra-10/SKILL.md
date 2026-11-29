---
name: repurpose-1-ra-10
description: "Phân rã 1 gói sự thật hạt nhân (CORE_TRUTH_PACK.yaml + FACT_LEDGER.md) thành 10 ấn phẩm đa kênh đồng bộ 100% kèm đồ thị khóa sự thật chống lệch giá"
---

# Quy Trình Sản Xuất Đa Kênh "1 Nghiên Cứu Gốc -> 10 Ấn Phẩm Đồng Bộ 100%"

1. **Khởi tạo Gói Sự Thật Hạt Nhân (`CORE_TRUTH_PACK.yaml`):**
   - Đọc `ops/FACT_LEDGER.md` và `ops/VOC_BANK.md`.
   - Chạy `./bin/ai-office repurpose --slug "<yyyy-mm-ten-chien-dich>" --headline "<Tiêu đề>"` để tính toán tất định các chỉ số dẫn xuất (`DERIVED-001`, `DERIVED-002`) bằng Python thay vì tính nhẩm.
2. **Biên tập Sâu Từng Kênh Theo Hành Vi Độc Giả Việt:**
   - `01_web_pillar_seo_geo.md` + `02_web_schema_faq_offer.jsonld` + `03_web_llms_mirror.md`: Trả lời trực diện trong 30% đầu trang, bảng đối chiếu Markdown và `FAQPage` khớp 1:1 với HTML `<details>`.
   - `04_fb_founder_story.md`: Kể chuyện đời thực ngôi thứ nhất, cấm đặt link trong thân bài.
   - `05_fanpage_carousel_7slides.json`: Tối đa 32 chữ/slide, xuất ảnh PNG `1080x1350` nhúng phông `Be Vietnam Pro`.
   - `06_tiktok_reels_60s_script.md`: Mỗi câu thoại đọc tối đa `18 âm tiết/hơi thở` (kiểm tra bằng `./bin/ai-office lint-copy --format short_video`).
   - `07_threads_chain_5posts.md`, `08_linkedin_b2b_authority.md`, `09_zalo_zbs_followup.json` (chuẩn ZBS 2026), `10_email_b2b_nurture_3steps.md`.
3. **Khóa Đồ Thị Phụ Thuộc & Trình Làn Đỏ:**
   - Đảm bảo `ASSET_DEPENDENCY_GRAPH.json` ở trạng thái `SYNCED_VALID` và không tồn tại `.stale_lock.json` trước khi ghi tờ trình vào `ops/DECISIONS.md`.

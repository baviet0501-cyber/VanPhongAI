---
name: viet-bai-seo-geo-2026
description: Quy trình viết bài chuyên sâu chuẩn SEO Google kết hợp GEO (Generative Engine Optimization) năm 2026 để chiếm trích dẫn trên ChatGPT Search, Perplexity và Google AI Overviews.
---

# Quy Trình Viết Bài Chuẩn SEO + GEO (Generative Engine Optimization 2026)

## 1. Quy tắc "30% Đầu Bài = 44% Trích Dẫn AI" (Answer-First Structure)
Các công cụ AI Search (ChatGPT, Perplexity, Google AI Overviews) ưu tiên trích xuất câu trả lời trực tiếp ở **30% dung lượng đầu tiên** của bài viết:
- Ngay dưới tiêu đề `H1` (tối đa 14–16 chữ tiếng Việt), đặt một khối **Tóm tắt Trực diện (TL;DR / Câu trả lời ngắn trong 60–90 chữ)** trả lời thẳng câu hỏi chính kèm con số thật `[FACT-xxx]`.
- Mỗi thẻ `H2` nên viết dưới dạng câu hỏi sát nhu cầu tìm kiếm thực tế, và **câu đầu tiên ngay dưới `H2`** phải là câu định nghĩa/kết luận độc lập có thể trích dẫn nguyên văn (Quotable Snippet).

## 2. Tăng Độ Đầy Đủ Ngữ Nghĩa & Dữ Liệu Có Cấu Trúc
- **Bảng so sánh Markdown:** Luôn có ít nhất 1 bảng đối chiếu rõ tiêu chí, thông số, ưu/nhược điểm (AI Overviews và Perplexity cực kỳ ưu tiên bảng biểu có cấu trúc).
- **Mục Câu hỏi thường gặp (`FAQPage`):** Kết thúc bài bằng 4–5 câu hỏi thực tế từ `ops/VOC_BANK.md`, mỗi câu trả lời gói gọn trong 2–3 câu súc tích (+40% xác suất được AI trích dẫn).
- **Tính mới & Nguồn xác thực:** Ghi rõ mốc thời gian cập nhật (`Tháng .../2026`) và trích dẫn nguồn gốc dữ liệu rõ ràng.

## 3. Kiểm Định Bắt Buộc Trước Khi Lưu
1. Chạy MCP tool `verify_vietnamese_copy` trên toàn bộ bài viết.
2. Đảm bảo `naturalness_score >= 85` và `0` lỗi `unverified_metric`.

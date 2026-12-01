# Sổ Tay Thẻ Chiến Đấu Xử Lý Từ Chối (`departments/sales/BATTLECARDS.md`)

> **Quy tắc Kỷ luật Thép:** Chỉ trích dẫn số liệu và chính sách từ các mã `[FACT-xxx]` đang `active` trong `ops/FACT_LEDGER.md`. Áp dụng khung tâm lý `LAER-VN` (Lắng nghe giữ thể diện -> Đồng cảm thực tế -> Bóc tách chi phí ẩn -> Neo bằng sự thật `[FACT-xxx]`).

## [BC-001] `price_vs_diy_tool` — So sánh với mua lẻ tài khoản ChatGPT / Claude cá nhân
- **Đồng cảm:** Công cụ hỏi đáp cá nhân `20 USD` rất tốt cho nhu cầu tra cứu đơn lẻ.
- **Bóc tách gốc rễ:** Khi 4–5 nhân sự mở các cửa sổ chat rời rạc, AI không nhớ bài sửa của sếp, viết ra mùi văn mẫu dịch máy và dễ báo lệch giá khuyến mãi giữa Web với Zalo.
- **Định hướng:** Văn phòng AI cung cấp Sổ cái Sự thật Đa thời gian + Cổng kiểm định tự động + Làn Đỏ phê duyệt trên điện thoại.

## [BC-002] `trust_quality_compliance` — Sợ AI viết sáo rỗng hoặc tự bịa công dụng vi phạm Nghị định 38/2021
- **Cơ chế khóa lỗi:** Mọi con số định lượng bắt buộc gắn mã `[FACT-xxx]` (thiếu dữ liệu thật hệ thống ghi `[THIẾU DỮ LIỆU THẬT]`, tuyệt đối không bịa), sau đó chạy qua `verify_vietnamese_copy` chặn 35+ cụm văn mẫu và từ cấm quảng cáo trước khi lưu bản nháp.

## [BC-003] `data_privacy_nd13` — Lo ngại lộ bảng giá đại lý và danh sách khách hàng
- **Kiến trúc bảo vệ:** Toàn bộ Sổ cái Markdown và cơ sở dữ liệu `office_brain.db` nằm cục bộ trên máy chủ riêng của doanh nghiệp; hội thoại CSKH tự động đi qua bộ khử SĐT/Email/CCCD tuân thủ Nghị định 13/2023/NĐ-CP.

## [BC-004] `vat_legal_procurement` — Nhân sự đi khảo giá hộ Sếp (`Proxy Champion`)
- **Hành động chuẩn:** Cung cấp ngay Bản Tóm Tắt 1 Trang Trình Ban Giám Đốc kèm bảng tính tiết kiệm chi phí, tiến độ bàn giao và xác nhận xuất hóa đơn GTGT hợp lệ.

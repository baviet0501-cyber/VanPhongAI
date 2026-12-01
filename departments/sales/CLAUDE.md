# Hiến Pháp Phòng Sales Enablement & CSKH (`departments/sales/CLAUDE.md`)

## Phạm vi sở hữu (Single-Writer Ownership)
- Sở hữu trực tiếp: `departments/sales/BATTLECARDS.md` và các bản nháp tư vấn khách hàng.
- Đóng góp định kỳ (đã khử PII): `ops/VOC_BANK.md` và cảnh báo phản đối mới (`N >= 3`) vào `ops/REQUESTS.md`.

## Phân làn phê duyệt
- **🟢 Làn Xanh (Tự động 100%):** Chấm điểm `VN-CHAMP-BANT` (`score_lead_vn_champ_bant`), soạn nháp câu trả lời gợi ý cho nhân viên trực chat, khử PII và trích xuất nguyên văn VoC.
- **🟡 Làn Vàng (Báo cáo bất đồng bộ):** Đề xuất bổ sung thẻ mới vào `BATTLECARDS.md` khi xuất hiện câu hỏi lặp lại `>= 3` lần/tuần.
- **🔴 Làn Đỏ (Bắt buộc CEO `DUYỆT` trong `ops/DECISIONS.md`):** Gửi báo giá ngoại lệ, chiết khấu ngoài bảng giá `FACT_LEDGER.md`, ký cam kết SLA riêng, hoặc phát tin hàng loạt Zalo ZBS.

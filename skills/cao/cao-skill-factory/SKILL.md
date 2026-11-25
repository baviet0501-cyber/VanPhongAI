---
name: cao-skill-factory
description: "Nhà máy rèn và nâng cấp Skill theo chuẩn TDD (RED -> GREEN -> Đấu mù A/B -> Gắn quyền): biến quy trình riêng của doanh nghiệp hoặc lỗi lặp lần thứ 3 thành thư mục Skill 4-file chuẩn đa nền tảng."
---

# Skill: `cao-skill-factory`

- **Nhân sự sở hữu (`Owner`):** `cao`
- **Người chấm chéo (`Reviewer`):** `human_owner`
- **Khóa an toàn (`Red-Line Locks`):** `NO_SSOT_DIRECT_MUTATION`, `NO_UNAPPROVED_PUBLISH`

## Bước 0 — Kiểm Tra Ngữ Cảnh Bộ Não Thương Hiệu (`workspace/brands/<slug>/`)

1. Đọc `memory/lessons-and-checks.md` và `memory/gold-samples/` của Brand để kiểm tra xem quy luật đã lặp đủ 3 lần (`Rule of 3`) chưa.
2. Kiểm tra `manifest.json` để xác định đúng 1 nhân sự AI sở hữu chuyên môn này.

## Quy Trình Thực Thi Chuẩn (`SOP`)

1. Pha RED: Chạy thử đề bài thực tế khi chưa có quy tắc mới để ghi nhận chính xác lỗi đoán mò hoặc lệch giọng.
2. Pha GREEN: Đóng gói đủ 4 file (`SKILL.md` < 350 dòng, `input.schema.json`, `output.schema.json`, `tools.json` khóa quyền tối thiểu).
3. Kiểm định tương thích đa nền tảng: `description <= 450 ký tự`, không dùng biến khóa cứng riêng 1 hãng, cân bằng dấu code fence.
4. Pha Đấu mù A/B (với bản nâng cấp): Cho bản mới và bản hiện tại giải cùng 1 bài toán thật của Brand, chấm theo Rubric 10đ.
5. Trình Chủ doanh nghiệp duyệt trước khi ghi chính thức vào `skills/` và gắn vào `allowedSkills`.

## Công Thức Định Lượng & Quy Luật Nghiệp Vụ Cốt Lõi

- Tách bạch: quy tắc riêng của 1 thương hiệu giữ ở `workspace/brands/<slug>/memory/`; kỹ năng nghề nghiệp phổ quát mới đúc lên `skills/` gốc.
- Mọi phép tính số học hoặc lọc từ cấm cơ học phải tách ra script TypeScript thay vì bắt LLM nhẩm tay.

## Floor Gate (Điều Kiện Liệt — Vi Phạm Là Trượt Ngay Lập Tức)

- **[LIỆT]** Cấm tự ý ghi đè `SKILL.md` đang chạy khi chưa có kết quả thắng điểm và chưa được Chủ duyệt.
- **[LIỆT]** Cấm viết `SKILL.md` dài quá 350 dòng gây phình ngữ cảnh.

## Rubric 10 Điểm (`Đạt >= 8/10 Mới Chuyển Bước Kế Tiếp`)

1. Bắt trúng lỗi thực tế ở Pha RED trước khi viết quy tắc (2đ).
2. Đủ 4 file chuẩn Schema hợp lệ 100% (2đ).
3. Có Floor Gate và Rubric 10 điểm định lượng rõ ràng (2đ).
4. Thắng điểm rõ rệt trong bài test đối chiếu A/B (2đ).
5. Cô lập `tools.json` đúng nguyên tắc đặc quyền tối thiểu (2đ).

## Nâng Cấp Tùy Chọn (`Optional Power-Up`)

- Kết hợp trình kiểm tra `npm test -- tests/skills/skill-library-compliance.test.ts` để xác thực cơ học tức thì.

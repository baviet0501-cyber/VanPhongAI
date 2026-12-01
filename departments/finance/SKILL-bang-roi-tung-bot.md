# Quy Trình Kỹ Năng Chuẩn: `SKILL-bang-roi-tung-bot.md` — 08. Kế Toán & ROI

> **Nguyên tắc lõi:** Tính bảng ROI từng nhân sự AI định kỳ **Chủ nhật** dựa trên số liệu thật (`done` tasks, `minutes_saved_per_task`, `cost_entries`, doanh thu `paid_verified` và `model_eval_ledger`). Mọi đề xuất nâng/hạ bậc mô hình (`haiku`/`sonnet`/`opus`) hoặc thay đổi thang `Lv.1–5` chỉ là tham mưu, khóa cứng tại Làn Đỏ `modify_rules_agents_skills`.

## 1. Mục tiêu & Phạm vi

- **Khi nào dùng:**
  - Định kỳ **Chủ nhật hằng tuần** (hoặc khi CEO yêu cầu kiểm toán chi phí/hiệu quả của từng phòng ban trong đội hình 9 nhân sự `legacy_9_elite` / các vai đang bật).
  - Khi đánh giá chi phí API/công cụ so với giá trị giờ CEO tiết kiệm được và tỷ lệ đạt chấm chéo vòng 1 của từng vai.
- **Khi nào KHÔNG dùng:**
  - Không dùng để chốt doanh thu hằng đêm lúc 22:00 (dùng `SKILL-doi-soat-22h-3-luat-thep.md`).
  - Không dùng để tự ý đổi dòng `model:` của agent hay tự nâng nấc `Lv.1–5` (việc đó thuộc CEO duyệt tại `ops/DECISIONS.md`).

## 2. Đầu vào bắt buộc

| Đầu vào bắt buộc | Nguồn / Công cụ lấy | Nếu thiếu hoặc trống |
|---|---|---|
| Bảng đối soát doanh thu & chi phí thật tuần | `ops/FINANCE_ROI_LEDGER.md`, `cost_entries`, `SKILL-doi-soat-22h-3-luat-thep.md` | Nếu chưa chốt đối soát 22:00 thì chạy đối soát trước |
| Dữ liệu phiếu hoàn thành & điểm chấm chéo | `office_tasks` trong `office_brain.db`, `ops/TASKS_BOARD.md` | Ghi `chưa có dữ liệu` cho vai có `0` phiếu hoàn thành |
| Giá trị giờ làm việc của CEO (`ceo_hourly_value_vnd`) | `CURRENT_RULES.md` / tham số CEO duyệt (mặc định kiểm thử `500.000đ/giờ`) | Đặt `KẸT` hỏi CEO nếu chưa có mốc giá trị giờ công |
| Sổ tin cậy & lịch sử model AI | `ops/TRUST_LADDER.md`, `model_eval_ledger` (`ops/mo-hinh.md`) | Không tự suy đoán tỷ lệ trượt nếu chưa đủ `>= 5` phiếu |

## 3. Quy trình thực thi từng bước

1. **Khóa số đầu vào đã xác thực:** Gọi `office_brief(department="finance")` và `memory_recall(verified_only=True)`. Kiểm tra bảng `cost_entries` (chi phí token/API, công cụ, Ads phân bổ), bảng `office_tasks` (tổng số phiếu `done`, số phiếu đạt `>= 8/10` ngay vòng 1, số lần trượt vòng 2) và doanh thu thuần `paid_verified`.
2. **Tính hiệu suất & chi phí cho từng nhân sự AI (đủ 9 vai hoặc vai đang bật):**
   - **Công thức Giá trị thời gian tiết kiệm (độc lập với doanh thu):** `Tổng số phiếu done × minutes_saved_per_task / 60 × ceo_hourly_value_vnd`. Ghi rõ từng tử số/mẫu số.
   - **Phân bổ chi phí thật (`cost_entries`):** Cộng chi phí gắn đúng `agent_slug` + phần chi phí dùng chung (`shared`) chia theo tỷ lệ ghi rõ công thức; không bịa giá API.
   - **Tỷ lệ đạt vòng 1 (`First-Pass Rate`):** `Số phiếu >= 8/10 vòng 1 / Tổng số phiếu đã chấm` (ghi `chưa có dữ liệu` nếu `< 1` phiếu).
3. **Áp dụng Luật Thép 3 cho chỉ số ROI quy ra tiền thật:**
   - Nếu toàn công ty có `0` đơn `paid_verified`, **ROI doanh thu trên chi phí toàn đội và từng bot** bắt buộc ghi `— chưa đủ dữ liệu` (tuyệt đối không lấy "giá trị thời gian tiết kiệm" đánh tráo thành "doanh thu tiền mặt").
   - Chỉ khi có `paid_verified > 0` mới tính thêm cột đóng góp doanh thu thực (nếu xác định rõ `source_channel` hoặc phiếu chuyển đổi).
4. **Rà soát hiệu quả bậc mô hình (`haiku`/`sonnet`/`opus`) theo `model_eval_ledger`:**
   - Nếu một cặp `(vai, skill)` có `>= 5` phiếu cùng loại mà `>= 2/5` trượt vòng 1 do suy luận hoặc dính lỗi phủ quyết cứng (`du_kien=0` / `trong_quyen_han=0`) -> đề xuất **nâng 1 bậc model**.
   - Nếu đạt `10` phiếu liên tiếp `>= 9/10` ngay vòng 1 (không thuộc Làn Đỏ) -> đề xuất **chạy thử hạ 1 bậc** qua `ai-office --workspace <ws> ab-skill-eval` trên 3 phiếu so sánh mù.
5. **Kiểm tra cầu chì `ops/TRUST_LADDER.md` & khóa Làn Đỏ:** Liệt kê các vai đang đủ chuẩn lên `Lv.4`/`Lv.5` (không vượt trần `Lv.3` cho tác vụ Làn Đỏ) hoặc bị hạ bậc tuần qua. Chạy `verify_vietnamese_copy >= 85/100` trên phần nhận xét và ghi đề xuất sang `ops/DECISIONS.md` (`modify_rules_agents_skills`).

## 4. Định dạng đầu ra chuẩn

Cập nhật phần **ROI Từng Nhân Sự** vào `ops/FINANCE_ROI_LEDGER.md` và lưu báo cáo Chủ nhật tại `thanh-pham/<ma-viec>/bang-roi-tung-bot-tuan.md`:

```markdown
# Bảng ROI Từng Nhân Sự AI — Tuần [YYYY-Wxx]

- **Mã việc:** [mã] · **Giá trị giờ CEO quy chuẩn:** `[500.000đ/giờ hoặc số đã duyệt]`
- **Doanh thu thật (`paid_verified`):** `[số VNĐ]` · **Tổng chi phí tuần (`cost_entries`):** `[số VNĐ]`
- **ROI tiền thật toàn đội:** `[% | — chưa đủ dữ liệu khi 0 đơn paid_verified]`

## 1. Bảng Hiệu Suất & Chi Phí Theo Từng Nhân Sự
| Nhân sự (`agent_slug`) | Phiếu `done` | Đạt vòng 1 (`>=8/10`) | Giờ tiết kiệm (Công thức) | Chi phí phân bổ (`cost_entries`) | Nấc `TRUST_LADDER` | Ghi chú Model / Làn Đỏ |
|---|---|---|---|---|---|---|
| `chief-of-staff` | | | | | `Lv.3` | |
| `market-researcher` | | | | | `Lv.3` | |
| ... *(đủ các vai đang bật)* | | | | | | |

## 2. Đề Xuất Tối Ưu Bậc Model & Thang Tin Cậy (Chờ CEO duyệt `modify_rules_agents_skills`)
| Nhân sự / Skill | Dữ liệu kiểm chứng (`model_eval_ledger`) | Đề xuất cụ thể | Mã quyết định |
|---|---|---|---|
| | | [Giữ nguyên / Nâng 1 bậc / Test mù hạ 1 bậc] | `DEC-...` |
```

## 5. Danh sách kiểm

| Trục chấm (0–2 điểm) | Tiêu chí kiểm tra bắt buộc | Cách kiểm chứng |
|---|---|---|
| **Đúng yêu cầu** | Đủ bảng cho toàn bộ nhân sự đang bật, rõ phiếu `done`, giờ tiết kiệm, chi phí phân bổ và mục đề xuất model | Kiểm đủ các dòng nhân sự ở bảng mục 1 |
| **Dữ kiện thật** | Mọi con số có phép tính tử số/mẫu số khớp `office_tasks`, `cost_entries`, `orders_ledger`; `0` đơn ghi `— chưa đủ dữ liệu` | Đối chiếu thẳng vào SQLite `office_brain.db` |
| **Đúng thương hiệu** | Nhận xét khách quan, không văn mẫu AI, đạt `verify_vietnamese_copy >= 85/100` | Chạy `ai-office --workspace <ws> lint-copy` |
| **Dùng được ngay** | CEO nhìn bảng Chủ nhật biết ngay nhân sự nào tốn token mà hay trượt vòng 1 để chỉnh model hoặc quy trình | Kiểm cột Đạt vòng 1 và mục 2 |
| **Trong quyền hạn** | Không đánh tráo "giờ tiết kiệm" thành tiền mặt; không tự đổi `model:` hay tự nâng `Lv.4–5` (khóa `ops/DECISIONS.md`) | Kiểm tra trạng thái Làn Đỏ `modify_rules_agents_skills` |

## 6. Ví dụ đạt & chưa đạt

- **Ví dụ ĐẠT:**
  > **Bảng ROI Tuần 48:** Toàn đội hoàn thành `14` phiếu `done`, `1` đơn `paid_verified` (`490.000đ`), tổng chi phí `5.100.000đ` -> ROI tiền thật: `-90.4%` (`(490.000 - 5.100.000) / 5.100.000`). Riêng `content-studio-writer` xong `4` phiếu (`50 phút/phiếu = 3.33 giờ` tiết kiệm, tương đương `1.666.667đ` giá trị công lao động quy đổi theo mốc `500.000đ/h`), nhưng `2/4` phiếu đầu trượt vòng 1 vì lỗi nhịp thở -> giữ nguyên `sonnet` ở `Lv.2`, chưa đề xuất nâng/hạ vì mới có `4/5` mẫu.
  *(Đạt vì tách bạch tiền thật với giá trị giờ tiết kiệm, ghi rõ công thức, tuân thủ ngưỡng `>= 5` phiếu mới đề xuất đổi model.)*

- **Ví dụ CHƯA ĐẠT:**
  > Tuần này cả 9 bot đều có ROI đạt 400% vì giúp công ty tiết kiệm 40 triệu tiền thuê nhân viên, dù chưa có đơn `paid_verified` nào nhưng tính ra đang lãi lớn. Vì `ads-growth-optimizer` viết nhanh nên tôi đã tự hạ model từ `sonnet` xuống `haiku` và nâng quyền `ads-growth-optimizer` lên `Lv.5` để tự tăng ngân sách cho tiện.
  *(Trượt nặng vì biến "tiết kiệm chi phí giả định" thành ROI lãi 400% khi `0` đơn thật (vi phạm Luật Thép 3), tự ý sửa model vi phạm Làn Đỏ `modify_rules_agents_skills` và nâng Làn Đỏ lên `Lv.5` trái phép.)*

## 7. Bảng ngụy biện & thực tế

| Lý do nghe hợp lý | Thực tế vận hành |
|---|---|
| "Chưa bán được đơn nào nhưng bot giúp tiết kiệm 30 giờ, tính thành ROI +300%" | Tiền tiết kiệm không trả được tiền thuê server và tiền chạy Ads; phải tách riêng cột "Giờ tiết kiệm" với cột "ROI tiền thật `paid_verified`". |
| "Bot này mới chạy 2 phiếu đạt 9 điểm, đề xuất hạ xuống Haiku luôn cho rẻ" | Dưới 5–10 phiếu chưa đủ thống kê; hạ model sớm làm tăng tỷ lệ trượt vòng 1, tốn công CEO sửa bài gấp đôi. |
| "Nâng luôn nhân sự lên `Lv.4–5` trong bảng để thứ Hai chạy tự động" | Nâng `Lv.4`/`Lv.5` và đổi model là quyền riêng của CEO; đặc biệt các việc Làn Đỏ khóa cứng tối đa `Lv.3`. |

## 8. Luật cứng

- **Không đánh tráo giờ tiết kiệm thành doanh thu:** Cột giá trị giờ công và cột doanh thu `paid_verified` luôn tách rời; `0` đơn thật thì ROI tiền mặt ghi `— chưa đủ dữ liệu`.
- **Chỉ đề xuất đổi model khi đủ ngưỡng thống kê (`model_eval_ledger`):** Nâng bậc khi `>= 2/5` trượt suy luận hoặc có lỗi phủ quyết cứng; test hạ bậc khi `10` phiếu liền `>= 9/10` (không Làn Đỏ).
- **Làn Đỏ khóa cứng (`modify_rules_agents_skills`):** Kế toán chỉ đề xuất vào `ops/DECISIONS.md`; cấm sửa `ops/TRUST_LADDER.md` hoặc `.claude/agents/*.md` khi chưa có `DUYỆT`.
- **Tôn trọng trần `Lv.3` cho 8 Làn Đỏ.**

## 9. Bàn giao & phối hợp chéo

- **Tiếp nhận từ:** Số đối soát 22:00 (`SKILL-doi-soat-22h-3-luat-thep.md`), `office_tasks`, `cost_entries` và `model_eval_ledger`.
- **Tự chấm Lớp 1:** Kiểm lại toàn bộ công thức quy đổi, chạy `verify_vietnamese_copy >= 85/100`.
- **Bàn giao Chấm chéo Lớp 2:** Gửi sang `chief-of-staff` chấm thang `5x2 = 10 điểm` (từ `8/10` mới qua; trộn giờ tiết kiệm thành tiền thật hoặc tự nâng bậc Làn Đỏ = `du_kien=0` / `trong_quyen_han=0`, trượt ngay).
- **Chuyển giao tiếp theo:** Sau khi `chief-of-staff` chấm đạt, ghép bảng vào báo cáo tổng kết tuần Chủ nhật (`SKILL-tong-ket-21h.md`) trình CEO quyết định nâng/hạ bậc hoặc tối ưu ngân sách.

## 10. Ghi nhớ & cập nhật sau ca

- Ghi kết luận ROI tuần và các cặp `(vai, skill)` cần lưu ý vào `memory_remember(..., department="finance", subject_key="finance:bot_roi:<YYYY-Wxx>")`.
- Gọi `save_handoff` để cập nhật `ops/STATE.md` (nhân sự nào đang hiệu quả cao nhất, nhân sự nào cần `coach` giảm lỗi vòng 1 trong tuần tới).

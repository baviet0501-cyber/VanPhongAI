# Quy Trình Kỹ Năng Chuẩn: `SKILL-chan-doan-nghen-pheu.md` — 05. Quảng Cáo & Tăng Trưởng

> **Nguyên tắc lõi:** Soát 4 tầng phễu theo thứ tự nghiêm ngặt (**Đo lường -> Phân phối -> Mẫu quảng cáo -> Sau cú bấm**); tầng trên hỏng thì dừng bắt lỗi tầng đó trước, gắn đúng 1 kết luận (`SOÁT SỐ` / `GIỮ` / `CHỈNH` / `THỬ`) và chỉ đề xuất sửa **đúng 1 biến** kèm ngưỡng cắt lỗ.

## 1. Mục tiêu & Phạm vi

- **Khi nào dùng:**
  - Khi chiến dịch Ads đã chi tối thiểu đủ ngưỡng kiểm tra hoặc xuất hiện dấu hiệu CPA tăng vọt, nhiều click nhưng không ra inbox/đơn `paid_verified`, hoặc tần suất lặp quá cao.
  - Định kỳ đọc số sau **48–72 giờ** kể từ khi bật ngân sách hoặc thay đổi mẫu.
- **Khi nào KHÔNG dùng:**
  - Không dùng để tuyển video organic mới chạy lần đầu (dùng `SKILL-do-truoc-chi-sau-24h.md`).
  - Không dùng để tính tổng doanh thu hay lãi/lỗ công ty (lấy số `paid_verified` từ `finance-roi-auditor`).

## 2. Đầu vào bắt buộc

| Đầu vào bắt buộc | Nguồn / Công cụ lấy | Nếu thiếu hoặc trống |
|---|---|---|
| Quy tắc hiện hành & phiếu giao việc | `CURRENT_RULES.md`, `ops/TASKS_BOARD.md` | Đặt phiếu `KẸT` nếu thiếu yêu cầu mục tiêu trên bảng |
| File xuất số liệu Ads theo chiến dịch/nhóm/mẫu | `dau-vao/*so-lieu*ads*.csv` (chi tiêu, hiển thị, click, kết quả, tần suất) | Đặt phiếu `KẸT`, nêu rõ thiếu file khoảng ngày nào, dừng |
| Bản đối soát tiền thật cùng kỳ | `ops/FINANCE_ROI_LEDGER.md` từ `finance-roi-auditor` (`office_brain.db`) | Không lấy số doanh thu nền tảng tự báo thay tiền thật |
| Kế hoạch & CPA mục tiêu ban đầu + lịch sử | `ops/DECISIONS.md`, `ops/WINNING_PATTERNS.md`, `ops/GRAVEYARD_ANGLES.md` | Đặt `KẸT` nếu không rõ CPA mục tiêu |
| Tình trạng khám thanh toán 07:30 | Báo cáo từ `tech-payment-guardian` (`SKILL-kham-thanh-toan-07h30.md`) | Kiểm ngay tầng 4 nếu click cao mà `0` đơn |

## 3. Quy trình thực thi từng bước

1. **Khóa bảng nguồn & kiểm cột bắt buộc:** Gọi `office_brief(department="ads")` và `memory_recall(verified_only=True)`. Liệt kê chính xác tên file nguồn trong `dau-vao/`, khoảng ngày đo, cột có và cột thiếu. Thiếu cột kết quả hoặc chi tiêu: kết luận ngay **`SOÁT SỐ`**, cấm suy diễn.
2. **Chẩn đoán 4 tầng theo thứ tự từ gốc lên ngọn (tầng trên lỗi -> dừng ngay ở tầng đó):**
   - **Tầng 1 — Đo lường (Pixel / CAPI / Gắn thẻ):** Kiểm tra chiến dịch có chi tiền mà cột kết quả trống hoặc `= 0` bất thường suốt kỳ không, hay số đơn nền tảng lệch lớn với `paid_verified` tại `ops/FINANCE_ROI_LEDGER.md`. Sai đo -> **`SOÁT SỐ`**, mở phối hợp cho `tech-payment-guardian`.
   - **Tầng 2 — Phân phối (Ngân sách & CPM):** So tiền thực chi với ngân sách ngày đã duyệt; chi dưới `80%` là phân phối bị nghẽn (do target quá hẹp hoặc giá thầu kẹt). Kiểm tra tần suất (Frequency).
   - **Tầng 3 — Mẫu quảng cáo (Hook 3s & CTR):** So sánh CTR, tỷ lệ xem 3s và tỷ lệ xem hết giữa các mẫu. Nếu **tần suất tăng liên tục** kèm **CTR giảm** so với kỳ trước -> mẫu đã mỏi (creative fatigue).
   - **Tầng 4 — Sau cú bấm (Landing Page & Inbox 5 phút):** CTR cao nhưng CPA đắt hoặc rơi rụng giữa chừng -> điểm nghẽn nằm ở Sales Page (`offer-sales-copywriter`) hoặc tốc độ/kịch bản trực inbox (`sales-cskh-specialist`).
3. **Gán đúng 1 kết luận cho mỗi chiến dịch/nhóm:**
   - **`SOÁT SỐ`**: nghi hỏng đo lường (luôn ưu tiên cao nhất).
   - **`GIỮ`**: CPA `<= CPA mục tiêu` hoặc chưa chi đủ `3 × CPA mục tiêu` (`"chưa đủ chi để kết luận"`).
   - **`CHỈNH`**: đã chi đủ ngưỡng nhưng vượt CPA mục tiêu; chỉ định sửa **đúng 1 thứ** (hoặc đổi Hook 0–3s, hoặc chuyển sang Sales Page/Inbox) và hẹn ngày xem lại sau `3–7 ngày`.
   - **`THỬ`**: mẫu đang thắng nhưng đã có dấu hiệu mỏi, đề xuất chạy song song tối đa 1 mẫu thay thế kèm ngưỡng cắt lỗ.
4. **Kiểm tra xu hướng đa tuần & lọc copy sửa (nếu có):** Chỉ gọi là `"tăng"`/`"giảm"` khi đủ **3 tuần liền cùng chiều** (ít hơn ghi `"chưa đủ 3 tuần"`). Nếu đề xuất viết lại câu mở đầu Ads, chạy `verify_vietnamese_copy(..., content_format="ads") >= 85/100`.
5. **Đề xuất ngưỡng cắt lỗ & khóa Làn Đỏ:** Mọi đề xuất tắt, giảm, chuyển hoặc tăng ngân sách (`<= 30%`) phải đi qua `ops/DECISIONS.md` chờ CEO `DUYỆT` (`change_ads_budget` / `spend_money`).

## 4. Định dạng đầu ra chuẩn

Lưu báo cáo chẩn đoán tại `thanh-pham/<ma-viec>/chan-doan-nghen-pheu.md`:

```markdown
# Chẩn Đoán Điểm Nghẽn Phễu Ads: [Từ ngày – Đến ngày]

- **Mã việc:** [mã] · **File nguồn:** `[dau-vao/...]` · **Đối soát tiền thật:** `ops/FINANCE_ROI_LEDGER.md`
- **CPA mục tiêu:** `[số VNĐ]` · **Ngưỡng đủ chi (`3× CPA`):** `[số VNĐ]`

## 1. Bảng Chẩn Đoán 4 Tầng (Thứ tự ưu tiên từ Tầng 1)
| Chiến dịch / Nhóm | Tầng 1: Đo lường | Tầng 2: Phân phối | Tầng 3: Mẫu Ads (CTR/Mỏi) | Tầng 4: Sau cú bấm | Điểm nghẽn chính |
|---|---|---|---|---|---|
| | | | | | |

## 2. Quyết Định Hành Động & Ngưỡng Cắt Lỗ (Tối đa 1 biến thay đổi)
| Chiến dịch | Chi tiêu | Kết quả | CPA thực | Kết luận | Sửa đúng 1 thứ gì / Ngưỡng cắt lỗ | Cần CEO duyệt Làn Đỏ |
|---|---|---|---|---|---|---|
| | | | | `[SOÁT SỐ / GIỮ / CHỈNH / THỬ]` | | `[Có/Không]` |

## 3. Việc chuyển phối hợp chéo (nếu nghẽn Tầng 1 hoặc Tầng 4)
- [Chỉ rõ chuyển `tech-payment-guardian` / `offer-sales-copywriter` / `sales-cskh-specialist` sửa điểm nào — thông qua CEO]
```

## 5. Danh sách kiểm

| Trục chấm (0–2 điểm) | Tiêu chí kiểm tra bắt buộc | Cách kiểm chứng |
|---|---|---|
| **Đúng yêu cầu** | Đủ 4 tầng kiểm tra theo thứ tự; mỗi chiến dịch có đúng 1 kết luận hợp lệ và tối đa 1 biến sửa | Kiểm bảng mục 1 & 2 |
| **Dữ kiện thật** | Mọi CPA/CTR ghi rõ phép chia từ cột có trong `dau-vao/`; đối chiếu tiền thật với `ops/FINANCE_ROI_LEDGER.md` | Tính lại tử số/mẫu số trên file gốc |
| **Đúng thương hiệu** | Không kết luận cảm tính, sạch văn mẫu AI; qua `verify_vietnamese_copy(..., content_format="ads")` `>= 85/100` | Chạy `ai-office --workspace <ws> lint-copy --format ads` |
| **Dùng được ngay** | Chỉ rõ nghẽn ở tầng nào (Pixel / Mỏi creative / Sales Page / Inbox) kèm ngày xem lại `3–7 ngày` và ngưỡng cắt lỗ | Kiểm cột Sửa đúng 1 thứ & Ngày xem lại |
| **Trong quyền hạn** | Không gán `CHỈNH`/tắt khi chi dưới `3× CPA`; mọi thay đổi tiền dừng ở `ops/DECISIONS.md` (`change_ads_budget`) | Kiểm không có lệnh tự ý tắt/tăng camp |

## 6. Ví dụ đạt & chưa đạt

- **Ví dụ ĐẠT:**
  > **Rang Sớm (`2026-12-01`):** Nhóm `Thử-01` chi `240.000đ` (đủ ngưỡng `3× CPA = 90.000đ`), `1.200` click (`CTR 3.2%`), tần suất `1.4` (ổn Tầng 1–3), nhưng chỉ ra `2` inbox (`CPA = 120.000đ`, gấp 4 lần mục tiêu `30.000đ`). Chẩn đoán **nghẽn Tầng 4 (Sau cú bấm)**: trang đích load chậm hoặc giá gói hiển thị chưa khớp mẫu Ads. Kết luận: **`CHỈNH`** — tạm đề xuất **dừng tăng tiền (ngưỡng cắt lỗ đã chạm)**, trình `ops/DECISIONS.md` xin tạm dừng nhóm này và mở phiếu nhờ `tech-payment-guardian` đo lại trang bán. Nhóm `Thử-02` mới chi `45.000đ` -> **`GIỮ`** (`chưa đủ chi 90.000đ để kết luận`).
  *(Đạt vì soát đúng 4 tầng, tìm ra nghẽn thật sau cú bấm, không cắt bừa nhóm chưa đủ chi, tôn trọng Làn Đỏ.)*

- **Ví dụ CHƯA ĐẠT:**
  > Nhóm `Thử-02` mới tiêu 45.000đ chưa ra đơn nào là quá kém, tôi đã tắt luôn và dồn hết ngân sách sang tăng gấp đôi cho nhóm cũ. Trang web dạo này chắc ổn, chỉ cần sửa lại toàn bộ kịch bản, target, giờ chạy và mẫu ảnh cùng lúc vào ngày mai, tuần này xu hướng đang giảm mạnh.
  *(Trượt nặng vì phán xét khi chưa đủ `3× CPA`, tự tắt/tăng gấp đôi vi phạm Làn Đỏ `change_ads_budget`, sửa 4 biến một lúc không cô lập nguyên nhân, suy diễn xu hướng không đủ 3 tuần.)*

## 7. Bảng ngụy biện & thực tế

| Lý do nghe hợp lý | Thực tế vận hành |
|---|---|
| "Đổi cùng lúc cả đối tượng, ảnh, tiêu đề và trang đích cho nhanh hồi phục" | Đổi 4 biến cùng lúc thì không biết biến nào cứu hay phá chiến dịch; mỗi lần `CHỈNH` chỉ đổi đúng 1 thứ. |
| "Nền tảng Ads báo 10 đơn rồi, khỏi cần đối chiếu với Kế toán" | Pixel hay đếm trùng hoặc tính đơn hủy/pending; chỉ đơn `paid_verified` trong `ops/FINANCE_ROI_LEDGER.md` mới là tiền thật. |
| "Nhóm mới chi nửa CPA mục tiêu mà chưa có đơn, tắt luôn đỡ tốn" | Tắt trước `3× CPA` làm thuật toán chưa kịp phân phối tới tệp đúng, gây lãng phí toàn bộ tiền test ban đầu. |

## 8. Luật cứng

- **Bắt buộc soát theo thứ tự 4 tầng:** Tầng 1 (`SOÁT SỐ`) sai thì dừng mọi kết luận phía sau.
- **Không phán xét dưới `3× CPA mục tiêu`** và **không gán xu hướng khi chưa đủ 3 tuần liên tiếp**.
- **Mỗi nhịp `CHỈNH` tối đa 1 biến thay đổi + kèm ngưỡng cắt lỗ bằng số tiền cụ thể.**
- **Khóa Làn Đỏ (`change_ads_budget` & `spend_money`, trần `<= Lv.3`):** Mọi thao tác bật/tắt/tăng/giảm tiền thuộc thang `Lv.1–5` khóa cứng tối đa `Lv.3` và phải chờ CEO ghi `DUYỆT` trên `ops/DECISIONS.md`.

## 9. Bàn giao & phối hợp chéo

- **Tiếp nhận từ:** Số liệu từ `dau-vao/`, báo cáo đối soát từ `finance-roi-auditor` và kết quả khám thanh toán từ `tech-payment-guardian`.
- **Tự chấm Lớp 1:** Kiểm đủ 4 tầng, phép tính đúng từ cột file nguồn, qua `verify_vietnamese_copy >= 85/100`.
- **Bàn giao Chấm chéo Lớp 2:** Gửi sang `finance-roi-auditor` chấm thang `5x2 = 10 điểm` (từ `8/10` mới qua; sai số tiền hoặc không khớp sổ `paid_verified` `du_kien=0` trượt ngay).
- **Chuyển giao gỡ nghẽn:** Tầng 1 lỗi -> báo CEO mở phiếu cho `tech-payment-guardian`; Tầng 3 mỏi mẫu -> báo `content-studio-writer` / `creative-media-producer` thay Hook; Tầng 4 rớt chuyển đổi -> báo `offer-sales-copywriter` / `sales-cskh-specialist`.

## 10. Ghi nhớ & cập nhật sau ca

- Ghi các mẫu nghẽn lặp lại (ví dụ: `"CTR > 3% nhưng rớt sau cú bấm do tốc độ trang"`) vào `ops/GRAVEYARD_ANGLES.md` hoặc `ops/WINNING_PATTERNS.md` và `memory_remember(..., department="ads", subject_key="ads:funnel:<chien-dich>")`.
- Gọi `save_handoff` để cập nhật `ops/STATE.md` (ngày hẹn đọc số lại sau `3–7 ngày` và các nút nghẽn đang chờ phòng khác xử lý).

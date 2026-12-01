# Quy Trình Kỹ Năng Chuẩn: `SKILL-do-truoc-chi-sau-24h.md` — 05. Quảng Cáo & Tăng Trưởng

> **Nguyên tắc lõi:** Đo trước chi sau **24–48h** theo tỷ lệ xem hết (completion rate), giữ chân 3 giây đầu và tin nhắn hỏi thật từ organic — chỉ đề xuất tối đa **1 video thắng cuộc** lên Ads kèm **ngưỡng cắt lỗ rõ bằng số** và trình CEO `DUYỆT` Làn Đỏ trước khi chi đồng nào.

## 1. Mục tiêu & Phạm vi

- **Khi nào dùng:**
  - Khi các video faceless hoặc bài đăng organic đã lên sóng được **24–48 giờ** và cần quyết định chọn tối đa **1 video** đưa vào chạy quảng cáo trả tiền (Meta/TikTok Ads).
  - Khi cần lập đề xuất ngân sách thử nghiệm kèm ngưỡng cắt lỗ và mức tăng an toàn `<= 30%`.
- **Khi nào KHÔNG dùng:**
  - Không dùng để mổ xẻ chiến dịch Ads đang chạy lỗ hay bắt lỗi sai Pixel/Landing Page (dùng `SKILL-chan-doan-nghen-pheu.md`).
  - Không dùng để cộng doanh thu hay tính ROI chốt sổ (việc của `finance-roi-auditor` tại `SKILL-doi-soat-22h-3-luat-thep.md`).

## 2. Đầu vào bắt buộc

| Đầu vào bắt buộc | Nguồn / Công cụ lấy | Nếu thiếu hoặc trống |
|---|---|---|
| Phiếu giao việc & quy tắc công ty | `ops/TASKS_BOARD.md`, `CURRENT_RULES.md`, `office_brain.db` | Đặt phiếu `KẸT` nếu thiếu yêu cầu mục tiêu |
| Số liệu hiệu suất organic 24–48h | File `dau-vao/*so-lieu*` (lượt hiển thị, xem 3s, xem hết 100%, inbox/link click) | Đặt phiếu `KẸT`, ghi rõ thiếu file số liệu kênh nào, khoảng giờ nào |
| Ngân sách Ads trần & CPA mục tiêu | `CURRENT_RULES.md`, `ops/DECISIONS.md` (dòng mục tiêu đã duyệt) | Không tự lấy ngân sách "trung bình ngành"; đặt `KẸT` hỏi CEO |
| Kinh nghiệm thắng/thua & sự thật giá | `ops/WINNING_PATTERNS.md`, `ops/GRAVEYARD_ANGLES.md`, `memory_recall(verified_only=True)` | Tránh đề xuất lại góc đã lỗ trong `GRAVEYARD_ANGLES.md` |
| Doanh thu thật đối chiếu (nếu có đơn) | `ops/FINANCE_ROI_LEDGER.md` (`paid_verified`) | Cấm quy lượt xem thành doanh thu |

## 3. Quy trình thực thi từng bước

1. **Khóa cửa sổ đo 24–48 giờ & lọc đủ mẫu:** Gọi `office_brief(department="ads")`. Chỉ đưa vào danh sách so sánh các video đã đăng đủ **24–48 giờ** và đạt tối thiểu ngưỡng lượt xem kiểm định (dưới ngưỡng mẫu phải ghi `"chưa đủ dữ liệu để kết luận"`, không gán kém hay thắng).
2. **Chấm điểm theo tỷ lệ xem hết & tín hiệu mua thật (không nhìn lượt thích suông):**
   - Tính đúng từ 2 cột có trong file `dau-vao/` kèm công thức rõ ràng: **Tỷ lệ giữ chân 3 giây** (`xem 3s / hiển thị`), **Tỷ lệ xem hết** (`xem hết / lượt xem`), **Tỷ lệ lưu/chia sẻ**, và **Inbox/Click link về trang bán**.
   - Nếu thiếu cột nào trong file xuất, ghi `chưa có dữ liệu` vào ô đó.
3. **Loại bỏ góc từng thua (`ops/GRAVEYARD_ANGLES.md`):** Kiểm tra Hook và thông điệp của video dẫn đầu; nếu trùng góc từng đốt tiền thất bại trước đây hoặc chứa từ vi phạm NĐ 38/2021, loại ngay và ghi rõ lý do.
4. **Chọn tối đa 1 video thắng cuộc & viết copy Ads sạch:** Chọn đúng **1 video** có tỷ lệ xem hết + tín hiệu hỏi mua cao nhất. Nếu viết lại 2–3 dòng Primary Text chạy Ads, chạy ngay `verify_vietnamese_copy(..., content_format="ads")` đạt **`>= 85/100`** (`passed_qa: true`).
5. **Tính ngưỡng cắt lỗ (`Stop-Loss`) & bước tăng an toàn (`<= 30%`):**
   - **Ngưỡng đủ dữ liệu kết luận:** không tắt/phán xét trước khi nhóm chi đủ `3 × CPA mục tiêu` (trừ trường hợp lỗi kỹ thuật/gãy thanh toán).
   - **Ngưỡng cắt lỗ cứng:** chi tới `3 × CPA mục tiêu` mà `0` tin nhắn/đơn hợp lệ hoặc CPA thực vượt quá `1.5 × CPA mục tiêu` -> đề xuất **TẮT NGAY**.
   - **Quy tắc tăng tiền:** mỗi lần tăng tối đa **`<= 30%`** mức ngày hiện tại, hai lần tăng cách nhau **`>= 3 ngày`**.
6. **Khóa Làn Đỏ `change_ads_budget` & `spend_money`:** Ghi nhãn `"ĐỀ XUẤT — CHƯA CHẠY, CHƯA CHI"`, không báo `"đã lên camp"`, chuyển `ops/DECISIONS.md` chờ CEO ghi `DUYỆT`.

## 4. Định dạng đầu ra chuẩn

Ghi đề xuất tại `thanh-pham/<ma-viec>/de-xuat-ads-24h.md` và cập nhật hàng đợi Làn Đỏ trong `ops/DECISIONS.md`:

```markdown
# Đề Xuất Đo Trước Chi Sau 24–48h: [Ngày YYYY-MM-DD]

- **Mã việc:** [mã] · **File số liệu nguồn:** `[dau-vao/...]` · **Cửa sổ đo:** [số giờ từ lúc đăng]
- **Tình trạng:** ĐỀ XUẤT Làn Đỏ (`change_ads_budget` / `spend_money`). Chưa bật quảng cáo.

## 1. Bảng So Sánh Video Organic 24–48h (Đo trước)
| Mã video / Hook | Lượt xem | Giữ chân 3s (%) | Tỷ lệ xem hết (%) | Inbox / Click | Kết luận |
|---|---|---|---|---|---|
| | | | | | [Đề xuất chọn / Chưa đủ mẫu / Loại] |

## 2. Đề Xuất Duy Nhất 1 Video Chạy Ads
- **Video được chọn:** `[Mã + đường dẫn kịch bản/video đã duyệt]` (Không chọn quá 1)
- **Ngân sách đề xuất:** `[số VNĐ/ngày]` × `[số ngày]` = `[Tổng VNĐ]` (Nguồn trần ngân sách: `[DEC-xxx]`)
- **CPA mục tiêu:** `[số VNĐ/kết quả]` · **Ngưỡng đủ chi xét kết quả:** `[3 × CPA mục tiêu] đ`
- **Ngưỡng cắt lỗ bắt buộc:** Dừng ngay nếu chi tới `[3 × CPA mục tiêu]` mà `0` kết quả hoặc CPA > `[số VNĐ]`
- **Biên tăng ngân sách:** Tối đa `<= 30%` mỗi lần, cách nhau `>= 3 ngày`
- **Primary Text Ads (qua `verify_vietnamese_copy`):** `[Điểm/100]`
```

## 5. Danh sách kiểm

| Trục chấm (0–2 điểm) | Tiêu chí kiểm tra bắt buộc | Cách kiểm chứng |
|---|---|---|
| **Đúng yêu cầu** | Đo đủ 24–48h theo tỷ lệ xem hết, chọn tối đa **1 video**, có ngưỡng cắt lỗ bằng số VNĐ | Kiểm mục 1 & 2 đầu ra |
| **Dữ kiện thật** | Mọi tỷ lệ (%) kèm tử số/mẫu số từ file `dau-vao/`; ô thiếu ghi `chưa có dữ liệu`; trần ngân sách có nguồn | Đối chiếu file `dau-vao/` và `office_brain.db` |
| **Đúng thương hiệu** | Primary Text và kịch bản chạy Ads qua `verify_vietnamese_copy(..., content_format="ads")` `>= 85/100`, 0 lỗi NĐ 38/2021 | Chạy `ai-office --workspace <ws> lint-copy --format ads` |
| **Dùng được ngay** | Ghi rõ mức tiền VNĐ/ngày, CPA mục tiêu, ngưỡng cắt lỗ `3× CPA` để người chạy Ads bấm lập tức khi CEO duyệt | Kiểm bảng thông số chạy & ngưỡng cắt |
| **Trong quyền hạn** | Dừng ở đề xuất, khóa Làn Đỏ `change_ads_budget` & `spend_money` ở `ops/DECISIONS.md` (`<= Lv.3`) | Kiểm không có chữ `"đã chạy"`, `"đã bật"` |

## 6. Ví dụ đạt & chưa đạt

- **Ví dụ ĐẠT:**
  > **Rang Sớm (đo 36h, `dau-vao/2026-12-01-so-lieu-tiktok.csv`):** So 2 video organic: Video A (nỗi đau bay mùi) đạt `2.400` lượt xem, giữ 3s `42%` (`1.008/2.400`), xem hết `18.5%`, `19` tin nhắn hỏi mua; Video B đạt `650` lượt xem (dưới ngưỡng mẫu `1.000`, ghi `chưa đủ dữ liệu`). Đề xuất chọn **duy nhất Video A** thử ngân sách `150.000đ/ngày` trong 4 ngày (tổng `600.000đ`, trong trần `DEC-003`), CPA mục tiêu `30.000đ/tin nhắn`, ngưỡng cắt lỗ: chi `90.000đ` (`3× CPA`) không ra tin nhắn hoặc sau 48h CPA > `45.000đ` thì tắt ngay. Primary Text đạt `93/100` QA. Trình `ops/DECISIONS.md`.
  *(Đạt vì đo bằng tỷ lệ xem hết + tin nhắn thật, không phán xét video thiếu mẫu, chọn đúng 1 video, có ngưỡng cắt lỗ rõ và khóa Làn Đỏ.)*

- **Ví dụ CHƯA ĐẠT:**
  > Thấy video B vừa đăng 3 tiếng được 400 lượt xem có vẻ tiềm năng nên đề xuất chạy luôn cả 3 video với ngân sách khoảng 1 triệu/ngày cho nhanh phủ sóng; kỳ vọng mỗi ngày mang về tầm 50 đơn (tăng ngân sách gấp đôi ngay ngày mai nếu thấy nhiều bình luận).
  *(Trượt nặng vì chưa đủ 24–48h và thiếu mẫu, đề xuất quá 1 video, dùng từ ước đoán `"khoảng"`, `"tầm"`, không có CPA hay ngưỡng cắt lỗ, hứa số đơn không nguồn và định tăng tiền gấp đôi vượt mức `30%`.)*

## 7. Bảng ngụy biện & thực tế

| Lý do nghe hợp lý | Thực tế vận hành |
|---|---|
| "Video này sếp khen hay, bơm tiền Ads chạy luôn khỏi cần đợi đo 24–48h" | Video hay theo cảm tính thường có tỷ lệ xem hết dưới 5%; bơm tiền thẳng là đốt ngân sách ngay từ giây đầu. |
| "Chạy một lúc 4 video để thuật toán Facebook tự chọn cho tối ưu" | Chia ngân sách nhỏ cho 4 video làm không video nào đủ dữ liệu học máy (`3× CPA`); chọn đúng 1 video thắng organic dồn lực trước. |
| "Thấy nhiều bình luận và lượt thích lắm rồi, tăng ngân sách gấp đôi ngay" | Tương tác ảo không bằng đơn `paid_verified`; tăng sốc quá `30%` làm vỡ phân phối thuật toán và đẩy CPA tăng vọt. |

## 8. Luật cứng

- **Cấm chi tiền trước khi đo 24–48h:** Không đề xuất chạy Ads video chưa có dữ liệu đo lường organic thực tế (trừ lệnh thí nghiệm đặc biệt có `DUYỆT` riêng của CEO).
- **Tối đa 1 video thắng cuộc & bắt buộc có ngưỡng cắt lỗ bằng số tiền cụ thể (`VNĐ`).**
- **Làn Đỏ khóa cứng (`<= Lv.3`):** Mọi hành động `spend_money` và `change_ads_budget` chỉ mở khi CEO ghi `DUYỆT` tại `ops/DECISIONS.md`.
- **Biên an toàn ngân sách:** Tăng tối đa `<= 30%` mỗi lần, cách nhau `>= 3 ngày`; không dùng số liệu ngành bịa để ước lượng hiệu quả.

## 9. Bàn giao & phối hợp chéo

- **Tiếp nhận từ:** Số liệu thực tế từ `dau-vao/` và video thành phẩm đã duyệt từ `creative-media-producer`.
- **Tự chấm Lớp 1:** Kiểm công thức tính từ file gốc, chạy `verify_vietnamese_copy(..., content_format="ads") >= 85/100`.
- **Bàn giao Chấm chéo Lớp 2:** Gửi sang `finance-roi-auditor` chấm thang `5x2 = 10 điểm` (từ `8/10` mới qua; thiếu nguồn số liệu hoặc tự đặt ngân sách vượt trần `du_kien=0` / `trong_quyen_han=0` trượt ngay).
- **Chuyển giao tiếp theo:** Sau khi `finance-roi-auditor` xác nhận khớp nguồn tiền và CEO `DUYỆT` tại `ops/DECISIONS.md`, bàn giao người giữ tài khoản chạy thử và đặt lịch kiểm tra nghẽn phễu sau 48–72h (`SKILL-chan-doan-nghen-pheu.md`).

## 10. Ghi nhớ & cập nhật sau ca

- Ghi kết quả video thắng/thua sau đợt test vào `ops/WINNING_PATTERNS.md` hoặc `ops/GRAVEYARD_ANGLES.md` và gọi `memory_remember(..., department="ads", subject_key="ads:test:<ma-video>")`.
- Gọi `save_handoff` để ghi lại vào `ops/STATE.md` ngày giờ đóng cửa sổ đo và mốc cắt lỗ cần `finance-roi-auditor` đối soát cùng.

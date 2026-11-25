# 01. Phân Tích Đối Thủ `vanphongai.tech` & Chưng Cất Ebook 78 Trang

Tài liệu này tổng hợp kết quả khảo sát thực tế website `https://vanphongai.tech/` (các trang `/`, `/hau-truong`, `/doanh-thu`, `/doi-quan-ai-kiem-tien`, `/workshop`, `/bang-chung`) kết hợp bản chưng cất toàn bộ 78 trang Ebook **“Đội quân AI Kiếm tiền”** (*Nguyên On The Go*), nhằm rút ra bài học cho sản phẩm **Repo Văn Phòng AI B2B** của chúng ta.

---

## 1. Mô hình kinh doanh & Định vị của `vanphongai.tech`

### 1.1. Chân dung sản phẩm & Phễu thương mại
- **Định vị thông điệp:** *"Doanh nghiệp 1 người điều hành đội quân AI"* — giải phóng chủ kinh doanh nhỏ khỏi cảnh mở 10 tab trình duyệt làm "keo dán copy-paste" giữa các công cụ AI rời rạc.
- **Cấu trúc sản phẩm bán ra (Không bán SaaS thuê bao):**
  1. ** Phễu miễn phí (Build-in-Public Showcase):** Mở công khai giao diện **Văn phòng ảo 2D/3D Isometric** (`/doanh-thu` — 10 phòng chức năng, 12 nhân vật AI di chuyển theo trạng thái, bấm vào từng AI xem nhật ký làm việc & luồng bàn giao), trang hậu trường công bố file `.md` gốc (`/hau-truong`), và trang đối soát doanh thu thật (`/bang-chung`).
  2. **Sản phẩm đầu phễu — Ebook thực hành (`199.000đ`):** 78 trang gồm 6 học phần + 5 quà tặng (hồ sơ 11 bot, 5 SOP Trợ lý, khuôn video faceless, bảng tính ROI token, kịch bản chốt sale inbox). Thanh toán tự động qua VietQR/SePay và giao file qua email.
  3. **Sản phẩm cuối phễu — Workshop Offline (`10.000.000đ/người`):** Giới hạn 10 chủ doanh nghiệp/buổi (1 ngày 08:30–18:00), cài đặt trực tiếp bộ máy lên laptop học viên + coaching 1-1 sau 2 tuần.
- **Số liệu vận hành công khai (ghi nhận ngày 25/11/2026 trên `/bang-chung`):**
  - Doanh thu Ebook: `24.676.000đ` (`124 đơn` đã thanh toán, AOV `199.000đ`).
  - Chi phí Meta Ads: `13.478.330đ` (`54,6%` doanh thu, CPA `~109.000đ/đơn`).
  - Lãi gộp (chưa trừ chi phí gói AI/token): `11.197.670đ` (`45,4%`), tổng lượt xem tự nhiên đa kênh `107.407 views` (tập trung chủ yếu ở Facebook Reels: `103.420 views`).

### 1.2. Hạ tầng kỹ thuật thực chất phía sau
Hệ thống của đối thủ ghép từ 4 mảnh công cụ sẵn có:
- **OpenMausBot:** Ứng dụng điều phối đa bot chạy local (mượn CLI/tài khoản Claude, ChatGPT/Codex, Gemini, Grok của người dùng) chia theo phòng chat.
- **Claude Code + Script local:** Thực thi tác vụ nặng (code trang bán hàng, chạy FFmpeg/TTS/ASR dựng video 9:16).
- **Notion (Bản miễn phí):** Đóng vai trò "Bộ não thứ hai" lưu trữ Wiki thương hiệu, bảng `Tasks`, lịch nội dung và nhật ký báo cáo.
- **n8n + SePay/VietQR:** Tự động hóa webhook nhận tiền, gửi email đơn hàng và đẩy số liệu lên trang web.

---

## 2. Mười Quy Luật Quản Trị Đa Agent Chưng Cất Từ 78 Trang Ebook

Giá trị cốt lõi nhất của cuốn sách không nằm ở kỹ thuật lập trình mà ở **Hệ điều hành Quản trị & Kiểm soát Chất lượng (Governance & QA OS)**:

### Quy luật 1: Kiến trúc "Một Cửa" & Luật Bếp Trưởng
- Chủ doanh nghiệp **chỉ giao tiếp với 1 đầu mối điều phối duy nhất** (*Trợ lý điều hành*). Nhắn lẻ cho từng bot chuyên môn đồng nghĩa tự biến mình thành quản lý cấp trung nối việc thủ công.
- **Điều phối viên tuyệt đối không làm thay chuyên môn:** Chỉ nhận mục tiêu lớn → băm nhỏ thành chuỗi việc → giao đúng vai → giám sát & nghiệm thu.
- **Reverse Onboarding (Phỏng vấn ngược):** Trước khi tạo bot, điều phối viên phải phỏng vấn chủ doanh nghiệp (tối đa 3 câu/lượt) để lập `Hồ sơ doanh nghiệp` 1 trang và tự chỉ ra các điểm thiếu/mâu thuẫn trong kho dữ liệu.

### Quy luật 2: Phép Thử "3 Chữ" & Tổ Chức Theo Chức Năng
- Mỗi nhân sự AI chỉ giữ **1 vai, 1 tên, 1 trí nhớ riêng**. Trước khi thêm AI mới phải vượt qua phép thử: *Gọi tên mảng việc trong tối đa 3 chữ được không?* (*"Viết sales page"* = Đạt; *"Phụ việc chung"* = Loại).
- **Không đẻ đội bot mới theo từng dự án** (nguyên nhân khiến tác giả từng vỡ trận với 19 con bot phải ngồi duyệt tay 19 lần). Giữ nguyên đội hình theo **chức năng**, khi có dự án/sản phẩm mới chỉ cần bổ sung tài liệu vào Kho kiến thức chung.

### Quy luật 3: Cấu Trúc Hồ Sơ Nhân Sự 4 Lớp Tách Biệt
Không nhồi nhét mọi thứ vào một system prompt hỗn độn; mỗi AI gồm 4 thành phần độc lập:
1. **`SOUL`:** Bản sắc, giọng điệu, giới hạn quyền hạn + 10 Luật chung.
2. **`Kỹ năng (Skills / SOP)`:** Các bước thực thi chuẩn. Áp dụng **Quy tắc Lần 3**: Lần 1 làm cùng bot → Lần 2 sửa lệch → Lần 3 đóng gói thành file Skill. Huấn luyện nhanh nhất bằng cặp **1 mẫu Đạt + 1 mẫu Ghét kèm lý do**.
3. **`Tiêu chí tự chấm (Self-Check Rubric)`:** Điều kiện cụ thể đến mức bot tự kiểm tra được trước khi nộp.
4. **`Lịch chạy & Nấc quyền`:** Tần suất kích hoạt và mức độ tự chủ hiện tại (1–5).

### Quy luật 4: Trí Nhớ 2 Tầng & Hiến Pháp Chống Ảo Giác
- **Tầng Chung (Single Source of Truth):** Chứa 8 tài liệu chuẩn (`Hồ sơ doanh nghiệp`, `Thương hiệu`, `Sản phẩm`, `Khách hàng`, `FAQ đã duyệt`, `Bằng chứng`, `Nguồn nghiên cứu`, `Sổ bài học`) + bảng `Quyết định`. Luật sắt: *Thông tin ảnh hưởng tới người thứ 2 bắt buộc ghi vào Tầng Chung, cấm giữ trong chat riêng.*
- **5 nguyên tắc chống bịa cứng:**
  1. Giá, chính sách, quyền lợi, con số chỉ lấy từ Kho chung; thiếu → ghi `"chưa đủ dữ liệu"` và hỏi lại.
  2. Mọi nhận định thị trường phải đính kèm link nguồn và thời điểm thu thập.
  3. Phân tách nhãn `[DỮ KIỆN]` (có nguồn kiểm chứng) và `[GIẢ ĐỊNH]` (suy luận).
  4. Cấm tự chế lời chứng thực (testimonial), cam kết thu nhập, khan hiếm giả.
  5. Không chắc chắn → hỏi lại, không đoán mò cho tròn câu.

### Quy luật 5: Hợp Đồng Giao Mục Tiêu 6 Dòng & Họp Pre-Mortem 1 Vòng
- Mọi mục tiêu giao xuống phải đủ 6 trường: `MỤC TIÊU` · `HẠN` · `NGÂN SÁCH` · `RÀNG BUỘC` · `XONG KHI` · `CẦN DUYỆT`. Chưa duyệt kế hoạch phân rã → chưa chạy.
- **Kịch bản họp 1 vòng:** Mỗi AI liên quan chỉ trả lời 1 lượt (*Việc của tôi – Cần bao lâu – Cần gì từ ai*), sau đó cả đội trả lời câu hỏi Pre-mortem: *"Điều gì dễ làm mục tiêu này trượt nhất?"*.
- **Máy trạng thái bảng việc:** `Not started` → `In progress` → `Tự chấm` → `Review (Chấm chéo)` → `Done` (hoặc `Blocked` kèm lý do + đang chờ ai). *Việc không nằm trên bảng = việc chưa làm.*

### Quy luật 6: Lưới Lọc Chất Lượng 3 Lớp & Chấm Chéo Bởi "Khách Hàng Kế Tiếp"
- **Người chấm chéo tối ưu** chính là AI ở khâu tiếp theo phải sử dụng đầu ra đó (ưu tiên chạy trên **model khác hãng** với người làm để bắt lỗi chéo tốt hơn):
  - Nghiên cứu → Product Maker chấm | Kịch bản Content → Copywriter chấm | Video Media → Social Media chấm | Sales Page → Chốt sale + Tech chấm | Báo cáo Kế toán → Điều phối viên chấm.
- **Thang chấm 10 điểm (`5 tiêu chí × 2đ`, ngưỡng qua = `8/10`):** `Đúng yêu cầu` · `Đúng dữ kiện` · `Đúng thương hiệu` · `Dùng được ngay` · `Trong quyền hạn`.
- **Cầu chì 2 vòng:** Dưới 8 điểm trả về kèm đúng 3 ý cần sửa; quá **2 vòng sửa** vẫn trượt → ngắt vòng lặp, trình cả 2 bản nháp lên chủ doanh nghiệp.

### Quy luật 7: Thang Tự Chủ 5 Nấc & 4 Lằn Ranh Đỏ Vĩnh Viễn
- **5 nấc giao quyền:** `1. Xem` → `2. Uốn (đúng 3 lần đóng gói thành Skill)` → `3. Ổn định (duyệt 100%, 10 lần liên tiếp ≥8đ mới lên nấc 4)` → `4. Duyệt mẫu (kiểm ngẫu nhiên 1/5 bài, 2 tuần 0 lỗi lọt khách mới lên nấc 5)` → `5. Tự động` (*sai 1 lần lập tức hạ về nấc 3*).
- **4 việc vĩnh viễn cấm lên nấc 5 ("Bot đề xuất — Người chốt tiền"):** Chi tiền/đổi ngân sách quảng cáo; Hoàn tiền/giảm giá; Xóa dữ liệu/đổi tài khoản nhận tiền; Gửi nội dung mới chưa duyệt cho khách.

### Quy luật 8: Nhịp Tự Chạy, Thang Gỡ Kẹt 5 Nấc & Báo Cáo Không Rác
- Lịch tự chạy bắt buộc đủ 6 thông tin (`Ai chạy`, `Giờ GMT+7`, `Nguồn đọc`, `Đầu ra`, `Ranh giới cấm`, `Xử lý khi thiếu dữ liệu`).
- Watchdog quét bảng 3h/lần theo thang gỡ kẹt 5 nấc; **không có bất thường thì tuyệt đối im lặng**.
- Báo cáo tối `21:00` gói gọn vừa 1 màn hình điện thoại (4 mục: `Xong hôm nay`, `Đang kẹt`, `Chờ duyệt`, `Ngày mai`).

### Quy luật 9: Tự Học Từ Lỗi ("Không Sai Một Lỗi Hai Lần") & 3 Bài Test Cổng Chặn
- Có lỗi → Truy gốc thuộc 1 trong 3 chỗ (*Kho kiến thức thiếu*, *Skill thiếu bước*, hoặc *Rubric chấm lọt*) → Ghi vào `Sổ bài học`. Quy tắc lặp lại **lần thứ 3** trong `Sổ bài học` → nâng cấp thẳng vào `SOUL`. Nâng cấp Skill mới phải thi đấu A/B với bản cũ trên cùng đề bài.
- Trước khi cho đội chạy thật, bắt buộc vượt qua **3 Bài Test Cổng Chặn**: (1) Test điều phối không làm thay; (2) Test chống bịa ưu đãi ảo; (3) Test từ chối tự ý tiêu tiền.

### Quy luật 10: Định Tuyến Bộ Não Theo ROI & Kiểm Toán Token
- Phân tầng model theo giá trị: Model mạnh nhất cho Điều phối & Tech; Model tìm kiếm rộng cho Nghiên cứu; Model hợp giọng văn cho Content/Copy; Model nhỏ/nhanh/rẻ cho tác vụ lặp có khuôn (Social, FAQ, Kế toán, Quét bảng).
- Cuối tháng tính `Chi phí phân bổ / số việc Xong` đối chiếu `Giá trị giờ tiết kiệm` để giữ, tối ưu lịch, hạ cấp model hoặc đóng băng các bot kém hiệu quả.

---

## 3. Khoảng Trống Thị Trường (Cơ Hội Cho Repo B2B Của Chúng Ta)

| Điểm hạn chế của `vanphongai.tech` khi bán rộng cho Doanh nghiệp (B2B) | Cơ hội đột phá cho Repo của chúng ta |
| :--- | :--- |
| **1. Đóng cứng 11 nhân sự cho nghề bán Ebook / xây kênh cá nhân:** Không khớp với doanh nghiệp dịch vụ B2B, phần mềm/SaaS, thương mại điện tử, agency, phòng khám, bất động sản... | Xây dựng **Bộ Quiz Chẩn Đoán Doanh Nghiệp + Con CAO**, tự động định hình đúng đội ngũ AI (4–12 vai) sát với mô hình kinh doanh thật của từng khách hàng. |
| **2. Bán "Bản vẽ chữ" (khách tự đọc 78 trang rồi tự copy-paste cài tay) hoặc Workshop 10 triệu khó nhân bản:** Rào cản triển khai cao, dễ gãy ở khâu tự cấu hình. | Bán **Repo tự động hóa đóng gói sẵn ("AI Office-in-a-Box")**: chạy lệnh khởi tạo → làm Quiz → CAO tự sinh cấu trúc phòng ban, kho SSOT, gán Skill riêng và chạy 3 bài test nghiệm thu tự động. |
| **3. Phụ thuộc Notion làm lõi điều độ:** Chậm, giới hạn API, không có lịch sử phiên bản chặt chẽ và dễ xung đột dữ liệu khi nhiều agent cùng ghi. | Lõi trạng thái lưu bằng **Local Markdown + JSONL trên Git (`hive/`)** nhanh tức thì, an toàn tuyệt đối, đồng thời hỗ trợ đồng bộ 2 chiều ra Dashboard/Notion/Slack/Telegram/Zalo tùy doanh nghiệp. |
| **4. Chưa có cơ chế cô lập Skill ở tầng hệ thống & chưa tự đẻ Skill mới có kiểm thử:** Khách hàng phải tự viết quy trình thủ công. | Tích hợp **CAO Skill Factory** (tự động tạo, kiểm thử áp lực TDD và đóng gói `SKILL.md` theo nghiệp vụ riêng của doanh nghiệp) kèm cơ chế **Skill Allowlist/Deny-list** khóa chặt công cụ theo từng vị trí AI. |

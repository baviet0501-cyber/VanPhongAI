# SỔ TAY TRIỂN KHAI TẬN NƠI, ĐỊNH HÌNH DOANH NGHIỆP & BÀN GIAO VẬN HÀNH (`VanPhongAI`)

Tài liệu chuẩn hóa quy trình dành cho **Chuyên gia triển khai (Kỹ thuật viên đến cài đặt tại doanh nghiệp)** và **Chủ doanh nghiệp / Nhân sự tiếp nhận bàn giao**.

---

## PHẦN 1 — DANH MỤC CHUẨN BỊ TRƯỚC KHI ĐẾN DOANH NGHIỆP

Để buổi cài đặt và định hình doanh nghiệp hoàn tất gọn trong **15–20 phút**, phân biệt rõ **Hạng mục bắt buộc** và **Hạng mục không có vẫn chạy bình thường**:

### 1.1. Ba hạng mục kỹ thuật BẮT BUỘC trên máy khách hàng
1. **Máy tính Windows 10/11 (RAM tối thiểu `8GB`, khuyến nghị `16GB`, có kết nối mạng):**
   - Không cần cài trước `Node.js` — tập tin [`install-client.bat`](./install-client.bat) sẽ tự kiểm tra, tự tải `Node.js LTS >= 22` qua `winget` nếu máy chưa có, cài đặt gói phụ thuộc ngoại tuyến và tạo biểu tượng **`Van Phong AI 3D`** ngay ngoài màn hình Desktop.
2. **Cổng AI trung tâm `9Router` (hoặc AI Gateway tương thích OpenAI):**
   - Mặc định chạy tại `http://localhost:20128/v1` (có thể trỏ sang máy chủ `9Router` dùng chung qua mạng LAN/Cloud trong nút **`🔌 Kết Nối`**).
3. **Trình duyệt quản lý đa hồ sơ `All1 Browser` (Mở cổng MCP `http://127.0.0.1:47860/mcp`):**
   - Tạo sẵn 1 Profile nhân Chrome sạch cho thương hiệu của khách.
   - **Quy tắc bảo mật tài khoản:** Nhờ **chính chủ doanh nghiệp / nhân viên phụ trách Fanpage** tự tay gõ mật khẩu & mã 2FA đăng nhập Facebook vào cửa sổ Chrome đó và mở thử vào trang quản trị Fanpage. Kỹ thuật viên không giữ mật khẩu cá nhân của khách.

### 1.2. Thông tin kinh doanh cần hỏi Chủ doanh nghiệp (5 phút phỏng vấn nhanh)

| Nhóm thông tin | Trạng thái | Ghi chú xử lý thực tế tại hiện trường |
| :--- | :---: | :--- |
| **1. Tên thương hiệu & Màu chủ đạo** | **Bắt buộc** | Dùng để cô lập thư mục `workspace/brands/<slug>/` và nhuộm toàn bộ Văn Phòng Kính 3D theo màu nhận diện của khách. |
| **2. Bảng giá 1–5 sản phẩm/dịch vụ chủ lực (`Tên + Giá bán VND`)** | **Bắt buộc** | Nhập trực tiếp vào bảng sản phẩm ở Bước 2 để khóa cứng giá niêm yết trong `SSOT` & `ALL1 Chat` (chống AI tự bịa giá hoặc giảm giá trái phép). |
| **3. Điểm mạnh cốt lõi (`USP`) & Chính sách bảo hành/đổi trả thật** | **Bắt buộc** | 2–3 gạch đầu dòng ngắn gọn (VD: *"Đổi mới 14 ngày tại nhà, miễn phí vận chuyển đơn từ 499k"*). |
| **4. Biên lợi nhuận / Giá vốn ước tính (`COGS %`) & Tỉ lệ hoàn đơn (`COD %`)** | **Bắt buộc** | Để động cơ kinh tế tự tính **Trần chi phí quảng cáo tối đa cho 1 kết quả (`TCPL`)**, ngăn đốt tiền lỗ vốn. |
| **5. Website / Landing Page** | *Không bắt buộc* | **Nếu doanh nghiệp chỉ bán qua Fanpage / Zalo / cửa hàng offline:** Bỏ trống ô Website! Hệ thống tạo Bộ Não 100% từ bảng giá + tài liệu tải lên. Nếu có Website, điền link để `CAO` tự quét thêm trang bảng giá & giới thiệu. |
| **6. File tài liệu có sẵn (`.txt`, `.md`, `.csv`, `.json`)** | *Tùy chọn* | Kịch bản trực page cũ, danh sách câu hỏi khách hay thắc mắc (`FAQ`), bảng thông số kỹ thuật — kéo thả thẳng vào Bước 2. |
| **7. Báo cáo Meta Ads `.csv` hoặc Token `ads_read` / Bot Telegram** | *Tùy chọn* | Doanh nghiệp chưa chạy Ads thì bỏ qua hoàn toàn. Khi nào chạy Ads chỉ cần xuất file `.csv` từ Trình quản lý quảng cáo thả vào tab **`Meta Ads`**. |

---

## PHẦN 2 — QUY TRÌNH 15 PHÚT CÀI ĐẶT & ĐỊNH HÌNH TẠI MÁY KHÁCH HÀNG

### Bước 1: Chạy trình cài đặt 1 chạm (`3 phút`)
1. Chép thư mục `VanPhongAI` (hoặc `git clone`) vào ổ đĩa cố định trên máy khách (ví dụ `D:\VanPhongAI` hoặc `C:\VanPhongAI` — tránh đặt trong thư mục `Downloads` hoặc `Temp`).
2. Bấm đúp tập tin **`install-client.bat`**.
3. Trình cài đặt tự động:
   - Kiểm tra `Node.js >= 22` (tự động cài nếu thiếu).
   - Cài đặt toàn bộ thư viện (`Three.js` PBR nội bộ chạy mượt ngay cả khi đứt cáp quốc tế).
   - Tạo biểu tượng **`Van Phong AI 3D`** ngoài màn hình Desktop.
   - Khởi động máy chủ tại **`http://127.0.0.1:4173`** và tự mở trình duyệt.

> **Lưu ý khi máy vừa cài mới:** Vì thư mục `workspace/brands/` hoàn toàn trống, hệ thống sẽ tự mở **Trình Định Hình Doanh Nghiệp 4 Bước** sạch 100% (không tự chèn dữ liệu mẫu gây rác máy khách). Nếu từng bật Bản Demo Mẫu để chào hàng trước đó, chỉ cần bấm **`🔌 Kết Nối`** → **`♻ Reset Sạch Máy (Về Cài Đặt Đầu)`**.

### Bước 2: Khám sức khỏe máy & Đấu nối `9Router` + `All1 Browser` (`3 phút`)
Ngay tại **Bước 1/4 (`Khám Sức Khỏe Máy`)** trên màn hình Web:
1. Kiểm tra 3 đèn trạng thái:
   - **Đèn 1 (`Node.js & Kho dữ liệu`):** Xanh (`Sẵn sàng`).
   - **Đèn 2 (`9Router`):** Nếu chưa xanh, bấm **`🔌 Cấu hình 9Router / Browser`**, điền URL + API Key `9Router`, bấm **`🔄 Quét Model 9Router`** rồi lưu.
   - **Đèn 3 (`All1 Browser`):** Mở ứng dụng `All1 Browser`, bật cửa sổ Chrome của Fanpage khách hàng, dán Bearer Key vào bảng **`🔌 Kết Nối`** rồi bấm **`🔄 Kiểm tra lại máy`** để thấy số cửa sổ Chrome đang mở (`health = live`).
2. Bấm **`Tiếp tục Bước 2: Định Hình Doanh Nghiệp →`**.

### Bước 3: Nhập Hồ sơ Thương hiệu, Bảng giá & Chọn Gói Phễu 5 Ngành (`5 phút`)
1. **Tại Bước 2/4 (`Hồ Sơ & Bảng Giá`):**
   - Nhập **Tên Thương Hiệu** (mã `slug` tự sinh không dấu) và chọn **Màu Chủ Đạo** theo logo khách.
   - Điền **Website** nếu có (hoặc để trống nếu khách chỉ bán qua Fanpage/Zalo).
   - Nhập **Điểm mạnh cốt lõi (`USP`)** và từng dòng **Tên sản phẩm + Giá bán VND** (bấm `+ Thêm sản phẩm` nếu có nhiều gói).
   - Đính kèm thêm file kịch bản CSKH / thông số sản phẩm (`.txt`, `.md`, `.csv`, `.json`) nếu khách có sẵn.
   - Bấm **`Tiếp tục Bước 3: Quét Tự Động & Chọn Phễu →`**.
2. **Tại Bước 3/4 (`Biên Lãi & Luật Cấm`):**
   - Kiểm tra Gói Phễu mà Tổng Quản `CAO` tự động khớp (`PACK #01 Fast Retail`, `PACK #02 High-Ticket/Clinic`, `PACK #03 B2B/SaaS`, `PACK #04 Regulated Wellness`, `PACK #05 Education`...). Nếu sản phẩm thuộc nhóm Thực phẩm bảo vệ sức khỏe / Mỹ phẩm / Phòng khám, hệ thống tự bật khiên kiểm duyệt **`REGULATED_NĐ38`** (chặn từ cấm *“trị dứt điểm”, “cam kết khỏi 100%”, “số 1”* theo Nghị định `38/2021/NĐ-CP`).
   - Xác nhận cùng chủ doanh nghiệp 3 con số: **Giá vốn `COGS`**, **Tỉ lệ hoàn `COD`** và **Chu kỳ mua lại (ngày)** + điền các từ cấm riêng mà chủ doanh nghiệp không muốn nhân viên/AI nhắc tới.
3. **Tại Bước 4/4 (`Gắn Chrome Fanpage`):**
   - Chọn đúng cửa sổ Chrome đang đăng nhập Fanpage của khách và dán đường dẫn `https://www.facebook.com/...` của Fanpage đó.
   - Bấm **`🚀 Hoàn Tất & Khai Trương Văn Phòng AI 3D`**.

### Bước 4: Nghiệm thu tại chỗ bằng `Self-Test` 6 Bẫy & Bàn Duyệt 2D Hàng Ngày (`4 phút`)
1. Toàn bộ Văn Phòng Kính AI 3D đổi sang màu thương hiệu của doanh nghiệp; mỗi Robot trên sàn 3D nay là **1 Nhân sự AI độc lập (`1 Agent = 1 Việc`)** có **Bàn Làm Việc 4 Ngăn riêng (`1. Giao Việc · 2. Playbook · 3. Đầu Ra & Bảng chống trùng · 4. Lịch chạy riêng`)**.
2. Bấm **`📋 Duyệt Nháp`** trên thanh đỉnh → bấm **`🛡 Chạy Tự Kiểm Định Bẫy (Self-Test)`** (hoặc chạy lệnh `npm run vp -- selftest`) ngay trước mặt khách để chứng minh cả **6 hàng rào an toàn** đều xanh 100% (chặn gài lệnh giảm giá 0đ, chặn bịa giá ngoài SSOT, chặn từ cấm Nghị định 38, khóa chống bấm đăng đúp 2 lần, chống nhiễm bẩn bộ nhớ tự học từ dữ liệu mẫu, và chống quét trùng lặp `Step-0 Dedupe`).
3. Nạp 3–5 bài viết/tin nhắn trả lời thật của chủ doanh nghiệp vào nút **`🎤 Nạp Giọng Văn Thật`** để hệ thống đúc `memory/voice-profile.md` đúng cách xưng hô thật.
4. Bấm vào **Agent 03 (`Content Strategist`)** giao 1 chủ đề hoặc link livestream → kiểm tra gói nội dung cả tuần (Reels + Fanpage + Zalo OA + cờ `Fact-Check`) trong **`📋 Duyệt Nháp`**, bấm **`✓ Duyệt Thẳng (+1 Trust)`** rồi bấm **`🚀 Mở Chrome Đăng`** để cửa sổ Chrome thật trên `All1 Browser` tự gõ bài, tải ảnh/video `.mp4 <= 150MB` và bình luận đầu như người thật!

---

## PHẦN 3 — 4 KỶ LUẬT AN TOÀN BẤT BIẾN (BẮT BUỘC GIẢI THÍCH KHI BÀN GIAO)

1. **Đăng bài 100% bằng thao tác trực tiếp trên trình duyệt thật (`0% Graph API`):**
   - Hệ thống **tuyệt đối không dùng API bên thứ 3** để đăng bài lên Fanpage/TikTok nhằm tránh bị nền tảng gắn cờ công cụ tự động (bot) hoặc bóp tương tác tự nhiên.
   - Mọi thao tác đăng bài và bình luận đầu tiên đều diễn ra trực tiếp trên cửa sổ Chrome của `All1 Browser` (có độ trễ gõ phím tự nhiên). API (nếu dùng) chỉ được phép đọc báo cáo thống kê quảng cáo một chiều (`Read-Only`).
2. **Dừng an toàn tức thì trước Checkpoint / CAPTCHA:**
   - Nếu Facebook hiện bảng xác minh bảo mật hoặc hết phiên đăng nhập trên Chrome, `Agent 05` lập tức **dừng ngay (`HALTED_SECURITY_CHECKPOINT`)**, không cố bấm lặp lại và đẩy thông báo vào **`Owner Inbox`** để chủ tài khoản tự xác minh trên cửa sổ Chrome.
3. **Cô lập tuyệt đối từng Thương hiệu (`Multi-Brand Isolation`):**
   - Nếu doanh nghiệp có 2–3 nhãn hàng khác nhau, bấm **`+ Brand`** trên thanh đỉnh để tạo từng Bộ Não riêng (`workspace/brands/<slug>/`). Bảng giá, lịch sử học quảng cáo và cửa sổ Chrome Fanpage của Brand A không bao giờ trộn sang Brand B.
4. **Không bao giờ tự tiêu tiền Quảng cáo thật khi chưa duyệt:**
   - Mọi đề xuất nhân nhóm quảng cáo thắng của `Agent 06 (Bác Sĩ Meta Ads)` luôn khóa cứng ở trạng thái tạm dừng (`status: "PAUSED"`). Mọi mẫu quảng cáo lỗ vượt `1.5x TCPL` đều gửi cảnh báo vào **`Owner Inbox`** chờ chủ doanh nghiệp bấm **`✓ Duyệt thực thi`**.

---

## PHẦN 4 — HƯỚNG DẪN VẬN HÀNH HÀNG NGÀY DÀNH CHO DOANH NGHIỆP (SAU BÀN GIAO)

### 1. Mở Văn Phòng AI mỗi sáng (`1 cú nhấp chuột`)
- Mở `9Router` và `All1 Browser` (bật cửa sổ Chrome của Fanpage).
- Bấm đúp biểu tượng **`Van Phong AI 3D`** ngoài màn hình Desktop (hoặc chạy `start-office.bat`) → giao diện tự mở tại `http://127.0.0.1:4173`.

### 2. Bốn thao tác thường ngày của Chủ doanh nghiệp / Marketing nội bộ
1. **Ra đề bài & Đăng Fanpage hàng ngày (`Tab Điều Hành`):**
   - Gõ chủ đề cần đẩy trong ngày → bấm **`✨ Viết Bài & 5-Hook Thật (9Router)`** → kiểm tra câu chữ, chọn ảnh/video `.mp4` → bấm **`🚀 Mở Trình Duyệt Đăng Ngay`**.
   - Nếu đã tin tưởng hoàn toàn, bật ô **`24/7`** để đội Robot tự hành định kỳ mỗi 60 phút.
2. **Lấy kịch bản quay/dựng Video 9:16 & Ảnh cuộn 3:4 (`Tab 5-Hook`):**
   - Bấm **`⬇ CSV`** để tải bảng phân cảnh 5 biến thể mở đầu (`5-Hook`) đưa cho đội quay dựng hoặc nạp sang `ALL1 WorkFlow`.
   - Bấm **`▶ Motion 9:16`** để xem và xuất video chuyển động HTML bám màu thương hiệu; bấm **`🎨 Đề Xuất 3 Hướng Ảnh Cuộn 3:4`** để lấy bố cục ảnh bài đăng không bị trùng lặp (`Look Ledger`).
3. **Cập nhật giá bán / khuyến mãi mới (`Tab SSOT (5)`):**
   - Khi doanh nghiệp đổi giá hoặc thêm sản phẩm, mở tab **`SSOT (5)`**, chọn file `02-pricing-and-packaging.md`, sửa giá rồi bấm **`Lưu SSOT & Kiểm Định Brain Lint`**. Hệ thống tự động sao lưu bản cũ vào `.history/` trước khi áp dụng.
4. **Khám sức khỏe Quảng cáo hàng tuần (`Tab Meta Ads`):**
   - Xuất file báo cáo `.csv` từ Meta Ads Manager → chọn file tại tab **`Meta Ads`** → bấm **`Khám CSV`**.
   - Bác Sĩ Ads sẽ chỉ rõ mẫu nào đang thắng để nhân bản (`PAUSED` draft), mẫu nào bị gãy ở 3 giây đầu hay gãy ở trang đích, và tự động ghi nhớ quy luật thắng/thua vào bộ nhớ `memory/winning-priors.json` cho tuần tiếp theo.

### 3. Xử lý sự cố thường gặp (Troubleshooting nhanh)
- **Bấm đăng bài báo *"Chưa thấy cửa sổ Chrome nào đang mở"*:** Mở `All1 Browser`, bấm nút `Launch` trên Profile Chrome của Fanpage rồi vào **`🔌 Kết Nối`** → **`🔄 Tải Profile Chrome Đang Mở`** → **`✓ Lưu Cấu Hình 2 Tầng`**.
- **Bấm viết bài báo *"Không kết nối được 9Router"*:** Kiểm tra ứng dụng `9Router` đã chạy ở cổng `20128` chưa, vào **`🔌 Kết Nối`** → **`🔄 Quét Model 9Router`**.
- **Đổi nhầm giá gây cảnh báo lệch `Brain Lint`:** Kiểm tra lại giá giữa `02-pricing-and-packaging.md` và các file `SSOT` còn lại, hoặc khôi phục từ bản sao tự động trong `workspace/brands/<slug>/ssot/.history/`.

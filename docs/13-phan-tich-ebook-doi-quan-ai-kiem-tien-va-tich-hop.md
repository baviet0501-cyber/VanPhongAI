# Cẩm Nang 13: Giải Phẫu Ebook *"Đội Quân AI Kiếm Tiền"* (78 Trang) & Bản Đồ Nâng Cấp Lên Văn Phòng AI 2D/3D VPS 24/7

> **Nguồn phân tích:** Đọc toàn văn 78/78 trang tệp `Doi-Quan-AI-Kiem-Tien.pdf` (*Nguyên On The Go — vanphongai.tech*, mô hình 11 nhân sự AI trên `OpenMausBot + Notion`).
> **Mục tiêu:** Chắt lọc 100% tinh hoa quy trình điều hành & kiếm tiền thực chiến tại thị trường Việt Nam từ cuốn sách, chỉ rõ nguyên nhân kỹ thuật khiến mô hình gốc trong sách bị "hay quên", và đặc tả cách mã hóa thẳng các quy trình này thành cơ chế tự động trong kho mã nguồn **VN AI Office `2D Pixel ↔ 3D Voxel Diorama` (VPS 24/7 + Claude 20x)**.

---

## 1. Đánh Giá Tổng Quan: Điểm Mạnh Xuất Sắc vs. Điểm Nghẽn Hạ Tầng Của Ebook

### 1.1. Giá Trị Thực Chiến Đắt Giá Nhất Của Cuốn Sách
Khác với các tài liệu lý thuyết AI chung chung, cuốn ebook được đúc kết từ nỗi đau quản trị thật của người từng vận hành bộ máy >50 nhân sự rồi thu gọn về **Doanh nghiệp 1 người điều hành Đội AI**. Giá trị lớn nhất của sách không nằm ở công cụ `OpenMausBot`, mà nằm ở **Kỷ luật Điều hành & Dây chuyền Kiếm tiền khép kín**:
- Đổi tư duy từ **"Làm thuê cho AI"** (người dùng tự copy-paste nối giữa 5–10 tab AI ở Cấp độ 2) sang **"Điều hành Đội AI"** (Cấp độ 4: tốn `25–55 phút/ngày` để đặt mục tiêu, duyệt ngoại lệ và chốt tiền).
- Xây dựng **luật phối hợp cực kỳ chặt chẽ**: Một cửa duy nhất (`Trợ lý điều hành` chỉ chia việc, cấm làm thay, giao việc tối đa 2 tầng `Trợ lý -> Nhân sự -> Dừng`), **Tự chấm → Chấm chéo ngược chiều dây chuyền (`5×2 = 10 điểm`) → Chủ duyệt**, và **Thang giao quyền 5 nấc (`Xem -> Uốn -> Ổn định -> Duyệt mẫu 1/5 -> Tự động`, sai 1 lần rớt thẳng về nấc 3)**.
- Đóng gói trọn vẹn **2 Phòng ban ra tiền thật tại Việt Nam**: Dây chuyền `1 video/ngày` (Nghiên cứu 08:00 có link nguồn → Kịch bản `Hook 0-3s / Story 3-45s / Offer 45-60s` → Khuôn video faceless "một khung hình" `1080×1920` → Đo 24–48h theo tỷ lệ xem hết rồi mới đề xuất ads kèm ngưỡng cắt lỗ) kết hợp dây chuyền `Sales Page 9 phần + Thanh toán tự động VietQR/SePay 3 giờ sáng + Inbox 2 tầng xử lý 8 lời từ chối + Đối soát Kế toán 22:00`.

### 1.2. Vì Sao Làm Đúng Theo Ebook Với `OpenMausBot + Notion` Vẫn Bị "Hay Quên"?
Khi triển khai thực tế ở cường độ cao, kiến trúc kỹ thuật trong ebook bộc lộ **5 nút thắt vật lý** (chính là lý do bạn gặp lỗi mất trí nhớ ở đầu dự án):

| Nút Thắt Trong Ebook (`OpenMausBot + Notion`) | Nguyên Nhân Kỹ Thuật Gốc | Giải Pháp Triệt Để Trong `VN AI Office 2D/3D VPS` Của Ta |
| :--- | :--- | :--- |
| **1. Trí nhớ dựa vào "lời dặn trong Prompt"** (*Trang 28–29, 53: dặn bot tự ghi/đọc Notion*) | Khi ngữ cảnh chat dài hoặc bị cắt (`compaction`), LLM quên gọi MCP Notion; Notion API giới hạn `3 req/s` dễ nghẽn khi nhiều bot cùng quét; tìm kiếm chữ Việt của `OpenMausBot` trượt `đ/Đ` và không dấu. | Cưỡng chế phần cứng bằng **Claude Hooks (`memory_shield_hook.py`)** + **Bộ nhớ Đa thời gian SQLite `VN-FTS5 + E5-Small INT8`** (`100% Hit@1`, `0%` rò rỉ giá cũ, `14,7 ms` trên NVMe VPS) + tùy chọn đồng bộ 2 chiều ra Notion/Obsidian để xem trên điện thoại. |
| **2. Chạy trên Laptop/Mac mini cắm sạc ở nhà** (*Trang 4, 16, 24*) | Mất điện, đứt cáp mạng gia đình, hệ điều hành ngủ/cập nhật là toàn bộ lịch 07:30, 08:00, 21:00, 22:00 chết đứng. | Treo **VPS Linux 24/7** bọc trong **`tmux -L ai-office` bất tử** + **`CLAUDE_CODE_OAUTH_TOKEN` 1 năm** (`claude setup-token`), cập nhật web không làm rớt bất kỳ phiên Claude nào. |
| **3. Thuê nhiều gói AI lẻ tốn kém** (*Trang 18–19: Claude + ChatGPT + Gemini*) | Phải trả nhiều hóa đơn hàng tháng và quản lý nhiều API key rời rạc. | Tối ưu trọn vẹn trên **1 gói Claude 20x (Ultra)** duy nhất: phân tầng **Claude Opus** cho `Trợ lý điều hành`, `Tech`, `Copywriter` chiến lược; **Claude Sonnet / Haiku** cho các tác vụ lặp theo khuôn (`Social Media`, `Kế toán`, `Quảng cáo`, quét bảng 3h). |
| **4. Thang 5 nấc & chấm chéo 8/10 chỉ nằm trên giấy** | OpenMausBot không có bộ đếm tự động "10 lần liên tiếp >= 8 điểm" hay khóa cứng hạ bậc khi sai; chủ phải tự nhớ. | Mã hóa thành **State Machine `TrustLadder` & `PeerReviewGate` trong SQLite**: tự đếm chuỗi điểm `>= 8/10`, tự hạ từ `Lv.5 -> Lv.3` ngay lập tức khi phát sinh lỗi, khóa cứng bằng code không cho các tác vụ Làn Đỏ lên `Lv.5`. |
| **5. Phải mở nhiều bảng rời để đoán tiến độ** | Khung chat và bảng Notion tách biệt, khó cảm nhận luồng phối hợp tức thời. | Trực quan hóa sống động trên **Văn phòng `2D Pixel ↔ 3D Voxel Diorama`**: nhìn thấy nhân vật cầm bài sang bàn đồng nghiệp chấm chéo, thấy huy hiệu `Lv.1–Lv.5` trên đầu, đèn vàng khi `Blocked` và đèn đỏ tại **Bàn CEO** khi chờ chốt tiền! |

---

## 2. Mười Quy Trình & Khuôn Mẫu Đắt Giá Nhất Cần Tích Hợp Thẳng Vào Code

### 2.1. Mở Rộng Tổ Chức Từ 8 Lên Đủ **11 Vai Trò Kiếm Tiền Khép Kín** (Hoặc Chế Độ Gộp 8 Phòng Ban Linh Hoạt)
Đối chiếu sơ đồ **11 nhân sự / 4 khối** của Ebook (*Trang 12, 17–18, 27, 52–61*) với 8 phòng ban hiện có của `vn-ai-office`, chúng ta thấy **3 vai trò tạo tiền trực tiếp cực kỳ quan trọng** cần được tích hợp vào bộ hồ sơ chuẩn của hệ thống:

1. **Ban Điều Hành (1):**
   - `01. Trợ lý điều hành` (`chief-of-staff` — Claude Opus): Cửa duy nhất nhận yêu cầu từ CEO, băm mục tiêu 6 dòng thành chuỗi `Tasks`, điều phối tối đa 2 tầng, quét bảng mỗi 3h, gửi tổng kết `21:00` — **tuyệt đối cấm tự làm việc chuyên môn**.
2. **Phòng Tăng Trưởng — Kéo Đúng Khách Tới (5):**
   - `02. Nghiên cứu thị trường` (`market-researcher` — Sonnet): 08:00 mỗi sáng quét nguồn, chọn 3 nỗi đau nguyên văn có link nguồn + tương tác, loại bỏ chủ đề trùng 30 ngày qua; Thứ Hai báo cáo đối thủ.
   - `03. Content` (`content-studio-writer` — Sonnet): Viết để **thu hút** — kịch bản video dọc `45–60s` theo khuôn `Hook (0–3s) – Story (3–45s, 3 bước làm được ngay) – Offer (45–60s, 1 lời mời)`, xuất bảng 4 cột (`Giây | Lời đọc | Hình ảnh | Chữ trên màn hình`) kèm 3 phương án Hook.
   - `04. Media` (`creative-media-producer` — Sonnet + Playwright/FFmpeg): Giữ chuẩn **Bộ nhận diện thương hiệu** (màu hex tối đa 3–4 màu, font, cỡ chữ dọc, nhịp dựng) + xuất ảnh & video faceless theo khuôn **"Một khung hình" `1080×1920`**.
   - `05. Social Media` (`social-scheduler` — Sonnet/Haiku): Viết caption riêng cho 4 nền tảng (TikTok, Facebook, Instagram, YouTube), đề xuất giờ đăng dựa trên dữ liệu cũ, quản lý `Content Calendar` & đẩy lịch Safe-Draft.
   - `06. Quảng cáo` (`ads-analyst` — Sonnet): Nguyên tắc **"Đo trước, chi sau"** — chờ `24–48h` sau khi đăng, xếp hạng theo **tỷ lệ xem hết (`completion rate`) trước, lượt xem sau**, chỉ đề xuất tối đa 1 video kèm **ngân sách thử & điều kiện DỪNG cứng bằng số tiền** (đánh dấu Làn Đỏ chờ CEO bấm nút).
3. **Phòng Doanh Thu — Biến Người Xem Thành Tiền Về Tài Khoản (3):**
   - `07. Product Maker` *(MỚI từ Ebook — Opus/Sonnet)*: Đóng gói giải pháp gỡ đúng **1 nút thắt nhỏ, khách dùng có kết quả trong vài ngày** (checklist, template, mini-ebook, gói dịch vụ mồi) trước khi làm sản phẩm lớn; đề xuất giá kèm lý do để CEO chốt.
   - `08. Copywriter` *(Tách chuyên sâu từ Content/Strategist — Opus)*: Viết để **bán** bằng chính câu chữ nguyên văn của khách — **Sales Page 9 phần** (1. Tiêu đề lợi ích + số thật; 2. 3–5 tình huống nỗi đau đời thường; 3. Cách cũ & vì sao hỏng; 4. Cách mới đối lập; 5. Quyền lợi khớp kho chuẩn; 6. Dành cho ai / Không dành cho ai; 7. Giá, quà, hoàn tiền nguyên văn; 8. FAQ; 9. Một nút mua lặp đúng 3 lần) + **Chuỗi chăm sóc sau mua Ngày 0 / Ngày 2 / Ngày 7**.
   - `09. Chốt sale & CSKH` (`sales-cskh-specialist` — Sonnet): Trực inbox 2 tầng (`Tầng 1` tự động 24/7 theo FAQ đã duyệt; `Tầng 2` soạn nháp câu mới chờ duyệt rồi bồi đắp ngược vào FAQ), áp dụng **5 nguyên tắc inbox** & **8 kịch bản xử lý từ chối**, nhắc lại tối đa 1 lần sau 24h, chuyển chủ ngay khi gặp 5 tình huống nhạy cảm.
4. **Phòng Vận Hành — Giữ Tiền & Giữ Hệ Thống Chạy 24/7 (2):**
   - `10. Kế toán` *(MỚI từ Ebook — Sonnet/Haiku)*: `22:00` hằng ngày đối soát đơn hàng thực thu từ cổng thanh toán, tính doanh thu thuần, chi phí ads/đơn (`CPA`), `AOV`, lãi/lỗ và cập nhật **Bảng Chi phí Token & ROI từng Bot** vào Chủ nhật. Giữ **3 luật thép**: đơn chưa vào tiền $\neq$ doanh thu; view/like $\neq$ doanh thu; thiếu dữ liệu ghi `"chưa đủ dữ liệu"`, cấm đoán số.
   - `11. Tech` *(MỚI từ Ebook — Claude Opus)*: Kiểm tra sống còn lúc `07:30` sáng (sales page mở được, nút mua đúng link, mã QR VietQR đúng số tiền, webhook **SePay** báo tiền tự động & gửi email giao hàng lúc 3 giờ sáng), luôn có phương án rollback trước mọi thay đổi và không bao giờ lưu lộ API key/mật khẩu.

*(Lưu ý thiết kế: Trên mặt bằng Văn phòng 2D/3D, ta có thể hỗ trợ cả chế độ **8 nhân sự tinh gọn** lẫn **11 nhân sự đầy đủ** chỉ bằng 1 cấu hình preset, vì `pixel-agents` hỗ trợ số lượng bàn và vùng `Area` tùy ý!).*

---

### 2.2. Máy Trạng Thái Thang Tự Chủ 5 Nấc (`5-Level Trust & Auto-Demotion Engine`)
Mã hóa trực tiếp bảng Nguyên tắc 6 (*Trang 11, 47–48*) vào cơ sở dữ liệu quản trị của `vn-ai-office`:

| Nấc Tự Chủ | Tên Nấc | Cơ Chế Thực Thi Trong Hệ Thống | Điều Kiện Thăng Cấp Định Lượng | Cơ Chế Hạ Cấp Tự Động |
| :-: | :--- | :--- | :--- | :--- |
| **1** | `Xem` (*Shadow/Watch*) | Mở luồng làm việc trực tiếp trên PTY/UI cho CEO quan sát từng bước | Hoàn thành trọn chuỗi bước không bị `Blocked` kỹ thuật | — |
| **2** | `Uốn` (*Guided Coaching*) | CEO sửa trực tiếp; lỗi lặp lần 2 tạo Rule, **lặp lần 3 đóng gói thành `SKILL.md` / SOP** | Có file `SKILL.md` chuẩn hóa + không còn lỗi lặp lại | — |
| **3** | `Ổn định` (*100% Review*) | Chạy theo `SKILL.md`, tự chấm + chấm chéo xong vẫn xếp hàng chờ CEO duyệt 100% | **10 nhiệm vụ liên tiếp đạt điểm chấm chéo $\ge 8/10$** | Mức an toàn mặc định khi bị giáng cấp |
| **4** | `Duyệt mẫu` (*Spot-Check 20%*) | Qua chấm chéo $\ge 8/10$ là cho đi tiếp; hệ thống bốc ngẫu nhiên **`1/5` bài (`20%`)** đưa vào khay CEO kiểm tra | **14 ngày liên tục (`2 tuần`) có `0` lỗi lọt tới khách hàng** | Bị trả lại `> 2 vòng` chấm chéo $\rightarrow$ tụt về `Lv.3` |
| **5** | `Tự động` (*Autonomous Cron*) | Chạy tự động theo lịch `GMT+7`, CEO chỉ đọc báo cáo `21:00` & đối soát `22:00` | Duy trì kỷ luật kiểm toán Chủ nhật | **Sai 1 lần duy nhất $\rightarrow$ tự động giáng thẳng về `Lv.3`!** |

> **Danh sách Khóa Cứng Không Bao Giờ Lên Nấc 5 (`Hard-Capped at Lv.3 Red-Lane`):**
> (1) Chi tiền / đổi ngân sách quảng cáo; (2) Hoàn tiền / giảm giá / tạo mã ưu đãi; (3) Xóa dữ liệu / đổi tài khoản ngân hàng nhận tiền; (4) Gửi nội dung/cam kết mới chưa có trong `FAQ đã duyệt` cho khách.

---

### 2.3. Ma Trận Chấm Chéo Ngược Chiều Dây Chuyền (`Downstream Peer-Review`) & Thang `5×2 = 10 Điểm`
Thay vì bắt 1 bot QA chấm tất cả, cài đặt trực tiếp bảng cặp chấm chéo (*Trang 35–36*) thành workflow tự động + vũ đạo đi bộ trên bản đồ 2D/3D:

- **Thang chấm 10 điểm bắt buộc (`>= 8/10` mới qua, `< 8/10` trả về đúng 3 ý cần sửa, tối đa 2 vòng):**
  1. `Đúng yêu cầu` (`0–2đ`): Làm đúng và đủ đầu việc được giao.
  2. `Đúng dữ kiện` (`0–2đ`): Giá, quyền lợi, chính sách khớp 100% kho chuẩn; nhận định thị trường có link nguồn; tách bạch `[DỮ KIỆN]` vs `[GIẢ ĐỊNH]`.
  3. `Đúng thương hiệu` (`0–2đ`): Đúng giọng xưng hô, màu sắc, phông chữ, không từ sáo rỗng/hứa thu nhập.
  4. `Dùng được ngay` (`0–2đ`): Người ở khâu kế tiếp nhận là làm tiếp được ngay không phải hỏi lại.
  5. `Trong quyền hạn` (`0–2đ`): Không tự quyết các mục thuộc quyền chủ.
- **6 Cặp Chấm Chéo Chuẩn:**
  - `Nghiên cứu` $\xrightarrow{\text{chấm bởi}}$ `Product Maker`
  - `Content` (Kịch bản) $\xrightarrow{\text{chấm bởi}}$ `Copywriter`
  - `Media` (Video/Ảnh) $\xrightarrow{\text{chấm bởi}}$ `Social Media`
  - `Product Maker` (Khung SP) $\xrightarrow{\text{chấm bởi}}$ `Chốt sale`
  - `Copywriter` (Sales Page) $\xrightarrow{\text{chấm bởi}}$ `Chốt sale` + `Tech`
  - `Kế toán` (Đối soát 22:00) $\xrightarrow{\text{chấm bởi}}$ `Trợ lý điều hành`

---

### 2.4. Bộ Giao Thức Điều Hành Của Trợ Lý ("Một Cửa" — Trang 25, 32, 34, 37, 62–65)
Tích hợp sẵn thành **Quick Actions / Slash Templates** ngay trên giao diện Văn phòng 2D/3D và Telegram/Zalo:

1. **Trình Phỏng Vấn Khởi Tạo & Kiểm Toán Mâu Thuẫn (`Reverse Onboarding + SOP 1 Line 6`):**
   - Cho phép CEO nhập hoặc đọc giọng nói câu chuyện kinh doanh 7 mục; `Trợ lý điều hành` hỏi tối đa 3 câu/lượt cho tới khi hết điểm mờ, xuất `Hồ sơ doanh nghiệp` 1 trang, rồi tự kiểm tra chéo toàn bộ kho tri thức để báo cáo **Dòng 6: *"Thông tin nào đang thiếu hoặc mâu thuẫn nhau"***!
2. **Biểu Mẫu Giao Mục Tiêu 6 Dòng (`Goal Form`):**
   - `MỤC TIÊU` | `HẠN` | `NGÂN SÁCH` | `RÀNG BUỘC` | `XONG KHI` | `CẦN TÔI DUYỆT` (kèm 3 preset 1-click từ Trang 63: *Mẫu A: Ra mắt sản phẩm mới 14 ngày*, *Mẫu B: Giữ nhịp 1 video/ngày × 4 tuần*, *Mẫu C: Tự động hóa 80% inbox*).
3. **Phòng Họp Nhanh 1 Vòng & Câu Hỏi Phản Biện Pre-Mortem (`SOP 3`):**
   - Khi CEO giao mục tiêu lớn, các nhân vật liên quan đi bộ vào bàn họp lớn (`TABLE_FRONT`) trên bản đồ 2D/3D, mỗi người phát biểu đúng 1 lượt (`việc của tôi – bao lâu – cần gì từ ai`), trả lời câu hỏi chung ***"Điều gì dễ làm mục tiêu này trượt nhất?"***, chốt bảng `Tasks` trình CEO duyệt kế hoạch trước khi chạy!
4. **Thang Xử Lý Kẹt 5 Nấc (`SOP 4`) & Nhịp Tự Chạy Chuẩn `GMT+7` (*Trang 46–47, 64*):**
   - `07:30` (`Tech` khám sức khỏe web + QR thanh toán) $\rightarrow$ `08:00` (`Nghiên cứu` 3 nỗi đau có link) $\rightarrow$ `Mỗi 3 giờ` (`Trợ lý` quét việc `Blocked`/quá hạn — **bình thường thì im lặng tuyệt đối**) $\rightarrow$ `21:00` (`Trợ lý` gửi báo cáo 4 mục vừa 1 màn hình điện thoại) $\rightarrow$ `22:00` (`Kế toán` đối soát tiền thật vào tài khoản) $\rightarrow$ `Chủ nhật` (Tổng kết tuần, đo ROI từng bot, đề xuất nâng/hạ nấc quyền & chạy **Skill A/B Shadow Eval** trước khi cập nhật kỹ năng mới).
5. **6 Nút Bấm Lệnh Nhanh Cho CEO Trên Điện Thoại (*Trang 65*):**
   - `Báo cáo nhanh` | `Ai đang kẹt?` | `Duyệt gì hôm nay?` | `Ưu tiên lại: [việc]` | `Dừng mọi việc liên quan [chủ đề]` | `Tổng kết tuần`.

---

### 2.5. Ba Module Kiếm Tiền Đặc Thù Việt Nam Sẵn Sàng Đóng Gói Thành Code/Template
1. **Webhook Đối Soát Thanh Toán VietQR / SePay & Kiểm Thử 4 Dấu Hiệu (`Trang 42`):**
   - Bổ sung module mẫu `sepay_webhook_bridge.py` nhận thông báo biến động số dư VietQR/SePay an toàn (xác thực chữ ký/API token, chống cộng trùng mã đơn `DH...` idempotent), tự động ghi nhận đơn hàng `Đã xác nhận tiền vào = Có` cho bot `Kế toán` đối soát lúc `22:00`.
2. **Khuôn Dựng Video Faceless "Một Khung Hình" `1080×1920` Tự Động Bằng Code (`Quà 03, Trang 66–69`):**
   - Bên cạnh xuất ảnh Carousel `Be Vietnam Pro`, bổ sung khuôn dựng video dọc `1080×1920` (`H.264 + AAC`) bằng Playwright + FFmpeg: `1/5 trên` tiêu đề hook từ giây `0`, `giữa` 3–5 ảnh zoom chậm Ken Burns, `1/4 dưới` phụ đề cụm 3–5 từ tự động chừa vùng an toàn (`safe-zone`) né nút bấm mép phải & đáy của TikTok/Reels, `mép đáy` thanh tiến trình, kèm bộ kiểm tra QA 7 điểm tự động!
3. **Bảng Tính Chi Phí Token, Giờ Tiết Kiệm & ROI Từng Bot (`Quà 04, Trang 70–72`) + Kho Kịch Bản Inbox 8 Câu Từ Chối (`Quà 05, Trang 73–76`):**
   - Tích hợp công thức tính `Chi phí / việc Xong`, `Giờ tiết kiệm`, `Giá trị giờ tiết kiệm`, `CPA`, `AOV`, `ROI tháng` trực tiếp vào tab Tài chính/Kế toán của Văn phòng AI (nếu chưa có đơn thật thì hiện rõ `"— chưa đủ dữ liệu"`, tuyệt đối không lấy lượt xem ra làm đẹp báo cáo!).
   - Nạp sẵn bộ 5 nguyên tắc + 8 mẫu xử lý từ chối tiếng Việt tự nhiên + 5 điều kiện chuyển chủ khẩn cấp vào kho mẫu của `sales-cskh-specialist`.

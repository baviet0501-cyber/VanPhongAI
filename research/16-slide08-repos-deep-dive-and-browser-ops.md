# 16. Chưng Cất Chuyên Sâu 3 Repo Slide 08 (`marketing-os`, `boring-marketing-skills`, `ads-skills`) & Giao Thức Điều Khiển Trình Duyệt Hợp Pháp Cho Tầng 3

Tài liệu này tổng hợp kết quả quét trực tiếp bằng `Lightpanda` (lưu tại [`scripts/wave6-slide08-crawl.sh`](./scripts/wave6-slide08-crawl.sh), tổng cộng hơn 115KB dữ liệu gốc) từ đúng 3 kho mã nguồn mở được chỉ định cho **Tầng 1 & Tầng 3** trong Slide 08 của `slide_kien_truc_ai_all1_dev.html`:
1. **`Yuzzyuk/marketing-os`** (`582★` — `hooks.md`, `ads-diagnostics.md`, `audit-rubric.md`, `brand-context.template.md`).
2. **`boringmarketer/boring-marketing-skills`** (`846★` — `_system/CONVENTIONS.md`, `brand-manifest.schema.json`, `ad-matrix.schema.json`, `voc.schema.json`, `content-atomizer/SKILL.md`, `campaign-fanout.md`).
3. **`adkit/ads-skills`** (`44★` — `adkit/mcp.md`, `meta-ads/SKILL.md`, `meta-ads-strategy/8-results.md`).

Đồng thời, tài liệu này đặc tả chi tiết **Giao thức Điều khiển Trình duyệt Hợp pháp (`Authorized Browser Publishing & Ads Ops`)** tận dụng quyền trình duyệt sẵn có của **Claude / Google Antigravity / `Chrome DevTools MCP` / `ALL1 Browser`** để thao tác đăng bài, hẹn lịch và lên nháp chiến dịch trên các kênh chính chủ của doanh nghiệp.

---

## 1. Bảy Đột Phá Kỹ Thuật & Nghiệp Vụ Sẽ Nhúng Thẳng Vào Tầng 1 & Tầng 3

### 1.1. Động Cơ 18 Chiến Thuật Hook + Luật "Cấm Trùng Lặp 3 Thành Phần" (`marketing-os/hooks.md` → `Agent 03`)
- **Luật Ba Thành Phần Đồng Thời Không Trùng Lặp (`No-Duplication Rule`):** Một câu Hook video trong 1–3 giây đầu không phải là một câu chữ đơn lẻ, mà là **3 tín hiệu nổ cùng lúc và cấm nói lại y nguyên nhau**:
  1. **`Visual action` (Hành động thị giác giây thứ 1):** Cái gì đang chuyển động trên khung hình để ép ngón tay dừng lướt.
  2. **`Spoken line` (Câu thoại đầu tiên):** Mở ra lập luận hoặc tình huống xung đột.
  3. **`On-screen text` (Chữ giật trên màn hình):** Gọi đích danh tệp người xem hoặc nêu cái giá phải trả. *(Nếu chữ trên màn hình chép lại y hệt câu thoại thì lãng phí mất 1 kênh truyền tải!)*
- **Bảng 18 Chiến Thuật Hook Chuẩn (Ép mỗi lô kịch bản phải phủ ít nhất 6 chiến thuật khác nhau, cấm viết một màu):**
  1. `Callout` (Gọi thẳng vai trò người xem) · 2. `Question` (Mở vòng lặp buộc tìm lời giải) · 3. `Contrarian` (Bẻ gãy niềm tin sai lầm phổ biến) · 4. `Contrast` (Đối chiếu Trước/Sau hoặc Cũ/Mới cạnh nhau) · 5. `Demonstration` (Cho thấy sản phẩm giải quyết việc khó ngay giây đầu không rào đón) · 6. `Pattern interrupt` (Hình ảnh phá vỡ thói quen lướt bảng tin nhưng phải gắn chặt thông điệp) · 7. `Stat lead` (1 con số thật có nguồn làm thay đổi góc nhìn) · 8. `Fear / loss` (Chi phí khách đang mất mỗi ngày nếu giữ cách cũ) · 9. `Outcome` (Trạng thái kết quả cụ thể giàu giác quan) · 10. `Social witness` (Người thật đang trải nghiệm giữa chừng tự nhiên) · 11. `Authority` (Bằng chứng kinh nghiệm mở lời trước) · 12. `Social proof` (Sự đồng thuận số đông có thật) · 13. `Story cold-open` (Nhảy thẳng vào cao trào câu chuyện không mở bài) · 14. `Implied answer` (Đặt dữ kiện để người xem tự kết luận trong đầu) · 15. `Borrowed enemy` (Đứng cùng phe với khách chống lại cách làm cũ tốn kém) · 16. `Trojan horse` (Mượn định dạng quen thuộc như ảnh chụp ghi chú, trả lời bình luận thật trên trang) · 17. `Curiosity gap` (Giữ kín cơ chế để hứa hẹn lời giải thật xứng đáng) · 18. `Identity` (Phản chiếu hình ảnh tự hào của người xem).
- **Luật Cầu Dẫn Giây 3–15 (`The On-Ramp Rule`):** Giây thứ 3 đến giây 15 bắt buộc **triển khai tiếp tiền đề của Hook** (giải thích *vì sao*), cấm cắt ngang để giới thiệu tính năng sản phẩm quá sớm làm rơi tỉ lệ giữ chân (`Hold rate`).
- **Thang Đầu Tư Sản Xuất 3 Bậc (`Fidelity Ladder`):**
  - *Bậc 1:* Thử nghiệm góc đánh mới bằng **12 khuôn Ảnh tĩnh (`Static Formats`)** hoặc video chữ đơn giản chi phí thấp (*Bảng Us vs Them, Con số lớn, Thẻ đánh giá thật, Trước/Sau, Tâm thư chủ doanh nghiệp, Thẻ FAQ lời từ chối khó nhất, Checklist tự bắt bệnh, Hóa đơn so sánh chi phí cũ vs mới...*).
  - *Bậc 2:* Góc đánh nào thắng CTR ở Bậc 1 mới đưa lên quay nháp / video ngắn cơ bản.
  - *Bậc 3:* Đưa vào dây chuyền sản xuất hàng loạt chất lượng cao trên **`ALL1 WorkFlow`**.

---

### 1.2. Hợp Đồng Định Danh Ô Ma Trận Quảng Cáo `MA-H{1-4}-{A-C}` (`boring-marketing-skills/ad-matrix.schema.json` → Nối `Agent 03 → Agent 04 → Agent 06`)
Đây là thiết kế JSON Schema cực kỳ chặt chẽ giúp nối liền mạch từ khâu viết kịch bản sang `ALL1 WorkFlow` và vòng ngược từ `Meta Ads` về:
- Mỗi đợt test chiến dịch sinh ra bảng ma trận **4 Nhóm Hook (`H1..H4`: `direct`, `question`, `proof`, `contrarian`) × 3 Định dạng (`A = static`, `B = video`, `C = carousel`) = tối đa 12 ô định danh duy nhất** (ví dụ `MA-H2-B`).
- Khi đẩy sang `ALL1 WorkFlow` xuất file hoặc đăng lên `Meta Ads`, tên file/tên mẫu quảng cáo mang luôn mã ô chuẩn: **`MA-H2-B-9x16-v1.mp4`**.
- Nhờ mã định danh xuyên suốt này, khi `Agent 06` đọc báo cáo từ tài khoản Meta Ads về, hệ thống tự động điền `spend`, `impressions`, `unique_outbound_clicks`, `conversions` vào đúng ô `MA-H2-B` trong `ad-matrix.json` mà không bao giờ bị thất lạc dấu vết!

---

### 1.3. Kho Ngôn Ngữ Khách Hàng Gắn Mã Trích Dẫn Bất Biến (`voc.schema.json` → Nối `Agent 02` & `ALL1 Chat` sang `Agent 03`)
- Mọi câu chữ nguyên văn đào được từ bình luận đối thủ (Agent 02) hoặc trích từ hội thoại khách hàng trên `ALL1 Chat` (Tầng 4) đều được lưu kèm đường dẫn/nguồn, ngày thu thập, cường độ cảm xúc (`1–5`) và **Mã trích dẫn cố định không bao giờ đánh số lại**:
  - `VOC-P01` (*Pain* — Nỗi đau phàn nàn)
  - `VOC-D01` (*Desire* — Kết quả khao khát)
  - `VOC-O01` (*Objection* — Lý do chần chừ chưa mua)
  - `VOC-S01` (*Switching Trigger* — Giọt nước tràn ly khiến khách rời bỏ đối thủ, đào từ các đánh giá 1–2 sao!)
  - `VOC-V01` (*Vocabulary* — Từ lóng/cách gọi đời thường của khách trong ngành)
- Khi `Agent 03` viết Hook hoặc bài bán hàng, từng câu Hook phải trỏ `voc_ref: "VOC-S03"`. Nếu chưa có dữ liệu thật thì bắt buộc gắn nhãn cảnh báo `[GIẢ THUYẾT CHƯA CÓ NGUỒN VOC — CẦN TEST NGÂN SÁCH NHỎ]`.

---

### 1.4. Bảng Chẩn Đoán Đa Biến `Ads Doctor` & Tín Hiệu `Ad Library` Công Khai (`mos-ads-diag.md` + `adkit-meta-results.md` → `Agent 06`)
Kết hợp tinh hoa của cả `marketing-os` và `adkit`, `Agent 06 (Ads Performance)` sở hữu bộ não bắt bệnh quảng cáo chính xác như chuyên gia kỳ cựu:
1. **Luôn đo `Unique Outbound CTR` (Tỉ lệ người duy nhất nhấp ra khỏi nền tảng / mở hội thoại thật)** thay vì chỉ số *"Clicks (All)"* (vốn gộp cả bấm xem thêm chữ, thả cảm xúc dễ gây ảo tưởng bài quảng cáo ngon).
2. **Cổng Dữ Liệu Tối Thiểu (`Statistical Floor`):** Không kết luận vội vàng khi mẫu quảng cáo chạy `< 3 ngày` hoặc `< 1.000 lượt hiển thị` (trừ trường hợp thảm họa sớm ở `500+ impressions` mà CTR cực thấp / CPM vọt bất thường); luôn đọc xu hướng trung bình tuần thay vì hoảng loạn vì 1 ngày cuối tuần sụt giảm.
3. **Đọc Phễu Chẩn Đoán Từ Trên Xuống (Hỏng khâu nào sửa đúng khâu đó, cấm sửa nhầm):**
   - Hỏng **`Thumbstop rate` (Xem 3s / Hiển thị)** → Chỉ sửa **Hành động hình ảnh giây đầu + Chữ trên màn hình**.
   - Đạt 3s nhưng hỏng **`Hold rate` (Xem 15s / Xem 3s)** → Sửa **Đoạn dẫn `On-ramp` giây 3–15**, không phải sửa Hook!
   - Giữ chân tốt nhưng hỏng **`Unique Outbound CTR`** → Sửa **Độ hấp dẫn của Lời chào hàng (Offer) & Nút kêu gọi**.
   - CTR cao nhưng **không ra đơn / không chốt được trên `ALL1 Chat` hoặc Web** → **Ngừng sửa bài quảng cáo!** Kiểm tra ngay luồng đặt hàng/thanh toán có bị lỗi kỹ thuật hoặc lệch thông điệp giữa bài Ads và câu chào trong `ALL1 Chat` hay không (*Message-match break / Broken Pixel*).
4. **Loại trừ 4 "Bẫy Máy Học Meta" trước khi kết luận bài quảng cáo bị bão hòa:** Kiểm tra lịch sử chỉnh sửa xem có vừa bị *Reset máy học*, *Chồng chéo tệp đấu giá*, *Hiệu ứng Breakdown của CBO*, hay *Đứt Pixel* hay không.
5. **Cách `Agent 02` soi bài Ads đối thủ trên Thư viện Quảng cáo Công khai (`Meta Ad Library`):** Khi không có quyền xem số tiền của đối thủ, **Thời gian chạy liên tục (`Longevity`) là chỉ báo lợi nhuận mạnh nhất** — không doanh nghiệp nào đốt tiền nuôi một mẫu quảng cáo lỗ suốt 2–3 tháng liền! Xếp hạng đối thủ theo: *Mẫu chạy lâu nhất → Góc đánh có nhiều biến thể nhất → Góc đánh họ từng chạy rầm rộ rồi tắt hẳn (bài học thất bại miễn phí để mình né!)*.

---

### 1.5. Thang Chấm Điểm Chống Nịnh & Cổng Độ Phủ Bằng Chứng (`mos-rubric.md` → `CAO` & `Agent 01`)
Khi `Agent 01` tự quét khảo sát Website/Tài liệu Brand của khách hàng ở Bước 1:
- Áp dụng **Trần Điểm Tự Động (`Auto-Cap`)**: Tiêu đề web cũ không nói rõ dành cho ai và đạt kết quả gì → khóa trần tối đa `60/100`; nói giống hệt 3 đối thủ cùng ngành → khóa trần `55/100`.
- Áp dụng **Cổng Độ Phủ Dữ Liệu (`Coverage Gate`)**: Tách bạch `pass / fail / unknown / not_applicable`. Những mục `unknown` (chưa quét thấy trên web) **không bị chấm trượt oan**, mà tự động biến thành danh sách câu hỏi ngắn trong **`Delta Quiz`** để hỏi bổ sung người dùng!

---

### 1.6. Kiến Trúc Bộ Nhớ Tác Nghiệp Sạch & Vòng Lặp Học Gu Chủ Doanh Nghiệp (`boring-marketing-skills/CONVENTIONS.md`)
- **Ma trận Đọc/Ghi Cưỡng Chế (`reads` / `writes` trong Frontmatter):** Mỗi Skill chỉ được nạp đúng các phân đoạn dữ liệu cần thiết (ví dụ `brand-voice#platform-adaptations`), không đọc tràn lan và **tuyệt đối không lưu thông tin riêng của khách hàng vào bộ nhớ ngầm của trợ lý AI** (tránh rò rỉ chéo khi bạn test nhiều sản phẩm khác nhau!).
- **Tự Động Lưu Lịch Sử Phiên Bản (`.history/`):** Mỗi khi cập nhật hồ sơ Brand, bản cũ tự động lưu lùi vào `workspace/hive/.history/<file>.<YYYY-MM-DD>.md` kèm tóm tắt 3 dòng thay đổi.
- **Vòng Lặp Học Gu Thực Chiến (`Taste-Loop` — `gold/` & `checks.md`):** Khi bạn tự tay biên tập lại một kịch bản hay bài quảng cáo do AI viết cho hợp ý hơn, hệ thống tự lưu bản đã sửa đó làm **Mẫu Vàng (`gold/<skill-name>/`)** và rút ra `1–3 câu kiểm tra Có/Không` vào `checks.md`. Từ lần chạy kế tiếp, AI tự đối chiếu ngầm với Mẫu Vàng của riêng bạn trước khi xuất bài!

---

## 2. Giao Thức Điều Khiển Trình Duyệt Hợp Pháp Cho Tầng 3 (`Authorized Browser Publisher & Ads Operator`)

Đúng như định hướng của bạn: các AI hiện đại như **Claude (Computer Use / Chrome Extension)**, **Google Antigravity (Built-in Browser Subagent)**, **`Chrome DevTools MCP`** (dùng persistent Chrome profile đã đăng nhập sẵn) và **`ALL1 Browser`** đều đã có quyền điều khiển trình duyệt hợp pháp trên chính tài khoản chính chủ của doanh nghiệp!

Chúng ta thiết kế **`Agent 05 (Multi-Channel Publisher & Community Manager)`** và **`Agent 06 (Ads Performance)`** vận hành qua trình duyệt & API một cách **chính danh, hợp pháp 100% và an toàn tuyệt đối**:

```mermaid
flowchart LR
    Draft["Bài đăng / Video đã duyệt<br/>(từ Agent 03 & ALL1 WorkFlow)"] --> Gate{"Cổng Xác Nhận Xuất Bản<br/>(Hiện rõ Nội dung + Trang + Giờ hẹn)"}
    Gate -->|"Người dùng duyệt"| Mode{"Chọn Kênh Thực Thi Hợp Pháp"}
    Mode -->|"1. API Chính thống (nếu có key)"| API["Meta Graph API / TikTok / Buffer / Zernio / AdKit MCP"]
    Mode -->|"2. Trình duyệt Chính chủ đã đăng nhập"| Browser["Antigravity Browser / Claude / Chrome DevTools MCP / ALL1 Browser"]
    Browser --> Act1["Mở Meta Business Suite / TikTok Studio<br/>Tải media, điền caption & Hẹn lịch đăng (Scheduled)"]
    Browser --> Act2["Ghim bình luận FAQ chính chủ của Shop<br/>& Phản hồi bình luận thật theo thứ tự 6 bậc"]
    Browser --> Act3["Trên Meta Ads Manager: Tạo chiến dịch nháp<br/>ở trạng thái TẠM DỪNG (PAUSED - 0đ chi tiêu)"]
```

### 5 Nguyên Tắc Vàng Khi Cho AI Thao Tác Trình Duyệt Hợp Pháp Ở Tầng 3:
1. **Chỉ thao tác trên Phiên Đăng Nhập Chính Chủ của Doanh Nghiệp (`Persistent Authenticated Profile`):**
   - Người dùng đăng nhập sẵn một lần vào Fanpage công ty / Meta Business Suite / TikTok Studio / YouTube Studio trên trình duyệt được cấp quyền (như profile của `ALL1 Browser`, `Chrome DevTools MCP` hoặc trình duyệt của Antigravity/Claude). Nếu gặp bước xác thực đăng nhập 2 lớp hoặc bảo mật tài khoản, AI **dừng lại báo người dùng tự bấm xác nhận**, tuyệt đối không cố vượt qua cơ chế bảo vệ.
2. **Luật Phân Bổ Nội Dung Theo Nền Tảng (`Native Fit > Rephrased Spray` từ `content-atomizer`):**
   - Không rải cùng 1 bài viết giống hệt nhau lên 10 trang (thuật toán năm 2026 phạt nặng lỗi đăng chéo lặp lại và phạt giảm `30–50%` lượt tiếp cận khi chèn link ngoài trực tiếp vào thân bài!).
   - Tự động chuyển sang kỹ thuật **`Link-in-reply` / Bình luận Ghim Đầu Tiên**: Bài đăng chính trao trọn giá trị tự nhiên không gắn link bán hàng thô, còn thông tin link sản phẩm / chính sách bảo hành được AI đăng và ghim bằng chính tư cách Fanpage ở bình luận đầu tiên ngay dưới bài!
3. **Quy Trình Phản Hồi Bình Luận Thật 6 Bậc (`Engagement Replies Triage`):**
   - Khi quét bình luận của người xem dưới bài viết/quảng cáo, AI phân loại theo 6 mức ưu tiên: *(1) Câu hỏi chuyên sâu về sản phẩm → (2) Ý kiến phản biện lịch sự (cơ hội vàng để giải thích thuyết phục cả đám đông đang đọc!) → (3) Khách cũ chia sẻ trải nghiệm thật → (4) Đối tác/người cùng ngành → (5) Lời khen ngắn → (6) Bình luận rác/khiêu khích (bỏ qua không đôi co)*, đồng thời đánh dấu những người bình luận khớp chân dung khách hàng để chuyển sang **`ALL1 Chat`** chăm sóc chốt đơn.
4. **Cổng Chặn Xuất Bản Không Ngoại Lệ (`The Publish Gate — No Exceptions`):**
   - Trong mọi phiên chạy tự động theo lịch ngầm, AI **chỉ được lưu file nháp hoặc tạo bài ở trạng thái `Draft` (Bản nháp)**. Chỉ khi hiển thị rõ ràng *Nội dung cuối + Tên Trang + Khung giờ hẹn đăng* và nhận được lệnh xác nhận của bạn, AI mới bấm nút **Hẹn lịch (`Schedule`) / Đăng bài**.
5. **Quy Trình Lên Chiến Dịch Nháp `status: "PAUSED"` Trên Meta Ads (`AdKit / Browser Draft Pattern`):**
   - Khi bạn muốn AI hỗ trợ dựng luôn cấu trúc chiến dịch trên tài khoản Meta Ads test (theo thứ tự chuẩn `Campaign → Ad Set → Media Upload → Ad`), AI bắt buộc đặt cờ cứng **`status: "PAUSED"` (Đang tạm dừng — tốn 0đ ngân sách)** ở cấp Chiến dịch. Dựng xong AI gửi đường link mở đúng bản nháp đó trên Ads Manager để bạn kiểm tra mắt lần cuối rồi tự tay gạt nút **Bật (`Active`)**!

# VanPhongAI v2

**VanPhongAI** là lớp tuỳ biến và văn phòng 3D chạy cùng **OpenMausBot**, đóng gói đúng ebook *"Đội quân AI Kiếm tiền"* (quan sát 11 robot 3D theo thời gian thực, chat trực tiếp với mọi bot kèm nút gợi ý trả lời, trả lời thẻ duyệt ngay trên 3D, quản lý Bộ não trên máy kèm sao lưu git, và đi theo lộ trình dựng đội nguyên văn ebook).

VanPhongAI giao tiếp với OpenMausBot trên máy cục bộ (`127.0.0.1`). Cầu nối sự kiện chỉ đọc (`GET`); thao tác ghi chỉ chạy khi Chủ chủ động bấm nút trên giao diện Văn phòng 3D theo đúng Luật 2: **Cài đội** (`team apply` không `--prune`, tạo 5 lịch ở Học phần 6), **Gửi tin** (tới đúng bot Chủ chọn), và **Trả lời thẻ** (Duyệt / Từ chối / Trả lời cho đúng thẻ đang chờ).

> Lưu ý thương hiệu: OpenMausBot, MausBot và nhân vật mascot là thương hiệu của Supamaus Software. VanPhongAI là sản phẩm độc lập, chạy cùng OpenMausBot.

## Yêu cầu

- **OpenMausBot** đã cài và đang mở trên cùng máy (mặc định tự dò các cổng `8799`, `18799`, `28799`).
- **Node.js** từ phiên bản `22.12.0` trở lên.
- Trình duyệt hỗ trợ WebGL (Chrome, Edge, Firefox, Safari).
- Múi giờ máy khuyến nghị **GMT+7** để khớp lịch chạy của ebook.

## Cài đặt và chạy

```bash
git clone <url-repo-vanphongai>
cd VanPhongAI
npm ci
npm start
```

Hoặc trên Windows, bấm đúp vào file `start-office.bat`.

Máy chủ chỉ lắng nghe trên `http://127.0.0.1:4173` (có thể đổi cổng bằng biến môi trường `VANPHONGAI_PORT`) và tự mở trình duyệt. Kể cả khi OpenMausBot chưa mở, văn phòng 3D vẫn mở bình thường với trạng thái **"MausBot chưa mở"** và tự nối lại mỗi 10 giây.

### Kiểm tra nhanh môi trường

```bash
npm run doctor
```

Lệnh này kiểm tra Node.js (`>= 22.12`), thư viện `three`, cổng OpenMausBot, Bộ não/git, `mausbot.dataDir`, lệnh `mausbot.cli`, vị trí và hiệu lực `tokenFile` (`GET /api/routines`), và múi giờ **GMT+7**.

### Tuỳ chọn cấu hình (`workspace/vanphongai.config.json`)

Để cấu hình Bộ não trên máy, thư mục dữ liệu OpenMausBot, đường dẫn CLI và file token OpenMausBot, tạo file `workspace/vanphongai.config.json`:

```json
{
  "mausbot": {
    "enabled": true,
    "port": 8799,
    "dataDir": "D:\\Viet\\MausBot-Data",
    "cli": ["node", "--experimental-strip-types", "D:\\Viet\\OpenMausBot\\server\\openmausbot.ts"],
    "tokenFile": "D:\\Viet\\VanPhongAI-Data\\mausbot.token"
  },
  "boNao": {
    "dir": "D:\\Viet\\VanPhongAI-Data\\bo-nao"
  }
}
```

- Máy cài app OpenMausBot toàn cục có thể đặt `"cli": ["openmausbot"]`.
- **Bắt buộc:** `mausbot.tokenFile` phải nằm **NGOÀI** thư mục `boNao.dir` để không bao giờ bị sao lưu vào kho git Bộ não.
- **Lưu ý khi chạy OpenMausBot từ mã nguồn:** Thư mục dữ liệu của OpenMausBot (`OMB_DATA_DIR`, ví dụ `D:\Viet\MausBot-Data`) **bắt buộc phải đặt NGOÀI `D:\Viet\OpenMausBot`** để tránh Vite phát hiện file dữ liệu đổi và tải lại giao diện liên tục.
- **Chế độ màn hình của bot (`computer: "off"`):** File đội đặt `computer: "off"` để tắt điều khiển màn hình/trình duyệt tích hợp (tránh lỗi *"Only the OpenMausBot app on this computer..."* khi chạy OpenMausBot từ mã nguồn và tránh bot bấm màn hình ngoài kiểm soát), trong khi bot vẫn đọc/ghi file và chạy lệnh bình thường trong thư mục Bộ não (`cwd`).

## Bộ não trên máy & Sao lưu git (GĐ2a)

Thay cho Notion, VanPhongAI tổ chức dữ liệu doanh nghiệp tại `boNao.dir` theo đúng **4 khu, 10 bảng** của ebook (`1-Du-an/`, `2-Doi-bot/`, `3-Kien-thuc/`, `4-Nhat-ky/`) kèm `rieng/` cho bản sao trí nhớ từng bot:

```bash
npm run bo-nao:tao
```

- Chỉ tạo thư mục và file còn thiếu từ `mau-bo-nao/`, **không bao giờ ghi đè file đã có**, và tự `git init` nếu thư mục chưa là kho git.
- Khi máy chủ `VanPhongAI` chạy (`npm start`):
  - **Mỗi 30 phút** (đổi qua `boNao.backupIntervalMinutes`): chép `MEMORY.md` và `memory/*.md` (bỏ qua `memory/log/`) từ `mausbot.dataDir/workspaces/<botId>/` sang `bo-nao/rieng/<ten-bot>/`, quét khoá bí mật trong mọi file thay đổi (nếu phát hiện khoá thì chặn commit, phát sự kiện kèm gợi ý xử lý và không in khoá), rồi `git commit -m "Tự lưu <giờ VN>"`.
  - **Mỗi ngày 1 lần** (mặc định `23:30` giờ VN, đổi qua `boNao.pushTime`): nếu có `boNao.gitRemote` thì đẩy lên kho từ xa (mọi URL có `user:token@` đều được che thành `***@` trong log); nếu đẩy lỗi sẽ thử lại sau mỗi lượt tự lưu kế tiếp trong ngày, và đẩy bù khi khởi động nếu đã quá giờ đẩy mà hôm nay chưa đẩy.

## Văn phòng 3D

Văn phòng 3D (`http://127.0.0.1:4173/`) là màn hình duy nhất Chủ dùng hằng ngày để quản lý cả đội nhân sự AI (các đường dẫn cũ `/lo-trinh.html` và `/cai-doi.html` tự chuyển hướng `302` về `/`).

1. **Tạo token quản trị một lần trên máy** (chạy khi OpenMausBot đang mở):

   Nếu dùng app/CLI cài sẵn:
   ```bash
   openmausbot login
   openmausbot token create vanphongai --scope admin --expires 180d --out D:\Viet\VanPhongAI-Data\mausbot.token
   ```
   Nếu chạy OpenMausBot từ mã nguồn `D:\Viet\OpenMausBot`, thay `openmausbot` ở đầu 2 lệnh trên bằng `node --experimental-strip-types D:\Viet\OpenMausBot\server\openmausbot.ts`.

2. **Khung chat ngay bên phải sàn 3D:**
   - Danh sách bot gọn bên cạnh cuộc trò chuyện; bấm vào một bot trong danh sách **hoặc bấm trực tiếp vào robot trên sàn 3D** để mở cuộc trò chuyện hiện tại của bot đó.
   - Hiển thị tin của Chủ, chữ trả lời của bot có định dạng Markdown cơ bản (in đậm, danh sách, bảng, liên kết file), dòng hoạt động thu gọn (`Đang dùng: …`) và thẻ đang chờ.
   - Cập nhật trực tiếp qua cầu nối SSE của OpenMausBot (kèm dự phòng `GET` tối đa 1 lần mỗi 2 giây cho bot đang mở).
   - **Gợi ý dạng nút bấm:** Brief cả 4 phòng ban bổ sung khối `CÁCH HỎI CHỦ` (ghi rõ do VanPhongAI thêm, không thuộc ebook) để bot kèm dòng `GỢI Ý: … | … | …` ngay sau mỗi câu hỏi. Khung chat tự tách thành nút bấm ngay dưới từng câu hỏi: bấm nút chép vào ô gõ để Chủ sửa trước khi Gửi, có nút **"Gộp các câu đã chọn"** để gửi nhiều câu một lần.
   - **An toàn gửi tin (Luật 2):** `POST /api/chat/gui` giới hạn tối đa 8.000 ký tự, bắt buộc `Origin`, `X-VanPhongAI: 1`, `x-vanphongai-token`, chạy 1 lượt mỗi lúc, tạo `--send-id` ngẫu nhiên cho từng cú bấm, xoá ngay file tạm sau khi gửi, và không ghi nội dung tin ra log.

3. **Trả lời thẻ ngay trên 3D (Luật 2 — Trả lời thẻ):**
   - Thẻ đang chờ (`Approval needed`, câu hỏi, thẻ lựa chọn `options`) hiện trực tiếp trong khung chat của bot kèm nút **Duyệt**, **Từ chối**, nút lựa chọn hoặc ô trả lời.
   - Robot có thẻ đang chờ hiện **chấm đỏ** trên nhãn 3D, và góc màn hình 3D hiện ô đếm **"N việc chờ bạn"** (bấm vào mở ngay cuộc trò chuyện đang chờ).
   - Trước khi chuyển sang `POST /api/bots/:id/respond`, máy chủ luôn đọc lại tin nhắn mới nhất để xác nhận thẻ đúng `requestId` và vẫn đang chờ; không có đường tự trả lời hay "trả lời tất cả".

4. **Thanh tiến độ Lộ trình ngay trên trang 3D:**
   - Thanh công cụ hiện nút tiến độ gọn (ví dụ **`Bước 2/8 · Phỏng vấn`**); bấm vào mở bảng các bước dựng đội theo đúng thứ tự Học phần 3 (lưu tại `bo-nao/2-Doi-bot/Lo-trinh.md`):
     - **Bước 1 (`B1`):** Cài **Trợ lý điều hành** (chỉ hỏi tên business và model, tự đổi tên `MausBot` mặc định nếu có). Mọi bot mới cài đặt mức quyền `full` (*"Mọi bot chạy Tự động toàn quyền (Chủ chọn ngày 2026-11-28)"*); cài lại bot đã có vẫn giữ nguyên mức quyền trong OpenMausBot.
     - **Bước 2 (`B2`):** Bấm **"Bắt đầu phỏng vấn"** để mở khung chat với Trợ lý và gửi lời mở đầu (gồm 7 tiêu đề mục khối 12 + khối 13 nguyên văn). Sau khi Trợ lý lưu `Docs-Wiki/Ho-so-doanh-nghiep.md`, Chủ đọc ngay trên bảng bước rồi bấm **"Duyệt Hồ sơ"** (gửi `"Hồ sơ doanh nghiệp đã duyệt."`) hoặc **"Cần sửa"** để nhắn chỗ cần chỉnh.
     - **Bước 3–8 (`B3`–`B8`), `HP3-XONG`, `HP6-LICH`:** Giữ đủ quy tắc khoá/mở tuần tự của ebook (tạo đội ở B4, kiểm 8 trang Trí nhớ chung ở B5, huấn luyện theo đúng thứ tự khối 16 ở B6 với nút **Gửi cho Media**, 3 bài test ở B8 với nút **Gửi cho Trợ lý / Chốt sale / Quảng cáo**, và tạo 5 lịch tự động mặc định ĐANG TẮT ở Học phần 6).

- Bạn vẫn có thể sinh nhanh file đội qua CLI bằng `npm run doi:sinh` (dựa trên `workspace/doi/thong-tin.json`, hoặc `doi/thong-tin.mau.json` khi chạy thử cục bộ).

## Ghép robot

- Khi lần đầu nối với OpenMausBot, VanPhongAI tự đoán bot ứng với từng robot trong 11 vị trí 3D (`Trợ lý điều hành` → `cao`, `Quảng cáo` → Trưởng Meta Ads, `Content` → Biên Kịch, `Nghiên cứu thị trường` → Tình Báo Đối Thủ...).
- Bấm nút **Ghép robot** trên thanh công cụ để đổi robot cho từng bot hoặc chọn **"Không gắn robot"**, rồi bấm **Lưu**.
- Bảng ghép lưu theo `botId` tại `workspace/mausbot-robots.json`.

## Phạm vi hiện tại (Giai đoạn 4)

- Văn phòng 3D gộp đủ chat với mọi bot, nút gợi ý trả lời (`GỢI Ý:`), trả lời thẻ (`Approval needed` / câu hỏi / `options`), chấm đỏ robot + ô đếm việc chờ, và thanh tiến độ Lộ trình từ Bước 1 tới Học phần 6 ngay trên một màn hình duy nhất.
- Mọi bot mới đặt mức quyền `full` khi cài; cổng duyệt Luật 3 (đăng bài, chạy Ads, chi tiền) chỉ mở khi tích hợp khoá cách ly qua MCP riêng ở giai đoạn sau. Chưa tự gửi tin theo lịch, chưa bật đăng nhập từ xa hay nói bằng giọng.

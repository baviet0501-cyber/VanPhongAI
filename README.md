# VanPhongAI v2

**VanPhongAI** là lớp tuỳ biến và văn phòng 3D chạy cùng **OpenMausBot**, đóng gói đúng ebook *"Đội quân AI Kiếm tiền"* (quan sát 11 robot 3D theo thời gian thực, quản lý Bộ não trên máy kèm sao lưu git, và cài đội 11 nhân sự AI nguyên văn ebook khi Chủ bấm nút).

VanPhongAI giao tiếp với OpenMausBot trên máy cục bộ (`127.0.0.1`). Mặc định cầu nối sự kiện chỉ đọc (`GET`); thao tác ghi duy nhất là bước **Cài đội** khi Chủ chủ động bấm nút trên giao diện.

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

Để cấu hình Bộ não trên máy, thư mục dữ liệu OpenMausBot, đường dẫn CLI và file token Cài đội, tạo file `workspace/vanphongai.config.json`:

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

## Cài đội 11 nhân sự & lịch ebook (GĐ2b)

1. **Tạo token quản trị một lần trên máy** (chạy khi OpenMausBot đang mở):

   Nếu dùng app/CLI cài sẵn:
   ```bash
   openmausbot login
   openmausbot token create vanphongai --scope admin --expires 180d --out D:\Viet\VanPhongAI-Data\mausbot.token
   ```
   Nếu chạy OpenMausBot từ mã nguồn `D:\Viet\OpenMausBot`, thay `openmausbot` ở đầu 2 lệnh trên bằng `node --experimental-strip-types D:\Viet\OpenMausBot\server\openmausbot.ts`.

2. **Mở trang Cài đội:** truy cập `http://127.0.0.1:4173/cai-doi.html` (hoặc bấm nút **Cài đội** trên thanh công cụ văn phòng 3D).
3. **Thực hiện 3 bước:**
   - **Bước 1 (Phỏng vấn):** điền thông tin doanh nghiệp thật vào các ô `[ĐIỀN]` / `{BUSINESS}` / `{SẢN PHẨM}` / `{KHÁCH}`, chọn model cho từng vai trò theo gợi ý của ebook.
   - **Bước 2 (Lưu & xem trước):** kiểm tra kế hoạch của `openmausbot team apply --dry-run`, rà 6 điều *"Nền móng trước khi thả cho đội tự chạy"* (Học phần 6 trang 45), và xem 5 lịch chuẩn ebook sẽ tạo cùng 5 lịch chờ Chủ viết nội dung.
   - **Bước 3 (Cài đội):** chỉ mở khi có bản xem trước còn hạn trong 10 phút. Bấm **Cài đội** để áp đội vào OpenMausBot (không bao giờ xoá bot, không đổi mức duyệt hay model của bot đã có) và ghi nhật ký vào `bo-nao/3-Kien-thuc/Quyet-dinh.md`.

> **Lời nhắc theo Học phần 6 (trang 45):** Toàn bộ 5 lịch ebook được tạo ở trạng thái **ĐANG TẮT** mặc định (*"Chưa xây xong nền móng mà đã bật tự động là cách nhanh nhất để mất niềm tin — và mất tiền"*). Chỉ tích **"Bật ngay"** hoặc bật trong OpenMausBot khi đã kiểm đủ 6 điều Nền móng.

Bạn cũng có thể sinh nhanh file đội qua CLI bằng `npm run doi:sinh` (dựa trên `workspace/doi/thong-tin.json`, hoặc `doi/thong-tin.mau.json` khi chạy thử cục bộ).

## Ghép robot

- Khi lần đầu nối với OpenMausBot, VanPhongAI tự đoán bot ứng với từng robot trong 11 vị trí 3D (`Trợ lý điều hành` → `cao`, `Quảng cáo` → Trưởng Meta Ads, `Content` → Biên Kịch, `Nghiên cứu thị trường` → Tình Báo Đối Thủ...).
- Bấm nút **Ghép robot** trên thanh công cụ để đổi robot cho từng bot hoặc chọn **"Không gắn robot"**, rồi bấm **Lưu**.
- Bảng ghép lưu theo `botId` tại `workspace/mausbot-robots.json`.

## Phạm vi hiện tại (Giai đoạn 2b)

- VanPhongAI mới thực hiện việc **Cài đội** (`team apply` không `--prune` và tạo 5 lịch chuẩn ebook via `POST /api/routines`) khi Chủ chủ động bấm nút trên trang Cài đội.
- Chưa gửi tin nhắn tự động theo lịch, chưa bật cổng duyệt bài / công cụ đăng bài & Ads qua MCP (thuộc các giai đoạn sau).

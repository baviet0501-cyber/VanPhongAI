# VanPhongAI v2

**VanPhongAI** là lớp văn phòng 3D chạy cùng **OpenMausBot**, giúp bạn quan sát 11 robot 3D cử động theo thời gian thực dựa trên công việc các bot đang làm trong OpenMausBot (nhận việc, suy nghĩ, dùng tool, trả lời, bàn giao giữa các bot, họp bàn tròn và ra cột chờ Chủ duyệt).

VanPhongAI kết nối với OpenMausBot qua cầu nối **chỉ đọc (GET)** trên máy cục bộ (`127.0.0.1`), không sửa mã OpenMausBot và không ghi nội dung tin nhắn hay khoá bí mật ra đĩa.

> Lưu ý thương hiệu: OpenMausBot, MausBot và nhân vật mascot là thương hiệu của Supamaus Software. VanPhongAI là sản phẩm độc lập, chạy cùng OpenMausBot.

## Yêu cầu

- **OpenMausBot** đã cài và đang mở trên cùng máy (mặc định tự dò các cổng `8799`, `18799`, `28799`).
- **Node.js** từ phiên bản `22.12.0` trở lên.
- Trình duyệt hỗ trợ WebGL (Chrome, Edge, Firefox, Safari).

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

Lệnh này kiểm tra phiên bản Node.js (`>= 22.12`), thư viện `three` trong `node_modules`, và dò xem OpenMausBot có đang trả lời ở cổng nào không.

### Tuỳ chọn cấu hình (`workspace/vanphongai.config.json`)

Mặc định VanPhongAI bật cầu nối và dò lần lượt `8799 → 18799 → 28799`. Để cấu hình Bộ não trên máy, thư mục dữ liệu OpenMausBot và sao lưu git, tạo file `workspace/vanphongai.config.json`:

```json
{
  "mausbot": {
    "enabled": true,
    "port": 8799,
    "dataDir": "D:\\Viet\\MausBot-Data"
  },
  "boNao": {
    "dir": "D:\\Viet\\VanPhongAI-Data\\bo-nao"
  }
}
```

> **Lưu ý khi chạy OpenMausBot từ mã nguồn:** Thư mục dữ liệu của OpenMausBot (`OMB_DATA_DIR`, ví dụ `D:\Viet\MausBot-Data`) **bắt buộc phải đặt NGOÀI `D:\Viet\OpenMausBot`**. Nếu để dữ liệu bên trong thư mục mã nguồn của OpenMausBot, Vite sẽ phát hiện file dữ liệu đổi và tải lại giao diện liên tục.

## Bộ não trên máy & Sao lưu git (GĐ2a)

Thay cho Notion, VanPhongAI tổ chức dữ liệu doanh nghiệp tại `boNao.dir` theo đúng **4 khu, 10 bảng** của ebook *"Đội quân AI Kiếm tiền"* (`1-Du-an/`, `2-Doi-bot/`, `3-Kien-thuc/`, `4-Nhat-ky/`) kèm `rieng/` cho bản sao trí nhớ từng bot:

```bash
npm run bo-nao:tao
```

- Chỉ tạo thư mục và file còn thiếu từ `mau-bo-nao/`, **không bao giờ ghi đè file đã có**, và tự `git init` nếu thư mục chưa là kho git.
- Khi máy chủ `VanPhongAI` chạy (`npm start`):
  - **Mỗi 30 phút** (đổi qua `boNao.backupIntervalMinutes`): chép `MEMORY.md` và `memory/*.md` (bỏ qua `memory/log/`) từ `mausbot.dataDir/workspaces/<botId>/` sang `bo-nao/rieng/<ten-bot>/`, quét khoá bí mật trong mọi file thay đổi (nếu phát hiện khoá thì chặn commit và phát sự kiện cảnh báo), rồi `git commit -m "Tự lưu <giờ VN>"`.
  - **Mỗi ngày 1 lần** (mặc định `23:30` giờ VN, đổi qua `boNao.pushTime`): nếu có `boNao.gitRemote` thì đẩy lên kho từ xa bằng Git Credential Manager sẵn có trên máy.

## Bộ sinh file đội 11 nhân sự (GĐ2a)

1. Điền thông tin doanh nghiệp vào `workspace/doi/thong-tin.json` (theo mẫu `doi/thong-tin.mau.json`).
2. Sinh gói file đội nguyên văn Quà 01 (`ebook/qua-01/`):

```bash
npm run doi:sinh
```

- Xuất ra `workspace/doi/ban-sinh/`: `vanphongai-doi.json` (version 1, 4 phòng ban kèm bảng quy đổi Bộ não trong `brief`, 11 bot với `cwd = boNao.dir`, `approval: "ask"`, `computer: "local"`, không chứa khoá trong `engines`), thư mục `souls/` (SOUL đã thay biến + Luật chung nguyên văn) và `skills/` (`SKILL.md` nguyên văn Kỹ năng + Tiêu chí tự chấm).
- Chép bổ sung các file SOP vào `bo-nao/3-Kien-thuc/Quy-trinh-SOP/` và bảng 11 vai vào `bo-nao/2-Doi-bot/Bots.md` **chỉ khi file đó chưa tồn tại**.
- Kiểm tra kế hoạch áp vào OpenMausBot (không ghi thay đổi):

```bash
openmausbot team apply workspace/doi/ban-sinh/vanphongai-doi.json --dry-run
```

## Ghép robot

- Khi lần đầu nối với OpenMausBot, VanPhongAI tự đoán bot ứng với từng robot trong 11 vị trí 3D (bot mặc định / Chief / Trợ lý điều hành → `cao`, Quảng cáo → Trưởng Meta Ads, Nội dung → Biên Kịch, Đối thủ → Tình Báo Đối Thủ...).
- Bấm nút **Ghép robot** trên thanh công cụ để đổi robot cho từng bot hoặc chọn **"Không gắn robot"**, rồi bấm **Lưu**.
- Bảng ghép lưu theo `botId` tại `workspace/mausbot-robots.json` (nên đổi tên bot trong OpenMausBot không làm lệch ghép).
- Robot đã ghép hiện tên bot OpenMausBot phía trên đầu và sáng rõ; robot chưa ghép giữ tên gốc và hiển thị mờ.

## Giới hạn hiện tại (Giai đoạn 1)

- **Chỉ đọc:** VanPhongAI chỉ hiển thị hoạt động của bot qua các yêu cầu `GET`; mọi thao tác nhắn tin, duyệt yêu cầu hoặc chỉnh cấu hình bot vẫn thực hiện trực tiếp trong OpenMausBot.
- **Chạy cục bộ:** Máy chủ chỉ nghe trên `127.0.0.1`, chưa hỗ trợ truy cập từ xa qua Internet.
- **Các phần ở giai đoạn sau:** Gói đội 11 nhân sự (`openmausbot team apply`), cổng chặn kiểm định chất lượng qua MCP, và công cụ đăng bài / quảng cáo sẽ được bổ sung ở các giai đoạn tiếp theo.

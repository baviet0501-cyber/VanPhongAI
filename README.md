# VanPhongAI v2

**VanPhongAI** là lớp tuỳ biến và văn phòng 3D chạy cùng **OpenMausBot**, đóng gói đúng ebook *"Đội quân AI Kiếm tiền"* (quan sát 11 robot 3D theo thời gian thực, quản lý Bộ não trên máy kèm sao lưu git, và dựng đội 11 nhân sự AI theo Lộ trình nguyên văn ebook khi Chủ bấm nút).

VanPhongAI giao tiếp với OpenMausBot trên máy cục bộ (`127.0.0.1`). Mặc định cầu nối sự kiện chỉ đọc (`GET`); thao tác ghi duy nhất khi Chủ chủ động bấm nút là dựng đội theo **Lộ trình** (`team apply`, tạo 5 lịch ở Học phần 6) và **Gửi cho Trợ lý** (chỉ tới bot `Trợ lý điều hành`).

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

## Lộ trình dựng đội AI theo Học phần 2–3 (GĐ3)

> *"Thứ tự quan trọng hơn tốc độ. Kể chuyện trước → cửa chính trước → đề xuất đội → trí nhớ chung → huấn luyện từng người."* — Ebook Học phần 3, trang 24.

1. **Tạo token quản trị một lần trên máy** (chạy khi OpenMausBot đang mở):

   Nếu dùng app/CLI cài sẵn:
   ```bash
   openmausbot login
   openmausbot token create vanphongai --scope admin --expires 180d --out D:\Viet\VanPhongAI-Data\mausbot.token
   ```
   Nếu chạy OpenMausBot từ mã nguồn `D:\Viet\OpenMausBot`, thay `openmausbot` ở đầu 2 lệnh trên bằng `node --experimental-strip-types D:\Viet\OpenMausBot\server\openmausbot.ts`.

2. **Mở trang Lộ trình:** truy cập `http://127.0.0.1:4173/lo-trinh.html` (hoặc bấm nút **Lộ trình** trên thanh công cụ văn phòng 3D). Tiến độ từng bước được lưu song song dạng YAML và danh sách tick Obsidian tại `bo-nao/2-Doi-bot/Lo-trinh.md`. Không bước nào mở khi bước trước chưa xong:
   - **Học phần 2 (`HP2`):** Điền form 7 mục *"Câu chuyện kinh doanh"* (khối 12), lưu vào `bo-nao/3-Kien-thuc/Docs-Wiki/Cau-chuyen-kinh-doanh.md` và tick đủ checklist Học phần 2 (khối 20).
   - **Bước 1 (`B1`):** Nhập tên business và chọn model cho **Trợ lý điều hành** → xem trước (`--dry-run`) → cài **4 phòng ban + đúng 1 bot Trợ lý điều hành** (tự đổi tên bot `MausBot` mặc định nếu có, kèm mô tả vai khối 15, chưa tạo bot khác và chưa tạo lịch).
   - **Bước 2 (`B2`):** Bấm **Gửi cho Trợ lý** (xác nhận toàn văn = Câu chuyện kinh doanh + khối 13 nguyên văn) → đọc lại `Docs-Wiki/Ho-so-doanh-nghiep.md` Trợ lý vừa lưu rồi tick duyệt.
   - **Bước 3 (`B3`):** Mô tả ủy quyền đã nằm sẵn trong `SOUL` từ Bước 1 (tự kiểm); Chủ ghim Trợ lý lên đầu danh sách trong OpenMausBot rồi tick xác nhận.
   - **Bước 4 (`B4`):** Bấm **Gửi cho Trợ lý** khối 14 nguyên văn để Trợ lý đề xuất đội → tích chọn các vai (mặc định đủ 10 vai còn lại kèm mô tả khối 15), điền `{SẢN PHẨM}`, `{KHÁCH}`, 2 mức Ads và chọn model → xem trước rồi bấm **Tạo đội** (một lần duy nhất, chưa tạo lịch).
   - **Bước 5 (`B5`):** Kiểm tra bảng trạng thái 8 trang `Docs-Wiki` (`trống` / `có nội dung`) và tick xác nhận khi Trí nhớ chung đã đủ.
   - **Bước 6 (`B6`):** Huấn luyện từng nhân sự mở theo đúng thứ tự khối 16: **Media** (có sẵn mẫu khối 17 với nút **Sao chép**, không tự gửi) → **Nghiên cứu thị trường** → **Content và Copywriter** (mở cùng lúc) → **Chốt sale** → các vai còn lại khi dây chuyền cần tới.
   - **Bước 7 (`B7`):** Quy tắc ghi chép (khối 01) đã nằm sẵn trong brief cả 4 phòng ban từ Bước 1 (tự kiểm).
   - **Bước 8 (`B8`):** Kiểm tra đội bằng 3 bài test (khối 18): Test 1 gửi cho Trợ lý (`"Viết giúp anh một kịch bản video về <chủ đề>"`); Test 2 và Test 3 sao chép câu hỏi để dán cho Chốt sale và Quảng cáo; đánh dấu Đạt / Trượt cho từng bài.
   - **Xong Học phần 3 (`HP3-XONG`):** Rà checklist khối 19 (tự kiểm các mục xác minh được bằng file/API, còn lại Chủ tick).
   - **Học phần 6 (`HP6-LICH` — khoá cho tới khi `HP3-XONG`):** Rà 6 điều Nền móng (khối 11) rồi tạo 5 lịch chuẩn ebook (mặc định **ĐANG TẮT**; chỉ bật khi Chủ chủ động tích **Bật ngay**).

- **Quy tắc an toàn "Gửi cho Trợ lý" (Luật 2):** API `POST /api/lo-trinh/gui` chỉ nhận mã bước (`B2`, `B4`, `B8`) và tự dựng nội dung từ `ebook/khoi/` + dữ liệu Chủ đã lưu (từ chối mọi văn bản tự do từ trình duyệt), chỉ gửi tới đúng bot có `chiefOfStaff=true` và tên `"Trợ lý điều hành"`, dùng `--send-id` theo mã băm để bấm hai lần không gửi trùng, và xoá ngay file tạm sau khi gửi.
- Bạn vẫn có thể sinh nhanh file đội qua CLI bằng `npm run doi:sinh` (dựa trên `workspace/doi/thong-tin.json`, hoặc `doi/thong-tin.mau.json` khi chạy thử cục bộ).

## Ghép robot

- Khi lần đầu nối với OpenMausBot, VanPhongAI tự đoán bot ứng với từng robot trong 11 vị trí 3D (`Trợ lý điều hành` → `cao`, `Quảng cáo` → Trưởng Meta Ads, `Content` → Biên Kịch, `Nghiên cứu thị trường` → Tình Báo Đối Thủ...).
- Bấm nút **Ghép robot** trên thanh công cụ để đổi robot cho từng bot hoặc chọn **"Không gắn robot"**, rồi bấm **Lưu**.
- Bảng ghép lưu theo `botId` tại `workspace/mausbot-robots.json`.

## Phạm vi hiện tại (Giai đoạn 3)

- VanPhongAI hướng dẫn dựng đội đúng thứ tự Học phần 2–3 qua trang **Lộ trình** (`/lo-trinh.html`), lưu tiến độ tại `bo-nao/2-Doi-bot/Lo-trinh.md`, cài Trợ lý (B1) và đội (B4) bằng `openmausbot team apply` (không `--prune`), gửi nội dung chuẩn ebook cho riêng **Trợ lý điều hành** khi Chủ xác nhận, và mở khoá tạo 5 lịch ebook ở Học phần 6 sau khi qua đủ checklist Học phần 3.
- Chưa tự gửi tin nhắn theo lịch, chưa bật cổng duyệt bài / công cụ đăng bài & Ads qua MCP (thuộc các giai đoạn sau).

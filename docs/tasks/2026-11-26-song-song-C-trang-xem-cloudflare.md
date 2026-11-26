# Phiên C: Trang xem agent làm việc từ xa qua Cloudflare Tunnel, có đăng nhập

Đọc trước:
- `docs/tasks/2026-11-26-song-song-00-dieu-phoi.md` (phân quyền file, 7 mã vai);
- `CLAUDE.md`.

Mục tiêu của chủ: mở 1 trang trên Internet để người được cho phép (chủ, sếp) **xem** các agent đang làm gì. Phải đăng nhập mới xem được.

**Nguyên tắc số 1:** trang xem là một máy chủ **riêng, chỉ đọc**. **Không bao giờ** đưa máy chủ văn phòng (cổng 4173) ra Internet. Văn phòng có các nút đăng bài, bật quyền tự động, sửa SSOT, xóa brand, lưu kết nối. Chỉ cần lộ ra là người ngoài điều khiển được brand và tiêu tiền Ads.

---

## Tài liệu Cloudflare đã kiểm (26/11/2026)

**Tunnel** (https://developers.cloudflare.com/tunnel/get-started/, `/tunnel/get-started/quick-tunnels/`, `/tunnel/concepts/routing/`):
- **Quick Tunnel** (`trycloudflare.com`):
  - không cần tài khoản hay tên miền; tên miền đổi mỗi lần chạy;
  - "không cam kết thời gian hoạt động"; tối đa 200 yêu cầu cùng lúc;
  - **không hỗ trợ Server-Sent Events**;
  - docs ghi chỉ dùng để thử.
- **Tunnel có tên:**
  - cần **tên miền đã đưa lên Cloudflare**;
  - cài trên Windows: mở Command Prompt bằng quyền admin, chạy `cloudflared.exe service install <TUNNEL_TOKEN>`;
  - mỗi "Published application" là 1 luật dẫn hostname → `http://localhost:<cổng>`; dịch vụ nào không khai báo thì không lộ ra;
  - danh sách luật kết thúc bằng luật bắt-tất-cả `http_status:404`.

**Access** (https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/, `.../authorization-cookie/validating-json/`):
- Tạo ứng dụng Access kiểu Self-hosted cho hostname. Ứng dụng Access "mặc định từ chối tất cả".
- **Cảnh báo trong docs:** nếu không có ứng dụng Access, trang "ai trên Internet cũng xem được".
- Máy gốc kiểm header `Cf-Access-Jwt-Assertion`:
  - lấy khóa từ `https://<team>.cloudflareaccess.com/cdn-cgi/access/certs`, so `kid`, không ghi cứng khóa (khóa đổi mỗi 6 tuần);
  - kiểm `iss` = team domain, `aud` chứa AUD tag của ứng dụng, `exp` còn hạn;
  - ví dụ Node trong docs dùng `jose.createRemoteJWKSet` + `jose.jwtVerify`.
- **Chưa kiểm được:** các bước cụ thể của đăng nhập mã một lần qua email (One-time PIN), cú pháp chính sách cho phép theo email, số người dùng miễn phí. README ghi "theo hướng dẫn chính thức" kèm link, không tự bịa con số.

---

## 1. Máy chủ trang xem: `src/viewer-server/`

- Máy chủ http riêng, nghe **chỉ trên `127.0.0.1`**, cổng mặc định 4186 (cấu hình được).
  - Từ chối chạy nếu host không phải loopback. Test cho điều này.
- **Không** gọi hay chuyển tiếp sang máy chủ văn phòng. **Không** đọc session token văn phòng. Đọc thẳng file trong `workspace/` ở chế độ chỉ đọc.
- Route:
  - **chỉ có** `GET /` và file tĩnh của trang xem;
  - `GET /viewer/api/snapshot`;
  - `POST /viewer/login`, `POST /viewer/logout`.
  - Mọi route khác trả 404. Test liệt kê route.
- `buildViewerSnapshot(rootDir)` dựng dữ liệu theo **danh sách trường được phép**, không trả nguyên file:
  - tên brand đang chạy;
  - 7 vai: trạng thái, bước đang làm, lần chạy gần nhất (theo `src/autopilot/vp-chay-run-tracker.ts` và log chạy);
  - dòng thời gian sự kiện gần đây, tối đa 100 mục, chỉ gồm tiêu đề và thời điểm;
  - bài đã đăng (tiêu đề, giờ, link công khai), số bài nháp đang chờ;
  - Ads: chi hôm nay / trần ngày / trần đợt, số chiến dịch đang chạy;
  - danh sách domain đối thủ đang theo dõi; tiêu đề và link bản tin hôm nay.
- **Không bao giờ** trả:
  - token, mật khẩu, session token, nội dung `connections` / tích hợp;
  - `autonomy.json`, sổ Ads, thang tin cậy;
  - ID tài khoản quảng cáo, chat ID Telegram;
  - nội dung SSOT thô; nội dung SKILL.md.
- Mọi chuỗi đi qua hàm lọc token có sẵn (`redactVpChayLogSecrets` trong `vp-chay-run-tracker.ts`) trước khi trả.
- Chủ ẩn được từng mục (ví dụ ẩn Ads) trong `workspace/viewer.json`. Mặc định hiện tất cả các mục được phép ở trên.
- Header mọi phản hồi:
  - `Content-Security-Policy: default-src 'self'` (kèm các nguồn cần cho three.js, nếu có);
  - `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`;
  - `X-Content-Type-Options: nosniff`.

## 2. Đăng nhập (bắt buộc, không có chế độ không đăng nhập)

`workspace/viewer.json` có `authMode`:

### `PASSWORD` (mặc định; dùng được với cả Quick Tunnel)
- Chủ đặt tài khoản bằng `npm run vp -- viewer add-user <tên>`. Mật khẩu **nhập ẩn trong terminal**, không nhận qua tham số dòng lệnh.
  - Agent và Claude không đặt mật khẩu thay chủ.
  - Tối đa 5 tài khoản, tất cả chỉ có quyền xem.
- Lưu `workspace/viewer-auth.json`: băm `scrypt` + salt riêng, so sánh thời gian hằng.
- Phiên đăng nhập:
  - cookie ngẫu nhiên 32 byte, `HttpOnly`, `Secure`, `SameSite=Strict`, hết hạn 12 giờ;
  - lưu phía máy chủ; đăng xuất thì xóa.
- Chống dò mật khẩu: sai 5 lần trong 10 phút thì khóa tài khoản đó 15 phút, và có giới hạn tổng số lần thử mỗi phút.
- Chưa có tài khoản nào thì máy chủ trang xem **không chạy** và báo cách tạo.
- Mỗi lần có người đăng nhập thành công, báo Telegram cho chủ (nếu đã bật Telegram).

### `CLOUDFLARE_ACCESS` (khi chủ có tên miền trên Cloudflare)
- Cấu hình `teamDomain` và `aud`.
- Mọi yêu cầu phải có `Cf-Access-Jwt-Assertion` hợp lệ, kiểm theo docs ở trên bằng gói `jose` (gói mới duy nhất được thêm). Không có hoặc sai thì trả 403.
- Đăng nhập do Access đảm nhận (ví dụ mã một lần qua email). Danh sách email được phép cấu hình trên Cloudflare.
- Ghi email trong JWT vào nhật ký truy cập (lọc nếu cần).

Test:
- chưa đăng nhập thì `/viewer/api/snapshot` trả 401;
- mật khẩu sai, khóa sau 5 lần;
- cookie hết hạn;
- chế độ Access: JWT thiếu, sai chữ ký, sai `aud`, hết hạn đều bị chặn. Dùng bộ khóa tự sinh trong test, không gọi mạng thật.

## 3. Giao diện trang xem: `src/viewer-ui/`

- Dùng lại cảnh 3D bằng cách **import** `src/office-ui/scene-architecture.js` và `robots-and-motion.js` (là ES module, three.js nạp qua importmap `/vendor/three/...`).
  - **Không sửa** 2 file này (thuộc phiên A).
  - Không import `app.js` (có nút điều khiển).
  - Nếu 2 file phụ thuộc `app.js` nhiều quá, làm bảng 2D đơn giản và ghi lý do trong báo cáo.
- Bên cạnh cảnh 3D có:
  - thẻ trạng thái 7 vai;
  - dòng thời gian;
  - bài đã đăng;
  - tóm tắt Ads.
- **Không có nút nào làm thay đổi dữ liệu.**
- Cập nhật bằng **gọi lại mỗi 5 giây** (không dùng Server-Sent Events, vì Quick Tunnel không hỗ trợ). Tab bị ẩn thì ngừng gọi.
- Hiển thị dữ liệu bằng `textContent`, không dùng `innerHTML` với dữ liệu.
- Tiếng Việt; xem tốt trên điện thoại (sếp hay xem bằng điện thoại).

## 4. Chạy trang xem và tunnel

- CLI:
  - `npm run vp -- viewer start [--port 4186]`;
  - `npm run vp -- viewer add-user`, `npm run vp -- viewer remove-user`, `npm run vp -- viewer status`.
- `scripts/register-schedule.ps1`: thêm task "VanPhongAI-Viewer". Chỉ đăng ký khi chủ chọn bật (tham số `-WithViewer`). Cài đặt giống task văn phòng.
- `scripts/start-quick-tunnel.ps1`, chỉ để thử:
  - chạy `cloudflared tunnel --url http://localhost:4186`;
  - in URL `trycloudflare.com` ra màn hình;
  - từ chối chạy nếu `authMode` chưa cấu hình xong hoặc chưa có tài khoản.
  - Script **không tải hay cài** cloudflared. Chưa có thì báo chủ tự cài theo link chính thức.
- Tunnel có tên: chủ tự làm trên dashboard Cloudflare. Token tunnel **không bao giờ** nằm trong repo, log hay chat. README ghi các bước:
  1. đưa tên miền lên Cloudflare;
  2. tạo tunnel;
  3. `cloudflared.exe service install <TOKEN>` bằng quyền admin;
  4. thêm Published application trỏ tới `http://localhost:4186` (**chỉ cổng này**);
  5. tạo ứng dụng Access, bật kiểm JWT ở máy gốc (`authMode: CLOUDFLARE_ACCESS`).
- `vp doctor`, thêm 1 hàm kiểm (chỉ khi trang xem được bật):
  - đã có tài khoản hoặc đã cấu hình Access;
  - trang xem chỉ nghe trên `127.0.0.1`;
  - **máy chủ văn phòng cũng chỉ nghe trên `127.0.0.1`**: báo LỖI nếu host khác loopback;
  - cảnh báo khi dùng Quick Tunnel cho tuần chạy thật.
- `.claude/settings.json`: thêm `viewer-auth` vào danh sách chặn Bash, và chặn Read/Edit/Write `workspace/viewer-auth.json`.
- README: mục "Trang xem từ xa" ở cuối.

---

## Test tối thiểu

1. Trang xem từ chối nghe trên host khác loopback.
2. Chỉ có đúng các route ở mục 1; route lạ trả 404; không có route nào chuyển tiếp sang văn phòng.
3. Chưa đăng nhập thì snapshot trả 401; đăng nhập đúng trả 200.
4. **Không lộ bí mật:**
   - tạo `workspace/` giả có token giả (`EAA...`, token Telegram dạng `123456:ABC...`, `sk-...`, `access_token=...`), `autonomy.json`, kết nối, ID tài khoản Ads;
   - kiểm JSON snapshot không chứa bất kỳ chuỗi nào trong đó;
   - kiểm snapshot không có khóa nào ngoài danh sách được phép.
5. Chống dò mật khẩu: khóa sau 5 lần sai.
6. Access: 4 trường hợp JWT xấu đều bị chặn; JWT tốt thì qua.
7. Có đủ các header bảo mật.
8. Mật khẩu không nhận qua tham số dòng lệnh; file `viewer-auth.json` không chứa mật khẩu gốc.
9. `start-quick-tunnel.ps1` từ chối chạy khi chưa có tài khoản (kiểm tĩnh nội dung script).

## Phải kiểm thật (không làm được thì ghi "chưa kiểm")

- Chạy trang xem ở 4186, mở bằng trình duyệt, đăng nhập. Chụp màn hình máy tính và điện thoại (thu nhỏ cửa sổ).
- Nếu máy có cloudflared: chạy Quick Tunnel, mở URL từ máy khác hoặc điện thoại, xác nhận phải đăng nhập mới xem được.

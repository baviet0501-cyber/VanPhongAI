# 17. Giải Phẫu Hạ Tầng `All1 Browser` (`profiledeck-pure-rust`) & Đấu Nối Kịch Bản Đăng Bài Trực Tiếp Cho Tầng 3

> **Nguồn mã nguồn thực tế đã đối chiếu:** `D:\Viet\profiledeck-pure-rust` (Phiên bản `All1 Browser 0.4.0-rust.2` — Workspace Rust gồm `backend/`, `desktop/`, `admin/`).

Việc rà soát trực tiếp mã nguồn `profiledeck-pure-rust` cho thấy **bạn đã xây sẵn một hạ tầng Local API + MCP Server + Automation Engine bằng Rust cực kỳ bài bản và an toàn**. Nhờ vậy, Tầng 3 của `VanPhongAI` không cần đoán mò giao thức nữa mà **cắm khớp 100% từng byte** vào `All1 Browser` ngay lập tức, đồng thời xác định rõ **5 nâng cấp nhỏ cực đắt giá** có thể bổ sung vào kịch bản đăng bài hiện có.

---

## 1. Hạ Tầng Kết Nối Có Sẵn Trong `All1 Browser` Mà `VanPhongAI` Dùng Được Ngay

Từ các file `desktop/src/services/local_api/mod.rs`, `desktop/src/services/mcp/mod.rs`, `desktop/src/services/mcp/tools.rs` và `contracts/local-api/host-protocol.md`:

1. **Cổng MCP Chuẩn Chạy Ngầm Cục Bộ (`POST http://127.0.0.1:47860/mcp`):**
   - Hỗ trợ đầy đủ JSON-RPC 2.0 Streamable HTTP (các phiên bản MCP `2025-11-25`, `2025-06-18`, `2025-03-26`, `2024-11-05`), xác thực bằng header `Authorization: Bearer <apiKey>`.
   - Đã tích hợp sẵn **32 công cụ `all1_*`** (tương thích ngược cả tiền tố `tta_*`):
     - Quản lý & lọc hồ sơ kênh: `all1_status`, `all1_list_profiles` (lọc theo `group`, `tag`, `query`, kèm trạng thái `health` và `running`), `all1_get_profile`, `all1_list_groups_tags`.
     - Quản lý kịch bản & lịch chạy: `all1_automation_overview`, `all1_get_playbook`, `all1_validate_playbook`, `all1_save_playbook`, `all1_run_automation` (hỗ trợ cả hẹn giờ `scheduledAt` chuẩn ISO-8601!), `all1_list_runs`, `all1_get_run`, `all1_get_run_screenshot`, `all1_stop_run`.
     - Cầu nối mở rộng toàn năng: `all1_list_endpoints` và `all1_api_request` (gọi bất kỳ route hợp lệ nào dưới `/api/v1/*`).
2. **Cơ Chế Bảo Mật & Chốt Chặn An Toàn Đã Được Kiểm Chứng (9 Vòng Red Team):**
   - Tự động che mọi trường nhạy cảm (`password`, `2fa`, `cookies`, `token` → `"***"`) và ẩn đường dẫn gỡ lỗi trình duyệt (`wsendpoint`, `debugport`) khỏi đầu ra MCP.
   - Khóa cứng các route nhạy cảm (`/account`, `/backup`, `/vault`, `/events`) chỉ cho giao diện chính có `X-ProfileDeck-UI` gọi.
   - **Đặc biệt trong `facebook_post.rs` & `ai_rescue.rs`:** Hệ thống kiểm tra xác định (deterministic) các màn hình đăng nhập, Checkpoint (`956`, `282`), 2FA, CAPTCHA (`g-recaptcha`, `h-captcha`), khóa tính năng tạm thời và chuyển hướng lệch tên miền — **dừng kịch bản ngay lập tức mà tuyệt đối không gọi AI thao tác trên màn hình bảo mật/CAPTCHA**.
   - **Ràng buộc nhân trình duyệt (`HANDOVER.md` mục Giới hạn đã biết):** Kịch bản tự động chỉ chạy trên **hồ sơ nhân Chrome** (hồ sơ nhân Firefox sẽ bị từ chối). Do đó `Agent 05` của `VanPhongAI` sẽ luôn lọc các hồ sơ Fanpage/kênh có `browserType = "chrome"` và `health = "live"`.

---

## 2. Luồng Gọi Lệnh Chuẩn Xác 4 Bước Từ `VanPhongAI (Agent 05)` Sang Kịch Bản `"facebook-post"` Hiện Có

Qua đối chiếu `desktop/assets/facebook-post.json`, `facebook_post.rs`, `automation/routes.rs` và `automation/store/mod.rs`, đây là luồng gọi thực tế không sai một tham số nào:

```mermaid
sequenceDiagram
    participant VP as VanPhongAI (Agent 05)
    participant User as Chủ Doanh Nghiệp (Publish Gate)
    participant MCP as All1 Browser MCP (127.0.0.1:47860/mcp)
    participant Chrome as Hồ sơ Chrome Chính chủ (Fanpage)

    VP->>MCP: 1. all1_list_profiles({ group: "He_Thong_Fanpage" })
    MCP-->>VP: Danh sách profileIds (lọc Chrome + health="live")
    VP->>User: Trình duyệt Nội dung + Ảnh + Fanpage đích + Giờ hẹn đăng
    User-->>VP: Xác nhận Duyệt đăng
    VP->>MCP: 2. all1_api_request(POST /api/v1/automation/media, { name, dataBase64 })
    Note over VP,MCP: Lưu ý quan trọng từ code Rust: Gọi qua MCP bắt buộc truyền dataBase64<br/>(truyền đường dẫn đĩa "path" bị chặn 403 khi from_ui=false!)
    MCP-->>VP: Trả về { id: "<media_uuid>" }
    VP->>MCP: 3. all1_api_request(POST /api/v1/automation/scenarios/validate,<br/>{ scenario: "facebook-post", input: { targetType: "page", targetUrl, content, mediaIds } })
    MCP-->>VP: { valid: true }
    VP->>MCP: 4. all1_api_request(POST /api/v1/automation/runs,<br/>{ scenario: "facebook-post", profileIds, input, scheduledAt })
    MCP->>Chrome: Mở URL Page -> Bấm "Chuyển ngay" sang tư cách Fanpage -> Soạn bài -> Tải ảnh -> Đăng
    Chrome-->>MCP: Đóng hộp thoại & Trích xuất link bài đăng (postUrl)
    VP->>MCP: all1_get_run({ runId }) (hoặc all1_get_run_screenshot nếu báo lỗi)
    MCP-->>VP: Trả về postUrl thật -> Lưu vào ad-matrix.json cho Agent 06!
```

### Lưu ý kỹ thuật cực kỳ quan trọng phát hiện từ mã nguồn Rust:
- **Quy tắc tải ảnh qua MCP (`mcp/tools.rs` dòng 954 & `store/mod.rs` dòng 485):** Khi gọi từ bên ngoài qua MCP (`from_ui = false`), `All1 Browser` chủ động chặn trường `"path"` để chống lỗ hổng đọc trộm file nội bộ trên đĩa, nhưng **hỗ trợ hoàn toàn trường `"dataBase64"`** (tối đa `10 MB/ảnh`, tối đa `10 ảnh/bài`, định dạng `JPG / PNG / WebP`). Vì vậy Adapter của `VanPhongAI` sẽ tự động đọc file ảnh từ `workspace/` mã hóa sang `dataBase64` trước khi đẩy qua `POST /api/v1/automation/media`.
- **Tự động chuyển tư cách Quản trị viên sang Fanpage (`switchToPage` → `confirmSwitch`):** Khi đặt `targetType: "page"` kèm `targetUrl` của Fanpage, kịch bản `facebook-post.json` đã xử lý sẵn bước bấm nút *"Chuyển ngay (Switch now)"* để đăng đúng dưới tên Fanpage chứ không đăng nhầm bằng nick cá nhân quản trị!
- **Hỗ trợ biến thiên câu chữ (`expand_spintax`):** Hàm `execute_post` (dòng 261) đã tích hợp sẵn bộ bung cú pháp `{Phương án A|Phương án B}`, nhưng ở tầng `VanPhongAI` ta ưu tiên để `Agent 03` viết hẳn từng bản nội dung biến thiên ngữ nghĩa sâu sắc riêng cho từng Fanpage chuyên đề/chi nhánh để đạt điểm phân phối tự nhiên cao nhất.

---

## 3. Năm Đề Xuất Điều Chỉnh & Mở Rộng Kịch Bản Đăng Bài Trong `All1 Browser`

Vì bạn cho biết **có thể điều chỉnh thêm kịch bản đăng bài trong `All1 Browser` nếu cần**, dưới đây là **5 nâng cấp nhỏ gọn, ít đụng chạm kiến trúc cũ nhưng mở khóa sức mạnh cực lớn** khi kết hợp với `ALL1 WorkFlow` (Tầng 2) và `Agent 06 Ads Performance` (Tầng 3):

| Thứ tự ưu tiên | Hiện trạng trong `profiledeck-pure-rust` | Đề xuất nâng cấp cụ thể (File cần chạm) | Giá trị mang lại cho Hệ sinh thái `ALL1` |
| :--- | :--- | :--- | :--- |
| **1. Mở hỗ trợ Đăng Video Ngắn / Reels (`MP4`)** | `store/mod.rs` (`detect_image_format`) và `facebook_post.rs` hiện chỉ nhận ảnh `JPG/PNG/WebP ≤ 10 MB`, selector file đang ưu tiên `accept*="image"`. | - Cho phép lưu thêm `video/mp4` trong `AutomationStore` (nâng trần riêng cho video lên `100–250 MB`).<br/>- Bổ sung selector `accept*="video"` và/hoặc kịch bản `desktop/assets/facebook-reels.json` (luồng *Tạo thước phim → Tải MP4 → Tiếp → Điền mô tả → Chia sẻ ngay*). | Nối thông hoàn toàn ống dẫn tự động từ **`ALL1 WorkFlow` (xuất lô video 9:16 MP4)** thẳng sang **`All1 Browser` đăng Reels lên hệ thống Page**! |
| **2. Bổ sung trường `firstComment` (`Link-in-Reply` tự động)** | `facebook_post.rs` dòng 468 đã trích xuất được `post_url` ngay sau khi đăng xong rồi kết thúc luôn. | Thêm trường tùy chọn `firstComment?: String` vào `FacebookPostScenario`: ngay khi lấy được `post_url` khác rỗng, điều hướng tới `post_url`, tìm ô bình luận dưới tư cách Fanpage và gửi `firstComment` (chứa link mua / thông tin bảo hành). | Tránh hình phạt **giảm `30%–50%` reach của thuật toán 2026** khi để link bán hàng trong thân bài chính! |
| **3. Thêm Tool MCP thứ 33 `all1_publish_post`** | 32 tool MCP hiện có `all1_run_automation` chỉ nhận `scenario = "facebook-playbook"`; muốn chạy `"facebook-post"` phải gọi vòng qua `all1_api_request`. | Đăng ký thêm tool `all1_publish_post` trong `desktop/src/services/mcp/tools.rs` (nhận trực tiếp `profileIds`, `targetType`, `targetUrl`, `content`, `mediaIds`, `firstComment?`, `scheduledAt?`). | Giúp mọi AI Agent (Claude, Codex, Antigravity, `VanPhongAI`) gọi đăng/hẹn lịch Fanpage chỉ bằng 1 tool định danh rõ ràng, có schema kiểm lỗi chặt. |
| **4. Hỗ trợ Hẹn lịch Nội bộ của Facebook / Meta Business Suite (`nativeScheduleAt`)** | `scheduledAt` hiện tại hẹn giờ ở bộ lập lịch cục bộ của app (`scheduler.rs` — cần máy đang bật đúng giờ đó để mở trình duyệt lên đăng). | Thêm tùy chọn đăng qua trang công cụ chuyên nghiệp của Page / Meta Business Suite để đặt lịch hẹn giờ trực tiếp trên máy chủ Meta. | Kể cả khi tắt máy tính cá nhân ban đêm hay cuối tuần, bài và Reels vẫn tự động lên sóng đúng khung giờ vàng! |
| **5. Kịch bản Đăng Đa Nền Tảng (`tiktok-studio-post.json`)** | Hiện tại tập trung cho hệ sinh thái Facebook (`facebook-post`, `facebook-playbook`). | Nhân bản kiến trúc `StepSpec` + `Candidate` + `AiRescue` cực chuẩn sẵn có của `facebook_post.rs` sang file cấu hình `desktop/assets/tiktok-post.json` (`tiktok.com/tiktokstudio/upload`). | Biến `All1 Browser` thành trung tâm xuất bản đa kênh thực thụ (cùng 1 video từ `ALL1 WorkFlow` phủ cả Facebook Reels lẫn TikTok chính chủ). |

---

## 4. Vòng Lặp Khép Kín: `All1 Browser (postUrl)` → `Agent 06 (Meta Ads)`

Nhờ việc `facebook_post.rs` trả về chính xác đường dẫn bài viết vừa đăng (`postUrl` chứa mã bài viết trên Fanpage):
1. `Agent 05` lưu `postUrl` đó vào đúng ô biến thể tương ứng (ví dụ `MA-H2-B`) trong `ad-matrix.json`.
2. Sau `24–48 giờ` chạy tự nhiên (đúng quy luật *"Đo trước, chi sau"* từ Ebook và Slide 06), `Agent 06` kiểm tra bài nào có tỉ lệ xem hết và tương tác thật cao nhất → tự động đề xuất dùng chính `existingPostId` đó để tạo chiến dịch nháp **`status: "PAUSED"`** trên tài khoản Meta Ads test của bạn, giữ nguyên toàn bộ lượt thích và bình luận thật đã tích lũy trên bài!

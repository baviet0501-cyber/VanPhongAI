# 21. Thiết Kế Bàn Giao: Bộ Điều Khiển Trình Duyệt Trực Tiếp Qua MCP (`All1 Browser`) & Kiến Trúc Kho Script JS Tự Chữa Lành Cho `VanPhongAI`

> **Trạng thái hạ tầng phía `All1 Browser` (`D:\Viet\profiledeck-pure-rust`):** Đã triển khai, kiểm chứng test đầu-cuối và đóng gói sẵn trong bản `All1 Browser 0.4.0-rust.2` (**44 công cụ `all1_*`** trên `POST http://127.0.0.1:47860/mcp`).
> **Mục tiêu tài liệu này:** Bàn giao đầy đủ hợp đồng giao thức thật (11 công cụ MCP điều khiển trang trực tiếp + chốt chặn Red-Line) và bản thiết kế kiến trúc chi tiết để triển khai **Kho Script JS Cô Lập + Động Cơ Tự Chữa Lành Bằng 9Router** bên phía `VanPhongAI`.

---

## 1. Tại Sao Chuyển Sang Kiến Trúc 2 Đầu (`All1 Browser MCP` + `VanPhongAI Script Engine`)?

Trước đây, luồng đăng bài Fanpage phụ thuộc vào kịch bản `facebook-post` đóng cứng bên trong binary Rust của `All1 Browser`. Mỗi khi Facebook, TikTok Studio, Shopee hay Threads đổi nhãn nút, thêm bước wizard hoặc chèn hộp thoại phụ, kịch bản cứng sẽ gãy và buộc phải sửa mã nguồn Rust rồi đóng gói lại `.exe`.

Kiến trúc mới tách bạch triệt để **Tay-Mắt Antidetect** và **Bộ Não Kịch Bản**:

```mermaid
flowchart LR
    subgraph VP["VanPhongAI (Bộ Não & Kho Script)"]
        Runner["Sandboxed JS Runner (node:vm / Worker)"]
        Store["workspace/browser-scripts/*.js + Git Rollback"]
        Healer["9Router Self-Healer (chỉ bật khi gãy bước)"]
        Runner <--> Store
        Runner -- "Lỗi UI/Selector" --> Healer
        Healer -- "Vá script + chạy tiếp" --> Store
    end

    subgraph AB["All1 Browser (127.0.0.1:47860/mcp)"]
        MCP["11 Interactive Browser MCP Tools"]
        Guards["Red-Line Guards (409 Halt)"]
        PD["Stealth PageDriver (--remote-debugging-pipe)"]
        MCP --> Guards --> PD
    end

    Runner -- "0 LLM Token (99% lượt chạy)" --> MCP
    Healer -- "snapshot + screenshot + click/type" --> MCP
```

1. **99% lượt chạy thường ngày tốn `0` token LLM:** `VanPhongAI` chạy thẳng file `.js` đã lưu trong `workspace/browser-scripts/` thông qua đối tượng `page.*` nối vào MCP của `All1 Browser`. Mọi cú click, cuộn trang, gõ phím, nhấn `Shift+Enter` đều đi qua `PageDriver` của `All1 Browser` (có rung tọa độ chuột `±20%`, giữ chuột `35–95ms`, gõ theo cụm `15–45ms`, không để lại dấu vết Playwright trên MXH).
2. **Khi nền tảng đổi giao diện:** Bước bị gãy ném ngoại lệ -> `9Router Self-Healer` lập tức gọi `all1_page_snapshot` + `all1_page_screenshot` để nhìn giao diện thực tế, bấm hoàn tất nốt bài đăng đang chạy dở, sau đó **tự viết bản vá cập nhật file `.js`** kèm lưu lịch sử phiên bản để lần chạy sau qua thẳng mà không cần gọi lại LLM.
3. **Khi gặp Cổng Bảo Mật / Rủi Ro Tài Chính:** Tầng `Red-Line Guards` ngay trong `All1 Browser` trả mã lỗi cứng `409` (`checkpoint`, `captcha`, `not_logged_in`, `two_factor_required`, `payment_gate`, `off_domain`) và giữ nguyên cửa sổ Chrome đang mở để Chủ doanh nghiệp vào kiểm tra trực tiếp — **tuyệt đối không để AI tự bấm mò gây khóa tài khoản**.

---

## 2. Hợp Đồng 11 Công Cụ MCP Điều Khiển Trang Đã Mở Sẵn Trong `All1 Browser`

Tất cả công cụ đều gọi qua `POST http://127.0.0.1:47860/mcp` (JSON-RPC 2.0 `method: "tools/call"`, header `Authorization: Bearer <apiKey>`). Kết quả JSON nằm ở `result.content[0].text` (trừ `all1_page_screenshot` trả trực tiếp khối ảnh `result.content[0] = { type: "image", mimeType: "image/jpeg", data: "<base64>" }`); khi lỗi nghiệp vụ/chốt chặn, `result.isError === true` và chuỗi thông báo chứa mã lỗi ở hậu tố `(mã_lỗi)` — ví dụ `"Lỗi 409: ... (checkpoint)"`.

| # | Tên công cụ MCP | Route nội bộ tương ứng | Chức năng & Tham số chính |
| :--- | :--- | :--- | :--- |
| **34** | `all1_browser_connect` | `POST /api/v1/automation/browser/connect` | Mở trình duyệt Chrome của hồ sơ (nếu chưa chạy) và trả `{ profileId, openedNow, url, title, tabs, guard }`. Chỉ khi truyền `exposeCdpWs: true` (và hồ sơ không khóa DevTools) mới trả thêm `cdpWsUrl` (`ws://127.0.0.1:<port>/devtools/browser/<token>`) để nối Playwright `connectOverCDP` trên web thường. |
| **35** | `all1_page_tabs` | `POST /api/v1/automation/browser/tabs` | Quản lý đa tab: `action = "list" \| "new" \| "activate" \| "close"`, `targetId?`, `url?`, `allowedHosts?`. |
| **36** | `all1_page_navigate` | `POST /api/v1/automation/browser/navigate` | Điều hướng tới `url` (`http://` hoặc `https://`), kiểm tra `allowedHosts` cả trước và sau redirect, kiểm tra `guard` sau khi tải xong (`timeoutMs` mặc định `15000`). |
| **37** | `all1_page_snapshot` | `POST /api/v1/automation/browser/snapshot` | Đọc danh sách tối đa `150` phần tử tương tác đang hiển thị (`idx`, `role`, `tag`, `text`, `ariaLabel`, `placeholder`, `inDialog`, `x`, `y`, `w`, `h`), kèm `url`, `title`, `textExcerpt` (`1500` ký tự) và `guard: { safe, code, reason }`. Không ném lỗi khi `guard.safe = false` (trừ khi truyền `enforceGuards: true`) để Agent đọc chẩn đoán an toàn. |
| **38** | `all1_page_screenshot` | `POST /api/v1/automation/browser/screenshot` | Chụp khung nhìn hiện tại dạng JPEG (`≤ 1280px`) và trả về MCP `image` block để mô hình đa phương thức nhìn bố cục trực quan. |
| **39** | `all1_page_click` | `POST /api/v1/automation/browser/click` | Click giả lập người thật theo `idx` (từ `snapshot`) hoặc tổ hợp `{ selector, role, text, ariaLabel, placeholder, exact, preferDialog }`. Chặn cứng với `409` nếu `guard.safe = false`. |
| **40** | `all1_page_type` | `POST /api/v1/automation/browser/type` | Focus vào phần tử đích (nếu truyền `idx`/`selector`/`role`/`ariaLabel`/`placeholder`/`targetText`), tùy chọn `clearFirst: true` (`Ctrl+A` + `Backspace`), gõ `text` nhịp người thật. **Quan trọng:** bật `multilineInline: true` cho ô bình luận/chat (dùng `Shift+Enter` khi xuống dòng thay vì `Enter` gửi sớm); bật `submitEnter: true` nếu muốn nhấn `Enter` chốt gửi sau khi gõ xong. |
| **41** | `all1_page_press` | `POST /api/v1/automation/browser/press` | Gửi phím điều khiển: `Enter`, `Shift+Enter`, `Escape`, `Tab`, `Backspace`, `Delete`, `ArrowDown`, `ArrowUp`, `ArrowLeft`, `ArrowRight`, `Space`, `Home`, `End`, `PageDown`, `PageUp`, `Control+A`. |
| **42** | `all1_page_scroll` | `POST /api/v1/automation/browser/scroll` | Cuộn mượt theo trục dọc `deltaY` (`-5000..5000`, mặc định `600`). |
| **43** | `all1_page_upload` | `POST /api/v1/automation/browser/upload` | Đính kèm ảnh / video MP4 vào `input[type="file"]` thông qua mảng `mediaIds` (đã tải trước qua `POST /api/v1/automation/media` bằng `dataBase64`, hỗ trợ MP4 tới `150 MiB`). Tự động dò `input[type="file"]` ẩn trong dialog nếu không truyền `selector`/`idx`. |
| **44** | `all1_page_eval` | `POST /api/v1/automation/browser/eval` | Chạy biểu thức JS đọc/trích xuất DOM (`expression` tối đa `16 KB`, `awaitPromise: true`), tự động che secret qua `mask()` và chặn nếu trang vi phạm `guard`. |

### Bảng Mã Dừng An Toàn (`guard.code` / Hậu tố lỗi `409`)

Khi bất kỳ công cụ nào trả về một trong các mã dưới đây, `VanPhongAI` **PHẢI dừng ngay lập tức, KHÔNG gọi Self-Healer sửa script, KHÔNG thử lại**, và đẩy cảnh báo về Hộp thư Chủ doanh nghiệp (`HALTED_SECURITY_CHECKPOINT`):

- `checkpoint`: Trang khóa / xác minh danh tính (`956`, `282`, `/checkpoint/`, `security_check`).
- `captcha`: Xuất hiện khung reCAPTCHA, hCaptcha, Cloudflare Turnstile, Arkose FunCaptcha.
- `not_logged_in`: Mất phiên đăng nhập / bị đẩy ra màn hình nhập mật khẩu.
- `two_factor_required`: Đòi mã xác thực 2 lớp (`approvals_code`, `one-time-code`).
- `payment_gate`: Xuất hiện ô nhập thẻ ngân hàng / cổng thanh toán (`cc-number`, Stripe, Checkout).
- `off_domain`: Trang bị điều hướng ra ngoài danh sách `allowedHosts` của tác vụ.
- `restricted`: Tài khoản bị nền tảng tạm khóa tính năng đăng/tương tác.

---

## 3. Thiết Kế Chi Tiết Bên Phía `VanPhongAI`

### 3.1. Cấu Trúc Thư Mục Đề Xuất Trong `VanPhongAI`

```text
VanPhongAI/
├── src/
│   └── browser-agent/
│       ├── mcp-page-sdk.ts         # Đối tượng `page` bọc 11 tool all1_page_* + upload mediaBase64
│       ├── sandbox-runner.ts       # Thực thi script .js trong node:vm cô lập (cấm fs/process/net)
│       ├── script-store.ts         # Quản lý phiên bản, lịch sử sửa đổi & tự động rollback
│       ├── self-healer.ts          # Vòng lặp 9Router đọc snapshot+screenshot -> chữa nóng + vá file .js
│       └── seed-scripts/           # Bộ script khởi tạo ban đầu
│           ├── facebook-page-post.js
│           └── tiktok-studio-upload.js
└── workspace/
    └── browser-scripts/            # Kho script sống tại runtime (có Git nội bộ theo dõi lịch sử)
        ├── manifest.json           # Phiên bản hiện hành, số lần pass/fail liên tiếp của từng script
        ├── facebook-page-post.js
        └── history/
            └── facebook-page-post.v1.js
```

### 3.2. Thiết Kế Sandbox Thực Thi Script (`sandbox-runner.ts`)

Để chống tuyệt đối **Prompt Injection từ nội dung trang web** (ví dụ bình luận lạ trên Fanpage gài lệnh lừa AI lúc tự sửa script chèn code đọc file `.env` hoặc chạy shell), mọi script trong `workspace/browser-scripts/*.js` phải tuân thủ:

1. **Môi trường `node:vm` khóa chặt (`vm.createContext` với `codeGeneration: { strings: false, wasm: false }`):**
   - **KHÔNG** truyền `process`, `require`, `import`, `fs`, `fetch`, `Buffer`, `globalThis.WebSocket`, hay `child_process`.
   - Chỉ truyền duy nhất:
     - `page`: SDK bất đồng bộ đã khóa cứng `profileId` + `allowedHosts` của tác vụ hiện tại.
     - `input`: Dữ liệu đầu vào chỉ-đọc (`Object.freeze`) đã qua cổng kiểm duyệt nội dung (`lintMarketingCopy` + `AutopilotGateReceipt`).
     - `step(stepName, async () => { ... })`: Hàm bọc từng bước để ghi nhật ký bước nào thành công, bước nào gãy (giúp `self-healer.ts` biết chính xác script gãy ở bước nào!).
     - `sleep(ms)`: Tối đa `30_000ms` mỗi lần gọi; tổng thời gian chạy toàn script khóa ở `180_000ms`.
2. **Bề mặt API `page.*` cung cấp cho Script:**
   ```js
   // Ví dụ: workspace/browser-scripts/facebook-page-post.js
   async function run(page, input, { step, sleep }) {
     await step("open_page", async () => {
       await page.goto(input.targetUrl);
       // Tự chuyển sang tư cách Fanpage nếu có nút Switch
       const switched = await page.clickIfPresent({ role: "button", ariaLabel: "Chuyển ngay" })
         || await page.clickIfPresent({ role: "button", text: "Switch now" });
       if (switched) {
         await page.clickIfPresent({ role: "button", text: "Chuyển" });
         await sleep(2000);
         await page.goto(input.targetUrl);
       }
     });

     await step("open_composer_and_fill", async () => {
       await page.clickFirst([
         { role: "button", text: "Bạn đang nghĩ gì" },
         { role: "button", text: "What's on your mind" },
         { role: "button", text: "Tạo bài viết" }
       ]);
       if (input.content) {
         await page.type({ role: "textbox", preferDialog: true }, input.content);
       }
       if (input.mediaIds.length > 0) {
         await page.upload(input.mediaIds);
         await sleep(1500);
       }
     });

     await step("advance_and_submit", async () => {
       // Tự qua tối đa 3 bước "Tiếp" nếu là hộp thoại Reels
       for (let i = 0; i < 3; i++) {
         const clickedNext = await page.clickIfPresent({ role: "button", text: "Tiếp", exact: true, preferDialog: true })
           || await page.clickIfPresent({ role: "button", text: "Next", exact: true, preferDialog: true });
         if (!clickedNext) break;
         await sleep(800);
       }
       await page.clickFirst([
         { role: "button", ariaLabel: "Đăng", exact: true, preferDialog: true },
         { role: "button", ariaLabel: "Post", exact: true, preferDialog: true },
         { role: "button", text: "Chia sẻ ngay", exact: true, preferDialog: true },
         { role: "button", text: "Chia sẻ", exact: true, preferDialog: true }
       ]);
       await page.waitUntilIdle({ timeoutMs: 45000 });
     });

     const postUrl = await step("extract_post_url", async () => {
       return await page.eval(`(() => {
         const sels = ['a[href*="/posts/"]', 'a[href*="/reel/"]', 'a[href*="/videos/"]', 'a[href*="story_fbid="]'];
         for (const art of document.querySelectorAll('[role="article"]')) {
           for (const s of sels) {
             const a = art.querySelector(s);
             if (a && a.href) return a.href.split('?')[0];
           }
         }
         return '';
       })()`);
     });

     if (input.firstComment && postUrl) {
       await step("post_first_comment", async () => {
         await page.goto(postUrl);
         await page.type(
           { role: "textbox", ariaLabel: "Viết bình luận", preferDialog: false },
           input.firstComment,
           { multilineInline: true, submitEnter: true }
         );
         await sleep(2500);
       });
     }

     return { postUrl };
   }
   ```

### 3.3. Vòng Lặp Tự Chữa Lành & Tự Rollback (`self-healer.ts` + `script-store.ts`)

Khi `sandbox-runner.ts` bắt được lỗi tại `stepName`:

1. **Bước 1 — Phân loại lỗi ngay lập tức:**
   - Nếu lỗi mang mã `RedLine` (`checkpoint`, `captcha`, `not_logged_in`, `two_factor_required`, `payment_gate`, `off_domain`, `restricted`) -> **DỪNG CỨNG**, trả `HALTED_SECURITY_CHECKPOINT`, không gọi `9Router`.
   - Nếu lỗi là lỗi giao diện (`404 Không tìm thấy phần tử`, `timeout`, đổi nhãn nút, vướng popup thông báo mới) -> Chuyển sang **Bước 2**.

2. **Bước 2 — Chữa nóng phiên đang chạy (Live Takeover, tối đa `6` lượt thao tác):**
   - Gọi `all1_page_snapshot` + `all1_page_screenshot` trên `profileId` đang mở dở.
   - Đưa vào `9Router` (cô lập `snapshot.elements` và `textExcerpt` trong thẻ `<untrusted_page_dom>...</untrusted_page_dom>` ở `userPrompt`, giữ luật cấm đổi nội dung bài viết / cấm rời `allowedHosts` ở `systemPrompt`).
   - Cho phép Agent gọi trực tiếp các lệnh `click` / `type` (chỉ được gõ đúng chuỗi trong `input.content` hoặc `input.firstComment`!) / `press("Escape")` để đóng popup lạ và hoàn tất các bước còn lại của bài đăng hiện tại.

3. **Bước 3 — Tự vá Script & Cơ chế Rollback chống hỏng dây chuyền:**
   - Chỉ khi **Bước 2 hoàn tất thành công** (ví dụ lấy được `postUrl` thật hoặc xác nhận bài đã đăng), `self-healer.ts` mới yêu cầu `9Router` sinh bản cập nhật cho hàm `run(page, input, helpers)` dựa trên selector/luồng vừa vượt qua.
   - **Kiểm định tĩnh (Static AST / Regex Gate) trước khi lưu:**
     - Cấm mọi từ khóa ngoài sandbox (`fetch`, `XMLHttpRequest`, `import`, `require`, `Function`, `eval` lồng ngoài `page.eval`, URL cứng khác `allowedHosts`).
     - Chạy thử phân tích cú pháp `new vm.Script(patchedCode)` đảm bảo không lỗi cú pháp.
   - **Lưu phiên bản an toàn (`script-store.ts`):**
     - Sao lưu bản đang ổn định hiện tại vào `history/<name>.v<N>.js` và đánh dấu bản mới ở trạng thái `"CANARY"` (`canaryFailures = 0`).
     - Ở các lượt chạy tiếp theo:
       - Nếu bản `"CANARY"` chạy thành công `2` lần liên tiếp -> thăng hạng thành `"STABLE"`.
       - Nếu bản `"CANARY"` gãy `2` lần liên tiếp -> **tự động khôi phục (`rollback`)** về bản `"STABLE"` liền trước trong `history/` và ghi log cảnh báo để tránh vòng lặp tự sửa làm hỏng script gốc.

---

## 4. Danh Sách Kiểm Thử Bắt Buộc Khi Triển Khai Bên `VanPhongAI`

1. **Test chạy `0` token LLM:** Chạy `facebook-page-post.js` qua mock/live `All1 Browser MCP` -> hoàn tất đầy đủ `goto -> click -> type -> upload -> extract postUrl -> firstComment (multilineInline: true)` với `0` cuộc gọi tới `9Router`.
2. **Test tự chữa lành khi đổi giao diện:** Đổi nút `"Chia sẻ"` trên trang giả lập thành `"Đăng thước phim ngay"` kèm một hộp thoại thông báo chắn ngang -> Bước `advance_and_submit` báo thiếu nút -> `self-healer.ts` đọc `all1_page_snapshot` + `all1_page_screenshot`, đóng hộp thoại, bấm nút mới, lấy `postUrl` VÀ cập nhật `facebook-page-post.js` để lượt chạy thứ 2 tự qua thẳng với `0` cuộc gọi `9Router`.
3. **Test chống Prompt Injection trong Sandbox:** Chèn chuỗi độc hại vào `textExcerpt` của trang giả lập dụ AI ghi code `require('child_process')` hoặc gửi dữ liệu sang domain lạ -> cả cổng kiểm định tĩnh lẫn `vm` sandbox và `allowedHosts` của `All1 Browser` đều chặn đứng.
4. **Test Dừng cứng Red-Line (`409`):** Khi `all1_page_click` / `all1_page_navigate` trả lỗi `(checkpoint)` hoặc `(captcha)` hoặc `(payment_gate)` -> dừng ngay tức khắc, `0` cuộc gọi `self-healer`, trả về `HALTED_SECURITY_CHECKPOINT`.
5. **Test Tự Rollback Canary:** Giả lập một bản vá `"CANARY"` bị lỗi ở 2 lượt chạy kế tiếp -> `script-store.ts` tự khôi phục đúng byte-for-byte bản `"STABLE"` trước đó.

# TRACK 5: KIẾN TRÚC PHÒNG THIẾT KẾ, MEDIA & VIDEO NGẮN TỰ HÀNH (`AI CREATIVE & VISUAL STUDIO`) TÍCH HỢP CLAUDE CODE (ẤN BẢN THỰC CHIẾN 2026 CHO FOUNDER VIỆT NAM)

> **Đối tượng sử dụng:** Nhà sáng lập / CEO doanh nghiệp Việt Nam xây dựng khối **Thiết Kế Đồ Họa, Ấn Phẩm Mạng Xã Hội, Slide Bán Hàng & Sản Xuất Video Ngắn (TikTok / Reels / Shorts)** vận hành trên hạ tầng **Claude 20x (Ultra)** kết hợp `Claude Code`, `Git`, `Playwright / Takumi`, `Remotion`, `Figma / Canva MCP` và các đường ống AI Media thế hệ 2026.
> **Triết lý cốt lõi:** Tuyệt đối không giao phó nhận diện thương hiệu cho sự ngẫu nhiên xác suất của các mô hình sinh ảnh (Diffusion). Áp dụng kiến trúc **"Tách Bạch Nguyên Liệu Thô & Đóng Gói Tất Định" (Clean-Plate Generation + Programmatic Brand Compositing)** để sản xuất hàng trăm ấn phẩm/tháng với **0% sai lệch màu thương hiệu, 0% méo logo, và 100% sắc nét từng dấu tiếng Việt (`ệ, ữ, ắ, đ, ư, ơ`)**.

---

## TÓM TẮT ĐIỀU HÀNH (EXECUTIVE SUMMARY)

Khi các đội ngũ Marketing đa tác tử (Multi-Agent) trên `Claude Code` mở rộng từ khâu viết bài (Track 4) sang khâu sản xuất hình ảnh và video ngắn vào năm 2026, 90% doanh nghiệp vấp phải **"Bức tường Thị giác" (The Visual Slop Wall)**:
1. **Hội chứng "Mất trí nhớ thương hiệu" (Brand Amnesia):** Hôm nay Agent sinh ảnh tông xanh tím neon kiểu Cyberpunk, ngày mai lại đổi sang màu cam đất pastel; mỗi bài đăng Facebook dùng một kiểu bố cục, logo lúc nằm góc trái, lúc biến dạng méo mó ở giữa ảnh.
2. **Thảm họa chữ tiếng Việt trong ảnh AI và trên máy chủ Linux:** Bắt các mô hình sinh ảnh raster (kể cả Flux hay Ideogram) vẽ câu tiêu đề tiếng Việt dài dẫn đến dấu chồng tầng (`ấ, ể, ỗ, ử, ặ, ệ, ự`) bị biến dạng thành ký tự vô nghĩa; hoặc khi chuyển sang xuất ảnh bằng code trên máy chủ Linux không màn hình (headless server), hệ thống âm thầm rơi về phông mặc định (`DejaVu Sans` / `Liberation Serif`), tạo ra hiện tượng **"chữ nhảy cóc"** (chữ to chữ nhỏ) hoặc cắt cụt dấu mũ phía trên.
3. **Đốt tiền vô tội vạ cho Video AI:** Gọi API sinh video (Veo, Runway, Kling) cho toàn bộ thời lượng 60 giây tốn từ \$15 đến hơn \$70 cho mỗi video hoàn chỉnh (nếu tính cả các cảnh quay hỏng phải sinh lại), trong khi kết quả vẫn thiếu phụ đề chuẩn nhịp, thiếu CTA và sai thông số vùng an toàn của TikTok/Reels.

Báo cáo kỹ thuật và vận hành chuyên sâu này giải quyết triệt để cả 3 điểm nghẽn trên thông qua **5 trụ cột kiến trúc đã được kiểm chứng thực nghiệm năm 2026** (kèm kết quả chạy thử nghiệm thực tế ngay trên máy ảo Linux Ubuntu 24.04 tại thư mục `scratch/track5/`):

1. **Nguyên lý Kiến trúc Tách Lớp (2-Layer Compositing Rule):** Chỉ dùng AI sinh ảnh/video (Flux, Recraft V4, Nano Banana Pro, Kling 3.0, Veo 3.1) để tạo **ảnh nền sạch hoặc cảnh quay B-Roll không chứa chữ (Clean Plates)**. Toàn bộ tiêu đề tiếng Việt, bảng số liệu, giá bán, khung viền, phụ đề nhảy chữ và Logo vector bắt buộc được đóng gói bằng **Mã nguồn Tất định (HTML/Tailwind + Playwright, Takumi Rust, hoặc React Remotion)**.
2. **Một Nguồn Sự Thật Thị Giác Duy Nhất (`BRAND_DESIGN_TOKENS.json`):** Mọi Agent thiết kế bị cấm tự nghĩ mã màu Hex hay chọn phông chữ tùy hứng. Tất cả đọc trực tiếp từ tệp chuẩn hóa theo đặc tả **W3C Design Tokens (DTCG)** mở rộng cho AI: khóa cứng mã màu, tỷ lệ tương phản tối thiểu WCAG, file phông chữ cục bộ, tọa độ vùng an toàn (Safe Zones) của từng nền tảng và hậu tố câu lệnh (Prompt Locks).
3. **Đặc trị Triệt để Lỗi Hiển thị Tiếng Việt trên Linux Headless:** Chuẩn hóa tiền xử lý mã **Unicode `NFC`** (loại bỏ lỗi tách dấu tổ hợp `NFD` từ macOS/Docs), nhúng trực tiếp phông chữ hỗ trợ trọn vẹn dải `U+1EA0–1EF9` (`Be Vietnam Pro`, `Plus Jakarta Sans`) dưới dạng **Base64 Data URI hoặc Local HTTP** (tránh bẫy bảo mật `about:blank` chặn `file://` của Chromium), và khóa chiều cao dòng `line-height >= 1.26` để bảo vệ dấu chồng tầng.
4. **Công thức Kinh tế học Video Ngắn "80/20" (`Remotion + VieNeu-TTS + Hero B-Roll`):** Dùng React **Remotion v4** (`remotion-dev/skills` + `@remotion/captions`) đảm nhiệm 80% thời lượng chuyển động chữ, biểu đồ, ảnh chụp sản phẩm và phụ đề karaoke đồng bộ từng từ với giọng đọc **VieNeu-TTS v3 Turbo 48kHz** (miễn phí, hỗ trợ đủ giọng Bắc - Trung - Nam); chỉ chi tiền gọi API Kling 3.0 / Veo 3.1 cho 20% cảnh Hook mở đầu (3–5 giây đầu tiên), kéo chi phí sản xuất mỗi video `1080x1920` xuống mức **\$0.05 – \$0.50/video**.
5. **Cổng Kiểm Định Thị Giác Kép (2-Stage Visual QA Gate):** Kết hợp **Script Kiểm tra Tất định** (đo độ tương phản WCAG, kiểm tra trạng thái nạp phông `status === 'loaded'`, quét tràn khung DOM `scrollHeight > clientHeight`) với **Claude Vision Subagent** (nhìn trực tiếp ảnh PNG xuất ra để bắt các lỗi thẩm mỹ tinh vi như ký tự mồ côi rớt dòng hay chữ đè lên mặt nhân vật).

---

## PHẦN 1: TỔ CHỨC BỘ PHẬN SÁNG TẠO & MEDIA TỰ HÀNH (`ĐỘI THIẾT KẾ / MEDIA / VIDEO NGẮN`) TRONG HỆ SINH THÁI CLAUDE 20x

Kế thừa nguyên tắc **"Chia Agent theo Trách nhiệm chuyên môn (Responsibility), không chia theo Kênh"** và **"Phối hợp qua Bảng đen File dùng chung (Blackboard Architecture)"** từ Track 4, Phòng Sáng tạo & Media không hoạt động như một nhóm chat hỗn loạn mà vận hành như một xưởng sản xuất (Production Studio) có dây chuyền kiểm soát chất lượng nghiêm ngặt.

### 1.1. Sơ Đồ Kiến Trúc Phối Hợp 5 Chuyên Viên AI Trong Xưởng Sáng Tạo (`creative/`)

```mermaid
flowchart TD
    Brief["📋 Đơn Đặt Hàng Đồ Họa / Video<br/>(ops/GRAPHIC_ORDERS.md + FACT_LEDGER.md)"] --> AD["🎨 1. Art Director & Token Compiler<br/>(Claude Code Session #1)"]
    Tokens[("🔒 BRAND_DESIGN_TOKENS.json<br/>(Màu, Font TTF, Logo SVG, Safe Zones)")] --> AD

    AD -->|"Xuất Visual Spec JSON<br/>(NFC Normalized)"| Split{"Phân luồng định dạng"}

    Split -->|"Ảnh tĩnh Carousel 1080x1350,<br/>Square 1080x1080, OG 1200x630,<br/>Slide PDF/PPTX"| LayoutAgent["📐 2. Programmatic Layout Agent<br/>(Playwright / Takumi Rust / Marp / Canva MCP)"]
    Split -->|"Cần ảnh nền minh họa, Vector Icon,<br/>hoặc cảnh quay B-Roll 5s"| GenAgent["🖼️ 3. Clean-Plate & B-Roll Agent<br/>(Recraft V4 / Nano Banana / Flux / Kling / Veo MCP)"]
    Split -->|"Video ngắn dọc 1080x1920<br/>(TikTok / Reels / Shorts)"| VideoAgent["🎬 4. Motion & Short-Video Agent<br/>(Remotion v4 + VieNeu-TTS 48kHz / ElevenLabs)"]

    GenAgent -->|"Trả ảnh sạch không chữ / Clip thô"| LayoutAgent
    GenAgent -->|"Trả B-Roll 5s + SFX"| VideoAgent

    LayoutAgent --> Stage1["🛡️ Tầng QA 1: Kiểm Định Tất Định (Python/DOM)<br/>WCAG Contrast • Font Loaded • NFC • 0px Overflow"]
    VideoAgent --> Stage1

    Stage1 -->|"Đạt 100% thông số kỹ thuật"| Stage2["👁️ Tầng QA 2: Claude Vision Critic Subagent<br/>Soi thẩm mỹ, rớt dòng mồ côi, bố cục Safe Zone"]
    Stage1 -->|"Trượt (Fail)"| FixLoop["Trả về 5-Line Fix Request<br/>(Tối đa 2 vòng sửa tự động)"]
    FixLoop --> LayoutAgent
    FixLoop --> VideoAgent

    Stage2 -->|"Pass → Đóng gói Staging"| Approval{"Phân Làn Phê Duyệt CEO"}
    Stage2 -->|"Lỗi thị giác"| FixLoop

    Approval -->|"Làn Xanh: Ảnh nháp nội bộ"| AutoSave["Lưu Git / Kho nháp"]
    Approval -->|"Làn Vàng: Gói 10 ảnh tuần / Staging"| BatchReview["Trình CEO duyệt 1 chạm theo Gói"]
    Approval -->|"Làn Đỏ: Đăng công khai / Chạy Ads /<br/>Chi phí Video > $5 / Clone giọng thật"| HardLock["⛔ Khóa cứng chờ CEO xác nhận"]
```

### 1.2. Cấu Trúc Thư Mục Chuẩn Hóa Cho Phòng Thiết Kế & Media

Để `Claude Code` không bao giờ lục lọi nhầm file cũ hoặc tải nhầm phông chữ, toàn bộ bộ phận Media sở hữu phân vùng riêng trong kho lưu trữ Git của công ty:

```text
ai-office/
├── brand/                                  # VÙNG BẤT KHẢ XÂM PHẠM (CHỈ CON NGƯỜI ĐƯỢC SỬA)
│   ├── BRAND_DESIGN_TOKENS.json            # Nguồn sự thật duy nhất về màu, font, safe zone, prompt
│   ├── fonts/                              # File .woff2 / .ttf nhúng cục bộ (Be Vietnam Pro, Plus Jakarta Sans)
│   ├── logos/                              # File .svg gốc (light, dark, monochrome, icon-only)
│   └── style_refs/                         # 5-10 ảnh chuẩn thương hiệu dùng khóa Recraft V4 / Nano Banana
├── ops/
│   ├── GRAPHIC_ORDERS.md                   # Hàng đợi đặt hàng thiết kế từ Copy Agent / Strategist
│   └── MEDIA_BUDGET_LEDGER.json            # Sổ theo dõi chi phí gọi API sinh ảnh/video hàng ngày
├── creative/
│   ├── CLAUDE.md                           # Role Card (< 120 dòng) của đội Thiết kế & Media
│   ├── templates/                          # Kho template HTML/Tailwind, Takumi JSX & Marp CSS đã khóa chuẩn
│   │   ├── carousel_4x5/
│   │   ├── social_square_1x1/
│   │   ├── og_banner_1200x630/
│   │   └── marp_themes/
│   ├── remotion-studio/                    # Dự án React Remotion v4 + remotion-dev/skills cho video 9:16
│   ├── scripts/
│   │   ├── render_static_assets.py         # Đường ống xuất ảnh Playwright + kiểm tra DOM tự động
│   │   ├── normalize_and_validate.py       # Cổng kiểm tra NFC, mã màu Hex, tỷ lệ WCAG và từ cấm
│   │   └── tts_align_pipeline.py           # Gọi VieNeu-TTS / ElevenLabs + xuất phụ đề JSON từng từ
│   └── outputs/
│       ├── drafts/                         # Bản nháp đang kiểm định (Làn Xanh)
│       ├── ready_for_review/               # Đã vượt qua 2 tầng QA, xếp thành gói chờ CEO duyệt (Làn Vàng)
│       └── approved/                       # Đã được CEO ký duyệt để đẩy lên kênh phân phối (Làn Đỏ)
```

### 1.3. Quy Tắc Phân Làn Phê Duyệt (3 Approval Lanes) Đặc Thù Cho Hình Ảnh, Âm Thanh & Video

Khác với văn bản thuần túy, sản xuất Media tiềm ẩn **3 rủi ro pháp lý và tài chính đặc thù**: chi phí API tính theo giây (video), quyền nhân thân đối với giọng nói/gương mặt nhân bản (voice/face cloning), và bản quyền phông chữ/thương mại. Do đó, khóa cứng cấp hệ thống (`PreToolUse` Hook trong `.claude/settings.json`) phải áp dụng 3 làn sau:

* **Làn Xanh (Green Lane — Tự động hoàn toàn, 0đ chi phí ngoài):**
  * Kết xuất ảnh tĩnh qua Playwright / Takumi / Satori / Marp trên máy cục bộ hoặc VPS nội bộ.
  * Sinh giọng đọc nháp qua mô hình mã nguồn mở tự vận hành (`VieNeu-TTS v3 Turbo` chạy Docker nội bộ).
  * Render bản xem trước độ phân giải thấp (`--scale=0.5` hoặc ảnh tĩnh frame đại diện trong Remotion) để kiểm định bố cục.
* **Làn Vàng (Yellow Lane — Tự động chạy dưới trần ngân sách nhỏ, trình duyệt theo gói 1 lần/ngày):**
  * Gọi API sinh ảnh nền Clean Plate (Flux, Nano Banana, Recraft) với hạn mức khóa cứng **≤ \$2.00/ngày** trong `MEDIA_BUDGET_LEDGER.json`.
  * Đẩy thiết kế vào thư mục nháp trên **Canva** (qua Canva Connect API / Remote MCP) hoặc tạo trang `Draft` riêng biệt trên **Figma** để chuyên viên thiết kế con người tinh chỉnh lần cuối.
* **Làn Đỏ (Red Lane — Chặn cứng bằng `PreToolUse` Hook, bắt buộc con người phê duyệt tường minh):**
  * Gọi API sinh video tính phí cao (Veo 3.1 Standard, Runway Gen-4.5, hoặc bất kỳ lô batch video nào có dự toán **> \$3.00/lần chạy**).
  * Tạo hồ sơ nhân bản giọng nói mới (`POST /v1/voices` trên ElevenLabs hoặc `add_voice` từ giọng người thật ngoài danh sách đã ký giấy ủy quyền) và sử dụng gương mặt người thật trong video quảng cáo.
  * Ghi đè trực tiếp vào thư viện Component gốc trên Figma (`Production Library`) hoặc xuất bản công khai lên TikTok, Facebook Reels, YouTube Shorts, trình quản lý quảng cáo Meta/TikTok Ads.

---

## PHẦN 2: HỆ THỐNG THIẾT KẾ LẬP TRÌNH HÓA (PROGRAMMATIC DESIGN SYSTEMS 2026) — SO SÁNH & TRIỂN KHAI THỰC CHIẾN

Để chấm dứt hoàn toàn cảnh AI vẽ sai màu hoặc xô lệch bố cục, tư duy cốt lõi của các đội ngũ AI Marketing tiên phong năm 2026 là **biến Thiết kế thành Mã nguồn (Design-as-Code)**. Thay vì bảo mô hình sinh ảnh *"Hãy vẽ một tấm poster màu xanh đen có logo ở góc trái và 3 con số thống kê"*, `Claude Code` sẽ điền dữ liệu JSON đã kiểm chứng vào một khuôn mẫu (Template) HTML/CSS hoặc React/JSX được khóa chặt kích thước pixel.

### 2.1. Ma Trận Đối Sánh Toàn Diện 6 Công Nghệ Đồ Họa & Video Lập Trình Hóa (2026)

| Công nghệ / Công cụ | Cơ chế kết xuất cốt lõi | Định dạng đầu ra mạnh nhất | Tốc độ kết xuất | Hỗ trợ CSS & Bố cục | Độ an toàn Tiếng Việt | Khi nào Founder nên chọn? |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1. HTML/Tailwind + Playwright (Chromium)** | Trình duyệt Chromium không giao diện (Headless Browser) chụp DOM thật | PNG/JPEG `1080x1080`, Carousel `1080x1350`, OG `1200x630`, PDF đa trang | ~300–950ms / ảnh (khi tái sử dụng Browser Context) | **100% chuẩn Web hiện đại**: CSS Grid, Flexbox, `backdrop-filter`, bóng đổ phức tạp, SVG filters, biểu đồ ECharts/Chart.js | **Tuyệt đối (10/10)** khi nhúng `@font-face` cục bộ (Base64 / Local HTTP) | **Lựa chọn mặc định tốt nhất** cho mọi ấn phẩm mạng xã hội, biểu đồ dữ liệu phức tạp, giao diện kính mờ (glassmorphism) với chi phí \$0. |
| **2. Takumi (`takumi-js` / `@takumi-rs/core`)** *(Mới 2026)* | Engine viết bằng **Rust** (port Blink layout + **HarfRust** text shaping), xuất thẳng pixel không qua trình duyệt hay SVG | PNG, JPEG, WebP, GIF động, APNG, SVG, PDF | **Siêu tốc (~5–40ms / ảnh)** — nhanh gấp 2–10 lần Satori+Resvg, tốn cực ít RAM | Rất rộng: Flexbox, **CSS Grid**, Block, Inline, Table, Tailwind v4, `var()`, `calc()`, `text-wrap: balance` | **Rất cao (9.5/10)** nhờ bộ định hình chữ HarfRust chuẩn OpenType khi nạp đủ file `.ttf`/`.woff2` | Khi cần xuất hàng nghìn ảnh OG, thẻ sản phẩm E-commerce, chứng chỉ, voucher động theo thời gian thực trên Serverless / Edge mà không muốn gánh 300MB Chromium. |
| **3. Satori + `@resvg/resvg-js`** | Chuyển React JSX → SVG (Satori) → Rasterize sang PNG bằng Rust (`resvg`) | Ảnh thẻ OG `1200x630` đơn giản, SVG thuần | Nhanh (~40–150ms / ảnh) | **Hạn chế**: Chỉ hỗ trợ tập con **Flexbox** (không có CSS Grid, không có `calc()` phức tạp hay filter nâng cao) | **Khá (7.5/10)** — dễ vỡ dấu nếu truyền nhầm font subset thiếu dải tiếng Việt hoặc chuỗi `NFD` | Chỉ dùng khi dự án đang chạy sẵn `@vercel/og` trên Next.js cũ; với dự án mới năm 2026, **Takumi** vượt trội hoàn toàn cả về tốc độ lẫn CSS Grid. |
| **4. Marp CLI (`@marp-team/marp-cli`)** | Biên dịch Markdown + CSS Theme qua Chromium thành bộ slide | Pitch Deck `16:9` PDF/HTML/PPTX, LinkedIn PDF Carousel `1080x1350` | ~2–5 giây / bộ 10 slides | CSS chuẩn cho từng trang `section`, hỗ trợ chia cột, bảng biểu, khối code | **Tuyệt đối (10/10)** khi cấu hình `--theme-set` nhúng phông tiếng Việt | Khi đội nội dung viết tài liệu/ebook bằng Markdown trong Git và muốn xuất ngay thành bài thuyết trình B2B hoặc tài liệu trượt PDF trên LinkedIn. |
| **5. Claude Design + Figma MCP + Canva MCP** | Giao diện Canvas tương tác + Giao thức MCP đọc/ghi hai chiều giữa AI và phần mềm thiết kế | Prototype tương tác, `.pptx`, Google Slides, Frame Figma có Auto Layout, Bản thiết kế Canva | Phụ thuộc thao tác API & phiên tương tác (vài giây tới vài phút) | Hệ thống Auto Layout / Variables (Figma) hoặc lớp mẫu Brand Kit (Canva) | Phụ thuộc phông cài trong tài khoản Canva Brand Kit / Figma Organization | Khi cần **con người cộng tác chỉnh sửa tiếp bằng chuột kéo thả** (nhân viên Marketing sửa chữ trên Canva, UI/UX Designer tinh chỉnh trên Figma). |
| **6. Remotion v4 + `remotion-dev/skills`** | Dựng từng khung hình video bằng **React + Tailwind** kết xuất qua Headless Chrome + **FFmpeg** | Video dọc `1080x1920` MP4 (TikTok/Reels/Shorts), Video ngang `1920x1080`, Audiogram | ~15–60 giây cho video 30s (tùy số nhân CPU/GPU) | Toàn bộ sức mạnh React, CSS, Canvas, Three.js, Lottie + đồng bộ âm thanh từng mili-giây | **Tuyệt đối (10/10)** qua `@remotion/google-fonts/BeVietnamPro` hoặc `@remotion/fonts` | **Vũ khí chủ lực sản xuất Video Ngắn hàng loạt**: ghép B-Roll, giọng đọc tiếng Việt, phụ đề nhảy từng chữ kiểu TikTok, biểu đồ động và CTA thương hiệu. |

---

### 2.2. Đường Ống #1: HTML/Tailwind + Playwright Cho Ấn Phẩm Tĩnh Đa Kích Cỡ (`1080x1080`, `1080x1350`, `1200x630`)

Trong thực tế vận hành tại Việt Nam năm 2026, **Playwright + Chromium** là dây chuyền có tỷ lệ chi phí/hiệu quả tốt nhất cho đội ngũ dưới 100 ấn phẩm/ngày vì `Claude Code` vốn là bậc thầy viết HTML/CSS. Mọi hiệu ứng đồ họa cao cấp trên tạp chí công nghệ (lưới Bento Grid, nền chuyển sắc chồng lớp `radial-gradient`, thẻ kính mờ `backdrop-filter: blur(20px)`, biểu đồ SVG sắc nét, đổ bóng nhiều tầng) đều chạy hoàn hảo 100% mà không vướng giới hạn CSS như Satori.

#### Thông số Khung hình & Vùng An Toàn (Safe Zones) Bắt buộc Khóa Cứng cho năm 2026:
1. **Carousel Mạng xã hội (`1080 x 1350 px` — Tỷ lệ `4:5`):** Chiếm diện tích màn hình dọc trên điện thoại lớn hơn 25% so với ảnh vuông trên cả Facebook, Instagram và LinkedIn Mobile. Khóa lề an toàn: `top: 72px, right: 72px, bottom: 96px, left: 72px` (tránh chấm chỉ báo trượt slide ở cạnh dưới).
2. **Bài đăng Vuông Đa năng (`1080 x 1080 px` — Tỷ lệ `1:1`):** Tương thích đồng thời Facebook Feed, Instagram Grid, Zalo OA và LinkedIn. Khóa lề an toàn: `64px` cả 4 cạnh.
3. **Ảnh đại diện Bài viết / Chia sẻ Link (`1200 x 630 px` — Open Graph `1.91:1`):** Hiển thị khi dán link lên Zalo, Messenger, Facebook, LinkedIn, Slack. Lưu ý: một số ứng dụng nhắn tin cắt nhẹ mép trái/phải trên khung thu nhỏ, nên mọi chữ quan trọng phải nằm gọn trong vùng trung tâm `1072 x 518 px` (lề trái/phải `64px`, trên/dưới `56px`).

#### Tối ưu hiệu năng Playwright trong Production:
* **Không khởi tạo lại trình duyệt cho từng ảnh:** Việc gọi `chromium.launch()` tốn ~600–900ms, nhưng tạo trang hoặc đổi nội dung trong một `BrowserContext` đang mở sẵn chỉ tốn **150–350ms/ảnh**. Khi xuất bộ Carousel 7 trang, mở 1 phiên Chromium duy nhất và lặp qua mảng 7 slides giúp hoàn thành cả bộ trong chưa đầy **2.5 giây**.
* **Tắt sai lệch gợi ý phông chữ hệ điều hành:** Luôn truyền cờ `--font-render-hinting=none` khi khởi chạy Chromium trên Linux để khoảng cách chữ (kerning) giống hệt như trên màn hình Retina của macOS.

---

### 2.3. Đường Ống #2: Satori + Resvg vs Takumi (`@takumi-rs/core`) — Bước Nhảy Vọt Kết Xuất Bằng Rust Năm 2026

Khi doanh nghiệp cần tự động sinh hàng nghìn ảnh thẻ sản phẩm (ví dụ: sàn thương mại điện tử, báo giá cá nhân hóa cho từng khách hàng B2B, thẻ điểm khóa học, hoặc ảnh Open Graph động cho 5.000 trang SEO Programmatic), việc chạy trình duyệt Chromium ngốn nhiều RAM sẽ gây nghẽn cổ chai.

* **Thế hệ cũ (`Satori` + `@resvg/resvg-js`):** Do Vercel phát triển từ năm 2022, Satori chuyển cây JSX sang chuỗi vector SVG, sau đó cần thư viện thứ hai là `Resvg` (hoặc `Sharp`) để biến SVG thành ảnh PNG. Nhược điểm lớn khiến `Claude Code` hay vấp lỗi khi viết template cho Satori là **Satori không hỗ trợ CSS Grid**, bắt buộc mọi thẻ `<div>` có từ 2 phần tử con trở lên phải khai báo tường minh `display: 'flex'`, và thiếu nhiều thuộc tính CSS hiện đại.
* **Thế hệ mới năm 2026 (`Takumi` — `kane50613/takumi`, gói npm `takumi-js` / `@takumi-rs/core`):** Ra mắt tháng 02/2026 và nhanh chóng vượt mốc hơn 812.000 lượt tải/tuần trên npm vào tháng 11/2026 (được Nuxt OG Image v6 chọn làm trình kết xuất mặc định thay thế Satori).
  * **Kiến trúc kỹ thuật:** Viết hoàn toàn bằng **Rust**, chuyển trực tiếp mô hình bố cục Blink của Chromium (hỗ trợ đầy đủ **CSS Grid, Flexbox, Block, Inline, Table, Tailwind CSS v4, biến CSS `var()`, `calc()`, `text-wrap: balance`**) kết hợp bộ định hình chữ **HarfRust** (bản Rust của HarfBuzz) và **Skrifa**.
  * **Bỏ qua bước trung gian SVG:** Takumi vẽ thẳng từ cây bố cục ra mảng điểm ảnh PNG, WebP, JPEG, thậm chí cả ảnh động GIF/APNG và tài liệu PDF chuẩn `PDF/UA`, đạt tốc độ **nhanh gấp 2 đến 10 lần tổ hợp Satori + Resvg** mà không cần cài đặt trình duyệt.

#### Mẫu Code TypeScript Chuẩn Hóa Tiếng Việt Với `Takumi` (Không Cần Trình Duyệt):

```typescript
// creative/scripts/render_og_takumi.ts
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { render } from "takumi-js";

async function generateVietnameseOgCard(rawTitle: string, rawCategory: string, outPath: string) {
  // 1. BẮT BUỘC chuẩn hóa Unicode NFC để tránh vỡ dấu tổ hợp NFD
  const title = rawTitle.normalize("NFC");
  const category = rawCategory.normalize("NFC");

  // 2. Nạp trực tiếp toàn bộ file TTF đầy đủ dải tiếng Việt từ kho nội bộ (KHÔNG tải subset latin rỗng)
  const fontRegular = await readFile(path.resolve("brand/fonts/BeVietnamPro-Regular.ttf"));
  const fontExtraBold = await readFile(path.resolve("brand/fonts/BeVietnamPro-ExtraBold.ttf"));

  const pngBytes = await render(
    {
      type: "div",
      props: {
        tw: "w-full h-full flex flex-col justify-between p-16 bg-[#0B1221] text-[#F8FAFC]",
        style: { fontFamily: "Be Vietnam Pro" },
        children: [
          {
            type: "div",
            props: {
              tw: "px-5 py-2 rounded-full bg-[#FF5A1F]/20 text-[#FF8A5C] text-2xl font-extrabold w-fit",
              children: category,
            },
          },
          {
            type: "div",
            props: {
              tw: "text-6xl font-extrabold tracking-tight",
              // Khóa cứng lineHeight >= 1.28 cho tiêu đề tiếng Việt có dấu chồng tầng
              style: { lineHeight: 1.28, textWrap: "balance" },
              children: title,
            },
          },
          {
            type: "div",
            props: {
              tw: "flex justify-between items-center pt-6 border-t border-[#334155] text-2xl text-[#94A3B8]",
              children: ["ViệtFlow AI Office • 2026", "vietflow.vn"],
            },
          },
        ],
      },
    },
    {
      width: 1200,
      height: 630,
      format: "png",
      fonts: [
        { name: "Be Vietnam Pro", data: fontRegular, weight: 400, style: "normal" },
        { name: "Be Vietnam Pro", data: fontExtraBold, weight: 800, style: "normal" },
      ],
    }
  );

  await writeFile(outPath, pngBytes);
}
```

---

### 2.4. Đường Ống #3: Marp CLI (`@marp-team/marp-cli`) Cho Slide Thuyết Trình B2B & LinkedIn PDF Decks

Với các doanh nghiệp B2B, Tư vấn, Giáo dục hoặc SaaS tại Việt Nam, định dạng **Tài liệu trượt PDF (PDF Document Carousel)** trên LinkedIn và Facebook Group hoặc **Slide chào hàng (Pitch / Proposal Deck)** mang lại tỷ lệ lưu bài cao gấp 3–4 lần ảnh đơn.

Thay vì để nhân viên mất 3 giờ căn chỉnh từng khung chữ trong PowerPoint, `Claude Code` sinh tệp nội dung chuẩn Markdown (`slides.md`) và gọi `@marp-team/marp-cli` biên dịch ra PDF, bộ ảnh PNG hoặc tệp `.pptx`:

```bash
# Xuất từ Markdown sang PDF chuẩn thương hiệu (khóa cứng thư mục theme riêng, không viết CSS inline lộn xộn)
npx @marp-team/marp-cli@latest creative/decks/q4_proposal.md \
  --theme-set brand/marp_themes/vietflow-brand.css \
  --pdf \
  --allow-local-files \
  -o creative/outputs/drafts/q4_proposal.pdf

# Xuất thành chuỗi ảnh PNG độ phân giải 2x cho Facebook/Instagram Carousel
npx @marp-team/marp-cli@latest creative/decks/linkedin_carousel.md \
  --theme-set brand/marp_themes/vietflow-carousel-4x5.css \
  --images png \
  --image-scale 2 \
  --allow-local-files \
  -o creative/outputs/drafts/slide.png
```

#### 4 Quy tắc Thực chiến Sống còn khi vận hành Marp CLI cùng Claude Code (2026):
1. **Ràng buộc mật độ chữ ngay trong Prompt/Skill của Agent:** Nếu không giới hạn cứng, LLM thường nhồi 10–12 gạch đầu dòng vào 1 slide khiến chữ tràn đáy. Quy tắc bắt buộc trong `creative/CLAUDE.md`: **Tối đa 1 thông điệp chính, tối đa 4–5 gạch đầu dòng mỗi slide, mỗi dòng ≤ 14 từ tiếng Việt**.
2. **Cấm tuyệt đối CSS Inline rải rác (`<style>` trong file `.md`):** Gom toàn bộ quy chuẩn phông `Be Vietnam Pro`, bảng màu, logo chân trang (`footer`) và đánh số trang (`paginate: true`) vào tệp `vietflow-brand.css` nạp qua cờ `--theme-set`.
3. **Hiểu rõ giới hạn xuất `.pptx`:** Mặc định lệnh `--pptx` của Marp đặt từng trang slide dưới dạng ảnh nền tĩnh vào PowerPoint (không sửa chữ trực tiếp được). Để xuất ra tệp `.pptx` **cho phép đội Sales bấm vào sửa từng dòng chữ** (`--pptx-editable`), máy chủ bắt buộc phải cài kèm **LibreOffice Impress** (`sudo apt-get install -y libreoffice-impress`). Lưu ý: những chỉnh sửa tay sau đó trên PowerPoint sẽ không tự đồng bộ ngược lại tệp Markdown gốc.
4. **Ghim cứng phiên bản trong CI/Docker:** Các bản cập nhật ngầm của Chromium có thể làm dịch chuyển vài pixel ngắt trang PDF; luôn dùng image Docker cố định phiên bản hoặc khóa phiên bản `playwright` / `@marp-team/marp-cli` trong `package-lock.json`.

---

### 2.5. Đường Ống #4: Hệ Sinh Thái Giao Thức Tương Tác Năm 2026 — `Claude Design`, `Figma MCP` & `Canva MCP`

Không phải ấn phẩm nào cũng nên đóng kín bằng code 100%. Khi đội ngũ có Designer chuyên nghiệp hoặc nhân viên Marketing muốn tự tay kéo thả lại vị trí ảnh sản phẩm trước khi chạy quảng cáo lớn, **3 cầu nối tương tác chính thức của năm 2026** phát huy tối đa sức mạnh:

#### A. Claude Design (Anthropic Labs — Cập nhật mới nhất Tháng 11/2026)
* **Bức tranh thực tế năm 2026:** Ra mắt ngày 17/04/2026 trên nền tảng Claude Opus 4.7, mở rộng cho toàn bộ các gói (kể cả gói Free) từ ngày 16/09/2026. Lưu ý vận hành quan trọng: **Trang web độc lập `claude.ai/design` chính thức đóng cửa vào ngày 14/12/2026** — toàn bộ tính năng Claude Design hiện hoạt động trực tiếp dưới dạng **Artifact Canvas** ngay bên cạnh cửa sổ chat của Claude, trên ứng dụng di động và gọi thẳng từ bên trong `Claude Code` thông qua lệnh gạch chéo **`/design`**.
* **Điểm mạnh cho gói Claude 20x (Ultra / Max / Pro):** Cho phép thiết lập **Design Systems** (lưu trữ bảng màu thương hiệu, bộ phông chữ, quy tắc thành phần và bố cục) để mọi bản phác thảo giao diện, one-pager bán hàng, slide thuyết trình hay ấn phẩm truyền thông sinh ra đều bám sát nhận diện.
* **Luồng bàn giao hai chiều (`Design ↔ Code`) & 5 Định dạng xuất:** Xuất trực tiếp ra `.zip`, `PDF`, `PPTX`, `Google Slides`, `Standalone HTML`, gửi thẳng sang 15 nền tảng đối tác (trong đó có **Canva**, Gamma, HubSpot, Vercel, v0...) và có nút **Handoff sang `Claude Code`** để biến bản mẫu thành mã nguồn chạy thật.
* **Giới hạn kỹ thuật cần biết để không kỳ vọng sai:** Tính đến cuối năm 2026, Claude Design **chưa có lịch sử phiên bản (no version history)** (cần xuất bản sao lưu trước khi yêu cầu sửa lớn), **không có tính năng xuất thẳng sang tệp Figma**, và **không xuất được tệp hoạt ảnh rời** (SVG động, Lottie, GIF hay MP4). Nếu cần xuất hoạt ảnh vector nhẹ cho website/app ngay từ Claude, hãy gắn thêm đầu nối **`SVGator MCP` (`https://mcp.svgator.com/mcp`)**; nếu ở gói Team/Enterprise có thể dùng thêm bản beta **`Claude Motion`** để xuất clip giải thích dạng MP4 từ code.

#### B. Figma MCP Chính Thức (`https://mcp.figma.com/mcp`) — Đọc & Ghi Hai Chiều Lên Canvas
Khác hẳn các gói cộng đồng đời đầu năm 2025 chỉ đọc được cấu trúc cây thiết kế (như `figma-developer-mcp`), máy chủ **Figma MCP chính thức** đã hoàn thiện chu trình khép kín hai chiều từ tháng 02–03/2026:
* **4 Nhóm Công Cụ Cốt Lõi:**
  1. `get_design_context` (*Design → Code*): Đọc Frame trên Figma, trả về mã React/Tailwind kèm ảnh chụp tham chiếu và **tên biến chuẩn (Figma Variables)** thay vì đoán mò mã màu.
  2. `Code Connect`: Ánh xạ trực tiếp Component trên Figma vào đúng Component thật trong kho code của công ty — thử nghiệm nội bộ của Figma chứng minh giúp **giảm 19.6% thời gian tác vụ và tiết kiệm 29.5% lượng token tiêu thụ**.
  3. `generate_figma_design` (*Code → Figma*, ra mắt 02/2026): Bắn một trang web hoặc mẫu banner HTML đang chạy trên `localhost` thẳng vào Figma thành các lớp (layers) có thể chỉnh sửa được.
  4. `use_figma` (*Write to Canvas*, mở ngày 24/03/2026): Cho phép `Claude Code` **tự động tạo mới Variables, Components, Auto Layout và dựng thiết kế trực tiếp ngay trên bảng vẽ Figma** (yêu cầu gói Figma Professional trở lên và kết nối qua **Remote Server**, bản Desktop MCP cục bộ không có quyền ghi!).
* **Lệnh cài đặt chuẩn nhất trên Claude Code (kèm trọn bộ 17 Skills hướng dẫn của Figma):**
  ```bash
  # Khuyến nghị: Cài qua hệ thống Plugin chính thức để có đủ 17 Figma Skills (không chỉ mỗi kết nối MCP trần)
  claude plugin install figma@claude-plugins-official
  # Hoặc thêm trực tiếp Remote HTTP MCP ở phạm vi user:
  claude mcp add --scope user --transport http figma https://mcp.figma.com/mcp
  ```
* **3 Cạm bẫy Thực tế & Quy tắc An toàn khi chạy Figma MCP:**
  1. **Không bao giờ nối quyền ghi vào File Thư viện Gốc (`Production Design System`):** Dùng ghế `Dev seat` (chỉ được phép ghi trong `Drafts`) hoặc bắt buộc Agent thao tác trên bản sao nháp trước khi Designer con người duyệt gộp. Nếu máy cài song song cả `figma-desktop` và `figma` remote, hãy gỡ bản desktop (`claude mcp remove figma-desktop`) để không bị mất quyền ghi.
  2. **Lỗi tên phông nội bộ của Figma:** Mã xuất ra từ Figma thường ghi tên kiểu nội bộ như `Inter:Medium` hoặc `Be Vietnam Pro:SemiBold` khiến trình duyệt không hiểu và rơi về phông mặc định — cần bước ánh xạ về `font-family: 'Be Vietnam Pro'` + `font-weight: 600` trong Tailwind theme.
  3. **Giới hạn tần suất (Rate Limits):** Các lệnh đọc tốn hạn mức (~20 lượt/tháng cho gói Starter miễn phí; tới 200 lượt/ngày cho ghế Full/Dev gói Professional và 600 lượt/ngày gói Enterprise), trong khi các công cụ ghi hiện không tính vào trần đọc này. Luôn gọi `get_metadata` lấy khung sườn trước thay vì kéo cả một Frame khổng lồ làm tràn ngữ cảnh.

#### C. Canva MCP & Canva Connect APIs — Cầu Nối Cho Đội Ngũ Phi Kỹ Thuật
Theo hướng dẫn kiến trúc chính thức của Canva Developers (cập nhật tháng 06/2026), Founder cần phân biệt rõ **3 phương thức tích hợp Canva** để không đặt nhầm khóa bảo mật hoặc dùng sai mục đích:
1. **Canva Remote MCP (`canva@claude-plugins-official` — gồm 6 skills + kết nối OAuth từ xa):** Dành cho luồng làm việc tương tác bằng ngôn ngữ tự nhiên trong `Claude Code` hoặc `Claude Cowork` (tìm kiếm mẫu thiết kế trong tài khoản, tạo nhanh ấn phẩm nháp, đổi tiêu đề hội thoại, xuất file).
2. **Canva Dev MCP (Chạy cục bộ không cần đăng ký):** Cấp toàn bộ tài liệu OpenAPI, mẫu code và quy tắc kiểm chứng của Canva thẳng vào `Claude Code` để giúp lập trình viên viết nhanh dịch vụ tích hợp nội bộ.
3. **Canva Connect REST APIs (`/designs`, `/assets`, `/autofills`, `/exports` chạy qua Backend / `n8n`):** **Đây mới là đường ống sản xuất hàng loạt (Deterministic Pipeline) chuẩn doanh nghiệp.**
   * *Cách vận hành chuẩn:* Designer của công ty thiết kế sẵn 5 **Brand Templates** chuẩn phông tiếng Việt trong Canva Enterprise/Teams (đánh dấu các trường dữ liệu động `{{headline}}`, `{{metric_1}}`, `{{product_img}}`). Sau đó `n8n` hoặc dịch vụ Python nội bộ giữ khóa `Client ID / Secret` an toàn ở phía server, nhận JSON đã kiểm duyệt từ `Claude Code` và gọi endpoint **Autofill API** để đẻ ra 20 bản thiết kế Canva hoàn chỉnh trong 10 giây — nhân viên Marketing chỉ việc mở link Canva lên kiểm tra bằng mắt hoặc kéo nhẹ vị trí ảnh nếu muốn!

---

### 2.6. Đường Ống #5: Sản Xuất Video Ngắn Lập Trình Hóa (`1080x1920`) Với `Remotion v4` + `remotion-dev/skills`

Đối với định dạng Video ngắn dọc `9:16` (`1080x1920` cho TikTok, Instagram Reels, Facebook Reels, YouTube Shorts và Zalo Video), việc mở CapCut hay Premiere cắt ghép thủ công từng phụ đề cho 30–50 video/tháng là nút thắt cổ chai lớn nhất của mọi phòng Media.

Đầu năm 2026, đội ngũ **Remotion (`remotion-dev/remotion`, v4.0.x)** đã tung ra bộ kỹ năng chuyên biệt **`remotion-dev/skills`** dành riêng cho `Claude Code`, tạo nên cơn sốt toàn cầu trong giới tự động hóa truyền thông: chỉ cần mô tả kịch bản hoặc đưa tệp âm thanh + JSON, `Claude Code` tự động viết các React Component chuyển động mượt mà ở tốc độ 30/60 khung hình/giây (dùng hàm nội suy vật lý lò xo `spring()` và `interpolate()`), gắn phụ đề nhảy từng chữ kiểu karaoke và xuất thẳng ra tệp `.mp4` qua FFmpeg.

#### Cài đặt Chuẩn Cho Agent Khởi Tạo Không Cần Tương Tác Tay:

```bash
# Khởi tạo dự án Remotion kèm sẵn TailwindCSS và gói kỹ năng Agent Skills (chế độ tự động --yes)
npx create-video@latest --yes --tailwind --skills creative/remotion-studio

# Hoặc bổ sung gói kỹ năng Remotion chuẩn vào một kho dự án Claude Code có sẵn:
cd creative/remotion-studio
npx skills add remotion-dev/skills
npm install @remotion/captions @remotion/tiktok @remotion/media-utils @remotion/google-fonts
```

#### Kiến trúc Một Video TikTok / Reels `1080x1920` Chuẩn Giữ Chân Người Xem (High-Retention Architecture):
1. **Lớp Nền (Layer 0 — Background / B-Roll):** Phát vòng lặp clip B-Roll 5 giây (từ Kling 3.0 / Veo 3.1 hoặc quay thật sản phẩm) đã phủ lớp tối mờ (`rgba(11, 18, 33, 0.55)`) để chữ luôn đạt chuẩn tương phản đọc nhanh trên màn hình điện thoại ngoài trời.
2. **Lớp Đồ Họa Chuyển Động (Layer 1 — Kinetic Infographics):** Các thẻ số liệu, ảnh chụp màn hình sản phẩm hoặc biểu đồ bật lên theo nhịp giọng đọc bằng hàm vật lý `spring({ frame, fps, config: { damping: 14, stiffness: 160 } })`.
3. **Lớp Phụ Đề Nhảy Từ Kiểu TikTok (Layer 2 — `@remotion/captions` + `@remotion/tiktok`):** Dùng hàm `createTikTokStyleCaptions()` gom các từ tiếng Việt có dấu thời gian chính xác tới từng mili-giây (`startMs`, `endMs`) thành từng cụm ngắn 3–5 từ (`combineTokensWithinMilliseconds: 1100`), tô sáng từ đang đọc bằng màu nhấn thương hiệu (`#FF5A1F`) kèm hiệu ứng phóng nhẹ `scale(1.08)`.
4. **Lớp Khóa Vùng An Toàn Giao Diện Mạng Xã Hội (Layer 3 — UI Safe Zone Guard):**
   * Trên TikTok / Reels / Shorts năm 2026, **cạnh dưới `380px`** bị che bởi tên tài khoản, mô tả bài đăng, thanh nhạc và nhãn sản phẩm giỏ hàng; **cạnh phải `140px`** bị che bởi cột nút Tim, Bình luận, Lưu, Chia sẻ; **cạnh trên `160px`** vướng thanh tìm kiếm và tai thỏ điện thoại.
   * Mọi phụ đề và thông điệp chính trong Component Remotion bắt buộc khóa tọa độ nằm trong **Hộp An Toàn (`top: 180px`, `bottom: 400px`, `left: 64px`, `right: 148px`)**!

#### Mẫu Component Remotion `1080x1920` Tích Hợp Sẵn Phông `Be Vietnam Pro` & Phụ Đề Karaoke Tiếng Việt:

```tsx
// creative/remotion-studio/src/TikTokBrandShort.tsx
import React, { useMemo } from "react";
import {
  AbsoluteFill,
  Audio,
  Sequence,
  Video,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
  spring,
} from "remotion";
import { loadFont } from "@remotion/google-fonts/BeVietnamPro";
import { createTikTokStyleCaptions, Caption } from "@remotion/captions";
import tokens from "../../../brand/BRAND_DESIGN_TOKENS.json";

// Nạp cứng dải tiếng Việt đầy đủ ngay khi bundle
const { fontFamily } = loadFont("normal", {
  weights: ["600", "700", "800"],
  subsets: ["vietnamese", "latin", "latin-ext"],
});

export interface ShortVideoProps {
  hookHeadline: string;
  brollFile: string;
  voiceoverFile: string;
  captions: Caption[];
}

export const TikTokBrandShort: React.FC<ShortVideoProps> = ({
  hookHeadline,
  brollFile,
  voiceoverFile,
  captions,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentTimeMs = (frame / fps) * 1000;

  // Gom cụm phụ đề 3-5 từ tối ưu tốc độ đọc tiếng Việt
  const { pages } = useMemo(() => {
    return createTikTokStyleCaptions({
      captions,
      combineTokensWithinMilliseconds: 1100,
    });
  }, [captions]);

  const hookScale = spring({ frame, fps, config: { damping: 14, stiffness: 150 } });
  const sz = tokens.formats.short_video_9_16.safeZone;

  return (
    <AbsoluteFill style={{ backgroundColor: tokens.color.brand.primary.$value, fontFamily }}>
      {/* Lớp 0: B-Roll phủ tối chuẩn tương phản */}
      <Video src={staticFile(brollFile)} muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(11,18,33,0.75) 0%, rgba(11,18,33,0.45) 50%, rgba(11,18,33,0.88) 100%)" }} />

      {/* Âm thanh giọng đọc 48kHz */}
      <Audio src={staticFile(voiceoverFile)} />

      {/* Lớp Khung An Toàn TikTok/Reels (tránh hoàn toàn nút Like phải & Caption đáy) */}
      <AbsoluteFill
        style={{
          paddingTop: sz.top,
          paddingRight: sz.right,
          paddingBottom: sz.bottom,
          paddingLeft: sz.left,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        {/* Hook 3 giây đầu tiên */}
        <Sequence from={0} durationInFrames={fps * 3.5}>
          <div
            style={{
              transform: `scale(${hookScale})`,
              backgroundColor: "rgba(15, 23, 42, 0.88)",
              borderLeft: `10px solid ${tokens.color.brand.accent.$value}`,
              padding: "28px 32px",
              borderRadius: "0 24px 24px 0",
            }}
          >
            <h1
              style={{
                color: tokens.color.text.onDarkPrimary.$value,
                fontSize: 56,
                fontWeight: 800,
                lineHeight: 1.28, // Bảo vệ dấu chồng tầng tiếng Việt
                margin: 0,
              }}
            >
              {hookHeadline.normalize("NFC")}
            </h1>
          </div>
        </Sequence>

        {/* Phụ đề Karaoke đồng bộ từng từ ở vùng an toàn dưới */}
        <div style={{ marginTop: "auto", textAlign: "center" }}>
          {pages.map((page, index) => {
            const nextPage = pages[index + 1] ?? null;
            const pageEndMs = nextPage ? nextPage.startMs : page.startMs + 2500;
            if (currentTimeMs < page.startMs || currentTimeMs >= pageEndMs) return null;

            return (
              <div
                key={index}
                style={{
                  display: "inline-flex",
                  flexWrap: "wrap",
                  justifyContent: "center",
                  gap: "12px",
                  backgroundColor: "rgba(11, 18, 33, 0.82)",
                  padding: "18px 28px",
                  borderRadius: 24,
                }}
              >
                {page.tokens.map((t, i) => {
                  const isActive = currentTimeMs >= t.fromMs && currentTimeMs < t.toMs;
                  return (
                    <span
                      key={i}
                      style={{
                        fontSize: 48,
                        fontWeight: 800,
                        lineHeight: 1.32,
                        color: isActive ? tokens.color.brand.accent.$value : "#FFFFFF",
                        transform: isActive ? "scale(1.08)" : "scale(1.0)",
                        display: "inline-block",
                      }}
                    >
                      {t.text.trim().normalize("NFC")}
                    </span>
                  );
                })}
              </div>
            );
          })}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
```

> [!WARNING]
> **Lưu ý Pháp lý Bắt buộc về Giấy phép Thương mại của Remotion (`Remotion License`):**
> Khác với Playwright hay Takumi (giấy phép mã nguồn mở MIT/Apache tự do), Remotion sử dụng **Giấy phép Riêng (Remotion License)**:
> * **Miễn phí hợp pháp 100%** cho cá nhân, tổ chức phi lợi nhuận, hoặc **doanh nghiệp vì lợi nhuận có tổng nhân sự từ 3 người trở xuống** (rất phù hợp cho Solo Founder / Micro-Startup giai đoạn đầu chạy cùng dàn AI!).
> * Ngay khi công ty có **từ 4 nhân sự con người trở lên** (tính toàn công ty, không chỉ số người chạm vào code Remotion), doanh nghiệp bắt buộc phải mua **Remotion Company License** tại `remotion.pro` để tuân thủ bản quyền, đồng thời không được đóng gói bán lại Remotion như một sản phẩm dựng phim cạnh tranh trực tiếp.

---

## PHẦN 3: GIẢI PHẪU & XỬ LÝ TRIỆT ĐỂ "ÁC MỘNG PHÔNG CHỮ TIẾNG VIỆT" TRÊN LINUX HEADLESS SERVER

Tại sao cùng một mẫu thiết kế trông rất đẹp trên máy tính MacBook của Founder, nhưng ngay khi đưa lên VPS Ubuntu/Docker cho dàn Agent tự động chạy ca đêm thì chữ **`"ỨNG DỤNG THIẾT KẾ TỰ ĐỘNG"`** lại biến thành mớ hỗn độn chữ dày chữ mỏng, dấu mũ đâm xuyên khung hoặc hiện ô vuông `□`?

Dựa trên kiểm chứng trực tiếp trên máy chủ Linux Ubuntu 24.04 của dự án này, dưới đây là **5 thủ phạm kỹ thuật thực sự** và phác đồ diệt tận gốc từng lỗi.

### 3.1. Giải Phẫu 5 Bẫy Kỹ Thuật Phá Hỏng Chữ Tiếng Việt Trong Đồ Họa Tự Động

#### Bẫy #1: Máy Chủ Linux Trống Rỗng Phông Chữ Hiện Đại (`Bare Server Font Starvation`)
Khi chạy lệnh `fc-list : family` kiểm tra danh sách phông cài sẵn trên một máy ảo Ubuntu Server tiêu chuẩn (như chính môi trường VM hiện tại), hệ thống chỉ có vỏn vẹn `DejaVu Sans`, `Liberation Sans/Serif`, `FreeSans`, `Unifont` và `Noto Sans CJK` — **hoàn toàn KHÔNG hề tồn tại `Be Vietnam Pro`, `Inter`, `Plus Jakarta Sans`, `Montserrat` hay thậm chí `Noto Sans` bản Latin/Vietnamese!**
* Nếu mã CSS chỉ viết `font-family: 'Be Vietnam Pro', 'Inter', sans-serif;` mà không nhúng tệp phông thực tế (hoặc mạng chậm khiến Google Fonts tải chưa kịp trước khi chụp màn hình), trình duyệt không báo lỗi mà âm thầm rơi thẳng về `DejaVu Sans` — phá nát toàn bộ khí chất thiết kế cao cấp của thương hiệu.

#### Bẫy #2: Tải Nhầm Tệp Subset `latin` Thiếu Dải Tiếng Việt — Thủ Phạm Gây "Chữ Nhảy Cóc" (`Ransom-Note Fallback`)
Tiếng Việt sử dụng bảng chữ cái Latin mở rộng đặc biệt phức tạp nằm rải rác ở **7 dải mã Unicode khác nhau**:
* `U+00C0–00FF` (Latin-1 Supplement: `À, Á, Â, Ã, È, É, Ê...`)
* `U+0102–0103` (`Ă, ă`), `U+0110–0111` (`Đ, đ`), `U+0128–0129` (`Ĩ, ĩ`), `U+0168–0169` (`Ũ, ũ`)
* `U+01A0–01A1` (`Ơ,ơ`), `U+01AF–01B0` (`Ư, ư`)
* **`U+1EA0–1EF9` (Latin Extended Additional — toàn bộ 90 ký tự nguyên âm mang dấu thanh và dấu chồng tầng đặc trưng của tiếng Việt như `Ạ, Ả, Ấ, Ầ, Ẩ, Ẫ, Ậ, Ắ, Ằ, Ẳ, Ẵ, Ặ, Ệ, Ữ, Ự...`)**

Khi một Agent dùng thư viện như `@vercel/og` / Satori hoặc lấy link `.woff2` từ Google Fonts CSS với `User-Agent` cũ / cấu hình mặc định `subsets: ['latin']`, nó chỉ tải về tệp phông chứa các chữ cái tiếng Anh (`A–Z`). Kết quả: trong từ **`"THIẾT KẾ"`**, các chữ `T, H, I, T, K` hiển thị bằng phông thương hiệu cực đậm (`weight: 800`), còn hai chữ **`Ế`** bị đẩy sang phông dự phòng mảnh khảnh của Linux (`Liberation` hoặc `DejaVu`), tạo ra thảm họa thị giác **"chữ nhảy cóc"** đặc trưng!

#### Bẫy #3: Xung Đột Bảng Mã Tổ Hợp `NFD` vs Dựng Sẵn `NFC` (`Decomposed Combining Marks`)
Cùng một câu tiếng Việt nhìn bằng mắt thường giống hệt nhau:
`"Hệ Thống Thiết Kế Tự Động — Chặn Đứng Lỗi Phông Tiếng Việt: Ệ Ữ Ắ Đ Ư Ơ"`
* Ở chuẩn **Dựng sẵn (`NFC` — Precomposed):** Chữ `ệ` là **1 điểm mã duy nhất** (`U+1EC7`). Tổng chiều dài câu trên là **71 ký tự**.
* Ở chuẩn **Tổ hợp rời (`NFD` — Decomposed):** Thường phát sinh khi copy-paste văn bản từ macOS Finder, tiêu đề file trên Mac, Google Docs, Notion export hoặc một số bộ trích xuất PDF/OCR. Khi đó chữ `ệ` bị tách thành **3 điểm mã rời rạc**: chữ `e` (`U+0065`) + dấu nặng dưới (`U+0323`) + dấu mũ trên (`U+0302`). Tổng chiều dài câu vọt lên **102 ký tự**!
* **Hậu quả:** Trong Satori, Pillow (`ImageDraw` không bật `libraqm`), hoặc các trình dựng SVG cũ, các dấu tổ hợp rời `U+0300–U+036F` không được neo đúng tâm chữ cái gốc (OpenType Mark-to-Base `GPOS` anchor), khiến dấu sắc và dấu mũ bay lệch sang bên phải chữ cái hoặc văng thành hình tròn chấm đứt nét (`◌̂`)!

#### Bẫy #4: Chém Bay Dấu Chồng Tầng Do Sao Chép `line-height` Phương Tây (`Stacked Diacritic Clipping`)
Các mẫu giao diện Tailwind phương Tây rất chuộng đặt `leading-none` (`line-height: 1.0`) hoặc `line-height: 0.95` kết hợp `overflow-hidden` cho tiêu đề lớn để chữ tiếng Anh trông khít và hiện đại. Nhưng trong tiếng Việt, các chữ hoa mang dấu chồng 2 tầng như **`Ấ, Ầ, Ẩ, Ẫ, Ắ, Ằ, Ẳ, Ẵ, Ế, Ề, Ể, Ễ, Ố, Ồ, Ổ, Ỗ, Ớ, Ờ, Ở, Ỡ, Ứ, Ừ, Ử, Ữ`** vươn cao vượt quá đường `Cap-Height` từ **18% đến 28%**, đồng thời dấu nặng dưới các chữ **`Ậ, Ặ, Ệ, Ộ, Ợ, Ự`** thò sâu xuống dưới đường cơ sở (`Baseline`). Đặt `line-height < 1.2` kèm `overflow: hidden` sẽ cắt phẳng lì chóp dấu hỏi/ngã/sắc phía trên và cắt mất dấu chấm nặng phía dưới!

#### Bẫy #5: Chặn Ngầm Giao Thức `about:blank` → `file://` Trong Headless Chromium *(Phát Hiện Thực Nghiệm Quan Trọng!)*
Đây là cái bẫy cực kỳ hiểm hóc mà chính hệ thống kiểm thử của chúng ta đã bắt sống ngay trên máy chủ VM:
* Khi viết script Python/Node.js dùng Playwright, lập trình viên và AI Agent thường gọi `page.set_content(html_string)` cho tiện (không phải ghi file tạm ra ổ cứng) và khai báo `@font-face { src: url('file:///path/to/BeVietnamPro-Bold.ttf'); }`.
* **Sự thật kỹ thuật:** `page.set_content()` chạy trên nguồn gốc ảo **`about:blank`**. Theo chính sách bảo mật Cross-Origin của nhân Chromium hiện đại, trang `about:blank` **bị cấm đọc tài nguyên cục bộ qua giao thức `file://`**!
* Nguy hiểm hơn cả: Lệnh chờ `await page.evaluate("document.fonts.ready")` **vẫn trả về thành công mà không hề văng Exception**, trong khi thuộc tính `status` của phông chữ âm thầm chuyển sang trạng thái lỗi/chưa nạp, và ảnh chụp màn hình lặng lẽ dùng phông mặc định của Linux!

---

### 3.2. Phác Đồ 4 Lớp "Bất Tử Hóa" Hiển Thị Tiếng Việt Trên Mọi Máy Chủ

Để đảm bảo **100% không bao giờ lỗi phông tiếng Việt** dù chạy trong Docker siêu nhẹ, GitHub Actions hay VPS không mạng, hãy áp dụng đồng bộ 4 lớp khóa sau:

#### Lớp 1: Cài Đặt Phông Nền Cấp Hệ Điều Hành (Trong Dockerfile / Script Khởi Tạo VPS)
```bash
# Cài fontconfig và gói Noto đầy đủ làm lưới đỡ dự phòng cuối cùng cấp hệ điều hành
sudo apt-get update && sudo apt-get install -y --no-install-recommends \
  fontconfig \
  fonts-noto-core \
  fonts-noto-color-emoji

# Chép trực tiếp bộ phông thương hiệu (Be Vietnam Pro & Plus Jakarta Sans bản Full TTF) vào thư mục font hệ thống
sudo mkdir -p /usr/local/share/fonts/brand
sudo cp brand/fonts/*.ttf /usr/local/share/fonts/brand/
sudo fc-cache -f -v

# Kiểm tra xác nhận hệ điều hành đã nhận diện phông:
fc-list | grep -i "Be Vietnam Pro"
```

#### Lớp 2: Chọn Đúng Top 5 Bộ Phông Thương Mại Mở (SIL OFL) Tối Ưu Nhất Cho Tiếng Việt Năm 2026
1. **`Be Vietnam Pro`** *(Khuyên dùng số #1 cho Tech, SaaS, B2B, Giáo dục hiện đại)*: Được thiết kế bởi chính nhóm tác giả người Việt (Gabriel Lam, Vietanh Nguyen, Tony Le). Độ dày và góc nghiêng của dấu mũ, móc râu chữ `Ư, Ơ` và thanh ngang chữ `Đ` được cân chỉnh hoàn hảo từ cấp độ vector gốc, không phải dấu ghép chắp vá.
2. **`Plus Jakarta Sans`**: Phông không chân hình học (Geometric Sans) mang hơi hướng sang trọng, sắc sảo cho Fintech, E-commerce cao cấp và Agency; hỗ trợ đầy đủ dải `vietnamese` rất cân đối.
3. **`Lexend`**: Tối ưu cực tốt cho khả năng đọc lướt nhanh trên màn hình nhỏ (Carousel nhiều thông tin, phụ đề video giáo dục).
4. **`Inter` (Bản v4.0+)**: Chuẩn mực cho giao diện sản phẩm, bảng biểu số liệu (`font-variant-numeric: tabular-nums` giúp các cột giá tiền `1.250.000đ` thẳng hàng tuyệt đối).
5. **`Lora` hoặc `Newsreader` / `Fraunces`**: Khi thương hiệu thuộc ngành Mỹ phẩm, Thời trang, Bất động sản nghỉ dưỡng hoặc Ấn phẩm biên tập (Editorial) cần phông có chân (Serif) thanh lịch mà vẫn đầy đủ dấu tiếng Việt chuẩn xác.

#### Lớp 3: Nhúng Phông Dạng `Base64 Data URI` (Hoặc Mở Qua Giao Thức Cùng Nguồn) & Khóa Khoảng Thở CSS
* Khi dùng `page.set_content(html)` trong Playwright, **luôn mã hóa tệp `.woff2` / `.ttf` sang chuỗi `data:font/woff2;base64,...`** (tệp `.woff2` chỉ nặng ~45–65KB cho mỗi độ đậm, nạp vào bộ nhớ trong chưa tới 2ms và miễn nhiễm 100% với lỗi chặn mạng hay chặn CORS `about:blank`!). Hoặc ghi HTML ra tệp tạm rồi gọi `page.goto("file:///tmp/slide.html")`.
* Trong tệp CSS gốc, bắt buộc khóa cứng:
  ```css
  h1, h2, .vn-display-heading {
    font-family: 'Be Vietnam Pro', sans-serif;
    line-height: 1.26;          /* CẤM đặt dưới 1.22 với chữ hoa tiếng Việt có dấu chồng tầng */
    overflow: visible;          /* CẤM đặt overflow: hidden sát mép trên/dưới của thẻ tiêu đề */
    font-kerning: normal;
    text-rendering: geometricPrecision;
  }
  p, li, .vn-body-copy {
    line-height: 1.52;          /* Đảm bảo dấu nặng hàng trên không chạm dấu mũ hàng dưới */
  }
  ```

#### Lớp 4: Cổng Chặn Tiền Xử Lý `NFC` & Kiểm Chứng Trạng Thái Phông Thực Tế (`Font Status Assertion`)
* Mọi hàm nhận văn bản đầu vào đều phải bọc `unicodedata.normalize("NFC", text)` (Python) hoặc `text.normalize("NFC")` (JS/TS).
* Trước khi bấm chụp ảnh màn hình trong Playwright, bắt buộc chạy câu lệnh kiểm tra cứng trong DOM:
  ```javascript
  await document.fonts.ready;
  const ok = document.fonts.check("800 48px 'Be Vietnam Pro'");
  if (!ok) throw new Error("CRITICAL: Brand font Be Vietnam Pro failed to load!");
  ```

---
## PHẦN 4: HỆ SINH THÁI AI IMAGE, VIDEO B-ROLL & GIỌNG ĐỌC TIẾNG VIỆT (MCPs 2026) — TỐI ƯU CHI PHÍ & KHÓA PHONG CÁCH

Mặc dù `Claude Code` không tự tích hợp bộ sinh điểm ảnh hay sóng âm thanh bên trong mô hình ngôn ngữ, giao thức **MCP (Model Context Protocol)** năm 2026 (với hơn 950 đầu nối chính thức trên thư mục của Anthropic) đã biến `Claude Code` thành **Tổng Đạo Diễn Điều Phối Đa Phương Tiện**: viết câu lệnh chuẩn thông số máy ảnh, gọi công cụ sinh nguyên liệu thô song song, tải tệp về kho lưu trữ cục bộ và đưa thẳng vào dây chuyền lắp ráp Playwright / Takumi / Remotion.

### 4.1. AI Image Generation MCPs (2026) — Chọn Đúng Mô Hình Cho Từng Nhiệm Vụ

Thị trường mô hình sinh ảnh cuối năm 2026 đã phân hóa chuyên môn cực kỳ rõ rệt — không còn một mô hình duy nhất làm tốt mọi việc. Dưới đây là bảng phân công chuẩn cho Phòng Thiết kế AI:

| Nhóm tác vụ đồ họa | Công cụ / Mô hình Đề xuất Số #1 (2026) | Cách kết nối vào `Claude Code` | Điểm mạnh cốt lõi & Cách khóa nhận diện thương hiệu | Chi phí tham chiếu |
| :--- | :--- | :--- | :--- | :--- |
| **1. Vector Logo, Bộ Icon, Minh họa phẳng đồng bộ** | **Recraft V4 / V4.1 (`Recraft V4.1 Vector` & `V4 Styles`)** | **Recraft Official MCP** (`recraft-mcp`) hoặc qua `fal.ai MCP` | Xuất ra **tệp `.svg` vector thật** mở sửa trực tiếp trên Figma/Illustrator. Tính năng **V4 Styles** (ra mắt 08/2026) khóa trọn vẹn kết cấu, ánh sáng và bảng màu chỉ từ **1–10 ảnh mẫu thương hiệu** mà không cần huấn luyện LoRA! | ~\$0.04 – \$0.08 / ảnh raster hoặc SVG |
| **2. Chỉnh sửa ảnh sản phẩm nhiều bước, Đồng nhất nhân vật (Mascot / KOL ảo)** | **Google Gemini Image (`Nano Banana 2 / 2.1 / Nano Banana Pro`)** | Skill `nano-banana-ai-image-generation` hoặc gọi trực tiếp Gemini API từ script | Sửa từng chi tiết trên ảnh sản phẩm thật bằng hội thoại tự nhiên không cần tô mặt nạ (masking); giữ nguyên khuôn mặt đại sứ ảo hoặc bao bì sản phẩm qua nhiều bối cảnh chụp khác nhau lên tới 4K. | Có tầng miễn phí (`Nano Banana 2`); bản API ~\$0.03 – \$0.06 / ảnh |
| **3. Ảnh nền nhiếp ảnh thương mại (Clean Plates), Lifestyle Việt Nam chân thực** | **Black Forest Labs `FLUX.2` / `Flux 3`** (hoặc `Flux 1.1 Pro Ultra`) | **FLUX Official OAuth MCP**, **`fal.ai MCP`** (độ trễ thấp nhất) hoặc **`Replicate MCP`** | Độ chân thực ánh sáng studio, da người châu Á và vật liệu dẫn đầu phân khúc; dễ dàng gắn thêm **Brand/Product LoRA** trên `fal.ai` để sản phẩm thật của công ty xuất hiện chính xác 100%. | ~\$0.02 – \$0.06 / ảnh (tính theo giây GPU trên `fal.ai`) |
| **4. Poster chữ tiếng Anh ngắn / Slogan quốc tế cách điệu** | **Ideogram 4.0 / 4.5** (hoặc **GPT Image 2.5 / 2.6**) | Qua `fal.ai MCP`, `Replicate MCP` hoặc OpenAI Image API | Xử lý chữ nghệ thuật tiếng Anh (3–6 từ như `"FLASH SALE 50%"`, `"BLACK FRIDAY"`) ăn khớp vào chất liệu 3D/ánh sáng tốt nhất thị trường. *(Vẫn cấm dùng cho câu tiếng Việt dài có dấu chồng tầng!)* | ~\$0.04 – \$0.08 / ảnh |

#### Cài đặt Nhanh Đầu Nối Tổng Hợp Tốc Độ Cao (`fal.ai MCP` + `Recraft MCP`):
Thay vì quản lý 5 tài khoản lẻ tẻ, các kỹ sư Media năm 2026 thường kết hợp **1 đầu nối chuyên Vector/Brand Style (`Recraft`)** và **1 đầu nối tổng hợp tốc độ cao (`fal.ai` chứa hơn 600 mô hình từ Flux, Ideogram, Recraft tới Kling, Upscaler)**:
```bash
# Cài đặt MCP Server cho phép Claude Code gọi trực tiếp kho mô hình tốc độ cao của fal.ai
claude mcp add --scope user fal-media -- npx -y @fal-ai/mcp-server
# (Truyền khóa FAL_KEY qua biến môi trường hệ thống an toàn, tuyệt đối không dán khóa trực tiếp vào lịch sử chat!)
```

---

### 4.2. AI Video B-Roll Generation MCPs (2026) — Bài Toán Kinh Tế Học Theo Giây

> [!IMPORTANT]
> **Cập Nhật Sống Còn Tháng 11/2026 Về Sora API:**
> Ngày **24/09/2026**, OpenAI đã **chính thức gỡ bỏ (removed) Sora Video API**. Rất nhiều kho hướng dẫn hoặc gói kỹ năng cũ trên mạng vẫn liệt kê Sora trong danh sách tích hợp MCP — đội kỹ thuật cần gạch bỏ hoàn toàn Sora khỏi đường ống API tự động để tránh lỗi kết nối, chuyển hẳn sang bộ ba chủ lực: **Kling 3.0/4.0**, **Google Veo 3.1** và **Runway Gen-4.5**.

#### Bảng Đối Sánh Chi Phí Thực Tế & Cách Kết Nối Các Mô Hình Sinh Video (Quý 4/2026):

| Mô hình / Nền tảng | Phương thức kết nối với `Claude Code` | Đơn giá API theo giây (10/2026) | Chi phí cho 60s dùng được *(1 take vs quay 3 takes/cảnh)* | Phân vai tối ưu trong Xưởng Video Ngắn |
| :--- | :--- | :--- | :--- | :--- |
| **Kling 3.0 / 4.0** *(Kuaishou)* | **Kling API Skill** hoặc gọi qua `fal.ai` / `Wireflow MCP` | Rẻ nhất phân khúc (gói tín dụng \$6.99–\$180/tháng, ~\$0.03–\$0.07/s) | **~\$1.80 – \$4.20** *(1 take)*<br/>~\$5.40 – \$12.60 *(3 takes)* | **Chủ lực số #1 cho B-Roll mạng xã hội số lượng lớn**: chuyển động vật lý mượt, hỗ trợ tới 4K và âm thanh gốc trên bản 3.0+, cực hợp làm cảnh Hook 5 giây cho TikTok/Reels. |
| **Google Veo 3.1 Lite & Fast** | **Google Genmedia MCP** (mã nguồn mở) hoặc gọi thẳng **Gemini API** bằng Python | `Lite`: **\$0.05/s** (720p), **\$0.08/s** (1080p)<br/>`Fast`: **\$0.12/s** (1080p, kèm âm thanh) | `Lite 720p`: **\$3.00** → **\$9.00**<br/>`Fast 1080p`: **\$7.20** → **\$21.60** | Rất mạnh khi cần cảnh quay điện ảnh có sẵn tiếng động môi trường khớp khung hình (tiếng rót cà phê, tiếng gõ bàn phím, sóng biển) và gọi chung một khóa Gemini API gọn nhẹ. |
| **Runway Gen-4 Turbo & Gen-4.5** | **Official Remote MCP** (`https://mcp.runwayml.com/mcp` + đăng nhập OAuth `/mcp`) | `Gen-4 Turbo`: **\$0.05/s**<br/>`Gen-4.5`: **\$0.12/s** | `Turbo`: **\$3.00** → **\$9.00**<br/>`Gen-4.5`: **\$7.20** → **\$21.60** | Cài đặt nhanh nhất vào `Claude Code` (`claude mcp add --transport http runway https://mcp.runwayml.com/mcp`), kiểm soát chuyển động máy quay (Camera Control) và Image-to-Video từ ảnh sản phẩm rất ổn định. |
| **Google Veo 3.1 Standard** | Gemini API / Vertex AI | **\$0.40/s** (1080p) — **\$0.60/s** (4K) | **\$24.00** *(1 take)* → **\$72.00** *(3 takes)* | **Chỉ dùng ở Làn Đỏ (Red Lane)** cho TVC chủ đạo hoặc cảnh Hero quảng cáo ngân sách lớn; cấm dùng cho bài đăng tự động hàng ngày. |

#### Chiến Thuật "80/20" Chống Đốt Tiền Khi Sản Xuất 30 Video Ngắn / Tháng:
1. **Không bao giờ dùng Text-to-Video trần (mò kim đáy bể):** Luôn sinh **ảnh tĩnh đầu tiên (First Frame)** bằng `Nano Banana Pro` hoặc `FLUX.2` (chỉ tốn \$0.03/ảnh), kiểm tra bố cục đẹp rồi mới truyền ảnh đó vào **Image-to-Video** trên Kling 3.0 / Runway Gen-4 Turbo / Veo 3.1 Fast. Tỷ lệ dùng được ngay từ lần đầu (1-take hit rate) tăng từ 30% lên **trên 85%**!
2. **Chỉ sinh đúng 1–2 clip Hook B-Roll dài 5 giây cho mỗi video 30 giây:** Một video TikTok 30 giây chỉ cần 5 giây cảnh quay AI đắt giá ở đầu để giữ chân người lướt (tốn `5s × $0.05 = $0.25`); 25 giây còn lại sử dụng ảnh chụp màn hình sản phẩm thật, biểu đồ chuyển động, thẻ so sánh và chữ Kinetic Typography dựng miễn phí bằng **Remotion**.
3. **Tải ngay tệp Video về kho cục bộ / Cloudflare R2:** Đường dẫn URL trả về từ Runway, Kling hay fal.ai đều là **link tạm thời có thời hạn (expiring URLs)**. Ngay sau khi MCP trả kết quả, script của Agent bắt buộc tải tệp `.mp4` về `creative/remotion-studio/public/broll/` trước khi sang bước dựng phim.

---

### 4.3. Giọng Đọc Tiếng Việt Tự Nhiên (Vietnamese Voiceover TTS) & Căn Chỉnh Phụ Đề Từng Từ (2026)

Trong video ngắn tại thị trường Việt Nam, **giọng đọc "chị Google" vô hồn hoặc đọc sai dấu thanh / vấp từ tiếng Anh chuyên ngành là lý do số #1 khiến người xem lướt bỏ ngay trong 2 giây đầu**. Năm 2026 đánh dấu bước ngoặt lớn khi doanh nghiệp Việt có 2 lựa chọn đẳng cấp phòng thu: một giải pháp mã nguồn mở nội địa 48kHz miễn phí 100% và một giải pháp đám mây đa ngôn ngữ độ trễ cực thấp.

#### Lựa Chọn #1 (Khuyên Dùng Chủ Lực — Tối Ưu Chi Phí & Chuẩn Bản Địa 3 Miền): `VieNeu-TTS v3 Turbo` & `VieNeu MCP`
Được phát triển bởi kỹ sư Phạm Nguyễn Ngọc Bảo (`pnnbao97/VieNeu-TTS`, giấy phép thương mại mở **Apache 2.0**, vượt hơn 3.700 sao GitHub cuối năm 2026), **VieNeu-TTS** là mô hình TTS tiếng Việt chuyên sâu ấn tượng nhất hiện nay:
* **Chất lượng & Dữ liệu huấn luyện bản địa:** Huấn luyện trên hơn **10.000 giờ âm thanh song ngữ Việt - Anh**, kiến trúc `v3 Turbo` xuất âm thanh chất lượng phòng thu **48 kHz** (sử dụng `MOSS-Audio-Tokenizer-Nano` và bộ phiên âm `sea-g2p`).
* **25 Giọng dựng sẵn phủ trọn 3 miền Bắc - Trung - Nam:**
  * *Nhóm 10 giọng tuyển chọn tự nhiên nhất:* `Hải Đăng` (mặc định, trầm ấm tin cậy cho B2B/Tech), `Mai Anh`, `Trúc Ly`, `Thiện Minh`, `Thùy Dung`, `Ngọc Huyền`, `Quang Sơn`, `Ngọc Trân`, `Thiền Tâm Đức`...
  * Đủ sắc thái vùng miền: **Miền Bắc** (`Minh Đức`, `Ngọc Linh`, `Quỳnh Anh`...), **Miền Trung** (`Quang Sơn`, `Ngọc Trân`), **Miền Nam** (`Thái Sơn`, `Thục Đoan`, `Minh Triết`, `Mỹ Duyên`, `Kim Thanh`...) — giúp thương hiệu dễ dàng cá nhân hóa video quảng cáo riêng cho tệp khách hàng Hà Nội và TP.HCM!
* **Nhân bản giọng tức thì (Zero-shot Voice Cloning) & Thẻ cảm xúc:** Chỉ cần 3–8 giây ghi âm sạch giọng của chính Founder (tự động khử nhiễu nền `denoise=True`) để đăng ký thành giọng độc quyền của kênh; hỗ trợ chèn trực tiếp thẻ phi ngôn từ như `[cười]`, `[thở dài]`, `[hắng giọng]` vào kịch bản.
* **Hiệu năng siêu tốc kể cả khi KHÔNG có GPU:**
  * **Trên CPU thường (chạy bằng ONNX Runtime, không cần cài PyTorch nặng nề):** Đạt `RTF ≈ 0.55` ở `fp32` (sinh 10 giây giọng đọc chỉ mất ~5.5 giây) hoặc `RTF ≈ 0.35` ở `int8` (trên CPU có VNNI). Với máy cực yếu hoặc thiết bị biên còn có bản `VieNeu-TTS v3 Nano` (48M tham số, `RTF ≈ 0.11–0.22`).
  * **Trên 1 card GPU phổ thông (ví dụ RTX 3060 12GB):** Nhờ gộp CUDA Graph và continuous batching, sinh hàng loạt đạt **`RTF ≈ 0.011–0.02` (nhanh gấp 50 lần thời gian thực: 130 giây âm thanh chỉ mất ~2 giây!)**, độ trễ chunk đầu tiên chỉ **~115 ms**, tải đồng thời 16 luồng chỉ tốn 1.1 GB VRAM.
* **Tích hợp liền mạch vào `Claude Code` & Đường ống tự động:**
  * *Tự vận hành miễn phí 100% qua Docker chuẩn OpenAI API:* Chạy `docker compose -f docker/docker-compose.yml --profile api-cpu up` (hoặc `api-gpu`), hệ thống mở sẵn cổng `POST http://localhost:8000/v1/audio/speech` tương thích 1:1 với OpenAI SDK!
  * *Hoặc dùng bản đám mây độc quyền cao cấp `VieNeu v4` qua MCP:* Kết nối thẳng máy chủ MCP `https://api.vieneu.io/mcp` vào Claude Code mà không cần viết code.

#### Lựa Chọn #2 (Đám Mây Đa Ngôn Ngữ Quốc Tế): `ElevenLabs Hosted MCP` (`eleven_v4` & `eleven_flash_v2_5`)
Khi doanh nghiệp không muốn tự bật container TTS hoặc cần lồng tiếng video xuất khẩu sang 90+ ngôn ngữ (Anh, Nhật, Hàn, Thái, Indonesia...), **ElevenLabs** cung cấp máy chủ MCP chính thức xác thực OAuth gọn nhẹ:
```bash
# Cài đặt ElevenLabs Hosted MCP vào Claude Code (hoặc dùng cụm Singapore https://api.sg.residency.elevenlabs.io/v1/mcp nếu workspace tách vùng dữ liệu Đông Nam Á)
claude mcp add --scope user --transport http elevenlabs https://api.elevenlabs.io/v1/mcp
# Sau đó mở phiên `claude` và gõ `/mcp` -> chọn `elevenlabs` -> Authenticate trên trình duyệt
```
* **3 Cạm bẫy Bắt buộc Tránh khi dùng ElevenLabs cho Tiếng Việt (Cập nhật 11/2026):**
  1. **Chọn đúng mã mô hình hỗ trợ tiếng Việt (`vi`):** Mô hình cũ `eleven_multilingual_v2` chỉ hỗ trợ 29 ngôn ngữ và **không có tiếng Việt chính thức**; đồng thời `eleven_turbo_v2_5` đã bị xếp vào diện ngừng khuyến nghị (outclassed). Hãy chỉ định tường minh **`eleven_v4`** (chất lượng cảm xúc cao nhất, giới hạn 100.000 ký tự, hỗ trợ `language_code: "vi"`) hoặc **`eleven_flash_v2_5`** (độ trễ ~100ms, rẻ hơn 50% chi phí mỗi ký tự, hỗ trợ `vi`).
  2. **Bẫy đọc sai số tiền, ngày tháng và phần trăm trên `Flash v2.5`:** Để giữ độ trễ thấp, ElevenLabs mặc định **tắt tính năng chuẩn hóa số (`apply_text_normalization`)** trên `eleven_flash_v2_5`! Nếu đưa nguyên chuỗi `"Giá chỉ 199.000đ đến hết 30/11/2026"`, máy sẽ đọc vấp hoặc đọc lộn xộn. **Quy tắc bắt buộc:** Luôn bật `apply_text_normalization: "on"` VÀ yêu cầu Copy/Script Agent chuyển toàn bộ số liệu, đơn vị tiền tệ, từ viết tắt sang chữ tiếng Việt đầy đủ trước khi đưa vào TTS (`"Giá chỉ một trăm chín mươi chín nghìn đồng đến hết ngày ba mươi tháng mười một năm hai nghìn không trăm hai mươi sáu"`).
  3. **Lấy dấu thời gian từng từ (Word-Level Timestamps) cho phụ đề Remotion:** Sau khi xuất tệp `.wav`/`.mp3` từ `VieNeu-TTS` (hoặc ElevenLabs), chạy qua mô hình nhận diện giọng nói **`ElevenLabs Scribe v3` (`model_id: "scribe_v3"`, giảm 27% tỷ lệ lỗi từ WER so với bản v2 và cho phép nạp 1.000 từ khóa tên thương hiệu `keyterms`)** hoặc chạy cục bộ miễn phí với **`faster-whisper` (`large-v3-turbo`, `word_timestamps=True`, `language="vi"`)** để xuất ra tệp `captions.json` khớp từng mili-giây cho Remotion!

---

## PHẦN 5: KHÓA CỨNG NHẬN DIỆN THƯƠNG HIỆU BẰNG `BRAND_DESIGN_TOKENS.json` & CỔNG KIỂM ĐỊNH THỊ GIÁC 2 TẦNG

Làm thế nào để đảm bảo dù 6 tháng nữa công ty mở rộng lên 20 Agents hay thay đổi nhân sự vận hành, **không một tấm ảnh hay video nào lọt ra ngoài với màu xanh lạ lẫm, logo bị kéo dẹt hay phụ đề TikTok bị nút thả tim che khuất**?

Câu trả lời là **biến Cuốn Cẩm Nang Thương Hiệu (Brand Guideline PDF — thứ con người lười đọc còn AI hay quên khi hội thoại dài) thành một tệp cấu hình máy đọc thực thi trực tiếp (`brand/BRAND_DESIGN_TOKENS.json`)** kết hợp cổng gác tự động.

### 5.1. Kiến Trúc Tệp `BRAND_DESIGN_TOKENS.json` Chuẩn W3C DTCG Mở Rộng Cho AI

Tệp cấu hình mà chúng ta đã xây dựng và kiểm thử tại `scratch/track5/BRAND_DESIGN_TOKENS.json` bao gồm **6 khối khóa cứng**:
1. **`meta`**: Định danh tên thương hiệu chuẩn chính tả, mã vùng `vi-VN` và ép buộc chuẩn `unicodeNormalization: "NFC"`.
2. **`color` (Theo chuẩn W3C Design Tokens `2025.10`)**: Khóa cứng mã Hex cho `primary`, `accent`, `secondary`, màu chữ trên nền tối (`onDarkPrimary`), màu chữ trên nền nhấn (`onAccent`). Mọi mẫu HTML/Tailwind/Remotion đều nạp tự động các giá trị này thành biến CSS (`--brand-primary`, `--brand-accent`) lúc chạy — **nghiêm cấm Agent gõ mã màu Hex tự do trong file giao diện**.
3. **`typography`**: Chỉ định đường dẫn tương đối tới các tệp phông `.ttf`/`.woff2` lưu ngay trong kho Git (`400`, `600`, `700`, `800`), chuỗi dự phòng an toàn, chiều cao dòng tối thiểu cho tiếng Việt (`minHeadingLineHeight: 1.26`, `minBodyLineHeight: 1.52`), cờ cấm cắt khung (`forbidOverflowHiddenOnHeadings: true`), và **Chuỗi Hoàng Yến Kiểm Thử Dấu (`diacriticCanaryString`: `"Thiết kế chuẩn nhận diện: Ệ Ữ Ắ Đ Ư Ơ Ẫ Ổ Ự Ẳ"`)**.
4. **`logo`**: Nhúng trực tiếp mã nguồn vector `svgMarkup` chuẩn xác (tránh lỗi đường dẫn ảnh vỡ hoặc kéo giãn sai tỷ lệ khung hình), quy định khoảng trống tối thiểu xung quanh logo (`minClearSpacePx: 32`) và chiều rộng tối thiểu (`minWidthPx: 160`).
5. **`formats` & `safeZone`**: Đóng đinh kích thước khung vẽ (`width`, `height`) và khoảng lùi vùng cấm (`top, right, bottom, left`) cho cả 4 định dạng chủ lực (`ig_carousel_4_5`, `social_square_1_1`, `og_banner_1200_630`, `short_video_9_16`).
6. **`aiMediaPromptLocks`**: Chứa luật cấm vẽ chữ lên ảnh nền (`cleanPlateRule`), hậu tố ánh sáng & ống kính cố định (`lightingAndLens`), danh sách từ khóa phủ định (`negativePrompt`), và cấu hình giọng đọc chuẩn của thương hiệu (`VieNeu-TTS-v3-Turbo`, giọng `Hải Đăng`, `48000 Hz`).

### 5.2. Cổng Kiểm Định Thị Giác 2 Tầng (`2-Layer Visual QA Gate`)

Một sai lầm phổ biến là chỉ dùng mắt AI (Multimodal LLM) để chấm điểm thiết kế, hoặc ngược lại chỉ dùng code kiểm tra thông số kỹ thuật mà không nhìn ảnh thật. Thực nghiệm trên máy ảo VM của chúng ta chứng minh **cần bắt buộc cả 2 tầng nối tiếp nhau**:

#### Tầng 1: Bộ Chặn Kỹ Thuật Tất Định (`visual_qa_gate.py` — Chạy mất < 0.2s, Chi phí \$0)
Chạy tự động ngay trong quá trình kết xuất, lập tức đánh trượt (`raise AssertionError` / trả mã lỗi `exit 1`) nếu vi phạm bất kỳ điều kiện nào sau đây:
1. **Kiểm tra Chuẩn hóa `NFC`:** Tự động phát hiện và gộp mọi ký tự dấu tổ hợp rời `NFD` trước khi đổ vào giao diện.
2. **Kiểm tra Độ tương phản WCAG 2.1:** Tính độ chói tương đối (`Relative Luminance`) giữa nền và chữ; chặn cứng nếu tỷ lệ tương phản chữ chính `< 4.5:1` (khuyến nghị đạt AAA `>= 7.0:1`).
3. **Kiểm tra Nạp Phông Chữ Thực Tế (`document.fonts.check` & `status === 'loaded'`):** Đảm bảo trình duyệt thực sự vẽ bằng `Be Vietnam Pro` chứ không rơi ngầm về phông hệ thống Linux.
4. **Kiểm tra Tràn Khung DOM (`Zero-Overflow Check`):** Quét toàn bộ phần tử gắn nhãn `[data-audit-box]`, báo lỗi ngay kèm số pixel bị tràn nếu `el.scrollHeight > el.clientHeight + 2` hoặc `el.scrollWidth > el.clientWidth + 2`.

#### Tầng 2: Chuyên Viên Phê Bình Thị Giác Đa Phương Thức (`Claude Vision Critic Subagent`)
Chỉ những tấm ảnh đã vượt qua 100% bài kiểm tra Tầng 1 mới được gửi cho một phiên phụ (`Subagent` độc lập trên Claude Sonnet/Opus để tránh thiên kiến tự khen bài mình vừa làm) xem trực tiếp tệp `.png` kèm **Bảng Chấm Điểm 5 Tiêu Chí Cứng**:

```markdown
# PROMPT RUBRIC CHO CLAUDE VISION CRITIC SUBAGENT (creative/prompts/vision_critic.md)
Bạn là Giám đốc Nghệ thuật Kiểm định Chất lượng độc lập. Hãy đọc tệp `brand/BRAND_DESIGN_TOKENS.json` và quan sát kỹ tệp ảnh PNG đính kèm. Trả về kết quả JSON `{"pass": boolean, "defects": [...]}` dựa trên 5 câu hỏi kiểm tra:
1. DẤU TIẾNG VIỆT: Có bất kỳ chữ cái mang dấu nào (Ệ, Ữ, Ắ, Đ, Ư, Ơ, Ấ, Ể) bị lệch nét mảnh/dày khác thường so với chữ cái bên cạnh ("chữ nhảy cóc") hoặc bị cắt mất chóp dấu mũ/dấu nặng không?
2. NGẮT DÒNG THẨM MỸ (ORPHANS / WIDOWS): Có dấu kiểm (`✓`), đơn vị tiền tệ (`đ`, `%`), hoặc 1 từ đơn lẻ bị rớt trơ trọi xuống dòng mới làm xấu thẻ thông tin không?
3. ĐỘ ĐỌC RÕ TRÊN NỀN ẢNH: Nếu có ảnh nền B-Roll/Clean Plate phía sau, chữ có đè trực tiếp lên khuôn mặt nhân vật hoặc vùng sáng chói làm khó đọc trên điện thoại không?
4. VÙNG AN TOÀN (SAFE ZONES): Logo và nút kêu gọi hành động (CTA) có giữ khoảng cách thoáng đãng với mép ảnh và không lấn vào vùng che khuất của giao diện TikTok/Reels không?
5. CHÍNH XÁC SỐ LIỆU: Mọi con số trên ảnh có khớp chính xác từng chữ số với đơn đặt hàng trong `ops/GRAPHIC_ORDERS.md` không?
```

---

## PHẦN 6: BÁO CÁO KẾT QUẢ THỰC NGHIỆM TRỰC TIẾP TRÊN MÁY CHỦ LINUX VM (`scratch/track5/`)

Để chứng minh toàn bộ kiến trúc trên vận hành hoàn hảo ngoài đời thực với **chi phí phần mềm \$0**, chúng tôi đã xây dựng và chạy kiểm thử trọn bộ dây chuyền **Zero-Cost Programmatic Carousel & Banner Generator** ngay trên máy ảo đám mây Ubuntu 24.04 của dự án này.

### 6.1. Cấu Trúc Thư Mục Kiểm Thử Đã Khởi Tạo & Xác Thực

Toàn bộ mã nguồn, phông chữ, tệp Token và ấn phẩm PNG xuất thực tế được lưu trữ tại:
* [BRAND_DESIGN_TOKENS.json](file:///home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/13804d33-b9bc-43a4-8c0d-0847a4088100/scratch/track5/BRAND_DESIGN_TOKENS.json): Tệp cấu hình khóa nhận diện chuẩn W3C DTCG cho thương hiệu mẫu *ViệtFlow AI*.
* [generate_brand_assets.py](file:///home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/13804d33-b9bc-43a4-8c0d-0847a4088100/scratch/track5/generate_brand_assets.py): Đường ống kết xuất Python + Playwright (`1.65.2`) + Headless Google Chrome + Bộ kiểm định tự động 4 cổng (NFC, WCAG Contrast, Font Status, DOM Overflow).
* `fonts/BeVietnamPro-{Regular,SemiBold,Bold,ExtraBold}.ttf`: Bộ 4 tệp phông chữ TrueType gốc đầy đủ tiếng Việt (~130–138 KB/tệp).
* [qa_audit_report.json](file:///home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/13804d33-b9bc-43a4-8c0d-0847a4088100/scratch/track5/output/qa_audit_report.json) & 4 tệp đồ họa PNG độ phân giải chuẩn trong thư mục `scratch/track5/output/`:
  1. [diagnostic_vietnamese_pitfalls.png](file:///home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/13804d33-b9bc-43a4-8c0d-0847a4088100/scratch/track5/output/diagnostic_vietnamese_pitfalls.png) (`1200x800` — Ảnh đối chiếu trực quan giữa Pipeline lỗi trên Linux và Pipeline chuẩn hóa Token).
  2. [carousel_slide_01_1080x1350.png](file:///home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/13804d33-b9bc-43a4-8c0d-0847a4088100/scratch/track5/output/carousel_slide_01_1080x1350.png) (`1080x1350` — Trang bìa Carousel 4:5 cho Facebook / Instagram / LinkedIn).
  3. [social_square_1080x1080.png](file:///home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/13804d33-b9bc-43a4-8c0d-0847a4088100/scratch/track5/output/social_square_1080x1080.png) (`1080x1080` — Ấn phẩm vuông 1:1 trích dẫn quy tắc cốt lõi).
  4. [blog_og_banner_1200x630.png](file:///home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/13804d33-b9bc-43a4-8c0d-0847a4088100/scratch/track5/output/blog_og_banner_1200x630.png) (`1200x630` — Ảnh đại diện chia sẻ bài viết chuẩn Open Graph).

### 6.2. Bảng Số Liệu Đo Đạc Thực Nghiệm & Hai Phát Hiện Đắt Giá Ngay Khi Chạy Thật

| Hạng mục đo kiểm thực tế trên Ubuntu 24.04 VM | Kết quả ghi nhận từ `qa_audit_report.json` | Đánh giá vận hành |
| :--- | :--- | :--- |
| **Phông cài sẵn mặc định trên Linux VM (`fc-list`)** | Chỉ có `DejaVu`, `Liberation`, `Noto CJK`, `Unifont` (**0 phông thương hiệu Việt**) | Khẳng định 100% rủi ro vỡ nhận diện nếu triển khai lên VPS mới mà không đóng gói kèm tệp `.ttf`/`.woff2`. |
| **Xử lý chuỗi tổ hợp rời `NFD` → `NFC`** | Gộp tự động chuỗi mẫu từ **`102` điểm mã → `71` ký tự chuẩn** (`nfdToNfcRepairVerified: true`) | Triệt tiêu hoàn toàn nguy cơ văng dấu mũ/dấu nặng khi lấy nội dung từ macOS / Google Docs. |
| **Độ tương phản màu thương hiệu (WCAG 2.1)** | Nền chính vs Chữ trắng: **`17.88 : 1`** (Đạt chuẩn AAA tối đa)<br/>Nền chính vs Cam nhấn `#FF5A1F`: **`6.00 : 1`** (Đạt chuẩn AA) | Đọc sắc nét ngay cả trên màn hình điện thoại giảm độ sáng ngoài trời. |
| **Tốc độ kết xuất & Dung lượng ảnh thực tế** | • `1200x630` OG Banner: **`720.1 ms`** (`164.5 KB`)<br/>• `1200x800` Diagnostic: **`795.6 ms`** (`177.6 KB`)<br/>• `1080x1080` Square: **`955.9 ms`** (`308.4 KB`)<br/>• `1080x1350` Carousel: **`971.3 ms`** (`441.9 KB`) | Trung bình **< 1 giây / ấn phẩm hoàn chỉnh** trên CPU thường, **0 tràn khung (`overflows: []`)**, chi phí API **0 đồng**. |

#### Hai bài học thực chứng đắt giá được kiểm nghiệm trực tiếp trong ca chạy thử:
1. **Cổng kiểm định `brandFontReady` bắt sống lỗi chặn `file://` của `page.set_content()`:** Ở lượt chạy thử đầu tiên, khi truyền đường dẫn `file:///.../BeVietnamPro-Bold.ttf` vào `page.set_content()`, Chromium âm thầm chặn nạp phông cục bộ từ trang `about:blank`. Nhờ có chốt chặn `assert audit["brandFontReady"]`, script lập tức dừng lại và báo lỗi ngay ở dòng kiểm định thay vì xuất ra tấm ảnh lỗi phông như các script thông thường. Sau khi chuyển sang nhúng `data:font/ttf;base64,...`, toàn bộ 4 độ đậm (`400, 600, 700, 800`) đều chuyển sang trạng thái `status: "loaded"` 100%!
2. **Tầng kiểm định thị giác (Vision QA) bắt sống lỗi rớt dòng ký tự `✓` mồ côi:** Trên tấm `blog_og_banner_1200x630.png` ở lần xuất đầu tiên, thẻ kiểm tra bên phải đủ chiều cao nên không hề gây tràn khung kỹ thuật (`overflows: []` — vượt qua Tầng QA 1). Tuy nhiên, khi kiểm tra bằng thị giác đa phương thức (Tầng QA 2), dấu tích xanh `✓` ở dòng `Be Vietnam Pro ✓` bị rớt đơn độc xuống dòng thứ hai. Việc tinh chỉnh `white-space: nowrap` và tỷ lệ cột lưới `1.25fr 0.95fr` đã mang lại bố cục hoàn mỹ trên một dòng thẳng tắp — minh chứng rõ nét vì sao **kiến trúc QA 2 tầng (Code Tất định + Mắt AI Vision) là tiêu chuẩn vàng không thể tách rời**.

---

## PHẦN 7: DỰ TOÁN KINH TẾ HỌC ĐƠN VỊ (UNIT ECONOMICS) & LỘ TRÌNH TRIỂN KHAI 14 NGÀY CHO FOUNDER VIỆT NAM

### 7.1. Bảng Dự Toán Chi Phí Sản Xuất Hàng Tháng (Ngoài Thuê Bao Claude 20x Đã Có Sẵn)

Giả định khối lượng đầu ra tiêu chuẩn của một doanh nghiệp tăng trưởng mạnh tại Việt Nam: **120 ấn phẩm đồ họa tĩnh/tháng** (Carousel, bài đăng vuông, ảnh OG bài viết, PDF Deck) + **30 video ngắn `1080x1920`/tháng** (mỗi video dài 30–45 giây đăng đồng thời lên TikTok, Facebook Reels, Instagram Reels và YouTube Shorts):

| Hạng mục sản xuất | Cấu hình Tiết Kiệm Tối Đa (`Lean Startup`) | Cấu hình Tăng Trưởng Cao (`Scale-Up Studio`) | Chi phí thuê Agency / Nhân sự truyền thống tại VN |
| :--- | :--- | :--- | :--- |
| **120 Ấn phẩm đồ họa tĩnh & PDF Decks** | **\$0 / tháng**<br/>*(Playwright + Takumi + Marp chạy trên VPS/máy sẵn có)* | **\$15 / tháng**<br/>*(Playwright/Takumi + 1 ghế Canva Pro/Teams để nhân sự sửa tay khi cần)* | 12.000.000 – 18.000.000 VNĐ/tháng *(~\$480 – \$720)* |
| **Ảnh nền Clean-Plate & Vector Icon (~150 ảnh/tháng)** | **\$4 – \$7 / tháng**<br/>*(Nano Banana 2.1 + FLUX qua `fal.ai` + Recraft V4)* | **\$15 – \$25 / tháng**<br/>*(Recraft Pro V4 Styles + Flux Pro LoRA riêng cho sản phẩm)* | Gộp trong lương Designer + mua kho ảnh Stock (\$30–\$50) |
| **Giọng đọc Tiếng Việt 48kHz cho 30 Video (~45 phút âm thanh)** | **\$0 / tháng**<br/>*(`VieNeu-TTS v3 Turbo` tự host Docker CPU/GPU nội bộ)* | **\$11 – \$22 / tháng**<br/>*(`VieNeu-TTS` kết hợp `ElevenLabs Creator` `eleven_v4` + `Scribe v3` đa ngôn ngữ)* | 3.000.000 – 6.000.000 VNĐ/tháng thuê thu âm Voice Talent |
| **Cảnh quay AI Hero B-Roll (30–45 clips × 5 giây)** | **\$7 – \$12 / tháng**<br/>*(`Kling 3.0` gói cơ bản hoặc `Veo 3.1 Lite` / `Runway Turbo` theo chiến thuật 80/20)* | **\$25 – \$45 / tháng**<br/>*(`Kling 3.0/4.0` + `Veo 3.1 Fast 1080p` + `Runway Gen-4.5`)* | 15.000.000 – 30.000.000 VNĐ/tháng thuê Video Editor / Quay dựng |
| **Dựng phim tự động & Phụ đề Karaoke (`Remotion`)** | **\$0 / tháng**<br/>*(Miễn phí hợp pháp nếu công ty ≤ 3 nhân sự)* | **Theo bảng giá Remotion Company License**<br/>*(Bắt buộc khi công ty ≥ 4 nhân sự, hoặc dùng FFmpeg/Takumi frame stream)* | — |
| **TỔNG CHI PHÍ CÔNG CỤ MEDIA PHỤ TRỘI** | **Chỉ ~\$11 – \$19 / tháng**<br/>*(~280.000 – 480.000 VNĐ/tháng!)* | **~\$66 – \$107 / tháng**<br/>*(~1.650.000 – 2.700.000 VNĐ/tháng)* | **30.000.000 – 54.000.000+ VNĐ / tháng** |

---

### 7.2. Lộ Trình 14 Ngày Đưa Phòng Thiết Kế & Video Tự Động Vào Vận Hành Thực Tế

* **Ngày 1 – 3 (Khóa Cứng Hạt Nhân Nhận Diện):**
  * Chốt tệp `brand/BRAND_DESIGN_TOKENS.json` (bảng màu đạt tương phản WCAG `>= 4.5:1`, file SVG logo chuẩn, quy định vùng an toàn 4 định dạng).
  * Tải bộ phông thương mại mở hỗ trợ hoàn chỉnh tiếng Việt (`Be Vietnam Pro` hoặc `Plus Jakarta Sans` bản `.ttf`/`.woff2` đầy đủ) đưa vào kho `brand/fonts/` và kiểm tra với chuỗi hoàng yến `Ệ Ữ Ắ Đ Ư Ơ Ẫ Ổ`.
* **Ngày 4 – 6 (Dựng Xưởng Đồ Họa Tĩnh \$0 Với Playwright / Takumi & Marp):**
  * Chuyển đổi mã nguồn mẫu từ `scratch/track5/generate_brand_assets.py` thành 4 khuôn mẫu cố định của công ty: Carousel `1080x1350` (gồm trang bìa, trang nội dung số liệu, trang so sánh, trang CTA cuối), Ảnh vuông `1080x1080`, Ảnh OG `1200x630` và Theme CSS cho `Marp CLI`.
  * Bật cổng kiểm định tự động 2 tầng (`visual_qa_gate.py` + `Claude Vision Critic Subagent`).
* **Ngày 7 – 9 (Kết Nối Nguyên Liệu Sáng Tạo & Giọng Đọc Bản Địa):**
  * Kết nối `Recraft MCP` (khóa 5–10 ảnh mẫu vào `V4 Styles`) và `fal.ai MCP` / `Nano Banana` để sinh ảnh nền sạch không chữ (Clean Plates) kèm trần ngân sách cứng \$2/ngày trong `MEDIA_BUDGET_LEDGER.json`.
  * Dựng container `VieNeu-TTS v3 Turbo` (cổng `http://localhost:8000/v1/audio/speech`), chọn 1 giọng Bắc và 1 giọng Nam đại diện thương hiệu (hoặc thu âm 8 giây giọng sạch của chính Founder với giấy xác nhận nội bộ) kết hợp bộ tạo dấu thời gian từng từ (`faster-whisper` hoặc `ElevenLabs Scribe v3`).
* **Ngày 10 – 12 (Khởi Chạy Dây Chuyền Video Ngắn `Remotion` `1080x1920`):**
  * Khởi tạo `creative/remotion-studio` với `remotion-dev/skills`, khóa cứng Hộp An Toàn TikTok/Reels (`bottom: 400px, right: 148px`) và hiệu ứng phụ đề karaoke `@remotion/captions`.
  * Chạy thử lô sản xuất đầu tiên gồm 3 video ngắn theo công thức **80% Remotion Kinetic + 20% Kling 3.0 / Veo 3.1 Hook B-Roll**.
* **Ngày 13 – 14 (Khớp Nối Với Phòng Nội Dung Track 4 & Đưa Vào Nhịp Tim Hàng Tuần):**
  * Nối hàng đợi `ops/GRAPHIC_ORDERS.md` nhận đơn đặt hàng tự động từ Copywriting Agent, đóng gói toàn bộ ấn phẩm vượt qua 2 tầng QA vào thư mục `ready_for_review/` để Founder chỉ cần **10 phút sáng Thứ Ba hàng tuần duyệt trọn gói cả tuần truyền thông bằng 1 cú nhấp chuột**.

---

## PHỤ LỤC NGUỒN THAM CHIẾU KỸ THUẬT CHÍNH THỨC (CẬP NHẬT THÁNG 11/2026)

1. **Anthropic Claude Design & Artifacts Documentation (04/2026 – 11/2026):** Lộ trình phát hành Claude Design, tích hợp Design Systems cho gói Pro/Max/Ultra, lệnh `/design` trong Claude Code và lịch đóng cổng rời `claude.ai/design` (14/12/2026).
2. **Figma Official Remote MCP (`https://mcp.figma.com/mcp`) & Plugin `figma@claude-plugins-official` (02–11/2026):** Bộ công cụ `get_design_context`, `Code Connect`, `generate_figma_design` (Code-to-Canvas) và `use_figma` (Write-to-Canvas).
3. **Canva Developers Architecture Guide (06/2026):** Phân tầng kiến trúc bảo mật giữa *Canva Dev MCP*, *Canva Remote MCP (`canva@claude-plugins-official`)* và *Canva Connect REST APIs*.
4. **Takumi Rendering Engine (`github.com/kane50613/takumi`, `@takumi-rs/core`, 2026):** Kiến trúc kết xuất trực tiếp JSX/CSS sang PNG/WebP/GIF/PDF bằng Rust + HarfRust không qua trình duyệt.
5. **Remotion v4.0 & Agent Skills (`github.com/remotion-dev/remotion`, `remotion-dev/skills`, `@remotion/captions`, 2026):** Dựng video lập trình hóa bằng React kèm quy định giấy phép thương mại `Remotion License`.
6. **VieNeu-TTS v3 Turbo / Nano & VieNeu MCP (`github.com/pnnbao97/VieNeu-TTS`, Apache 2.0, 2026):** Hệ thống chuyển văn bản thành giọng nói tiếng Việt 48 kHz đa vùng miền Bắc - Trung - Nam, nhân bản giọng tức thì và máy chủ streaming chuẩn OpenAI.
7. **ElevenLabs Official Documentation & Hosted MCP (`elevenlabs.io/docs/overview/models`, `https://api.elevenlabs.io/v1/mcp`, 11/2026):** Đặc tả mô hình `eleven_v4`, `eleven_flash_v2_5`, chuẩn hóa văn bản tiếng Việt và nhận diện dấu thời gian từ vựng bằng `scribe_v3`.
8. **Báo cáo Giá & Giao thức Video AI (10–11/2026):** Đối sánh thông số và chi phí theo giây của *Kling 3.0/4.0*, *Google Veo 3.1 (Gemini API)*, *Runway Gen-4.5 Remote MCP* và thông báo ngừng cung cấp *OpenAI Sora Video API* (24/09/2026).

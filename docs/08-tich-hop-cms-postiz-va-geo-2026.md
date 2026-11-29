# BÁO CÁO KỸ THUẬT & THAM CHIẾU API CHUYÊN SÂU — WAVE 3 (TRACK W3-3): XUẤT BẢN NHÁP AN TOÀN LÊN CMS (`WORDPRESS` & `GHOST`), TỐI ƯU GEO 2026 (`llms.txt` v2.1 + `@graph` JSON-LD) & LÊN LỊCH MẠNG XÃ HỘI CHẾ ĐỘ DRAFT-ONLY VỚI `POSTIZ`

> **Dự án:** Kiến trúc Văn phòng AI Đa Phòng Ban cho Doanh nghiệp Việt Nam trên nền tảng **Claude Ultra (`20x` — `$200/tháng`)**  
> **Hạng mục nghiên cứu:** Wave 3 — Track W3-3 (`CMS Safe-Draft Publishing` + `2026 GEO / AI Search Citation Pipeline` + `Postiz Open-Source Social Draft Calendar`)  
> **Thời điểm kiểm chứng tài liệu:** Tháng 11/2026 — đối chiếu trực tiếp từ đặc tả chính thức của **WordPress REST API (`WP 6.9–7.1`)**, **Ghost Admin API (`v6.0` / `Ghost 6.72+`)**, **Đặc tả `llmstxt.org` `v2.1` (cập nhật 28/11/2026)**, chính sách **Google Search Central hậu cập nhật 07/05/2026**, tài liệu crawler **OpenAI `OAI-SearchBot` / Anthropic `Claude-SearchBot` / Perplexity**, và **Postiz Public API `v1` + MCP (`gitroomhq/postiz-app` `v2.26+`)**.

---

## TÓM TẮT ĐIỀU HÀNH (EXECUTIVE SUMMARY) & PHÁN QUYẾT KIẾN TRÚC

### 1. Nguyên tắc Sống còn: Ranh giới Vật lý giữa "Làn Vàng" (AI Dàn trang) và "Làn Đỏ" (CEO Bấm Xuất bản)

Trong Văn phòng AI Đa Phòng Ban, sai lầm nguy hiểm nhất khi tự động hóa Marketing là trao cho Agent quyền **đăng thẳng bài viết lên Website hoặc phát sóng trực tiếp lên Fanpage / TikTok / LinkedIn của công ty**. Chỉ một ảo giác số liệu giá bán, một câu chữ phạm húy ngành nghề có điều kiện (Y tế, Tài chính, Bất động sản, Giáo dục), hoặc một tham số API gửi nhầm bản tin email cho 20.000 khách hàng cũng đủ gây khủng hoảng truyền thông trong 5 phút.

Ngược lại, nếu bắt nhân sự hoặc CEO phải **copy-paste thủ công** từng đoạn văn bản từ khung chat AI sang WordPress/Ghost, tự tải từng tấm ảnh Carousel `1080×1350px` lên 5 mạng xã hội, tự điền thẻ SEO Meta và tự viết mã JSON-LD thì năng suất của gói Claude 20x bị nghẽn cổ chai ở khâu tay chân cuối cùng.

**Kiến trúc Chuẩn Production năm 2026 giải quyết triệt để mâu thuẫn này bằng mô hình `Safe-Draft Staging` (Đẩy Nháp Hoàn chỉnh 99% — Khóa Cứng Nút Đăng ở Cấp Giao thức):**

```mermaid
flowchart LR
    subgraph YELLOW["🟡 LÀN VÀNG (AI Office Tự động 100%)"]
        W["Content & SEO Agent\n(Chuẩn hóa Tiếng Việt NFC)"]
        D["Creative Studio Agent\n• OG Image 1200×630\n• Carousel PNG 1080×1350 (4:5)"]
        G["GEO Compiler\n• @graph JSON-LD + Visible FAQ\n• Bản nháp .md & kiểm định parity"]
    end

    subgraph GATE["🔒 CHỐT CHẶN KỸ THUẬT (Hard Guardrails)"]
        HOOK["PreToolUse Hook\n(Chặn status!='draft' & type!='draft')"]
        RBAC["Server-Side RBAC & API Gate\n• WP Role: ai_draft_writer (403 nếu publish)\n• Ghost: Cấm ?newsletter= & ép status='draft'\n• Postiz: Ép type='draft' (state='DRAFT')"]
    end

    subgraph STAGING["📋 KHO NHÁP TRỰC QUAN (Staging Ready)"]
        WP_G["WordPress / Ghost Draft\n(Đủ ảnh đại diện, H2/H3, SEO Meta,\nFAQ Accordion & JSON-LD sẵn sàng)"]
        PZ["Lịch Trực quan Postiz\n(5 kênh FB/IG/Threads/TikTok/LinkedIn\ngắn sẵn bộ ảnh 1080×1350 ở trạng thái DRAFT)"]
    end

    subgraph RED["🔴 LÀN ĐỎ (CEO Phê duyệt 1 Chạm)"]
        CEO["CEO / Trưởng phòng kiểm tra\ntrên Điện thoại (Telegram / Lark / UI)"]
        PUB_CMS["Xuất bản CMS + Trigger Webhook\ntự động sinh lại /llms.txt & /llms-full.txt"]
        PUB_SOC["PUT /public/v1/posts/{id}/status\n{\"status\": \"schedule\"} -> Vào hàng đợi QUEUE"]
    end

    W --> HOOK
    D --> HOOK
    G --> HOOK
    HOOK --> RBAC
    RBAC --> WP_G
    RBAC --> PZ
    WP_G --> CEO
    PZ --> CEO
    CEO -->|"1 Click Duyệt"| PUB_CMS
    CEO -->|"1 Click Duyệt"| PUB_SOC
```

### 2. Bảng Tổng hợp Phán quyết Kỹ thuật 2026 cho 4 Trụ cột W3-3

| Trụ cột Kỹ thuật | Phán quyết Triển khai Chuẩn 2026 | Phát hiện Kỹ thuật & Cạm bẫy Ngầm Quan trọng Nhất (Đã kiểm chứng 11/2026) |
| :--- | :--- | :--- |
| **1. WordPress REST API (`WP 6.9+ / 7.1+`)** | Dùng **Application Password** gắn với Role chuyên biệt `ai_draft_writer` (`edit_posts: true`, `upload_files: true`, **`publish_posts: false`**, **`unfiltered_html: false`**) + cài 1 tệp **MU-Plugin 120 dòng**. | **Cạm bẫy "Thành công giả" (`Silent Meta Drop`):** Rank Math (`v1.0.279`) và Yoast SEO (`v28.6`) mặc định **không bật `show_in_rest`** cho `rank_math_title` / `_yoast_wpseo_title`. Gửi JSON vào `/wp-json/wp/v2/posts` vẫn trả `201 Created` nhưng trường SEO trống trơn! Đồng thời `wp_kses_post` sẽ xóa sạch thẻ `<script type="application/ld+json">` trong `content` nếu tài khoản không có quyền `unfiltered_html`. MU-Plugin giải quyết trọn vẹn cả hai. |
| **2. Ghost Admin API (`Ghost v6.x` / `Accept-Version: v6.0`)** | Ký **JWT `HS256` thời hạn 5 phút** từ khóa `id:secret` (bắt buộc giải mã `secret` từ chuỗi **Hex sang mảng byte nhị phân**), upload ảnh qua `/images/upload/`, tạo bài qua `POST /ghost/api/admin/posts/?source=html` với `"status": "draft"` và bơm JSON-LD vào `codeinjection_head`. | **Hai rủi ro chí mạng trên Ghost:** (1) Tuyệt đối chặn tham số query `?newsletter=<slug>` ở tầng Agent để không bao giờ bắn nhầm email hàng loạt cho toàn bộ độc giả; (2) Mọi lệnh sửa bài `PUT /admin/posts/{id}/` bắt buộc phải đọc `GET` trước để truyền đúng chuỗi `updated_at` mới nhất, nếu lệch 1 mili-giây Ghost sẽ ném lỗi `409 UpdateCollisionError`. |
| **3. Tối ưu GEO 2026 (`@graph` JSON-LD + `llms.txt` v2.1 + `llms-full.txt`)** | Triển khai kiến trúc **2 tầng đồng bộ**: (1) Server-Side `@graph` JSON-LD (`BlogPosting` + `FAQPage` + `BreadcrumbList` + `Person` + `Organization` kèm `sameAs`) khớp 100% với HTML `<details>` hiển thị; (2) Bộ sinh tĩnh `/llms.txt` theo chuẩn **`llmstxt.org` v2.1 (28/11/2026)** + `/llms-full.txt` + bản `.md` cho từng bài **chỉ sau khi bài đã `publish`**. | **Sự thật thực nghiệm 2026:** Ngày **07/05/2026**, Google đã gỡ bỏ hoàn toàn hiển thị hộp FAQ rich result trên SERP truyền thống. Kiểm thử live-fetch năm 2026 (Ahrefs DiD & searchVIU) chứng minh khi `ChatGPT-User` / `Perplexity-User` đọc trang trực tiếp, chúng **bỏ qua thẻ `<script>` và chỉ trích xuất HTML hiển thị hoặc tệp Markdown**. Do đó, JSON-LD chỉ nuôi Knowledge Graph (`Googlebot`, `Bingbot`, `OAI-SearchBot`), còn câu trả lời trực tiếp 40–60 từ trên HTML + `/llms.txt` mới quyết định tỷ lệ được trích dẫn trực tiếp! |
| **4. Postiz Social Scheduler (`gitroomhq/postiz-app` `v2.26+`)** | Gọi `POST /public/v1/upload` (`adjust=false` cho ảnh PNG `1080×1350` đã chuẩn kích thước), sau đó gom cả 5 kênh (**Facebook, Instagram, Threads, TikTok, LinkedIn**) vào **1 lệnh `POST /public/v1/posts` duy nhất** với **`"type": "draft"`**. CEO duyệt bằng `PUT /public/v1/posts/{id}/status` (`{"status": "schedule"}`). | **3 phát hiện đắt giá:** (1) Rate limit `90–100 req/giờ` của Postiz tính theo **số lần gọi HTTP `/posts`**, không tính số kênh bên trong mảng `posts[]` $\rightarrow$ gộp 5 kênh vào 1 request tăng thông lượng gấp 5 lần; (2) Với LinkedIn, bật `post_as_images_carousel: true` giúp Postiz **tự đóng gói các ảnh PNG `1080×1350` thành tài liệu PDF vuốt ngang** (Postiz cấm upload trực tiếp file `.pdf`); (3) Header REST API dùng `Authorization: <api-key>` trần (không có `Bearer `), khác với MCP endpoint dùng `Authorization: Bearer <api-key>`. |

---

## PHẦN 1: WORDPRESS REST API — XUẤT BẢN NHÁP AN TOÀN (`status: "draft"`), NẠP ẢNH OG & BƠM SEO META / JSON-LD CHUẨN 2026

### 1.1. Thiết kế Bảo mật Cấp Máy chủ: Tài khoản `ai_draft_writer` & Cơ chế Chặn `403 rest_cannot_publish`

Thay vì cấp Application Password của tài khoản `Administrator` hoặc `Editor` cho AI Agent (vốn cho phép Agent sửa/xóa bài đang lên sóng hoặc tự ý đổi `"status": "publish"`), kiến trúc chuẩn bắt buộc tạo một Role riêng mang tên **`ai_draft_writer`** ngay trong WordPress:

* **Quyền ĐƯỢC CẤP (`true`):**
  * `read`: Đọc thông tin cơ bản.
  * `edit_posts`: Tạo bài viết mới ở trạng thái `draft` hoặc `pending` và sửa bài nháp do chính AI tạo ra.
  * `upload_files`: Tải ảnh đại diện OG (`1200×630`) và ảnh minh họa lên Thư viện Media (`/wp-json/wp/v2/media`).
  * `assign_categories`, `assign_post_tags`: Gắn danh mục và thẻ có sẵn (theo ID số nguyên).
* **Quyền BỊ TƯỚC CỨNG (`false`):**
  * `publish_posts = false`: Nếu Agent bị ảo giác hoặc dính Prompt Injection cố gửi `{"status": "publish"}` hay `{"status": "future"}`, lõi `WP_REST_Posts_Controller::check_assign_terms_permission` và `prepare_item_for_database` của WordPress lập tức chặn đứng ở tầng PHP và trả về mã lỗi **`HTTP 403 Forbidden` (`{"code": "rest_cannot_publish", "message": "Sorry, you are not allowed to publish posts in this post type."}`)**.
  * `edit_others_posts = false`, `edit_published_posts = false`, `delete_published_posts = false`: Agent tuyệt đối không thể đụng vào bất kỳ bài viết nào đã được CEO xuất bản trước đó.
  * `unfiltered_html = false`: Chặn hoàn toàn nguy cơ chèn mã độc `<script>` XSS vào thân bài `content`. (Mã JSON-LD sẽ được đi qua trường meta riêng có bộ kiểm định Schema nghiêm ngặt ở Mục 1.3).

### 1.2. Đặc tả Chính xác HTTP Endpoints, Headers & JSON Schemas của WordPress REST API

#### A. Xác thực (`Application Passwords` — Có sẵn trong lõi WordPress từ 5.6 đến 7.1+)
1. Đăng nhập WordPress bằng tài khoản `ai_bot` (thuộc role `ai_draft_writer`) $\rightarrow$ **Users $\rightarrow$ Profile $\rightarrow$ Application Passwords** $\rightarrow$ Tạo mật khẩu ứng dụng tên `Claude-AI-Office-Drafts` (ví dụ sinh ra chuỗi `xxxx xxxx xxxx xxxx xxxx xxxx`).
2. Ghép chuỗi `ai_bot:xxxx xxxx xxxx xxxx xxxx xxxx` (giữ nguyên khoảng trắng hoặc bỏ khoảng trắng đều hợp lệ, chuẩn nhất là giữ nguyên chuỗi hiển thị) và mã hóa Base64:
   ```text
   Authorization: Basic BASE64(username:application_password)
   ```
   *(Lưu ý: Bắt buộc gọi qua `HTTPS`; WordPress tự động từ chối Application Password trên kết nối `HTTP` không mã hóa trừ môi trường `.local`/`.test`).*

#### B. Bước 1 — Upload Ảnh Đại diện Chuẩn OpenGraph (`1200×630px`, WebP/PNG/JPEG)
WordPress hỗ trợ 2 phương thức tải tệp lên `/wp-json/wp/v2/media`. Trong thực tế vận hành tự động năm 2026, **`multipart/form-data`** vượt trội hơn gửi binary thô vì cho phép truyền luôn `alt_text`, `title`, `caption`, `description` bằng tiếng Việt UTF-8 trong **cùng 1 HTTP request duy nhất** mà không lo lỗi mã hóa ký tự có dấu trên header `Content-Disposition`:

* **Endpoint:** `POST https://congty.vn/wp-json/wp/v2/media`
* **Headers:**
  ```http
  Authorization: Basic <BASE64_CREDENTIALS>
  Accept: application/json
  Content-Type: multipart/form-data; boundary=---AIOfficeBoundary
  ```
* **Form Fields (`multipart/form-data`):**
  * `file`: Binary tệp ảnh (khuyến nghị ảnh OG chuẩn `1200×630px`, định dạng `.webp` hoặc `.png`, dung lượng `< 300 KB`, tên tệp ASCII không dấu chuẩn SEO ví dụ `giai-phap-van-phong-ai-2026-og.webp`).
  * `alt_text`: Văn bản thay thế tiếng Việt chuẩn `NFC` (tốt cho cả Google Images lẫn trình đọc tiếp cận, tối đa 125–250 ký tự).
  * `title`: Tiêu đề tệp media.
  * `caption`: Chú thích ảnh (tùy chọn).
* **Response (`HTTP 201 Created` — Trích xuất các trường quan trọng):**
  ```json
  {
    "id": 4829,
    "date_gmt": "2026-11-29T18:30:00",
    "slug": "giai-phap-van-phong-ai-2026-og",
    "status": "inherit",
    "type": "attachment",
    "alt_text": "Sơ đồ kiến trúc Văn phòng AI đa phòng ban cho doanh nghiệp Việt Nam năm 2026",
    "media_type": "image",
    "mime_type": "image/webp",
    "source_url": "https://congty.vn/wp-content/uploads/2026/11/giai-phap-van-phong-ai-2026-og.webp",
    "media_details": {
      "width": 1200,
      "height": 630
    }
  }
  ```
  $\rightarrow$ Lưu lại số nguyên **`id` (`4829`)** để gắn vào `featured_media` và chuỗi **`source_url`** để chèn vào trường `"image"` của khối JSON-LD `@graph`.

#### C. Bước 2 — Tra cứu ID Danh mục (`categories`) & Thẻ (`tags`)
WordPress REST API **không chấp nhận chuỗi tên danh mục** trong payload tạo bài mà bắt buộc truyền mảng số nguyên `int[]`:
* `GET https://congty.vn/wp-json/wp/v2/categories?search=chuyen-doi-so&per_page=20`
* `GET https://congty.vn/wp-json/wp/v2/tags?search=ai-office&per_page=20`

#### D. Bước 3 — Tạo Bài viết Nháp Hoàn chỉnh (`POST /wp-json/wp/v2/posts`)
> **Lưu ý về Định dạng Nội dung Gutenberg:** WordPress **không tự chuyển đổi Markdown sang HTML**. Để biên tập viên hoặc CEO mở bài nháp trong trình soạn thảo Gutenberg thấy từng khối văn bản, tiêu đề, bảng biểu và hộp FAQ tách bạch đẹp mắt (không bị gom thành 1 khối Classic duy nhất), Agent nên bọc HTML chuẩn trong các comment serialize của Gutenberg (`<!-- wp:heading -->`, `<!-- wp:paragraph -->`, `<!-- wp:table -->`, `<!-- wp:details -->`).

* **Endpoint:** `POST https://congty.vn/wp-json/wp/v2/posts`
* **Headers:**
  ```http
  Authorization: Basic <BASE64_CREDENTIALS>
  Content-Type: application/json; charset=utf-8
  Accept: application/json
  ```
* **Exact Request Payload JSON Schema (Ép cứng `status: "draft"`):**
  ```json
  {
    "title": "Hướng dẫn Xây dựng Văn phòng AI Đa Phòng Ban cho SME Việt Nam (2026)",
    "slug": "xay-dung-van-phong-ai-da-phong-ban-sme-viet-nam-2026",
    "status": "draft",
    "excerpt": "Bản thiết kế thực chiến giúp doanh nghiệp 10–100 nhân sự tại Việt Nam triển khai đội ngũ AI Marketing, Sales và Vận hành với cơ chế phê duyệt Làn Đỏ an toàn tuyệt đối.",
    "featured_media": 4829,
    "categories": [12, 34],
    "tags": [105, 208],
    "comment_status": "open",
    "ping_status": "closed",
    "content": "<!-- wp:paragraph -->\n<p><strong>Văn phòng AI đa phòng ban (Multi-Department AI Office)</strong> là mô hình tổ chức trong đó các tác nhân AI chuyên trách Marketing, Kinh doanh và Vận hành phối hợp trên một bộ nhớ chung, tự động hoàn thành 95% bản nháp và chuyển quyền phê duyệt xuất bản cuối cùng (Làn Đỏ) cho CEO.</p>\n<!-- /wp:paragraph -->\n\n<!-- wp:heading {\"level\":2} -->\n<h2 class=\"wp-block-heading\">Câu hỏi thường gặp (FAQ)</h2>\n<!-- /wp:heading -->\n\n<!-- wp:html -->\n<section class=\"ai-geo-faq\" aria-label=\"Câu hỏi thường gặp\">\n  <details open>\n    <summary><h3>Chi phí vận hành Văn phòng AI đa phòng ban năm 2026 là bao nhiêu?</h3></summary>\n    <p>Với gói thuê bao Claude Ultra (200 USD/tháng) kết hợp máy chủ VPS Ubuntu 16GB RAM (khoảng 500.000 VNĐ/tháng) và công cụ mã nguồn mở Postiz tự host, tổng chi phí hạ tầng cố định dao động từ 5,5 đến 6,5 triệu VNĐ/tháng cho toàn bộ công ty.</p>\n  </details>\n</section>\n<!-- /wp:html -->",
    "meta": {
      "rank_math_title": "Xây dựng Văn phòng AI Đa Phòng Ban cho SME Việt Nam (2026)",
      "rank_math_description": "Hướng dẫn kiến trúc, chi phí và quy trình phê duyệt Làn Đỏ khi triển khai Văn phòng AI đa phòng ban cho doanh nghiệp Việt Nam năm 2026.",
      "rank_math_focus_keyword": "văn phòng ai đa phòng ban, ai office việt nam",
      "_yoast_wpseo_title": "Xây dựng Văn phòng AI Đa Phòng Ban cho SME Việt Nam (2026)",
      "_yoast_wpseo_metadesc": "Hướng dẫn kiến trúc, chi phí và quy trình phê duyệt Làn Đỏ khi triển khai Văn phòng AI đa phòng ban cho doanh nghiệp Việt Nam năm 2026.",
      "_yoast_wpseo_focuskw": "văn phòng ai đa phòng ban",
      "_ai_office_geo_jsonld": "{\"@context\":\"https://schema.org\",\"@graph\":[...]}",
      "_ai_office_clean_markdown": "# Hướng dẫn Xây dựng Văn phòng AI Đa Phòng Ban..."
    }
  }
  ```

---

### 1.3. Giải quyết Triệt để "Bẫy Thành công Giả" của Rank Math / Yoast SEO & Bơm JSON-LD An toàn bằng MU-Plugin 120 Dòng

Kiểm toán thực tế các plugin SEO phổ biến nhất trên WordPress tính đến tháng 10–11/2026 (`Rank Math v1.0.279` với hơn 4 triệu site và `Yoast SEO v28.6` với hơn 10 triệu site) cho thấy:
1. Cả hai plugin **không mở quyền ghi trực tiếp qua `/wp-json/wp/v2/posts` (`meta`)** đối với các khóa tiêu đề/mô tả (`rank_math_title`, `rank_math_description`, `_yoast_wpseo_title`, `_yoast_wpseo_metadesc`). Đặc biệt, các khóa của Yoast bắt đầu bằng dấu gạch dưới `_`, bị WordPress xếp vào nhóm **Protected Meta** (`is_protected_meta() === true`). Nếu không đăng ký tường minh `auth_callback` trong `register_post_meta()`, WordPress REST API sẽ **âm thầm lờ đi các trường này mà vẫn trả `201 Created`**!
2. Nếu chèn `<script type="application/ld+json">` vào thẳng `content`, hàm lọc `wp_kses_post()` sẽ xóa mất thẻ `<script>` đối với tài khoản không có quyền `unfiltered_html`.

**Giải pháp Chuẩn Kiến trúc:** Thả duy nhất 1 tệp **Must-Use Plugin** vào `wp-content/mu-plugins/ai-office-safe-draft-geo.php`. Tệp này tự động kích hoạt vĩnh viễn (không thể bị tắt nhầm trong giao diện Admin) và thực hiện 5 nhiệm vụ:
1. Khởi tạo role `ai_draft_writer` khóa cứng quyền `publish_posts = false`.
2. Đăng ký `show_in_rest => true` kèm `auth_callback` chuẩn cho cả Rank Math, Yoast SEO, trường JSON-LD `_ai_office_geo_jsonld` và trường bản sạch Markdown `_ai_office_clean_markdown`.
3. **Kiểm định An ninh JSON-LD (`sanitize_geo_jsonld`):** Giải mã chuỗi JSON gửi lên, xác minh `@context` là `https://schema.org`, từ chối nếu chứa chuỗi đóng thẻ `</script` (chống thoát ngữ cảnh HTML/XSS), rồi mới chuẩn hóa lại bằng `wp_json_encode(..., JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)`.
4. Tự động in thẻ `<script type="application/ld+json">` vào `<head>` (`wp_head`) khi bài viết được hiển thị.
5. Tự động gắn HTTP Header `Link: <.../md>; rel="alternate"; type="text/markdown", </llms.txt>; rel="describedby"` và phục vụ bản Markdown sạch chuẩn `llmstxt.org` `v2.1` ngay khi bài viết đã được CEO duyệt sang trạng thái `publish`!

```php
<?php
/**
 * Plugin Name: AI Office Safe-Draft, SEO Meta & GEO v2.1 Bridge
 * Description: Khóa quyền Safe-Draft cho AI Agent, mở REST Meta cho RankMath/Yoast, bơm JSON-LD chống XSS và phục vụ .md / Link header chuẩn llmstxt.org v2.1.
 * Version: 2026.11.1
 * Location: wp-content/mu-plugins/ai-office-safe-draft-geo.php
 */

declare(strict_types=1);

if (!defined('ABSPATH')) {
    exit;
}

// 1. Khởi tạo Role chuyên biệt chỉ được tạo/sửa bài nháp, CẤM xuất bản
add_action('init', static function (): void {
    if (!get_role('ai_draft_writer')) {
        add_role('ai_draft_writer', 'AI Office Draft Writer (Safe-Draft Only)', [
            'read'                   => true,
            'edit_posts'             => true,
            'delete_posts'           => true,
            'upload_files'           => true,
            'assign_categories'      => true,
            'assign_post_tags'       => true,
            // CÁC CHỐT CHẶN BẮT BUỘC BẰNG FALSE:
            'publish_posts'          => false,
            'edit_published_posts'   => false,
            'delete_published_posts' => false,
            'edit_others_posts'      => false,
            'delete_others_posts'    => false,
            'unfiltered_html'        => false,
        ]);
    }
});

// 2. Chốt chặn kép ở tầng REST Pre-Insert: nếu tài khoản là ai_draft_writer, ép cứng status = 'draft'
add_filter('rest_pre_insert_post', static function (stdClass $prepared_post, WP_REST_Request $request): stdClass {
    $user = wp_get_current_user();
    if ($user && in_array('ai_draft_writer', (array) $user->roles, true)) {
        $prepared_post->post_status = 'draft';
    }
    return $prepared_post;
}, 10, 2);

// 3. Hàm kiểm định JSON-LD nghiêm ngặt chống XSS & sai lệch Schema.org
function ai_office_sanitize_jsonld($value): string {
    if (!is_string($value) || trim($value) === '') {
        return '';
    }
    $decoded = json_decode($value, true);
    if (!is_array($decoded)) {
        return '';
    }
    $ctx = $decoded['@context'] ?? '';
    if (!is_string($ctx) || !str_starts_with($ctx, 'https://schema.org')) {
        return '';
    }
    // Mã hóa lại an toàn: JSON_HEX_TAG biến mọi dấu < và > thành \u003C / \u003E,
    // triệt tiêu 100% khả năng chèn </script><script>alert(1)</script>
    $safe = wp_json_encode($decoded, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG);
    return is_string($safe) ? $safe : '';
}

// 4. Mở quyền đọc/ghi qua REST API cho SEO Meta (Rank Math + Yoast) & GEO Meta
add_action('rest_api_init', static function (): void {
    $auth_cb = static fn($allowed, $meta_key, $post_id): bool => current_user_can('edit_post', (int) $post_id);

    $text_meta_keys = [
        'rank_math_title',
        'rank_math_description',
        'rank_math_focus_keyword',
        'rank_math_canonical_url',
        '_yoast_wpseo_title',
        '_yoast_wpseo_metadesc',
        '_yoast_wpseo_focuskw',
        '_yoast_wpseo_canonical',
    ];

    foreach ($text_meta_keys as $key) {
        register_post_meta('post', $key, [
            'show_in_rest'      => true,
            'single'            => true,
            'type'              => 'string',
            'sanitize_callback' => 'sanitize_text_field',
            'auth_callback'     => $auth_cb,
        ]);
    }

    register_post_meta('post', '_ai_office_geo_jsonld', [
        'show_in_rest'      => true,
        'single'            => true,
        'type'              => 'string',
        'sanitize_callback' => 'ai_office_sanitize_jsonld',
        'auth_callback'     => $auth_cb,
    ]);

    register_post_meta('post', '_ai_office_clean_markdown', [
        'show_in_rest'      => true,
        'single'            => true,
        'type'              => 'string',
        'sanitize_callback' => static fn($val): string => is_string($val) ? wp_kses_post($val) : '',
        'auth_callback'     => $auth_cb,
    ]);
});

// 5. Bơm Server-Side JSON-LD vào <head> và quảng bá HTTP Link Header chuẩn llmstxt.org v2.1
add_action('wp_head', static function (): void {
    if (!is_singular('post')) {
        return;
    }
    $post_id = get_queried_object_id();
    $jsonld  = get_post_meta($post_id, '_ai_office_geo_jsonld', true);
    if (is_string($jsonld) && $jsonld !== '') {
        echo "\n<script type=\"application/ld+json\">" . $jsonld . "</script>\n";
    }
    if (get_post_status($post_id) === 'publish') {
        $md_url = esc_url(trailingslashit(get_permalink($post_id)) . 'index.md');
        $llms_url = esc_url(home_url('/llms.txt'));
        echo '<link rel="alternate" type="text/markdown" href="' . $md_url . '" />' . "\n";
        echo '<link rel="describedby" href="' . $llms_url . '" />' . "\n";
    }
}, 5);

add_action('send_headers', static function (): void {
    if (is_singular('post') && get_post_status(get_queried_object_id()) === 'publish') {
        $md_url   = trailingslashit(get_permalink(get_queried_object_id())) . 'index.md';
        $llms_url = home_url('/llms.txt');
        header(sprintf('Link: <%s>; rel="alternate"; type="text/markdown", <%s>; rel="describedby"', esc_url_raw($md_url), esc_url_raw($llms_url)), false);
    }
});
```

---

## PHẦN 2: GHOST ADMIN API (`v6.0` / `Ghost 6.72+`) — TẠO BÀI NHÁP AN TOÀN, UPLOAD ẢNH & BƠM JSON-LD VÀO `codeinjection_head`

Đối với các doanh nghiệp công nghệ, SaaS, quỹ đầu tư, giáo dục hoặc thương hiệu cá nhân của Founder tại Việt Nam chuộng tốc độ Node.js siêu nhẹ và tích hợp sẵn Newsletter, **Ghost `v6.x`** (phiên bản `v6.41–v6.72+` tính đến tháng 11/2026, chạy trên Node.js 22/24 LTS + MySQL 8.4) cung cấp một Admin API cực kỳ sạch sẽ — không cần cài bất kỳ plugin bên thứ ba nào để điền SEO Meta hay tiêm JSON-LD từng bài.

### 2.1. Quy trình Ký JWT `HS256` Chính xác cho Ghost Admin API (`Authorization: Ghost <token>`)

Trong Ghost Admin, vào **Settings $\rightarrow$ Integrations $\rightarrow$ Add custom integration** (đặt tên `AI Office Safe-Draft Publisher`). Ghost cấp một chuỗi **Admin API Key** có dạng `<id>:<secret>`, ví dụ:
`6749a1b2c3d4e5f601234567:89abcdef0123456789abcdef0123456789abcdef0123456789abcdef01234567`

> **[!WARNING] Lỗi phổ biến số 1 khi gọi Ghost Admin API (`Invalid token: signature verification failed`):**  
> Phần `<secret>` dài 64 ký tự phía sau dấu `:` là một chuỗi **Hexadecimal**, KHÔNG PHẢI chuỗi UTF-8 thông thường! Trước khi đưa vào thuật toán ký HMAC-SHA256, bạn **bắt buộc phải giải mã Hex sang mảng 32 byte nhị phân** (`bytes.fromhex(secret)` trong Python hoặc `Buffer.from(secret, 'hex')` trong Node.js). Thời hạn `exp` của token tối đa là **5 phút (`iat + 300`)** tính bằng giây Unix epoch (không phải mili-giây!).

* **JWT Header:**
  ```json
  {
    "alg": "HS256",
    "typ": "JWT",
    "kid": "6749a1b2c3d4e5f601234567"
  }
  ```
* **JWT Payload:**
  ```json
  {
    "iat": 1795977600,
    "exp": 1795977900,
    "aud": "/admin/"
  }
  ```
* **HTTP Request Headers chuẩn cho Ghost 6.x (11/2026):**
  ```http
  Authorization: Ghost <SIGNED_JWT_TOKEN>
  Accept-Version: v6.0
  Content-Type: application/json; charset=utf-8
  ```
  *(Nếu hệ thống khách hàng vẫn chạy Ghost 5.x cũ, chỉ cần đổi `Accept-Version: v5.0` — cấu trúc payload bài viết hoàn toàn tương thích).*

### 2.2. Upload Ảnh OG & Ảnh Minh họa lên Ghost (`POST /ghost/api/admin/images/upload/`)

Ghost lưu nội dung bài viết dưới định dạng cây JSON **Lexical** (hoặc chuyển đổi từ HTML). Ghost **không tự tải ảnh từ máy cục bộ** và khuyến nghị mạnh không trỏ link ảnh sang kho tạm bên ngoài. Luồng chuẩn là upload từng tấm ảnh lên Ghost trước để nhận URL CDN vĩnh viễn:

* **Endpoint:** `POST https://{admin_domain}/ghost/api/admin/images/upload/`  
  *(Lưu ý: Trên Ghost(Pro), `{admin_domain}` luôn là tên miền quản trị dạng `ten-site.ghost.io`, không phải tên miền đọc bài công khai nếu dùng custom domain/subdirectory!)*
* **Headers:**
  ```http
  Authorization: Ghost <SIGNED_JWT_TOKEN>
  Accept-Version: v6.0
  ```
  *(Khi dùng `requests` trong Python hoặc `FormData` trong JS, để thư viện tự sinh `Content-Type: multipart/form-data; boundary=...`).*
* **Multipart Fields:**
  * `file`: Tệp ảnh định dạng `WEBP`, `PNG`, `JPEG`, `GIF` hoặc `SVG`.
  * `purpose`: `"image"` (mặc định; các giá trị khác là `"profile_image"` và `"icon"` bắt buộc ảnh vuông 1:1).
  * `ref`: Định danh tham chiếu cục bộ (ví dụ `"og-hero-van-phong-ai.webp"`) — Ghost trả nguyên chuỗi `ref` này trong response để Agent dễ dàng tìm và thay thế đường dẫn ảnh trong HTML.
* **Response (`HTTP 201 Created`):**
  ```json
  {
    "images": [
      {
        "url": "https://congty.vn/content/images/2026/11/og-hero-van-phong-ai.webp",
        "ref": "og-hero-van-phong-ai.webp"
      }
    ]
  }
  ```

### 2.3. Đẩy Bài viết Nháp Đầy đủ SEO Meta + `codeinjection_head` JSON-LD (`POST /ghost/api/admin/posts/?source=html`)

Điểm ăn tiền tuyệt đối của Ghost đối với GEO 2026 là mỗi bài viết đều có sẵn trường **`codeinjection_head`** (tối đa `65.535` ký tự) — cho phép tiêm nguyên khối `<script type="application/ld+json">` vào thẳng `<head>` của riêng bài đó khi xuất bản mà không cần đụng vào giao diện Handlebars!

Đồng thời, khi truyền `?source=html`, bộ chuyển đổi HTML $\rightarrow$ Lexical của Ghost là phép biến đổi có thể làm rơi các thẻ phức tạp như `<details><summary>` (FAQ Accordion) hoặc bảng dữ liệu tùy biến. **Mẹo kỹ thuật chuẩn từ tài liệu Ghost:** bọc các khối HTML nâng cao trong cặp comment **`<!--kg-card-begin: html--> ... <!--kg-card-end: html-->`** để Ghost giữ nguyên vẹn 100% mã HTML dưới dạng một thẻ HTML Card không suy hao (lossless)!

* **Endpoint:** `POST https://{admin_domain}/ghost/api/admin/posts/?source=html`
* **Exact Request Payload JSON Schema (Ép cứng `"status": "draft"` và CẤM truyền `?newsletter=`):**
  ```json
  {
    "posts": [
      {
        "title": "Hướng dẫn Xây dựng Văn phòng AI Đa Phòng Ban cho SME Việt Nam (2026)",
        "slug": "xay-dung-van-phong-ai-da-phong-ban-sme-viet-nam-2026",
        "status": "draft",
        "visibility": "public",
        "featured": false,
        "feature_image": "https://congty.vn/content/images/2026/11/og-hero-van-phong-ai.webp",
        "feature_image_alt": "Kiến trúc Văn phòng AI đa phòng ban với chốt chặn phê duyệt Làn Đỏ",
        "feature_image_caption": "Mô hình phối hợp giữa nhân sự AI và CEO tại doanh nghiệp Việt Nam (2026)",
        "custom_excerpt": "Bản thiết kế thực chiến giúp doanh nghiệp 10–100 nhân sự triển khai đội ngũ AI Marketing, Sales và Vận hành với cơ chế phê duyệt Làn Đỏ an toàn tuyệt đối.",
        "tags": [
          {"name": "Chuyển đổi số AI"},
          {"name": "Quản trị Doanh nghiệp"},
          {"name": "#ai-draft-review"}
        ],
        "meta_title": "Xây dựng Văn phòng AI Đa Phòng Ban cho SME Việt Nam (2026)",
        "meta_description": "Kiến trúc thực chiến, bảng tính chi phí và quy trình phê duyệt Làn Đỏ khi triển khai Văn phòng AI đa phòng ban cho doanh nghiệp Việt Nam.",
        "og_title": "Xây dựng Văn phòng AI Đa Phòng Ban cho SME Việt Nam (2026)",
        "og_description": "Tự động hóa 95% khâu nháp nội dung SEO & đa kênh mạng xã hội mà vẫn giữ quyền bấm nút xuất bản cuối cùng trong tay CEO.",
        "og_image": "https://congty.vn/content/images/2026/11/og-hero-van-phong-ai.webp",
        "twitter_title": "Xây dựng Văn phòng AI Đa Phòng Ban cho SME Việt Nam (2026)",
        "twitter_description": "Kiến trúc thực chiến triển khai Văn phòng AI trên Claude 20x cho doanh nghiệp Việt.",
        "twitter_image": "https://congty.vn/content/images/2026/11/og-hero-van-phong-ai.webp",
        "canonical_url": null,
        "codeinjection_head": "<script type=\"application/ld+json\">{\"@context\":\"https://schema.org\",\"@graph\":[...]}</script>",
        "html": "<p><strong>Văn phòng AI đa phòng ban</strong> giúp doanh nghiệp chuẩn hóa quy trình sản xuất nội dung và chăm sóc khách hàng trên một bộ nhớ hợp nhất.</p><h2>Câu hỏi thường gặp (FAQ)</h2><!--kg-card-begin: html--><section class=\"ai-geo-faq\"><details open><summary><h3>Chi phí vận hành Văn phòng AI đa phòng ban năm 2026 là bao nhiêu?</h3></summary><p>Tổng chi phí hạ tầng cố định dao động từ 5,5 đến 6,5 triệu VNĐ/tháng bao gồm thuê bao Claude Ultra, máy chủ VPS 16GB RAM và hệ thống lịch đăng bài mã nguồn mở Postiz.</p></details></section><!--kg-card-end: html-->"
      }
    ]
  }
  ```
  *(Mẹo vận hành Ghost: Thẻ bắt đầu bằng dấu `#` như `"#ai-draft-review"` là **Internal Tag** của Ghost — hiển thị rõ ràng trong bộ lọc Admin cho CEO kiểm duyệt nhưng hoàn toàn ẩn đối với người đọc ngoài trang công khai!).*

### 2.4. Ba Chốt chặn Kỹ thuật Bắt buộc khi Tích hợp Ghost Admin API

1. **Khóa cứng Rủi ro Gửi nhầm Email Hàng loạt (`Newsletter Blast Guardrail`):**  
   Trong Ghost Admin API, nếu một request `PUT /admin/posts/{id}/?newsletter=default-newsletter` chuyển `status` sang `"published"` hoặc `"scheduled"`, Ghost sẽ **lập tức phát hành bản tin email tới toàn bộ danh sách hội viên** (`email_segment=all` mặc định)! Do đó, client của Agent phải:
   * Chỉ được phép gọi `POST` / `PUT` với `"status": "draft"`.
   * Kiểm tra URL query string bằng regex: nếu xuất hiện khóa `newsletter` hoặc `email_segment` hay trường `"email_only": true`, ném ngoại lệ `SecurityViolationError` ngay lập tức trước khi mở socket mạng.
2. **Khóa Chống Ghi đè `updated_at` (`409 UpdateCollisionError`):**  
   Khi CEO nhắn trên Telegram *"Sửa lại đoạn mở đầu bài nháp vừa tạo giúp anh"*, Agent gọi `PUT /ghost/api/admin/posts/{id}/?source=html&save_revision=true`. Ghost **bắt buộc** trong body phải có chính xác giá trị `updated_at` hiện hành của bài viết trên server:
   ```python
   # Luôn GET phiên bản mới nhất trước khi PUT để lấy đúng mili-giây updated_at
   current = ghost_get(f"/posts/{post_id}/")["posts"][0]
   update_payload = {
       "posts": [{
           "html": revised_html,
           "status": "draft",  # Luôn giữ nguyên ở draft!
           "updated_at": current["updated_at"],
       }]
   }
   ```
   Thêm `?save_revision=true` trên URL giúp Ghost lưu lại lịch sử phiên bản để CEO có thể so sánh hoặc khôi phục bản nháp trước đó trong Ghost Editor.
3. **Giới hạn độ dài cột Database của Ghost (Tránh lỗi `422 ValidationError`):**  
   * `title`: tối đa `255` ký tự; `meta_title`, `og_title`, `twitter_title`: tối đa `300` ký tự (nhưng nên cắt ở `60` ký tự để không bị cụt trên SERP).
   * `custom_excerpt`: tối đa `300` ký tự! *(Rất nhiều Agent bị lỗi `422 ValidationError: Value in [posts.custom_excerpt] exceeds maximum length of 300 characters` khi nhồi đoạn tóm tắt dài 400 ký tự tiếng Việt vào trường này — bắt buộc kiểm tra `len(nfc_excerpt) <= 295` trước khi gửi!).*
   * `feature_image_alt`: tối đa `125` ký tự! *(Quá 125 ký tự Ghost trả lỗi `422` ngay lập tức!).*
   * `meta_description`, `og_description`, `twitter_description`: tối đa `500` ký tự (tối ưu SEO ở `140–155` ký tự).

---

## PHẦN 3: KIẾN TRÚC GEO (GENERATIVE ENGINE OPTIMIZATION) 2026 — BỘ SINH `@graph` JSON-LD, `/llms.txt` (`v2.1`), `/llms-full.txt` & CẤU HÌNH AI CRAWLER

### 3.1. Giải phẫu Cơ chế Trích dẫn của Google AI Overviews & ChatGPT Search Năm 2026 (Không Ảo tưởng, Đúng Thực chứng)

Để thiết kế bộ xuất bản tự động hiệu quả thực sự vào cuối năm 2026, kỹ sư cần nắm vững **3 cột mốc kỹ thuật đã thay đổi hoàn toàn cuộc chơi trong năm 2025–2026**:

1. **Ngày 07/05/2026 — Google gỡ bỏ hoàn toàn hiển thị FAQ Rich Results trên SERP truyền thống:**  
   Sau khi thu hẹp xuống nhóm website chính phủ và y tế từ năm 2023, ngày `07/05/2026` Google chính thức xóa bỏ hoàn toàn khung sổ xuống FAQ trên trang kết quả tìm kiếm truyền thống (Search Console ngừng báo cáo từ `06/2026`, API đóng vào `08/2026`). Tuy nhiên, tài liệu Google Search Central xác nhận bạn **không cần gỡ mã `FAQPage`** vì nó không gây hại và vẫn giúp bộ phân tích cú pháp hiểu cấu trúc Hỏi–Đáp không nhập nhằng.
2. **Nghiên cứu Thực nghiệm Ahrefs DiD (05/2026) & Kiểm thử `searchVIU` Live-Fetch:**  
   * Khi các trình thu thập lập chỉ mục nền (**`Googlebot`**, **`Bingbot`**, **`OAI-SearchBot`**) quét trang, chúng đọc JSON-LD trong HTML tĩnh (Server-Side Rendered) để xây dựng **Đồ thị Thực thể (Entity Knowledge Graph)** — xác định rõ công ty này là ai (`Organization` + `sameAs`), tác giả có chuyên môn gì (`Person` + `jobTitle` + `sameAs`), bài viết cập nhật lần cuối khi nào (`dateModified`). Đại diện Microsoft Bing (Fabrice Canel) cũng xác nhận Schema.org giúp LLM của hệ sinh thái Copilot/ChatGPT hiểu cấu trúc thực thể.
   * **NHƯNG** khi người dùng đặt câu hỏi trực tiếp và các trình đọc thời gian thực (**`ChatGPT-User`**, **`Perplexity-User`**, **`Claude-User`**) mở trang web của bạn để trích dẫn câu trả lời, kiểm thử `searchVIU` chứng minh **chúng loại bỏ toàn bộ thẻ `<script>` (bao gồm cả JSON-LD) và không chạy JavaScript (GTM)**! Chúng chỉ trích xuất **văn bản HTML hiển thị rõ ràng** hoặc tìm đọc **tệp Markdown sạch (`/llms.txt`, `page.md`)**!
3. **Ra mắt Đặc tả `llmstxt.org` `v2.0` (08/2026) & `v2.1` (28/11/2026) của Jeremy Howard:**  
   Tính đến tháng 11/2026, OpenAI, Anthropic và Google Gemini đều xuất bản `/llms.txt` cho tài liệu của chính họ, và Chrome Lighthouse đã đưa kiểm tra `llms.txt` vào bộ kiểm toán Agentic Browsing. Bản **`v2.1` (cập nhật 28/11/2026)** bổ sung 3 chuẩn quan trọng cho hệ thống tự động:
   * Dòng khai báo độc lập **`Base URL: https://tenmien.vn/`** ngay dưới khối trích dẫn `>` để giải quyết đường dẫn tương đối chính xác tuyệt đối.
   * Cơ chế tự khám phá (**Discoverability**) qua thẻ `<link>` hoặc HTTP Response Header chuẩn RFC:
     ```http
     Link: </bai-viet/index.md>; rel="alternate"; type="text/markdown", </llms.txt>; rel="describedby"
     ```
   * Chấp nhận cả hai quy ước URL cho bản Markdown sạch của từng trang: nối thêm `.md` (`page.html.md` / `index.md`) hoặc thay đuôi bằng `.md` (`bai-viet.md`). Mục `## Optional` vẫn được giữ làm quy ước cho tài liệu phụ nhưng không còn mang ngữ nghĩa cắt gọt cơ học bắt buộc như v1.

$\Rightarrow$ **Kết luận Kiến trúc Bắt buộc cho AI Office 2026:** Mọi bài viết do Agent biên soạn phải đi qua một **Bộ biên dịch GEO Kép (`Dual-Layer GEO Compiler`)**: vừa sinh khối **`@graph` JSON-LD** render phía máy chủ (nuôi Knowledge Graph), vừa sinh **khối HTML `<section class="ai-geo-faq">` khớp từng chữ 1:1** kèm đoạn **Answer Capsule 40–60 từ ngay dưới mỗi thẻ `<h2>`/`<h3>`** (nuôi `ChatGPT-User` & Google AI Overviews), đồng thời sau khi CEO bấm duyệt xuất bản thì tự động cập nhật **`/llms.txt` + `/llms-full.txt` + `/slug.md`**!

---

### 3.2. Mẫu Chuẩn `@graph` JSON-LD 2026 cho Bài viết Doanh nghiệp Việt Nam (`BlogPosting` + `FAQPage` + `BreadcrumbList` + `Person` + `Organization`)

Sử dụng mảng `@graph` trong **duy nhất một thẻ `<script type="application/ld+json">`** liên kết các thực thể bằng `@id` là chuẩn sạch nhất năm 2026, tránh trùng lặp thực thể và đạt chuẩn nghiêm ngặt trên `validator.schema.org`:

```json
{
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": "https://congty.vn/#organization",
      "name": "Công ty Cổ phần Công nghệ AI Việt",
      "url": "https://congty.vn/",
      "logo": {
        "@type": "ImageObject",
        "@id": "https://congty.vn/#logo",
        "url": "https://congty.vn/assets/logo-square-512.png",
        "width": 512,
        "height": 512
      },
      "sameAs": [
        "https://www.linkedin.com/company/cong-nghe-ai-viet",
        "https://www.facebook.com/congngheaiviet",
        "https://zalo.me/congngheaiviet",
        "https://github.com/congngheaiviet"
      ]
    },
    {
      "@type": "Person",
      "@id": "https://congty.vn/tac-gia/nguyen-minh-quan/#person",
      "name": "Nguyễn Minh Quân",
      "jobTitle": "Giám đốc Giải pháp AI & Tự động hóa Doanh nghiệp",
      "url": "https://congty.vn/tac-gia/nguyen-minh-quan/",
      "worksFor": {
        "@id": "https://congty.vn/#organization"
      },
      "sameAs": [
        "https://www.linkedin.com/in/nguyen-minh-quan-ai"
      ]
    },
    {
      "@type": "WebPage",
      "@id": "https://congty.vn/blog/xay-dung-van-phong-ai-da-phong-ban-sme-viet-nam-2026/#webpage",
      "url": "https://congty.vn/blog/xay-dung-van-phong-ai-da-phong-ban-sme-viet-nam-2026/",
      "name": "Hướng dẫn Xây dựng Văn phòng AI Đa Phòng Ban cho SME Việt Nam (2026)",
      "inLanguage": "vi-VN",
      "isPartOf": {
        "@type": "WebSite",
        "@id": "https://congty.vn/#website",
        "url": "https://congty.vn/",
        "name": "Công nghệ AI Việt",
        "publisher": {
          "@id": "https://congty.vn/#organization"
        }
      },
      "breadcrumb": {
        "@id": "https://congty.vn/blog/xay-dung-van-phong-ai-da-phong-ban-sme-viet-nam-2026/#breadcrumb"
      }
    },
    {
      "@type": "BreadcrumbList",
      "@id": "https://congty.vn/blog/xay-dung-van-phong-ai-da-phong-ban-sme-viet-nam-2026/#breadcrumb",
      "itemListElement": [
        {
          "@type": "ListItem",
          "position": 1,
          "name": "Trang chủ",
          "item": "https://congty.vn/"
        },
        {
          "@type": "ListItem",
          "position": 2,
          "name": "Kiến thức AI Doanh nghiệp",
          "item": "https://congty.vn/blog/"
        },
        {
          "@type": "ListItem",
          "position": 3,
          "name": "Hướng dẫn Xây dựng Văn phòng AI Đa Phòng Ban cho SME Việt Nam (2026)",
          "item": "https://congty.vn/blog/xay-dung-van-phong-ai-da-phong-ban-sme-viet-nam-2026/"
        }
      ]
    },
    {
      "@type": "BlogPosting",
      "@id": "https://congty.vn/blog/xay-dung-van-phong-ai-da-phong-ban-sme-viet-nam-2026/#article",
      "mainEntityOfPage": {
        "@id": "https://congty.vn/blog/xay-dung-van-phong-ai-da-phong-ban-sme-viet-nam-2026/#webpage"
      },
      "headline": "Hướng dẫn Xây dựng Văn phòng AI Đa Phòng Ban cho SME Việt Nam (2026)",
      "description": "Bản thiết kế thực chiến giúp doanh nghiệp 10–100 nhân sự tại Việt Nam triển khai đội ngũ AI Marketing, Sales và Vận hành với cơ chế phê duyệt Làn Đỏ an toàn tuyệt đối.",
      "image": [
        {
          "@type": "ImageObject",
          "url": "https://congty.vn/wp-content/uploads/2026/11/giai-phap-van-phong-ai-2026-og.webp",
          "width": 1200,
          "height": 630
        }
      ],
      "datePublished": "2026-11-29T09:00:00+07:00",
      "dateModified": "2026-11-29T09:00:00+07:00",
      "inLanguage": "vi-VN",
      "author": {
        "@id": "https://congty.vn/tac-gia/nguyen-minh-quan/#person"
      },
      "publisher": {
        "@id": "https://congty.vn/#organization"
      }
    },
    {
      "@type": "FAQPage",
      "@id": "https://congty.vn/blog/xay-dung-van-phong-ai-da-phong-ban-sme-viet-nam-2026/#faq",
      "isPartOf": {
        "@id": "https://congty.vn/blog/xay-dung-van-phong-ai-da-phong-ban-sme-viet-nam-2026/#webpage"
      },
      "mainEntity": [
        {
          "@type": "Question",
          "name": "Chi phí vận hành Văn phòng AI đa phòng ban năm 2026 là bao nhiêu?",
          "acceptedAnswer": {
            "@type": "Answer",
            "text": "Với gói thuê bao Claude Ultra (200 USD/tháng) kết hợp máy chủ VPS Ubuntu 16GB RAM (khoảng 500.000 VNĐ/tháng) và công cụ mã nguồn mở Postiz tự host, tổng chi phí hạ tầng cố định dao động từ 5,5 đến 6,5 triệu VNĐ/tháng cho toàn bộ công ty."
          }
        },
        {
          "@type": "Question",
          "name": "Làm sao ngăn AI tự ý đăng nội dung sai lệch lên Website hoặc Fanpage công ty?",
          "acceptedAnswer": {
            "@type": "Answer",
            "text": "Hệ thống khóa cứng quyền ở cả tầng Claude PreToolUse Hook lẫn tầng máy chủ CMS/Postiz, ép mọi bài viết vào trạng thái Nháp (status: draft / type: draft). Bài chỉ được xuất bản sau khi CEO bấm nút phê duyệt Làn Đỏ trên điện thoại."
          }
        }
      ]
    }
  ]
}
```

> **[!IMPORTANT] 4 Luật Bất khả Xâm phạm khi Sinh JSON-LD Tự động bằng AI:**
> 1. **Đối xứng Nội dung Hiển thị 100% (`Visible Content Parity`):** Từng chữ trong `Question.name` và `Answer.text` của `FAQPage` **bắt buộc phải xuất hiện nguyên văn trong HTML hiển thị cho người đọc** (được phép nằm trong thẻ `<details>` đóng/mở bằng click, miễn có sẵn trong DOM tĩnh). Vi phạm luật này sẽ khiến trang bị phạt lỗi *Structured Data Spam*.
> 2. **Chỉ có tối đa 1 thực thể `FAQPage` trên mỗi URL** và tuyệt đối không copy-paste cùng một bộ câu hỏi FAQ lặp lại trên hàng chục bài blog khác nhau.
> 3. **Cấm giả mạo `dateModified`:** Chỉ cập nhật `dateModified` khi nội dung bài viết thực sự có chỉnh sửa có ý nghĩa; việc chạy cronjob nâng ngày mỗi sáng mà không đổi nội dung đã bị Google xếp vào mẫu spam có tài liệu cảnh báo chính thức.
> 4. **Chuẩn hóa Unicode Tiếng Việt `NFC` + `ensure_ascii=False`:** Tuyệt đối không để chuỗi JSON-LD bị biến thành rừng mã thoát `\u1ec7\u0302` vừa tốn gấp 4 lần dung lượng HTML vừa dễ gây lỗi ghép dấu tổ hợp (`NFD`) khi parser đọc.

---

### 3.3. Bộ Sinh Tĩnh `/llms.txt` (Chuẩn `v2.1` — 28/11/2026) & `/llms-full.txt` Kèm Chốt chặn Chống Rò rỉ Bài Nháp

Theo đúng đặc tả `llmstxt.org` `v2.1`, tệp `/llms.txt` phải tuân thủ **thứ tự cú pháp cố định** để vừa thân thiện với LLM vừa đọc được bằng parser cổ điển (regex/AST):
1. `H1` duy nhất đầu tệp (`# Tên Thương hiệu / Website`) — **phần bắt buộc duy nhất**.
2. Khối trích dẫn `>` chứa bản tóm tắt 1–3 câu về lĩnh vực, đối tượng khách hàng và giá trị cốt lõi.
3. Dòng độc lập `Base URL: https://congty.vn/` (tính năng mới của `v2.1` giúp mọi đường dẫn tương đối bên dưới được giải quyết chuẩn xác).
4. Các đoạn hướng dẫn ngắn hoặc tiêu đề cấp 3 (`###`) giải thích ngữ cảnh cho Agent (lưu ý: `H1` và `H2` là từ khóa cấu trúc được bảo lưu, **không dùng `H2` trong phần mở đầu**!).
5. Các phân mục `H2` (`## Sản phẩm & Báo giá`, `## Kiến thức Chuyên sâu`, `## Câu hỏi Thường gặp`, `## Optional`), bên dưới mỗi `H2` là một câu mô tả tùy chọn và danh sách liên kết Markdown theo mẫu chính xác `- [Tiêu đề trang](duong-dan.md): Tóm tắt 1 câu thông tin có trong trang`.

Dưới đây là mã nguồn Python Production hoàn chỉnh (`cms_geo_safe_publisher.py`) kết hợp:
* Trình biên dịch song song **HTML hiển thị + `@graph` JSON-LD** có kiểm định đối xứng (`assert_visible_faq_parity`),
* Client đẩy nháp an toàn lên cả **WordPress** và **Ghost v6.0**,
* Và trình biên dịch tĩnh **`/llms.txt` (v2.1) + `/llms-full.txt` + kho tệp `.md`** có **bộ lọc cứng `status == "publish"`** (chặn tuyệt đối bài `draft`/`private`/`future` lọt vào `llms.txt`!):

```python
#!/usr/bin/env python3
"""
cms_geo_safe_publisher.py
Bộ công cụ Production cho Văn phòng AI (Wave 3 - W3-3):
1. Chuẩn hóa Tiếng Việt NFC + Biên dịch song song HTML FAQ & Schema.org @graph JSON-LD (kiểm định parity 1:1)
2. Đẩy bài NHÁP an toàn lên WordPress REST API (/wp/v2/media + /wp/v2/posts, ép cứng status='draft')
3. Đẩy bài NHÁP an toàn lên Ghost Admin API v6.0 (JWT HS256 hex-secret, khóa cứng cấm newsletter, ép status='draft')
4. Tự động xuất /llms.txt (chuẩn llmstxt.org v2.1 - 28/11/2026), /llms-full.txt & các tệp .md CHỈ từ bài đã PUBLISH.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import html
import json
import mimetypes
import os
import time
import unicodedata
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any
from urllib.parse import urlencode, urlparse

import requests


def nfc(text: str) -> str:
    """Chuẩn hóa mọi chuỗi Tiếng Việt về Unicode dựng sẵn NFC."""
    return unicodedata.normalize("NFC", text.strip())


@dataclass(frozen=True)
class FAQItem:
    question: str
    answer: str


@dataclass
class ArticleDraftSpec:
    title: str
    slug: str
    excerpt: str
    body_html: str
    clean_markdown: str
    canonical_site_url: str          # VD: "https://congty.vn"
    article_path: str                # VD: "/blog/xay-dung-van-phong-ai-2026/"
    author_name: str
    author_url: str
    author_job_title: str
    author_same_as: list[str]
    org_name: str
    org_logo_url: str
    org_same_as: list[str]
    seo_title: str
    seo_description: str
    focus_keyword: str
    og_image_local_path: Path
    og_image_alt: str
    faqs: list[FAQItem] = field(default_factory=list)
    wp_category_ids: list[int] = field(default_factory=list)
    wp_tag_ids: list[int] = field(default_factory=list)
    ghost_tags: list[str] = field(default_factory=lambda: ["#ai-draft-review"])
    published_iso: str = "2026-11-29T09:00:00+07:00"


# ============================================================================
# 1. TRÌNH BIÊN DỊCH DUAL-LAYER GEO (VISIBLE HTML FAQ + @graph JSON-LD)
# ============================================================================

def compile_dual_layer_geo(
    spec: ArticleDraftSpec,
    uploaded_og_url: str,
    for_ghost_lexical: bool = False,
) -> tuple[str, str]:
    """
    Trả về bộ đôi (full_html_with_visible_faq, compact_jsonld_string).
    Đảm bảo 100% câu hỏi & câu trả lời trong JSON-LD có mặt nguyên văn trong HTML hiển thị.
    """
    base = spec.canonical_site_url.rstrip("/")
    page_url = f"{base}/{spec.article_path.strip('/')}/"
    body = nfc(spec.body_html)

    faq_html_parts: list[str] = []
    faq_entities: list[dict[str, Any]] = []

    if spec.faqs:
        faq_html_parts.append('<h2>Câu hỏi thường gặp (FAQ)</h2>')
        if for_ghost_lexical:
            faq_html_parts.append("<!--kg-card-begin: html-->")
        faq_html_parts.append('<section class="ai-geo-faq" aria-label="Câu hỏi thường gặp">')

        for idx, item in enumerate(spec.faqs):
            q_clean = nfc(item.question)
            a_clean = nfc(item.answer)
            open_attr = " open" if idx == 0 else ""
            faq_html_parts.append(
                f"  <details{open_attr}>\n"
                f"    <summary><h3>{html.escape(q_clean)}</h3></summary>\n"
                f"    <p>{html.escape(a_clean)}</p>\n"
                f"  </details>"
            )
            faq_entities.append({
                "@type": "Question",
                "name": q_clean,
                "acceptedAnswer": {
                    "@type": "Answer",
                    "text": a_clean,
                },
            })

        faq_html_parts.append("</section>")
        if for_ghost_lexical:
            faq_html_parts.append("<!--kg-card-end: html-->")

    final_html = body + ("\n\n" + "\n".join(faq_html_parts) if faq_html_parts else "")

    graph: list[dict[str, Any]] = [
        {
            "@type": "Organization",
            "@id": f"{base}/#organization",
            "name": nfc(spec.org_name),
            "url": f"{base}/",
            "logo": {
                "@type": "ImageObject",
                "url": uploaded_og_url or spec.org_logo_url,
            },
            "sameAs": spec.org_same_as,
        },
        {
            "@type": "Person",
            "@id": f"{spec.author_url.rstrip('/')}/#person",
            "name": nfc(spec.author_name),
            "jobTitle": nfc(spec.author_job_title),
            "url": spec.author_url,
            "worksFor": {"@id": f"{base}/#organization"},
            "sameAs": spec.author_same_as,
        },
        {
            "@type": "BreadcrumbList",
            "@id": f"{page_url}#breadcrumb",
            "itemListElement": [
                {"@type": "ListItem", "position": 1, "name": "Trang chủ", "item": f"{base}/"},
                {"@type": "ListItem", "position": 2, "name": nfc(spec.title), "item": page_url},
            ],
        },
        {
            "@type": "BlogPosting",
            "@id": f"{page_url}#article",
            "mainEntityOfPage": {"@type": "WebPage", "@id": f"{page_url}#webpage", "url": page_url},
            "headline": nfc(spec.title)[:110],
            "description": nfc(spec.seo_description),
            "image": [{"@type": "ImageObject", "url": uploaded_og_url, "width": 1200, "height": 630}],
            "datePublished": spec.published_iso,
            "dateModified": spec.published_iso,
            "inLanguage": "vi-VN",
            "author": {"@id": f"{spec.author_url.rstrip('/')}/#person"},
            "publisher": {"@id": f"{base}/#organization"},
        },
    ]

    if faq_entities:
        graph.append({
            "@type": "FAQPage",
            "@id": f"{page_url}#faq",
            "mainEntity": faq_entities,
        })

    schema_doc = {"@context": "https://schema.org", "@graph": graph}

    # KIỂM ĐỊNH PARITY BẮT BUỘC: Mọi câu hỏi/trả lời trong JSON-LD phải nằm trong HTML hiển thị
    unescaped_html = html.unescape(final_html)
    for entity in faq_entities:
        if entity["name"] not in unescaped_html or entity["acceptedAnswer"]["text"] not in unescaped_html:
            raise ValueError(f"Vi phạm Visible FAQ Parity trên câu hỏi: {entity['name']}")

    # Chống thoát thẻ </script> tuyệt đối
    jsonld_str = json.dumps(schema_doc, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    return final_html, jsonld_str


# ============================================================================
# 2. WORDPRESS SAFE-DRAFT CLIENT (Ép cứng status="draft")
# ============================================================================

class WordPressSafeDraftClient:
    def __init__(self, site_url: str, username: str, app_password: str, timeout: int = 30) -> None:
        parsed = urlparse(site_url)
        if parsed.scheme != "https" and not parsed.hostname.endswith((".local", ".test")):
            raise ValueError("WordPress Application Password bắt buộc dùng HTTPS!")
        self.api_base = f"{site_url.rstrip('/')}/wp-json/wp/v2"
        token = base64.b64encode(f"{username}:{app_password}".encode("utf-8")).decode("ascii")
        self.headers = {"Authorization": f"Basic {token}", "Accept": "application/json"}
        self.timeout = timeout

    def upload_og_media(self, file_path: Path, alt_text: str, title: str) -> tuple[int, str]:
        mime_type = mimetypes.guess_type(file_path.name)[0] or "image/webp"
        with file_path.open("rb") as fh:
            resp = requests.post(
                f"{self.api_base}/media",
                headers=self.headers,
                files={"file": (file_path.name, fh, mime_type)},
                data={"alt_text": nfc(alt_text)[:200], "title": nfc(title)[:150]},
                timeout=self.timeout,
            )
        resp.raise_for_status()
        data = resp.json()
        return int(data["id"]), str(data["source_url"])

    def push_safe_draft(self, spec: ArticleDraftSpec) -> dict[str, Any]:
        media_id, og_url = self.upload_og_media(spec.og_image_local_path, spec.og_image_alt, spec.title)
        full_html, jsonld_str = compile_dual_layer_geo(spec, uploaded_og_url=og_url, for_ghost_lexical=False)

        payload: dict[str, Any] = {
            "title": nfc(spec.title),
            "slug": spec.slug,
            "status": "draft",  # HARD GUARDRAIL: Không nhận tham số status từ bên ngoài!
            "excerpt": nfc(spec.excerpt),
            "content": full_html,
            "featured_media": media_id,
            "categories": spec.wp_category_ids,
            "tags": spec.wp_tag_ids,
            "meta": {
                "rank_math_title": nfc(spec.seo_title)[:60],
                "rank_math_description": nfc(spec.seo_description)[:155],
                "rank_math_focus_keyword": nfc(spec.focus_keyword),
                "_yoast_wpseo_title": nfc(spec.seo_title)[:60],
                "_yoast_wpseo_metadesc": nfc(spec.seo_description)[:155],
                "_yoast_wpseo_focuskw": nfc(spec.focus_keyword),
                "_ai_office_geo_jsonld": jsonld_str,
                "_ai_office_clean_markdown": nfc(spec.clean_markdown),
            },
        }
        assert payload["status"] == "draft", "Fatal Guardrail: WordPress status must be 'draft'"
        resp = requests.post(
            f"{self.api_base}/posts",
            headers={**self.headers, "Content-Type": "application/json; charset=utf-8"},
            data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
            timeout=self.timeout,
        )
        resp.raise_for_status()
        post = resp.json()
        return {
            "cms": "wordpress",
            "post_id": post["id"],
            "status": post["status"],
            "preview_link": post.get("link"),
            "editor_url": f"{self.api_base.split('/wp-json')[0]}/wp-admin/post.php?post={post['id']}&action=edit",
        }


# ============================================================================
# 3. GHOST v6.0 SAFE-DRAFT CLIENT (JWT HS256 + Cấm Newsletter + Collision Lock)
# ============================================================================

class GhostSafeDraftClient:
    def __init__(self, admin_url: str, admin_api_key: str, api_version: str = "v6.0", timeout: int = 30) -> None:
        if ":" not in admin_api_key:
            raise ValueError("Ghost Admin API Key phải có định dạng '<id>:<hex_secret>'")
        self.admin_base = f"{admin_url.rstrip('/')}/ghost/api/admin"
        self.key_id, self.hex_secret = admin_api_key.split(":", 1)
        self.secret_bytes = bytes.fromhex(self.hex_secret)  # BẮT BUỘC giải mã từ Hex!
        self.api_version = api_version
        self.timeout = timeout

    def _mint_jwt(self) -> str:
        iat = int(time.time())
        header = {"alg": "HS256", "typ": "JWT", "kid": self.key_id}
        payload = {"iat": iat, "exp": iat + 300, "aud": "/admin/"}
        b64u = lambda b: base64.urlsafe_b64encode(b).rstrip(b"=").decode("ascii")
        h_b64 = b64u(json.dumps(header, separators=(",", ":")).encode("utf-8"))
        p_b64 = b64u(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
        sig = hmac.new(self.secret_bytes, f"{h_b64}.{p_b64}".encode("ascii"), hashlib.sha256).digest()
        return f"{h_b64}.{p_b64}.{b64u(sig)}"

    def _headers(self, json_body: bool = True) -> dict[str, str]:
        hdrs = {
            "Authorization": f"Ghost {self._mint_jwt()}",
            "Accept-Version": self.api_version,
        }
        if json_body:
            hdrs["Content-Type"] = "application/json; charset=utf-8"
        return hdrs

    def upload_image(self, file_path: Path) -> str:
        mime_type = mimetypes.guess_type(file_path.name)[0] or "image/webp"
        with file_path.open("rb") as fh:
            resp = requests.post(
                f"{self.admin_base}/images/upload/",
                headers=self._headers(json_body=False),
                files={"file": (file_path.name, fh, mime_type)},
                data={"purpose": "image", "ref": file_path.name},
                timeout=self.timeout,
            )
        resp.raise_for_status()
        return str(resp.json()["images"][0]["url"])

    def push_safe_draft(self, spec: ArticleDraftSpec) -> dict[str, Any]:
        og_url = self.upload_image(spec.og_image_local_path)
        full_html, jsonld_str = compile_dual_layer_geo(spec, uploaded_og_url=og_url, for_ghost_lexical=True)
        head_script = f'<script type="application/ld+json">{jsonld_str}</script>'

        # Guardrail kiểm tra giới hạn cột DB của Ghost 6.x để không bị 422 ValidationError
        safe_excerpt = nfc(spec.excerpt)[:295]
        safe_alt = nfc(spec.og_image_alt)[:120]

        query_params = {"source": "html"}
        # HARD GUARDRAIL: Cấm tuyệt đối tham số newsletter / email_segment
        assert "newsletter" not in query_params and "email_segment" not in query_params

        body = {
            "posts": [
                {
                    "title": nfc(spec.title)[:250],
                    "slug": spec.slug,
                    "status": "draft",  # HARD GUARDRAIL
                    "email_only": False,
                    "feature_image": og_url,
                    "feature_image_alt": safe_alt,
                    "custom_excerpt": safe_excerpt,
                    "tags": [{"name": nfc(t)} for t in spec.ghost_tags],
                    "meta_title": nfc(spec.seo_title)[:60],
                    "meta_description": nfc(spec.seo_description)[:155],
                    "og_title": nfc(spec.seo_title)[:60],
                    "og_description": nfc(spec.seo_description)[:155],
                    "og_image": og_url,
                    "twitter_title": nfc(spec.seo_title)[:60],
                    "twitter_description": nfc(spec.seo_description)[:155],
                    "twitter_image": og_url,
                    "codeinjection_head": head_script,
                    "html": full_html,
                }
            ]
        }
        url = f"{self.admin_base}/posts/?{urlencode(query_params)}"
        resp = requests.post(url, headers=self._headers(), data=json.dumps(body, ensure_ascii=False).encode("utf-8"), timeout=self.timeout)
        resp.raise_for_status()
        post = resp.json()["posts"][0]
        return {
            "cms": "ghost",
            "post_id": post["id"],
            "uuid": post["uuid"],
            "status": post["status"],
            "updated_at": post["updated_at"],
            "editor_url": f"{self.admin_base.split('/ghost/api')[0]}/ghost/#/editor/post/{post['id']}",
        }


# ============================================================================
# 4. BỘ SINH TĨNH /llms.txt (v2.1 - 28/11/2026) & /llms-full.txt CHỐNG RÒ RỈ DRAFT
# ============================================================================

@dataclass
class PublishedDocEntry:
    section: str          # VD: "Sản phẩm & Giải pháp", "Kiến thức Chuyên sâu", "Optional"
    title: str
    relative_md_path: str # VD: "blog/xay-dung-van-phong-ai-2026.md"
    summary: str          # Mô tả 1 câu không chứa dấu xuống dòng
    full_markdown: str
    status: str           # PHẢI LÀ "publish" hoặc "published" mới được xuất!


def build_llms_txt_bundle(
    output_webroot: Path,
    brand_title: str,
    brand_summary: str,
    base_url: str,
    agent_guidance_lines: list[str],
    entries: list[PublishedDocEntry],
) -> dict[str, Path]:
    """
    Sinh đồng bộ:
      - {output_webroot}/llms.txt       (Tuân thủ nghiêm ngặt llmstxt.org v2.1 - 28/11/2026)
      - {output_webroot}/llms-full.txt  (Gộp toàn văn Markdown sạch cho hệ thống RAG nạp 1 lần)
      - {output_webroot}/{relative_md_path} (Tệp .md đối ứng cho từng trang công khai)
    CHỐT CHẶN AN NINH: Tự động loại bỏ mọi bản ghi có status khác 'publish'/'published'!
    """
    approved = [e for e in entries if e.status in ("publish", "published")]
    clean_base = base_url.rstrip("/") + "/"

    # 1. Khởi tạo phần đầu /llms.txt theo đúng thứ tự bắt buộc của v2.1:
    #    H1 -> Blockquote -> Base URL: -> Guidance (không dùng H1/H2!) -> H2 Sections
    llms_lines: list[str] = [
        f"# {nfc(brand_title)}",
        "",
        f"> {nfc(brand_summary)}",
        "",
        f"Base URL: {clean_base}",
        "",
    ]
    if agent_guidance_lines:
        llms_lines.append("### Hướng dẫn tra cứu dành cho AI Agent")
        for line in agent_guidance_lines:
            llms_lines.append(f"- {nfc(line)}")
        llms_lines.append("")

    # Gom nhóm theo Section, đảm bảo mục "Optional" luôn nằm cuối cùng
    grouped: dict[str, list[PublishedDocEntry]] = {}
    for item in approved:
        grouped.setdefault(nfc(item.section), []).append(item)

    ordered_sections = [s for s in grouped if s != "Optional"] + (["Optional"] if "Optional" in grouped else [])

    full_txt_blocks: list[str] = [
        f"# {nfc(brand_title)} — Toàn văn Tri thức Công khai (llms-full.txt)",
        f"> Nguồn gốc chuẩn: {clean_base}llms.txt",
        "",
    ]

    for sec in ordered_sections:
        llms_lines.append(f"## {sec}")
        llms_lines.append("")
        for doc in grouped[sec]:
            rel_path = doc.relative_md_path.lstrip("/")
            one_line_desc = " ".join(nfc(doc.summary).splitlines())
            llms_lines.append(f"- [{nfc(doc.title)}]({rel_path}): {one_line_desc}")

            # Ghi tệp .md đối ứng ra webroot (ghi nguyên tử qua tệp .tmp)
            md_target = output_webroot / rel_path
            md_target.parent.mkdir(parents=True, exist_ok=True)
            tmp_md = md_target.with_suffix(".md.tmp")
            tmp_md.write_text(nfc(doc.full_markdown) + "\n", encoding="utf-8")
            os.replace(tmp_md, md_target)

            full_txt_blocks.extend([
                "---",
                f"## {nfc(doc.title)}",
                f"URL: {clean_base}{rel_path[:-3] if rel_path.endswith('.md') else rel_path}",
                f"Markdown: {clean_base}{rel_path}",
                "",
                nfc(doc.full_markdown),
                "",
            ])
        llms_lines.append("")

    llms_path = output_webroot / "llms.txt"
    llms_full_path = output_webroot / "llms-full.txt"
    output_webroot.mkdir(parents=True, exist_ok=True)

    for target, content in ((llms_path, "\n".join(llms_lines).rstrip() + "\n"), (llms_full_path, "\n".join(full_txt_blocks).rstrip() + "\n")):
        tmp = target.with_suffix(".txt.tmp")
        tmp.write_text(content, encoding="utf-8")
        os.replace(tmp, target)

    return {"llms_txt": llms_path, "llms_full_txt": llms_full_path}
```

---

### 3.4. Cấu hình `robots.txt` & Tường lửa Cloudflare Chuẩn Tháng 11/2026: Mở Cửa cho AI Search, Kiểm soát AI Training

Sai lầm phổ biến nhất của quản trị viên website năm 2026 là bật nút *"Block AI Bots"* một chạm trên CDN/WAF hoặc chặn nhầm toàn bộ họ bot OpenAI/Anthropic trong `robots.txt`, khiến thương hiệu **biến mất hoàn toàn khỏi câu trả lời của ChatGPT Search và Claude Search** dù bài viết và JSON-LD chuẩn đến đâu!

> **[!CAUTION] Cảnh báo Thay đổi Mặc định của Cloudflare (Từ 15/09/2026) & Tín hiệu IETF Mới (30/10/2026):**
> 1. Từ **15/09/2026**, cấu hình mặc định của Cloudflare đối với các tên miền mới sẽ chặn nhóm bot phân loại là *Training* hoặc *Agent* trên các trang có quảng cáo, và nhiều preset bảo mật chặn luôn cả **User-Triggered Fetchers** (`ChatGPT-User`, `Perplexity-User`). Bạn **phải kiểm tra mục `Security -> Bots / AI Crawl Control` trên Cloudflare** và đảm bảo mã phản hồi HTTP trong access log đối với `OAI-SearchBot`, `ChatGPT-User`, `Claude-SearchBot`, `PerplexityBot` là **`200 OK`** (không phải `403` hay trang thử thách Turnstile!).
> 2. Ngày **30/10/2026**, Google, OpenAI, Microsoft và Anthropic đã công bố lộ trình hỗ trợ tín hiệu chung `__usage_ai-training` (dự thảo IETF `draft-kelley-aipref-training-preference-signal-00`), tách bạch hoàn toàn quyền **huấn luyện mô hình tương lai** khỏi quyền **hiển thị trích dẫn tìm kiếm trực tiếp**.

**Mẫu `/robots.txt` Chuẩn 2026 cho Website Doanh nghiệp Việt Nam muốn Tối đa hóa Trích dẫn trên AI Overviews, ChatGPT Search, Claude & Perplexity (nhưng bảo vệ tài nguyên huấn luyện nếu cần):**

```ini
# ===================================================================
# robots.txt Chuẩn GEO 2026 cho Doanh nghiệp Thương mại / B2B / SaaS
# Phân tách rõ: AI SEARCH & CITATION BOTS (ALLOW) vs TRAINING BOTS
# ===================================================================

# 1. NHÓM BẮT BUỘC MỞ (Nuôi Google AI Overviews, Bing Copilot, ChatGPT Search, Claude & Perplexity)
User-agent: Googlebot
Allow: /
Disallow: /wp-admin/

User-agent: Bingbot
Allow: /

User-agent: OAI-SearchBot
Allow: /

User-agent: ChatGPT-User
Allow: /

User-agent: Claude-SearchBot
Allow: /

User-agent: Claude-User
Allow: /

User-agent: PerplexityBot
Allow: /

User-agent: Perplexity-User
Allow: /

User-agent: Applebot
Allow: /

# 2. NHÓM HUẤN LUYỆN MÔ HÌNH (TÙY CHỌN CHIẾN LƯỢC CỦA CEO):
# - Nếu bạn bán khóa học/báo cáo trả phí: đổi thành Disallow: / để cấm train nhưng KHÔNG mất trích dẫn Search!
# - Nếu bạn làm dịch vụ B2B/Thương hiệu muốn mô hình thế hệ sau nhớ tên thương hiệu mình: giữ Allow: /
User-agent: GPTBot
Allow: /

User-agent: ClaudeBot
Allow: /

# Lưu ý: Google-Extended điều khiển Gemini training & Gemini Apps grounding, KHÔNG ảnh hưởng Google AI Overviews!
User-agent: Google-Extended
Allow: /

User-agent: Applebot-Extended
Allow: /

# Chặn vĩnh viễn không cho bot quét thư mục xem trước nháp hoặc API nội bộ
User-agent: *
Disallow: /wp-admin/
Disallow: /ghost/
Disallow: /*?preview=true
Disallow: /*?p=*

Sitemap: https://congty.vn/sitemap_index.xml
# Gợi ý khám phá dành cho các trình đọc tài liệu AI: https://congty.vn/llms.txt
```

---

## PHẦN 4: LÊN LỊCH MẠNG XÃ HỘI MÃ NGUỒN MỞ CHẾ ĐỘ DRAFT-ONLY VỚI `POSTIZ` (`gitroomhq/postiz-app` `v2.26+`)

### 4.1. Tại sao `Postiz` là Mảnh ghép Hoàn hảo cho Lịch Nội dung Đa Kênh của Văn phòng AI Việt Nam (2026)?

Thay vì tự xây dựng và xin xét duyệt từng ứng dụng OAuth đắt đỏ, rườm rà với Meta App Review, TikTok Developer Portal và LinkedIn Marketing Developer Platform bên trong mã nguồn riêng của Agent, **`Postiz` (`gitroomhq/postiz-app`, Apache-2.0 / Open-Source, phiên bản `v2.26+` tháng 11/2026)** đóng vai trò là **Lịch Xuất bản Trực quan & Trình điều phối OAuth Đa Kênh** cho hơn 32 nền tảng mạng xã hội:

1. **Tự chủ Dữ liệu & Chi phí Cố định `0 USD` bản quyền khi Self-Host:** Image Docker chính thức `ghcr.io/gitroomhq/postiz-app` ánh xạ cổng `4007` cục bộ, đi kèm giao diện Lịch Tuần/Tháng cực đẹp, quản lý nhiều thương hiệu con qua `Client Groups (Customers)`, và **mở khóa toàn bộ tính năng mà không bị giới hạn gói thuê bao**. (Nếu CEO không muốn tự đăng ký Developer App của Meta/TikTok/LinkedIn, có thể dùng **Postiz Cloud** nơi toàn bộ OAuth App đã được duyệt sẵn).
2. **Hỗ trợ Native trạng thái `"type": "draft"` trên toàn bộ 32+ kênh:** Bài viết đẩy qua API xuất hiện ngay lập tức trên ô giờ vàng của Lịch Postiz kèm đầy đủ ảnh Carousel `1080×1350`, chữ viết, bình luận đầu tiên (`first comment`) và thẻ kênh, nhưng ở trạng thái **`DRAFT` (tuyệt đối chưa kích hoạt tiến trình hẹn giờ phát sóng)**.
3. **Tái sử dụng 1 Bộ Ảnh `1080×1350px` (4:5) cho cả 5 Kênh Chủ lực tại Việt Nam:** Từ cập nhật lưới dọc của Instagram/Facebook/TikTok Photo Mode năm 2025–2026 đến tính năng **tự động đóng gói chuỗi ảnh PNG thành tệp PDF vuốt ngang trên LinkedIn (`post_as_images_carousel: true`)** của Postiz, Phòng Thiết kế AI chỉ cần xuất **1 bộ slide PNG `1080×1350px` duy nhất** là hiển thị tối ưu diện tích màn hình điện thoại trên cả **Facebook Page, Instagram, Threads, TikTok và LinkedIn**!

---

### 4.2. Bảng Tham chiếu Toàn diện Endpoints, Base URL, Xác thực & Giới hạn Tải của Postiz Public API (`v1`)

#### A. Base URL theo Môi trường Triển khai

| Môi trường Triển khai | Base URL của Public REST API | Base URL của MCP Server (Cho Claude Code) |
| :--- | :--- | :--- |
| **Postiz Cloud** | `https://api.postiz.com/public/v1` | `https://mcp.postiz.com/mcp` *(hoặc `/mcp/<api-key>`)* |
| **Self-Hosted (Docker + Domain HTTPS)** | `https://social.congty.vn/api/public/v1` | `https://social.congty.vn/api/mcp` *(yêu cầu Nginx bật `chunked_transfer_encoding on;`)* |
| **Self-Hosted Nội bộ (Cùng VPS với AI Office)** | `http://127.0.0.1:4007/api/public/v1` | `http://127.0.0.1:4007/api/mcp` |

#### B. Quy tắc Xác thực & Khác biệt Ngầm Giữa REST API và MCP (Rất dễ nhầm!)

Lấy khóa API tại giao diện Postiz: **Settings $\rightarrow$ Developers $\rightarrow$ Public API**.

> **[!WARNING] Khác biệt Cú pháp Header `Authorization` giữa REST API và MCP:**
> * **Trên Public REST API (`/public/v1/*`):** Truyền **trực tiếp chuỗi API Key trần** (hoặc OAuth2 token bắt đầu bằng `pos_`), **KHÔNG CÓ tiền tố `Bearer `**:
>   ```http
>   Authorization: <your-postiz-api-key>
>   ```
> * **Trên MCP Endpoint (`/mcp`):** Bắt buộc **CÓ tiền tố `Bearer `** (hoặc nhúng key vào đuôi URL `/mcp/<your-postiz-api-key>`):
>   ```http
>   Authorization: Bearer <your-postiz-api-key>
>   ```

#### C. Danh mục Đầy đủ các Endpoints Phục vụ Luồng Safe-Draft & Duyệt Đỏ

| Nhóm | Phương thức & Đường dẫn (nối sau Base URL `/public/v1`) | Chức năng trong Văn phòng AI | Phân làn An toàn |
| :--- | :--- | :--- | :--- |
| **Kênh (`Integrations`)** | `GET /integrations` *(tùy chọn `?group=<customer_id>`)* | Lấy danh sách toàn bộ tài khoản MXH đã kết nối (`id`, `identifier`, `name`, `disabled`). | 🟢 **Làn Xanh** (Chỉ đọc) |
| **Kênh (`Integrations`)** | `GET /find-slot/{integrationId}` | Tìm khung giờ trống tiếp theo trên lịch của kênh để điền vào trường `date` của bản nháp. | 🟢 **Làn Xanh** (Chỉ đọc) |
| **Kênh (`Integrations`)** | `POST /integration-trigger/{integrationId}` | Gọi công cụ phụ trợ của nền tảng (VD: `mention` tìm ID trang công ty LinkedIn, `audioSearch` tìm nhạc Reel Instagram). | 🟢 **Làn Xanh** (Phụ trợ) |
| **Tải Media (`Uploads`)** | `POST /upload` (`multipart/form-data`) | Tải trực tiếp tệp ảnh PNG/WebP/JPEG/MP4 từ ổ đĩa máy chủ AI lên kho lưu trữ Postiz, trả về `{id, path}`. | 🟡 **Làn Vàng** (Tải tài nguyên) |
| **Tải Media (`Uploads`)** | `POST /upload-from-url` (`application/json`) | Yêu cầu backend Postiz tự kéo tệp từ URL HTTPS công khai (có bộ lọc chống SSRF chặn IP nội bộ!). | 🟡 **Làn Vàng** (Tải tài nguyên) |
| **Tải Media (`Uploads`)** | `GET /media/{id}/status` | Kiểm tra tiến trình nén/chuẩn hóa nền (`ready` vs `processing`) khi tải tệp với cờ `adjust=true`. | 🟢 **Làn Xanh** (Chỉ đọc) |
| **Bài đăng (`Posts`)** | `POST /posts` | Tạo bài đăng mới cho 1 hoặc nhiều kênh cùng lúc. **AI Agent bị khóa cứng chỉ được gửi `"type": "draft"`!** | 🟡 **Làn Vàng** *(khi `type=="draft"`)*<br>🔴 **CẤM AI** *(khi `now`/`schedule`)* |
| **Bài đăng (`Posts`)** | `GET /posts?startDate=...&endDate=...` | Liệt kê các bài nháp/đã lên lịch trong khoảng thời gian UTC ISO 8601 để tổng hợp báo cáo sáng cho CEO. | 🟢 **Làn Xanh** (Chỉ đọc) |
| **Bài đăng (`Posts`)** | `PUT /posts/{id}/attachments` | Thay thế danh sách ảnh/video của một bài **chưa xuất bản (`DRAFT`/`QUEUE`)** khi CEO yêu cầu sửa lại ảnh Slide. | 🟡 **Làn Vàng** (Sửa nháp) |
| **Bài đăng (`Posts`)** | `PUT /posts/{id}/settings` | Hợp nhất (merge) cài đặt riêng của nền tảng trên bài chưa xuất bản mà không làm thay đổi nội dung hay ngày giờ. | 🟡 **Làn Vàng** (Sửa nháp) |
| **Bài đăng (`Posts`)** | **`PUT /posts/{id}/status`** | Chuyển đổi trạng thái hai chiều:<br>• `{"status": "schedule"}`: **Đưa bản nháp `DRAFT` vào hàng đợi phát sóng `QUEUE`**.<br>• `{"status": "draft"}`: **Phanh khẩn cấp**, hủy tiến trình chờ đăng và kéo bài về `DRAFT`. | 🔴 **LÀN ĐỎ** *(Chỉ Webhook nút bấm của CEO mới được gọi `"schedule"`!)* |
| **Bài đăng (`Posts`)** | `DELETE /posts/{id}` *(hoặc `/posts/group/{group}`)* | Xóa bài nháp (lưu ý: xóa theo `id` sẽ xóa toàn bộ các bài cùng nhóm `group` đa kênh của lần tạo đó). | 🔴 **Làn Đỏ** / 🟡 *Nháp riêng* |

#### D. Quản trị Rate Limit & Mã lỗi HTTP Thực tế của Postiz

* **Cơ chế tính Rate Limit (`429 Too Many Requests`):** Mặc định Postiz giới hạn **`90 requests/giờ`** trên bản Self-Hosted (điều chỉnh tự do qua biến môi trường `API_LIMIT=500` trong `docker-compose.yml`) và **`100 requests/giờ`** trên bản Cloud, **chỉ áp dụng riêng cho endpoint `POST /public/v1/posts`**. Mỗi lần gọi HTTP tính là 1 request dù mảng `posts[]` bên trong chứa 1 kênh hay 10 kênh $\rightarrow$ **Luôn gom toàn bộ 5 kênh của cùng 1 chiến dịch vào 1 lệnh `POST /posts` duy nhất!**
* **Lỗi `413 Payload Too Large`:** Xảy ra khi tổng kích thước JSON vượt quá `50 MB` do lập trình viên nhúng thẳng chuỗi ảnh `data:image/png;base64,...` vào bài viết. **Bắt buộc** tải từng ảnh lên `/public/v1/upload` trước rồi chỉ truyền `{ "id": "...", "path": "https://..." }`!
* **Đặc thù mã lỗi `DELETE`:** Với `DELETE /posts/{id}`, mã `404` luôn có nghĩa là *"bài đã được xóa từ trước"* (an toàn để bỏ qua khi chạy idempotent).

---

### 4.3. Quy trình Chuẩn 3 Bước Đẩy Bộ Ảnh Carousel `1080×1350px` Đa Kênh ở Chế độ `Draft-Only`

#### Bước 1 — Khám phá Kênh Đã Kết nối (`GET /public/v1/integrations`)

```bash
curl --request GET \
  --url "https://social.congty.vn/api/public/v1/integrations" \
  --header "Authorization: ${POSTIZ_API_KEY}"
```

**Response Mẫu (`200 OK`):**
```json
[
  {
    "id": "int_fb_page_01",
    "name": "Công Nghệ AI Việt - Official",
    "identifier": "facebook",
    "disabled": false,
    "profile": "congngheaiviet"
  },
  {
    "id": "int_ig_biz_02",
    "name": "congngheaiviet.vn",
    "identifier": "instagram",
    "disabled": false,
    "profile": "congngheaiviet.vn"
  },
  {
    "id": "int_threads_03",
    "name": "congngheaiviet.vn",
    "identifier": "threads",
    "disabled": false,
    "profile": "congngheaiviet.vn"
  },
  {
    "id": "int_tiktok_04",
    "name": "AI Office Vietnam",
    "identifier": "tiktok",
    "disabled": false,
    "profile": "aioffice.vn"
  },
  {
    "id": "int_li_page_05",
    "name": "Công ty CP Công nghệ AI Việt",
    "identifier": "linkedin-page",
    "disabled": false,
    "profile": "cong-nghe-ai-viet"
  }
]
```
*(Ghi nhớ: Giá trị trường `identifier` trong response này chính là giá trị bắt buộc phải điền vào `"__type"` trong `settings` của từng kênh khi tạo bài! Lưu ý 4 tên gọi đặc biệt trong API: X là `"x"`, Google Business là `"gmb"`, Dev.to là `"devto"`, LinkedIn Company Page là `"linkedin-page"`, Instagram độc lập không qua FB Business là `"instagram-standalone"`).*

#### Bước 2 — Tải Lên Từng Tấm Ảnh Carousel `1080×1350px` (`POST /public/v1/upload`)

Khi Creative Studio Agent đã xuất bộ 5 tấm ảnh PNG `1080×1350px` sắc nét (chữ tiếng Việt rõ ràng, không vỡ nét), hãy truyền **`adjust=false`** (mặc định). Lý do: `adjust=false` giữ nguyên vẹn 100% file PNG gốc và trả về `"status": "ready"` đồng bộ ngay lập tức (trong khi `adjust=true` chỉ dành cho ảnh/video quá khổ cần co về cạnh ngắn `1080px` ở chế độ chạy nền `"status": "processing"`).

```bash
curl --request POST \
  --url "https://social.congty.vn/api/public/v1/upload" \
  --header "Authorization: ${POSTIZ_API_KEY}" \
  --form "file=@/home/ai-office/company-brain/campaigns/2026-11-w4/slide_01_1080x1350.png" \
  --form "adjust=false"
```

**Response Mẫu (`200 OK`):**
```json
{
  "id": "med_01jdx9a1s01",
  "name": "slide_01_1080x1350.png",
  "path": "https://uploads.social.congty.vn/2026/11/slide_01_1080x1350.png",
  "organizationId": "org_85460a39",
  "status": "ready",
  "createdAt": "2026-11-29T18:35:00.000Z",
  "updatedAt": "2026-11-29T18:35:00.000Z"
}
```
*(Lặp lại cho `slide_02` $\rightarrow$ `slide_05` để thu được mảng 5 đối tượng `{id, path, alt}`. Tuyệt đối lưu trữ kho `uploads` của Postiz Self-Hosted trên Cloudflare R2 hoặc S3 có HTTPS công khai, vì **TikTok API và Instagram Graph API bắt buộc máy chủ của họ phải tải được URL `path` qua HTTPS công khai** khi đến giờ xuất bản!).*

---

#### Bước 3 — Payload Chuẩn Xác Đẩy Đồng thời 5 Kênh (FB + IG + Threads + TikTok + LinkedIn) vào Lịch Nháp (`"type": "draft"`)

Hãy quan sát kỹ cách cấu trúc mảng `value[]` và `settings` biến thiên thông minh cho từng nền tảng trong **cùng một lệnh gọi `POST /public/v1/posts`**:
* **Trên Facebook & LinkedIn (Comment-based platforms):** Phần tử `value[0]` là bài đăng chính mang bộ ảnh Carousel `1080×1350` (không chèn link ngoài để không bị thuật toán bóp tương tác!); phần tử `value[1]` (chỉ chứa chữ, `"image": []`) sẽ tự động được Postiz đăng làm **Bình luận Đầu tiên (`First Comment`)** chứa đường dẫn bài blog chi tiết!
* **Trên LinkedIn (`linkedin` / `linkedin-page`):** Bật `"post_as_images_carousel": true` kèm `"carousel_name"` — Postiz tự động nối 5 tấm ảnh PNG `1080×1350` thành 1 tài liệu PDF vuốt ngang mượt mà!
* **Trên Instagram (`instagram` / `instagram-standalone`):** Hỗ trợ tối đa **20 ảnh Carousel**, truyền kèm trường `"alt"` (tối đa `1.000` ký tự) trên từng tấm ảnh để tăng điểm SEO tìm kiếm hình ảnh trên Instagram! Không thêm `value[1]` nếu không cần bình luận tự động (Instagram cấm đính kèm media trong `value[1]`).
* **Trên Threads (`threads` — Thread-based platform):** Giới hạn cứng **`500` ký tự/phần**! `value[0]` là bài mở đầu chuỗi kèm bộ ảnh Carousel `1080×1350`, còn `value[1]` nối tiếp thành bài trả lời thứ 2 trong chuỗi Thread!
* **Trên TikTok (`tiktok`):** Không hỗ trợ `value[1]` (chỉ có duy nhất `value[0]`). Khi đăng bộ ảnh tĩnh `1080×1350` (TikTok Photo Carousel), bật `"autoAddMusic": "yes"`, đặt `"content_posting_method": "DIRECT_POST"` và giữ nguyên top-level `"type": "draft"` để bài nằm an toàn trên lịch Postiz mà không bị mất cấu hình quyền riêng tư!

```json
{
  "type": "draft",
  "date": "2026-12-01T02:00:00.000Z",
  "shortLink": false,
  "tags": [
    {
      "value": "van-phong-ai-2026",
      "label": "Chiến dịch Văn phòng AI 2026"
    }
  ],
  "posts": [
    {
      "integration": {
        "id": "int_fb_page_01"
      },
      "value": [
        {
          "content": "90% doanh nghiệp SME thử áp dụng AI vào Marketing năm qua đều vấp phải 1 trong 2 thái cực:\n\n1️⃣ Hoặc thả nổi cho AI tự đăng bài hàng loạt -> Sai giá, lệch giọng thương hiệu, sập uy tín.\n2️⃣ Hoặc bắt nhân sự copy-paste thủ công từng dòng từ khung chat sang 5 kênh -> Tốn thời gian y hệt như cũ!\n\nLướt xem 5 slide dưới đây để thấy cách mô hình \"Làn Vàng Dàn Trang — Làn Đỏ 1 Chạm\" vận hành thực tế cho doanh nghiệp 20 nhân sự tại Việt Nam 👇",
          "image": [
            {
              "id": "med_01jdx9a1s01",
              "path": "https://uploads.social.congty.vn/2026/11/slide_01_1080x1350.png",
              "alt": "Slide 1: Bài toán tự động hóa nội dung an toàn cho SME Việt Nam 2026"
            },
            {
              "id": "med_01jdx9a1s02",
              "path": "https://uploads.social.congty.vn/2026/11/slide_02_1080x1350.png",
              "alt": "Slide 2: Phân tách Làn Vàng (AI nháp 95%) và Làn Đỏ (CEO bấm duyệt)"
            },
            {
              "id": "med_01jdx9a1s03",
              "path": "https://uploads.social.congty.vn/2026/11/slide_03_1080x1350.png",
              "alt": "Slide 3: Bảng chi phí hạ tầng trọn gói từ 5,5 triệu VNĐ/tháng"
            }
          ]
        },
        {
          "content": "📖 Xem toàn bộ bản thiết kế kỹ thuật & bảng tính chi phí chi tiết tại bài viết mới nhất trên blog của chúng tôi: https://congty.vn/blog/xay-dung-van-phong-ai-da-phong-ban-sme-viet-nam-2026/",
          "image": []
        }
      ],
      "settings": {
        "__type": "facebook",
        "post_type": "post"
      }
    },
    {
      "integration": {
        "id": "int_ig_biz_02"
      },
      "value": [
        {
          "content": "Làm sao để đội ngũ AI tự dàn xong bài chuẩn SEO lẫn bộ ảnh 5 kênh mà CEO chỉ mất 30 giây kiểm duyệt trên điện thoại mỗi sáng? 📱✨\n\nVuốt sang phải để xem chi tiết kiến trúc Làn Vàng — Làn Đỏ thực chiến năm 2026!\n\n#VanPhongAI #ChuyenDoiSo #QuanTriDoanhNghiep #AIMarketingVietnam",
          "image": [
            {
              "id": "med_01jdx9a1s01",
              "path": "https://uploads.social.congty.vn/2026/11/slide_01_1080x1350.png",
              "alt": "Bìa kiến trúc Văn phòng AI đa phòng ban cho doanh nghiệp nhỏ và vừa Việt Nam"
            },
            {
              "id": "med_01jdx9a1s02",
              "path": "https://uploads.social.congty.vn/2026/11/slide_02_1080x1350.png",
              "alt": "Quy trình khóa quyền Safe-Draft trên WordPress, Ghost và mạng xã hội"
            },
            {
              "id": "med_01jdx9a1s03",
              "path": "https://uploads.social.congty.vn/2026/11/slide_03_1080x1350.png",
              "alt": "Chi phí vận hành cố định hàng tháng của mô hình AI Office"
            }
          ]
        }
      ],
      "settings": {
        "__type": "instagram",
        "post_type": "post",
        "is_trial_reel": false,
        "collaborators": []
      }
    },
    {
      "integration": {
        "id": "int_threads_03"
      },
      "value": [
        {
          "content": "Sai lầm đắt giá nhất khi dựng đội ngũ AI Marketing năm 2026: Hoặc cho AI quyền tự bấm Publish (rủi ro khủng hoảng), hoặc bắt nhân viên ngồi copy-paste tay lên từng kênh.\n\nGiải pháp chuẩn là chế độ Safe-Draft: AI đẩy sẵn chữ + ảnh 4:5 vào lịch, CEO bấm duyệt 1 chạm trên điện thoại 👇 (1/2)",
          "image": [
            {
              "id": "med_01jdx9a1s01",
              "path": "https://uploads.social.congty.vn/2026/11/slide_01_1080x1350.png"
            },
            {
              "id": "med_01jdx9a1s02",
              "path": "https://uploads.social.congty.vn/2026/11/slide_02_1080x1350.png"
            },
            {
              "id": "med_01jdx9a1s03",
              "path": "https://uploads.social.congty.vn/2026/11/slide_03_1080x1350.png"
            }
          ]
        },
        {
          "content": "Toàn bộ sơ đồ kỹ thuật, mã MU-Plugin khóa quyền WordPress và cấu hình Postiz mở nguồn đã được mình tổng hợp chi tiết tại đây (2/2):\nhttps://congty.vn/blog/xay-dung-van-phong-ai-da-phong-ban-sme-viet-nam-2026/",
          "image": []
        }
      ],
      "settings": {
        "__type": "threads"
      }
    },
    {
      "integration": {
        "id": "int_tiktok_04"
      },
      "value": [
        {
          "content": "Mô hình Văn phòng AI Đa Phòng Ban giúp SME Việt tiết kiệm 25 giờ dàn bài mỗi tuần mà vẫn an toàn 100% nhờ chốt chặn Làn Đỏ 🔥 #vanphongai #ceo #chuyendoiso #marketing2026",
          "image": [
            {
              "id": "med_01jdx9a1s01",
              "path": "https://uploads.social.congty.vn/2026/11/slide_01_1080x1350.png"
            },
            {
              "id": "med_01jdx9a1s02",
              "path": "https://uploads.social.congty.vn/2026/11/slide_02_1080x1350.png"
            },
            {
              "id": "med_01jdx9a1s03",
              "path": "https://uploads.social.congty.vn/2026/11/slide_03_1080x1350.png"
            }
          ]
        }
      ],
      "settings": {
        "__type": "tiktok",
        "title": "Kiến trúc Văn phòng AI cho SME Việt 2026",
        "privacy_level": "PUBLIC_TO_EVERYONE",
        "duet": false,
        "stitch": false,
        "comment": true,
        "autoAddMusic": "yes",
        "brand_content_toggle": false,
        "brand_organic_toggle": false,
        "video_made_with_ai": false,
        "content_posting_method": "DIRECT_POST"
      }
    },
    {
      "integration": {
        "id": "int_li_page_05"
      },
      "value": [
        {
          "content": "Trong quá trình tư vấn triển khai Văn phòng AI (AI Office) cho các doanh nghiệp 10–100 nhân sự tại Việt Nam năm 2026, bài toán khó nhất không nằm ở việc AI viết hay đến đâu — mà nằm ở Quản trị Rủi ro Xuất bản (Publishing Governance).\n\nBản trình chiếu PDF đính kèm tóm tắt kiến trúc Safe-Draft Staging giúp đội ngũ AI tự động hoàn thiện 95% khối lượng dàn trang trên CMS & 5 kênh mạng xã hội, trong khi quyền phát hành cuối cùng luôn nằm gọn trong 1 cú chạm phê duyệt của CEO.\n\n#AIGovernance #EnterpriseAI #VietnamTech #MarketingAutomation",
          "image": [
            {
              "id": "med_01jdx9a1s01",
              "path": "https://uploads.social.congty.vn/2026/11/slide_01_1080x1350.png"
            },
            {
              "id": "med_01jdx9a1s02",
              "path": "https://uploads.social.congty.vn/2026/11/slide_02_1080x1350.png"
            },
            {
              "id": "med_01jdx9a1s03",
              "path": "https://uploads.social.congty.vn/2026/11/slide_03_1080x1350.png"
            }
          ]
        },
        {
          "content": "Tài liệu tham chiếu kiến trúc đầy đủ (kèm sơ đồ phân quyền & bảng chi phí hạ tầng 2026): https://congty.vn/blog/xay-dung-van-phong-ai-da-phong-ban-sme-viet-nam-2026/",
          "image": []
        }
      ],
      "settings": {
        "__type": "linkedin-page",
        "post_as_images_carousel": true,
        "carousel_name": "Kien-Truc-Van-Phong-AI-SME-2026"
      }
    }
  ]
}
```

**Response Mẫu (`200 OK`) — Trả về danh sách `postId` của từng kênh để lưu vào Thẻ Duyệt Đỏ trên Telegram / Lark:**
```json
[
  {"postId": "pst_fb_9001", "integration": "int_fb_page_01"},
  {"postId": "pst_ig_9002", "integration": "int_ig_biz_02"},
  {"postId": "pst_th_9003", "integration": "int_threads_03"},
  {"postId": "pst_tt_9004", "integration": "int_tiktok_04"},
  {"postId": "pst_li_9005", "integration": "int_li_page_05"}
]
```

---

### 4.4. Bảng Kiểm tra Ràng buộc Kỹ thuật Từng Nền tảng trước khi Gọi Postiz API (Tránh Lỗi `400 Bad Request`)

Bộ kiểm tra tiền gửi (`pre-flight validator`) của AI Office bắt buộc kiểm tra 6 quy tắc sau trước khi gọi `POST /public/v1/posts`:

| Nền tảng (`__type`) | Giới hạn Ký tự Nội dung | Quy tắc Đính kèm Media (`image[]`) | Quy tắc Chuỗi / Bình luận Phụ (`value[1..]`) | Lưu ý Đặc thù Năm 2026 trên Postiz |
| :--- | :--- | :--- | :--- | :--- |
| **`facebook`** | `63.206` ký tự | Tùy chọn: Chỉ chữ, nhiều ảnh, hoặc 1 video. Nếu `post_type: "story"`, bắt buộc $\ge 1$ media. | `value[1]` trở thành **bình luận trên bài vừa đăng** (hỗ trợ đặt link ngoài ở comment đầu). | Nền màu `text_format_preset_id` chỉ có tác dụng khi không có ảnh và chữ $\le 130$ ký tự. |
| **`instagram`** / **`instagram-standalone`** | `2.200` ký tự | **BẮT BUỘC $\ge 1$ media!** Carousel tối đa **20 mục**; Story nhận đúng 1 ảnh; Trial Reel nhận đúng 1 video. | Bình luận phụ **KHÔNG được chứa media** (chỉ văn bản). | Trường `alt` trên từng ảnh được gửi thẳng sang Instagram `alt_text` ($\le 1.000$ ký tự). Nhạc `audio` chỉ hoạt động trên kênh `instagram` nối qua FB Business, không chạy trên `instagram-standalone`. |
| **`threads`** | **`500` ký tự / phần!** | Tùy chọn chữ trần hoặc bộ ảnh Carousel `1080×1350` / video. | Mỗi phần tử `value[i]` trở thành **1 bài nối tiếp trong chuỗi Thread** (có thể đính kèm media riêng). | Nếu Agent viết quá 500 ký tự tiếng Việt NFC trong 1 mục `value[i]`, API trả lỗi `400` ngay lập tức — phải tự động chia đoạn! |
| **`tiktok`** | `2.000` ký tự (`title` $\le 90$ ký tự) | **BẮT BUỘC $\ge 1$ media!** Hoặc **1 video**, hoặc **nhiều ảnh tĩnh**, **TUYỆT ĐỐI CẤM trộn lẫn ảnh và video** trong cùng 1 bài! | **KHÔNG hỗ trợ `value[1..]`** (chỉ truyền đúng 1 phần tử trong `value[]`). | Bắt buộc truyền đủ các cờ boolean (`duet`, `stitch`, `comment`, `brand_content_toggle`, `brand_organic_toggle`) + `privacy_level` + `autoAddMusic` (`"yes"`/`"no"`) + `content_posting_method`. |
| **`linkedin`** / **`linkedin-page`** | `3.000` ký tự | Tùy chọn chữ trần, 1 video, hoặc nhiều ảnh. Để lên **Carousel vuốt ngang**, cần **$\ge 2$ ảnh tĩnh và KHÔNG có video**. | `value[1]` trở thành **bình luận đầu tiên** và **chỉ được chứa văn bản** (cấm đính kèm ảnh ở comment!). | Đặt `"post_as_images_carousel": true` để Postiz tự gộp các file PNG thành PDF Document Share. Thống kê Analytics chỉ trả về cho `linkedin-page`, không trả cho trang cá nhân `linkedin`. |

---

### 4.5. Luồng Phê duyệt Làn Đỏ (Red-Lane Approval) của CEO: Từ Xem Trước Trực quan đến Phát sóng 1 Chạm

Sau khi Agent đẩy gói 5 bài nháp và nhận về 5 mã `postId` (`pst_fb_9001` .. `pst_li_9005`), hệ thống cung cấp cho CEO **2 phương thức phê duyệt siêu tốc**:

1. **Phương thức A — Mở Lịch Trực quan Postiz (hoặc Link Preview cho Khách hàng Agency):**
   * Trên giao diện Calendar của Postiz (`v2.26+`), hộp thoại **Update / Schedule** cho phép CEO tích chọn từng kênh bằng checkbox độc lập (#2422) rồi bấm **Schedule**.
   * Nếu là Agency gửi cho khách hàng duyệt: dùng tính năng **Preview Link** của Postiz để khách xem bản dựng y hệt ngoài đời và để lại comment ngay dưới từng bài. *(Cảnh báo bảo mật: Link Preview của Postiz không có mật khẩu — hành xử như link unlisted trên YouTube — tuyệt đối không dùng cho thông báo nội bộ nhạy cảm trước giờ công bố M&A/tài chính!).*
2. **Phương thức B — Bấm nút `[✅ Duyệt Lịch 5 Kênh]` ngay trên Telegram / Lark Suite (Khuyên dùng cho CEO bận rộn):**
   * Tiến trình **Webhook Gateway của CEO** (chạy tách biệt hoàn toàn với phiên AI Agent, giữ riêng quyền gọi endpoint đổi trạng thái!) lặp qua 5 mã `postId` và gọi:
     ```bash
     # CHỈ ĐƯỢC GỌI BỞI WEBHOOK XÁC THỰC CHỮ KÝ CỦA CEO (LÀN ĐỎ):
     curl --request PUT \
       --url "https://social.congty.vn/api/public/v1/posts/pst_fb_9001/status" \
       --header "Authorization: ${POSTIZ_API_KEY}" \
       --header "Content-Type: application/json" \
       --data '{"status": "schedule"}'
     # Phản hồi 200 OK: {"id": "pst_fb_9001", "state": "QUEUE"}
     ```
   * **Nút Phanh Khẩn Cấp (`[🛑 Rút Về Nháp]`):** Nếu CEO đổi ý trước giờ đăng (`09:00 sáng`), bấm nút rút bài sẽ gọi chính endpoint trên với `{"status": "draft"}` $\rightarrow$ Postiz lập tức hủy workflow hẹn giờ và trả `{"id": "pst_fb_9001", "state": "DRAFT"}`!

---

## PHẦN 5: HỆ THỐNG CHỐT CHẶN AN NINH ĐA TẦNG (DEFENSE-IN-DEPTH GUARDRAILS) & MÃ NGUỒN `PreToolUse` HOOK CHO CLAUDE CODE

### 5.1. Tại sao Chỉ Dặn trong `CLAUDE.md` ("Chỉ được lưu nháp nhé!") là KHÔNG ĐỦ?

Trong môi trường thực tế khi Agent đi đọc bài đối thủ hoặc nhận tài liệu bên ngoài (nguy cơ **Indirect Prompt Injection**), hoặc đơn giản khi LLM hiểu nhầm câu nói cảm thán của người dùng (*"Bài này ngon rồi đấy, lên lịch cho tuần sau đi em"* $\rightarrow$ Agent tự suy diễn gọi `"type": "schedule"` hoặc `"status": "publish"`), lời dặn bằng ngôn ngữ tự nhiên trong `CLAUDE.md` có thể bị vượt qua.

Do đó, Văn phòng AI chuẩn Production phải khóa chặt bằng **4 lớp chốt chặn vật lý độc lập**:

| Lớp Bảo vệ | Thành phần Thực thi | Điều gì xảy ra nếu AI Agent cố gửi lệnh Xuất bản Trực tiếp? |
| :--- | :--- | :--- |
| **Lớp 1 — Chặn Trước Khi Chạy Tool (`Client-Side Deterministic Gate`)** | **Claude Code `PreToolUse` Hook** (`.claude/hooks/enforce_safe_draft.py`) kiểm tra cả lệnh `Bash` (`curl`/script) lẫn lời gọi MCP (`mcp__postiz__*`, `mcp__wordpress__*`). | Trả về `permissionDecision: "deny"` ngay lập tức trước khi tiến trình con hoặc gói tin HTTP kịp khởi tạo; ghi nhật ký cảnh báo vào `ops/SECURITY_AUDIT.log`. |
| **Lớp 2 — Thư viện Python Wrapper Khóa Cứng Tham số** | `WordPressSafeDraftClient`, `GhostSafeDraftClient` & `PostizSafeDraftClient` không có tham số `status`/`type` mở cho bên ngoài truyền vào, ép cứng `"draft"`. | Mọi lời gọi hàm từ Agent luôn biên dịch ra `"status": "draft"` và `"type": "draft"`, đồng thời kiểm tra chống rò rỉ biến bí mật hay thẻ `</script>`. |
| **Lớp 3 — Phân quyền Cứng phía Máy chủ (`Server-Side RBAC`)** | • **WordPress:** Role `ai_draft_writer` (`publish_posts = false`) + Filter `rest_pre_insert_post`.<br>• **Ghost / Postiz:** Đặt Nginx Reverse Proxy nội bộ chặn `PUT /api/public/v1/posts/*/status` từ IP của container Agent (chỉ cho phép IP/Unix Socket của CEO Approval Bot). | Dù kẻ tấn công chiếm được API Key trong phiên Agent, máy chủ WordPress vẫn trả `403 rest_cannot_publish` và Nginx trước Postiz vẫn trả `403 Forbidden` khi chạm vào endpoint kích hoạt lịch đăng! |
| **Lớp 4 — Cách ly Bộ Sinh `llms.txt` khỏi Dữ liệu Nháp** | Hàm `build_llms_txt_bundle()` chỉ nhận các bản ghi có `status in ("publish", "published")` được kéo từ Content API công khai sau khi CEO đã duyệt. | Không bao giờ xảy ra thảm họa kế hoạch sản phẩm mới đang nằm nháp trong CMS lại bị xuất nhầm ra `/llms-full.txt` cho bot đối thủ thu thập! |

---

### 5.2. Mã Nguồn Hoàn chỉnh Chốt chặn `PreToolUse` Hook (`.claude/hooks/enforce_safe_draft.py`)

Đặt tệp dưới đây vào `.claude/hooks/enforce_safe_draft.py` (`chmod +x`) và khai báo trong `.claude/settings.json` cho các sự kiện `PreToolUse` khớp `Bash|mcp__postiz__.*|mcp__wordpress__.*|mcp__ghost__.*`. Hook này bảo vệ hoàn hảo cả khi bạn kết nối trực tiếp **Postiz MCP Server (`integrationSchedulePostTool`)** vào Claude Code!

```python
#!/usr/bin/env python3
"""
.claude/hooks/enforce_safe_draft.py
Chốt chặn cứng PreToolUse cho Văn phòng AI (Claude Code v2.1+):
- Chặn mọi lệnh MCP Postiz (`integrationSchedulePostTool` / `schedulePostTool`) có `type` khác `"draft"`.
- Chặn mọi lệnh HTTP/cURL gọi PUT `/public/v1/posts/{id}/status` chuyển sang `"schedule"`.
- Chặn mọi payload WordPress/Ghost đặt `status` là `"publish"`, `"published"`, `"future"`, `"scheduled"`, `"private"`
  hoặc đính kèm tham số gửi email hàng loạt `?newsletter=` trên Ghost Admin API.
"""

from __future__ import annotations

import json
import re
import sys
from typing import Any


FORBIDDEN_CMS_STATUS_RE = re.compile(
    r"""\\*['"]status\\*['"]\s*:\s*\\*['"](publish|published|future|scheduled|private|sent)\\*['"]""",
    re.IGNORECASE,
)
FORBIDDEN_POSTIZ_TYPE_RE = re.compile(
    r"""\\*['"]type\\*['"]\s*:\s*\\*['"](now|schedule)\\*['"]""",
    re.IGNORECASE,
)
FORBIDDEN_POSTIZ_PROMOTE_RE = re.compile(
    r"""/public/v1/posts/[^/\s'"]+/status""",
    re.IGNORECASE,
)
FORBIDDEN_SCHEDULE_WORD_RE = re.compile(
    r"""\\*['"]status\\*['"]\s*:\s*\\*['"]schedule\\*['"]""",
    re.IGNORECASE,
)
FORBIDDEN_GHOST_NEWSLETTER_RE = re.compile(
    r"""(\?|&)newsletter=|(\?|&)email_segment=|\\*['"]email_only\\*['"]\s*:\s*true""",
    re.IGNORECASE,
)


def _flatten_strings(obj: Any) -> list[str]:
    if isinstance(obj, str):
        return [obj]
    if isinstance(obj, dict):
        out: list[str] = []
        for k, v in obj.items():
            out.append(str(k))
            out.extend(_flatten_strings(v))
        return out
    if isinstance(obj, list):
        out = []
        for item in obj:
            out.extend(_flatten_strings(item))
        return out
    return [str(obj)]


def deny(reason: str) -> None:
    response = {
        "hookSpecificOutput": {
            "hookEventName": "PreToolUse",
            "permissionDecision": "deny",
            "permissionDecisionReason": f"[SAFE-DRAFT RED-LANE GUARDRAIL] {reason}",
        }
    }
    sys.stdout.write(json.dumps(response, ensure_ascii=False) + "\n")
    sys.exit(0)


def inspect_postiz_mcp_args(tool_input: dict[str, Any]) -> None:
    # Kiểm tra mảng socialPost của integrationSchedulePostTool / schedulePostTool
    social_posts = tool_input.get("socialPost")
    if isinstance(social_posts, list):
        for idx, item in enumerate(social_posts):
            if isinstance(item, dict):
                post_type = str(item.get("type", "")).strip().lower()
                if post_type != "draft":
                    deny(
                        f"Mục socialPost[{idx}] đang đặt type='{post_type}'. "
                        "AI Agent chỉ được phép tạo bài ở chế độ type='draft' để chờ CEO duyệt Làn Đỏ!"
                    )
    # Trường hợp truyền type trực tiếp ở root
    if "type" in tool_input and str(tool_input["type"]).strip().lower() in ("now", "schedule"):
        deny("Cấm gọi MCP Postiz với type='now' hoặc 'schedule'. Bắt buộc dùng type='draft'.")


def main() -> None:
    try:
        event = json.load(sys.stdin)
    except Exception:
        sys.exit(0)

    tool_name = str(event.get("tool_name", ""))
    tool_input = event.get("tool_input") or {}

    # 1. Kiểm tra trực tiếp các công cụ MCP của Postiz
    if "postiz" in tool_name.lower() or "schedulepost" in tool_name.lower():
        inspect_postiz_mcp_args(tool_input)

    # 2. Gộp cả chuỗi raw unescaped (lệnh Bash thực tế) lẫn JSON serialized để chống lách luật escape
    haystack = "\n".join(_flatten_strings(tool_input)) + "\n" + json.dumps(tool_input, ensure_ascii=False)
    haystack_lower = haystack.lower()

    if FORBIDDEN_POSTIZ_PROMOTE_RE.search(haystack) and FORBIDDEN_SCHEDULE_WORD_RE.search(haystack):
        deny(
            "Endpoint PUT /public/v1/posts/{id}/status -> 'schedule' thuộc đặc quyền Làn Đỏ của CEO Webhook, "
            "AI Agent bị cấm kích hoạt hàng đợi xuất bản!"
        )

    if any(k in haystack_lower for k in ("/wp-json/wp/v2/posts", "/wp-json/wp/v2/pages", "/ghost/api/admin/posts")):
        if FORBIDDEN_CMS_STATUS_RE.search(haystack):
            deny(
                "Phát hiện trạng thái xuất bản trực tiếp (publish/published/future/scheduled) lên CMS. "
                "Bắt buộc đặt \"status\": \"draft\"!"
            )

    if "/ghost/api/admin/" in haystack_lower and FORBIDDEN_GHOST_NEWSLETTER_RE.search(haystack):
        deny(
            "Cấm truyền tham số ?newsletter=, ?email_segment= hoặc email_only=true trên Ghost Admin API "
            "để ngăn chặn tuyệt đối rủi ro bắn nhầm email hàng loạt cho độc giả!"
        )

    if "/public/v1/posts" in haystack_lower and FORBIDDEN_POSTIZ_TYPE_RE.search(haystack):
        deny(
            "Phát hiện gọi POST /public/v1/posts với type='now' hoặc 'schedule'. "
            "Bắt buộc đặt \"type\": \"draft\"!"
        )

    # Cho phép đi tiếp nếu tuân thủ đúng chuẩn Safe-Draft
    sys.exit(0)


if __name__ == "__main__":
    main()
```

**Cấu hình kích hoạt trong `.claude/settings.json` của dự án:**
```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash|mcp__postiz__.*|mcp__wordpress__.*|mcp__ghost__.*",
        "hooks": [
          {
            "type": "command",
            "command": "python3 \"$CLAUDE_PROJECT_DIR/.claude/hooks/enforce_safe_draft.py\"",
            "timeout": 5
          }
        ]
      }
    ]
  }
}
```

---

### 5.3. Cấu hình Nginx Reverse Proxy Nội bộ Khóa Cứng Endpoint `PUT .../status` cho Postiz Self-Hosted

Để đạt chuẩn bảo mật cấp doanh nghiệp (ngay cả khi chạy script ngoài Claude Code), đặt khối chặn `location` sau trong cấu hình Nginx đứng trước cổng `4007` của Postiz Self-Hosted để **chỉ duy nhất tiến trình CEO Approval Bot trên `127.0.0.1` (kèm header mật khẩu nội bộ `X-Red-Lane-CEO-Gate`) mới được phép chuyển bài từ `draft` sang `schedule`**:

```nginx
# Chặn mọi tác nhân bên ngoài / AI container gọi endpoint kích hoạt xuất bản của Postiz
location ~ ^/api/public/v1/posts/[^/]+/status$ {
    if ($http_x_red_lane_ceo_gate != "${CEO_GATE_HMAC_SECRET}") {
        return 403 '{"error":"Red-Lane Approval Required: Only verified CEO webhook can promote drafts to QUEUE"}';
    }
    proxy_pass http://127.0.0.1:4007;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
}
```

---

## TÀI LIỆU THAM CHIẾU CHÍNH THỨC (ĐÃ KIỂM CHỨNG THÁNG 11/2026)

1. **Postiz Public API `v1` & MCP Documentation (`gitroomhq/postiz-app` `v2.26+`):**
   * API Overview, Rate Limits & Error Codes: `https://docs.postiz.com/public-api/introduction`
   * Create Post (`type: "draft" | "schedule" | "now"`): `https://docs.postiz.com/public-api/posts/create`
   * Change Post Status (`DRAFT` $\leftrightarrow$ `QUEUE`): `https://docs.postiz.com/public-api/posts/change-status`
   * Upload File & Adjust Media (`POST /public/v1/upload`): `https://docs.postiz.com/public-api/uploads/upload-file`
   * Platform Rules & Provider Schemas (`facebook`, `instagram`, `threads`, `tiktok`, `linkedin-page`): `https://docs.postiz.com/general/platforms/overview`
   * Postiz MCP Tools Reference: `https://docs.postiz.com/mcp/tools`
2. **WordPress REST API & SEO Meta Security (2026):**
   * WordPress REST API Handbook (`/wp/v2/posts`, `/wp/v2/media`, `register_post_meta`, Application Passwords): `https://developer.wordpress.org/rest-api/`
   * Kiểm toán thực nghiệm khả năng ghi SEO Meta qua REST/MCP của 12 plugin WordPress (InstaWP, 10/2026): xác nhận Rank Math `1.0.279` và Yoast SEO `28.6` yêu cầu đăng ký tường minh `show_in_rest` kèm `auth_callback`.
3. **Ghost Admin API (`v6.0` / `Ghost 6.72+`):**
   * Admin API Overview & JWT `HS256` Hex-Secret Signing: `https://docs.ghost.org/admin-api`
   * Creating, Updating (`updated_at` Collision Lock) & Uploading Images: `https://docs.ghost.org/admin-api/posts/creating-a-post` & `https://docs.ghost.org/admin-api/images/uploading-an-image`
4. **Đặc tả `llmstxt.org` `v2.1` & GEO / AI Crawlers (11/2026):**
   * Jeremy Howard — *The `/llms.txt` file, v2.1* (cập nhật `28/11/2026`, bổ sung `Base URL:` & HTTP `Link:` `rel="alternate"; type="text/markdown"`, `rel="describedby"`): `https://llmstxt.org/` & `https://llmstxt.org/changes.html`
   * Google Search Central — Gỡ bỏ hiển thị FAQPage Rich Results (`07/05/2026`) & Hướng dẫn AI Features / AI Overviews Structured Data (2026).
   * OpenAI Crawler Documentation (`OAI-SearchBot` vs `ChatGPT-User` vs `GPTBot`): `https://developers.openai.com/api/docs/bots`

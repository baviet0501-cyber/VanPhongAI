# Cẩm Nang 16: Nghiên Cứu Chuyên Sâu & Kiểm Toán Mã Nguồn Các Repo `MIT` Quản Trị Nhân Sự / Doanh Nghiệp Dạng CRM Cho Bản `v2` (2026)

> **Mục tiêu nghiên cứu:** Giữ nguyên giao diện hiện tại làm bản **`v1`** ổn định; tiến hành khảo sát diện rộng trên GitHub API (`22+` dự án mở) và **clone kiểm toán trực tiếp mã nguồn thực tế (`LICENSE`, `package.json`, cây thư mục `src/`, độ lớn `LOC`, tầng dữ liệu & bẫy ngầm)** của **7 dự án `MIT` hàng đầu** nhằm chọn ra bộ mã nguồn mở chuẩn công nghiệp để **kéo source về, loại bỏ hoàn toàn phần chấm công/lương người thật, nối thẳng không gian Văn phòng Sống `2D Pixel / 3D Diorama` và cắm vào lõi Python `:8080` của `VanPhongAI`** thay vì tự gõ giao diện từ đầu.
>
> **Ngày thu thập & đối chiếu số liệu GitHub API / Git HEAD:** `2026-12-02`.

---

## 1. Sáu (06) Tiêu Chí Kỹ Thuật & Pháp Lý Bắt Buộc Khi Chọn Source Nền Cho `VanPhongAI v2`

Vì `VanPhongAI OS` được phân phối dưới dạng **gói `.zip` tự chủ / thương mại cho từng doanh nghiệp khách hàng** (`scripts/package_release.py`) và chạy kết hợp **Claude Desktop App (Cowork)** + **Python FastAPI/SQLite (`:8080`)** + **Fastify WebSocket & 2D/3D Engine (`:3100`)**, một kho mã nguồn mở chỉ thực sự dùng được làm nền cho `v2` khi thỏa mãn đồng thời **6 điều kiện**:

1. **Giấy phép `MIT` Thuần Khiết 100% (Kể cả thư mục con):**
   - Cho phép sao chép mã nguồn vào repo, sửa đổi toàn diện, đổi thương hiệu và đóng gói bán thương mại mà **không bị ép mở mã nguồn toàn bộ dự án** (như `AGPL-3.0` / `GPL-3.0`). Chỉ cần giữ dòng bản quyền tác giả gốc trong `THIRD-PARTY-NOTICES.md`.
2. **Không Dính Rác Nghiệp Vụ Nhân Sự Người Thật (`0%` Chấm Công, GPS, Ca Kíp, Bảo Hiểm, Bảng Lương):**
   - Nhân sự của `VanPhongAI` là **16+ Vai AI chạy trên Claude Desktop App**. Quản trị nhân sự AI cần: *Sơ đồ phòng ban (`Org Chart`), Bật/tắt vai mô-đun, Thang tin cậy `Lv.1..Lv.5`, Kỹ năng `SKILL.md`, Giao việc 6 dòng, Kanban chấm chéo `5×2=10`, Cổng duyệt Làn Đỏ, Hộp bắt câu hỏi `AskUserQuestion`, Kho tri thức `Wiki` + Sao lưu đẩy về Backup Hub và Đối soát tiền thật/ROI*.
3. **Đồng Nhất Hệ Sinh Thái Build Với `pixel-office` (`React 19` + `Vite 8` + `TypeScript` + `Tailwind CSS v4`):**
   - `pixel-office/webview-ui` hiện chạy **`React 19` + `Vite 8.3.5` + `Tailwind CSS v4` + `Three.js r187`**. Nếu chọn repo chạy `Vite + React 19 + Tailwind v4`, ta nhúng trực tiếp `<OfficeCanvas />` (2D Pixel giữ nguyên font `FS Pixel Sans`) và `<DioramaCanvas />` (3D Diorama) vào cùng **1 ứng dụng SPA duy nhất** tại `:3100` — tốn `0` tiến trình phụ, `0` độ trễ iframe!
   - Ngược lại, nếu chọn repo đóng cứng trên `Next.js 16 SSR`, `PHP Laravel` hay `Ruby on Rails`, hệ thống sẽ phình thêm một máy chủ web thứ ba hoặc phải viết lại toàn bộ tầng định tuyến.
4. **Tầng Dữ Liệu Tách Rời Khỏi Cơ Sở Dữ Liệu (`Backend-Agnostic UI`):**
   - Dễ dàng nối vào các endpoint FastAPI `:8080` và `.memory/office_brain.db` (SQLite WAL) sẵn có, **tuyệt đối không ép máy khách Windows của chủ doanh nghiệp phải cài thêm PostgreSQL, MySQL, Redis, Docker hay biên dịch C++ `node-gyp`**.
5. **Cách Ly CSS Tuyệt Đối Với Mặt Sàn 2D Pixel:**
   - Trong `pixel-office`, mặt sàn 2D dùng biến gốc `--spacing: 1px` và font `'FS Pixel Sans'`, trong khi các bộ giao diện `shadcn/ui` dùng `--spacing: 0.25rem` (`4px`) và font `Be Vietnam Pro` / `Inter`. Bộ source kéo về phải cho phép khoanh vùng biến CSS theo lớp hoặc route để **không bao giờ làm hỏng chữ pixel trên sàn 2D**.
6. **Không Chứa Mã Theo Dõi Ngầm (`Zero Silent Telemetry`):**
   - Mọi đoạn ping tên miền/thống kê ẩn của dự án gốc phải được rà quét tận mã nguồn và gỡ sạch trước khi đóng gói.

---

## 2. Cảnh Báo Đỏ: 10 Kho Mã Nguồn "Tưởng Ngon Nhưng Cấm Kéo Source" (Bẫy Bản Quyền & Bẫy Chấm Công)

Rất nhiều bài tổng hợp trên mạng gọi chung các dự án dưới đây là *"Open Source CRM / HRM"*. Kiểm toán trực tiếp qua **GitHub REST API (`license.spdx_id`)** ngày `2026-12-02` cho thấy **tuyệt đối KHÔNG ĐƯỢC copy mã nguồn** từ 10 dự án này vào gói thương mại `VanPhongAI`:

| # | Kho mã nguồn GitHub | Sao (`2026-12-02`) | Giấy phép thực tế trên GitHub | Lý do loại bỏ dứt khoát |
| :-: | :--- | :---: | :---: | :--- |
| 1 | `twentyhq/twenty` | `61.789` ⭐ | **`GPL-3.0` + Thương mại** (`NOASSERTION`) | Copyleft mạnh + tách thư mục thương mại; nhúng mã vào gói `.zip` nội bộ vi phạm bản quyền. |
| 2 | `makeplane/plane` | `63.602` ⭐ | **`AGPL-3.0`** | Rất đẹp kiểu Linear nhưng khóa cứng `AGPL-3.0` (ép mở toàn bộ mã nguồn nếu phân phối/chạy mạng). |
| 3 | `frappe/hrms` | `9.156` ⭐ | **`GPL-3.0`** | Viết bằng Python Frappe + Vue; `80%` nghiệp vụ là chấm công ca kíp, nghỉ phép, lương, thuế TNCN. |
| 4 | `frappe/crm` | `4.069` ⭐ | **`AGPL-3.0`** | Giao diện Vue 3 (lệch hẳn React 19 của `pixel-office`) và vướng `AGPL-3.0`. |
| 5 | `idurar/idurar-erp-crm` | `8.979` ⭐ | **`AGPL-3.0`** | Bản cũ từng dùng giấy phép thoáng nhưng nhánh hiện tại trên GitHub đã khóa `AGPL-3.0`. |
| 6 | `ever-co/ever-gauzy` | `8.915` ⭐ | **`AGPL-3.0`** | Monorepo Angular/NestJS khổng lồ chuyên theo dõi giờ làm/chụp màn hình nhân viên (Time Tracking) + `AGPL-3.0`. |
| 7 | `teableio/teable` | `~18.000` ⭐ | **Bẫy kép: `AGPL-3.0` (`apps/`) + `MIT` (`packages/`)** | Toàn bộ giao diện chính (`apps/nextjs-app`) là `AGPL-3.0`; chỉ các gói SDK nhỏ mới là `MIT`. |
| 8 | `relaticle/relaticle` | `~2.100` ⭐ | **`AGPL-3.0`** | Dù là "Agent-native CRM" có MCP, toàn bộ lõi viết bằng PHP Laravel/Filament và khóa `AGPL-3.0`. |
| 9 | `ceyhanmolla/shadcn-crm-dashboard` | `2` ⭐ | **`null` (Không có tệp `LICENSE`)** | Mô tả quảng cáo ghi MIT nhưng kho GitHub không hề có file `LICENSE` (theo luật mặc định là *All Rights Reserved*). |
| 10 | `dsaelodi/HRMS` & `yusadankamu/reactpayrollsystem` | `< 100` ⭐ | `MIT` | Có `MIT` nhưng **toàn bộ ứng dụng xoay quanh chụp ảnh selfie điểm danh khuôn mặt (MediaPipe), định vị GPS chấm công và bảng lương** — ngược hoàn toàn yêu cầu dự án. |

---

## 3. Bảng Đối Chiếu Toàn Diện 12 Kho Mã Nguồn `MIT` Xác Thực 100% (Số Liệu Đo Trực Tiếp Ngày `2026-12-02`)

Chúng tôi đã quét GitHub Search API với bộ lọc cứng `license:mit` và **clone trực tiếp 7 ứng viên mạnh nhất về đĩa** để đếm chính xác số tệp `.ts/.tsx`, tổng số dòng lệnh (`LOC`), kiểm tra từng tệp `LICENSE*` trong toàn cây thư mục và đọc `package.json`:

| Hạng | Kho mã nguồn GitHub (`100% MIT`) | Sao (`2026-12-02`) | Quy mô Frontend (`Files` / `LOC`) | Công nghệ Frontend thực tế | Có Chấm công người thật? | Độ dễ nối 2D/3D + `:8080` | Điểm Khớp (`0–100`) | Vai trò Tối ưu trong Bản `v2` |
| :-: | :--- | :---: | :---: | :--- | :---: | :---: | :-: | :--- |
| **1** | **[`satnaing/shadcn-admin`](https://github.com/satnaing/shadcn-admin)** | **`17.050` ⭐** | `224` tệp<br>**`16.929` LOC** | **Vite 8.0** · **React 19.2** · **Tailwind v4.2** · `shadcn/ui` · TanStack Router & Table & Query · Recharts · Zustand | **Không (`0%`)** | **Cực dễ** (100% cùng Vite + React 19 + TW v4, `0` khóa DB) | **`96/100`** | **Khung Vỏ Quản Trị Chính (`Base App Shell`) tốt nhất** để dựng trang Quản trị Doanh nghiệp AI v2. |
| **2** | **[`marmelab/atomic-crm`](https://github.com/marmelab/atomic-crm)** *(+ `shadcn-admin-kit`)* | **`1.471` ⭐**<br>*(+ `1.164` ⭐)* | `431` tệp<br>**`44.498` LOC** | **Vite 8.3.5** · **React 19.1** · **Tailwind v4.1** · `shadcn/ui` · `ra-core 5.15` (`DataProvider`) · `@hello-pangea/dnd` | **Không (`0%`)** | **Rất dễ** (Thay 1 file `dataProvider` là nối xong `:8080`) | **`93/100`** | **Khung CRM Bán hàng hoàn chỉnh nhất** (hoặc nguồn lấy nguyên cụm **Deal Pipeline Kanban, Khách hàng & Nhật ký hoạt động**). |
| **3** | **[`paperclipai/paperclip`](https://github.com/paperclipai/paperclip)** *(thư mục `ui/`)* | **`118.777` ⭐** | `2.512` tệp<br>**`520.793` LOC** | **Vite 8.2** · **React 19.2** · **Tailwind v4.3** · Radix/BaseUI · `@dnd-kit` · TanStack Query · MDXEditor | **Không (`0%`)** *(Sinh ra cho Nhân sự AI!)* | Trung bình nếu bê cả `520k` LOC; **Cực dễ nếu trích xuất 4 cụm UI** | **`92/100`** *(Khi trích xuất module)* | **Kho Vũ Khí Đặc Chủng Quản Trị Nhân Sự AI**: Trích xuất **`OrgChart`**, **`DecisionResolver` (`AskUserQuestion`)**, **`ApprovalCard`** & **`FileTree` Backup**. |
| **4** | **[`usekaneo/kaneo`](https://github.com/usekaneo/kaneo)** *(thư mục `apps/web/`)* | **`9.950` ⭐** | `2.126` tệp<br>**`137.946` LOC** | **Vite** · **React 19.3** · **Tailwind v4.3** · `shadcn/ui` · TanStack Router/Query · `@dnd-kit` · `@tiptap/markdown` | **Không (`0%`)** | **Dễ** khi trích xuất `kanban-board/` & trình đọc Markdown | **`89/100`** | **Chuẩn mực Kanban kiểu Linear** (`virtual-card-list`, kéo thả mượt, phím tắt) & Trình đọc/duyệt `wiki/*.md`. |
| **5** | **[`refinedev/refine`](https://github.com/refinedev/refine)** *(`examples/app-crm` & `app-crm-minimal`)* | **`36.099` ⭐** | `~180` tệp<br>`~18.500` LOC | **Vite** · **React** · `@refinedev/core` (`DataProvider` + `LiveProvider`) · **Ant Design v5** | **Không (`0%`)** | Trung bình (Dùng AntD CSS-in-JS khác hệ Tailwind/`shadcn` của dự án) | **`82/100`** | Phương án dự phòng nếu thích phong cách **Ant Design Enterprise B2B** cổ điển thay vì `shadcn/ui`. |
| **6** | **[`builderz-labs/mission-control`](https://github.com/builderz-labs/mission-control)** | **`6.543` ⭐** | `572` tệp<br>**`109.370` LOC** | **Next.js 16.4** · **React 19.3** · **Tailwind v4.3** · Zustand · Recharts · `better-sqlite3` · `node-pty` | **Không (`0%`)** *(Quản lý đội quân AI)* | **Khó nếu bê nguyên** (dính Next.js SSR + `better-sqlite3` C++ `node-gyp`) | **`80/100`** | Tham khảo và lấy mẫu UI rời từ 36 panel (`exec-approval-panel`, `cost-tracker-panel`, `memory-browser-panel`). |
| **7** | **[`shadcndashboard/shadcndashboard`](https://github.com/shadcndashboard/shadcndashboard)** | **`545` ⭐** | `~260` tệp<br>`~22.000` LOC | **Vite** · **React 19** · **Tailwind v4** · `shadcn/ui` · TanStack Table | **Không (`0%`)** | **Dễ** (Có sẵn Tickets, Notes, Tables trên Vite) | **`79/100`** | Bản thay thế nhẹ tương đương `satnaing/shadcn-admin` nhưng ít sao và cộng đồng nhỏ hơn (`545` vs `17.050` ⭐). |
| **8** | **[`trycompai/crm`](https://github.com/trycompai/crm)** | **`12.334` ⭐** | Monorepo `9` gói | **Next.js 16.3** · **Bun** · `tRPC` · GraphQL · Drizzle PostgreSQL · `eve` | **Không (`0%`)** | **Khó** (Khóa chặt `Bun` + `Next.js server-only` + `tRPC` + `Postgres`) | **`72/100`** | Kiến trúc Agentic CRM hiện đại nhưng lệch hẳn hạ tầng đóng gói `.zip` chạy Python SQLite của `VanPhongAI`. |
| **9** | **[`Kiranism/next-shadcn-dashboard-starter`](https://github.com/Kiranism/next-shadcn-dashboard-starter)** | **`7.337` ⭐** | `~190` tệp | **Next.js 16** · React 19 · Tailwind v4 · `shadcn/ui` · `@dnd-kit` Kanban · Clerk Auth | **Không (`0%`)** | Trung bình (Phải gỡ Next.js App Router & Clerk Auth để chuyển về Vite) | **`74/100`** | Kém tiện hơn `satnaing/shadcn-admin` vì `satnaing` đã chạy sẵn trên **Vite thuần**. |
| **10** | **[`arhamkhnz/next-shadcn-admin-dashboard`](https://github.com/arhamkhnz/next-shadcn-admin-dashboard)** | **`3.358` ⭐** | `~175` tệp | **Next.js 16** · React 19 · Tailwind v4 · `shadcn/ui` (Có sẵn tab CRM & Finance) | **Không (`0%`)** | Trung bình (Phải chuyển từ Next.js App Router về Vite SPA) | **`75/100`** | Có sẵn card biểu đồ CRM & Tài chính đẹp có thể copy sang khung Vite. |
| **11** | **[`open-mercato/open-mercato`](https://github.com/open-mercato/open-mercato)** | **`1.981` ⭐** | Monorepo lớn | **Next.js** · MikroORM · PostgreSQL · Redis · Docker | **Không** | **Rất nặng** (Đòi hỏi PostgreSQL + Redis + Docker) | **`64/100`** | Quá nặng cho triết lý cài đặt 1 chạm trên máy Windows của khách hàng. |
| **12** | **[`melgarafael/DeskcommCRM`](https://github.com/melgarafael/DeskcommCRM)** | **`5.636` ⭐** | `13.055` tệp | **Next.js 16.4** · Supabase · MySQL · Asterisk VoIP · WhatsApp WAHA | **Không** | **Rất khó** (Toàn bộ tên biến/script viết bằng tiếng Bồ Đào Nha + dính VoIP/MySQL) | **`55/100`** | Không phù hợp để bảo trì lâu dài cho đội ngũ Việt Nam. |

---

## 4. Giải Phẫu Mã Nguồn Thực Tế Top 4 Kho `MIT` (Vite + React 19 + Tailwind v4)

Điểm phát hiện đắt giá nhất của đợt kiểm toán này là: **Cả 4 kho mã nguồn dẫn đầu (`satnaing/shadcn-admin`, `marmelab/atomic-crm`, `paperclipai/paperclip/ui`, `usekaneo/kaneo/apps/web`) đều dùng chung chính xác 100% nền tảng kỹ thuật với `pixel-office/webview-ui`:**
- **`React ^19.1..19.3`**
- **`Vite ^8.0..8.3`**
- **`Tailwind CSS ^4.1..4.3` (`@tailwindcss/vite`)**
- **`shadcn/ui` (`Radix UI` / `@base-ui/react` + `lucide-react` + `class-variance-authority` + `cmdk`)**

Nghĩa là ta có thể **ghép trực tiếp mã nguồn giữa chúng và nhúng thẳng `<OfficeCanvas />` (2D) + `<DioramaCanvas />` (3D) vào bên trong mà không có bất kỳ xung đột phiên bản React hay Bundler nào!**

---

### 4.1. Kiểm Toán Sâu #1: `satnaing/shadcn-admin` (`17.050` ⭐ · `MIT` · `16.929` LOC)
- **Tệp giấy phép đã kiểm tra:** `LICENSE` — `MIT License, Copyright (c) 2024 Sat Naing` (duy nhất 1 tệp `LICENSE`, sạch tuyệt đối, `0` telemetry ẩn).
- **Cấu trúc mã nguồn thực tế (`src/` — `224` tệp TS/TSX):**
  ```text
  src/
  ├── components/
  │   ├── layout/          # app-sidebar.tsx, team-switcher.tsx (Chuyển Công ty!), header.tsx, top-nav.tsx
  │   ├── data-table/      # toolbar.tsx, faceted-filter.tsx, column-header.tsx, bulk-actions.tsx, pagination.tsx
  │   ├── ui/              # Trọn bộ 30+ primitive chuẩn shadcn/ui trên Tailwind v4
  │   ├── command-menu.tsx # Tìm kiếm nhanh toàn cục Cmd+K / Ctrl+K
  │   └── config-drawer.tsx# Chỉnh Sáng/Tối, mật độ hiển thị, thu gọn Sidebar
  └── features/
      ├── dashboard/       # overview.tsx, analytics.tsx, analytics-chart.tsx (Recharts), recent-sales.tsx
      ├── users/           # users-table.tsx, users-columns.tsx, users-action-dialog.tsx (Quản trị Nhân sự & Vai trò!)
      ├── tasks/           # tasks-table.tsx, tasks-mutate-drawer.tsx, tasks-import-dialog.tsx (Giao việc & Bảng việc!)
      ├── chats/           # index.tsx, new-chat.tsx (Khung hội thoại 2 cột cực hợp cho Hộp Câu Hỏi AI & Kênh CEO!)
      ├── apps/            # Lưới thẻ Bật/Tắt tích hợp (Cực hợp để làm Kho 10 Vai Module & 93 Kỹ năng SKILL.md!)
      └── settings/        # Chia sẵn 5 phân mục con (Hồ sơ Công ty, Thương hiệu, Thông báo Claude Channel, Backup Hub)
  ```
- **Tại sao đây là "Khung Xương Vỏ (`Base Shell`)" số 1 cho `VanPhongAI v2`?**
  1. **Kích thước vàng (`16.929` dòng code):** Đủ mọi thành phần quản trị cao cấp (Sidebar thu phóng ra icon, `TeamSwitcher` chuyển nhanh giữa các workspace doanh nghiệp, bảng dữ liệu `TanStack Table` lọc đa tiêu chí, ngăn kéo trượt `Sheet`/`Drawer`, biểu đồ `Recharts`, `Cmd+K`), nhưng **không hề dính một dòng code Supabase, PostgreSQL hay Auth rườm rà nào**.
  2. **Không có bất kỳ module chấm công người thật nào**, nhưng lại có sẵn đúng 5 phân hệ khớp khít với quản trị nhân sự AI:
     - `features/users` $\rightarrow$ **Phòng ban & 16 Nhân sự AI** (gắn cột Bậc tin cậy `Lv.1..Lv.5`, Model `Opus/Sonnet/Haiku`, nút `Xem bàn 2D/3D`).
     - `features/apps` $\rightarrow$ **Chợ Bật/Tắt Module Nhân sự (`#7..#16+`) & Kho 93 `SKILL.md`**.
     - `features/tasks` $\rightarrow$ **Bảng Phiếu Việc & Giao Mục Tiêu 6 Dòng**.
     - `features/chats` $\rightarrow$ **Trung tâm Câu hỏi Tương tác (`AskUserQuestion` từ Claude Cowork) & Nhật ký Đánh thức `＠[CEO]`**.
     - `features/settings` $\rightarrow$ **Khảo sát Thương hiệu, 13 Trang Wiki & Cổng Sao lưu đẩy về Backup Hub**.
- **Điểm khuyết duy nhất nếu đứng một mình:** `features/tasks` của `shadcn-admin` mới chỉ có chế độ Bảng (`DataTable`) và Drawer, chưa có chế độ kéo-thả **Kanban nhiều cột** và chưa có **Sơ đồ cây Tổ chức (`Org Chart`)** — hai mảnh này lấy bổ sung từ `kaneo` / `paperclip` chỉ mất vài trăm dòng!

---

### 4.2. Kiểm Toán Sâu #2: `marmelab/atomic-crm` (`1.471` ⭐ · `MIT` · `44.498` LOC)
- **Tệp giấy phép đã kiểm tra:** `LICENSE.md` — `The MIT License (MIT), Copyright (c) 2024-present, Francois Zaninotto, Marmelab` (tác giả của `react-admin` danh tiếng).
- **Cấu trúc mã nguồn thực tế (`src/components/atomic-crm/` — `431` tệp TS/TSX):**
  - `companies/`, `contacts/`, `deals/` (Bảng kéo-thả Kanban theo giai đoạn chốt sale bằng `@hello-pangea/dnd`), `tasks/`, `notes/`, `activity/` (Dòng thời gian hoạt động chung toàn công ty), `sales/` (Danh sách nhân sự phụ trách), `dashboard/`, `settings/`.
  - **Kiến trúc `DataProvider` xuất sắc (`src/components/atomic-crm/root/CRM.tsx` & `providers/`):** Toàn bộ giao diện gọi qua chuẩn `CrmDataProvider` của `ra-core` (`getList`, `getOne`, `create`, `update`, `delete`). Dự án có sẵn cả `providers/supabase/` lẫn `providers/fakerest/` (chạy thuần bộ nhớ trình duyệt không cần Supabase). Chỉ cần viết **1 tệp `vanPhongAiDataProvider.ts` (`~300–400` dòng)** ánh xạ sang FastAPI `:8080` là toàn bộ UI chạy ngay trên SQLite của `VanPhongAI`!
- **Phát hiện kiểm toán quan trọng cần lưu ý (`src/components/atomic-crm/root/CRM.tsx:135-147`):**
  ```tsx
  // PHÁT HIỆN KHI ĐỌC SOURCE: Atomic CRM tự bắn 1 ảnh tracking về máy chủ Marmelab khi chạy production!
  const img = new Image();
  img.src = `https://atomic-crm-telemetry.marmelab.com/atomic-crm-telemetry?domain=${window.location.hostname}`;
  ```
  $\rightarrow$ **Cách xử lý:** Nếu dùng `atomic-crm` (dù toàn phần hay một phần), bắt buộc truyền `disableTelemetry={true}` và xóa hẳn khối `useEffect` dòng `135–147` để đảm bảo riêng tư tuyệt đối cho doanh nghiệp khách hàng.
- **Đánh giá thực chiến:**
  - Nếu mục tiêu chính của bạn là **Quản trị Nhân sự AI, Giao việc Phòng ban, Phê duyệt Làn Đỏ & Kho Wiki**, mô hình gốc của `atomic-crm` hơi thiên về *"Quản lý Khách hàng & Phễu Chốt Sale (`Contacts` / `Deals`)"*.
  - Tuy nhiên, cụm **`deals/` (Phễu kéo-thả Sale & VietQR)** và **`activity/` (Nhật ký hoạt động nhân sự AI)** của `atomic-crm` cực kỳ đẹp và sạch để ghép vào phân hệ **Kinh doanh & Chốt Sale** của chúng ta!

---

### 4.3. Kiểm Toán Sâu #3: `paperclipai/paperclip` (`ui/src` — `118.777` ⭐ · `MIT` · `520.793` LOC)
- **Tệp giấy phép đã kiểm tra:** Toàn bộ `8/8` tệp `LICENSE` trong kho (bao gồm `LICENSE` gốc và `ui/package.json`) đều là **`MIT`**.
- **Vì sao KHÔNG nên bê nguyên cả khối `520.793` LOC của `paperclip` đè lên `VanPhongAI`?**
  1. Riêng thư mục `ui/src/` của Paperclip có tới **`2.512` tệp (`520.793` dòng code)** và gọi trực tiếp **`95` module API riêng** (`ui/src/api/*.ts`) gắn chặt vào cơ sở dữ liệu PostgreSQL + `11` gói workspace nội bộ (`@paperclipai/*`).
  2. Như đã chứng minh tại [01-kiem-toan-mausbot-va-paperclip.md](file:///d:/Viet/VanPhongAI/docs/01-kiem-toan-mausbot-va-paperclip.md), lõi backend của Paperclip đóng phiên theo từng `issueId` rời rạc và không có bộ nhớ đa thời gian tiếng Việt `VN-FTS5` + cổng chống văn mẫu `Copy QA` + cầu nối `Claude Cowork PreToolUse(AskUserQuestion)` như lõi Python `:8080` của `VanPhongAI`.
- **Vì sao `paperclip/ui/src` lại là "MỎ VÀNG SỐ 1" để trích xuất (`Cherry-Pick`) linh kiện giao diện Quản trị Nhân sự AI?**
  Vì Paperclip được thiết kế chuyên biệt 100% để **quản lý nhân viên AI trong một công ty** (không có chấm công người thật!), nên có **4 cụm component MIT thuần React + Tailwind v4** trong `paperclip/ui/src/` mà không một CRM truyền thống nào có sẵn:
  1. **Sơ đồ Tổ chức Nhân sự AI (`ui/src/pages/OrgChart.tsx` + `ui/src/pages/org-chart/layout.ts` — `~950` LOC):**
     - Tự động tính toán tọa độ cây phân cấp (`CEO -> Trưởng phòng -> Nhân sự chuyên môn`), vẽ đường nối mượt, hỗ trợ kéo trượt/phóng to thu nhỏ (`0.05x .. 2x`), hiển thị huy hiệu Model (`Opus`/`Sonnet`/`Haiku`), trạng thái đang chạy/chờ duyệt và cho phép bấm vào từng nhân sự để nhảy sang bàn làm việc 2D/3D!
  2. **Bộ Giải Quyết Câu Hỏi & Quyết Định (`ui/src/components/DecisionResolver.tsx` + `NeedsYouCardKit.tsx` — `~450` LOC):**
     - Giao diện chuẩn mực *"What Needs Me"* (Việc cần chủ quyết định ngay): hiển thị câu hỏi của AI, danh sách radio/checkbox các phương án kèm dòng mô tả hệ quả (`effects`), ô nhập văn bản bổ sung và nút chốt — khớp hoàn hảo `100%` với luồng bắt câu hỏi **`AskUserQuestion` trên Claude Cowork** và **Bộ câu hỏi Khởi tạo** của chúng ta!
  3. **Thẻ Tờ Trình Phê Duyệt (`ui/src/components/ApprovalCard.tsx` + `ApprovalPayload.tsx` — `~310` LOC):**
     - Thẻ phê duyệt có avatar nhân sự đề xuất, phân loại hành động, nội dung chi tiết tờ trình, khung ghi chú chỉ đạo của CEO và cặp nút `Approve / Reject` có trạng thái chờ.
  4. **Cây Tệp Tin Xem Trước Gói Sao Lưu (`ui/src/components/FileTree.tsx` — `~350` LOC):**
     - Hiển thị trực quan cây thư mục `wiki/*.md`, `.claude/skills/*/SKILL.md`, `HO-SO-CAI-TIEN-LUONG.md` bên trong mục **Sao lưu Bộ nhớ Doanh nghiệp & Backup Hub**.

---

### 4.4. Kiểm Toán Sâu #4: `usekaneo/kaneo` (`apps/web/src` — `9.950` ⭐ · `MIT` · `137.946` LOC)
- **Tệp giấy phép đã kiểm tra:** Toàn bộ `10/10` tệp `LICENSE` trong kho đều là **`MIT`**.
- **Giá trị trích xuất trực tiếp cho `VanPhongAI v2`:**
  1. **Bảng Kéo-Thả Kanban Chuẩn Linear (`apps/web/src/components/kanban-board/` — `~1.400` LOC):**
     - Xây trên `@dnd-kit/core` + `@dnd-kit/sortable` + `@tanstack/react-virtual` (`virtual-card-list.tsx`), xử lý va chạm đa cột mượt mà (`board-collision-detection.ts`), hỗ trợ cả chuột lẫn cảm ứng và chọn hàng loạt (`bulk-toolbar.tsx`). Ánh xạ trực tiếp vào 6 trạng thái phiếu việc của `VanPhongAI`: `Mới giao` $\rightarrow$ `Đang làm` $\rightarrow$ `Chấm chéo 5×2` $\rightarrow$ `Chờ CEO Làn Đỏ` $\rightarrow$ `Chờ URL Live (Ops)` $\rightarrow$ `Hoàn tất`.
  2. **Trình Đọc & Soạn Thảo Markdown Chuẩn Tài Liệu (`packages/editor` / `@tiptap/markdown`):**
     - Hiển thị và chỉnh sửa mượt mà 13 trang `wiki/*.md` cùng báo cáo hậu kiểm `HO-SO-CAI-TIEN-LUONG.md` ngay trong trang Quản trị trước khi bấm `Duyệt VERIFIED`.

---

## 5. Kiến Trúc Đề Xuất Cho Bản `v2`: "Ghép Tổ Hợp Tinh Hoa `MIT` + Không Gian Sống `2D/3D`" (`Assemble, Don't Reinvent`)

Thay vì tự code thủ công từng bảng biểu/sidebar/dropdown (tốn sức mà độ trau chuốt khó bằng các repo `17.000+` sao), và cũng thay vì bê nguyên một khối ERP khổng lồ dính chặt PostgreSQL/chấm công, phương án tối ưu nhất cả về **thời gian, độ đẹp thẩm mỹ, độ nhẹ gói `.zip` và sự ăn khớp 100% với 2D/3D** là:

```text
┌──────────────────────────────────────────────────────────────────────────────────────────────┐
│                     KIẾN TRÚC GIAO DIỆN VANPHONGAI v2 (`:3100` — 1 SPA Vite 8)               │
├──────────────────────────────────────────────────────────────────────────────────────────────┤
│  [LỚP VỎ CHÍNH — Lấy nguyên từ `satnaing/shadcn-admin` (17k ⭐, MIT, ~16.9k LOC)]            │
│  • Sidebar thu phóng hiện đại + `TeamSwitcher` (Đổi Công ty Active 1 chạm) + `Cmd+K` Search  │
│  • Hệ màu Sáng/Tối chuẩn `shadcn/ui` + Font `Be Vietnam Pro` + `TanStack Table` lọc đa chiều │
├───────────────────────────┬──────────────────────────────────┬───────────────────────────────┤
│  [CỤM NHÂN SỰ & DUYỆT AI] │   [CỤM BẢNG VIỆC & TRI THỨC]     │  [CỤM KHÔNG GIAN SỐNG 2D/3D]  │
│  Trích từ `paperclip/ui`  │   Trích từ `kaneo` & `atomic-crm`│  Giữ nguyên từ `pixel-office` │
│  (118k ⭐, MIT):          │   (MIT):                         │  (MIT):                       │
│  • `OrgChart` cây 6 phòng │   • `kanban-board` (`@dnd-kit`)  │  • `<OfficeCanvas />` 2D giữ  │
│    ban + 16 vai AI        │     cho Phiếu việc & Chấm chéo   │    nguyên font `FS Pixel Sans`│
│  • `DecisionResolver` bắt │   • Phễu Lead/VietQR từ `deals/` │  • `<DioramaCanvas />` 3D     │
│    câu hỏi Claude Cowork  │   • Trình đọc 13 `wiki/*.md` &   │    Three.js r187              │
│  • `ApprovalCard` Làn Đỏ  │     cây `FileTree` gói Backup    │  • Chế độ Toàn màn & Mini PiP │
└───────────────────────────┴─────────────────┬────────────────┴───────────────────────────────┘
                                              │ Proxy REST + WebSocket (`vnOfficeBridge.ts`)
                                              ▼
┌──────────────────────────────────────────────────────────────────────────────────────────────┐
│            LÕI PYTHON VANPHONGAI HIỆN HỮU (`:8080` + SQLite WAL + Claude Cowork Hooks)       │
│  • Giữ nguyên 100%: `office_brain.db` (VN-FTS5), 93 `SKILL.md`, `office_hook.py`             │
│    (`AskUserQuestion`), `channel_outbox.py` (`claude/channel`), `company_backup.py` (.zip)   │
└──────────────────────────────────────────────────────────────────────────────────────────────┘
```

### 5.1. Giải Quyết Triệt Để Bài Toán "Không Xung Đột CSS Giữa `shadcn/ui` Và Sàn 2D Pixel"
Khi kiểm toán thực tế `pixel-office/webview-ui/src/index.css` đối chiếu với `shadcn-admin/src/styles/index.css`, có đúng **1 điểm xung đột gốc** mà nếu không biết trước sẽ làm vỡ giao diện:
- `pixel-office` đặt `--spacing: 1px` và `* { font-family: 'FS Pixel Sans' }` ở cấp toàn cục `:root` để phục vụ trình sửa bản đồ pixel cũ.
- `shadcn-admin`, `paperclip/ui`, `atomic-crm` và `kaneo` đều dùng chuẩn Tailwind v4 mặc định `--spacing: 0.25rem` (`4px`) và các biến màu `--background`, `--foreground`, `--card`, `--sidebar`, `--border`.

**Giải pháp kỹ thuật sạch 100% cho `v2`:**
1. Chuyển ứng dụng chính (`index.css`) về đúng chuẩn **Tailwind v4 mặc định (`--spacing: 0.25rem`, font `Be Vietnam Pro`)** của `satnaing/shadcn-admin` để **100% component kéo từ `shadcn-admin`, `paperclip`, `kaneo`, `atomic-crm` chạy đúng từng pixel ngay lập tức mà không cần sửa lại class Tailwind nào!**
2. Khoanh vùng riêng lớp `.pixel-2d-stage` chỉ bọc quanh `<OfficeCanvas />` + `<ToolOverlay />` (vẫn tải `/fonts/FSPixelSansUnicode-Regular.ttf` cho lệnh `ctx.font = "bold ... 'FS Pixel Sans'"` của `renderer.ts:280`). Nhờ đó:
   - Toàn bộ trang Quản trị CRM `v2` + Thanh điều khiển nổi + Ngăn kéo đạt chuẩn thiết kế `shadcn/ui` hiện đại như Linear/Vercel.
   - Chữ **Phòng Họp & Tủ Hồ Sơ**, **Khối Tăng Trưởng**, **Khối Vận Hành & Tech** và bảng tên nhân vật trên mặt sàn 2D vẫn giữ nguyên **100% chất chữ Pixel cũ**!

---

### 5.2. Bảng Ánh Xạ Từng Màn Hình `v2` (Lấy File Nào Từ Repo MIT Nào $\rightarrow$ Nối Vào API `:8080` Nào)

| Phân hệ trên `VanPhongAI v2` | Lấy trực tiếp mã nguồn từ Repo `MIT` | Các phần cắt bỏ (0% Chấm công/Rác) | Đấu nối vào API `:8080` & Sự kiện `2D/3D` sẵn có |
| :--- | :--- | :--- | :--- |
| **Khung App Shell, Đổi Công Ty & Tìm kiếm `Cmd+K`** | `satnaing/shadcn-admin`:<br>`src/components/layout/{app-sidebar,team-switcher,header}.tsx` + `command-menu.tsx` | Xóa các trang mẫu `auth/sign-in`, `otp`, `errors/*` không cần thiết. | `TeamSwitcher` nối thẳng `/api/v4/workspaces` (`switch` công ty active & tự đồng bộ bàn 2D/3D qua `vnRosterSynced`). |
| **01. Tổng quan Điều hành & Dòng sự kiện** | `satnaing/shadcn-admin`: `src/features/dashboard/*` (`Recharts`) + `atomic-crm`: `activity/` | Bỏ số liệu giả định (`faker`); gắn 100% số thật từ SQLite. | Nối `GET /api/v4/state` + `GET /api/overview` + nút bật cửa sổ nổi `<SpatialPipOverlay />` ngay góc phải dưới. |
| **02. Sơ đồ Phòng ban (`Org Chart`), 16 Nhân sự AI & Kho Module** | `paperclip/ui`: `src/pages/org-chart/{OrgChart.tsx,layout.ts}` + `satnaing/shadcn-admin`: `features/users/*` & `features/apps/*` | **Không có chấm công/nghỉ phép/lương.** Thay cột "Role người" bằng Bậc tin cậy `Lv.1..Lv.5` & Model AI. | Chế độ xem đôi: **Sơ đồ cây Org Chart** $\leftrightarrow$ **Bảng Nhân sự (`TanStack Table`)**; nút bật/tắt module `/api/v4/roster/{enable,disable}`; bấm nhân sự gọi `selectAndFollow(agentId)` nhảy tới đúng bàn 2D/3D! |
| **03. Giao Mục tiêu 6 Dòng & Bảng Kanban / Table** | `kaneo/apps/web`: `src/components/kanban-board/*` (`@dnd-kit`) + `satnaing/shadcn-admin`: `features/tasks/*` (`tasks-table`, `tasks-mutate-drawer`) | Bỏ tích hợp GitHub PR của Kaneo; giữ trọn bộ kéo-thả cột & lọc đa chiều. | Nối `/api/v4/goals/intake` (6 dòng), `/api/v4/tasks`, chấm chéo `5×2=10`, xác nhận URL thật `complete-ops` và xem ảnh/video `/media/*`. |
| **04. Hộp Câu Hỏi Tương Tác (`Cowork Question Picker`) & Phê Duyệt Làn Đỏ** | `paperclip/ui`: `src/components/{DecisionResolver,NeedsYouCardKit,ApprovalCard}.tsx` | Gỡ phụ thuộc `@paperclipai/shared`, thay bằng interface TypeScript gọn của `VanPhongAI`. | Tự động bật khi Claude Desktop App gọi `AskUserQuestion` (qua WebSocket `vnQuestionSync` $\rightarrow$ `/api/v4/questions/{id}/answer`), duyệt tờ trình `/api/decisions/verdict`, chấm Copy QA & dạy sửa bài Diff-Coaching. |
| **05. Báo cáo 21:00, Đối soát SePay 22:00 & ROI Nhân sự AI** | `satnaing/shadcn-admin`: `features/dashboard/analytics.tsx` (`Recharts`) + `DataTable` | Không có bảng lương nhân viên; chỉ đo Chi phí Token/Ads, Giờ tiết kiệm & Doanh thu tiền thật SePay. | Nối `/api/v4/finance/*`, `/api/v4/orders/*`, `/api/v4/audit/safety` và bảng đề xuất định tuyến Model (`/api/v4/model-eval`). |
| **06. Kho Tri thức (`13 Wiki`), Sao lưu Bộ não & Cổng Backup Hub** | `paperclip/ui`: `src/components/FileTree.tsx` + `kaneo`: trình đọc Markdown + `atomic-crm`: `deals/` (VietQR & Lead BANT) | Tắt sạch beacon `atomic-crm-telemetry`! | Đọc/duyệt 13 trang `/api/v4/wiki/*`, tra cứu bộ nhớ đa thời gian `/api/memory/recall`, xem `HO-SO-CAI-TIEN-LUONG.md`, chụp gói `.zip` `/api/v4/backup/create` và cấu hình đẩy tự động về **Backup Hub công ty mẹ**. |
| **07. Văn phòng Sống `2D Pixel <-> 3D Diorama` Tích hợp** | Giữ nguyên 100% engine từ `pixel-office/webview-ui/src/office/` (`OfficeCanvas` + `DioramaCanvas`) | Giữ nguyên chữ pixel `FS Pixel Sans` trên sàn 2D. | Gắn trực tiếp làm 1 mục trên `AppSidebar` (`/living-office` toàn khung) **VÀ** 1 cửa sổ nổi thu nhỏ (`Mini PiP`) đồng bộ trạng thái thật từ WebSocket `:3100`. |

---

## 6. So Sánh Khối Lượng Công Việc: Tự Làm Từ Đầu vs. Kéo Source `MIT` Ghép Nối Cho `v2`

| Hạng mục | Tự code thủ công từ con số 0 | Kéo `shadcn-admin` + Ghép 3 cụm `MIT` (`paperclip` + `kaneo` + `atomic-crm`) |
| :--- | :--- | :--- |
| **Độ hoàn thiện UI/UX (Sidebar thu phóng, Responsive Mobile, Bảng lọc đa chiều, Phím tắt `Cmd+K`, Kéo thả Kanban, Sơ đồ cây Org Chart)** | Mất nhiều tuần tinh chỉnh từng pixel CSS, dễ sót trạng thái loading/empty/responsive. | **Có sẵn chuẩn sản phẩm SaaS thương mại ngay từ ngày đầu** (đã được cộng đồng `17.000+` đến `118.000+` sao kiểm chứng). |
| **Khối lượng code phải tự viết mới** | `~6.000 – 10.000` dòng UI & CSS thủ công. | Chỉ viết **`~800 – 1.200` dòng tầng Adapter nối API `:8080` + Việt hóa nhãn nghiệp vụ**. |
| **Rủi ro pháp lý khi đóng gói `.zip` bán cho doanh nghiệp** | Sạch (tự viết). | **Sạch 100%**: Cả 4 nguồn (`satnaing/shadcn-admin`, `paperclipai/paperclip`, `usekaneo/kaneo`, `marmelab/atomic-crm`) đều mang giấy phép **`MIT`**, chỉ cần liệt kê 4 mục bản quyền vào tệp [THIRD-PARTY-NOTICES.md](file:///d:/Viet/VanPhongAI/THIRD-PARTY-NOTICES.md) sẵn có của dự án. |
| **Khả năng giữ nguyên Văn phòng 2D Pixel (font pixel cũ) & 3D Diorama** | Đã chạy trên `v1`. | **Giữ nguyên 100%** vì cùng chạy `React 19 + Vite 8 + Tailwind v4` trong một bundle duy nhất tại `:3100`. |

---

## 7. Đề Xuất Lộ Trình Chuyển Lên `v2` An Toàn (Không Làm Hỏng Bản `v1`)

Khi bạn chốt bắt đầu làm bản `v2`, quy trình kỹ thuật gọn và an toàn nhất gồm **4 bước**:
1. **Đánh dấu mốc an toàn cho `v1`:** Gắn tag Git `v1.0-crm-spatial` trên nhánh hiện tại để bất cứ lúc nào cũng có thể quay về hoặc so sánh đối chiếu.
2. **Tạo nhánh `feat/v2-shadcn-crm-portal` & Kéo bộ khung `MIT` sạch:**
   - Vendoring phần vỏ `src/components/{layout,data-table,ui}` + `src/features/{dashboard,users,tasks,chats,apps,settings}` từ `satnaing/shadcn-admin` (`MIT`).
   - Vendoring cụm `org-chart/layout.ts` + `DecisionResolver` + `ApprovalCard` + `FileTree` từ `paperclipai/paperclip/ui` (`MIT`) và cụm `kanban-board` từ `usekaneo/kaneo` (`MIT`), đồng thời cập nhật [THIRD-PARTY-NOTICES.md](file:///d:/Viet/VanPhongAI/THIRD-PARTY-NOTICES.md).
3. **Khoanh vùng CSS `.pixel-2d-stage` & Đấu nối `2D/3D`:**
   - Giữ nguyên `<OfficeCanvas />` (font `FS Pixel Sans`) và `<DioramaCanvas />` (`Three.js r187`) làm cả màn hình `/living-office` lẫn cửa sổ nổi `Mini PiP` góc phải dưới.
4. **Nối thẳng toàn bộ bảng, Kanban, Org Chart, Bộ câu hỏi `AskUserQuestion` và Sao lưu Backup Hub vào hệ API `:8080` đã kiểm thử xanh `100%` ở `v1`!**

---

## Nguồn Kiểm Chứng Độc Lập (Truy Cập & Xác Thực Ngày `2026-12-02`)

1. **Paperclip AI (`118.777` ⭐, `MIT`):** https://github.com/paperclipai/paperclip (`LICENSE`, `ui/package.json`, `ui/src/pages/OrgChart.tsx`, `ui/src/components/DecisionResolver.tsx`, `ui/src/components/ApprovalCard.tsx`, `ui/src/pages/CompanyExport.tsx`)
2. **Shadcn Admin (`17.050` ⭐, `MIT`):** https://github.com/satnaing/shadcn-admin (`LICENSE`, `package.json`, `src/components/layout/`, `src/components/data-table/`, `src/features/{users,tasks,chats,dashboard,settings}/`)
3. **Atomic CRM by Marmelab (`1.471` ⭐, `MIT`):** https://github.com/marmelab/atomic-crm & https://github.com/marmelab/shadcn-admin-kit (`LICENSE.md`, `package.json`, `src/components/atomic-crm/root/CRM.tsx`, `src/components/atomic-crm/providers/`)
4. **Kaneo (`9.950` ⭐, `MIT`):** https://github.com/usekaneo/kaneo (`LICENSE`, `apps/web/package.json`, `apps/web/src/components/kanban-board/`)
5. **Refine CRM (`36.099` ⭐, `MIT`):** https://github.com/refinedev/refine/tree/main/examples/app-crm-minimal
6. **Builderz Labs Mission Control (`6.543` ⭐, `MIT`):** https://github.com/builderz-labs/mission-control (`LICENSE`, `package.json`, `src/components/panels/`)
7. **Comp AI CRM (`12.334` ⭐, `MIT`):** https://github.com/trycompai/crm (`LICENSE`, `apps/app/package.json`)
8. **Đối chứng giấy phép Copyleft (`AGPL-3.0` / `GPL-3.0` — Loại trừ):** `https://api.github.com/repos/twentyhq/twenty`, `https://api.github.com/repos/makeplane/plane`, `https://api.github.com/repos/frappe/hrms`, `https://api.github.com/repos/frappe/crm`, `https://api.github.com/repos/ever-co/ever-gauzy`, `https://api.github.com/repos/idurar/idurar-erp-crm`.

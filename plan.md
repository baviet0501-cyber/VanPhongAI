# Kế Hoạch Triển Khai Bản `v2` — Phương Án A (`satnaing/shadcn-admin` + `paperclip/ui` + `usekaneo/kaneo` + Văn Phòng `2D/3D`)

> **Phạm vi & Nguyên tắc bất biến:**
> 1. Bảo toàn nguyên vẹn bản **`v1`** tại mốc `4670ffd` (gắn tag `v1.0-crm-spatial` và giữ công tắc dự phòng `?ui=v1` để đối chiếu trực tiếp bất cứ lúc nào).
> 2. Làm việc trên nhánh mới `feat/v2-shadcn-crm-portal`.
> 3. **100% giấy phép `MIT` sạch thương mại** (`satnaing/shadcn-admin`, `paperclipai/paperclip/ui`, `usekaneo/kaneo`, `pixel-agents`), ghi nhận đầy đủ vào `THIRD-PARTY-NOTICES.md`.
> 4. **0% tính năng chấm công / ca kíp / bảng lương người thật** — toàn bộ giao diện xoay quanh điều hành **Đội ngũ Nhân sự AI trên Claude Desktop App (Cowork)**, Bộ nhớ Doanh nghiệp, Sao lưu Backup Hub và Không gian sống `2D Pixel / 3D Diorama`.
> 5. **Bảo toàn 100% chữ Pixel gốc (`FS Pixel Sans`)** cho tên các phòng ban và nhân vật trên mặt sàn 2D (`renderer.ts:280`).

---

## Kiến Trúc Tổng Thể Ghép Nối Bản `v2`

```mermaid
flowchart TB
  subgraph Browser["1 SPA Duy Nhất Tại :3100 (React 19.2 + Vite 8 + Tailwind CSS v4)"]
    direction TB
    Shell["Khung Vỏ PortalV2Shell (từ satnaing/shadcn-admin MIT)<br/>AppSidebar thu phóng · TeamSwitcher đổi Công ty · Cmd+K CommandMenu · Light/Dark"]
    
    subgraph Modules["7 Phân Hệ Quản Trị Doanh Nghiệp Nhân Sự AI (0% Chấm Công)"]
      M1["01. Tổng quan & Handoffs<br/>(shadcn-admin Dashboard + Recharts)"]
      M2["02. Phòng ban, Cây OrgChart & Kho Module/Skill<br/>(paperclip OrgChart + shadcn-admin Users/Apps)"]
      M3["03. Giao Mục Tiêu 6 Dòng & Kanban / Bảng Việc<br/>(kaneo @dnd-kit Kanban + shadcn-admin Tasks Drawer)"]
      M4["04. Hộp Câu Hỏi Cowork & Duyệt Làn Đỏ<br/>(paperclip DecisionResolver + ApprovalCard + Copy QA)"]
      M5["05. Báo Cáo 21:00, SePay 22:00 & ROI Model<br/>(shadcn-admin Analytics + Recharts + Safety Audit)"]
      M6["06. 13 Wiki, Bộ Nhớ VN-FTS5 & Cổng Backup Hub<br/>(paperclip FileTree + Markdown + Lead BANT)"]
      M7["07. Không Gian Văn Phòng Sống 2D Pixel / 3D Diorama<br/>(.pixel-2d-stage giữ font FS Pixel Sans + DioramaCanvas Three.js)"]
    end

    Shell --> M1 & M2 & M3 & M4 & M5 & M6 & M7
  end

  subgraph Bridge["Fastify Standalone Server (:3100 — vnOfficeBridge.ts)"]
    WS["WebSocket /ws (vnRosterSynced · vnQuestionSync · Choreography)"]
    Proxy["Reverse Proxy /api/v4/* · /api/* · /media/*"]
  end

  subgraph Core["Python FastAPI Core (:8080 — SQLite WAL + Claude Cowork Hooks)"]
    DB[("office_brain.db<br/>VN-FTS5 + Tasks + Trust + Questions + Backups")]
    WSReg[("workspaces.json<br/>Đa doanh nghiệp & Secrets tách rời")]
    Hub["Upstream Backup Hub<br/>(Đẩy gói .zip + HO-SO-CAI-TIEN-LUONG.md)"]
  end

  Browser <--> WS
  Browser <--> Proxy
  Proxy <--> Core
  Core --> DB & WSReg & Hub
```

---

## Giai Đoạn 1 — Đóng Băng Mốc `v1`, Tạo Nhánh `v2` & Bổ Sung 3 Endpoint Nhẹ Cho `TeamSwitcher` / `Kho Skill`

### 1.1. Chốt mốc Git an toàn cho `v1`
- Commit tài liệu nghiên cứu `docs/16-nghien-cuu-repo-mit-crm-quan-tri-nhan-su-ai-v2-2026.md`, gắn tag `v1.0-crm-spatial`, và chuyển sang nhánh mới `feat/v2-shadcn-crm-portal`.
- Giữ nguyên thư mục `pixel-office/webview-ui/src/crm/*` của `v1` (có thể mở lại bằng tham số `?ui=v1`) để toàn bộ `517` unit test hiện hữu tiếp tục xanh `100%`.

### 1.2. Mở rộng nhẹ `src/ai_office/webapp/server.py` (Nối `TeamSwitcher` & Kho `SKILL.md`)
Các hàm quản lý đa công ty đã có sẵn trong `src/ai_office/workspace_manager.py` (`list_registered_companies`, `switch_active_company`, `init_company_workspace`), chỉ cần mở thêm 3 route REST mỏng dưới `/api/v4/*` (tự động đi qua proxy sẵn có của `vnOfficeBridge.ts`):
- **[MODIFY] `src/ai_office/webapp/server.py`**:
  1. `GET /api/v4/workspaces`: Trả danh sách các doanh nghiệp đã đăng ký trong `workspaces.json` kèm doanh nghiệp đang mở hiện tại (`active_company`, `company_slug`, `display_name`, `industry_template`, `enabled_modules`).
  2. `POST /api/v4/workspaces/switch`: Chốt WAL của doanh nghiệp cũ (`switch_active_company(slug)`), trỏ nóng `app.state.office_root` / `app.state.store` / `app.state.ops` sang doanh nghiệp mới và gọi `_push_roster_sync` sang `:3100` để mặt sàn 2D/3D đổi đội hình ngay lập tức.
  3. `GET /api/v4/skills`: Liệt kê danh sách kỹ năng `.claude/skills/*/SKILL.md` của doanh nghiệp hiện tại (tên skill, mô tả tóm tắt từ YAML frontmatter, trạng thái `customized` so với `luu-tru/khuon-goc`) để hiển thị trong lưới **Kho Vai & Kỹ Năng AI**.
- **[MODIFY] `tests/test_webapp.py`**:
  - Viết test kiểm chứng `GET /api/v4/workspaces`, `POST /api/v4/workspaces/switch` và `GET /api/v4/skills` với tiếng Việt NFC.

---

## Giai Đoạn 2 — Hạ Tầng Dependency, Cách Ly CSS Pixel/Shadcn & Cấu Hình Lint/TS

### 2.1. Cài đặt gói UI nhẹ chuẩn `MIT` trong `pixel-office/webview-ui/package.json`
- **[MODIFY] `pixel-office/webview-ui/package.json`**:
  - Thêm các gói thuần client tương thích React 19 + Vite 8 (không cài Next.js, không cài Supabase, không cài gói C++ `node-gyp`):
    - Giao diện `shadcn/ui` & biểu tượng: `lucide-react`, `clsx`, `tailwind-merge`, `class-variance-authority`, `cmdk`, `@radix-ui/react-avatar`, `@radix-ui/react-checkbox`, `@radix-ui/react-collapsible`, `@radix-ui/react-dialog`, `@radix-ui/react-dropdown-menu`, `@radix-ui/react-label`, `@radix-ui/react-popover`, `@radix-ui/react-radio-group`, `@radix-ui/react-scroll-area`, `@radix-ui/react-select`, `@radix-ui/react-separator`, `@radix-ui/react-slot`, `@radix-ui/react-switch`, `@radix-ui/react-tabs`, `@radix-ui/react-tooltip`.
    - Bảng lọc đa chiều, Kéo-thả Kanban & Biểu đồ điều hành: `@tanstack/react-table`, `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities`, `recharts`.
  - *Lưu ý thiết kế:* Không dùng `@tanstack/react-router` codegen để giữ nguyên cơ chế đóng gói 1 bundle tĩnh (`base: './'`) chạy đồng thời cho cả `:3100` Standalone, `?token=...` và VS Code Webview.

### 2.2. Cách ly CSS tuyệt đối giữa `shadcn/ui` (`4px` / `rem`) và Mặt sàn 2D Pixel (`1px` / `FS Pixel Sans`)
Qua kiểm tra thực tế `pixel-office/webview-ui/src/index.css` (dòng `72–90`), `@theme inline { --spacing: 1px; }` hiện biên dịch cứng `1px` vào mọi class Tailwind, làm các component `shadcn/ui` bị co nhỏ 4 lần nếu không tách biến động.
- **[MODIFY] `pixel-office/webview-ui/src/index.css`**:
  - Chuyển `--spacing` và `--text-*` từ `@theme inline` sang `@theme` động (mặc định `:root` vẫn giữ nguyên `--spacing: 1px`, `--text-base: 22px` và `font-pixel` nên toàn bộ `EditorToolbar`, `SettingsModal`, `BottomToolbar` và mặt sàn 2D không thay đổi dù chỉ 1 pixel!).
- **[NEW] `pixel-office/webview-ui/src/portal-v2/styles/portal-v2.css`**:
  - Định nghĩa vùng `.vn-v2-portal` và các portal nổi của Radix (`[data-slot="dialog-portal"]`, `[data-slot="sheet-portal"]`, `[data-radix-popper-content-wrapper]`) với `--spacing: 0.25rem` (`4px`), thang chữ `rem` chuẩn SaaS, font `'Be Vietnam Pro', 'Inter', system-ui, sans-serif` và bộ biến màu OKLCH Sáng/Tối của `satnaing/shadcn-admin` (`--background`, `--foreground`, `--card`, `--primary`, `--muted`, `--border`, `--sidebar-*`).
  - Định nghĩa vùng `.pixel-2d-stage` bọc quanh `<OfficeCanvas />` và `<ToolOverlay />` bên trong cửa sổ `Mini PiP` để khôi phục `--spacing: 1px` và font `'FS Pixel Sans'` cho sàn 2D.

### 2.3. Path Alias `@v2/*` & Quy tắc ESLint
- **[MODIFY] `pixel-office/webview-ui/tsconfig.app.json` & `vite.config.ts`**:
  - Khai báo alias `@v2/*` $\rightarrow$ `./src/portal-v2/*`.
- **[MODIFY] `pixel-office/webview-ui/eslint.config.js`**:
  - Tắt 3 rule đặc thù game pixel (`pixel-agents/no-inline-colors`, `pixel-agents/pixel-shadow`, `pixel-agents/pixel-font`) riêng cho thư mục `src/portal-v2/**/*.{ts,tsx}`, giữ nguyên kiểm tra chặt TypeScript, React Hooks và `simple-import-sort`.

---

## Giai Đoạn 3 — Kéo Source Chuẩn `MIT` & Cập Nhật Bản Quyền `THIRD-PARTY-NOTICES.md`

Clone nông (`git clone --depth 1`) 3 kho nguồn vào thư mục tạm ngoài workspace (xóa sạch thư mục tạm sau khi trích xuất, không tạo submodule rác), rút đúng các cụm mã nguồn tinh hoa vào `pixel-office/webview-ui/src/portal-v2/`:

1. **Từ `satnaing/shadcn-admin` (`MIT`):**
   - **[NEW] `src/portal-v2/lib/utils.ts`**: Hàm `cn(...)` (`clsx` + `tailwind-merge`).
   - **[NEW] `src/portal-v2/components/ui/*`**: Bộ 20 component gốc chuẩn `shadcn/ui` Tailwind v4 (`button`, `badge`, `card`, `dialog`, `sheet`, `dropdown-menu`, `command`, `popover`, `select`, `tabs`, `table`, `input`, `textarea`, `checkbox`, `radio-group`, `switch`, `scroll-area`, `separator`, `tooltip`, `avatar`, `sidebar`).
   - **[NEW] `src/portal-v2/components/layout/*`**: `PortalSidebar.tsx` (thu gọn ra thanh icon / mở rộng đầy đủ), `CompanySwitcher.tsx` (chuyển thể từ `team-switcher.tsx`), `PortalHeader.tsx`, `CommandPalette.tsx` (chuyển thể từ `command-menu.tsx`, bấm `Ctrl+K` / `Cmd+K` tìm tức thì nhân sự AI, phiếu việc, trang Wiki, tờ trình Làn Đỏ hoặc nhảy tới bàn 2D/3D).
   - **[NEW] `src/portal-v2/components/data-table/*`**: `DataTableToolbar.tsx`, `DataTableFacetedFilter.tsx`, `DataTableColumnHeader.tsx`, `DataTablePagination.tsx`, `DataTableViewOptions.tsx`.
2. **Từ `paperclipai/paperclip/ui` (`MIT`):**
   - **[NEW] `src/portal-v2/components/org-chart/orgChartLayout.ts` & `OrgChartCanvas.tsx`**: Thuật toán dàn trang cây phân cấp tự động + khung vẽ pan/zoom mượt mà (`Ban Điều Hành` $\rightarrow$ `6 Phòng ban` $\rightarrow$ `16+ Vai AI`), gỡ bỏ phụ thuộc `@paperclipai/shared` và nối thẳng vào `RosterRoleItem` + `TrustRosterItem` + nút `[Xem bàn 2D/3D]`.
   - **[NEW] `src/portal-v2/components/decisions/DecisionResolverCard.tsx` & `NeedsYouModal.tsx`**: Chuyển thể từ `DecisionResolver.tsx` + `NeedsYouCardKit.tsx` để hiển thị cực đẹp hộp chọn phương án mỗi khi Claude Desktop App gọi `AskUserQuestion` (hỗ trợ chọn 1, chọn nhiều, ghi chú riêng, giao quyền Claude tự quyết).
   - **[NEW] `src/portal-v2/components/decisions/RedLaneApprovalCard.tsx`**: Chuyển thể từ `ApprovalCard.tsx` cho tờ trình Làn Đỏ (`DEC-*`).
   - **[NEW] `src/portal-v2/components/file-tree/WorkspaceFileTree.tsx`**: Chuyển thể từ `FileTree.tsx` để duyệt trực quan 13 trang `wiki/*.md`, `.claude/skills/*/SKILL.md` và nội dung gói sao lưu `.zip`.
3. **Từ `usekaneo/kaneo/apps/web` (`MIT`):**
   - **[NEW] `src/portal-v2/components/kanban/KanbanBoard.tsx` & `KanbanColumn.tsx` & `KanbanTaskCard.tsx`**: Chuyển thể từ `kanban-board/*` (`@dnd-kit/core` + `@dnd-kit/sortable`), hỗ trợ kéo-thả phiếu việc mượt mà qua 5 cột nghiệp vụ của `VanPhongAI`.
4. **Ghi nhận giấy phép:**
   - **[MODIFY] `THIRD-PARTY-NOTICES.md`**: Bổ sung mục bản quyền và toàn văn giấy phép `MIT` của `satnaing/shadcn-admin`, `paperclipai/paperclip` và `usekaneo/kaneo`.

---

## Giai Đoạn 4 — Lắp Ráp 7 Phân Hệ Nghiệp Vụ `VanPhongAI v2` & Đấu Nối `2D/3D` + `:8080`

Tái sử dụng và mở rộng tầng gọi API đã kiểm chứng tại `src/crm/crmApi.ts` sang `src/portal-v2/api/portalApi.ts`:

### 4.1. Khung Vỏ Chính (`src/portal-v2/PortalV2App.tsx`)
- Tích hợp `PortalSidebar` + `CompanySwitcher` (`/api/v4/workspaces`) + `PortalHeader` + `CommandPalette` (`Ctrl+K` / `Cmd+K`).
- Thanh chuyển chế độ không gian ngay trên Header:
  - **`Quản trị CRM`** (`crm`) — toàn màn hình quản trị.
  - **`Kèm Mini 2D/3D`** (`crm_pip`) — vừa làm việc trên bảng biểu vừa mở cửa sổ nổi `<SpatialPipOverlay />` góc dưới phải (đổi nhanh `2D Pixel` $\leftrightarrow$ `3D Diorama`).
  - **`Không gian 2D/3D`** (`spatial`) — phóng toàn màn hình Văn phòng sống 2D/3D.
- Tự động bật `NeedsYouModal` (`DecisionResolverCard`) ngay khi có câu hỏi `AskUserQuestion` từ Claude Desktop App qua WebSocket `vnQuestionSync` (giữ nguyên cơ chế chống nháy câu hỏi cũ `combinedResolvedIds` đã sửa ở `v1`) và tích hợp `OnboardingWizard` cho doanh nghiệp mới.

### 4.2. Phân Hệ 01 — Tổng Quan Điều Hành (`src/portal-v2/features/overview/OverviewPage.tsx`)
- 4 thẻ KPI chuẩn `shadcn-admin` (Nhân sự AI Active & Bậc tin cậy trung bình, Tiến độ Phiếu việc, Hàng đợi Cần Chủ Quyết Định, Lãi ròng / ROI ước tính).
- Biểu đồ `Recharts` (Phân bổ công việc theo 6 phòng ban & Đối chiếu Chi phí AI/Ads so với Doanh thu SePay).
- Bảng Bàn giao Liên phòng ban (`ops/STATE.md` handoffs), Thư viện Ấn phẩm Chiến dịch (`/media/*`) và Hộp Lệnh Nhanh báo `＠[CEO]` qua `claude/channel`.

### 4.3. Phân Hệ 02 — Phòng Ban, Cây Nhân Sự AI & Kho Module/Skill (`src/portal-v2/features/workforce/WorkforcePage.tsx`)
- **0% chấm công / nghỉ phép / bảng lương.** Gồm 3 tab chuyên sâu:
  1. **Sơ đồ Cây Tổ Chức (`OrgChartCanvas` từ `paperclip`):** Nhìn toàn cảnh `Ban Điều Hành` $\rightarrow$ `6 Phòng ban` $\rightarrow$ `16+ Nhân sự AI`, hiển thị model (`Opus`/`Sonnet`/`Haiku`), bậc tin cậy `Lv.1..Lv.5`, số việc đang chạy; bấm vào thẻ nhân sự nhảy thẳng camera tới bàn làm việc `2D/3D` (`onJumpToAgentDesk`).
  2. **Danh Bạ & Thang Tin Cậy (`DataTable` từ `shadcn-admin/users`):** Lọc đa chiều theo Phòng ban, Nhóm (`Lõi 6 vai` / `Module mở rộng`), Model, Bậc `Lv.1..Lv.5`; nút nâng bậc tin cậy (`/api/v4/trust/promote`) và cầu chì hạ bậc khi vi phạm (`/api/v4/trust/incident`).
  3. **Kho Module Nhân Sự & `SKILL.md` (`Apps Grid` từ `shadcn-admin/apps`):** Bật/tắt trực tiếp các vai mở rộng `#7..#16+` (`/api/v4/roster/enable` & `/disable` — tự động thêm/bớt nhân vật trên sàn 2D/3D!) kèm bộ lọc tra cứu toàn bộ kỹ năng `SKILL.md` của doanh nghiệp (`/api/v4/skills`).

### 4.4. Phân Hệ 03 — Giao Mục Tiêu 6 Dòng & Bảng Việc Kanban / Table (`src/portal-v2/features/tasks/TasksPage.tsx`)
- Chuyển đổi 1 chạm giữa **Bảng Kéo-Thả Kanban 5 Cột (`kaneo` `@dnd-kit`)** và **Bảng Dữ Liệu Lọc Đa Chiều (`shadcn-admin` `DataTable`)**:
  - 5 cột Kanban: `Mới giao` $\rightarrow$ `Đang làm / Có nháp` $\rightarrow$ `Đã chấm chéo 5×2` $\rightarrow$ `Chờ CEO / Chờ URL Live` $\rightarrow$ `Hoàn tất`.
- Ngăn kéo trượt `Sheet` (`shadcn-admin` `tasks-mutate-drawer`):
  - Form **Giao Mục Tiêu 6 Dòng** (`/api/v4/goals/submit` tạo chuỗi phiếu việc tự động).
  - Form **Nộp nháp / Chấm chéo ngược `5×2=10`** (`/api/v4/tasks/peer-review`) và **Dán URL nghiệm thu thật** (`/api/v4/tasks/{code}/complete-ops`), kèm nút quét việc nghẽn quá 3 giờ (`/api/v4/tasks/scan-3h`).

### 4.5. Phân Hệ 04 — Trung Tâm Quyết Định `AskUserQuestion` & Phê Duyệt Làn Đỏ (`src/portal-v2/features/approvals/ApprovalsPage.tsx`)
- **Khu vực 1 — Câu hỏi AI đang chờ trả lời (`DecisionResolverCard` từ `paperclip`):** Xử lý toàn bộ các câu hỏi do Claude Desktop App đẩy sang khi nhân sự AI cần hỏi ý kiến chủ doanh nghiệp.
- **Khu vực 2 — Tờ trình Làn Đỏ (`RedLaneApprovalCard` từ `paperclip`):** Duyệt chi tiêu, xuất bản bài, bật ngân sách Ads (`/api/decisions/verdict`).
- **Khu vực 3 — Trạm Kiểm Duyệt Giọng Văn `Copy QA` & Dạy Sửa Bài `Diff-Coaching`:** Chấm điểm chống văn mẫu tiếng Việt (`/api/qa/verify-copy`) và lưu quy tắc sửa bài tái diễn `N >= 2` (`/api/coaching/learn`).

### 4.6. Phân Hệ 05 — Báo Cáo Điều Hành, Đối Soát SePay & Tối Ưu Model (`src/portal-v2/features/finance/FinanceReportsPage.tsx`)
- Biểu đồ `Recharts` + bảng `DataTable` theo dõi Chi phí Bộ não AI / Quảng cáo / Công cụ (`/api/v4/finance/cost`), Tạo mã đơn hàng VietQR & Đối soát SePay (`/api/v4/orders/create`, `/api/v4/health-checkout`).
- Bảng **Định tuyến Model Thông minh** (`Opus` / `Sonnet` / `Haiku` — `/api/v4/model-eval` & `/apply`) và bảng **Kiểm toán An toàn Không gian làm việc** (`/api/v4/audit/safety`).

### 4.7. Phân Hệ 06 — Kho Tri Thức `13 Wiki`, Bộ Nhớ Doanh Nghiệp, Cổng Backup Hub & Phễu Sale (`src/portal-v2/features/knowledge-backup/KnowledgeBackupPage.tsx`)
- **Cây Hồ Sơ & 13 Trang Wiki (`WorkspaceFileTree` từ `paperclip`):** Chọn từng trang `wiki/*.md` bên cây trái, đọc nội dung Markdown bên phải và bấm `Duyệt VERIFIED` (`/api/v4/wiki/approve`).
- **Tra cứu Bộ nhớ Đa thời gian (`VN-FTS5`):** Tìm kiếm sự thật theo phòng ban và mốc thời gian `as_of` (`/api/memory/recall`).
- **Sao lưu Bộ nhớ Doanh nghiệp & Đẩy về Backup Hub Công ty mẹ:**
  - Xem trực tiếp báo cáo `HO-SO-CAI-TIEN-LUONG.md` (các skill hay trượt chấm chéo, lỗi lặp nhiều nhất, bài học huấn luyện của riêng doanh nghiệp — `/api/v4/backup/retrospective`).
  - Bấm chụp gói sao lưu nóng `.zip` (SQLite `sqlite3.backup()` an toàn + `wiki/` + `ops/` + `.claude/skills/`), tải `.zip` về máy hoặc cấu hình URL + Token đẩy tự động về **Backup Hub trung tâm** (`/api/v4/backup/create`, `/config`, `/sync`).
- **Trợ lực Chốt Sale (`VN-CHAMP-BANT` & Kịch bản Phản đối):** Chấm điểm khách hàng tiềm năng (`/api/sales/score-lead`) và tạo nháp trả lời chống lộ PII (`/api/v4/sales/draft-reply`).

### 4.8. Nối `PortalV2App` vào `pixel-office/webview-ui/src/App.tsx`
- **[MODIFY] `pixel-office/webview-ui/src/App.tsx`**:
  - Khi ở chế độ `crm` hoặc `crm_pip`, mặc định hiển thị `<PortalV2App />` (nếu URL có `?ui=v1` thì hiển thị `<CrmAppShell />` của `v1`).
  - Bọc `<OfficeCanvas />` bên trong `<SpatialPipOverlay />` bằng `<div className="pixel-2d-stage w-full h-full">` để bảo toàn tuyệt đối khoảng cách `1px` và chữ pixel `FS Pixel Sans` trên mặt sàn 2D.

---

## Kế Hoạch Kiểm Thử & Nghiệm Thu (`Verification Plan`)

### 1. Kiểm thử Tự động (Backend Python + Frontend Unit + Build + Lint)
Chạy tuần tự và đảm bảo xanh `100%`:
```powershell
# 1. Kiểm thử Python Backend (bao gồm /api/v4/workspaces, /api/v4/skills, backup & question hook)
.\.venv\Scripts\python.exe -m pytest tests/test_webapp.py tests/test_company_backup.py tests/test_office_questions_and_channel.py -q

# 2. Kiểm tra TypeScript, ESLint và bộ Vitest (517 test cũ + bộ test mới cho PortalV2App, OrgChart, Kanban, DecisionResolver)
cd pixel-office/webview-ui
npm run lint
npm test
cd ..
npm run compile
```

### 2. Kiểm thử Trực quan Trên Trình Duyệt Thật (`:8080` + `:3100`)
Khởi chạy lại máy chủ `:8080` + `:3100` trên dữ liệu doanh nghiệp mẫu và xác nhận trực quan bằng ảnh chụp màn hình:
1. **Giao diện `PortalV2App` (Sáng & Tối):** Sidebar `shadcn-admin` đóng/mở mượt, `CompanySwitcher` hiển thị đúng công ty active, `Ctrl+K` mở bảng lệnh nhanh, không bị co chữ `1px`.
2. **Phân hệ Nhân sự AI (`OrgChart` + `DataTable` + `Kho Module`):** Sơ đồ cây 6 phòng ban vẽ đúng đường nối, không có bất kỳ mục chấm công/lương người thật nào; bấm `[Xem bàn 2D/3D]` mở cửa sổ nổi và zoom đúng vào nhân sự đó.
3. **Phân hệ Bảng Việc (`Kanban` `@dnd-kit` + `Drawer`):** Kéo thả phiếu việc giữa các cột hoạt động trơn tru, mở Drawer tạo mục tiêu 6 dòng thành công.
4. **Hộp câu hỏi `AskUserQuestion` (`DecisionResolverCard`) & Sao lưu `Backup Hub` (`WorkspaceFileTree`):** Hiển thị và trả lời câu hỏi từ Claude Cowork không bị nháy lặp; duyệt cây Wiki và tạo gói sao lưu `.zip` thành công.
5. **Mặt sàn `2D Pixel` & `3D Diorama`:** Chữ **Phòng Họp & Tủ Hồ Sơ**, **Khối Tăng Trưởng**, **Khối Vận Hành & Tech** và bảng tên nhân vật trên sàn 2D giữ nguyên `100%` font chữ Pixel cũ sắc nét.

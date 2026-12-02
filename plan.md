# Kế Hoạch Triển Khai Thiết Kế Thống Nhất Giao Diện Điện Thoại & Cửa Sổ Thu Nhỏ — Phương Án A (`Adaptive Shell @container` + `Resizable Split-Pane` + `OS Document PiP` + `Vaul 3-Snap` + `Credenza`)

> **Căn cứ nghiên cứu:** Báo cáo kiểm toán mã nguồn [docs/17-nghien-cuu-repo-mit-mobile-va-cua-so-thu-nho-v2-2026.md](./docs/17-nghien-cuu-repo-mit-mobile-va-cua-so-thu-nho-v2-2026.md) (`commit 4e43b86`).
>
> **Nguyên tắc bất biến:**
> 1. **Bảo toàn 100% mốc `v1`** (`tag v1.0-crm-spatial`, tham số dự phòng `?ui=v1` giữ nguyên `<CrmAppShell />` và bộ test cũ).
> 2. **100% thư viện & mã nguồn tham chiếu chuẩn `MIT` thương mại sạch** (`bvaughn/react-resizable-panels`, `emilkowalski/vaul`, `redpangilinan/credenza`, `paperclipai/paperclip/ui`, `ln-dev7/circle`, `sadmann7/tablecn`), ghi nhận đầy đủ vào `THIRD-PARTY-NOTICES.md`. Tuyệt đối không dùng `dockview` hay `square-ui` (`NOASSERTION`).
> 3. **0% chấm công / ca kíp / bảng lương người thật** — toàn bộ giao diện phục vụ điều hành Đội ngũ Nhân sự AI trên Claude Desktop App (Cowork), Bộ nhớ Doanh nghiệp, Sao lưu Backup Hub và Không gian sống `2D Pixel / 3D Diorama`.
> 4. **Bảo toàn 100% font chữ Pixel gốc (`FS Pixel Sans`)** cho tên phòng ban và nhân vật trên mặt sàn 2D (`.pixel-2d-stage`), đồng thời giữ nguyên quy tắc chuyển chế độ `2D` mặc định và bảo toàn trạng thái `2D`/`3D` khi nhảy qua các nhân vật khác nhau.

---

## 1. Kiến Trúc Đích 4 Nấc Khung Nhìn & Không Gian 2D/3D Không Che Khuất

```mermaid
flowchart TB
  subgraph AdaptiveShell["PortalV2App — Vỏ Tự Thích Ứng 4 Nấc + Tailwind v4 @container"]
    direction TB
    Hook["useAdaptiveViewport()<br/>mobile (<640px) · compact (640-1079px) · desktop (1080-1439px) · wide (>=1440px)"]
    Sidebar["PortalSidebar<br/>Tự thu về Thanh Icon 48px ở dải 640-1079px (+208px diện tích!)<br/>Có nút mở tay SidebarTrigger & Ctrl+B"]
    MainContainer["Vùng Nội Dung Chính (@container/main)<br/>Tự co lưới KPI, Bảng, Cây Tổ chức & Wiki theo chiều rộng THỰC TẾ còn lại"]
    Modals["Hợp Nhất 100% Hộp Thoại Bằng <Credenza /> (MIT)<br/>Desktop (>=768px): Dialog / Sheet | Mobile & Cửa sổ hẹp (<768px): Vaul Bottom Drawer"]
  end

  subgraph SpatialHost["SpatialWorkspaceHost — 0% Hộp Nổi Đè Chữ CRM"]
    DesktopSplit["Máy tính (>=1024px):<br/>react-resizable-panels Chia Ngang (CRM 62% | 2D/3D 38%) + Nút thu gọn 36px"]
    CompactSplit["Cửa sổ thu nhỏ cạnh Claude (640-1023px):<br/>react-resizable-panels Tự xoay Chia Dọc (CRM 60% / 2D/3D 40%) + Nút thu gọn 36px"]
    OsPip["Vũ khí Đặt cạnh Claude Desktop:<br/>[⧉ Tách cửa sổ nổi Always-on-Top] (window.documentPictureInPicture)<br/>Di chuyển trực tiếp DOM <canvas> không mất ngữ cảnh WebGL Three.js"]
    MobileSnap["Điện thoại (<640px):<br/>Vaul Bottom Sheet 3 Nấc Dừng (56px Thanh trạng thái · 48% Xem nửa màn modal=false · 92% Toàn màn)"]
  end

  AdaptiveShell --> SpatialHost
```

---

## 2. Chặng 1 — Hạ Tầng Dependency `MIT`, Vỏ Tự Thích Ứng 4 Nấc (`@container`) & Hợp Nhất Hộp Thoại `<Credenza />`

### 2.1. Cài đặt gói chuẩn `MIT` & ghi nhận bản quyền
- **[MODIFY] `pixel-office/webview-ui/package.json`**:
  - Cài đặt đúng 2 gói siêu nhẹ chuẩn `MIT` tương thích React 19:
    - `react-resizable-panels` (`^4.27.0` hoặc bản ổn định mới nhất cho React 19, `~14 kB` gzip, `MIT`).
    - `vaul` (`^1.1.2`, `~7 kB` gzip, `MIT`).
- **[MODIFY] `THIRD-PARTY-NOTICES.md`**:
  - Bổ sung ghi nhận giấy phép `MIT` của `bvaughn/react-resizable-panels`, `emilkowalski/vaul`, `redpangilinan/credenza` và `ln-dev7/circle`.

### 2.2. Hook đo khung nhìn 4 nấc, chiều rộng khung chứa & bàn phím ảo
- **[NEW] `pixel-office/webview-ui/src/portal-v2/hooks/useAdaptiveViewport.ts`**:
  - `useAdaptiveViewport()`: trả về `{ tier: 'mobile' | 'compact' | 'desktop' | 'wide', width, isMobile, isCompactWindow, isNarrowModal }` (`isNarrowModal = width < 768`).
  - `useContainerWidth(ref)`: dùng `ResizeObserver` đo chiều rộng thực tế (tính bằng `px`) của khung chứa sau khi đã trừ Sidebar và khung chia đôi `2D/3D` (khuôn mẫu từ `paperclip/ui/src/components/Layout.tsx`).
  - `useVisualViewportOffset()`: lắng nghe `window.visualViewport` trên iOS/Android để đẩy chân `Drawer` lên trên bàn phím ảo khi gõ câu trả lời `AskUserQuestion` hoặc form 6 dòng.

### 2.3. Bộ linh kiện `<Drawer />` (`Vaul`) & `<Credenza />` (`Dialog` $\leftrightarrow$ `Bottom Sheet`)
- **[NEW] `pixel-office/webview-ui/src/portal-v2/components/ui/drawer.tsx`**:
  - Bọc `vaul` (`Drawer.Root`, `Drawer.Portal`, `Drawer.Overlay`, `Drawer.Content`, `Drawer.Handle`, `Drawer.Header`, `Drawer.Footer`, `Drawer.Title`, `Drawer.Description`), gắn `data-slot="drawer-overlay"` & `data-slot="drawer-content"`, hỗ trợ đầy đủ `snapPoints`, `activeSnapPoint`, `setActiveSnapPoint` và `modal={false}`.
- **[NEW] `pixel-office/webview-ui/src/portal-v2/components/ui/credenza.tsx`**:
  - Chuyển thể từ `redpangilinan/credenza` (`MIT`):
    - Khi cửa sổ `>= 768px`: hiển thị `<Dialog />` (hoặc `<Sheet side="right" />` nếu truyền `desktopVariant="sheet"`).
    - Khi cửa sổ `< 768px` (điện thoại hoặc cửa sổ thu hẹp): tự động hiển thị `<Drawer />` trượt từ đáy lên có thanh nắm vuốt tay, giới hạn `max-h-[90dvh]` và cuộn mượt phần thân.
- **[MODIFY] `pixel-office/webview-ui/src/portal-v2/styles/portal-v2.css`**:
  - Thêm selector `[data-slot='drawer-overlay']`, `[data-slot='drawer-content']` vào hệ token OKLCH Sáng/Tối của `.vn-v2-portal` để mọi ngăn kéo `Vaul` render qua Portal nhận đúng thang `--spacing: 0.25rem`, màu nền và font `Be Vietnam Pro`.
  - Thêm quy tắc hỗ trợ cửa sổ con `Document Picture-in-Picture` và vùng an toàn `env(safe-area-inset-bottom)`.

### 2.4. Tự thu gọn `Sidebar` ở dải `640px – 1079px` & Hợp nhất 5 hộp thoại về `<Credenza />`
- **[NEW] `pixel-office/webview-ui/src/portal-v2/components/onboarding/OnboardingModalV2.tsx`**:
  - Chuyển hộp `Bộ câu hỏi Khởi tạo Doanh nghiệp` sang giao diện `shadcn/ui` bọc trong `<Credenza />` cho `v2` (loại bỏ hoàn toàn lớp `.crm-modal` cũ của `v1` khỏi `PortalV2App.tsx`, trong khi vẫn giữ nguyên `OnboardingWizard.tsx` cho `?ui=v1`).
- **[MODIFY] `pixel-office/webview-ui/src/portal-v2/PortalV2App.tsx` & `PortalHeader.tsx`**:
  - Tự động điều khiển trạng thái `open` của `SidebarProvider` theo nấc khung nhìn: khi cửa sổ thu vào dải `640px – 1079px` (`compact` — chia đôi màn hình đặt cạnh Claude Desktop App), `Sidebar` **tự động thu về chế độ `icon` (`48px`)**, trả lại ngay `+208px` chiều ngang cho bảng biểu (người dùng vẫn có thể bấm nút `SidebarTrigger` hoặc `Ctrl+B` nếu muốn mở tạm).
  - Gắn lớp `@container/main` vào `<main>` để toàn bộ 6 phân hệ con co giãn theo chiều rộng thực của vùng nội dung.
  - Chuyển hộp thoại tự bật `AskUserQuestion` (`DecisionResolverCard`) từ `<Dialog>` cứng sang `<Credenza>` để trên điện thoại mở dạng ngăn kéo đáy vừa tầm ngón cái.
  - Tinh chỉnh `PortalHeader.tsx`: ở dải cửa sổ hẹp, tự rút gọn nhãn phụ mà không bao giờ cắt cụt nút `Câu hỏi AI`, `Làn Đỏ` và bộ chuyển chế độ `2D/3D`.

---

## 3. Chặng 2 — Không Gian `2D/3D` Không Che Khuất: `Docked Resizable Split` + `OS Document PiP` + `Vaul 3-Snap Sheet`

### 3.1. Hook tách cửa sổ nổi hệ điều hành `Always-on-Top` (`Document Picture-in-Picture`)
- **[NEW] `pixel-office/webview-ui/src/portal-v2/components/spatial/useDocumentPip.ts`**:
  - Kiểm tra hỗ trợ `'documentPictureInPicture' in window`.
  - Khi người dùng bấm **`[⧉ Tách cửa sổ nổi]`**:
    1. Gọi `window.documentPictureInPicture.requestWindow({ width: 520, height: 420 })`.
    2. Sao chép toàn bộ `<link rel="stylesheet">` và `<style>` từ `document.head` sang `pipWindow.document.head` để bảo toàn `100%` font `'FS Pixel Sans'` và CSS điều khiển.
    3. **Di chuyển trực tiếp phần tử DOM gốc chứa `<OfficeCanvas />` / `<DioramaCanvas />`** sang `pipWindow.document.body` (tuyệt đối không unmount/remount React `<canvas>` để **không làm mất ngữ cảnh WebGL Three.js**!).
    4. Lắng nghe sự kiện `pagehide` của `pipWindow` để tự động gắn trả phần tử DOM về khung chính an toàn ngay khi người dùng bấm nút `X` của cửa sổ nổi.

### 3.2. Khung chứa không gian hợp nhất `<SpatialWorkspaceHost />`
- **[NEW] `pixel-office/webview-ui/src/portal-v2/components/spatial/SpatialWorkspaceHost.tsx`**:
  - Nhận `crmContent` (toàn bộ `PortalV2App`) và `spatialStage` (`OfficeCanvas` 2D bọc `.pixel-2d-stage` hoặc `DioramaCanvas` 3D) cùng các điều khiển đã kiểm chứng (`2D` / `3D`, zoom `1x..6x`, `Chuột trái: Kéo / Xoay`, `Toàn phòng`, `Toàn khung`, `[⧉ Tách cửa sổ nổi]`, `Thu gọn 36px`, `Đóng`):
  - **Kịch bản 1 — `viewLayout === 'crm'`:** Chỉ hiển thị `crmContent` `100%` diện tích.
  - **Kịch bản 2 — `viewLayout === 'crm_pip'` trên Máy tính rộng (`>= 1024px`):**
    - Bố cục `ResizablePanelGroup` chiều **Ngang (`direction="horizontal"`)**:
      - Panel trái: `crmContent` (`defaultSize={62}`, `minSize={38}`).
      - Thanh kéo `ResizableHandle` có nút nắm trực quan.
      - Panel phải: Khung `2D/3D` (`defaultSize={38}`, `minSize={24}`, `collapsible`, hỗ trợ thu gọn về dải trạng thái mảnh hoặc bật sang cửa sổ nổi OS `Always-on-Top`).
  - **Kịch bản 3 — `viewLayout === 'crm_pip'` khi Thu nhỏ cửa sổ / Chia đôi cạnh Claude (`640px – 1023px`):**
    - Tự động đổi `ResizablePanelGroup` sang chiều **Dọc (`direction="vertical"`)** (hoặc cho phép người dùng bấm nút xoay Ngang $\leftrightarrow$ Dọc):
      - Nửa trên (hoặc dưới, mặc định `crmContent 60%` ở trên — `2D/3D 40%` ở dưới để không đẩy lệch thanh Header): cả hai khung đều hiển thị trọn vẹn **0% đè che nhau**, có nút `Thu gọn thanh 36px` và nút **`[⧉ Tách cửa sổ nổi]`** để nhấc hẳn văn phòng 2D/3D sang góc màn hình cạnh Claude Desktop!
  - **Kịch bản 4 — `viewLayout === 'crm_pip'` trên Điện thoại (`< 640px`):**
    - Mở **Ngăn kéo đáy `Vaul` 3 nấc dừng (`snapPoints={['56px', 0.48, 0.92]}`)**:
      - **Nấc `56px` (Thu gọn trên thanh đáy, `modal={false}`):** Hiện thanh trạng thái gọn: *`Văn phòng 2D/3D · Bấm hoặc kéo lên để xem`* — người dùng đọc và cuộn CRM toàn màn hình không vướng.
      - **Nấc `48%` (Chia nửa màn hình, `modal={false}`):** Nửa dưới tương tác trực tiếp với sàn 2D/3D (kéo 1 ngón, chụm 2 ngón), nửa trên vẫn cuộn và bấm duyệt việc CRM bình thường!
      - **Nấc `92%` (Gần toàn màn hình):** Kéo lên đỉnh để soi chi tiết từng bàn nhân sự AI.
- **[MODIFY] `pixel-office/webview-ui/src/App.tsx`**:
  - Khi `portalVersion === 'v2'` và `workspaceLayout` là `'crm'` hoặc `'crm_pip'`, bọc `<PortalV2App />` và `spatialStage` trong `<SpatialWorkspaceHost />` thay vì thả `<SpatialPipOverlay />` đè nổi `position: fixed`.
  - Giữ nguyên `<CrmAppShell />` + `<SpatialPipOverlay />` khi `?ui=v1` để tương thích ngược tuyệt đối.

---

## 4. Chặng 3 — Bảng Chuyển Pha Tự Động (`DataTable` $\leftrightarrow$ `Thẻ Dòng Linear`) & Thanh Lọc Gọn 1 Nút

- **[MODIFY] `pixel-office/webview-ui/src/portal-v2/components/data-table/EnterpriseDataTable.tsx`**:
  - Bọc khung ngoài bằng `@container/table`.
  - **Gom bộ lọc thông minh (`sadmann7/tablecn` pattern):**
    - Trên khung rộng (`@2xl/table:` `>= 672px`): hiện các nút lọc nhanh trên thanh công cụ như hiện tại.
    - Trên khung hẹp (`< 672px` — điện thoại hoặc cửa sổ thu nhỏ): ẩn dải nút lọc rườm rà, thay bằng **1 nút gọn `[Lọc (N)]`** nằm cùng hàng với ô tìm kiếm, bấm vào mở `<Credenza>` chọn tiêu chí lọc rõ ràng.
  - **Tự động chuyển pha Bảng $\leftrightarrow$ Thẻ Dòng Gọn (`ln-dev7/circle` & `marmelab/shadcn-admin-kit` pattern):**
    - Bổ sung prop tùy chọn `renderCompactRow?: (row: TData) => ReactNode` (kèm bộ dựng thẻ 2 dòng mặc định tự động nếu không truyền prop riêng).
    - Khi chiều rộng thực của `@container/table` `< 672px` (`@2xl/table:hidden` cho danh sách thẻ và `hidden @2xl/table:block` cho `<Table>`): hiển thị **Thẻ Dòng Gọn 2 Hàng (`0px` cuộn ngang)** — hiện trọn vẹn tên tiếng Việt không cắt chữ, huy hiệu trạng thái/model và nút thao tác chính vừa tầm ngón cái (`min-h-9`).
- **[MODIFY] `WorkforcePage.tsx`, `TasksPage.tsx`, `FinanceReportsPage.tsx`**:
  - Truyền `renderCompactRow` chuyên biệt cho bảng **Danh bạ Nhân sự & Thang Tin cậy** (hiện đủ tên vai, phòng ban, `OPUS/SONNET/HAIKU`, `Lv.1..5`, nút nâng/hạ bậc và `[Bàn 2D/3D]`), bảng **Phiếu việc** (mã phiếu, đầu việc đầy đủ, người làm $\rightarrow$ người chấm, điểm `5×2`, nút mở chi tiết) và bảng **Định tuyến Model / Chi phí**.
  - Đổi 2 `<Sheet>` cứng trong `TasksPage.tsx` (`Giao Mục Tiêu 6 Dòng` & `Chi tiết / Chấm chéo phiếu việc`) sang `<Credenza desktopVariant="sheet">` để trên máy tính mở ngăn cạnh phải lịch sự, còn trên điện thoại/cửa sổ hẹp tự mở ngăn kéo đáy không chạm tràn viền.

---

## 5. Chặng 4 — Sơ Đồ Cây Tổ Chức Chế Độ Kép (`Outline Tree` $\leftrightarrow$ `2D Canvas + MiniMap`) & Tinh Chỉnh 6 Trang Theo `@container`

### 5.1. Cây Tổ chức Chế độ Kép & Bản đồ thu nhỏ `MiniMap`
- **[NEW] `pixel-office/webview-ui/src/portal-v2/components/org-chart/OrgOutlineTree.tsx`**:
  - Chuyển thể từ `OrgTreeNode` của `paperclip/ui/src/pages/Agents.tsx` (`MIT`):
    - Hiển thị phân cấp rõ ràng bằng 1 tay trên màn dọc: Thẻ `Ban Điều Hành (CEO)` ở trên cùng, tiếp theo là `6 Khối Phòng Ban` dạng Accordion đóng/mở (`Collapsible`), bên trong liệt kê từng nhân sự AI với tên đầy đủ 100%, huy hiệu `Model`, bậc `Lv.1..Lv.5`, số việc đang chạy và nút bấm ngay **`[Bàn 2D/3D]`**.
- **[MODIFY] `pixel-office/webview-ui/src/portal-v2/components/org-chart/OrgChartCanvas.tsx` & `WorkforcePage.tsx`**:
  - Giữ nguyên thiết kế thẻ cây cổ điển (`cây cũ` đã căn chuẩn không đè hộp, không cắt chữ ở `commit 4cca1f1`), bổ sung thêm:
    1. **Chụm 2 ngón phóng to/thu nhỏ (`pinch-to-zoom`)** trên màn cảm ứng + đúp chuột/chạm đúp căn vừa khung.
    2. **Ô Bản đồ con `MiniMap`** gọn ở góc dưới phải của khung vẽ (có thể ẩn/hiện) giúp định vị nhanh vị trí đang nhìn trên cây 17 nhân sự.
  - Tự động chọn chế độ mặc định thông minh theo chiều rộng khung chứa (`useContainerWidth`):
    - Khung chứa `< 720px` (điện thoại & cửa sổ chia đôi hẹp): mặc định mở **`Danh sách Cây Phân Cấp (1 chạm)`**, có công tắc chuyển ngay sang **`Sơ đồ Cây 2D`** trên góc phải nếu muốn xem bản đồ nhánh.
    - Khung chứa `>= 720px` (máy tính): mặc định mở **`Sơ đồ Cây 2D`**, có thể đổi sang **`Danh sách gọn`** bất kỳ lúc nào.

### 5.2. Tinh chỉnh bố cục `@container` cho các trang còn lại
- **[MODIFY] `OverviewPage.tsx`**:
  - Đổi lưới KPI sang `@container` (`grid-cols-2 @3xl/main:grid-cols-4` với cỡ số linh hoạt `text-lg @xl/main:text-2xl`) để ở cả điện thoại `360px` lẫn cửa sổ chia đôi `820px`, 4 ô chỉ số xếp thành lưới `2×2` cân đối, không tốn hết chiều cao màn hình và không bao giờ rớt chữ lẻ từng từ.
  - Đổi lưới Biểu đồ & Bàn giao sang `@4xl/main:grid-cols-7`.
- **[MODIFY] `TasksPage.tsx` & `KanbanBoard.tsx`**:
  - Thêm dải **Pill chọn nhanh cột Kanban** (`Mới giao · Đang làm · Chấm chéo · Chờ duyệt · Hoàn tất`) trên màn hẹp để bấm 1 chạm cuộn trượt (`scrollIntoView`) tới đúng cột cần xem mà không phải vuốt tìm qua 5 cột.
- **[MODIFY] `ApprovalsPage.tsx`**:
  - Tối ưu các nút `PHÊ DUYỆT` / `TỪ CHỐI` / `Gửi câu trả lời` rộng cân đối (`min-h-10`) và không tràn ngang ở khung `< 640px`.
- **[MODIFY] `KnowledgeBackupPage.tsx`**:
  - Khi chiều rộng vùng chứa `< 768px` (`@max-3xl/main`), thu cột cây tệp `280px` bên trái thành thanh chọn nhanh **`[📂 Đang mở: wiki/... · Đổi trang]`** bật ngăn kéo `<Credenza>` chứa `WorkspaceFileTree`, nhường trọn `100%` chiều ngang cho nội dung trang Wiki, tra cứu Bộ nhớ và bảng Sao lưu `.zip`.

---

## 6. Kế Hoạch Kiểm Thử & Nghiệm Thu (`Verification Plan`)

### 6.1. Kiểm thử Tự động (Unit, Integration, Lint, Build & Python Core)
Chạy đầy đủ và đảm bảo xanh `100%`:
```powershell
# 1. Bổ sung & chạy toàn bộ Vitest (kiểm thử Credenza, SpatialWorkspaceHost split/snap/DocumentPiP, EnterpriseDataTable compact cards, OrgOutlineTree + OrgChartCanvas pinch/minimap, auto-collapse Sidebar)
Set-Location "d:\Viet\VanPhongAI\pixel-office\webview-ui"
npm run lint
npm test
npm run build

# 2. Build gói server standalone (:3100)
Set-Location "d:\Viet\VanPhongAI\pixel-office"
npm run compile

# 3. Kiểm thử hồi quy Python Core (:8080)
Set-Location "d:\Viet\VanPhongAI"
.\.venv\Scripts\python.exe -m pytest tests/test_webapp.py tests/test_company_backup.py tests/test_office_questions_and_channel.py -q
```

### 6.2. Kiểm thử Thực nghiệm Bằng Trình Duyệt Thật Trên `:3100` Ở 4 Kích Cỡ Chuẩn
Chạy Playwright đối chứng trực tiếp trên máy chủ `:8080` + `:3100` đang hoạt động và kiểm tra từng tiêu chí:
1. **`820×860` (Cửa sổ chia đôi màn hình đặt cạnh Claude Desktop App):**
   - `Sidebar` tự động thu gọn về thanh icon `48px` có huy hiệu số; bật `Mini 2D/3D` mở khung chia đôi thật (`ResizablePanel`) **0% che khuất nút hay chữ CRM**; lưới KPI xếp `2×2` sạch sẽ; nút `[⧉ Tách cửa sổ nổi]` sẵn sàng trên thanh công cụ không gian.
2. **`620×820` (Cửa sổ PC thu hẹp sâu):**
   - Bảng `Danh bạ Nhân sự` và `Phiếu việc` tự chuyển sang **Thẻ Dòng Gọn 2 hàng** (`0px` cuộn ngang); bộ lọc gom vào 1 nút `Lọc`; trang `Wiki` gom cây thư mục vào thanh chọn gọn.
3. **`390×844` & `360×800` (Điện thoại cầm dọc 1 tay):**
   - Thanh điều hướng đáy 5 mục mượt mà; ngăn `2D/3D` kéo 3 nấc (`56px` / `48%` không khóa cuộn trang trên / `92%`); Sơ đồ cây mở mặc định dạng **Danh sách Cây Phân Cấp Đóng/Mở 1 chạm** (và đổi qua lại được với Sơ đồ 2D); mọi hộp thoại (`Câu hỏi AI`, `Giao mục tiêu 6 dòng`, `Khởi tạo`) mở bằng ngăn kéo đáy `<Credenza />`.
4. **`1440×900` (Màn hình rộng tiêu chuẩn) & Đối chứng `?ui=v1`:**
   - Chia khung ngang `CRM 62% | 2D/3D 38%` kéo co giãn mượt; Sơ đồ cây 2D hiển thị `cây cũ` sắc nét kèm `MiniMap`; mặt sàn 2D bảo toàn `100%` chữ pixel `FS Pixel Sans` (**Phòng Họp & Tủ Hồ Sơ**, **Khối Vận Hành & Tech**); giữ trạng thái `2D`/`3D` nhất quán khi chuyển nhân vật; `?ui=v1` vẫn hoạt động nguyên vẹn.

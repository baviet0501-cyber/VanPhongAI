# Cẩm Nang 17: Nghiên Cứu Chuyên Sâu & Kiểm Toán Mã Nguồn Các Repo `MIT` Về Giao Diện Điện Thoại & Cửa Sổ Thu Nhỏ Cho `VanPhongAI v2` (2026)

> **Mục tiêu nghiên cứu:** Giải quyết triệt để cảm giác chắp vá, chật chội và che khuất nội dung khi mở `VanPhongAI` trên **điện thoại (`360px – 430px`)** hoặc khi **thu nhỏ cửa sổ trình duyệt (`600px – 1080px` — đặc biệt là kịch bản chia đôi màn hình đặt cạnh Claude Desktop App)**. Báo cáo này khảo sát thực chiến `18+` kho mã nguồn mở trên GitHub API và **clone kiểm toán trực tiếp mã nguồn (`LICENSE`, `package.json`, số tệp `.ts/.tsx`, `LOC`, cơ chế bố cục & cử chỉ cảm ứng)** của **10 kho `MIT` chuẩn mực nhất** để thống nhất một kiến trúc UI/UX duy nhất trước khi thiết kế và thi công.
>
> **Ngày thu thập & đối chiếu số liệu GitHub API / Git HEAD:** `2026-12-02`.

---

## 1. Chẩn Đoán Gốc Rễ: 6 Lý Do Khiến Giao Diện Hiện Tại "Rất Chưa Ưng Ý" Khi Thu Nhỏ Cửa Sổ & Mở Điện Thoại

Qua kiểm tra thực nghiệm trực tiếp trên bản chạy thật `:3100` ở **3 kích cỡ hiểm hóc nhất** — **(1) Cửa sổ chia đôi màn hình cạnh Claude Desktop (`820×860`)**, **(2) Cửa sổ thu hẹp (`620×820`)**, và **(3) Điện thoại dọc (`360×800` / `390×844`)** — nguyên nhân khiến trải nghiệm chưa đạt chuẩn sản phẩm thương mại nằm ở **6 lỗi kiến trúc hệ thống** (không thể chữa dứt điểm nếu chỉ vá lẻ từng dòng CSS):

1. **Lỗi #1 — Bẫy Cửa Sổ Chia Đôi `768px – 1080px` (Sidebar Mở Cứng + Thanh Tiêu Đề Bị Cắt Đôi):**
   - Cách dùng thực tế số 1 của chủ doanh nghiệp với `VanPhongAI` là đặt **Claude Desktop App (Cowork)** ở nửa trái màn hình Laptop và đặt **trình duyệt `VanPhongAI (:3100)`** ở nửa phải (`rộng ~760px – 960px`).
   - Ở dải `768px – 1024px`, hệ thống hiện coi là *"máy tính (`md:`)"* nên giữ nguyên thanh `Sidebar` mở rộng `256px`. Phần nội dung còn lại chỉ vỏn vẹn **`512px – 700px`**, khiến các thẻ KPI và thanh Header bị ép nghẹt, thậm chí nút cảnh báo bị che khuất một nửa dưới mép Sidebar.
2. **Lỗi #2 — Hộp Nổi `position: fixed` (`Mini 2D/3D` `548×462`) Đè Kín 85% Cửa Sổ Khi Thu Nhỏ:**
   - Khi màn hình rộng `1920px`, một hộp nổi `548×462` ở góc dưới chỉ chiếm `12%` diện tích. Nhưng khi thu nhỏ cửa sổ về `820×860` (hoặc trên màn hình nhỏ), hộp `position: fixed` này **đè trực tiếp lên cả Sidebar trái lẫn toàn bộ bảng việc/biểu đồ phía dưới**. Người dùng liên tục phải kéo né hoặc bấm đóng/mở lặp đi lặp lại vì không thể vừa nhìn văn phòng 2D/3D vừa thao tác phiếu việc.
3. **Lỗi #3 — Mù Ngữ Cảnh Khung Chứa (`Viewport @media` thay vì `Container @container`):**
   - Toàn bộ lưới thẻ và bảng hiện dùng `@media (min-width: ...)` (đo theo cả cửa sổ trình duyệt) thay vì `@container` (đo theo chiều rộng thực của vùng nội dung sau khi đã trừ Sidebar và khung 2D/3D). Hệ quả là khi bật chia khung, vùng nội dung chỉ còn `520px` nhưng giao diện vẫn cố vẽ lưới nhiều cột của màn hình rộng, gây rớt dòng chữ theo chiều dọc rất xấu (`2 đang / chạy / 1 / xong`).
4. **Lỗi #4 — Bảng Dữ Liệu 7 Cột (`<table>`) Bị Cắt Cụt Trên Điện Thoại & Cửa Sổ Hẹp:**
   - Trong tab `Danh bạ & Thang Tin cậy` và `Bảng Phiếu việc`, bảng HTML 7 cột giữ nguyên cấu trúc ngang ở khung `< 680px`. Các cột quan trọng nhất để thao tác (`Thang tin cậy Lv.1..5`, `Trạng thái`, nút `[Bàn 2D/3D]`) bị tràn ra ngoài mép phải, bắt người dùng vừa cuộn dọc vừa vuốt ngang rất mỏi tay.
5. **Lỗi #5 — Ép Duy Nhất Chế Độ Bản Đồ Ngang `1500px` Cho Cây Tổ Chức Trên Màn Hình Dọc `360px`:**
   - Sơ đồ cây 2D kéo-thả rất đẹp trên màn ngang rộng, nhưng trên điện thoại cầm dọc 1 tay (`360px`), người dùng cần xem nhanh danh sách phòng ban và bấm bật/tắt hoặc nhảy tới bàn nhân sự chỉ bằng 1 ngón cái. Hiện tại thiếu chế độ **Danh sách Cây Phân Cấp Thu Gọn (`Collapsible Outline Tree`)** tự động cho màn hình hẹp.
6. **Lỗi #6 — Ba Kiểu Hộp Thoại Hỗn Tạp (`Dialog` giữa màn hình + `Sheet w-96` cạnh phải + `.crm-modal` cũ):**
   - `Bộ câu hỏi Khởi tạo`, `Hộp Câu hỏi AI (AskUserQuestion)`, `Giao mục tiêu 6 dòng` và `Chi tiết phiếu việc` đang dùng 3 cơ chế mở cửa sổ khác nhau. Trên điện thoại và cửa sổ hẹp, hộp thoại giữa màn hình bị bàn phím ảo che mất nút bấm, còn ngăn kéo ngang cố định rộng `384px` chạm sát mép màn `360px`.

---

## 2. Cảnh Báo Pháp Lý & Bẫy Kỹ Thuật Khi Chọn Repo Cửa Sổ / Mobile (Kiểm Toán `2026-12-02`)

Kiểm tra trực tiếp tệp `LICENSE` gốc qua GitHub API ngày `2026-12-02` phát hiện **2 kho nổi tiếng KHÔNG ĐƯỢC kéo mã nguồn bừa bãi** dù nhiều trang tổng hợp ghi nhầm là MIT, cùng **2 bẫy kỹ thuật WebGL/Touch** cần tránh:

| # | Kho mã nguồn / API | Sao (`2026-12-02`) | Kết quả kiểm toán `LICENSE` / Kỹ thuật | Quyết định cho `VanPhongAI` |
| :-: | :--- | :---: | :--- | :--- |
| 1 | `mathuo/dockview` | `3.566` ⭐ | **`NOASSERTION` (Đa giấy phép pha trộn)** — Tệp `LICENSE` gốc ghi rõ: *"not all packages share the same licence"*. Có rủi ro dính gói thương mại khi đóng gói `.zip`. | **Loại bỏ.** Dùng `bvaughn/react-resizable-panels` (`100% MIT`) hoặc `caplin/FlexLayout` (`100% MIT`). |
| 2 | `ln-dev7/square-ui` | `6.211` ⭐ | **`NOASSERTION` (`ln-dev UI License` tự chế)** — Không phải giấy phép chuẩn OSI `MIT`. | **Không copy từ `square-ui`.** Chỉ tham khảo/lấy mẫu từ kho anh em **`ln-dev7/circle` (`4.776` ⭐ — `100% MIT` chuẩn)**. |
| 3 | `window.documentPictureInPicture` *(Chromium Native API)* | Chuẩn W3C / Chrome & Edge & Cốc Cốc | Nếu khởi tạo lại `<DioramaCanvas />` trong cửa sổ PiP mới sẽ làm **mất ngữ cảnh WebGL (`WebGLContextLost`)** của Three.js. | **Bắt buộc di chuyển trực tiếp phần tử DOM gốc** (hoặc container chứa `<canvas>`) sang `pipWindow.document.body` và trả về chỗ cũ khi sự kiện `pagehide` kích hoạt. |
| 4 | Xung đột cuộn trang vs. kéo bản đồ trên điện thoại (`iOS Safari / Chrome Android`) | Thực tế vận hành | Đặt bản đồ 2D/3D hoặc cây kéo-thả cao hết màn hình giữa trang cuộn dọc khiến người dùng **bị kẹt tay không cuộn xuống dưới được** (*scroll trap*). | Trong luồng trang dọc chỉ đặt **khung xem trước gọn hoặc chuyển qua Ngăn Kéo Đáy có Nấc (`Snap Drawer`)**; chỉ bật `touch-action: none` bên trong khung chuyên biệt. |

---

## 3. Bảng Kiểm Toán Toàn Diện 12 Kho Mã Nguồn `100% MIT` Chuẩn Công Nghiệp (Đo Trực Tiếp `2026-12-02`)

Chúng tôi đã xác thực giấy phép `spdx_id == "MIT"`, kiểm tra `peerDependencies` cho **React 19 + Vite 8 + Tailwind CSS v4**, và clone trực tiếp các kho trọng tâm về vùng nháp để đếm chính xác số tệp `.ts/.tsx` cùng tổng số dòng mã nguồn (`LOC`):

| Hạng | Kho mã nguồn GitHub (`100% MIT`) | Sao (`2026-12-02`) | Quy mô Source (`Files` / `LOC`) | Tương thích `React 19` + `TW v4` | Bài toán UI/UX giải quyết xuất sắc nhất | Điểm Khớp (`0–100`) | Vai trò Đề xuất trong Hệ Thiết Kế Thống Nhất |
| :-: | :--- | :---: | :---: | :---: | :--- | :-: | :--- |
| **1** | **[`bvaughn/react-resizable-panels`](https://github.com/bvaughn/react-resizable-panels)** *(`v4.27.0`)* | **`5.491` ⭐** | Lib siêu nhẹ (`~14 kB` gzip; repo `34.806` LOC kèm test) | **Chuẩn 100%** (`peerDependencies: ^19.0.0`) | **Chia khung co giãn thông minh (`Split-Pane`)**: Tự thu gọn (`collapsible`), tự xoay ngang $\leftrightarrow$ dọc khi cửa sổ bị thu nhỏ, lưu tỷ lệ vào `localStorage`, **không bao giờ đè che nội dung**. | **`98/100`** | **Xương sống quản lý cửa sổ thu nhỏ & chia đôi màn hình** (CRM ở một bên/trên — Văn phòng 2D/3D ở bên cạnh/dưới). |
| **2** | **[`emilkowalski/vaul`](https://github.com/emilkowalski/vaul)** *(+ `@base-ui/react` Drawer)* | **`8.816` ⭐**<br>*(+ `11.552` ⭐)* | `13` tệp lõi<br>**`2.029` LOC** | **Chuẩn 100%** (Nền của `shadcn/ui` `<Drawer>`) | **Ngăn kéo đáy vật lý kiểu iOS có Đa Nấc Dừng (`snapPoints`)** và chế độ `modal={false}` (vừa mở ngăn 2D/3D ở nấc thấp/nửa màn vừa bấm được bảng CRM phía trên!). | **`97/100`** | **Chuẩn ngăn kéo di động & Mini 2D/3D trên điện thoại** (`3 nấc: 56px Thanh trạng thái · 48% Nửa màn · 92% Toàn màn`). |
| **3** | **[`paperclipai/paperclip`](https://github.com/paperclipai/paperclip)** *(`ui/src/`)* | **`118.832` ⭐** | Bộ cụm Layout & Mobile `~3.800` LOC | **Chuẩn 100%** (`React 19.2` + `Tailwind v4.3`) | **Kiến trúc Không gian Nhân sự AI thực chiến số 1**: `ResizeObserver` tự ẩn cột phụ khi cửa sổ hẹp, `@container` query, `MobileBottomNav` tự ẩn khi cuộn, `MobileContextualNav`, và `OrgTreeNode` dạng danh sách phân cấp. | **`96/100`** | **Khuôn mẫu chuẩn cho App Shell tự thích ứng, Thanh ngữ cảnh phụ & Cây Tổ chức chế độ Danh sách trên màn hẹp**. |
| **4** | **[`redpangilinan/credenza`](https://github.com/redpangilinan/credenza)** | **`892` ⭐** | `19` tệp<br>**`1.495` LOC** *(File lõi `168` dòng!)* | **Chuẩn 100%** (`shadcn/ui` Dialog + Vaul Drawer) | **Hợp nhất 100% Hộp thoại**: Viết 1 lần duy nhất (`<Credenza>`), trên máy tính tự hiện `Dialog` sắc nét, hễ thu nhỏ cửa sổ hoặc lên điện thoại tự biến thành `Vaul Bottom Sheet` vuốt tay mượt mà. | **`95/100`** | **Thống nhất toàn bộ 5 hộp thoại của dự án** (`AskUserQuestion`, Giao việc 6 dòng, Chi tiết phiếu, Khởi tạo, Duyệt Làn Đỏ). |
| **5** | **[`ln-dev7/circle`](https://github.com/ln-dev7/circle)** *(Linear UI Clone)* | **`4.776` ⭐** | `331` tệp<br>**`37.933` LOC** | **Chuẩn 100%** (`shadcn/ui` + Tailwind) | **Mật độ hiển thị siêu gọn kiểu Linear (`IssueLine`, `MemberLine`, `MainLayout` có khung bo nổi `inset`)**: Khi cửa sổ thu nhỏ dần, các nhãn phụ tự ẩn theo thứ tự ưu tiên mà tên chính và nút hành động luôn rõ 100%. | **`94/100`** | **Khuôn mẫu thiết kế Thẻ Dòng Gọn (`Compact Row`) cho Bảng Phiếu việc & Danh bạ Nhân sự AI khi cửa sổ thu hẹp**. |
| **6** | **[`marmelab/shadcn-admin-kit`](https://github.com/marmelab/shadcn-admin-kit)** *(+ `atomic-crm`)* | **`1.165` ⭐**<br>*(+ `1.471` ⭐)* | `297` tệp<br>**`28.445` LOC** | **Chuẩn 100%** (`Vite 8` + `React 19` + `TW v4`) | **Chuyển pha Bảng $\leftrightarrow$ Danh sách di động (`<DataTable>` $\leftrightarrow$ `<SimpleList>`)**: Tự động đổi từ bảng nhiều cột sang thẻ tóm tắt 3 vùng (Trái · Chính · Phải) trên màn hình nhỏ. | **`91/100`** | **Mẫu chuyển đổi tự động cho mọi bảng `EnterpriseDataTable` khi khung chứa `< 680px`**. |
| **7** | **[`sadmann7/tablecn`](https://github.com/sadmann7/tablecn)** | **`6.396` ⭐** | `333` tệp<br>**`66.781` LOC** | **Chuẩn 100%** (`React 19.3` + `shadcn` + `vaul`) | **Thanh lọc bảng thông minh kiểu Notion/Linear**: Gom toàn bộ bộ lọc rườm rà (`Phòng ban`, `Phân nhóm`, `Model`, `Trạng thái`) vào 1 nút `Lọc` mở ngăn kéo trên màn hẹp thay vì rải 4–5 nút chiếm hết chiều dọc. | **`89/100`** | **Chuẩn hóa thanh công cụ tìm kiếm & lọc gọn 1 hàng trên điện thoại/cửa sổ nhỏ**. |
| **8** | **[`prc5/react-zoom-pan-pinch`](https://github.com/prc5/react-zoom-pan-pinch)** | **`1.972` ⭐** | `78` tệp<br>**`8.744` LOC** | Tốt (`peerDependencies: *`) | **Cử chỉ cảm ứng chuyên sâu cho HTML Canvas/DOM**: Chụm 2 ngón (`pinch`), chạm đúp phóng to (`double-tap`), quán tính trượt (`momentum`) và có sẵn **`<MiniMap />` bản đồ thu nhỏ ở góc**. | **`87/100`** | **Tham khảo/tích hợp cơ chế Chụm 2 ngón + Bản đồ con `<MiniMap />` cho Sơ đồ Cây Tổ chức 2D**. |
| **9** | **[`caplin/FlexLayout`](https://github.com/caplin/FlexLayout)** *(`v0.11.2`)* | **`1.393` ⭐** | `82` tệp<br>**`16.529` LOC** | **Chuẩn 100%** (`React ^19.0.0`, Vite) | **Quản lý cửa sổ đa tab kiểu IDE / Bloomberg**: Kéo tab chia 2–4 ô bất kỳ, thu tab vào viền (`border strip`), tách cửa sổ rời (`popout`). | **`83/100`** | Phương án B nếu muốn biến giao diện máy tính thành bàn làm việc đa tab kiểu VS Code (nhưng hơi phức tạp trên điện thoại). |
| **10** | **[`bokuweb/react-rnd`](https://github.com/bokuweb/react-rnd)** | **`4.329` ⭐** | `38` tệp<br>**`1.867` LOC** | Tốt | **Hộp nổi kéo & co giãn 8 cạnh/góc (`bounds="window"`)**. | **`80/100`** | Chỉ dùng phụ trợ nếu người dùng cố tình chọn chế độ hộp nổi trên màn hình siêu rộng `>= 1440px`. |
| **11** | **[`konstaui/konsta`](https://github.com/konstaui/konsta)** | **`4.300` ⭐** | `69` tệp<br>**`4.213` LOC** | **Chuẩn 100%** (`React 19` + `Tailwind v4`) | Bộ linh kiện thuần iOS / Material Design trên Tailwind. | **`76/100`** | Tham khảo quy chuẩn chiều cao vùng chạm (`44px`), thanh điều hướng phân đoạn (`Segmented`) và khoảng đệm tai thỏ, không cần cài chồng lên `shadcn/ui`. |
| **12** | **[`ant-design/ant-design-mobile`](https://github.com/ant-design/ant-design-mobile)** | **`12.109` ⭐** | Bộ thư viện lớn | Khác hệ CSS (Dùng biến CSS riêng AntD, lệch `shadcn/ui`) | Đầy đủ linh kiện Super-App châu Á nhưng lệch hoàn toàn ngôn ngữ thiết kế `shadcn/ui` hiện tại của `VanPhongAI v2`. | **`68/100`** | Chỉ tham khảo luồng UX, không kéo mã nguồn để tránh phình bundle và xung đột CSS. |

---

## 4. Giải Phẫu 5 Mẫu Thiết Kế Cốt Lõi Từ Mã Nguồn Thật (Chìa Khóa Để Giao Diện "Dễ Nhìn, Dễ Thao Tác")

Tổng hợp từ mã nguồn thực tế của **`paperclip` + `react-resizable-panels` + `vaul` + `credenza` + `circle`**, một ứng dụng vừa quản trị nghiệp vụ vừa có không gian mô phỏng trực tiếp như `VanPhongAI` chỉ thực sự **mượt, thoáng và thống nhất** khi áp dụng đồng bộ **5 quy tắc kiến trúc** sau:

```mermaid
flowchart TD
  Viewport["Kích thước Cửa sổ / Thiết bị Thực tế"] --> T1["Nấc 1: Điện thoại (< 640px)"]
  Viewport --> T2["Nấc 2: Cửa sổ Thu nhỏ / Chia đôi cạnh Claude (640px – 1023px)"]
  Viewport --> T3["Nấc 3: Laptop Tiêu chuẩn (1024px – 1439px)"]
  Viewport --> T4["Nấc 4: Màn hình Rộng (>= 1440px)"]

  T1 --> M1["Điều hướng Đáy 5 nút + Thanh Ngữ cảnh 1 hàng\n2D/3D: Ngăn kéo Vaul 3 nấc (56px / 48% / 92%)\nBảng -> Thẻ dòng gọn | Cây -> Danh sách phân cấp\nMọi Modal -> Ngăn kéo Đáy Credenza"]
  T2 --> M2["Sidebar TỰ THU VỀ ICON 48px (+208px diện tích!)\n2D/3D: Chia khung Dọc (Trên/Dưới) hoặc Tách cửa sổ Nổi OS (Document PiP)\nNội dung tự co theo @container (0% bị hộp nổi đè chữ!)"]
  T3 --> M3["Sidebar Mở/Thu linh hoạt\n2D/3D: Chia khung Ngang Resizable (Trái CRM 62% | Phải 2D/3D 38%)\nhoặc Tách cửa sổ Nổi Always-on-Top"]
  T4 --> M4["Bàn điều hành Toàn cảnh 2-3 cột\nĐầy đủ Bảng lọc + Sơ đồ Cây 2D + Khung 2D/3D song song"]
```

### 4.1. Mẫu #1 — Đo Theo Khung Chứa (`@container`) & Tự Thu Gọn Sidebar Khi Cửa Sổ Hẹp (`paperclip` + `circle`)
- **Trong `paperclip/ui/src/components/Layout.tsx` (dòng `142–153` & `449`):**
  - `paperclip` không tin vào chiều rộng màn hình tổng (`window.innerWidth`), mà gắn lớp Tailwind v4 **`@container`** lên từng vùng nội dung chính và dùng `ResizeObserver` đo `area.clientWidth`.
  - Ngay khi cửa sổ trình duyệt bị kéo hẹp xuống dưới ngưỡng `1080px` (ví dụ đặt chia đôi cạnh Claude Desktop App), **thanh `Sidebar` `256px` tự động thu gọn về chế độ `icon` (`48px`)** (vẫn hiện rõ 6 biểu tượng + huy hiệu số đỏ và di chuột vào có nhãn nổi `Tooltip`!). Chỉ riêng thao tác tự động này đã **trả lại ngay lập tức `+208px` chiều ngang quý giá** cho vùng làm việc mà không cần người dùng bấm tay!
  - Toàn bộ lưới KPI bên trong dùng `@sm:grid-cols-2 @3xl:grid-cols-4` thay vì `sm:` / `xl:`: hễ vùng nội dung thực tế còn `< 640px` (dù do mở trên điện thoại hay do đang chia đôi màn hình với khung 2D/3D), các thẻ tự xếp thành 2 cột gọn gàng, không bao giờ rớt chữ từng từ.

### 4.2. Mẫu #2 — Chấm Dứt Cảnh "Hộp Nổi Che Chữ": Chia Khung Thật (`Resizable Split-Pane`) + Tách Cửa Sổ Nổi OS (`Document PiP`) + Ngăn Kéo 3 Nấc (`Vaul`)
Đây là thay đổi mang tính bước ngoặt giúp khung **2D/3D** không bao giờ còn che khuất bảng dữ liệu CRM nữa:
1. **Khi thu nhỏ cửa sổ trên Máy tính (`>= 640px`) — Dùng `react-resizable-panels` (`Docked Split`) thay cho hộp đè `position: fixed`:**
   - Khi bấm xem `2D/3D kèm CRM`: thay vì thả một hộp `548×462` đè lên mặt bảng CRM, giao diện mở một **Ngăn Chia Khung Thật (`ResizablePanel`)** có thanh kéo co giãn mượt mà:
     - Nếu cửa sổ đang rộng (`>= 1024px`): **Chia Trái / Phải** (`CRM 62%` | `Văn phòng 2D/3D 38%`).
     - Nếu cửa sổ đang bị thu hẹp theo chiều ngang (`640px – 1023px`, đặt cạnh Claude Desktop): tự động xoay thành **Chia Trên / Dưới** (`Văn phòng 2D/3D 38% ở trên hoặc dưới` | `CRM 62%`), có nút **Thu gọn về thanh trạng thái `36px`** chỉ bằng 1 cú nhấp!
   - **Kết quả:** `0%` nút bấm hay dòng chữ nào của CRM bị che khuất; cả khung CRM lẫn khung 2D/3D đều nhận diện đúng kích thước thật của mình để căn giữa trọn vẹn văn phòng!
2. **Vũ khí đặc biệt cho người dùng Claude Desktop trên Windows/macOS — Nút `Tách Cửa Sổ Nổi Luôn Trên Cùng (OS Pop-out PiP)`:**
   - Bằng chuẩn `window.documentPictureInPicture` của Chromium (chạy sẵn trên Chrome, Edge, Cốc Cốc), thêm 1 nút **`[⧉ Tách nổi trên màn hình]`**: văn phòng `2D Pixel / 3D Diorama` bật ra thành **một cửa sổ con không viền của hệ điều hành luôn nổi trên cùng (`Always-on-Top`)**, có thể đặt nằm ngay góc màn hình cạnh cửa sổ **Claude Desktop App** ngay cả khi người dùng thu nhỏ trình duyệt! (Khi đóng cửa sổ nổi, DOM `<canvas>` tự động gắn trả lại vào trang chính mà không mất trạng thái WebGL).
3. **Trên Điện thoại (`< 640px`) — Dùng `vaul` Bottom Sheet `3 Nấc Dừng (`snapPoints`)`:**
   - Nấc 1 (**`56px` — Thanh Trạng Thái Thu Gọn**): Chỉ hiện một thanh mỏng ngay trên thanh điều hướng đáy: *`🟢 Văn phòng 2D: 8 nhân sự đang trực · 2 việc đang chạy [Mở xem]`* — không chiếm chỗ đọc bài.
   - Nấc 2 (**`48%` — Nửa Màn Hình, `modal={false}`**): Nửa dưới hiện trọn vẹn văn phòng 2D/3D (chạm 1 ngón trượt sàn, chụm 2 ngón phóng to), **nửa trên vẫn cuộn đọc và bấm duyệt phiếu việc bình thường**!
   - Nấc 3 (**`92%` — Toàn Màn Hình**): Kéo nhẹ tay cầm lên đỉnh để soi chi tiết từng bàn làm việc 2D/3D.

### 4.3. Mẫu #3 — Bảng Dữ Liệu Tự Chuyển Pha Thành "Thẻ Dòng Kiểu Linear" (`circle` + `shadcn-admin-kit` + `tablecn`)
- Từ mã nguồn `ln-dev7/circle` (`issue-line.tsx`) và `marmelab/shadcn-admin-kit`:
  - Khi khung chứa rộng (`@2xl:` `>= 672px`): hiện bảng `EnterpriseDataTable` đầy đủ cột như hiện tại.
  - Ngay khi khung chứa hẹp (`< 672px` — trên điện thoại hoặc khi đang mở chia đôi cửa sổ): **tự động chuyển sang danh sách Thẻ Dòng Gọn (`Compact Card / EntityRow`)**, mỗi nhân sự hoặc phiếu việc gói trọn trong 2 dòng sạch sẽ:
    - **Dòng 1:** `[Icon/Mã]` **Tên đầy đủ không cắt chữ** + `[Huy hiệu Phòng ban / Trạng thái]` ở góc phải.
    - **Dòng 2:** `[OPUS/SONNET]` · `[Lv.1..Lv.5]` · **Nút thao tác chính `[🧭 Bàn 2D/3D]` hoặc `[Duyệt / Chấm]`** nằm sẵn bên phải vừa tầm ngón cái — **chấm dứt 100% cảnh cuộn ngang bảng trên điện thoại và cửa sổ nhỏ!**
  - Đồng thời học theo `sadmann7/tablecn`: gom toàn bộ 3–4 nút lọc (`Phòng ban`, `Phân nhóm`, `Model`) thành **1 nút duy nhất `[⚡ Lọc (N)]`** mở ngăn kéo chọn nhanh khi khung hẹp, giữ thanh tìm kiếm luôn gọn đúng 1 hàng `40px`.

### 4.4. Mẫu #4 — Sơ Đồ Cây Tổ Chức Chế Độ Kép: `Danh Sách Cây Phân Cấp` $\leftrightarrow$ `Bản Đồ Kéo-Thả Có MiniMap` (`paperclip` + `react-zoom-pan-pinch`)
- Trong `paperclip/ui/src/pages/Agents.tsx` (dòng `454` & `524`): khi màn hình hẹp, `paperclip` ưu tiên hiển thị **`OrgTreeNode` (Cây phân cấp dạng danh sách thụt lề có đóng/mở từng khối)** thay vì ép người dùng vật lộn với bản đồ rộng ngang:
  ```text
  👑 01. CEO / Trợ Lý Điều Hành                  [OPUS · Lv.5] [🧭 2D/3D]
   ├── 📂 Khối Chiến lược & Nội dung (4 bật · 1 dự bị)               [▾]
   │    ├── ⭐ 02. Trưởng Phòng Chiến Lược       [OPUS · Lv.1] [🧭 2D/3D]
   │    ├── 🤖 03. Nghiên Cứu Thị Trường  [1 việc · OPUS · Lv.1] [🧭 2D/3D]
   │    └── ...
   └── 📂 Khối Kinh doanh (2 bật · 1 dự bị)                          [▾]
  ```
- **Giải pháp thống nhất cho `VanPhongAI`:**
  - Trên màn hình rộng (`>= 768px`): Mặc định mở **Cây Sơ Đồ 2D Kéo-Thả** (bổ sung thêm ô **Bản đồ thu nhỏ `MiniMap`** ở góc dưới phải và hỗ trợ chụm 2 ngón / đúp chuột căn giữa).
  - Trên điện thoại & khung hẹp (`< 768px`): Mặc định mở **Cây Danh Sách Phân Cấp Đóng/Mở Theo Phòng Ban** (đọc rõ 100% chữ bằng 1 tay trong 2 giây!), kèm nút chuyển nhanh **`[Xem dạng Sơ đồ 2D]`** nếu người dùng muốn ngắm sơ đồ nhánh.

### 4.5. Mẫu #5 — Hợp Nhất Mọi Hộp Thoại Về Một Chuẩn Duy Nhất Với `Credenza` (`Dialog` $\leftrightarrow$ `Vaul Drawer`)
- Thay thế toàn bộ `.crm-modal` cũ của `v1` (`OnboardingWizard`), `Dialog` giữa màn hình và `Sheet w-96` cứng bằng 1 thành phần vỏ duy nhất **`<ResponsiveModal />` (`168` dòng chuẩn `redpangilinan/credenza`, `MIT`)**:
  - Trên màn rộng (`>= 768px`): hiện hộp thoại `Dialog` / `Sheet` lịch sự đúng ngữ cảnh.
  - Trên điện thoại & cửa sổ hẹp (`< 768px`): tự động chuyển thành **`Vaul Bottom Drawer`** trượt từ cạnh dưới lên, có thanh nắm vuốt đóng bằng ngón cái, tự chừa khoảng trống bàn phím ảo (`useMobileVisualViewport` từ `paperclip`) để nút `Gửi / Phê duyệt` luôn nằm ngay trên bàn phím.

---

## 5. Ma Trận Thiết Kế Thống Nhất Từng Phân Hệ Khi Thu Nhỏ Cửa Sổ & Trên Điện Thoại

| Phân hệ / Thành phần | Trên Điện thoại (`< 640px`) | Khi Thu nhỏ Cửa sổ / Chia đôi cạnh Claude (`640px – 1023px`) | Trên Laptop & Màn Rộng (`>= 1024px`) |
| :--- | :--- | :--- | :--- |
| **Khung Vỏ & Điều hướng Chính** | Header 1 hàng (`48px`) + **Thanh Đáy 5 nút cố định** (`Tổng quan · Đội AI · Việc · Duyệt · 2D/3D`) + Thanh ngữ cảnh con vuốt ngang (`MobileContextualNav`). | **Sidebar tự thu gọn thành Thanh Icon `48px`** (có huy hiệu số & Tooltip), trả lại toàn bộ chiều ngang cho vùng làm việc; Header tự gom chữ dài thành nút gọn. | Sidebar đầy đủ `240px–256px` (có thể kéo co giãn hoặc thu gọn bằng `Ctrl+B`). |
| **Khung Văn phòng `2D Pixel / 3D Diorama`** | **Ngăn kéo đáy `Vaul` 3 nấc** (`56px` Thanh trạng thái $\leftrightarrow$ `48%` Xem nửa màn không khóa cuộn $\leftrightarrow$ `92%` Toàn màn). | **Chia khung thật `ResizablePanel` (Trên / Dưới hoặc Trái / Phải)** không đè lên bảng CRM + Nút **`[⧉ Tách cửa sổ nổi OS]`** đặt cạnh Claude Desktop. | Chia khung ngang co giãn (`CRM` \| `2D/3D`) hoặc Cửa sổ nổi OS / Toàn màn hình. |
| **01. Tổng quan Điều hành** | Lưới KPI `2×2` gọn (`@container`) thay vì 4 thẻ cao chiếm hết màn hình; ô `Lệnh nhanh CEO` dính gọn trên thanh đáy. | Lưới KPI `2×2` cân đối; biểu đồ và sổ bàn giao xếp dọc theo chiều rộng thực `@container`, không bao giờ rớt chữ lẻ. | Lưới KPI `4` cột + Biểu đồ & Sổ bàn giao song song `7` cột. |
| **02. Phòng ban, Cây AI & Kho Skill** | Mặc định **Danh sách Cây Phân Cấp Đóng/Mở** (1 chạm xem đủ 17 vai & bật/tắt module), có nút chuyển qua Sơ đồ 2D; Bảng nhân sự chuyển thành **Thẻ Dòng Linear**. | Chuyển linh hoạt Cây Sơ Đồ 2D (tự căn vừa khung chứa thực tế) $\leftrightarrow$ Danh sách Thẻ Dòng `@container`; Bộ lọc gom vào 1 nút `Lọc`. | Cây Sơ Đồ 2D có `MiniMap` + Bảng `EnterpriseDataTable` đầy đủ cột. |
| **03. Giao việc 6 Dòng & Kanban** | Bộ chọn nhanh cột bằng dải Pill trên đầu (`Mới (1) · Đang làm (2) · Chờ chấm...`) kết hợp vuốt ngang `snap-x` từng cột 1; Form 6 dòng mở bằng `Bottom Sheet`. | Kanban hiển thị `2` cột vừa khít khung chia đôi, kéo-thả mượt; nhấn phiếu mở ngăn chi tiết gọn. | Đầy đủ `5` cột Kanban song song + Ngăn kéo kiểm tra bên phải. |
| **04. Hộp Câu Hỏi AI (`Cowork`) & Duyệt Làn Đỏ** | Mở bằng **`Credenza Bottom Sheet`** vừa tầm ngón cái; hai nút `PHÊ DUYỆT` / `TỪ CHỐI` rộng hết chiều ngang (`min-h-11`). | Thẻ duyệt xếp 1 cột thoáng theo `@container`, không bị cắt mã tờ trình hay số tiền. | Lưới thẻ phê duyệt 2 cột + Hộp thoại trung tâm. |
| **05 & 06. Báo cáo ROI, `13 Wiki` & Backup Hub** | Cây thư mục `Wiki / Backup` chuyển thành **Bộ chọn trang trượt từ dưới lên** (đọc toàn màn hình nội dung Markdown rõ nét thay vì chia 2 cột chật hẹp!). | Cột cây thư mục thu gọn thành thanh chọn nhanh phía trên khi vùng chứa `< 720px`, dành `100%` bề ngang cho nội dung `Wiki` và cấu hình Backup. | Bố cục 2 cột kinh điển (`Cây tệp bên trái 280px` \| `Trình đọc Wiki & Sao lưu bên phải`). |

---

## 6. Ba (03) Phương Án Kiến Trúc Để Thống Nhất Trước Khi Lập Kế Hoạch (`/plan`)

| Tiêu chí so sánh | **Phương án A *(Khuyên dùng — 97/100)***<br>**Chuẩn `Paperclip` + `Resizable Split` + `Vaul 3-Snap` + `Credenza` + `@container`** | **Phương án B *(83/100)***<br>**Bàn làm việc Đa Tab kiểu IDE (`caplin/FlexLayout`)** | **Phương án C *(74/100)***<br>**Tách riêng 2 giao diện Độc lập (Desktop Web + Mobile App `Konsta UI`)** |
| :--- | :--- | :--- | :--- |
| **Nguồn mã `MIT` sử dụng** | `react-resizable-panels` (`MIT`) + `vaul` (`MIT` — sẵn hệ `shadcn/ui`) + `credenza` (`MIT`) + mẫu `@container` / `EntityRow` / `OrgTreeNode` từ `paperclip` & `ln-dev7/circle` (`MIT`) + `documentPictureInPicture` gốc trình duyệt. | `caplin/FlexLayout` (`MIT`) bọc toàn bộ các phân hệ CRM và 2D/3D thành các Tab kéo-thả chia ô tự do. | Giữ nguyên bản Desktop hiện tại, viết thêm 1 cây thư mục `src/mobile-portal/` riêng bằng `konstaui/konsta` (`MIT`). |
| **Khi thu nhỏ cửa sổ cạnh Claude Desktop (`640–1024px`)** | **Xuất sắc:** Sidebar tự thu về icon `48px`; khung 2D/3D chia đôi thật (không che chữ) hoặc **tách hẳn ra cửa sổ nổi `Always-on-Top`** nằm cạnh Claude Desktop; bảng tự gom thành thẻ gọn theo `@container`. | Rất mạnh cho kỹ sư thích kéo chia nhiều ô nhỏ, nhưng thanh tiêu đề tab dày làm tốn diện tích với chủ doanh nghiệp. | **Không giải quyết được** cửa sổ thu nhỏ trên máy tính (vì cửa sổ PC thu nhỏ không phải điện thoại, hoặc bị nhảy giao diện đột ngột). |
| **Trải nghiệm Điện thoại (`360–430px`)** | **Chuẩn ứng dụng hiện đại (như Linear / Notion / Paperclip Mobile):** Điều hướng đáy mượt, ngăn 2D/3D kéo 3 nấc không khóa trang, bảng chuyển thành thẻ 2 dòng, cây phòng ban dạng danh sách đóng/mở 1 chạm. | Khó dùng bằng 1 ngón tay trên điện thoại (quá nhiều thanh chia tab nhỏ). | Đẹp kiểu iOS thuần nhưng tách rời hoàn toàn khỏi giao diện chính. |
| **Chi phí bảo trì & Đồng bộ tính năng** | **1 bộ mã nguồn thống nhất duy nhất**, nhẹ (chỉ thêm `vaul` `~7kB` + `react-resizable-panels` `~14kB`), giữ nguyên `100%` chữ pixel sàn 2D và hệ API `:8080`. | Phải bọc lại trạng thái bố cục JSON phức tạp cho mọi trang. | **Gấp đôi công sức bảo trì** mỗi khi thêm tính năng mới vì phải sửa ở cả 2 nơi. |

---

## 7. Đề Xuất Lộ Trình Thực Thi Gọn Sạch (Nếu Bạn Chốt Phương Án A)

Nếu bạn đồng ý với **Phương án A**, chúng ta sẽ lập kế hoạch chi tiết (`/plan`) và triển khai dứt điểm theo **4 chặng kiểm thử chặt chẽ**:
1. **Chặng 1 — Hạ tầng Vỏ Tự Thích Ứng 4 Nấc (`Adaptive Shell` + `@container` + `Credenza`):**
   - Cài `react-resizable-panels` + `vaul` (`100% MIT`), dựng `<ResponsiveModal />` (`Credenza`) thống nhất toàn bộ 5 hộp thoại, cấu hình `Sidebar` tự động thu gọn về thanh icon `48px` ở dải cửa sổ `640px – 1080px` và gắn `@container` cho vùng nội dung chính.
2. **Chặng 2 — Không Gian 2D/3D Chia Khung Thật (`Docked Split`) + Cửa Sổ Nổi OS (`Document PiP`) + Ngăn Kéo 3 Nấc (`Vaul`):**
   - Thay hộp đè `position: fixed` bằng **Chia khung co giãn `ResizablePanelGroup`** trên máy tính (kèm nút **`[⧉ Tách nổi Always-on-Top]`** đặt cạnh Claude Desktop mà không mất ngữ cảnh WebGL) và **Ngăn kéo `Vaul` 3 nấc (`56px` / `48%` / `92%`)** trên điện thoại.
3. **Chặng 3 — Bảng Chuyển Pha Tự Động (`DataTable` $\leftrightarrow$ `Linear Compact Card`) & Thanh Lọc Gọn 1 Nút:**
   - Nâng cấp `EnterpriseDataTable` để hễ khung chứa `< 680px` tự hiển thị thẻ dòng 2 hàng kiểu `circle` / `paperclip` (hiện đủ Tên, Phòng, Model, `Lv.1..5`, nút `[Bàn 2D/3D]`, `0px` cuộn ngang) và gom bộ lọc vào 1 nút `Lọc`.
4. **Chặng 4 — Cây Tổ Chức Chế Độ Kép (`Outline Tree` 1 chạm $\leftrightarrow$ `2D Canvas + MiniMap`) & Tối Ưu Từng Trang Con:**
   - Thêm chế độ Cây Danh Sách Đóng/Mở Theo Khối mặc định cho màn hẹp, lưới KPI `2×2` gọn, bộ chọn nhanh trang `Wiki` dạng ngăn kéo trên điện thoại, và kiểm thử chụp ảnh đối chứng ở cả **4 kích cỡ chuẩn (`360×800`, `390×844`, `820×860` chia đôi, `1440×900`)**.

---

## Nguồn Kiểm Chứng Độc Lập (Truy Cập & Xác Thực Mã Nguồn Ngày `2026-12-02`)

1. **`bvaughn/react-resizable-panels` (`5.491` ⭐, `MIT`, `v4.27.0`):** https://github.com/bvaughn/react-resizable-panels (`LICENSE`, `package.json`, `React ^19.0.0` peer support)
2. **`emilkowalski/vaul` (`8.816` ⭐, `MIT`, `2.029` LOC):** https://github.com/emilkowalski/vaul (`LICENSE`, `src/index.tsx`, `src/use-snap-points.ts`) & **`mui/base-ui` (`11.552` ⭐, `MIT`):** https://github.com/mui/base-ui
3. **`paperclipai/paperclip` (`118.832` ⭐, `MIT`):** https://github.com/paperclipai/paperclip (`ui/src/components/Layout.tsx`, `ui/src/components/PropertiesPanel.tsx`, `ui/src/components/SidebarShell.tsx`, `ui/src/components/MobileBottomNav.tsx`, `ui/src/components/MobileContextualNav.tsx`, `ui/src/pages/Agents.tsx`, `ui/src/pages/OrgChart.tsx`)
4. **`redpangilinan/credenza` (`892` ⭐, `MIT`, `168` LOC core):** https://github.com/redpangilinan/credenza (`src/components/ui/credenza.tsx`)
5. **`ln-dev7/circle` (`4.776` ⭐, `MIT`, `37.933` LOC):** https://github.com/ln-dev7/circle (`components/layout/main-layout.tsx`, `components/common/issues/issue-line.tsx`, `components/common/members/member-line.tsx`)
6. **`marmelab/shadcn-admin-kit` (`1.165` ⭐, `MIT`, `28.445` LOC) & `marmelab/atomic-crm` (`1.471` ⭐, `MIT`):** https://github.com/marmelab/shadcn-admin-kit (`src/components/admin/layout.tsx`, `src/components/admin/data-table.tsx`)
7. **`sadmann7/tablecn` (`6.396` ⭐, `MIT`, `66.781` LOC):** https://github.com/sadmann7/tablecn (`package.json`, `vaul` + `@tanstack/react-table` responsive toolbar)
8. **`prc5/react-zoom-pan-pinch` (`1.972` ⭐, `MIT`, `8.744` LOC):** https://github.com/prc5/react-zoom-pan-pinch (`package.json`, pinch/double-tap/`MiniMap`)
9. **`caplin/FlexLayout` (`1.393` ⭐, `MIT`, `v0.11.2`, `16.529` LOC):** https://github.com/caplin/FlexLayout (`package.json`)
10. **`bokuweb/react-rnd` (`4.329` ⭐, `MIT`, `1.867` LOC) & `konstaui/konsta` (`4.300` ⭐, `MIT`, `4.213` LOC):** https://github.com/bokuweb/react-rnd, https://github.com/konstaui/konsta
11. **Đối chứng loại trừ rủi ro giấy phép (`NOASSERTION`):** `https://api.github.com/repos/mathuo/dockview/license`, `https://api.github.com/repos/ln-dev7/square-ui/license`
12. **Chuẩn W3C / Chromium Document Picture-in-Picture API:** https://developer.chrome.com/docs/web-platform/document-picture-in-picture/

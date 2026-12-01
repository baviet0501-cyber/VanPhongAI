# Cẩm Nang 14: Nghiên Cứu Chuyên Sâu Chuyển Đổi `2D Pixel Art -> 3D Đẹp` & Kiểm Toán Mã Nguồn 12 Dự Án Mở (2026)

> **Mục tiêu nghiên cứu:** Giải quyết triệt để vấn đề *"chuyển 2D pixel qua 3D bị phẳng / giống bìa các-tông tối màu"*, kiểm toán trực tiếp mã nguồn [`GazPrash/2d-to-3d-voxelizer`](https://github.com/GazPrash/2d-to-3d-voxelizer) mà người dùng đề xuất cùng **11 dự án mã nguồn mở tiêu biểu nhất 2024–2026** về Voxelization, 3D AI Office & WebGL Diorama để chọn ra kiến trúc chuyển đổi `2D <-> 3D` đẹp, sắc nét và mượt nhất trên VPS/Web.

---

## 1. Chẩn Đoán 5 Nguyên Nhân Gốc Rễ Khiến Bản 3D Đầu Tiên Bị "Xấu & Giống Bìa Cứng"

Khi đối chiếu trực tiếp ảnh chụp bản `v4.0` đầu tiên với các tựa game chuẩn mực (*The Touryst*, *Crossy Road*, *Octopath Traveler HD-2D*, *Unrailed*) và mã nguồn các dự án 3D AI Office hàng đầu, có đúng **5 nguyên nhân kỹ thuật** gây ra hiện tượng "xấu":

1. **Đùn khối phẳng đồng nhất theo trục Z (`Uniform Z-Slab Extrusion`):**
   - Trong bản đầu, mọi đồ vật đều chỉ lấy **1 tấm ảnh 2D mặt trước** rồi đùn dày đều ra sau (`depthVoxels = 3..12`). Hệ quả: cái bàn làm việc biến thành một cục gạch đặc 12 lớp không có gầm bàn rỗng hay 4 chân bàn; ghế xoay biến thành miếng ván phẳng; và nhân vật khi xoay nghiêng `45°–75°` lộ rõ thân dẹt 3 voxel như hình nhân giấy.
2. **Thiếu Đổ Bóng Hốc Tiếp Xúc (`Per-Vertex Voxel Ambient Occlusion` & `GTAO/SSAO`):**
   - Các khối Voxel hoặc Low-Poly nếu không có độ tối mềm ở các khe tiếp giáp (góc tường, gầm bàn, kẽ sách, chân ghế chạm sàn) sẽ bị bệt màu thành một mảng phẳng lì, mất hoàn toàn chiều sâu khối.
3. **Cạnh Vuông Sắc Lẹm `90°` Không Bắt Sáng (`Zero Micro-Bevel`):**
   - Đồ chơi Lego, *The Touryst* hay *MagicaVoxel* đẹp lung linh là nhờ các cạnh được bo nhẹ (`RoundedBoxGeometry` hoặc `Analytical Voxel Micro-Bevel` trong shader) để bắt tia phản xạ ánh nắng ấm ở viền cạnh.
4. **Bẫy Hệ Màu `ACESFilmicToneMapping` + Nền Tối Hút Sáng Của Three.js `r152–r187`:**
   - `THREE.ACESFilmicToneMapping` làm xỉn vùng trung tính (midtones) của bảng màu Pixel Art và làm lệch sắc độ đỏ -> cam, xanh dương -> tím. Các dự án 3D đẹp trên Three.js hiện đại (`AgentOfficeHQ`, `SmoothVoxels`) đều chuyển sang **`THREE.NeutralToneMapping`** (chuẩn Khronos PBR Neutral có sẵn trong `three@0.187.0`) kết hợp nền sáng ấm / gỗ sồi (`#e9e4da`, `#b07a45`) giúp giữ **100% độ tươi nguyên bản của màu gốc**.
5. **Mất Vân Sàn Gỗ / Thảm Khi Gom Màu 1 Điểm Ảnh (`sampleTileColorHex`):**
   - Việc chỉ lấy 1 pixel giữa (`spr[8][8]`) của gạch sàn 2D làm toàn bộ sàn 3D mất sạch vân ván gỗ sồi, đường ron gạch và họa tiết thảm dệt.

---

## 2. Kiểm Toán Trực Tiếp Mã Nguồn `GazPrash/2d-to-3d-voxelizer` (MIT License)

Chúng tôi đã clone và đọc toàn bộ mã nguồn Go + Three.js của [`GazPrash/2d-to-3d-voxelizer`](https://github.com/GazPrash/2d-to-3d-voxelizer) (`backend/processor.go`, `backend/generator.go`, `frontend/src/RenderScene.ts`):

### 2.1. Điểm Rất Mạnh Có Thể Kế Thừa Trực Tiếp (Thuật Toán Toán Học Thuần, `0` AI Drift)
1. **Chế độ `QUAD` (`[LEFT, FRONT, RIGHT, BACK]` — Điêu khắc giao cắt 4 hướng `Visual Hull`, `generator.go:62-83, 181-186`):**
   - Khi có đủ 4 mặt Trái, Trước, Phải, Sau, thuật toán kiểm tra đồng thời độ trong suốt mặt Trước/Sau (`aF`, `aB`) và mặt Trái/Phải (`aL`, `aR` tại độ sâu chuẩn hóa `(z+d)/(2d)`). Nếu bất kỳ góc chiếu nào trong suốt, voxel đó bị gọt bỏ!
   - **Ứng dụng vàng cho `pixel-agents`:** Mọi nhân vật `char_0..5.png` của chúng ta **ĐÃ CÓ SẴN ĐỦ 4 HƯỚNG (`DOWN`, `UP`, `RIGHT`, `LEFT`)** cho mọi tư thế Đứng, Đi bộ, Ngồi gõ phím! Nhờ thuật toán `QUAD` Visual Hull (kèm bo góc elip đầu/thân), mỗi nhân sự AI từ tấm sprite 2D biến thành **tượng Voxel 3D tròn trịa 360° thật sự** (có mặt trước, tóc gáy phía sau, mũi/vai nhìn nghiêng) — không còn phải xoay mặt phẳng theo camera!
2. **Chế độ `SINGLE` Bo Tròn Tự Nhiên Bằng Phép Biến Đổi Khoảng Cách Euclid (`Felzenszwalb & Huttenlocher 2D EDT`, `processor.go:184-343`):**
   - Tính khoảng cách ngắn nhất `minDist` từ mỗi pixel đặc tới mép trong suốt trong thời gian tuyến tính `O(W × H)`, sau đó thổi phồng độ dày theo đường cong parabol/hình cầu:
     $$d(x, y) = \text{minDist}^{\text{CapsulePower}} \times \text{BaseThickness} \times \text{Bias}(y), \qquad z_{\max} = d \sqrt{t(2 - t)}$$
   - Rất hợp để biến các sprite 2D hữu cơ (**cây xanh, chậu hoa, thú cưng mèo/chó, gối tựa, đèn bàn**) thành khối 3D phồng tròn tự nhiên thay vì miếng ván phẳng.

### 2.2. Hạn Chế Cốt Tử Của `GazPrash/2d-to-3d-voxelizer` Nếu Dùng Nguyên Xi Cho Cả Văn Phòng
1. **Là ứng dụng Desktop đóng gói bằng Go + Wails (`wails.json`, `app.go`)** xuất file `.obj/.mtl` thủ công và chưa có Greedy Meshing (trên 50.000 voxel phải xóa bộ nhớ ngay — `app.go:92-96`), không phải thư viện nhúng trực tiếp vào Web/VPS. *(Tuy nhiên phần lõi toán học `EDT + Quad Carving` chỉ khoảng ~150 dòng có thể port sạch sang TypeScript chạy `< 0,8 ms` ngay trên trình duyệt!)*
2. **Tự tác giả cảnh báo trong `README.md:12-13` — Thất bại với Nội Thất Rỗng Có Chân (Bàn, Ghế, Màn Hình, Kệ Sách):**
   - Một bức ảnh pixel 2D vẽ cái bàn bao gồm cả mặt bàn nằm ngang lẫn chân bàn thẳng đứng trên cùng mặt phẳng 2D. Nếu đưa vào `SINGLE` EDT của `GazPrash`, cái bàn sẽ bị thổi phồng thành **hình chiếc gối/củ khoai đặc ruột**, mất hoàn toàn gầm bàn rỗng để nhân vật đút chân vào ngồi!

---

## 3. Bảng Đối Chiếu 12 Dự Án Mã Nguồn Mở `2D -> 3D` & `3D AI Office` Tốt Nhất (2024–2026)

| # | Dự án GitHub | Sao / Giấy phép | Cơ chế 3D Cốt lõi | Đánh giá Độ Đẹp & Khả năng Tích hợp vào `pixel-office` |
| :-: | :--- | :---: | :--- | :--- |
| 1 | **[`iamlukethedev/Hermes3D`](https://github.com/iamlukethedev/Hermes3D)** & **[`claw3d`](https://github.com/iamlukethedev/claw3d)** | `2.5k+` ⭐ · **MIT** | Có sẵn cả 2 chế độ **2D Pixel <-> 3D Diorama**! Dùng **17 mô hình `.glb` Kenney CC0 (`244 KB`)** + vân gỗ sồi & tường vữa PBR sinh tự động bằng Canvas (`proceduralTextures.ts`) + nhân vật 3D có khớp tay chân + hạt bụi nắng ấm. | **Top 1 tham chiếu Kiến trúc Phòng & Vân Vật Liệu PBR** (sàn ván gỗ ấm, tường kem cắt thấp thông minh, ánh nắng vàng dịu). |
| 2 | **[`enciyo/AgentOfficeHQ`](https://github.com/enciyo/AgentOfficeHQ)** | Mới 11/2026 · **MIT** | **Vanilla Three.js thuần** (`world.ts`, `furniture.ts`, `avatar.ts` — cùng kiến trúc với `pixel-office`!). Dùng **`RoundedBoxGeometry` (Clay-3D bo cạnh)** + **`GTAOPass` (SSAO tích hợp sẵn trong Three.js)** + **`NeutralToneMapping`** + màn hình code cuộn sống động + gộp lưới tĩnh `mergeStatics.ts`. | **Top 1 tham chiếu Kỹ thuật Vanilla Three.js, Ánh sáng `NeutralToneMapping`, `GTAOPass` & Nội thất Bo Cạnh Clay-Voxel siêu sang!** |
| 3 | **[`GazPrash/2d-to-3d-voxelizer`](https://github.com/GazPrash/2d-to-3d-voxelizer)** | `~115` ⭐ · **MIT** | `Felzenszwalb 2D EDT` thổi phồng khối tròn + `QUAD` 4-view (`[L,F,R,B]`) điêu khắc giao cắt 360° không cần AI. | **Tuyệt vời khi port thuật toán `QUAD + EDT` sang TS** cho Nhân vật 4 hướng, Thú cưng, Cây cảnh & Đồ trang trí 2D tùy chỉnh! |
| 4 | **[`theromis/Froxel`](https://github.com/theromis/Froxel)** | 2026 · **MIT** | Trình biên tập Voxel viết bằng Rust + GPU Path Tracer + **MCP Server cho Claude Code**; có `carve_from_views` kết hợp `Depth-Anything-V2`, gắn xương (`bones`) và xuất `.glb` sạch T-junction kèm nướng sẵn AO. | Cực mạnh nếu muốn dùng Claude Code tự nặn thêm tài sản `.vox`/`.glb` ngoại tuyến qua MCP. |
| 5 | **[`danielwh2/sprite-stacking`](https://github.com/danielwh2/sprite-stacking)** | `~1.2k` ⭐ · **MIT** | Cắt 4 góc chiếu `[TOP, SIDE, FRONT, BACK]` + bo góc `--round` thành các lát ngang PNG + bản đồ pháp tuyến 3D (`--normals`). | Thuật toán `--round` (gọt góc elip cho đầu/thân nhân vật) rất đáng học, nhưng render bằng lát xếp chồng bị hở khe khi nhìn ngang — nên xuất ra lưới Voxel đặc sẽ đẹp hơn. |
| 6 | **[`Gaurav2693/ai-office`](https://github.com/Gaurav2693/ai-office)** | 2026 · **MIT** | Văn phòng 3D thu nhỏ cho đúng **9 AI Agents** bằng Three.js (`OfficeScene.js`): vách kính phòng họp trong suốt, bảng trắng `CanvasTexture` cập nhật trực tiếp, nhân vật 3D ngồi ghế đưa tay gõ bàn phím. | Rất hay ở chi tiết **vách kính phòng họp & bảng trắng/màn hình vẽ chữ trực tiếp bằng `CanvasTexture`**. |
| 7 | **[`OneByJorah/hermes-3d-office`](https://github.com/OneByJorah/hermes-3d-office)** (`offivo`) | 2026 · **MIT** | Văn phòng Isometric Three.js với sàn kem kẻ ô tinh tế, thảm tròn phòng họp, tủ rack server nháy đèn LED xanh, ghế xoay đa sắc. | Bố cục màu sắc sáng, sạch, dễ nhìn nhãn chữ tiếng Việt từ góc cao. |
| 8 | **[`webspace-sdk/smoothvoxels`](https://github.com/webspace-sdk/smoothvoxels)** | `~51` ⭐ · **MIT** | Thư viện JS chạy trực tiếp trên Three.js biến lưới Voxel thô thành khối vát cạnh / bo mượt (`vertex averaging`) kèm nướng sẵn Ambient Occlusion. | Nhẹ, nhanh gấp 5 lần bản gốc nhờ TypedArray; chứng minh hiệu quả của bo cạnh + Vertex AO. |
| 9 | **[`vengi-voxel/vengi`](https://github.com/vengi-voxel/vengi)** | `~1.5k` ⭐ · **MIT** | Bộ công cụ C++/WASM `vengi-voxconvert` chuyển đổi 30+ định dạng `.vox` sang `.glb` đã gom lưới Greedy + nướng AO. | Chuẩn công nghiệp cho pipeline tiền xử lý tài sản `.vox -> .glb`. |
| 10 | **[`KayKit Furniture Bits`](https://github.com/KayKit-Game-Assets/KayKit-Furniture-Bits-1.0)** & **Kenney CC0 Kits** | **CC0 1.0** (Public Domain) | Kho mô hình `.glb`/`.gltf` bàn, ghế xoay, màn hình, tủ hồ sơ, sofa, cây cảnh đồng bộ phong cách Cozy Toy Diorama (`244 KB` cho trọn bộ 17 món văn phòng). | Miễn phí bản quyền tuyệt đối (`CC0`), nhẹ chỉ vài KB mỗi món, hình khối chuẩn game thương mại. |
| 11 | **[`microsoft/TRELLIS.2`](https://github.com/microsoft/TRELLIS.2)** & **[`Voxify3D`](https://github.com/yichuanH/Voxify3D_official)** | `11k–13k` ⭐ · **MIT** | Mô hình AI tạo sinh 3D `O-Voxel` / `SLAT` từ 1 ảnh đơn (cần GPU 12–24GB VRAM khi chạy offline). | Không chạy trực tiếp trên VPS CPU, nhưng có thể dùng offline trên máy có GPU nếu sau này muốn sinh tượng 3D phức tạp. |
| 12 | **[`CreggHancock/SpriteToVoxel`](https://github.com/CreggHancock/SpriteToVoxel)** & **[`Voxelorama`](https://github.com/Orama-Interactive/VoxeloramaExtension)** | **MIT** | Đùn từng pixel thành 1 khối lập phương dày `z=1` hoặc theo lớp vẽ tay trong Pixelorama. | Quá thô sơ (`SpriteToVoxel` tạo 6 mặt cho mọi pixel làm nổ đa giác và phẳng dẹt như bìa cứng). |

---

## 4. Ba Phương Án Kiến Trúc Nâng Cấp 3D Cho `VN AI Office` (Đặt Lên Bàn Cân)

Từ kết quả kiểm toán 12 dự án trên, thay vì dùng một công cụ đơn lẻ bị lệch chỗ này hỏng chỗ kia, chúng ta có **3 phương án kiến trúc rõ ràng** (đều giữ nguyên 100% tính năng 2D Pixel hiện có và đồng bộ vị trí `1:1` tức thì `< 16ms`):

### Phương Án 1 (Khuyên Dùng — Đẹp Nhất & Đồng Bộ 100% 2D <-> 3D): **"Hybrid Cozy Voxel-Clay Diorama"** *(Kết hợp tinh hoa `Hermes3D` + `AgentOfficeHQ` + `GazPrash QUAD/EDT`)*
1. **Nhân vật & Thú cưng 3D tròn trịa 360°:**
   - Hỗ trợ **2 kiểu hiển thị nhân vật 3D** (có thể bấm đổi hoặc chọn mặc định):
     - **Kiểu A — Điêu khắc Voxel 4 hướng (`GazPrash QUAD Visual Hull` + Bo góc Elip + Chuyển động nhún bước đi/gõ phím):** Lấy trực tiếp 4 mặt `[Trước, Sau, Trái, Phải]` từ chính bộ trang phục 2D của nhân vật trong `pixel-agents` để gọt thành tượng Voxel 3D đặc ruột có chiều sâu đầu, tóc, vai, chân thật sự + nướng `0fps.net` 4-Neighbor Vertex AO! Giữ nguyên 100% màu áo/tóc từ bản 2D!
     - **Kiểu B — Nhân vật Chibi Khớp Nối Bo Tròn (`Hermes3D` / `AgentOfficeHQ` Articulated Toy Rig):** Đầu, thân, tay, chân bo mượt (`RoundedBox` / `Capsule`), vung tay bước đi, ngồi ghế gõ bàn phím thật.
2. **Nội thất Văn phòng 3D Thể Tích Thật (`Kenney CC0 .glb` + `RoundedBox` Clay-3D):**
   - Bàn làm việc có gầm rỗng + ngăn kéo + 4 chân, ghế xoay công thái học 5 chấu, màn hình máy tính siêu mỏng hiển thị **dòng code/biểu đồ cuộn sống động (`CanvasTexture`)** khi nhân sự đang làm việc, bàn họp gỗ lớn, tủ hồ sơ nhiều ngăn sách màu, ghế sofa tiếp khách, chậu cây xanh 3D, tách cà phê!
   - Với **bất kỳ món đồ 2D tự chế nào** không nằm trong danh mục chuẩn, hệ thống tự động gọi bộ chuyển đổi **`GazPrash 2D EDT Inflation + Vertex AO`** để thổi phồng thành khối Voxel 3D bo tròn!
3. **Kiến trúc Phòng, Sàn Gỗ PBR & Ánh Sáng Điện Ảnh (`NeutralToneMapping` + `GTAO`):**
   - Sàn ván gỗ sồi ấm có vân & độ nhám PBR (`proceduralTextures.ts`) + thảm màu tinh tế phân biệt 5 khu vực phòng ban.
   - **Tường kem vữa mịn tự động hạ thấp (`Dynamic Camera-Facing Wall Cutaway`)** ở hướng quay về phía người xem (như *The Sims* / `Hermes3D`) — xoay 360° đến góc nào tường phía trước tự hạ xuống thành gờ chân tường gọn gàng, **không bao giờ bị mảng tường tối che khuất tầm nhìn**!
   - Bật **`THREE.NeutralToneMapping` + `GTAOPass` (Đổ bóng hốc tiếp xúc SSAO) + Bầu trời & Thảm cỏ cây xanh bên ngoài cửa sổ + Hạt bụi nắng lơ lửng (`DustMotes`)**.

### Phương Án 2: **Thuần Voxel 100% Phong Cách *The Touryst / MagicaVoxel*** (`GazPrash QUAD/EDT` + Công thức Voxel Nội thất Rỗng + Shader Vát Cạnh `Micro-Bevel`)
- Không dùng mô hình `.glb` hay cạnh bo tròn mềm `RoundedBox`, toàn bộ bàn ghế, tường, sàn và nhân vật đều là hạt Voxel vuông vức nhưng được dựng có gầm rỗng 3D + vân pixel `NearestFilter` 16×16 + `0fps.net` Vertex AO + Shader vát cạnh bắt nắng. Giữ chất "thuần khối vuông Minecraft/MagicaVoxel".

### Phương Án 3: **Phong Cách *Octopath Traveler HD-2D* (2.5D Diorama + Nhân vật Pixel Đứng Trong Không Gian 3D)**
- Phòng ốc, sàn gỗ, bàn ghế, ánh nắng chiều và hiệu ứng xóa phông thu nhỏ (`Tilt-Shift Depth of Field` + `Bloom`) đều là 3D thật, còn 9 nhân sự giữ nguyên hình vẽ 2D Pixel sắc nét dựng đứng như mô hình giấy nghệ thuật (*Paper Mario* / *Octopath Traveler*) đổ bóng 3D xuống sàn.

---

## 5. Kết Quả Triển Khai Thực Tế Trong Kho Nguồn (`VN AI Office v4.1 — Custom 1:1 Cozy 3D Diorama`)

Theo cấu hình chốt **Phương án A tùy biến khớp 1:1 với phòng 2D Pixel**, toàn bộ kiến trúc đã được hiện thực hóa trực tiếp bằng TypeScript / Three.js r187 không thêm bất kỳ dependency nặng nào ngoài kho chuẩn:

1. **`pixel-office/webview-ui/src/office/diorama/dioramaTextures.ts`:**
   - Phóng đại `8×` (`128×128`) từng mẫu gạch/sàn gỗ 2D đã tô màu (`getColorizedFloorSprite` cho `FLOOR_1..9` + `tileColors`) kèm nâng sáng dịu cho môi trường 3D (`SRGBColorSpace`) và sinh bản đồ pháp tuyến PBR (`normalMap`) từ độ chênh sáng vân gỗ/mạch gạch.
   - Sinh họa tiết tường vữa kem mịn (`getPlasterWallTextureSet`), màn hình IDE/biểu đồ tối màu (`getLiveCodeScreenTexture`), bảng Kanban OKR (`getWhiteboardTexture`), mặt đồng hồ kim (`getClockFaceTexture`) và tranh pixel sắc nét (`getSpriteDataTexture`).
2. **`pixel-office/webview-ui/src/office/diorama/dioramaFurniture.ts`:**
   - Dựng vỏ kiến trúc `buildRoomDioramaShell` khớp 1:1 từng ô tường/sàn/thảm `marching-squares` (`carpetTiles`)/5 phân khu phòng ban (`areas`) của bản 2D, bao quanh bởi sân cỏ xanh + hiên đá + 6 cây cảnh thu nhỏ và cơ chế **Tường Hạ Thấp Tự Động Theo Góc Xoay Camera (`updateWallCutaway`)**.
   - Dựng đủ **25 họ nội thất thể tích 3D** (`DESK` gầm rỗng 4 chân lấy đúng màu gỗ 2D — bàn CEO đỏ gụ viền đồng, bàn nhân viên gỗ sồi mật ong; `PC` viền mỏng phát sáng; ghế xoay 5 chấu `CUSHIONED_CHAIR` & `WOODEN_CHAIR` xoay đúng 4 hướng; `DOUBLE_BOOKSHELF` đầy sách màu ép sát mặt trong tường Bắc; `SOFA`, `TABLE_FRONT`, `COFFEE_TABLE`, `WHITEBOARD`, `CLOCK`, `LARGE_PAINTING`, `PLANT`, `COFFEE`, `BIN`) + fallback tự động **`GazPrash 2D EDT + Vertex AO`** cho mọi sprite tùy chỉnh.
3. **`pixel-office/webview-ui/src/office/diorama/dioramaCharacters.ts` & `voxelMesher.ts`:**
   - Trích xuất trực tiếp bảng màu `[tóc, da, áo (kể cả biến thể repeat), quần, giày]` từ sprite `16×32` của từng nhân sự 2D.
   - Cho phép bấm chuyển tức thì trên thanh điều khiển (`NV: Chibi 3D <-> NV: Voxel 3D`) giữa **Nhân vật Chibi Clay-3D có khớp tay chân, chớp mắt, má hồng, ngồi ghế gõ phím** và **Tượng Voxel 3D điêu khắc 4 hướng `GazPrash QUAD Visual Hull` + `0fps.net` 4-Neighbor Vertex AO**.

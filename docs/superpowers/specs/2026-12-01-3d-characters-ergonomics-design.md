# Thiết Kế Kiến Trúc — Nâng Cấp Model Nhân Vật 3D Modular (`.glb`), Chất Liệu Cozy Soft Clay & Công Thái Học Bàn – Ghế – Tay Gõ Phím

- **Ngày:** 2026-12-01
- **Phạm vi:** `pixel-office/webview-ui/src/office/diorama/` + `pixel-office/webview-ui/public/assets/models/`
- **Chế độ áp dụng:** `3D Diorama` (`NV: Chibi 3D` -> nâng cấp lên Hybrid Modular Rigged `.glb` Soft Clay; giữ nguyên tương thích 100% với chế độ `2D Pixel` và `NV: Voxel 3D`)
- **Skill bổ sung cho giai đoạn triển khai:** `cloudai-x/threejs-skills@threejs-loaders`, `cloudai-x/threejs-skills@threejs-asset-pipeline`

---

## 1. Mục Tiêu & Tiêu Chí Thành Công

Giải quyết triệt để 3 điểm yếu cốt lõi của bản 3D Diorama hiện tại:

1. **Tạo hình nhân vật & thú cưng thật sự dễ thương, hết cảm giác nhựa:**
   - Thay thế nhân vật Chibi ghép hình cầu/viên thuốc bằng bộ **model CC0 rigged `.glb` sạch bản quyền thương mại** (lưu offline 100% trong repo) kết hợp phụ kiện modular gắn vào xương và khuôn mặt biểu cảm động 5 trạng thái.
   - Chuẩn hóa toàn bộ vật liệu nhân vật, thú cưng và nội thất về phong cách **Cozy Soft Clay / Matte Pastel** (bề mặt đất sét lì mịn, giảm bóng nhựa specular, thêm rim light ấm nhẹ, chỉ giữ điểm nhấn satin/kim loại trên gỗ CEO, đồng thau, gọng kính và màn hình).
2. **Kích thước bàn làm việc gọn gàng, hài hòa & chấm dứt lỗi tay gõ không khí:**
   - Áp dụng **Ergonomic 3D Coupling** giữ nguyên lưới 2D `default-layout-2.json` 1:1 (không phá 2D Pixel hay 446 unit test hiện có), đồng thời thu gọn chiều sâu bàn trong 3D và kéo cụm bàn – ghế – bàn phím – tay nhân vật khớp tọa độ chính xác đến từng centimet.
   - Khi nhân vật ngồi làm việc (`working`) hoặc nghỉ (`idle`) tại ghế, đầu gối chui gọn dưới gầm bàn (`y < 0.63`), mông đặt đúng trên mặt đệm ghế (`y = 0.44`), và hai bàn tay đặt sát ngay trên hàng phím bàn phím (`sai số <= 0.05` ô) thay vì gõ lơ lửng giữa không trung.
3. **Ổn định 60 FPS & không rò rỉ tài nguyên WebGL:**
   - Tổng tam giác toàn bộ 9 nhân sự + 2 thú cưng giữ dưới `25.000 tris`.
   - Có fallback tức thì sang bản Chibi Soft Clay công thái học nếu `.glb` đang tải hoặc thiếu tệp; dọn sạch GPU resources khi chuyển `3D <-> 2D`.

---

## 2. Kiến Trúc Tổng Thể & Ranh Giới Module

Tách rõ 5 module chuyên biệt trong `pixel-office/webview-ui/src/office/diorama/` để mỗi module có 1 trách nhiệm duy nhất, dễ kiểm thử độc lập:

```text
pixel-office/webview-ui/
├── public/assets/models/
│   ├── characters/                  # Bộ CC0 rigged .glb (Kenney Mini Characters 1 hoặc tương đương CC0)
│   └── pets/                        # 2 model thú cưng CC0 .glb (chó + mèo)
└── src/office/diorama/
    ├── cozyClayMaterials.ts         # Chuẩn hóa vật liệu Cozy Soft Clay + warm rim shader + pastel tone
    ├── workstationErgonomics.ts     # Nguồn chân lý tọa độ bàn, ghế, bàn phím, chuột, màn hình & target tay
    ├── characterAssetRegistry.ts    # GLTFLoader cache + SkeletonUtils.clone + AnimationMixer + clip mapping
    ├── characterFaceOverlay.ts      # CanvasTexture biểu cảm khuôn mặt 5 trạng thái + chớp mắt tự nhiên
    ├── characterModularSockets.ts   # Bone socket (head/torso/back) + preset phụ kiện 9 vai trò & 2 thú cưng
    ├── dioramaCharacters.ts         # Điều phối render nhân vật & thú cưng (GLB Soft Clay + fallback + Voxel)
    ├── dioramaFurniture.ts          # Tiêu thụ workstationErgonomics.ts & cozyClayMaterials.ts cho bàn/ghế/PC
    └── DioramaCanvas.tsx            # Truyền layout + seats + dt thực cho AnimationMixer và quản lý lifecycle
```

### Luồng dữ liệu mỗi khung hình (`DioramaCanvas` -> các module)

1. `DioramaCanvas` gọi `computeWorkstationErgonomics(layout, seats, seatWorkstations)` mỗi khi `layout` thay đổi -> xuất bản đồ `Map<uid, DeskErgonomics>` và `Map<seatUid, SeatErgonomics>`.
2. `dioramaFurniture.ts` đọc `DeskErgonomics` & `SeatErgonomics` để dựng bàn thu gọn, ghế xoay kéo sát gầm bàn, bàn phím/chuột/màn hình và dùng `CozyClayMaterialKit`.
3. `dioramaCharacters.ts` nhận `characters`, `pets`, `seats`, `seatErgonomicsMap`, `dtSec`, `nowMs`:
   - Nếu `CharacterAssetRegistry` đã tải xong `.glb`, clone 1 rigged actor cho từng `agentId` / `petId` bằng `SkeletonUtils.clone()`, áp dụng `CozyClayMaterialKit.stylizeLoadedModel()`, gắn `CharacterModularSockets` và `CharacterFaceOverlay`.
   - Cập nhật `AnimationMixer.update(dtSec)` theo FSM (`WALK -> walk`, `isSeated -> sit`, `IDLE -> idle`) có `crossFadeTo(0.18s)`.
   - Khi `isSeated` tại trạm có `SeatErgonomics`, áp dụng **Keyboard-Anchored Hand Pose** lên khớp vai/khuỷu tay sau bước mixer để hai bàn tay đặt sát tọa độ bàn phím thực tế.
   - Cập nhật biểu cảm khuôn mặt trên `CharacterFaceOverlay` theo trạng thái live (`working`, `idle`, `walking`, `waiting`, `done`).

---

## 3. Chi Tiết Thiết Kế 4 Trụ Cột

### 3.1. Asset Pipeline Modular `.glb` & Biểu Cảm Động

- **Nguồn tài sản CC0 offline:**
  - Sử dụng bộ nhân vật CC0 rigged `.glb` nhẹ (ưu tiên **Kenney Mini Characters 1** — CC0 1.0 Public Domain, tỷ lệ mini chibi tròn đáng yêu, xương thống nhất, có sẵn clip `idle`, `walk`, `sit`) và 2 thú cưng CC0 `.glb` (chó/mèo).
  - Kiểm tra rõ giấy phép `LICENSE-CC0.txt` đi kèm trong `public/assets/models/LICENSE.txt`.
  - Mọi `.glb` được chép tự động sang `pixel-office/dist/assets/models/` qua `esbuild.js` (`copyAssets()` đã chép toàn bộ `webview-ui/public/assets` -> `dist/assets`).
- **Tách bộ xương an toàn (`characterAssetRegistry.ts`):**
  - Cache 1 `GLTF` gốc cho mỗi đường dẫn tệp.
  - Mỗi nhân vật tạo bản sao bằng `SkeletonUtils.clone(gltf.scene)` (từ `three/examples/jsm/utils/SkeletonUtils.js`) và sở hữu `THREE.AnimationMixer` riêng.
  - Chuẩn hóa kích thước khi nạp: đo `Box3` thực của model gốc và áp dụng hệ số scale cố định để chiều cao đứng chuẩn là **`1.28` ô** và điểm thấp nhất của giày chạm đúng `y = 0.00`.
  - Ánh xạ tên clip linh hoạt (`idle` / `Idle`, `walk` / `Walk` / `run`, `sit` / `Sit` — nếu clip `sit` không có trong tệp `.glb`, tạo tư thế ngồi chuẩn trên xương hông/gối của rig đó).
- **Bone Sockets cho 9 vai trò (`characterModularSockets.ts`):**
  - Tự động dò xương theo tên chuẩn (`head`/`Head`, `torso`/`spine`/`chest`, `arm-left`/`arm-right`/`LeftArm`/`RightArm`, `leg-left`/`leg-right`).
  - Gắn `THREE.Group` socket lên `head`, `torso`, `back` để lắp phụ kiện nhận diện cho đúng 9 nhân sự VN AI Office:
    1. `01. Trợ Lý Điều Hành (LEAD)`: Ve áo vest + cà vạt đỏ + huy hiệu vàng.
    2. `02. Nghiên Cứu`: Kính tròn gọng vàng + thẻ lanyard.
    3. `03. Content & Đa Kênh`: Khăn choàng cổ mềm + kính gọng dày.
    4. `04. Thiết Kế & Media`: Mũ nồi họa sĩ nghiêng (beret) + thẻ studio.
    5. `05. Quảng Cáo`: Kính gọng mảnh + đường viền áo khoác thể thao.
    6. `06. SP & Copywriter`: Blazer sáng + dây đeo thẻ công ty.
    7. `07. Chốt Sale`: Tai nghe CSKH 1 bên có cần micro + bảng tên.
    8. `08. Kế Toán & ROI`: Kính gọng chữ nhật + cà vạt xanh.
    9. `09. Kỹ Thuật (Tech)`: Tai nghe chụp đầu có vòng LED cyan phát sáng nhẹ + mũ hoodie sau lưng.
  - 2 Thú cưng: Vòng cổ màu (đỏ cho chó, xanh cho mèo) gắn chuông vàng trên cổ.
- **Biểu cảm khuôn mặt động (`characterFaceOverlay.ts`):**
  - Dựng mặt nạ cong nhẹ (`PlaneGeometry` hoặc patch hình cầu áp sát phía trước mặt trên `headSocket`, `depthWrite: false`, `polygonOffset`) dùng `THREE.CanvasTexture` kích thước `128×128` sắc nét.
  - 5 trạng thái biểu cảm rõ rệt, tự chuyển theo `Character`:
    - `working`: mắt tập trung liếc nhẹ sang trái/phải + miệng nhỏ chăm chú.
    - `idle`: mắt tròn long lanh + nụ cười dịu + má hồng pastel.
    - `walking`: mắt mở tươi + miệng cười hào hứng.
    - `waiting`: mắt mở to ngạc nhiên + dấu chấm hỏi / lông mày nhướn khi chờ CEO duyệt.
    - `done`: mắt cười cong `^ ^` + má ửng hồng trong 2.5 giây sau khi hoàn thành bàn giao hoặc task.
  - Nhịp chớp mắt đồng bộ với `ch.blinkShut > 0` của `OfficeState`.

### 3.2. Hệ Vật Liệu Cozy Soft Clay (`cozyClayMaterials.ts`)

Chấm dứt cảm giác bóng nhựa PBR bằng bộ quy chuẩn vật liệu dùng chung cho cả `.glb` và nội thất Three.js:

| Vai trò bề mặt | Loại Material | `roughness` | `metalness` | `envMapIntensity` | Chi tiết bổ sung |
| :--- | :--- | :---: | :---: | :---: | :--- |
| Da & Tóc nhân vật (`claySkin`, `clayHair`) | `MeshStandardMaterial` + `onBeforeCompile` | `0.88–0.94` | `0.00` | `0.18` | Soft warm Fresnel rim (`strength: 0.14`, màu kem ấm `#fff1dc`) tạo độ tròn phúng phính kiểu đất sét mịn |
| Quần áo, ghế, sofa, lông thú (`clayFabric`) | `MeshPhysicalMaterial` | `0.92` | `0.00` | `0.22` | `sheen: 0.52`, `sheenRoughness: 0.72`; khử chói màu (`saturation × 0.82`) |
| Mặt bàn & gỗ kiến trúc (`warmWood`) | `MeshStandardMaterial` | `0.78` | `0.02` | `0.42` | Dùng `getWoodGrainTextureSet()` vân thẳng mịn; riêng bàn CEO dùng `clearcoat: 0.22` nhẹ |
| Tường vữa kem (`plasterWall`) | `MeshStandardMaterial` | `0.90` | `0.00` | `0.28` | Giữ texture vữa kem, không loá sáng |
| Đồng thau, gọng kính, chân bàn (`accentMetal`) | `MeshStandardMaterial` | `0.36` | `0.78` | `0.85` | Điểm nhấn tinh tế có kiểm soát |

- Mọi material được gắn `onBeforeCompile` bắt buộc có `customProgramCacheKey` riêng (ví dụ `'cozy-soft-clay-rim'`) và đảm bảo HDR NaN-safe (`pow(max(0.0001, ...))`, `normalize(v + vec3(1e-5))`).

### 3.3. Hệ Tỷ Lệ Công Thái Học Bàn – Ghế – Tay Gõ Phím (`workstationErgonomics.ts`)

Giữ nguyên 100% tọa độ lưới 2D trong `default-layout-2.json`, mọi chuyển đổi tỷ lệ nằm gọn trong `workstationErgonomics.ts`:

| Thông số (đơn vị: 1 ô = 1.0) | Bản cũ (lỗi) | Chuẩn công thái học mới | Mục đích |
| :--- | :---: | :---: | :--- |
| Kích thước mặt bàn nhân sự (`DESK_FRONT`) | `2.84 × 1.66` | **`2.28 × 1.12`** | Gọn gàng, đúng tỷ lệ nhân vật chibi `1.28` |
| Kích thước mặt bàn CEO (`station-ceo-desk`) | `2.84 × 1.66` | **`2.46 × 1.22`** | Nổi bật hơn bàn nhân viên nhưng vẫn hài hòa |
| Chiều cao mặt bàn / gầm bàn | `0.74 / 0.66` | **`0.70 / 0.63`** | Tay đặt thoải mái, đầu gối lọt gọn dưới gầm |
| Tâm Z bàn (`DESK_FRONT` hàng `R..R+1`) | `R + 1.00` (mép trước `R + 1.83`) | **`R + 1.46`** (mép trước **`R + 2.02`**) | Xóa khoảng trống `0.67` ô trước mặt người ngồi |
| Tâm Z ghế xoay ghép cặp (`seatRow = R + 2`) | `R + 2.50` | **`R + 2.26`** | Ghế áp sát gầm bàn, đầu gối chui gọn dưới bàn, tầm với vai -> phím vừa khít `~0.34` ô |
| Cao độ đệm ghế / đỉnh tựa lưng ghế | `0.485 / 0.99` | **`0.44 / 0.84`** | Tựa lưng gọn, không che vai & cổ áo nhân vật |
| Tọa độ Z bàn phím + chuột | `R + 1.44` | **`R + 1.86`** (cao **`y = 0.72`**) | Nằm đúng tầm với tự nhiên của cẳng tay Chibi (`0.34` ô, không căng/không hụt tay) |
| Tọa độ Z màn hình PC | `R + 0.55` | **`R + 1.24`** | Cách mặt nhân vật ~`1.0` ô, màn hình viền mỏng gọn |

- **Khóa tay chạm bàn phím (`applyKeyboardHandPose`):**
  - Cho từng ghế đã ghép bàn, `SeatErgonomics` lưu sẵn `keyboardWorldPos: THREE.Vector3` và `mouseWorldPos: THREE.Vector3` (tính theo hướng xoay `yaw` của bàn/ghế, hỗ trợ đủ 4 hướng UP/DOWN/LEFT/RIGHT).
  - Sau khi `AnimationMixer` chạy clip ngồi, tính hướng từ khớp vai tới vị trí phím trái/phải (`keyboardWorldPos ± 0.14` theo trục ngang của bàn) và đặt góc xoay khớp vai + khuỷu tay để hai bàn tay hạ đúng lên mặt phím (`y = 0.73 ± 0.018` khi gõ, hoặc đặt nghỉ tự nhiên trên thảm da/chuột khi `Idle`).
  - Khi nhân vật bắt đầu đi (`WALK`), tắt override tay ngay lập tức để clip `walk` đánh tay tự nhiên.
  - Chặn xung đột lối đi: `seatBackTransitions` tiếp tục hoạt động bình thường; việc đẩy tâm bàn từ `R + 1.00` xuống `R + 1.46` giữ mặt bàn hoàn toàn nằm trong 2 hàng bị chặn `R..R+1` + sát mép hàng ghế `R + 2` (vốn đã bị chặn với người khác), **không lấn vào bất kỳ ô lối đi nào**.

### 3.4. Xử Lý Lỗi, Fallback & Ngân Sách Hiệu Năng

- **Graceful Fallback:** Trong 100–300ms đầu khi `.glb` đang load bất đồng bộ (hoặc nếu thiếu tệp trong môi trường test headless), nhân vật render ngay bằng bản Chibi Soft Clay dự phòng dùng chung `CozyClayMaterialKit` + `WorkstationErgonomics` + `CharacterFaceOverlay`. Khi `.glb` load xong, hoán đổi mượt sang rigged `.glb` ở frame kế tiếp và kích hoạt `shadowMap.needsUpdate = true`.
- **Quản lý bộ nhớ GPU:** Mỗi khi `DioramaCanvas` unmount (chuyển sang `2D Pixel`), hủy toàn bộ `AnimationMixer`, giải phóng mọi cloned material/texture/geometry tự tạo (giữ lại template cache nhẹ ở registry để chuyển lại `3D` dưới `<16ms`).
- **Ngân sách render:** Tổng tam giác 9 nhân sự + 2 thú cưng `< 25.000 tris`; giữ nguyên 4-tier adaptive FPS (`60 / 12 / 2 / 0 FPS`), không bật thêm render target ngoài `EffectComposer` đã có.

---

## 4. Kế Hoạch Kiểm Thử

1. **Unit Tests (`pixel-office/webview-ui/test/`):**
   - `workstationErgonomics.test.ts`:
     - Kiểm tra khoảng cách hình học từ đầu bàn tay seated đến `keyboardWorldPos` luôn `<= 0.05` ô.
     - Kiểm tra độ cao hông ngồi `>=` mặt đệm ghế (`0.44`), đỉnh đầu gối `<` gầm bàn (`0.63`), và bàn không lấn sang ô lối đi walkable xung quanh.
   - `cozyClayAndFace.test.ts`:
     - Kiểm tra `stylizeLoadedModel()` chuẩn hóa vật liệu da/vải sang `roughness >= 0.85`, `metalness === 0`, giữ đúng màu sắc và `dispose()` không lỗi.
     - Kiểm tra `CharacterFaceOverlay` tạo và chuyển đổi đủ 5 trạng thái (`working`, `idle`, `walking`, `waiting`, `done`) + trạng thái chớp mắt.
   - Chạy toàn bộ bộ test hiện có (`55+` tệp, `446+` test) đảm bảo không phá vỡ bất kỳ tính năng 2D/3D nào.
2. **Visual Verification (Browser Close-up trên `http://127.0.0.1:3100/`):**
   - Góc 3/4 phía trước cận cảnh: xác nhận khuôn mặt cute với biểu cảm rõ, chất liệu lì mịn hết nhựa, phụ kiện gắn đúng đầu/ngực, bàn gọn đẹp và **hai bàn tay đặt trúng lên bàn phím**.
   - Góc 3/4 phía sau cận cảnh: xác nhận ngồi đúng trên đệm ghế, tựa lưng gọn, đầu gối chui gọn gầm bàn.
   - Tương tác live (`Bàn Giao Thử` + chuyển `Chiều Nắng` / `Ca Đêm 24/7`): xác nhận animation xương `walk` mượt, đi ra từ hông ghế không xuyên vật thể/tường, biểu cảm đổi trạng thái và `0` lỗi console/WebGL.

# Cẩm Nang Kiến Trúc Kỹ Thuật (R2): Engine WebGL 2D ↔ 3D Voxel Diorama & Thuật Toán Greedy Meshing Cho Văn Phòng AI 24/7

> **Mã tài liệu:** `R2-WEBGL-VOXEL-DIORAMA-SPEC-2026`  
> **Vai trò nghiên cứu:** Research Subagent R2 — *2D ↔ 3D Voxel Diorama WebGL Engine & Greedy Meshing Architect*  
> **Đối tượng áp dụng:** Nền tảng Văn phòng Nhân sự AI vận hành 24/7 trên VPS (dựa trên kiến trúc cốt lõi của `pixel-agents`), hỗ trợ chuyển đổi tức thì **Flat (2D Pixel)** ↔ **Diorama (3D Voxel)**, camera xoay 360°, ánh sáng theo **Mood** (`Sunny Afternoon` / `Golden Sunset` / `Night Shift`), hiển thị **Silhouette** xuyên tường, và tương tác 3D sắc nét cho tiếng Việt (`Be Vietnam Pro` NFC).  
> **Dữ liệu kiểm chứng:** Đối chiếu đa nguồn WebGL/WebGPU năm 2026 (*AppScale Nov 2026*, *Utsubo Three.js r186/r187 Guide Sep 2026*, *PkgPulse 2026*, *PixiJS v8 Docs*, *WebKit Bugzilla*) kết hợp **Benchmark thực nghiệm trực tiếp** (`bench_voxel_meshing.py`) trên 100% tài nguyên sprite thật của kho mã `pixel-agents`.

---

## Mục Lục

1. [Tóm Tắt Điều Hành & Quyết Định Kiến Trúc Cốt Lõi (Executive Summary)](#1-tóm-tắt-điều-hành--quyết-định-kiến-trúc-cốt-lõi-executive-summary)
2. [So Sánh Đa Nguồn Engine WebGL / 3D (2026) & Vận Hành 24/7 Không Nóng Máy](#2-so-sánh-đa-nguồn-engine-webgl--3d-2026--vận-hành-247-không-nóng-máy)
   - 2.1. Bảng đối chiếu 4 phương án Engine (Bundle, Re-render, Mobile VRAM, 24/7 Context Loss)
   - 2.2. Phát hiện quan trọng từ kiểm toán mã nguồn `pixel-agents` hiện hữu (`ToolOverlay.tsx` 60Hz trap)
   - 2.3. Bộ điều phối Khung hình Thích ứng 4 Tầng (`AdaptiveLoopController`: `60 → 12 → 2 → 0 FPS`)
   - 2.4. Phòng thủ Mất Ngữ cảnh WebGL (`webglcontextlost` / `webglcontextrestored`) & Trần RAM Safari iOS
3. [Benchmark Thực Nghiệm Greedy Voxel Meshing Trên Sprite Thật Của `pixel-agents`](#3-benchmark-thực-nghiệm-greedy-voxel-meshing-trên-sprite-thật-của-pixel-agents)
   - 3.1. Phương pháp luận & 5 Thuật toán Meshing được đo kiểm
   - 3.2. Kết quả Benchmark theo từng nhóm tài nguyên thật (Characters, 38 Furniture PNGs, Walls, Carpets, Pets)
   - 3.3. Kết quả Benchmark Toàn Cảnh Văn Phòng 8 Agent + 40 Nội Thất + 2 Pet & Bộ Nhớ Geometry Cache
   - 3.4. Mã nguồn TypeScript Production cho `CulledGreedyVoxelMesher` + Lazy LRU Cache
4. [Đặc Tả Kỹ Thuật Chi Tiết Bộ Dựng 3D Diorama (`DioramaRenderer`)](#4-đặc-tả-kỹ-thuật-chi-tiết-bộ-dựng-3d-diorama-dioramarenderer)
   - 4.1. Hệ Trục Tọa Độ Chuẩn Hóa 2D (`col * 16, row * 16`) ↔ 3D (`x = col, y = height, z = row`) & Camera 360°
   - 4.2. Xử lý 360° Cho Nhân Vật 4 Hướng (Camera-Relative 4-Way Voxel Figurine) & Nội Thất Khối Đặc
   - 4.3. Kỹ Thuật Dựng 2-Pass **Silhouette** Xuyên Tường Bằng `GreaterDepth` + Hardware Stencil (Chống Tự Che Khuất)
   - 4.4. Raycasting 3D Tốc Độ Cao (`Proxy Hit-Box`) Cho Nhân Vật, Bàn CEO Red-Lane & Tủ Hồ Sơ Memory Cabinet
   - 4.5. Lớp Phủ HTML Phép Chiếu Sắc Nét (`CrispDOMOverlayProjector`) Cho Tiếng Việt `Be Vietnam Pro` NFC & Context Gauge
   - 4.6. Hệ Thống Ánh Sáng Khí Sắc (**Mood Presets**: `Sunny Afternoon`, `Golden Sunset`, `Night Shift`)
   - 4.7. Giao Thức Chuyển Đổi Tức Thì **Flat (2D)** ↔ **Diorama (3D)** Đồng Bộ Camera & Bảo Toàn `OfficeState`
5. [Danh Mục Kiểm Tra Triển Khai (Production Readiness Checklist) & Tài Liệu Tham Khảo](#5-danh-mục-kiểm-tra-triển-khai-production-readiness-checklist--tài-liệu-tham-khảo)

---

## 1. Tóm Tắt Điều Hành & Quyết Định Kiến Trúc Cốt Lõi (Executive Summary)

Qua kiểm toán trực tiếp mã nguồn `pixel-agents` (`officeState.ts`, `gameLoop.ts`, `renderer.ts`, `ToolOverlay.tsx`, `projection.ts`, `CONTEXT.md`) và chạy benchmark thực nghiệm trên toàn bộ tài nguyên sprite gốc (256 khung hình của 8 nhân vật, 38 tệp PNG nội thất gốc, 16 mảnh tường bitmask, 45 mảnh thảm marching-squares, 36 khung hình thú cưng), chúng tôi đưa ra **5 quyết định kiến trúc dứt khoát**:

1. **Chọn `Vanilla Three.js` (`three@0.187.x`, Imperative Loop) nạp lười (`lazy chunk ~138 KB gzip`) kết hợp giữ nguyên `<canvas 2D>` gốc cho chế độ `Flat`:**
   - `pixel-agents` hiện chỉ có **4 dependency runtime duy nhất** (`react`, `react-dom`, `@xterm/xterm`, `@xterm/addon-fit`) và toàn bộ trạng thái thế giới nằm trong lớp khả biến (mutable class) `OfficeState` cập nhật qua `requestAnimationFrame`.
   - Dùng `Vanilla Three.js` gắn trực tiếp vào `OfficeState` đạt **0 lần React re-render mỗi khung hình**, tiết kiệm **~185 KB gzip** so với `React Three Fiber + drei` và **~320 KB – 1.8 MB gzip** so với `Babylon.js`, đồng thời tránh hoàn toàn rủi ro xung đột trạng thái WebGL (`resetState()`, lỗi mất mặt nạ stencil) của mô hình gộp `PixiJS + Three.js`.
2. **Bắt buộc áp dụng Thuật toán #4 (`Culled-Interior + 2D Greedy Voxel Surface Meshing`) cho Nhân vật/Nội thất động và Thuật toán #5 (`Greedy Architectural Slabs`) cho Tường/Sàn:**
   - So với cách đùn ngây thơ `1-cube-per-pixel` (`BoxGeometry` cho từng pixel), thuật toán **Culled + 2D Greedy Surface** loại bỏ 100% các mặt khuất bên trong khối và gộp các vùng cùng màu trên bề mặt, giúp văn phòng **8 Agent + 40 Nội thất + 2 Pet** giảm từ **233.400 tam giác xuống 19.710 tam giác (-91,56%)**, và nếu tính cả vỏ kiến trúc Tường + Sàn thì giảm từ **1.050.552 tam giác xuống 19.818 tam giác (-98,11%)**!
   - Bộ nhớ Geometry Cache toàn cục (cho toàn bộ 337 sprite hoạt ảnh & hướng xoay) giảm từ **82,66 MB xuống 13,52 MB (Float32)** và chỉ còn **6,59 MB khi lượng tử hóa 16-bit (`Int16/Uint8`)** — nằm cực sâu dưới ngưỡng trần 256–384 MB của Mobile Safari iOS.
3. **Khắc phục điểm nghẽn ngầm 60Hz trong `ToolOverlay.tsx` hiện tại và triển khai `AdaptiveLoopController` 4 tầng (`60 / 12 / 2 / 0 FPS`):**
   - Mã nguồn `pixel-agents` gốc tại `ToolOverlay.tsx:115-124` đang gọi `setTick(n => n + 1)` vô điều kiện ở 60 FPS, ép React đối soát lại DOM 60 lần/giây ngay cả khi mọi agent đứng yên. Khi nâng cấp lên văn phòng VPS mở 24/7, ta thay bằng phép gán trực tiếp `element.style.transform = translate3d(...)` làm tròn theo `devicePixelRatio` và hạ nhịp dựng xuống **12 FPS** khi các agent ngồi gõ phím (vẫn bắt trọn 100% chu kỳ gõ `0.3s`, màn hình PC `0.2s`, chớp mắt `0.15s`), **2 FPS / On-Demand** khi nghỉ, và **0 FPS** khi ẩn tab — đảm bảo quạt laptop/điện thoại của CEO **không bao giờ quay**.
4. **Dựng **Silhouette** xuyên tường (đúng chuẩn thuật ngữ `CONTEXT.md` dòng 172) bằng `THREE.GreaterDepth` kết hợp `Hardware Stencil Bitmask` (0 FBO phụ):**
   - Chỉ dùng `GreaterDepth` đơn thuần trên mô hình voxel có độ dày sẽ gây lỗi **tự che khuất (self-occlusion)** lên chính các khối lõm của nhân vật. Kết hợp `stencilRef = 1` trên Tường và `stencilRef = 2` trên Nhân vật giúp vẽ bóng phẳng trung tính (`#6b728e`) **chỉ khi bị Tường che**, không tốn thêm RenderTarget và không chồng lấp độ trong suốt (alpha overdraw).
5. **Hiển thị Tiếng Việt (`Be Vietnam Pro` NFC) & `ContextBar` bằng Lớp Phủ HTML Phép Chiếu Tọa Độ Nguyên (`CrispDOMOverlayProjector`):**
   - Không vẽ chữ tiếng Việt vào texture 3D hay SDF vì dấu chồng (`ệ, ắ, ử, ỗ`) ở cỡ chữ 12–16px sẽ bị nhòe khi thu phóng. Dùng lớp phủ DOM neo theo `Vector3.project(camera)` với tọa độ làm tròn theo `Math.round(px * dpr) / dpr` giúp chữ sắc như dao cạo ở mọi góc xoay 360° và hỗ trợ đầy đủ nút bấm đóng/duyệt lệnh.

---

## 2. So Sánh Đa Nguồn Engine WebGL / 3D (2026) & Vận Hành 24/7 Không Nóng Máy

### 2.1. Bảng Đối Chiếu 4 Phương Án Engine Cho `pixel-agents` (Số Liệu Kiểm Chứng 2026)

Các số liệu dung lượng gói dưới đây được tổng hợp và kiểm chứng chéo từ phép đo thực tế bằng `esbuild 0.28.2 --bundle --minify` trên npm tháng 11/2026 (*AppScale Engineering Benchmarks*, *PkgPulse 2026*, *Utsubo Three.js r186/r187 Guide*, *PixiJS v8 Mixing Guide*):

| Tiêu chí kỹ thuật | **1. Vanilla `Three.js` (`r187`) + Canvas 2D gốc** *(Khuyên dùng)* | **2. `React Three Fiber 9.8` + `@react-three/drei 10.7`** | **3. `Babylon.js 9.37` (`@babylonjs/core`)** | **4. `PixiJS v8.7+` + `Three.js` (Shared WebGL Context)** |
| :--- | :--- | :--- | :--- | :--- |
| **Dung lượng gói tăng thêm (min + gzip, lazy chunk)** | **~135 – 148 KB** (Tree-shaken ESM: `WebGLRenderer`, `OrbitControls`, `BufferGeometryUtils`) | **~320 KB** tổng / **+185 KB** tăng thêm (R3F import toàn bộ namespace `three`, làm mất khả năng tree-shaking) | **~455 KB** (nếu deep-import cực chuẩn) / **1.950 KB (1,95 MB)** nếu barrel-import `@babylonjs/core` | **~245 – 280 KB** (`three` ~135 KB + `pixi.js` v8 ~115 KB) |
| **Đồng bộ 60 FPS với `OfficeState` khả biến (0 React re-render)** | **Tuyệt đối tự nhiên (Zero-glue):** Vòng lặp đọc thẳng `officeState.characters`, cập nhật `mesh.position` trực tiếp như `renderer.ts` hiện tại | **Phải đi đường vòng:** Phải bọc `OfficeState` vào `useFrame` + `useRef` imperative; nếu lỡ dùng props/state sẽ kích hoạt React Reconciler gây giật khung hình | Tốt (`scene.registerBeforeRender`), nhưng hệ tọa độ mặc định **Left-Handed** ngược chiều chuẩn toán học Three.js/WebGL | Phức tạp: Phải gọi `threeRenderer.resetState()` và `pixiRenderer.resetState()` mỗi frame trên cùng 1 context |
| **Chế độ `Flat` (2D Pixel) hiện hữu** | **Giữ nguyên 100%** `renderer.ts` (`CanvasRenderingContext2D`, 0 KB thêm, 0 MB VRAM khi xem 2D) | Vẫn phải giữ `<canvas 2D>` riêng hoặc viết lại 2D trong WebGL (lãng phí công sức) | Phải giữ `<canvas 2D>` riêng hoặc dùng `Babylon.GUI` nặng nề | Thừa thãi: *AppScale (07/2026)* chỉ rõ dưới vài trăm sprite thì Canvas 2D thuần tối ưu hơn PixiJS; Pixi và Three **không chia sẻ được GPU Texture** |
| **Quản lý RAM / VRAM trên Mobile Safari (iOS 17–26)** | **Rất nhẹ (~18–28 MB tổng VRAM):** Kiểm soát từng `BufferGeometry.dispose()` và hạ kích thước canvas về `0×0` khi tắt 3D | Tự động `dispose` khi unmount component, nhưng giữ cây Fiber trung gian và toàn bộ thư viện `drei` trong JS Heap | Engine khởi tạo sẵn nhiều buffer hệ thống (UBO, scene caches, post-process pipeline) tốn RAM nền cao hơn | Rủi ro cao nhất trên iOS: Bắt buộc bật `stencil: true` chung, nhân đôi bộ nhớ quản lý state của 2 renderer cùng lúc |
| **Phục hồi Mất Ngữ cảnh 24/7 (`webglcontextlost`)** | **Kiểm soát 100% ở mức thấp:** Bắt sự kiện trên `canvas`, dừng loop, dựng lại `WebGLRenderer` từ `VoxelMeshCache` trong `< 120 ms` | Phụ thuộc cơ chế khởi tạo lại `<Canvas>` của R3F (dễ mất trạng thái camera `OrbitControls` nếu không lưu ngoài) | Có cơ chế khôi phục nội bộ tốt của engine nhưng nặng khi nạp lại shader WGSL/GLSL | **Dễ vỡ nhất:** Khi mất context, việc đồng bộ khởi tạo lại `pixiRenderer.init({ context })` từ `threeRenderer` rất dễ gây màn hình đen |
| **Điều tiết FPS Thích ứng (`60 → 12 → 2 → 0 FPS`)** | **Chủ động hoàn toàn (15 dòng code):** Bộ đếm thời gian quyết định khi nào gọi `renderer.render(scene, camera)` | Có `frameloop="demand"` + `invalidate()`, nhưng muốn ép nhịp mượt `12 FPS` khi gõ phím vẫn phải tự viết bộ hẹn giờ ngoài | Phải tự ngắt/mở `engine.runRenderLoop` và tự quản lý bộ đếm thời gian | Phải đóng băng đồng thời cả Ticker của PixiJS lẫn vòng lặp của Three.js |

> [!IMPORTANT]
> **Kết luận lựa chọn Engine:** Kiến trúc **Dual-View Chia Sẻ `OfficeState` (`Canvas 2D Flat` + `Lazy-Loaded Vanilla Three.js Diorama`)** là phương án tối ưu tuyệt đối. Người dùng mở văn phòng ở chế độ `Flat` mặc định không phải tải thêm bất kỳ byte WebGL nào (`0 KB`). Ngay lần đầu bấm nút chuyển sang `Diorama`, trình duyệt tải gói `diorama-engine.js` (~138 KB gzip) trong `< 80 ms` trên mạng nội bộ/4G và dựng ngay cảnh 3D từ cùng đối tượng `officeState` đang chạy.

### 2.2. Phát Hiện Kiểm Toán Quan Trọng Trong `pixel-agents`: "Bẫy 60Hz React Re-render" Ở `ToolOverlay.tsx`

Khi đọc trực tiếp tệp `webview-ui/src/office/components/ToolOverlay.tsx` (dòng `115–124`), chúng tôi phát hiện đoạn mã sau:

```tsx
// HIỆN TRẠNG TRONG pixel-agents (ToolOverlay.tsx:115-124) — CẦN THAY THẾ KHI CHẠY 24/7!
const [, setTick] = useState(0);
useEffect(() => {
  let rafId = 0;
  const tick = () => {
    setTick((n) => n + 1); // <--- KÍCH HOẠT REACT RECONCILIATION 60 LẦN/GIÂY VÔ ĐIỀU KIỆN!
    rafId = requestAnimationFrame(tick);
  };
  rafId = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(rafId);
}, []);
```

**Tác hại khi treo tab 24/7 giám sát VPS:**
- Ngay cả khi cả 8 nhân sự AI đang nghỉ (`Idle`) và camera hoàn toàn đứng yên, `setTick` vẫn ép React chạy lại hàm render của `ToolOverlay`, tạo lại mảng JSX cho toàn bộ nhân vật và gọi `el.getBoundingClientRect()` 60 lần mỗi giây (**216.000 lần mỗi giờ**, **5,18 triệu lần mỗi ngày**!). Trên MacBook Air M-series hoặc iPhone, việc đánh thức Main Thread liên tục ở 60Hz ngăn CPU đi vào trạng thái ngủ sâu C-state, làm hao pin và ấm máy.

**Giải pháp triệt để trong kiến trúc mới:**
1. **Tách Nội dung (React State) khỏi Vị trí (Imperative DOM Transform):** React chỉ render lại nội dung thẻ nhãn khi có sự kiện giao thức thực sự (thay đổi `activityText`, `bubbleType`, `contextTokens`, `selectedAgentId`, `hoveredAgentId` — trung bình chỉ vài giây một lần).
2. **Cập nhật tọa độ bằng `Map<number, HTMLElement>` qua `transform: translate3d(...)`:** Trong vòng lặp khung hình thích ứng, bộ chiếu tọa độ (`Flat` hoặc `Diorama`) chỉ cập nhật `style.transform` trực tiếp trên phần tử DOM khi tọa độ màn hình thực sự thay đổi $\ge 0.5\text{ px}$ (bỏ qua hoàn toàn Layout/Reflow của trình duyệt!).

### 2.3. Bộ Điều Phối Khung Hình Thích Ứng 4 Tầng (`AdaptiveLoopController`)

Dựa trên các hằng số thời gian thực tế trong `webview-ui/src/constants.ts` của `pixel-agents`:
- Tốc độ đi bộ: `WALK_SPEED_PX_PER_SEC = 48` (mỗi giây dịch chuyển 48 sprite pixel = 3 ô gạch → **cần 60 FPS** để chuyển động mượt mà).
- Nhịp gõ phím / đọc tài liệu: `TYPE_FRAME_DURATION_SEC = 0.3s` (**3,33 Hz**).
- Nhịp màn hình PC nhấp nháy: `FURNITURE_ANIM_INTERVAL_SEC = 0.2s` (**5,0 Hz**).
- Nhịp chớp mắt tự nhiên: `BLINK_SHUT_SEC = [0.1, 0.17]` (**~6–10 Hz** khi có nhân vật chớp mắt).

Theo định lý lấy mẫu, khi không có nhân vật đi bộ và người dùng không xoay camera, dựng hình ở **12 FPS (`83,33 ms/frame`)** bắt trọn vẹn 100% mọi khung hình gõ phím, màn hình máy tính và chớp mắt mà **tiết kiệm 80% tải GPU/CPU**!

```mermaid
stateDiagram-v2
    [*] --> Tier3_60FPS: Khởi tạo / Chuyển sang Diorama
    Tier3_60FPS: Tier 3 — 60 FPS (16.6ms)\nCamera đang xoay/damping, Agent/Pet đang WALK,\nhoặc hiệu ứng Matrix / Fade Bubble
    Tier2_12FPS: Tier 2 — 12 FPS (83.3ms)\nKhông ai đi bộ, Camera tĩnh,\ncó Agent đang ngồi TYPE / READ / PC sáng
    Tier1_Demand: Tier 1 — On-Demand (~0.5–2 FPS)\nTất cả Agent IDLE / Nghỉ tại ghế,\nchỉ vẽ khi có nhịp Blink hoặc tin nhắn WS
    Tier0_Paused: Tier 0 — 0 FPS (Ngủ đông GPU)\nTab bị ẩn (visibilityState = hidden)\nhoặc đang ở chế độ Flat 2D

    Tier3_60FPS --> Tier2_12FPS: Sau 400ms hết tương tác & không còn WALK/Matrix
    Tier2_12FPS --> Tier3_60FPS: Pointer/Wheel/Touch hoặc Agent bắt đầu WALK
    Tier2_12FPS --> Tier1_Demand: Tất cả Agent chuyển sang Inactive/Idle
    Tier1_Demand --> Tier2_12FPS: Có Agent nhận nhiệm vụ mới (isActive = true)
    Tier1_Demand --> Tier3_60FPS: Người dùng chạm/xoay Camera hoặc chọn ghế
    Tier3_60FPS --> Tier0_Paused: Tab ẩn / Đổi sang Flat 2D
    Tier2_12FPS --> Tier0_Paused: Tab ẩn / Đổi sang Flat 2D
    Tier1_Demand --> Tier0_Paused: Tab ẩn / Đổi sang Flat 2D
    Tier0_Paused --> Tier3_60FPS: Tab hiện lại & đang ở Diorama
```

#### Mẫu Mã Nguồn Production: `AdaptiveLoopController.ts`

```typescript
import { CharacterState, PetState } from '../types.js';
import type { OfficeState } from '../engine/officeState.js';

export type FrameTier = 0 | 1 | 2 | 3;

export class AdaptiveLoopController {
  private rafId = 0;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private lastStepTime = 0;
  private lastRenderTime = 0;
  private interactionCooldownUntil = 0;
  private dirtyDemand = true;
  private running = false;

  constructor(
    private readonly officeState: OfficeState,
    private readonly isDioramaActive: () => boolean,
    private readonly isCameraDamping: () => boolean,
    private readonly onUpdate: (dt: number) => void,
    private readonly onRender: () => void,
  ) {}

  /** Đánh thức vòng lặp lên 60 FPS ngay lập tức khi có thao tác chuột/cảm ứng/WS */
  public wakeInteraction(durationMs = 450): void {
    const now = performance.now();
    this.interactionCooldownUntil = Math.max(this.interactionCooldownUntil, now + durationMs);
    this.dirtyDemand = true;
  }

  /** Đánh dấu cần vẽ 1 khung hình đơn lẻ (dùng cho Tier 1 Demand) */
  public invalidate(): void {
    this.dirtyDemand = true;
  }

  public computeTier(now: number): FrameTier {
    if (document.visibilityState === 'hidden' || !this.isDioramaActive()) {
      return 0;
    }
    if (now < this.interactionCooldownUntil || this.isCameraDamping()) {
      return 3; // 60 FPS khi xoay/pan/zoom camera
    }

    for (const ch of this.officeState.getCharacters()) {
      if (
        ch.state === CharacterState.WALK ||
        ch.matrixEffect !== null ||
        (ch.bubbleType === 'waiting' && ch.bubbleTimer > 0 && ch.bubbleTimer <= 0.5)
      ) {
        return 3; // 60 FPS khi đi bộ, spawn Matrix, hoặc bóng thoại đang mờ dần
      }
    }
    for (const pet of this.officeState.pets) {
      if (pet.state !== PetState.IDLE || (pet.bubbleType && pet.bubbleTimer <= 0.5)) {
        return 3;
      }
    }

    // Kiểm tra có Agent đang làm việc tại bàn (gõ phím / đọc / PC nhấp nháy)
    for (const ch of this.officeState.characters.values()) {
      if (ch.isActive || ch.blinkShut > 0) {
        return 2; // 12 FPS bắt trọn nhịp gõ 0.3s, PC 0.2s, blink 0.1s
      }
    }

    return 1; // Deep Idle: chỉ vẽ khi có sự kiện invalidate hoặc nhịp chớp mắt kế tiếp
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.lastStepTime = performance.now();
    const tick = (now: number) => {
      if (!this.running) return;
      const tier = this.computeTier(now);

      if (tier === 0) {
        // Khi ẩn tab: ngừng rAF hoàn toàn, chỉ duy trì nhịp logic nhẹ 1Hz nếu cần
        this.lastStepTime = now;
        this.idleTimer = setTimeout(() => {
          if (this.running) this.rafId = requestAnimationFrame(tick);
        }, 500);
        return;
      }

      const dt = Math.min((now - this.lastStepTime) / 1000, 0.1);
      const minIntervalMs = tier === 3 ? 0 : tier === 2 ? 83.33 : 500;

      if (tier === 3 || now - this.lastRenderTime >= minIntervalMs || this.dirtyDemand) {
        this.lastStepTime = now;
        this.lastRenderTime = now;
        this.dirtyDemand = false;
        this.onUpdate(dt);
        this.onRender();
      }

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public stop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
    if (this.idleTimer) clearTimeout(this.idleTimer);
  }
}
```

### 2.4. Phòng Thủ Mất Ngữ Cảnh WebGL (`webglcontextlost`) & Giới Hạn Bộ Nhớ Mobile Safari 24/7

Khi tab trình duyệt mở liên tục nhiều ngày để theo dõi VPS (trên macOS khi gập/mở máy chuyển đổi GPU tích hợp ↔ rời, Chrome cập nhật tiến trình GPU ngầm, hoặc iOS Safari thu hồi VRAM khi chuyển ứng dụng), sự kiện `webglcontextlost` **chắc chắn sẽ xảy ra**.

1. **Giới hạn cứng trên Safari iOS (iOS 17 / 18 / 26):**
   - WebKit áp đặt trần bộ nhớ Canvas/WebGL khoảng **256 MB – 384 MB** mỗi tab (*BugKit #195325, #219780*). Một kết cấu 4K không nén hoặc việc thay đổi `canvas.width/height` liên tục khi trượt thanh bên (`TerminalDrawer`) có thể gây rò rỉ bộ nhớ đệm trên iOS nếu không debounce hoặc không giải phóng đúng chuẩn.
   - **Quy tắc bắt buộc khi hủy Canvas trên Safari:** Trước khi gỡ thẻ `<canvas>` khỏi DOM, phải gán `canvas.width = 0; canvas.height = 0;` sau khi gọi `renderer.dispose()`.
   - **Khóa trần `devicePixelRatio`:** Trên điện thoại màn hình `dpr = 3` (iPhone Pro Max), dựng 3D ở `dpr = 3` tốn gấp **2,25 lần** số điểm ảnh và băng thông bộ nhớ đệm so với `dpr = 2` mà mắt thường không phân biệt được trên khối voxel. Bắt buộc dùng `renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))`.

2. **Quy trình 4 bước Tự Phục Hồi Trong Suốt (`Zero-Crash Context Recovery`):**
   - **Bước 1 (`webglcontextlost`):** Gọi ngay `event.preventDefault()` (nếu không gọi, trình duyệt sẽ vĩnh viễn không bao giờ phát sự kiện khôi phục!). Tạm dừng `AdaptiveLoopController`.
   - **Bước 2 (Giữ nguyên CPU `VoxelGeometryCache`):** Vì toàn bộ `THREE.BufferGeometry` trong Three.js giữ mảng `Float32Array` / `Uint16Array` trên bộ nhớ JavaScript (CPU RAM), khi mất GPU context ta **không cần chạy lại thuật toán Greedy Meshing** — chỉ cần đánh dấu các shadow map / render target đã hỏng.
   - **Bước 3 (`webglcontextrestored`):** Khởi tạo lại trạng thái đèn, shadow map (`light.shadow.map?.dispose(); light.shadow.map = null;`), gọi `await renderer.compileAsync(scene, camera)` (sử dụng `KHR_parallel_shader_compile` không chặn luồng chính), và tiếp tục vòng lặp!
   - **Bước 4 (Watchdog Chống Rò Rỉ GPU 24/7):** Cứ mỗi 5 phút ghi nhận `renderer.info.memory.geometries` và `renderer.info.memory.textures`. Trong văn phòng 8 agent + 40 nội thất, con số này phải đi ngang tuyệt đối (`< 450 geometries`, `< 32 textures`). Nếu vượt ngưỡng cảnh báo `> 1.000`, tự động chạy `voxelCache.pruneLRU()`.

---

## 3. Benchmark Thực Nghiệm Greedy Voxel Meshing Trên Sprite Thật Của `pixel-agents`

### 3.1. Phương Pháp Luận & 5 Thuật Toán Được Đo Kiểm

Chúng tôi đã viết và thực thi kịch bản kiểm chuẩn `/scratch/bench_voxel_meshing.py` đọc trực tiếp **100% dữ liệu pixel thật** từ kho mã `pixel-agents`:
- **8 Nhân vật (256 khung hình `16×32`):** Gồm 6 nhân vật gốc trong `defaultCharacterProfiles.ts` (`Suit`, `Dress`, `Spike`, `Aura`, `Tidy`, `Bob`) ghép lớp đúng thứ tự `LAYERS` từ `webview-ui/src/characters/art/` (có áp dụng đổi màu HSL `colorize` & `wardrobe.json` swaps làm phát sinh dải màu chuyển sắc thực tế!) cộng thêm 2 nhân vật chuyên trách (`CEO Liaison`, `Memory Librarian`).
- **38 Sprite PNG Nội thất gốc (42 biến thể tính cả đối xứng `:left`):** Toàn bộ 25 thư mục trong `public/assets/furniture/` (`DESK_FRONT`, `TABLE_FRONT`, `DOUBLE_BOOKSHELF`, `PC_FRONT_ON_1..3`, `SOFA`, `LARGE_PLANT`, `WHITEBOARD`, `WOODEN_CHAIR`...).
- **16 Mảnh Tường Auto-Tile (`wall_0.png`, `16×32`)**, **45 Mảnh Thảm Marching-Squares (`carpet_0..2.png`, `16×16`)**, **9 Mẫu Sàn (`floor_0..8.png`, `16×16`)**, **36 Khung hình Thú cưng (`Claudio` & `Gitcat`, `16×32` & `32×32`)**, và **3 Bóng thoại JSON (`11×13`)**.

Năm thuật toán tạo lưới 3D từ `SpriteData = string[][]` được đặt lên bàn cân:

1. **Algo 1 — Naive `1-Cube-Per-Pixel`:** Mỗi điểm ảnh không trong suốt (`pixel !== ''`) sinh ra 1 khối `BoxGeometry(1, 1, D)` gồm 6 mặt = **12 tam giác**, **24 đỉnh**, **36 chỉ số (`Uint16`)** = **936 byte/pixel** (`Float32` pos + normal + color + index).
2. **Algo 2 — `1D RLE Same-Color Box`:** Quét ngang từng hàng, gộp các điểm ảnh liền kề có **cùng mã màu hex** thành 1 khối hộp `BoxGeometry(w, 1, D)`.
3. **Algo 3 — `2D Greedy Same-Color Box`:** Thuật toán tham lam chữ nhật cực đại 2 chiều trên các điểm ảnh **cùng mã màu hex**, xuất ra `BoxGeometry(w, h, D)` sơn màu theo đỉnh (`vertexColors: true`, không cần texture). Tuy nhiên giữa hai khối khác màu chạm nhau (ví dụ: mắt chạm da mặt, vân gỗ sáng chạm vân gỗ tối) vẫn còn các mặt bên `-X/+X/+Y/-Y` nằm khuất bên trong khối.
4. **Algo 4 — `Culled-Interior + 2D Greedy Voxel Surface` *(Khuyên dùng chuẩn mực)*:**
   - **Mặt Trước (`+Z`) & Mặt Sau (`-Z`):** Phân rã bằng 2D Greedy chữ nhật cực đại theo từng màu (`2 quad = 4 tam giác / vùng màu`).
   - **Mặt Viền Cạnh (`-X, +X, +Y, -Y`):** **Triệt tiêu 100% mặt khuất nội bộ** — chỉ sinh mặt cạnh tại những điểm ảnh giáp ranh vùng trong suốt (`''` hoặc rìa ảnh), sau đó tiếp tục gộp dọc theo đường biên bằng **1D Run-Length cùng màu**! Giữ nguyên `vertexColors: true` sắc nét tuyệt đối, không cần bind bất kỳ texture nào, triệt tiêu hoàn toàn hiện tượng Z-fighting nội bộ khi vẽ bóng mờ Ghost!
5. **Algo 5 — `Pixel-Textured Silhouette Greedy` (`NearestFilter` Texture + Opaque Mask):**
   - Áp texture pixel-art gốc (`THREE.NearestFilter`) lên mặt Trước/Sau, nhờ đó bộ chia lưới 2D Greedy gộp **toàn bộ điểm ảnh đục bất kể khác màu** thành một vài tứ giác lớn duy nhất, kết hợp mặt viền cạnh RLE lấy mẫu UV tại mép ảnh.

---

### 3.2. Kết Quả Benchmark Theo Từng Nhóm Tài Nguyên Thật (`pixel-agents`)

| Nhóm Tài Nguyên Thật | Thuật Toán Meshing | Số Khối / Vùng | Số Tam Giác (Tris) | Số Đỉnh (Verts) | Giảm Tam Giác (%) | Bộ Nhớ Buffer (Float32) | Thời Gian Build (Python CPU)* |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| **Characters**<br>*(8 nhân vật × 32 frame = 256 frame `16×32`)* | 1. Naive 1-Cube/Pixel | 69.584 | 835.008 | 1.670.016 | 0,00% | 63.604,1 KB | 11,29 ms |
| | 2. 1D RLE Same-Color Box | 41.868 | 502.416 | 1.004.832 | -39,83% | 38.270,0 KB | 10,83 ms |
| | 3. 2D Greedy Same-Color Box | 30.216 | 362.592 | 725.184 | -56,58% | 27.619,3 KB | 102,00 ms |
| | **4. Culled + 2D Greedy Surface** | **30.216** | **152.104** | **304.208** | **-81,78%** | **11.586,0 KB** | **169,80 ms** |
| | 5. Textured Silhouette Greedy | 4.192 | 45.216 | 90.432 | -94,58% | 3.090,9 KB | 138,25 ms |
| **Furniture Catalog**<br>*(Toàn bộ 38 PNG gốc)* | 1. Naive 1-Cube/Pixel | 14.926 | 179.112 | 358.224 | 0,00% | 13.643,3 KB | 2,16 ms |
| | 2. 1D RLE Same-Color Box | 4.624 | 55.488 | 110.976 | -69,02% | 4.226,6 KB | 1,77 ms |
| | 3. 2D Greedy Same-Color Box | 2.457 | 29.484 | 58.968 | -83,54% | 2.245,9 KB | 12,35 ms |
| | **4. Culled + 2D Greedy Surface** | **2.457** | **12.330** | **24.660** | **-93,12%** | **939,2 KB** | **24,43 ms** |
| | 5. Textured Silhouette Greedy | 330 | 3.312 | 6.624 | -98,15% | 226,4 KB | 22,41 ms |
| **Wall Auto-Tiles**<br>*(16 mảnh bitmask `16×32`)* | 1. Naive 1-Cube/Pixel | 8.192 | 98.304 | 196.608 | 0,00% | 7.488,0 KB | 0,92 ms |
| | 3. 2D Greedy Same-Color Box | 87 | 1.044 | 2.088 | -98,94% | 79,5 KB | 3,59 ms |
| | **4. Culled + 2D Greedy Surface** | **87** | **628** | **1.256** | **-99,36%** | **47,8 KB** | **7,52 ms** |
| | 5. Textured Silhouette Greedy | 16 | 192 | 384 | -99,80% | 13,1 KB | 7,57 ms |
| **Carpets**<br>*(45 mảnh Marching-Squares `16×16`)* | 1. Naive 1-Cube/Pixel | 7.600 | 91.200 | 182.400 | 0,00% | 6.946,9 KB | 1,08 ms |
| | **4. Culled + 2D Greedy Surface** | **231** | **1.764** | **3.528** | **-98,07%** | **134,4 KB** | **9,71 ms** |
| **Pets (Claudio + Gitcat)**<br>*(36 frame `16×32` & `32×32`)* | 1. Naive 1-Cube/Pixel | 6.858 | 82.296 | 164.592 | 0,00% | 6.268,6 KB | 2,21 ms |
| | **4. Culled + 2D Greedy Surface** | **2.965** | **16.280** | **32.560** | **-80,22%** | **1.240,1 KB** | **29,12 ms** |
| **Speech Bubbles**<br>*(3 mẫu JSON `11×13`)* | 1. Naive 1-Cube/Pixel | 334 | 4.008 | 8.016 | 0,00% | 305,3 KB | 0,05 ms |
| | **4. Culled + 2D Greedy Surface** | **64** | **360** | **720** | **-91,02%** | **27,4 KB** | **0,93 ms** |

*\*Ghi chú hiệu năng CPU: Thời gian trên đo bằng Python thuần (CPython 3.12) cho toàn bộ hàng trăm frame. Khi chạy trong động cơ V8 JIT (TypeScript trên TypedArray) và biên dịch lười theo từng frame xuất hiện (`lazy per-frame caching`), mỗi frame nhân vật `16×32` chỉ mất **~0,04 – 0,08 ms**!*

#### Soi Chi Tiết Từng Vật Thể Tiêu Biểu (Micro-Benchmark)

| Tài Nguyên Đơn Lẻ | Pixel Đục | Naive (Tris) | Greedy Box (Tris) | **Culled Surface (Tris)** | Textured Sil. (Tris) | Tỷ Lệ Giảm (Culled Surf) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| `TABLE_FRONT` (Bàn họp lớn `48×64`, 3×4 ô) | 2.534 | 30.408 | 264 | **112** | 24 | **-99,63%** |
| `DESK_FRONT` (Bàn làm việc / Bàn CEO `32×32`) | 914 | 10.968 | 264 | **112** | 24 | **-98,98%** |
| `SOFA_FRONT` (Ghế sofa `32×24`) | 510 | 6.120 | 240 | **112** | 28 | **-98,17%** |
| `WHITEBOARD` (Bảng trắng kiến trúc `32×32`) | 448 | 5.376 | 480 | **168** | 12 | **-96,88%** |
| `Bubble Permission` (Bóng xin quyền `11×13`) | 114 | 1.368 | 204 | **92** | 36 | **-93,27%** |
| `DOUBLE_BOOKSHELF` (Tủ Memory Cabinet `32×32`) | 526 | 6.312 | 1.308 | **522** | 84 | **-91,73%** |
| `PC_FRONT_ON_1` (Máy tính đang chạy `16×32`) | 317 | 3.804 | 1.068 | **440** | 108 | **-88,43%** |
| `Pet 'Claudio' WalkRight0` (`32×32`) | 258 | 3.096 | 1.056 | **496** | 224 | **-83,98%** |
| `Agent 'Dress' Down Type0` (`16×32`) | 323 | 3.876 | 1.812 | **686** | 124 | **-82,30%** |
| `Agent 'Suit' Down Walk0` (`16×32`) | 297 | 3.564 | 1.704 | **688** | 164 | **-80,70%** |
| `LARGE_PLANT` (Cây cảnh tán lá phức tạp `32×48`) | 826 | 9.912 | 5.040 | **2.034** | 544 | **-79,48%** |

---

### 3.3. Benchmark Toàn Cảnh Văn Phòng 8 Agent + 40 Nội Thất + 2 Pet & Bộ Nhớ Cache

Mô phỏng dựa trên bố cục thực tế `default-layout-1.json` (lưới `21×22`, 46 ô tường, 174 ô sàn, 36 nội thất sẵn có + bổ sung 4 nội thất điều hành gồm **Bàn CEO Red-Lane**, **Tủ Hồ Sơ Memory Cabinet**, **Bảng Trắng Kiến Trúc**, **Cây Đại Sảnh** = **đúng 40 nội thất**, **8 Agent hoạt động**, **2 Pet**, **2 Bóng thoại**):

#### A. Khối Lượng Dựng Hình Trực Tiếp Mỗi Khung Hình (Live Scene Frame Budget)

| Thành Phần Cảnh | Naive `1-Cube/Pixel` | `2D Greedy Box` | **`Culled + Greedy Surface` + `Greedy Shell`** *(Đề xuất)* | `Textured Silhouette` + `Greedy Shell` |
| :--- | ---: | ---: | ---: | ---: |
| **8 Agent + 40 Nội thất + 2 Pet + 2 Bubble** | 233.400 tris (466.800 verts) | 46.848 tris (93.696 verts) | **19.710 tris** (39.420 verts, **-91,56%**) | 5.584 tris (11.168 verts, -97,61%) |
| **Vỏ Kiến Trúc (46 Tường + 174 Sàn)** | 817.152 tris (1.634.304 verts) | 1.980 tris | **108 tris** (**5 khối tường + 4 tấm sàn**, **-99,99%**) | 108 tris (9 khối hộp kiến trúc) |
| **TỔNG TOÀN CẢNH MỖI FRAME** | **1.050.552 tam giác** | **48.828 tam giác** | **19.818 tam giác (-98,11%)** | **5.692 tam giác (-99,46%)** |
| **VRAM Hình Học Đang Vẽ** | **78,15 MB** | 3,64 MB | **1,47 MB** (Float32) / **0,72 MB** (Quantized16) | **0,38 MB** (+ ~0,5 MB Sprite Atlas) |
| **Số Draw Calls (sau gộp tĩnh + BatchedMesh)** | > 450 (nếu gộp theo vật) / 87.546 (nếu rời!) | ~55 draw calls | **14 – 24 draw calls** *(dưới xa ngưỡng 100 của Mobile!)* | **12 – 20 draw calls** |

#### B. Dung Lượng Bộ Nhớ Đệm Hình Học Toàn Cục (Complete Geometry Cache — Tất cả 337 Sprite Frame)

Giả sử người dùng mở tab suốt 7 ngày, tất cả 8 nhân vật đã đi qua mọi hướng (`down/up/right/left`), mọi trạng thái (`walk/type/read/seated` = 256 frame), cộng toàn bộ 42 biến thể nội thất, 36 frame thú cưng và 3 bóng thoại được lưu hết vào `VoxelGeometryCache`:

- **Naive `1-Cube/Pixel` Cache:** `1.111.224` tam giác | `2.222.448` đỉnh → **82,66 MB RAM/VRAM** (nếu tính thêm biến thể nhắm mắt `blink` nhân đôi frame nhân vật lên 512 frame sẽ vọt lên **~144,8 MB**, ăn mất một nửa giới hạn WebGL của iPhone!).
- **`Culled + 2D Greedy Surface` Cache (Float32 chuẩn):** `181.764` tam giác | `363.528` đỉnh → **13,52 MB** (**giảm 83,64%**).
- **`Culled + 2D Greedy Surface` Cache (Lượng tử hóa `Int16` pos + `Int8` normal + `Uint8` sRGB color):** Chỉ còn đúng **6,59 MB** cho toàn bộ văn phòng!
- **Tối ưu thực tế với Blink:** Khi chớp mắt (`blinkShut > 0`), chỉ có 2–6 điểm ảnh vùng mắt thay đổi, hoặc ta chỉ tạo lưới `blink` lười cho hướng đang nhìn (LRU giới hạn tối đa `192` mục cache nhân vật ≈ **< 5 MB VRAM** cố định vĩnh viễn!).

---

### 3.4. Mã Nguồn TypeScript Production: `CulledGreedyVoxelMesher.ts`

Dưới đây là module biến đổi trực tiếp `SpriteData = string[][]` của `pixel-agents` thành `THREE.BufferGeometry` đơn nhất, loại bỏ 100% mặt khuất nội bộ, gộp chữ nhật tham lam 2D cho mặt trước/sau và gộp RLE 1D cho viền cạnh, căn chuẩn điểm neo đáy-giữa (`bottom-center` cho nhân vật/thú cưng hoặc `top-left tile` cho nội thất):

```typescript
import * as THREE from 'three';
import type { SpriteData } from '../types.js';
import { TILE_SIZE } from '../types.js';

export interface VoxelMeshOptions {
  /** Độ dày khối đùn tính theo đơn vị voxel (mặc định: 3 voxel = 3/16 ô gạch cho nhân vật) */
  depthVoxels?: number;
  /** Điểm neo ngang: 'center' (nhân vật/pet) hoặc 'left' (nội thất đặt theo ô) */
  anchorX?: 'center' | 'left';
  /** Căn đáy sprite tại y = 0 */
  anchorBottom?: boolean;
}

const VOXEL = 1 / TILE_SIZE; // 0.0625 đơn vị thế giới 3D = 1 pixel của sprite 2D
const _tmpColor = new THREE.Color();

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.length === 9 ? hex.slice(0, 7) : hex;
  _tmpColor.set(clean); // Tự động chuyển sRGB -> Linear trong Three.js ColorManagement!
  return [_tmpColor.r, _tmpColor.g, _tmpColor.b];
}

interface GreedyRect {
  c: number;
  r: number;
  w: number;
  h: number;
  color: string;
}

function extractGreedy2DRects(sprite: SpriteData): GreedyRect[] {
  const rows = sprite.length;
  const cols = rows > 0 ? sprite[0].length : 0;
  const visited = new Uint8Array(rows * cols);
  const rects: GreedyRect[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const color = sprite[r][c];
      if (color === '' || visited[idx]) continue;

      let rw = 1;
      while (c + rw < cols && !visited[r * cols + c + rw] && sprite[r][c + rw] === color) {
        rw++;
      }

      let rh = 1;
      outer: while (r + rh < rows) {
        const nextRowOffset = (r + rh) * cols;
        for (let k = 0; k < rw; k++) {
          if (visited[nextRowOffset + c + k] || sprite[r + rh][c + k] !== color) {
            break outer;
          }
        }
        rh++;
      }

      for (let dr = 0; dr < rh; dr++) {
        visited.fill(1, (r + dr) * cols + c, (r + dr) * cols + c + rw);
      }
      rects.push({ c, r, w: rw, h: rh, color });
    }
  }
  return rects;
}

export function buildCulledGreedySpriteGeometry(
  sprite: SpriteData,
  opts: VoxelMeshOptions = {},
): THREE.BufferGeometry {
  const rows = sprite.length;
  const cols = rows > 0 ? sprite[0].length : 0;
  const depth = (opts.depthVoxels ?? 3) * VOXEL;
  const zFront = depth * 0.5;
  const zBack = -depth * 0.5;
  const xOrigin = opts.anchorX === 'left' ? 0 : -(cols * VOXEL) * 0.5;

  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  let vertCount = 0;

  const pushQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    nx: number,
    ny: number,
    nz: number,
    hex: string,
  ) => {
    const [cr, cg, cb] = parseHexRgb(hex);
    positions.push(...p0, ...p1, ...p2, ...p3);
    for (let i = 0; i < 4; i++) {
      normals.push(nx, ny, nz);
      colors.push(cr, cg, cb);
    }
    indices.push(vertCount, vertCount + 1, vertCount + 2, vertCount, vertCount + 2, vertCount + 3);
    vertCount += 4;
  };

  // Tọa độ Y: hàng cuối (rows - 1) chạm sàn y = 0; hàng r nằm ở [(rows - r - rh)*VOXEL, (rows - r)*VOXEL]
  const yTopOf = (r: number) => (rows - r) * VOXEL;
  const yBotOf = (r: number, h: number) => (rows - r - h) * VOXEL;
  const xLeftOf = (c: number) => xOrigin + c * VOXEL;
  const xRightOf = (c: number, w: number) => xOrigin + (c + w) * VOXEL;

  // 1. Mặt Trước (+Z) và Mặt Sau (-Z) bằng 2D Greedy Rectangles
  for (const rect of extractGreedy2DRects(sprite)) {
    const x0 = xLeftOf(rect.c);
    const x1 = xRightOf(rect.c, rect.w);
    const y0 = yBotOf(rect.r, rect.h);
    const y1 = yTopOf(rect.r);

    // +Z (CCW)
    pushQuad([x0, y0, zFront], [x1, y0, zFront], [x1, y1, zFront], [x0, y1, zFront], 0, 0, 1, rect.color);
    // -Z (CCW nhìn từ phía sau)
    pushQuad([x1, y0, zBack], [x0, y0, zBack], [x0, y1, zBack], [x1, y1, zBack], 0, 0, -1, rect.color);
  }

  // 2. Mặt Viền Trên (+Y) & Dưới (-Y) — CHỈ sinh ở ranh giới giáp pixel rỗng + gộp 1D RLE
  for (let r = 0; r < rows; r++) {
    // Viền trên (+Y)
    for (let c = 0; c < cols; ) {
      const px = sprite[r][c];
      const emptyAbove = r === 0 || sprite[r - 1][c] === '';
      if (px !== '' && emptyAbove) {
        let end = c + 1;
        while (end < cols && sprite[r][end] === px && (r === 0 || sprite[r - 1][end] === '')) end++;
        const x0 = xLeftOf(c);
        const x1 = xRightOf(c, end - c);
        const yt = yTopOf(r);
        pushQuad([x0, yt, zFront], [x1, yt, zFront], [x1, yt, zBack], [x0, yt, zBack], 0, 1, 0, px);
        c = end;
      } else c++;
    }
    // Viền dưới (-Y)
    for (let c = 0; c < cols; ) {
      const px = sprite[r][c];
      const emptyBelow = r === rows - 1 || sprite[r + 1][c] === '';
      if (px !== '' && emptyBelow) {
        let end = c + 1;
        while (end < cols && sprite[r][end] === px && (r === rows - 1 || sprite[r + 1][end] === '')) end++;
        const x0 = xLeftOf(c);
        const x1 = xRightOf(c, end - c);
        const yb = yBotOf(r, 1);
        pushQuad([x0, yb, zBack], [x1, yb, zBack], [x1, yb, zFront], [x0, yb, zFront], 0, -1, 0, px);
        c = end;
      } else c++;
    }
  }

  // 3. Mặt Viền Trái (-X) & Phải (+X) — CHỈ sinh ở ranh giới giáp pixel rỗng + gộp 1D RLE
  for (let c = 0; c < cols; c++) {
    // Viền trái (-X)
    for (let r = 0; r < rows; ) {
      const px = sprite[r][c];
      const emptyLeft = c === 0 || sprite[r][c - 1] === '';
      if (px !== '' && emptyLeft) {
        let end = r + 1;
        while (end < rows && sprite[end][c] === px && (c === 0 || sprite[end][c - 1] === '')) end++;
        const xl = xLeftOf(c);
        const y1 = yTopOf(r);
        const y0 = yBotOf(r, end - r);
        pushQuad([xl, y0, zBack], [xl, y0, zFront], [xl, y1, zFront], [xl, y1, zBack], -1, 0, 0, px);
        r = end;
      } else r++;
    }
    // Viền phải (+X)
    for (let r = 0; r < rows; ) {
      const px = sprite[r][c];
      const emptyRight = c === cols - 1 || sprite[r][c + 1] === '';
      if (px !== '' && emptyRight) {
        let end = r + 1;
        while (end < rows && sprite[end][c] === px && (c === cols - 1 || sprite[end][c + 1] === '')) end++;
        const xr = xRightOf(c, 1);
        const y1 = yTopOf(r);
        const y0 = yBotOf(r, end - r);
        pushQuad([xr, y0, zFront], [xr, y0, zBack], [xr, y1, zBack], [xr, y1, zFront], 1, 0, 0, px);
        r = end;
      } else r++;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices); // Three.js tự chọn Uint16BufferAttribute khi vertCount < 65535
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}
```

---

## 4. Đặc Tả Kỹ Thuật Chi Tiết Bộ Dựng 3D Diorama (`DioramaRenderer`)

### 4.1. Hệ Trục Tọa Độ Chuẩn Hóa 2D (`col * 16, row * 16`) ↔ 3D (`x = col, y = height, z = row`)

Để tránh hoàn toàn sai số làm tròn hoặc lệch tâm giữa chế độ `Flat` và `Diorama`, ta quy ước **1 Đơn Vị Thế Giới 3D = 1 Ô Gạch (`TILE_SIZE = 16` sprite pixels)**, hệ trục bàn tay phải chuẩn của `Three.js` (`+X` sang Đông/Phải, `+Z` xuống Nam/Trước màn hình, `+Y` hướng thẳng đứng lên trời):

$$x_{3D} = \frac{x_{2D}}{16}, \qquad z_{3D} = \frac{y_{2D}}{16}, \qquad y_{3D} = \frac{h_{\text{px}}}{16}$$

| Thực thể trong `pixel-agents` | Tọa độ 2D gốc (`renderer.ts` / `officeState.ts`) | Tọa độ Thế giới 3D (`DioramaRenderer`) | Ghi chú căn chỉnh vật lý (Chống Z-fighting & Xuyên sàn) |
| :--- | :--- | :--- | :--- |
| **Ô Sàn `(col, row)`** | Góc trái-trên `(col*16, row*16)`, rộng `16×16` | $x \in [\text{col}, \text{col}+1]$, $z \in [\text{row}, \text{row}+1]$, $y \in [-0.15, 0]$ | Mặt sàn đi bộ nằm chính xác tại mặt phẳng **$y = 0$**; đế sa bàn dày `0.15` đơn vị tạo cảm giác mô hình thu nhỏ (miniature baseplate) |
| **Thảm `(jx, jy)`** | Giao điểm góc `(jx*16 - 8, jy*16 - 8)`, rộng `16×16` | Tâm tại $(x = jx,\ y = 0.004 + \text{order}\cdot 0.001,\ z = jy)$ | Nâng nhẹ `+0.004` đơn vị trên sàn kết hợp `polygonOffset` để giữ chuẩn thứ tự chồng lớp `CarpetTile.order` |
| **Vùng Area `(col, row)`** | Phủ màu alpha `0.25` tại `(col*16, row*16)` | Tấm phẳng mỏng tại $(x = \text{col}+0.5,\ y = 0.008,\ z = \text{row}+0.5)$ | Nhãn tên Area đặt tại trọng tâm $(c_x + 0.5,\ 0.05,\ c_z + 0.5)$ |
| **Ô Tường `(col, row)`** | Chân tường `(col*16, (row+1)*16)`, sprite cao `32px` | Khối hộp $x \in [\text{col}, \text{col}+1]$, $z \in [\text{row}, \text{row}+1]$, **$y \in [0, 2.0]$** | Cao đúng `32 / 16 = 2.0` đơn vị; gộp bằng 2D Greedy thành 5 khối lớn cho cả văn phòng |
| **Nhân vật (`Character`)** | Tâm ô `ch.x = col*16 + 8`, `ch.y = row*16 + 8` | **$x = \text{ch.x}/16$, $z = \text{ch.y}/16$, $y = 0$** | **Lưu ý cực kỳ quan trọng từ kiểm chứng pixel:** Trong sheet `16×32` thật của `pixel-agents`, frame `walk` có chân ở hàng `29–30`, còn frame `type`/`seated` **đã được họa sĩ vẽ tụt sẵn xuống hàng `31`** (chiều cao 25px so với 28px)! Do đó trong 3D **luôn giữ $y = 0$** (không trừ `CHARACTER_SITTING_OFFSET_PX = 6` xuống trục $-Y$ kẻo giày xuyên thủng sàn!), thay vào đó dịch nhẹ `0.12` đơn vị theo hướng ngồi để khớp đệm ghế! |
| **Thú cưng (`Pet`)** | Tâm đáy `(pet.x, pet.y)` | $x = \text{pet.x}/16$, $z = \text{pet.y}/16$, $y = 0$ | Chiều cao thực `~1.0` đơn vị, độ dày voxel `2/16 = 0.125` |
| **Nội thất đặt sàn (`PlacedFurniture`)** | Góc trái-trên `(item.col*16, item.row*16)` | $x_0 = \text{item.col}$, $z_0 = \text{item.row} + \text{footprintH}$, $y = 0$ | Với vật đặt trên mặt bàn (`canPlaceOnSurfaces: true` như `PC`, `COFFEE`): tự động nâng **$y = y_{\text{deskTop}} = 0.75$** (`12/16` ô) để nằm trên mặt bàn gỗ! Với tranh treo tường (`canPlaceOnWalls: true`): gắn sát mặt Nam/Đông của tường tại $y = 0.65$ |

#### Thiết Lập Camera Xoay 360° Mượt Mà (`DioramaCameraRig`)

- Sử dụng `PerspectiveCamera(fov = 32°, near = 0.2, far = 180)` (tiêu cự tele hẹp `28°–35°` tạo hiệu ứng ống kính thu nhỏ tilt-shift sang trọng đúng tinh thần `CONTEXT.md` dòng 169, không bị méo phối cảnh ở rìa mà vẫn có chiều sâu thật hơn Orthographic).
- Điều khiển bằng `OrbitControls`:
  - `enableDamping = true; dampingFactor = 0.08;`
  - **Xoay ngang 360° tự do:** `minAzimuthAngle = -Infinity; maxAzimuthAngle = Infinity;`
  - **Giới hạn góc ngẩng (Polar Angle):** `minPolarAngle = Math.PI * 0.12` (~21° nhìn từ trên cao) đến `maxPolarAngle = Math.PI * 0.42` (~75° góc nhìn ngang tầm mắt, **không bao giờ cho camera chui xuống dưới mặt đáy sàn $y < 0$**!).
  - **Chế độ Follow Nhân vật (`officeState.cameraFollowId`):** Nội suy mượt `controls.target.lerp(charPos3D, CAMERA_FOLLOW_LERP)` và tự động hủy theo dõi ngay khi người dùng kéo pan thủ công (`controls.addEventListener('start', ...)`), khớp 100% hành vi của `OfficeCanvas.tsx:154-178`.

---

### 4.2. Xử Lý Xoay 360° Cho Nhân Vật 4 Hướng & Nội Thất Khối Đặc

Một sai lầm kinh điển khi đùn 2D sprite thành 3D voxel là: nếu chỉ đùn 1 tấm sprite mặt trước rồi xoay camera 180° ra sau lưng, người xem sẽ thấy khuôn mặt bị vẽ ngược ở... sau gáy!

Nhờ `pixel-agents` đã có sẵn **đủ 4 hướng (`DOWN`, `LEFT`, `RIGHT`, `UP`)** cho mọi nhân vật, thú cưng và nhóm nội thất xoay (`WOODEN_CHAIR`, `CUSHIONED_CHAIR`, `SOFA`, `PC`), ta giải quyết triệt để bằng kỹ thuật **Camera-Relative 4-Way Voxel Figurine** (phong cách *Octopath Traveler / Paper Mario Diorama*):

1. **Với Nhân vật & Thú cưng:**
   - Khối voxel dày `3/16` đơn vị của nhân vật luôn hướng pháp tuyến mặt chính về phía góc phần tư camera (hoặc xoay mượt theo trục Y `atan2` về camera, khóa trục X/Z thẳng đứng).
   - Hướng hiển thị `visualDir` được tính động từ hiệu số giữa hướng thế giới thực của nhân vật (`ch.dir`) và góc phương vị camera (`azimuth = controls.getAzimuthalAngle()`):

```typescript
import { Direction } from '../types.js';

// Quy đổi Direction của pixel-agents sang chỉ số vòng tròn theo chiều kim đồng hồ:
// DOWN (+Z, 0 rad) = 0 | LEFT (-X, -π/2) = 1 | UP (-Z, π) = 2 | RIGHT (+X, +π/2) = 3
const DIR_TO_CW: Record<Direction, number> = {
  [Direction.DOWN]: 0,
  [Direction.LEFT]: 1,
  [Direction.UP]: 2,
  [Direction.RIGHT]: 3,
};
const CW_TO_DIR: readonly Direction[] = [
  Direction.DOWN,
  Direction.LEFT,
  Direction.UP,
  Direction.RIGHT,
];

export function resolveCameraRelativeDirection(
  worldDir: Direction,
  cameraAzimuthRad: number,
): Direction {
  // cameraAzimuthRad = 0 khi camera đặt ở phía Nam (+Z) nhìn về Bắc (-Z)
  // Mỗi bước π/2 (90°) dịch góc nhìn đi 1 hướng phần tư
  const camQuadrant = ((Math.round(cameraAzimuthRad / (Math.PI / 2)) % 4) + 4) % 4;
  const relIdx = (((DIR_TO_CW[worldDir] - camQuadrant) % 4) + 4) % 4;
  return CW_TO_DIR[relIdx];
}
```

   - **Kết quả:** Khi CEO xoay camera 360° quanh bàn làm việc, nhân vật đang ngồi quay mặt vào màn hình sẽ lộ đúng **lưng áo vest/tóc sau gáy** khi nhìn từ sau, lộ **góc nghiêng tay gõ phím** khi nhìn từ bên hông, và lộ **khuôn mặt chớp mắt** khi camera vòng ra phía trước màn hình!

2. **Với Nội thất Khối Đặc (Volumetric Multi-Layer Furniture):**
   - Các vật thể kiến trúc cố định (`DESK_FRONT`, `TABLE_FRONT`, `DOUBLE_BOOKSHELF`, `SOFA`, `WOODEN_CHAIR`, `PC`) được dựng thành **khối thể tích 3D thật (không xoay theo camera)** theo `footprintW × height × footprintH`:
     - **Bàn làm việc & Bàn CEO Red-Lane (`DESK_FRONT`, 2×2 ô):** Mặt bàn gỗ dày `2/16` tại $y \in [0.625, 0.75]$, yếm trước và 4 chân gỗ vuông `2×2` voxel chạm sàn, kèm dải đèn LED viền đỏ/hổ phách cho bàn CEO Red-Lane.
     - **Tủ Hồ Sơ (`DOUBLE_BOOKSHELF` — Memory Cabinet, 2×1 ô):** Thân tủ hộp gỗ sâu `10/16` ô, mặt trước dùng lưới `CulledGreedy` của `DOUBLE_BOOKSHELF.png` tạo chiều sâu gáy sách đa sắc.
     - **Màn hình `PC` (`16×32`):** Đùn dày `3/16` ô đặt trên mặt bàn ($y = 0.75$), mặt trước hiển thị frame động `PC_FRONT_ON_1..3` có `emissiveMap` / màu tự phát sáng nhẹ vào ca đêm, mặt sau ghép từ `PC_BACK.png`!

---

### 4.3. Kỹ Thuật Dựng 2-Pass **Silhouette** Xuyên Tường (`GreaterDepth` + Hardware Stencil)

Theo đúng định nghĩa chuẩn tại `CONTEXT.md` (dòng `172–174`):
> **Silhouette**: Cách chế độ Diorama hiển thị một nhân vật hoặc thú cưng đang đứng khuất sau bức tường: một hình bóng phẳng mang một màu trung tính duy nhất, vẽ xuyên qua tường. Nó chỉ báo hiệu *"có người ở đó"*; trạng thái vẫn hiển thị qua bóng thoại. Không phải **Ghost** (Ghost dành cho headless agent).

#### Tại Sao Phải Kết Hợp `THREE.GreaterDepth` Với `Stencil Buffer`?

Nếu chỉ gắn vật liệu thứ hai với `depthFunc: THREE.GreaterDepth`, sẽ phát sinh **3 lỗi đồ họa nghiêm trọng**:
1. **Tự che khuất (Self-Occlusion):** Mặt sau hoặc cánh tay khuất của chính nhân vật đó có độ sâu $z_{\text{back}} > z_{\text{front}}$, thỏa mãn `GreaterDepth` và vẽ đè mảng xám lên chính người nhân vật đang đứng trước tường!
2. **Xuyên qua bàn ghế thấp:** Nhân vật ngồi sau bàn làm việc cũng bị biến thành bóng xám dù không hề bị tường che!
3. **Chồng lấp Alpha (Multi-layer Overdraw):** Khối voxel có mặt trước + mặt sau khiến các pixel bán trong suốt bị tô chồng 2–4 lần tạo vệt loang lổ.

#### Giải Pháp Chuẩn Sản Xuất (0 RenderTarget Phụ, 0 Tốn Thêm Geometry RAM)

Khởi tạo `new THREE.WebGLRenderer({ antialias: true, stencil: true, powerPreference: 'default' })` và cấu hình **3 lớp `renderOrder`** dùng chung chính `BufferGeometry` trong cache:

```typescript
import * as THREE from 'three';

// LỚP 0: Vật liệu Tường — Ghi giá trị Stencil = 1 tại mọi pixel có Tường che
export const wallMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.88,
  metalness: 0.04,
  stencilWrite: true,
  stencilRef: 1,
  stencilFunc: THREE.AlwaysStencilFunc,
  stencilZPass: THREE.ReplaceStencilOp,
});

// LỚP 1: Sàn & Nội thất — KHÔNG ghi Stencil = 1 (nếu nằm trước tường sẽ ghi đè Stencil = 0!)
export const furnitureMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.78,
  metalness: 0.06,
  stencilWrite: true,
  stencilRef: 0,
  stencilFunc: THREE.AlwaysStencilFunc,
  stencilZPass: THREE.ReplaceStencilOp,
});

// LỚP 2 (renderOrder = 10): Nhân vật / Thú cưng — Pass 1 (Có chiếu sáng bình thường)
// Ghi Stencil = 2 tại phần cơ thể nhìn thấy trực tiếp để ngăn tự che khuất!
export const characterLitMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.72,
  metalness: 0.02,
  stencilWrite: true,
  stencilRef: 2,
  stencilFunc: THREE.AlwaysStencilFunc,
  stencilZPass: THREE.ReplaceStencilOp,
});

// LỚP 3 (renderOrder = 20): Nhân vật / Thú cưng — Pass 2 (Bóng phẳng Silhouette xuyên tường)
// CHỈ VẼ khi: (1) Nằm sâu hơn vật cản phía trước (GreaterDepth) VÀ (2) Vật cản đó là TƯỜNG (Stencil == 1)!
// Ngay khi vẽ xong pixel đầu tiên, đổi Stencil -> 3 (Zero/Incr) để chống vẽ chồng mặt sau!
export const characterSilhouetteMaterial = new THREE.MeshBasicMaterial({
  color: 0x6e7691,          // Một màu trung tính phẳng duy nhất (đúng chuẩn CONTEXT.md dòng 173)
  transparent: true,
  opacity: 0.52,
  toneMapped: false,        // Giữ nguyên sắc độ trung tính bất kể Mood ngày/đêm
  depthTest: true,
  depthWrite: false,        // Tuyệt đối không làm bẩn Depth Buffer
  depthFunc: THREE.GreaterDepth,
  stencilWrite: true,
  stencilRef: 1,
  stencilFunc: THREE.EqualStencilFunc,
  stencilZPass: THREE.IncrementWrapStencilOp, // Đổi 1 -> 2 sau lần tô đầu tiên: 0% alpha overdraw!
});
```

> [!TIP]
> **Tương thích hoàn hảo với chế độ `Ghost` (Headless Agent — `CONTEXT.md` dòng 36):** Khi một agent là Headless và bật cài đặt *"Display Headless as Ghosts"*, ta dùng một `characterGhostMaterial` riêng cho Pass 1 (`transparent: true, opacity: 0.5`) kèm một Pass tiền-độ-sâu (`colorWrite: false, depthWrite: true`) trên cùng `BufferGeometry` để nhân vật trong suốt mượt mà như pha lê mà không lộ các mặt khớp bên trong!

---

### 4.4. Raycasting 3D Tốc Độ Cao (`Proxy Hit-Box`) & Tương Tác Đặc Quyền CEO

Thay vì bắn tia `THREE.Raycaster` vào hàng chục nghìn tam giác voxel chi tiết, mỗi thực thể tương tác được gắn một **Khối Hộp Đại Diện Vô Hình (`Proxy Hit-Box`)** nằm trên tầng riêng `LAYER_PICKABLE = 1`:

1. **Nhân vật (`Agent` & `Sub-agent`):**
   - Hình hộp `BoxGeometry(1.0, 1.55, 1.0)` khớp chính xác hằng số 2D `CHARACTER_HIT_HALF_WIDTH = 8` (`16px = 1.0` ô) và `CHARACTER_HIT_HEIGHT = 24` (`24px = 1.5` ô) trong `constants.ts:234-235`.
   - Hỗ trợ đầy đủ quy tắc chạm 2 bước trên điện thoại (`tapSelectsFirst` trong `OfficeCanvas.tsx:58-62`): chạm lần 1 chọn nhân vật + bám camera + hiện nhãn trạng thái; chạm lần 2 mở Terminal/Phiên làm việc.
   - Viền chọn trắng (`Select` — `SELECTED_OUTLINE_ALPHA = 1.0`, `Hover` — `0.5`): Hiển thị bằng vòng sáng pixel vuông dưới chân (`SelectionRingMesh` tại $y = 0.012$) kết hợp viền `BackSide` nở nhẹ `1/32` ô quanh nhân vật.
2. **Thú cưng (`Claudio`, `Gitcat`):**
   - Hình hộp `BoxGeometry(1.0, 1.0, 1.0)` (`PET_HIT_HALF_WIDTH = 8, PET_HIT_HEIGHT = 16`), nhấn chuột gọi `officeState.showPetBubble(pet.id)` bật bóng trái tim bay lên.
3. **Bàn CEO Làn Đỏ (`Red-Lane CEO Desk`) & Tủ Hồ Sơ (`Memory Cabinet`):**
   - Gắn `mesh.userData = { pickType: 'station', stationId: 'ceo-red-lane' | 'memory-cabinet', uid }` vào `pickableGroup`.
   - Khi có bất kỳ Agent nào rơi vào trạng thái `Permission request` (`bubbleType === 'permission'`), đèn hiệu trên **Bàn CEO Red-Lane** nhấp nháy nhịp ấm `#ff4757` và nổi huy hiệu số lượng yêu cầu đang chờ duyệt; CEO click trực tiếp vào bàn 3D để mở bảng **Phê Duyệt Nhanh (Red-Lane Queue)**.
   - Click vào **Tủ Hồ Sơ (`Memory Cabinet` / `DOUBLE_BOOKSHELF`)** mở ngay ngăn tra cứu **Bộ Nhớ Chung & Tài Liệu Kiến Trúc Dự Án**.

```typescript
// Tối ưu Raycaster: Chỉ kiểm tra trên LAYER_PICKABLE (< 180 tam giác cho toàn văn phòng -> < 0.02 ms!)
const LAYER_PICKABLE = 1;
const raycaster = new THREE.Raycaster();
raycaster.layers.set(LAYER_PICKABLE);
const ndcPointer = new THREE.Vector2();

export function pickDioramaEntity(
  clientX: number,
  clientY: number,
  canvasRect: DOMRect,
  camera: THREE.Camera,
  pickableRoot: THREE.Object3D,
) {
  ndcPointer.x = ((clientX - canvasRect.left) / canvasRect.width) * 2 - 1;
  ndcPointer.y = -((clientY - canvasRect.top) / canvasRect.height) * 2 + 1;
  raycaster.setFromCamera(ndcPointer, camera);
  const hits = raycaster.intersectObjects(pickableRoot.children, false);
  return hits.length > 0 ? hits[0].object.userData : null;
}
```

---

### 4.5. Lớp Phủ HTML Phép Chiếu Sắc Nét Cho Tiếng Việt `Be Vietnam Pro` NFC & `ContextBar`

Tiếng Việt có hệ thống dấu thanh chồng lên dấu mũ/móc (`ệ, ắ, ử, ỗ, ậ` chuẩn hóa Unicode **NFC**). Nếu vẽ vào texture 3D hoặc SDF (`troika-three-text`), ở góc nghiêng hoặc mức thu phóng lẻ, các nét thanh 1px của dấu tiếng Việt sẽ bị khử răng cưa làm bết chữ.

Do đó, ta kế thừa triết lý cực hay của `ToolOverlay.tsx` + `projection.ts` trong `pixel-agents`, nâng cấp lên **`CrispDOMOverlayProjector`** dùng chung cho cả 2D và 3D:

1. **Chuẩn hóa Font & Unicode:** Áp dụng CSS `font-family: 'Be Vietnam Pro', system-ui, sans-serif; font-Synthesis: none; -webkit-font-smoothing: antialiased;` và chuẩn hóa chuỗi `.normalize('NFC')` trước khi hiển thị.
2. **Phép chiếu 3D → 2D Không Tái Tạo Bố Cục (Zero-Layout-Thrashing):**
   - Mỗi nhân vật có điểm neo đỉnh đầu $\mathbf{p}_{\text{head}} = (x_{3D},\ 2.02,\ z_{3D})$ (hoặc $y = 1.68$ khi đang ngồi gõ phím).
   - Chuyển sang tọa độ màn hình CSS rồi **làm tròn theo lưới điểm ảnh vật lý (`dpr`)** để chữ và thanh `ContextBar` (`40×4px`) không bao giờ nằm lệch nửa điểm ảnh (subpixel blur):

```typescript
const _projVec = new THREE.Vector3();

export function updateAgentOverlayTransform(
  el: HTMLElement,
  worldX: number,
  worldY: number,
  worldZ: number,
  camera: THREE.Camera,
  widthCss: number,
  heightCss: number,
  dpr: number,
): void {
  _projVec.set(worldX, worldY, worldZ).project(camera);

  // Ẩn nếu điểm neo nằm sau mặt phẳng cắt gần/xa của camera
  if (_projVec.z < -1 || _projVec.z > 1) {
    if (el.style.visibility !== 'hidden') el.style.visibility = 'hidden';
    return;
  }
  if (el.style.visibility === 'hidden') el.style.visibility = 'visible';

  const rawX = (_projVec.x * 0.5 + 0.5) * widthCss;
  const rawY = (-_projVec.y * 0.5 + 0.5) * heightCss;

  // Làm tròn vào đúng ranh giới device pixel -> Tiếng Việt Be Vietnam Pro sắc tuyệt đối!
  const snapX = Math.round(rawX * dpr) / dpr;
  const snapY = Math.round(rawY * dpr) / dpr;

  // translate3d chạy thuần trên GPU Compositor Thread, 0ms Layout/Reflow!
  el.style.transform = `translate3d(${snapX}px, ${snapY}px, 0) translate(-50%, -100%)`;
}
```

---

### 4.6. Hệ Thống Ánh Sáng Khí Sắc (**Mood Presets** — Chuẩn `CONTEXT.md` Dòng 176)

Thuộc tính `mood?: 'sunny_afternoon' | 'golden_sunset' | 'night_shift'` được lưu trực tiếp trong `OfficeLayout` để đi theo tệp JSON khi xuất/nhập bố cục văn phòng:

| Thông số kỹ thuật | **1. `sunny_afternoon` (Chiều Nắng Trong)** | **2. `golden_sunset` (Hoàng Hôn Vàng Ấm)** | **3. `night_shift` (Ca Đêm VPS 24/7)** |
| :--- | :--- | :--- | :--- |
| **Màu nền Canvas (`scene.background`)** | `#1e2233` (Xanh đá phiến dịu) | `#23192d` (Tím chiều trầm ấm) | `#0e111d` (Xanh đêm sâu thẳm) |
| **`HemisphereLight` (Trời / Phản xạ sàn)** | `#dceeff` / `#8c7862`, cường độ **`0.90`** | `#ffb07c` / `#493252`, cường độ **`0.68`** | `#2b3b68` / `#151828`, cường độ **`0.38`** |
| **`DirectionalLight` (Mặt trời / Ánh trăng)** | `#fff5e0`, cường độ **`1.85`**, góc cao **`52°`**, phương vị `-35°` | `#ff7a33`, cường độ **`2.15`**, góc thấp **`22°`**, phương vị `-65°` (bóng đổ dài nghệ thuật) | `#6d8eff`, cường độ **`0.45`**, góc cao **`48°`**, phương vị `+40°` |
| **Đèn Bàn & Ánh Sáng Màn Hình (`litWorkstations`)** | Tắt PointLight phụ; màn hình `PC_ON` chỉ phát sáng nhẹ `emissive = 0.25` | Bật nhẹ đèn bàn ấm `#ffb35c` (`intensity = 0.55`, bán kính `3.2` ô) | **Bật rực rỡ theo từng Agent đang Active:** Đèn bàn ấm `#ffaa4c` (`intensity = 1.45, distance = 4.5, decay = 1.7`) + Ánh xanh màn hình `#6bc2ff` (`intensity = 0.9, distance = 2.6`) |
| **Bàn CEO Red-Lane & Đèn Tủ Memory** | Viền chỉ báo tinh tế (`emissive = 0.3`) | Viền hổ phách ấm (`emissive = 0.55`) | Đèn spotlight ấm dịu chiếu riêng Bàn CEO & Tủ Memory (`intensity = 1.2`) |
| **Tone Mapping & Độ Phơi Sáng** | `ACESFilmicToneMapping`, `exposure = 1.05` | `ACESFilmicToneMapping`, `exposure = 1.02` | `ACESFilmicToneMapping`, `exposure = 1.12` |

> [!WARNING]
> **Quy tắc Vàng về Bóng Đổ (`ShadowMap`) trong Ca Đêm (`night_shift`):**
> Tuyệt đối **KHÔNG bật `castShadow = true` trên các `PointLight` tại từng bàn làm việc**! Mỗi `PointLight` đổ bóng đòi hỏi GPU phải dựng lại toàn cảnh 6 lần (6 mặt khối lập phương cubemap) — 8 bàn làm việc sẽ nhân số lệnh vẽ lên gấp **48 lần**!
> **Cách làm chuẩn chuyên nghiệp:** Chỉ duy nhất **1 `DirectionalLight` chính** bật `castShadow = true` (`PCFSoftShadowMap`, kích thước `1024×1024` trên Mobile / `2048×2048` trên Desktop, khung cắt `shadow.camera` ôm khít đúng hộp giới hạn `[0..cols, 0..rows]`, tắt `renderer.shadowMap.autoUpdate = false` và chỉ bật `renderer.shadowMap.needsUpdate = true` ở những frame có nhân vật di chuyển!). Các `PointLight` tại bàn làm việc để `castShadow = false` kết hợp đĩa bóng mềm tiếp xúc (`Contact Shadow Decal` mặt sàn dưới ghế/bàn) — vừa đẹp ấm cúng như phim hoạt hình Pixar/isometric, vừa chạy 60 FPS mát lạnh trên cả điện thoại tầm trung!

---

### 4.7. Giao Thức Chuyển Đổi Tức Thì **Flat (2D)** ↔ **Diorama (3D)** Đồng Bộ Camera

```mermaid
sequenceDiagram
    participant CEO as Người dùng (CEO)
    participant Toggle as ViewToggle (Flat ↔ Diorama)
    participant State as OfficeState (Nguồn sự thật duy nhất)
    participant C2D as OfficeCanvas (2D Flat)
    participant C3D as DioramaCanvas (3D Three.js)
    participant DOM as CrispDOMOverlay (Tiếng Việt NFC)

    CEO->>Toggle: Nhấn phím tắt 'V' hoặc nút "Diorama"
    Toggle->>C2D: Đọc tâm nhìn hiện tại (panX, panY, zoom) -> (centerCol, centerRow)
    C2D->>C2D: Dừng gameLoop 2D (ẩn display: none, giữ nguyên tham chiếu)
    alt Lần đầu mở Diorama trong phiên
        Toggle->>C3D: await import('./diorama/DioramaEngine') (~138 KB gzip)
        C3D->>State: Đọc layout, furniture, characters, pets (0 bản sao thừa)
        C3D->>C3D: Dựng Greedy Architectural Shell + Lazy Voxel Cache
    end
    Toggle->>C3D: Đặt OrbitControls.target = (centerCol, 0, centerRow)
    C3D->>C3D: Tween góc nghiêng camera từ 88° (Top-down) -> 48° (Diorama) trong 420ms
    C3D->>DOM: Chuyển hàm chiếu của Overlay sang Vector3.project(camera)
    CEO->>Toggle: Nhấn chuyển ngược về "Flat"
    C3D->>Toggle: Trả về OrbitControls.target (tx, tz) & khoảng cách camera
    C3D->>C3D: AdaptiveLoop chuyển sang Tier 0 (0 FPS, 0% GPU)
    Toggle->>C2D: Khôi phục panRef = mapCenter - (tx*16*zoom, tz*16*zoom) & chạy lại loop 2D
```

#### Công Thức Toán Học Ánh Xạ Khung Nhìn Hai Chiều (Không Nhảy Hình Khi Chuyển Chế Độ)

1. **Từ `Flat (panX, panY, zoom)` sang `Diorama (target, distance)`:**
   Với `mapW = cols * 16 * zoom`, `mapH = rows * 16 * zoom` (theo `OfficeCanvas.tsx:161-164`):
   $$t_x = \frac{\frac{\text{mapW}}{2} - \text{panX}}{16 \cdot \text{zoom}}, \qquad t_z = \frac{\frac{\text{mapH}}{2} - \text{panY}}{16 \cdot \text{zoom}}, \qquad d = \frac{H_{\text{canvas}}}{2 \cdot 16 \cdot \text{zoom} \cdot \tan(\text{fov}/2)}$$
2. **Từ `Diorama (target.x, target.z, distance)` ngược về `Flat (panX, panY, zoom)`:**
   $$\text{zoom} = \text{clamp}\!\left(\text{round}\!\left(\frac{H_{\text{canvas}}}{32 \cdot d \cdot \tan(\text{fov}/2)}\right),\ \text{ZOOM\_MIN},\ \text{ZOOM\_MAX}\right)$$
   $$\text{panX} = \frac{\text{cols} \cdot 16 \cdot \text{zoom}}{2} - t_x \cdot 16 \cdot \text{zoom}, \qquad \text{panY} = \frac{\text{rows} \cdot 16 \cdot \text{zoom}}{2} - t_z \cdot 16 \cdot \text{zoom}$$

3. **Chính sách Giải phóng Bộ nhớ Thông minh trên Di động:**
   - **Trên Desktop:** Giữ nguyên `WebGLRenderer` ở trạng thái ngủ `Tier 0 (0 FPS)` khi người dùng chuyển về `Flat` để lần bấm tiếp theo hiện ra tức thì trong **`< 8 ms`**.
   - **Trên Mobile (`MOBILE_MEDIA_QUERY` trong `constants.ts:490`):** Nếu người dùng chuyển về `Flat` quá **60 giây** hoặc tab bị đưa xuống nền trên iOS, tự động gọi `dioramaEngine.hibernateGpu()` (`renderer.dispose()`, `canvas.width = 0; canvas.height = 0`) trả lại toàn bộ VRAM cho Safari tránh bị iOS Jetsam đóng tab ngầm!

---

## 5. Danh Mục Kiểm Tra Triển Khai (Production Readiness Checklist) & Tài Liệu Tham Khảo

### 5.1. Danh Mục Kiểm Tra Kỹ Thuật Trước Khi Đưa Lên VPS 24/7

- [ ] **Zero-React-Tick Overlay:** Đã gỡ bỏ vòng lặp `setTick(n => n + 1)` 60Hz trong `ToolOverlay.tsx`, thay bằng cập nhật `translate3d` trực tiếp qua ref và chỉ re-render React khi dữ liệu trạng thái/token thay đổi.
- [ ] **Greedy Voxel Meshing:** Mọi `SpriteData` của nhân vật, thú cưng, bóng thoại và nội thất đều đi qua `buildCulledGreedySpriteGeometry` (giảm > 91% tam giác nội thất & nhân vật) và sàn/tường gộp thành `Greedy Architectural Slabs` (giảm 99,99% tam giác vỏ).
- [ ] **Ngân sách Draw Calls & VRAM:** Kiểm chứng bằng `renderer.info` cho văn phòng 8 Agent + 40 Nội thất đạt `< 30 draw calls/frame`, `< 25.000 triangles/frame`, bộ nhớ đệm hình học `< 15 MB`.
- [ ] **4-Tier Adaptive FPS:** Xác nhận qua Chrome Performance Profiler rằng khi 8 agent ngồi gõ phím và không di chuột, FPS tự động khóa ở `12 FPS` (`CPU < 2%`), khi tất cả nghỉ hạ xuống `Demand`, khi ẩn tab về `0 FPS`.
- [ ] **Silhouette Chuẩn `CONTEXT.md`:** Nhân vật đi sau tường hiện bóng phẳng trung tính (`GreaterDepth` + `EqualStencilFunc == 1`), không bị tự che khuất lên cơ thể và không bị kích hoạt nhầm khi ngồi sau bàn làm việc.
- [ ] **Kiểm thử Phục hồi Context Loss:** Chạy lệnh giả lập `renderer.getContext().getExtension('WEBGL_lose_context')?.loseContext()` sau đó `.restoreContext()` — cảnh 3D tự động phục hồi đầy đủ ánh sáng, bóng đổ và vị trí 8 agent không rò rỉ bộ nhớ.
- [ ] **Hiển thị Tiếng Việt NFC:** Kiểm tra bộ font `Be Vietnam Pro` với các chuỗi giàu dấu (`"Đang kiểm tra hệ thống bảo mật & đồng bộ dữ liệu..."`) ở mọi mức zoom từ `1x` đến `10x` không bị nhòe subpixel.

### 5.2. Nguồn Tài Liệu & Tham Chiếu Xác Thực (2026)

1. **Kho mã nguồn gốc `pixel-agents` (Kiểm toán trực tiếp):**
   - `CONTEXT.md` (Chuẩn thuật ngữ `Flat`, `Diorama`, `Silhouette`, `Ghost`, `Mood`, `Context gauge`).
   - `webview-ui/src/office/engine/{officeState.ts, gameLoop.ts, renderer.ts, characters.ts}` & `webview-ui/src/office/{projection.ts, wallTiles.ts, sprites/spriteData.ts, sprites/carpetTiles.ts}`.
   - Kịch bản & Dữ liệu Benchmark thực nghiệm: `/scratch/bench_voxel_meshing.py` & `/scratch/bench_voxel_meshing_results.json`.
2. **AppScale Architecture Benchmarks (Tháng 7 & Tháng 11/2026):**
   - *Babylon.js vs Three.js (2026): Choosing a 3D Web Engine* (`three@0.187.0` 135 KB gzipped vs `@babylonjs/core@9.37.2` 455 KB tree-shaken / 1.95 MB barrel).
   - *React Three Fiber vs Three.js (2026): Declarative or Imperative 3D?* (`@react-three/fiber@9.8.2` + `drei@10.7.9` ~320 KB gzipped, phân tích chi phí reconciler và quy tắc không `setState` trong vòng lặp).
   - *PixiJS vs Three.js in 2026: Choosing Your Web Graphics Engine*.
3. **Utsubo Engineering (Cập nhật 11/09/2026):**
   - *100 Three.js Tips That Actually Improve Performance (r186/r187)* — Ngân sách `< 100 draw calls` trên di động, chi phí 6-pass cubemap của `PointLight` shadow, `compileAsync`, lượng tử hóa thuộc tính đỉnh và quản lý vòng đời `dispose()`.
4. **Tài liệu Chính thức Three.js (`r187`), PixiJS (`v8.7+`) & WebKit Bugzilla:**
   - `Material.depthFunc` (`THREE.GreaterDepth`) & Stencil Operations (`EqualStencilFunc`, `IncrementWrapStencilOp`).
   - *PixiJS v8 Guide: Mixing PixiJS and Three.js* (hạn chế không chia sẻ GPU texture và bắt buộc `resetState()` + `stencil: true`).
   - *WebKit Bug #195325 & #219780* — Giới hạn bộ nhớ tổng thể của Canvas/WebGL trên iOS Safari và quy trình thu hồi bộ nhớ đệm.

# 20. Cẩm Nang Kỹ Thuật Dựng 3D `Three.js` Chuẩn PBR & Hệ Phân Cấp Tạo Hình Nhân Sự AI

> **Nguồn đúc kết trực tiếp qua `Lightpanda`:** Bộ kỹ năng mã nguồn mở [`CloudAI-X/threejs-skills`](https://github.com/CloudAI-X/threejs-skills) (`4.4k+ stars` — gồm `threejs-lighting`, `threejs-materials`, `threejs-geometry`, `threejs-postprocessing`) kết hợp quy chuẩn Kiến trúc Văn phòng Kính hiện đại (`ArchViz PBR`).

---

## 1. 5 Nguyên Tắc Vàng Khắc Phục Hiện Tượng "Hình Khối Thô / Đen Xì" Trong `Three.js`

1. **Bắt buộc khởi tạo Môi trường Phản xạ Nội thất (`RoomEnvironment` + `PMREMGenerator`):**
   - Trong vật lý `PBR` (`MeshStandardMaterial` / `MeshPhysicalMaterial`), bề mặt kim loại (`metalness > 0.5`) phản chiếu ánh sáng từ `scene.environment`. Nếu không gắn `scene.environment`, mọi khung nhôm, chân bàn, khớp Titan sẽ bị tô đen đặc (`#000000`) trông như nét vẽ hoạt hình thô.
   - Giải pháp chuẩn Offline 100% (không cần tải file `.hdr` nặng):
     ```js
     const pmrem = new THREE.PMREMGenerator(renderer);
     scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
     scene.environmentIntensity = 0.88;
     pmrem.dispose();
     ```
2. **Loại bỏ cạnh sắc 90° bằng `RoundedBoxGeometry` & `CapsuleGeometry`:**
   - Vật thể ngoài đời thật luôn có mép vát (`bevel`) để bắt viền sáng (`specular highlight`). Toàn bộ mặt bàn, màn hình cong, tủ `SSOT`, bục chỉ huy và giáp vai Robot phải dùng `RoundedBoxGeometry` hoặc `ExtrudeGeometry` có `bevelEnabled: true`.
3. **Kính Kiến Trúc Thật (`Transmission + Clearcoat`) & Bóng Tiếp Xúc (`Contact Shadows`):**
   - Vách kính văn phòng sử dụng `MeshPhysicalMaterial` (`transmission: 0.88`, `ior: 1.5`, `roughness: 0.04`, `clearcoat: 1.0`) đi cùng khung nhôm bạc Champagne (`0xdbe4ee`, `metalness: 0.78`) và thanh dầm gỗ ấm trên đỉnh cửa.
   - Bổ sung bóng tiếp xúc mềm (`Radial Gradient Contact Shadow`) ngay dưới chân từng chiếc bàn và dưới bàn chân từng Robot để nhân vật bám sàn tự nhiên ở mọi góc máy.
4. **Màn Hình Làm Việc Sống (`Live UI CanvasTexture`):**
   - Màn hình máy tính trên bàn Robot không được tô một màu xanh phẳng lì mà được vẽ giao diện biểu đồ, dòng lệnh, timeline dựng phim và khung chat trực quan bằng `CanvasTexture`.
5. **Hậu Kỳ Ánh Sáng Chọn Lọc (`HalfFloat MSAA EffectComposer` + `UnrealBloomPass` ngưỡng `> 1.0`):**
   - Đặt `threshold = 1.05` để hiệu ứng phát sáng (`Bloom`) **chỉ ôm lấy các chi tiết HDR phát quang** (Vương miện vàng của `CAO`, mắt LED, khối hologram, cặp dữ liệu), giữ nguyên độ trong trẻo sắc nét cho sàn gỗ sồi và tường kính ban ngày.

---

## 2. Hệ Thống Phân Cấp Chức Vụ 3 Bậc & Nhận Diện Độc Bản Cho 9 Nhân Sự AI

Để người xem nhìn thoáng qua 1 giây là phân biệt ngay **Ai là Sếp Tổng – Ai là Trưởng Khối – Ai là Chuyên Viên**, hệ thống khóa 3 tầng hình thái:

| Cấp Bậc | Tỉ Lệ Cơ Thể | Đặc Quyền Thẩm Mỹ & Hào Quang | Danh Sách Nhân Sự & Phụ Kiện Nhận Diện Độc Bản |
| :--- | :---: | :--- | :--- |
| **Bậc S — Tổng Chỉ Huy (`CHIEF`)** | **`1.30x`** + Đứng trên **Bục Đá Cẩm Thạch 2 Bậc Viền Vàng** | Vỏ Gốm Trắng Sứ phủ `Clearcoat` bóng gương + Giáp Vai Cánh Vàng `24K` + **Áo Choàng Ánh Sáng Hổ Phách** + **Vòng Hào Quang Đế Vương dưới chân** | • **`CAO`:** **Vương Miện 3 Đỉnh Vàng Kim lơ lửng**, lõi ngực Kim Cương phát sáng, mắt LED Vàng chim ưng |
| **Bậc A — Trưởng Khối (`TIER LEAD`)** | **`1.12x`** | Giáp Vai Titan Bạch Kim phối màu Tầng + **Vòng Hào Quang Lưng (`Back Halo Ring`)** + Huy Hiệu Ngực Kép | • **`Agent 01` (Kiến Trúc Brand):** Mão compa kiến trúc + **Khối Lập Phương Blueprint 3D** bay quanh vai<br/>• **`Agent 04` (Đạo Diễn 9:16):** Mũ che sáng ống kính điện ảnh + **Khung Tỉ Lệ Vàng `9:16` lơ lửng**<br/>• **`Agent 06` (Bác Sĩ Meta Ads):** Khiên Chữ Thập Chẩn Đoán trước ngực + **3 Cột Nến Lợi Nhuận Xanh-Vàng** bay bên vai<br/>• **`Agent 07` (Trưởng Chốt Đơn):** Tai nghe Boom-Mic vòng trước mặt kính + **Vòng Tâm Ngắm Chốt Deal Cyan** |
| **Bậc B — Chuyên Viên (`SPECIALIST`)** | **`0.98x`** | Dáng Khí Động Học Thanh Thoát + Thiết Bị Nghiệp Vụ Đặc Thù Từng Nghề | • **`Agent 02` (Tình Báo Đối Thủ):** **2 Ăng-ten Radar vát chéo** + **Kính Đơn Tác Chiến (`Monocle Scanner`)** bên mắt phải<br/>• **`Agent 03` (Biên Tập 5-Hook):** **Tai nghe Phòng Thu lớn** + **3 Thẻ Kịch Bản Hook** xếp quạt bay cạnh vai<br/>• **`Agent 05` (Điều Phối Page):** Vây Phát Sóng Đa Kênh trên đỉnh đầu + **3 Vệ Tinh Fanpage** xoay quanh cổ<br/>• **`Agent 08` (Hậu Mãi Hình Nơ):** Tông Hồng San Hô ấm áp + **Nơ Ánh Sáng (`Bowtie Halo`)** trên đỉnh đầu & Lõi Tim Chăm Sóc |

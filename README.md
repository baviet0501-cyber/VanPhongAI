# VanPhongAI v2

**VanPhongAI** là lớp văn phòng 3D chạy cùng **OpenMausBot**, giúp bạn quan sát 11 robot 3D cử động theo thời gian thực dựa trên công việc các bot đang làm trong OpenMausBot (nhận việc, suy nghĩ, dùng tool, trả lời, bàn giao giữa các bot, họp bàn tròn và ra cột chờ Chủ duyệt).

VanPhongAI kết nối với OpenMausBot qua cầu nối **chỉ đọc (GET)** trên máy cục bộ (`127.0.0.1`), không sửa mã OpenMausBot và không ghi nội dung tin nhắn hay khoá bí mật ra đĩa.

> Lưu ý thương hiệu: OpenMausBot, MausBot và nhân vật mascot là thương hiệu của Supamaus Software. VanPhongAI là sản phẩm độc lập, chạy cùng OpenMausBot.

## Yêu cầu

- **OpenMausBot** đã cài và đang mở trên cùng máy (mặc định tự dò các cổng `8799`, `18799`, `28799`).
- **Node.js** từ phiên bản `22.12.0` trở lên.
- Trình duyệt hỗ trợ WebGL (Chrome, Edge, Firefox, Safari).

## Cài đặt và chạy

```bash
git clone <url-repo-vanphongai>
cd VanPhongAI
npm ci
npm start
```

Hoặc trên Windows, bấm đúp vào file `start-office.bat`.

Máy chủ chỉ lắng nghe trên `http://127.0.0.1:4173` (có thể đổi cổng bằng biến môi trường `VANPHONGAI_PORT`) và tự mở trình duyệt. Kể cả khi OpenMausBot chưa mở, văn phòng 3D vẫn mở bình thường với trạng thái **"MausBot chưa mở"** và tự nối lại mỗi 10 giây.

### Kiểm tra nhanh môi trường

```bash
npm run doctor
```

Lệnh này kiểm tra phiên bản Node.js (`>= 22.12`), thư viện `three` trong `node_modules`, và dò xem OpenMausBot có đang trả lời ở cổng nào không.

### Tuỳ chọn cổng OpenMausBot (không bắt buộc)

Mặc định VanPhongAI bật cầu nối và dò lần lượt `8799 → 18799 → 28799`. Nếu muốn chỉ định cổng ưu tiên hoặc tắt cầu nối, tạo file `workspace/vanphongai.config.json`:

```json
{
  "mausbot": {
    "enabled": true,
    "port": 8799
  }
}
```

## Ghép robot

- Khi lần đầu nối với OpenMausBot, VanPhongAI tự đoán bot ứng với từng robot trong 11 vị trí 3D (bot mặc định / Chief / Trợ lý điều hành → `cao`, Quảng cáo → Trưởng Meta Ads, Nội dung → Biên Kịch, Đối thủ → Tình Báo Đối Thủ...).
- Bấm nút **Ghép robot** trên thanh công cụ để đổi robot cho từng bot hoặc chọn **"Không gắn robot"**, rồi bấm **Lưu**.
- Bảng ghép lưu theo `botId` tại `workspace/mausbot-robots.json` (nên đổi tên bot trong OpenMausBot không làm lệch ghép).
- Robot đã ghép hiện tên bot OpenMausBot phía trên đầu và sáng rõ; robot chưa ghép giữ tên gốc và hiển thị mờ.

## Giới hạn hiện tại (Giai đoạn 1)

- **Chỉ đọc:** VanPhongAI chỉ hiển thị hoạt động của bot qua các yêu cầu `GET`; mọi thao tác nhắn tin, duyệt yêu cầu hoặc chỉnh cấu hình bot vẫn thực hiện trực tiếp trong OpenMausBot.
- **Chạy cục bộ:** Máy chủ chỉ nghe trên `127.0.0.1`, chưa hỗ trợ truy cập từ xa qua Internet.
- **Các phần ở giai đoạn sau:** Gói đội 11 nhân sự (`openmausbot team apply`), cổng chặn kiểm định chất lượng qua MCP, và công cụ đăng bài / quảng cáo sẽ được bổ sung ở các giai đoạn tiếp theo.

# Bản chốt mục tiêu: Tầng 1 + Đăng bài chữ + Ads, Claude Code điều khiển 100%

- Ngày chốt: 2026-11-26
- Người duyệt: chủ dự án (xác nhận "đúng" trong phiên phỏng vấn ngày 26/11/2026)
- Bối cảnh: chuẩn bị chạy thử 1 tuần trên VPS Windows cho sếp xem, theo mô hình "mỗi agent một việc" trong clip tham khảo.

## Kết quả cần đạt

Claude Code (gói Max) điều khiển 100%, **không dùng 9Router**, chạy trọn chuỗi:

1. **Setup / Brand Bible** (lần đầu): Claude hỏi kỹ bằng câu trắc nghiệm có phương án khuyến nghị, lập `ssot/`. Đồng thời hỏi các quyền tự động: tự đăng, tự chạy Ads, trần ngân sách.
2. **Nghiên cứu đối thủ**: đọc trang công khai thật, mọi nhận định có trích dẫn khớp nguyên văn trang gốc.
3. **Ma trận content đa phễu + kịch bản bán hàng**: dùng báo cáo đối thủ và bộ nhớ "góc thắng" (70/30), qua `lint-copy`.
4. **Đăng bài chữ** lên Fanpage qua All1 Browser (chưa có ảnh/video vì tầng 2 chưa xong).
5. **Chạy Ads** cho bài đã đăng, đọc kết quả, tự tắt quảng cáo lỗ, đưa kết quả vào bộ nhớ "góc thắng" cho vòng sau.

Bỏ qua tầng 2 (ALL1 WorkFlow). Kịch bản video vẫn xuất `storyboard_batch` để dùng khi tầng 2 xong.

## Quyền tự động (chủ chọn trong buổi setup)

| Quyền | Chủ đồng ý | Chủ không đồng ý |
|---|---|---|
| Tự đăng bài | Bài qua đủ cổng máy thì đăng luôn, **không cần 10 bài duyệt** (thang tin cậy) | Bài chờ trong hàng nháp, chủ bấm 1 lần mới đăng |
| Tự chạy Ads | Agent tạo chiến dịch, bật **ACTIVE, tiêu tiền thật**, tự tắt quảng cáo lỗ | Chiến dịch tạo ở `PAUSED`, chủ bật tay |

- Trần ngân sách Ads **bắt buộc nhập lúc setup**: trần mỗi ngày và trần cả đợt. Không có giá trị mặc định, code chặn cứng.
- Quyền chưa bật lúc setup thì chủ bật sau bằng giao diện văn phòng hoặc lệnh Telegram của chủ. Claude không tự bật được.
- Chủ có lệnh dừng khẩn: tắt mọi quảng cáo và tắt mọi quyền tự động.

## Cách Claude thao tác

- Claude **chỉ** dùng tool MCP của repo (`vanphongai-mcp`). Cổng chặn nằm trong code repo: lint, giá khớp SSOT, reviewer độc lập (một lượt Claude riêng, không có tool) chấm từ 8 điểm, chứng nhận ký số, profile Chrome `live`, dừng khi gặp checkpoint, trần ngân sách.
- **Không** cấp thẳng All1 Browser MCP hay Meta access token cho Claude.
- Tài khoản quảng cáo và phương thức thanh toán do chủ tự thiết lập trên Meta. Agent không nhập hay đụng vào thông tin thanh toán.

## Thành công nghĩa là

- Trên brand thật, bài chữ được đăng thật và Ads chạy thật, chủ không can thiệp ngoài buổi setup (hoặc chỉ 1 chạm nếu không cho tự động).
- Không có số liệu bịa; nhận định đối thủ có trích dẫn thật; bài qua lint; chi tiêu không vượt trần.
- Chạy được trên máy hiện tại; chuyển lên VPS Windows (All1 Browser cài cùng máy) thì chạy y như vậy.

## Ràng buộc

- Gói Claude Max có giới hạn lượt dùng: chạy thưa, chỉ gọi Claude khi có dữ liệu mới, đặt giới hạn lượt mỗi ngày.
- Đợt sửa `src/bridges/all1-browser-client.ts` (chỉ profile `live`, không báo "đã đăng" sai, không đăng trùng khi hết thời gian chờ) phải xong **trước** khi đăng thật.
- Không tự sửa `ssot/` khi chủ chưa duyệt (trừ lần setup đầu tiên do chủ trả lời trực tiếp).
- CLAUDE.md đổi 2 luật đỏ thành cài đặt chủ đồng ý trong buổi setup:
  - đăng bài bắt buộc `humanApproved: true`;
  - Meta Ads khóa `PAUSED`.

## Ngoài phạm vi

- Ảnh/video (chờ tầng 2 ALL1 WorkFlow).
- Tầng 4 ALL1 Chat (gom tin nhắn, CSKH).
- Cài đặt VPS và lịch chạy trên VPS.
- **Seeding bằng dàn nick / tương tác giả: không làm, kể cả sau này.**

---

## Bổ sung 26/11/2026 (chủ dự án xác nhận "đúng")

### A. Mô hình máy: 1 VPS = 1 brand

- Tuần test chạy 1 brand trên 1 VPS Windows. Chưa tách thư mục theo brand, chưa đóng gói plugin.
- Muốn đổi brand thì dùng "Làm mới brand" (mục C). Không chạy nhiều brand trên 1 máy.

### B. Agent tự tìm đối thủ và tự cập nhật tin tức (100% tự động)

- Chỉ **2 subagent** được dùng `WebSearch`:
  - **`doi-thu`:** tự tìm 3–5 đối thủ có **website công khai**, cùng ngành và cùng khu vực, dựa trên Brand Bible. Tìm lúc setup và mỗi tuần 1 lần. Hằng ngày chỉ đọc lại trang đối thủ đã biết và chỉ phân tích khi trang thay đổi (sha256). Danh sách lưu `competitors.json`; mỗi mục ghi `AUTO_DISCOVERY`, truy vấn tìm kiếm, lý do chọn có trích dẫn thật.
  - **`tin-tuc` (mới):** mỗi ngày ra bản tin ngành 3–7 tin. Mỗi tin có link, ngày đăng và trích dẫn nguyên văn; code đọc lại trang và kiểm khớp, tin không kiểm được thì loại.
- Agent viết bài (`noi-dung`) **không** có search, chỉ dùng bản tin và báo cáo đối thủ đã qua kiểm. Agent đăng bài và quảng cáo cũng không có search.
- Mọi trang web đều đọc qua bộ đọc an toàn: chặn địa chỉ nội bộ, tôn trọng robots.txt, chặn Facebook/Zalo.
- Chủ không phải nhập hay duyệt; xem kết quả qua Telegram hoặc `/vp-baocao`. Chủ gạch được đối thủ hoặc nguồn tin; mục đã gạch thì agent không tự thêm lại.
- Ràng buộc:
  - giới hạn số lượt tìm mỗi ngày;
  - không chép bài báo, chỉ tóm ý và ghi nguồn;
  - không bám tin tai nạn, thiên tai, người mất, chính trị để quảng bá;
  - số liệu sức khỏe/y tế chỉ lấy từ nguồn chính thống.
- Ngoài phạm vi: đọc Fanpage/Zalo của đối thủ, quét bằng nick đăng nhập, API thư viện quảng cáo Meta (không trả quảng cáo thương mại chạy ở Việt Nam).

### C. Vòng đời brand (làm SAU tuần test)

- **Làm mới brand:**
  - Chỉ chạy khi chủ chủ động chọn và gõ lại tên brand.
  - Trước khi xóa: tự tắt mọi quảng cáo hệ thống, xuất báo cáo cuối.
  - Xóa: dữ liệu, kết nối, quyền tự động, lịch chạy, và **bộ nhớ riêng của Claude cho thư mục repo** (`~/.claude/projects/...`).
  - Giữ: code, đăng nhập Claude, All1 Browser, bot Telegram.
- **Xuất gói brand (chuyển đi):**
  - Đóng gói toàn bộ dữ liệu và lịch sử học, đồng thời **khóa brand trên máy cũ** (tắt lịch, tắt quyền tự động, ghi "đã chuyển đi ngày…").
  - Token không nằm trong gói ở dạng đọc được: nhập lại trên máy mới, hoặc mã hóa bằng mật khẩu do chủ đặt.
- **Nhập gói brand:** trên máy mới, nạp gói, nhập lại token, chạy `doctor`, rồi mới bật quyền tự động.
- **Bản sao để xem:** nếu chỉ sao chép (máy cũ vẫn chạy), bản trên máy mới tự ở chế độ chỉ đọc / chạy khô; chủ phải bật tay thì mới chạy thật.

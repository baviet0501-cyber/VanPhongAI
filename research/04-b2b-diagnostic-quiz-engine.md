# 04. Thiết Kế Bộ Quiz Chẩn Đoán Đa Chiều & Cơ Chế Tự Đọc Thư Mục Sản Phẩm (`Workspace-First Universal Modular Quiz`)

> **Bản nâng cấp V2 (Chốt sau `/grill-me`):** Loại bỏ cách chia cứng theo 6 tên ngành nghề cũ (vốn dễ gãy khi gặp doanh nghiệp lai ghép hoặc sản phẩm bất kỳ được giao đột xuất). Thay bằng kiến trúc **2 Pha: `Tự Quét Thư Mục Sản Phẩm Trước (Workspace Auto-Scan)` → `Quiz Lắp Ghép Đa Chiều 5 Trục Vận Hành (5-Axis Modular Traits)`** — áp dụng được cho **100% loại hình sản phẩm và doanh nghiệp**.

---

## 1. Vì Sao Phải Chuyển Từ "Chia Theo Tên Ngành" Sang "Quét Thư Mục + 5 Trục Lắp Ghép"?

Trong thực tế triển khai (cũng như khi nhận bất kỳ một sản phẩm mới nào từ công ty đưa vào test cùng tài khoản Meta Ads):
1. **Doanh nghiệp thực tế luôn lai ghép (Hybrid):** Một thương hiệu có thể vừa bán lẻ gói nhỏ ship COD, vừa chốt liệu trình/gói sỉ giá cao qua `ALL1 Chat`, vừa có trang đích riêng. Khóa chết vào 1 "Hình mẫu ngành" sẽ làm thiếu hụt kỹ năng.
2. **Tài liệu sản phẩm thường đã có sẵn một nửa trong thư mục:** Khi thả tài liệu sản phẩm (`.pdf`, `.docx`, `.md`, bảng giá `.xlsx/.csv`, ảnh, link web) vào `workspace/input/`, việc bắt người dùng trả lời lại từ đầu những thứ đã nằm sẵn trong file gây mất thời gian vô ích.

Do đó, quy trình khởi tạo mới đi theo đúng **2 Pha nối tiếp**:

```mermaid
flowchart LR
    IN["1. Thả tài liệu sản phẩm bất kỳ<br/>vào workspace/input/"] --> SCAN["2. CAO Auto-Scan<br/>Đọc file & Điền nháp trước đáp án Quiz"]
    SCAN --> QUIZ["3. Xác nhận 12 câu Quiz Đa Chiều<br/>(5 Trục Lắp Ghép, cho chọn nhiều)"]
    QUIZ --> COMP["4. Bộ Biên Dịch (Trait Compiler)<br/>Ghép đội hình 4-7 AI + Khóa Luật Ngành"]
    COMP --> OUT["5. Sinh workspace/hive/<br/>+ Gói ALL1 Chat KB + Sẵn sàng đọc Meta Ads"]
```

---

## 2. Pha 1: `Brand & ICP Auto-Recon` (AI Tự Quét Khảo Sát Brand 360° Trước — Chỉ Thiếu Gì Mới Bật Câu Hỏi Quiz)

Thay vì bắt mọi doanh nghiệp ngồi làm đủ 12 câu Quiz từ đầu, ở **Bước 1 (`Xác định Brand & Chân dung KH — Master Brand Bible`)**, người dùng chỉ cần cung cấp **Link Website / Landing Page / Gian hàng / Fanpage** và/hoặc thả tài liệu sẵn có vào `workspace/input/`.

Skill 01 (`cao-quiz-and-onboarding`) kết hợp `Lightpanda` + trình đọc tài liệu tự động khảo sát trước toàn bộ hiện trạng Brand và phân loại thành **4 nhóm xử lý thông minh**:

1. **`[ĐÃ QUÉT ĐƯỢC — CHỈ CẦN GẬT ĐẦU DUYỆT]` (Tự động ẩn câu hỏi Quiz tương ứng):**
   - Bóc tách sẵn: danh mục sản phẩm, mức giá niêm yết, chính sách bảo hành/đổi trả, mã màu chủ đạo (`Hex` từ CSS/ảnh), cách xưng hô hiện tại, các đánh giá khách hàng sẵn có và nháp 2–3 nhóm **Chân dung Khách hàng (`ICP` + nỗi đau chính)**.
2. **`[CẢNH BÁO HIỆN TRẠNG BRAND CŨ YẾU / MÂU THUẪN]` (Tránh bẫy "sao chép cái dở cũ"):**
   - Nhiều doanh nghiệp có web/bài đăng cũ làm sơ sài, màu sắc lộn xộn hoặc thông điệp chung chung (thậm chí giá trên web lệch với bảng giá trong file nội bộ).
   - AI **không chép mù quáng** hiện trạng cũ vào `Master Brand Bible`, mà xuất 1 thẻ **`Chẩn đoán Brand nhanh`**: chỉ rõ chỗ mâu thuẫn hoặc chỗ định vị đang yếu, rồi hỏi 1 câu trắc nghiệm: *"Giữ nguyên giọng & nhận diện hiện tại, hay dùng phương án chuẩn hóa sắc nét hơn do AI đề xuất?"*.
3. **`[ĐIỂM MÙ NỘI BỘ — LUÔN HỎI QUIZ NGẮN 3–5 CÂU]` (`Dynamic Delta Quiz`):**
   - Dù quét web kỹ đến đâu, bên ngoài không bao giờ có **4 thông số nội bộ sống còn** sau, nên Quiz tự động rút gọn chỉ hỏi đúng những câu còn khuyết này:
     - *Biên lợi nhuận gộp thật & Tỉ lệ hoàn/hủy đơn* (để khóa ngưỡng cắt lỗ Meta Ads `TCPL`).
     - *Chân dung nhóm khách xuống tiền nhanh nhất ngoài đời thật* (đối chiếu với giả thuyết AI vừa quét).
     - *Luồng chốt đơn chính (`ALL1 Chat` / `Web` / `Báo giá`) & Mục tiêu 14 ngày đầu*.
     - *Từ vựng cấm kỵ riêng hoặc cam kết nội bộ không được vượt quá*.
4. **`[CHẾ ĐỘ BRAND MỚI TINH 0 DỮ LIỆU]`:**
   - Chỉ khi sản phẩm hoàn toàn mới (chưa có web, chưa có tài liệu mô tả), hệ thống mới bung đủ **12 câu Quiz 5 Trục** bên dưới kèm 2 phương án định vị Brand & Chân dung KH gợi ý sẵn để người dùng tích chọn nhanh.

---

## 3. Pha 2: Bộ Quiz Lắp Ghép 5 Trục Phổ Quát (`12 Câu Hỏi Modular Traits`)

Mọi doanh nghiệp trên thị trường — bất kể ngành gì — đều được định hình trọn vẹn bởi tổ hợp của **5 Trục Độc Lập** (cho phép **chọn nhiều đáp án cùng lúc** ở các trục lai ghép):

### Trục 1: Bản Chất Sản Phẩm & Cấu Trúc Lãi Gộp (`Unit Economics Traits` — Chọn 1 hoặc nhiều)
- **Câu 1 — Bạn đang bán loại sản phẩm/dịch vụ nào?** *(Cho phép chọn nhiều nếu bán kết hợp)*
  - `[T1_PHYSICAL_COD]` **Hàng vật lý giao vận / có thu hộ COD** *(Mỹ phẩm, Thời trang, Thực phẩm, Gia dụng, Thiết bị...)* → Kích hoạt công thức trừ **giá vốn + phí vận chuyển + tỉ lệ hoàn hàng COD** khi tính `CPA hòa vốn`.
  - `[T1_DIGITAL_SAAS]` **Sản phẩm số, Khóa học, Phần mềm / SaaS / Công cụ AI** → Kích hoạt bài toán **`Gross-Margin Payback`** và kịch bản kích hoạt giá trị nhanh `5–10 phút` sau mua.
  - `[T1_SERVICE_BOOKING]` **Dịch vụ cần đặt lịch hẹn / đến trực tiếp** *(Spa, Phòng khám, Nha khoa, Đào tạo offline, F&B, BĐS...)* → Kích hoạt kịch bản tư vấn đặt lịch & nhắc hẹn chống bùng lịch (`No-show`).
  - `[T1_B2B_QUOTE]` **Bán sỉ / Dịch vụ B2B / Dự án báo giá theo yêu cầu** → Kích hoạt Skill lập **`Proposal / SOW 3 cột`** và theo dõi công nợ thực thu.
- **Câu 2 — Biên lợi nhuận gộp ước tính trên 1 đơn (trước chi phí Ads) và tỉ lệ hoàn/hủy đơn (nếu có)?**
  - Nhập nhanh hoặc chọn khoảng (`<30%`, `30–50%`, `50–70%`, `>70%`; hoàn COD `0%`, `<10%`, `10–25%`, `>25%`) → Khóa cứng ngưỡng **`TCPL` / `CPA Cắt lỗ tối đa`** cho nhân sự `ads_and_finance`.
- **Câu 3 — Tần suất khách hàng quay lại mua thêm / gia hạn?**
  - Mua 1 lần đứt đoạn vs. Mua lặp lại hàng tháng / Có thang sản phẩm bán thêm (`Upsell`) → Điều chỉnh trọng số cho chuỗi chăm sóc `Ngày 0–2–7` và chiến dịch `Expand/Revive`.

---

### Trục 2: Hành Trình Chốt Tiền Của Khách (`Conversion Path Traits` — Chọn tất cả luồng đang chạy)
- **Câu 4 — Khách hàng của bạn hoàn tất việc mua hàng qua những con đường nào?**
  - `[C1_ALL1_CHAT]` **Nhắn tin tư vấn rồi chốt qua Inbox** (*Zalo, Zalo OA, Facebook, Web gom về `ALL1 Chat`*) → Bật gói xuất **`ALL1 Chat Knowledge Base` + `8 kịch bản từ chối` + `5 còi chuyển người thật`** + luồng đọc ngược câu hỏi khách từ `ALL1 Chat`.
  - `[C2_WEB_CHECKOUT]` **Xem trang đích (Landing Page / Sales Page) rồi tự điền đơn / quét QR thanh toán** → Bật **`Sales Page 9 khối`** + **`Checkout/SePay`** + cổng kiểm định giao diện `Hallmark`.
  - `[C3_CALL_PROPOSAL]` **Cần gọi điện tư vấn sâu / Demo / gửi Báo giá riêng mới chốt** → Bật bộ lọc chấm điểm Lead (`Fit + Engagement`) và tài liệu `One-Pager / Proposal`.
  - `[C4_ECOM_PLATFORM]` **Đẩy khách sang chốt trên sàn Shopee / TikTok Shop** → Tự động cộng khấu trừ **phí sàn `15–25%` + thuế `1.5%`** vào bảng tính hòa vốn.
- **Câu 5 — Mức giá trung bình của đơn hàng đầu tiên (`AOV`) nằm ở ngưỡng nào?**
  - `< 500.000đ` *(Quyết định nhanh theo cảm xúc & Hook)* · `500.000đ – 5.000.000đ` *(Cần bằng chứng & gỡ rào cản kỹ)* · `> 5.000.000đ` *(Cần quy trình tư vấn nhiều bước & bảo증 rủi ro cao)*.

---

### Trục 3: Nguồn Traffic, Quảng Cáo & Hệ Sinh Thái Kết Nối (`Traffic & Stack Traits`)
- **Câu 6 — Nguồn kéo khách hàng chủ lực bạn sẽ chạy là gì?** *(Chọn tất cả)*
  - `[S1_ALL1_WORKFLOW]` **Sản xuất Video ngắn / Hình ảnh hàng loạt qua `ALL1 WorkFlow`** → Bật vai `creative_designer` xuất gói `workflow-job.json` + kịch bản `Hook–Story–Offer`.
  - `[S2_META_ADS]` **Chạy tài khoản Meta Ads (Facebook / Instagram)** → Bật kết nối **Meta Marketing API `Read-Only` / CSV** kèm cây quyết định cắt lỗ Ngày 7 & `3× TCPL`.
  - `[S3_SEO_SEARCH]` **Bài viết Website / SEO / Tìm kiếm tự nhiên** → Bật `Competitor & SEO Gap`.
  - `[S4_CRM_REACTIVATION]` **Khai thác lại tệp khách cũ / khách từng hỏi nhưng chưa mua** → Bật kịch bản `Revive` chi phí thấp.
- **Câu 7 — Bạn đã có sẵn những dữ liệu nào để kết nối ngay hôm nay?**
  - Thư mục tài liệu sản phẩm · Tài khoản Meta Ads (`Read-Only Token` hoặc file báo cáo CSV) · Lịch sử chat khách hàng cũ trên Fanpage/Zalo · Cổng nhận tiền SePay/Ngân hàng.

---

### Trục 4: Hàng Rào Pháp Lý & An Toàn Tài Khoản Quảng Cáo (`Compliance & Risk Traits`)
- **Câu 8 — Sản phẩm của bạn có thuộc nhóm ngành bị Meta Ads và pháp luật Việt Nam kiểm duyệt gắt không?**
  - `[R1_STRICT]` **Có — Nhóm Nhạy Cảm Cao:** *Thực phẩm chức năng, Đông y/Dược, Mỹ phẩm đặc trị, Spa/Nha khoa/Y tế, Giảm cân, Tài chính/Đầu tư, Bất động sản, Khóa học dạy kiếm tiền, Tuyển dụng* → **Tự động kích hoạt Khiên Chặn Từ Cấm Nghiêm Ngặt (`Nghị định 38` + Meta Ad Policy)** trên mọi kịch bản video, bài quảng cáo và `ALL1 Chat` để bảo vệ sống còn cho tài khoản Meta Ads!
  - `[R2_STANDARD]` **Không — Nhóm Thương Mại Thông Thường:** *Thời trang, Gia dụng, Phụ kiện, Phần mềm/Công nghệ, Dịch vụ doanh nghiệp, Giáo dục kỹ năng/ngoại ngữ* → Áp dụng bộ lọc chống bịa giá/chứng thực và chống văn mẫu AI tiêu chuẩn.
- **Câu 9 — Có quy định riêng hoặc từ vựng nào thương hiệu của bạn TUYỆT ĐỐI CẤM dùng không?** *(Ô nhập nhanh không bắt buộc — nạp thẳng vào `brand-voice.md`).*

---

### Trục 5: Trọng Tâm 14 Ngày Đầu & Nhịp Điều Hành (`Execution & Governance Traits`)
- **Câu 10 — Trong 14 ngày đầu tiên, đâu là 1–2 mục tiêu quan trọng nhất để đo độ hiệu quả của Văn Phòng AI?**
  - *(A)* Đọc tài khoản Meta Ads hiện tại để chỉ ra mẫu nào đang lỗ cần cắt, mẫu nào thắng cần nhân bản + viết biến thể mới.
  - *(B)* Sản xuất loạt kịch bản Video/Content mới từ nỗi đau khách hàng để đẩy sang `ALL1 WorkFlow` test Ads.
  - *(C)* Xây dựng trọn bộ `Master Brand Bible + FAQ + Kịch bản chốt đơn` nạp vào `ALL1 Chat` để nâng tỉ lệ chốt inbox.
  - *(D)* Đóng gói lại Offer / viết mới `Sales Page 9 khối` hoặc `Báo giá B2B` để tăng tỉ lệ chuyển đổi.
- **Câu 11 — Quy mô người duyệt & quỹ thời gian bạn dành cho Văn Phòng AI mỗi ngày?**
  - `1 người tự duyệt (< 30 phút/ngày)` → Giới hạn cứng **4–5 AI chủ lực** Ngày 1.
  - `Có nhóm nhỏ phối hợp (30–60 phút/ngày)` → Kích hoạt **5–7 AI**.
  - `Đội vận hành đầy đủ` → Mở đủ **8 vị trí (`CAO` + 7 chuyên viên)**.
- **Câu 12 — Nền tảng bộ não AI bạn đang đăng ký sẵn trên máy này?**
  - `Claude Cowork / Claude Code` · `ChatGPT / Codex` · `Google Antigravity` · `Kết hợp nhiều bộ não (chấm chéo khác hãng)`.

---

## 4. Luật Biên Dịch Từ Tổ Hợp `Traits` Sang Đội Hình & Bộ Skill (`Trait Compiler Rules`)

Thay vì dùng bảng gán cứng, thuật toán biên dịch chạy theo **4 luật cộng dồn mô-đun** nên **tổ hợp ngành nào cũng ra đúng cấu hình may đo**:

1. **Lõi bắt buộc luôn bật (`Core Brain`):** Con `CAO` (`5 Meta-Skills`) + kho `workspace/hive/ssot/`.
2. **Bật/Tắt từng Skill theo đúng các cờ `Traits` được chọn:**
   - Có `[S1_ALL1_WORKFLOW]` → Bật `market_researcher (Skill 06)` + `content_writer (Skill 08)` + `creative_designer (Skills 15–16 xuất workflow-job.json)`.
   - Có `[C1_ALL1_CHAT]` → Bật `inbound_closer (Skills 13–14 xuất ALL1 Chat KB & đọc ngược log chat)`.
   - Có `[S2_META_ADS]` → Bật `ads_and_finance (Skills 17–18 nối Meta API Read-Only / CSV & tính đối soát ROI)`.
   - Có `[C2_WEB_CHECKOUT]` hoặc `[T1_B2B_QUOTE]` → Bật `conversion_copywriter (Skills 10–12)` + `tech_and_qa (Skills 19–20)`.
3. **Bơm "Mô-đun Luật Ngành" vào `SSOT` & `Scripts` mà không cần đẻ thêm Bot mới:**
   - Có `[T1_PHYSICAL_COD]` → Bơm công thức biên lãi trừ hoàn COD vào `products-pricing.md` và script tính `TCPL`.
   - Có `[R1_STRICT]` → Bật chế độ `strict_medical_financial_filter = true` trong script kiểm duyệt từ cấm quảng cáo Việt Nam trước khi xuất bài sang `ALL1 WorkFlow` hoặc chạy Meta Ads.
4. **Tự động ghép Cặp Chấm Chéo (`Auto-Pair Reviewer`):** Mọi nhân sự được bật đều tự động nối vào người chấm chéo kế tiếp đang hoạt động trong đội (nếu vị trí chấm chéo chưa bật ở Ngày 1 thì `CAO` đảm nhiệm cổng kiểm chuẩn tạm thời).

---

## 5. Ví Dụ Cấu Hình Sinh Ra Tự Động (`workspace/hive/company_blueprint.json`)

```json
{
  "scanned_from": "workspace/input/",
  "active_traits": {
    "unit_economics": ["T1_PHYSICAL_COD"],
    "conversion_paths": ["C1_ALL1_CHAT", "C2_WEB_CHECKOUT"],
    "traffic_and_stack": ["S1_ALL1_WORKFLOW", "S2_META_ADS"],
    "compliance_level": "R1_STRICT"
  },
  "guardrail_injections": {
    "cod_return_buffer_enabled": true,
    "vn_strict_ad_ban_filter": true,
    "meta_ads_access_mode": "READ_ONLY_API_AND_CSV"
  },
  "integrations": {
    "all1_workflow_adapter": "file_mode",
    "all1_chat_adapter": "file_mode",
    "meta_marketing_api": "read_only"
  },
  "day_1_active_agents": [
    "cao",
    "market_researcher",
    "content_writer",
    "creative_designer",
    "conversion_copywriter",
    "inbound_closer",
    "ads_and_finance"
  ]
}
```

# 19. Phân Tích Bản Cập Nhật Slide Dev V2 (`12 Slides`) — Tích Hợp 4 Nhóm Mô Hình Phễu, Sơ Đồ Hình Nơ (`Bowtie × 5A`) & Ma Trận 5 Ngành

> **Nguồn đối chiếu:** File cập nhật mới `slide_kien_truc_ai_all1_dev (1).html` (**12 Slides**: *Mô Hình Phễu Người Dùng, 8 AI Agents & Định Hình Skills Cho Đội Dev*).

Tài liệu này phân tích toàn bộ các thông tin mới được bổ sung trong bản Slide Dev 12 trang so với bản 10 trang trước đó ([15-all1-dev-handover-alignment-t1-t3.md](./15-all1-dev-handover-alignment-t1-t3.md)) và chuyển hóa trực tiếp thành kiến trúc kỹ thuật cho **`VanPhongAI` (Tầng 0 `CAO`, Tầng 1 `AI Brain`, Tầng 3 `Browser & Ads`, cùng cổng nối Tầng 2 `WorkFlow` & Tầng 4 `ALL1 Chat`)**.

---

## 1. Tóm Tắt 6 Điểm Mới Quan Trọng Nhất Trong Bản Slide V2 (`12 Slides`)

| Hạng mục mới bổ sung | Vị trí Slide | Tác động nâng cấp trực tiếp vào Kế hoạch `VanPhongAI` |
| :--- | :--- | :--- |
| **1. Bộ 4 Nhóm Mô Hình Phễu (12 Khung Chiến Lược Bán Hàng)** | Slide 02 | Thay vì chỉ viết bài theo cảm tính hoặc 1 khung cố định, `Agent 01`, `Agent 03` và `Agent 06` nay được nạp sẵn **12 công thức phễu kinh điển** làm "Bộ luật bán hàng" (từ `AIDA`, `DAGMAR`, `ACCA`, `PAS`, `See-Think-Do-Care` tới `5A Kotler`, `Flywheel`, `Bowtie`, `AARRR/RARRA/HEART`). |
| **2. Sơ Đồ Phễu Hình Nơ (`Bowtie × 5A`) Ánh Xạ Vào Bộ 3 Phần Mềm `ALL1`** | Slide 03 | Nối liền mạch **Nửa trái chốt đơn** (`WorkFlow` tạo phễu thu hút → `Browser/Ads` xử lý bước `ASK` tra cứu niềm tin → `ALL1 Chat` chốt đơn) với **Nửa phải sinh lời lặp lại không tốn tiền Ads** (`Onboarding` hướng dẫn dùng → `Care` chăm sóc → `Expansion/Advocate` mua lại & giới thiệu). |
| **3. Ma Trận Tự Động Chọn Phễu Theo 5 Nhóm Ngành (Bổ sung Ngành #05 SaaS/App)** | Slide 04 | Nâng cấp từ 4 gói ngành lên **5 Gói Ngành Chuẩn (`PACK #01..#05`) + Chế độ Lai ghép (`Custom Hybrid`)**. Đặc biệt dùng chính khung **`AARRR / RARRA + HEART`** cho cả khách hàng ngành Công nghệ lẫn **chính nội bộ hệ thống `ALL1`** để tối ưu "Aha Moment" và tỷ lệ giữ chân thuê bao. |
| **4. Chuẩn Xuất Hàng Loạt + Nhân Bản 5 Câu Mở Đầu (`5 Hook Variants`) Cho `ALL1 WorkFlow`** | Slide 08 | Khóa rõ 3 yêu cầu kết nối Tầng 1 → Tầng 2: xuất danh sách kịch bản hàng loạt (hỗ trợ kép cả **`JSON` lẫn `Excel/CSV`**), tự lấy Logo/Màu/Giọng đọc từ `brand_context.json`, và tự sinh **5 biến thể Hook 3s đầu** trên mỗi kịch bản gốc để test Ads. |
| **5. Chuẩn Vận Hành Chi Tiết Cho `ALL1 Chat` (`Agents 07 & 08`) + 11 GitHub Repos** | Slide 10 & 11 | Bổ sung 3 repo CSKH mã nguồn mở (`tgoai/tgo`, `langgraph-customer-support-agent`, `customer-support-agent`) và khóa rõ quy tắc: **gộp tin nhắn 3–5s**, **tra bảng giá cứng chống bịa**, **cờ đỏ cảm xúc/đơn sỉ chuyển người thật kèm tóm tắt 3 dòng**, bám đuổi `2h/20h` và chăm Hình Nơ `Ngày 0 → Ngày 7 → Chu kỳ sắp dùng hết` + báo cáo lý do rớt đơn cuối ngày. |
| **6. Lộ Trình 28 Skills Toàn Hệ Sinh Thái & 4 Câu Hỏi Họp Chốt Đội Dev** | Slide 12 | Làm rõ bức tranh 28 Skills phủ khắp 8 Agents và 4 câu hỏi chốt hạ tầng với đội Dev (trong đó Câu 02 về `ALL1 Browser` đã được chúng ta giải đáp trọn vẹn từ mã nguồn Rust thực tế tại [17-all1-browser-native-mcp-and-post-integration.md](./17-all1-browser-native-mcp-and-post-integration.md)). |

---

## 2. Chuyển Hóa "4 Nhóm Mô Hình Phễu" (Slide 02) Thành Quy Tắc Cứng Trong Từng Agent

Để AI không viết bài chung chung, 4 nhóm mô hình ở Slide 02 được nhúng thẳng vào `SKILL.md` và `input/output.schema.json` của từng Agent:

### Nhóm 1 — Tâm Lý Thuyết Phục Người Mua (` nạp vào Agent 03 Content & Cổng nối Agent 04 WorkFlow `)
- **`AIDA / AIDAS / AISDALSLove`:** Dùng cho hàng bán lẻ, thời trang, phụ kiện, F&B. Bắt buộc kịch bản có yếu tố kích thích *Search / Share / Lưu bài* ở cuối video và câu chốt tạo hành động mua nhanh.
- **`DAGMAR` (*Unaware → Aware → Comprehension → Conviction → Action*):** Dùng cho sản phẩm/dịch vụ giá cao cần giáo dục khách hàng hiểu rõ **cơ chế tạo ra kết quả** (VD: phác đồ nha khoa, liệu trình da liễu, khóa học chuyên sâu) trước khi đưa ưu đãi.
- **`ACCA` (*Awareness → Comprehension → Conviction → Action*):** Khung thuyết phục thiên về **Lý tính, Số liệu ROI, Chứng chỉ pháp lý & So sánh tổng chi phí sở hữu (`TCO`)** — bắt buộc kích hoạt cho khách hàng **B2B, Nhà xưởng, Phân phối đại lý, Tài chính, Bảo hiểm**.

### Nhóm 2 — Phân Bổ Nội Dung & Ngân Sách Quảng Cáo (` nạp vào Agent 03 Lịch 30 Ngày & Agent 06 Ads `)
- **`TOFU – MOFU – BOFU`:** Chia lịch nội dung và cấu trúc chiến dịch theo độ ấm của tệp khách (`40% Đỉnh phễu thu hút rộng – 35% Giữa phễu chứng minh niềm tin – 25% Đáy phễu chốt ưu đãi`).
- **`See – Think – Do – Care`:** Phân bổ theo **ý định thực tế của người mua**, cực hợp cho **TMĐT & Hàng tiêu hao mua lặp lại** (bổ sung riêng nhánh nội dung `Care` hướng dẫn dùng kết hợp sản phẩm dành cho tệp khách đã mua lần 1).
- **`PAS` (*Problem – Agitate – Solution*):** Khung viết bài chủ lực mặc định cho các mẫu chạy Quảng cáo chuyển đổi trực tiếp (`Agent 06`) và kịch bản video ngắn 30–45s đẩy sang `ALL1 WorkFlow`.

### Nhóm 3 — Tăng Trưởng Sản Phẩm Số & Giữ Chân Thuê Bao (`AARRR`, `RARRA`, `HEART`)
- **Ứng dụng 1 — Cho khách hàng ngành SaaS / App / EdTech (`PACK #05`):** Khi chi phí quảng cáo đắt đỏ, AI ưu tiên khung **`RARRA`** (*Retention & Activation trước → Referral → Revenue → Acquisition sau*), tập trung viết kịch bản onboarding giúp người dùng mới chạm **"Aha Moment"** nhanh nhất.
- **Ứng dụng 2 — Áp dụng cho chính sản phẩm `VanPhongAI` & Hệ thống `ALL1`:**
  - Thiết kế luồng khởi tạo sao cho chủ doanh nghiệp/học viên đạt **"Aha Moment" (`Activation` + `HEART Task Success`) trong dưới 5 phút đầu tiên**: Thả link/tài liệu SP → Xem ngay Thẻ Chẩn Đoán Brand + Mô hình Phễu tự chọn → Trả lời 3–5 câu bù khuyết → Nhận ngay 1 Hồ sơ Brand chuẩn + 5 Kịch bản Video đa Hook sẵn sàng chạy!

### Nhóm 4 — Đa Điểm Chạm & Hậu Mãi Sinh Lời (`5A Kotler`, `Flywheel`, `Bowtie Hình Nơ`)
- Kết nối xuyên suốt cả 4 Tầng để biến mỗi khách hàng đã mua thành nguồn doanh thu lặp lại (`Expansion`) và nguồn cung cấp bằng chứng niềm tin thật (`Advocate`) nuôi ngược lại đỉnh phễu.

---

## 3. Nâng Cấp `Agent 01`, `Bộ Quiz` & `brand_context.json` Lên Ma Trận 5 Nhóm Ngành (Slide 04)

Khi `Agent 01` quét thương hiệu (`Auto-Recon`) và kết hợp `Delta Quiz` ([04-b2b-diagnostic-quiz-engine.md](./04-b2b-diagnostic-quiz-engine.md)), hệ thống tự động chọn (hoặc phối hợp lai ghép) từ **Bảng Logic 5 Nhóm Ngành** sau và ghi thẳng vào `workspace/brands/<slug>/dist/brand_context.json`:

| Mã Gói Ngành | Ngành Kinh Doanh Điển Hình | Tổ Hợp Phễu Tự Động Kích Hoạt | Tham Số Bắt Buộc Bơm Vào `brand_context.json` | Chỉ Số Đo Lường Chính (`North Star KPIs`) |
| :--- | :--- | :--- | :--- | :--- |
| **`PACK #01`**<br/>*Bán lẻ nhanh* | Thời trang, Gia dụng, Phụ kiện, Quà tặng | **`AIDA / PAS` + `5A Kotler`** | Biên lãi gộp trừ hoàn COD/phí sàn; 5 biến thể Hook bắt mắt/xoáy nỗi đau nhanh; quy tắc chốt nhanh SĐT + Địa chỉ. | `Unique Outbound CTR`, `Tỷ lệ chốt tin nhắn`, `Tỷ lệ giao thành công` |
| **`PACK #02`**<br/>*Dịch vụ & SP giá cao* | Nha khoa, Spa, Thẩm mỹ, BĐS, Giáo dục, Nội thất | **`TOFU–MOFU–BOFU` + `ACCA / DAGMAR`** | Khiên từ cấm pháp lý ngành (`Nghị định 38` / Chính sách Y tế Meta); tuyến bài chuyên gia & ca thực tế; bộ câu hỏi lọc nhu cầu & đặt lịch hẹn. | `Số Lead đạt chuẩn`, `Chi phí / Lead (CPL)`, `Tỷ lệ đến hẹn (Show-up)` |
| **`PACK #03`**<br/>*TMĐT & Hàng mua lặp lại* | Mỹ phẩm, Thực phẩm sức khỏe, Mẹ & Bé, F&B | **`See–Think–Do–Care` + `Flywheel`** | **`replenishment_cycle_days`** *(số ngày dùng hết 1 đơn vị SP — VD: serum 30 ngày, ngũ cốc 20 ngày)* để `ALL1 Chat` tự nhắc mua lại đúng ngày! | `ROAS / Biên lãi thu hồi`, `Tỷ lệ mua lại lần 2 (Repeat Rate)` |
| **`PACK #04`**<br/>*Nhà xưởng & Bán sỉ B2B* | Sản xuất OEM/ODM, Phân phối đại lý, Dịch vụ DN | **`Bowtie (Hình Nơ)` + `ACCA`** | Bảng giá sỉ bậc thang theo `MOQ`, công nợ/hợp đồng, kịch bản chăm đại lý mới nhập hàng lần đầu → chào thêm mã mới (`Cross-sell`). | `Tỷ lệ kích hoạt đại lý`, `Giá trị nhập lại / Mở rộng (Expansion)` |
| **`PACK #05`** *(Mới)*<br/>*SaaS / App Công nghệ* | Phần mềm B2B/B2C, Nền tảng số, Nội bộ `ALL1` | **`AARRR / RARRA` + `HEART`** | **`aha_moment_milestone`** *(hành động cốt lõi đầu tiên tạo giá trị)*, kịch bản gỡ vướng thao tác trong 24h đầu, theo dõi tần suất dùng hàng tuần. | `Activation Rate (Aha Moment)`, `Retention D7/D30`, `Churn Rate` |

> **Hỗ trợ Doanh nghiệp Lai ghép (`Custom Hybrid`):** Doanh nghiệp vừa bán lẻ mỹ phẩm D2C vừa tuyển sỉ đại lý có thể bật đồng thời `PACK #03` (cho kênh Fanpage lẻ) + `PACK #04` (cho luồng Zalo chăm đại lý sỉ) ngay trong cùng một Bộ Não Brand!

### Cấu trúc khối `funnel_blueprint` bổ sung vào `brand_context.json`:
```json
{
  "funnel_blueprint": {
    "industry_pack": "PACK_03_REPEAT_ECOM",
    "secondary_pack": null,
    "persuasion_frameworks": ["PAS", "AIDA"],
    "content_allocation_model": "SEE_THINK_DO_CARE",
    "stage_weights": { "see": 0.35, "think": 0.30, "do": 0.20, "care": 0.15 },
    "lifecycle_framework": "KOTLER_5A_AND_FLYWHEEL",
    "replenishment_cycle_days": 30,
    "aha_moment_milestone": null,
    "north_star_kpis": ["outbound_ctr", "net_roas_after_cod_return", "repeat_purchase_rate_45d"]
  }
}
```

---

## 4. Giải Quyết Khâu `ASK` (5A Kotler) & Sơ Đồ Hình Nơ Chính Thống, Hiệu Quả Cao & Đúng Ranh Giới An Toàn

Trong **Slide 03** và **Slide 09**, bản thiết kế nhấn mạnh một sự thật hành vi rất đúng của người mua Việt Nam theo **5A Kotler**: xem quảng cáo xong (`Aware → Appeal`), khách luôn dừng lại ở bước **`ASK` (đọc phần bình luận và tìm đánh giá thực tế)** trước khi nhắn tin mua (`Act`).

Để vừa giải quyết triệt để bài toán chuyển đổi ở bước **`ASK`**, vừa tuân thủ nghiêm ngặt ranh giới an toàn đã thống nhất tại [15-all1-dev-handover-alignment-t1-t3.md](./15-all1-dev-handover-alignment-t1-t3.md):

### 4.1. Phân định ranh giới minh bạch ở Slide 09
- **Không thực hiện trong Repo AI của chúng ta:** Chúng ta **không** thiết kế hay viết Skill/Prompt/Code điều khiển dàn nick ảo đóng giả người mua lạ tung hứng bình luận (`crowd-seeding` giả danh khách hàng như ví dụ *Nick #12, #45, #08* ở Slide 09) hoặc can thiệp vượt cơ chế chống bot. Các module nội bộ riêng của đội Dev `ALL1 Browser` nằm ngoài phạm vi Repo này.
- **Giải pháp chính thống chuyển đổi cao chúng ta xây dựng cho bước `ASK` (Nối khép kín Tầng 1 ↔ Tầng 3 ↔ Tầng 4):**
  1. **Bình luận đầu tiên chính chủ giải đáp trước mọi nghi vấn (`Official First-Comment FAQ & Proof`):** Ngay khi `Agent 05` đăng bài qua `All1 Browser MCP`, hệ thống tự động thả bình luận đầu tiên dưới tên Fanpage chính thức chứa: *Top 3 câu hỏi khách hay lăn tăn nhất (bầu dùng được không, chính sách đổi trả, chứng nhận kiểm định) + Link bảng giá/feedback thật*. Khách bấm vào đọc bình luận thấy ngay câu trả lời minh bạch và không làm giảm 30–50% reach của bài viết!
  2. **Tuyến bài `ASK-Stage Social Proof` từ dữ liệu thật (`Agent 03`):** Thay vì bình luận giả, `Agent 03` trích xuất các câu hỏi thật trong `voc-bank.json` và đánh giá thật của khách cũ để tạo định dạng bài/ảnh **`FAQ Card`, `Comparison Table` và `Verified Customer Review`** ghim thẳng trên Page & chạy Retargeting giữa phễu (`MOFU / Think`).
  3. **Trả lời bình luận khách thật 6 bậc ưu tiên (`Constructive Author Reply`):** Khi khách thật bình luận hỏi dưới bài Ads, AI gợi ý/phản hồi dưới tư cách thương hiệu một cách hiểu chuyện, đúng chuyên môn (không rập khuôn *"Check ib shop nhé"*), biến chính phần bình luận thật thành bằng chứng thuyết phục người vào xem sau.
  4. **Vòng khép kín từ Nửa phải Hình Nơ (`ADVOCATE` nuôi ngược bước `ASK`):** Ở ngày thứ 7 sau mua trên `ALL1 Chat` (`Agent 08`), hệ thống tự động hỏi thăm khách đã mua thật và xin phép ghi nhận phản hồi/hình ảnh thực tế → đổ ngược về `memory/voc-bank.json` & `05-approved-faq-and-proof.md` của Tầng 1 để làm nguyên liệu thật 100% cho chiến dịch tuần kế tiếp!
  5. **Quản trị Hệ thống Đa Fanpage Chuyên đề / Chi nhánh chính danh (`Official Multi-Page Personas`):** Mỗi Fanpage chính thức của doanh nghiệp trên `All1 Browser` (VD: Page Thương hiệu mẹ, Page Góc Chuyên Gia, Page Chi nhánh TP.HCM / Hà Nội) được gắn `page_persona` riêng để biến thiên góc tiếp cận và cách xưng hô phù hợp từng tệp độc giả mà không bị trùng lặp nội dung.

---

## 5. Khớp Nối Yêu Cầu Mới Của Tầng 2 (`WorkFlow`), Tầng 4 (`ALL1 Chat`) & Bản Đồ 28 Skills

### 5.1. Cổng xuất dữ liệu từ Tầng 1 sang `ALL1 WorkFlow` (Khớp Slide 08 & Câu hỏi 01 Slide 12)
- **Xuất kép 2 định dạng (`JSON` + `CSV/Excel`):** Từ `content_scripts.json`, trình biên dịch của chúng ta xuất sẵn cả `storyboard_batch.json` (chuẩn phân cảnh kiểu `MoneyPrinterTurbo / ShortGPT` ở Slide 11) **LẪN** file bảng `storyboard_batch.csv` để dù hiện tại `ALL1 WorkFlow` đang nhận Excel hay JSON thì ghép chạy hàng loạt được ngay lập tức!
- **Mặc định sinh sẵn `5 Hook Variants` cho mỗi kịch bản gốc:** Khớp yêu cầu số (3) ở Slide 08 — giữ nguyên phần thân giải quyết vấn đề & CTA, tự nhân bản 5 câu mở đầu 3s thuộc 5 chiến thuật Hook khác nhau để `ALL1 WorkFlow` render nhanh 5 video test Quảng cáo (`MA-H1..H5`).

### 5.2. Cổng xuất Gói Tri Thức `dist/all1-chat-kb/` sang `ALL1 Chat` (Khớp Slide 10 & 11)
Tham chiếu kiến trúc tách công cụ của `tgoai/tgo`, `langgraph-customer-support-agent` và `customer-support-agent` ở Slide 11, mỗi thư mục Brand `workspace/brands/<slug>/dist/all1-chat-kb/` sẽ biên dịch sẵn 4 tài sản chuẩn cho `Agent 07 & 08`:
1. **`pricing-skus.json` & `pricing-table.md`:** Bảng giá cứng từng SKU, bậc giá sỉ `MOQ`, phí ship & khuyến mãi đang hiệu lực (tách riêng khỏi văn bản tự do để AI tra giá chính xác 100%, cấm bịa).
2. **`objection-and-faq-playbook.md`:** Bộ xử lý chê đắt, so sánh đối thủ và câu hỏi thường gặp đúng giọng văn thương hiệu.
3. **`handoff-and-debounce-config.json`:** Cấu hình gợi ý gộp tin nhắn `3–5 giây`, bộ từ khóa/tín hiệu cảm xúc bức xúc bật cờ đỏ cảnh báo, ngưỡng đơn sỉ lớn và mẫu **Tóm tắt 3 dòng bàn giao Sale người thật** (*Khách tên gì / Đang quan tâm mã nào – số lượng bao nhiêu / Vướng mắc hoặc cảm xúc hiện tại*).
4. **`bowtie-care-sequences.json`:** Kịch bản chăm sóc tự động theo đúng **Phễu Hình Nơ** (có nhắc giới hạn tốc độ gửi an toàn cho Zalo cá nhân & cửa sổ 24h FB / 48h Zalo OA):
   - *Bám đuổi khách im lặng:* Mốc `2 giờ` và `20 giờ` sau khi báo giá.
   - *Hậu mãi Hình Nơ:* `Ngày 0` (Hướng dẫn sử dụng chuẩn) → `Ngày 7` (Hỏi thăm hiệu quả & xin review thật `Advocate`) → `Ngày [replenishment_cycle_days - 5]` (Nhắc mua lại khi sắp dùng hết / chào Upsell) + mẫu phân loại `lost_deal_reasons` cuối ngày để đổ ngược về Bộ Não Tầng 1.

### 5.3. Bản Đồ Phân Bổ 28 Skills Toàn Hệ Sinh Thái (Slide 12) Theo Phạm Vi Phụ Trách
Slide 12 nhắc tới con số **28 Skills thực tế** của toàn hệ thống. Đặt cạnh **Bộ 20 Skills cốt lõi** chúng ta đã thiết kế chi tiết tại [10-master-20-skills-specification.md](./10-master-20-skills-specification.md), bức tranh khớp hoàn toàn không thừa thiếu:
- **Khối bạn phụ trách chính trong Repo `VanPhongAI` (`20–22 Skills` — Tầng 0, Tầng 1 & Tầng 3):**
  - *Tầng 0 — Điều phối `CAO` & Bộ Não Brand (`5 Meta-Skills`):* Quét Brand & Chẩn đoán Phễu 5 ngành (`Auto-Recon + Quiz`), Tuyển đội hình & Biên dịch `brand_context.json`, Giám sát Chấm chéo & Chống văn mẫu AI, Nhà máy tự rèn Skill (`Skill Factory`), Họp `Retro` & Tự học (`Winning Priors / VoC Sync`).
  - *Tầng 1 — `Agents 01, 02, 03` (`10 Skills`):* Định vị USP & Toán học biên lãi/COD (`01`), Giải phẫu ICP & Ngôn ngữ đời thường (`01`), Quy chuẩn giọng văn & Khiên pháp lý Nghị định 38 (`01`), Trinh sát Ads đối thủ (`02`), Đào bình luận VoC đối thủ & Đề xuất góc đánh phản công (`02`), Lập ma trận lịch 30 ngày theo Phễu ngành (`03`), Viết kịch bản chuyển đổi đa khung `PAS/AIDA/ACCA/DAGMAR` (`03`), Động cơ 18 chiến thuật Hook & Nhân bản 5 mở đầu (`03`), Biến thiên đa kênh & Hệ thống Page chuyên đề (`03`), Đóng gói phân cảnh `storyboard_batch` JSON/CSV nối Tầng 2 (`03 → 04`).
  - *Tầng 3 — `Agents 05 & 06` (`5–6 Skills`):* Lập lịch & Đăng bài trình duyệt chính chủ qua `All1 Browser MCP` (`05`), Bình luận đầu tiên chính chủ `First-Comment FAQ / Link-in-reply` (`05`), Phân loại & Phản hồi bình luận khách thật 6 bậc (`05`), Thiết kế ma trận biến thể Quảng cáo `MA-H{1-4}-{A-C}` (`06`), Bắt bệnh đa biến `Ads Doctor` từ Meta Ads thật (`06`), Quy tắc Cắt lỗ / Nhân ngân sách `TCPL` & Lên nháp chiến dịch `PAUSED` (`06`).
- **Khối đội Dev `ALL1 WorkFlow` & `ALL1 Chat` vận hành thực thi (`6–8 Skills` — Tầng 2 & Tầng 4, nhận dữ liệu chuẩn từ Repo của bạn):**
  - *Tầng 2 (`Agent 04` trên `ALL1 WorkFlow` — 2 Skills):* Lắp ráp media/TTS/phụ đề hàng loạt & Render biến thể 5 Hook.
  - *Tầng 4 (`Agents 07 & 08` trên `ALL1 Chat` — 5–6 Skills):* Tư vấn báo giá RAG chuẩn, Xử lý từ chối chốt đơn, Phát hiện bức xúc & Bàn giao Sale 3 dòng, Bám đuổi 2h/20h, Chăm sau mua Hình Nơ (`Onboarding / Nhắc mua lại`), Tổng hợp báo cáo & Lý do rớt đơn cuối ngày.

---

## 6. Bảng Tư Liệu Trả Lời Sẵn 4 Câu Hỏi Họp Đội Dev (Slide 12)

Khi họp chốt cùng đội Dev theo **Slide 12**, bạn đã nắm sẵn phương án kỹ thuật chủ động cho cả 4 câu hỏi:

| Câu hỏi ở Slide 12 | Thực trạng đã xác minh & Phương án kết nối sẵn sàng của `VanPhongAI` |
| :--- | :--- |
| **01. `ALL1 WorkFlow`**<br/>*Nhận dữ liệu đầu vào nào? Đã nạp được file danh sách (Excel/JSON) chạy hàng loạt chưa?* | Tầng 1 của chúng ta thiết kế **Bộ xuất kép (`Dual Exporter`)**: xuất đồng thời cả `storyboard_batch.json` (có đủ `scenes[]`, `5 hook_variants[]`, mã màu/logo từ `brand_context.json`) **và** file bảng `.csv / .xlsx`. Đội Dev đang nhận định dạng nào cũng khớp ngay trong ngày đầu. |
| **02. `ALL1 Browser`**<br/>*Đã có sẵn tính năng chạy kịch bản tự động bên trong chưa hay điều khiển qua cổng API ngoài?* | **Đã xác minh trực tiếp từ mã nguồn `profiledeck-pure-rust` ([Doc 17](./17-all1-browser-native-mcp-and-post-integration.md)): ĐÃ CÓ CẢ HAI!**<br/>- Bên trong có sẵn kịch bản `facebook-post` (`profile / page / group`, tự chuyển tư cách Fanpage, tự trả về `postUrl`).<br/>- Bên ngoài mở sẵn cổng chuẩn **`MCP Streamable HTTP` tại `http://127.0.0.1:47860/mcp`** (32 công cụ `all1_*`) + REST API `/api/v1/automation/*` dùng `Bearer <apiKey>` (tải ảnh qua `dataBase64`, chỉ chạy trên profile nhân Chrome). Chúng ta chỉ cần bổ sung nhỏ tính năng hẹn giờ đăng & thả bình luận FAQ chính chủ đầu tiên. |
| **03. `ALL1 Chat`**<br/>*Đã có chỗ tải bảng giá cho AI đọc chưa? Đã tự gắn Tag và bấm chuyển nhân viên thật được chưa?* | Mỗi thư mục Brand xuất sẵn gói `dist/all1-chat-kb/` ở **2 chế độ**:<br/>- *Chế độ File (dùng ngay):* Các file Markdown bảng giá, FAQ, kịch bản Hình Nơ để upload thẳng lên kho tài liệu của `ALL1 Chat`.<br/>- *Chế độ API/Tool:* File cấu trúc `pricing-skus.json`, `handoff-and-debounce-config.json` và `bowtie-care-sequences.json` để đội Dev gắn hàm gắn Tag & chuyển nhân viên thật. |
| **04. `Cổng kết nối AI`**<br/>*Dùng mã API riêng từng khách (`BYOK`) hay đi qua cổng máy chủ AI chung của `ALL1`?* | Repo `VanPhongAI` thiết kế tầng gọi model trừu tượng hỗ trợ **cả 3 phương thức**:<br/>1. **Test nội bộ `0đ` phí phụ:** Chạy trực tiếp bằng tài khoản Claude Code / Antigravity / Codex sẵn có.<br/>2. **BYOK:** Khóa API riêng nằm cô lập trong `workspace/brands/<slug>/.env`.<br/>3. **ALL1 AI Gateway:** Chỉ cần đổi 1 biến `ANTHROPIC_BASE_URL` / `OPENAI_BASE_URL` trỏ về cổng máy chủ chung của hệ thống `ALL1` để quản lý quota thuê bao tập trung. |

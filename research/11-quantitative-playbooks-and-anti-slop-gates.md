# 11. Các Công Thức Định Lượng & Cổng Chặn Diệt Văn Mẫu AI (`Quantitative Playbooks & Anti-Slop Gates`)

Tài liệu này tổng hợp tầng **quy tắc số học, ngưỡng ra quyết định (decision trees) và bộ lọc kiểm định cơ học** được quét trực tiếp bằng `Lightpanda` từ mã nguồn của các kho Skill thực chiến hàng đầu (`coreyhaines31/marketingskills` — `meta-decision-system.md`, `b2b-paid-playbook.md`, `payback-period.md`, `value-equation.md`, `offer-anatomy.md`, `copy-editing`, `sales-enablement`, `revops`, `churn-prevention` và `Nutlope/hallmark` — `gates.md`).

Mục tiêu của tài liệu này là **loại bỏ sự cảm tính** khỏi bộ **20 Skill Chính** (đã đặc tả ở [10-master-20-skills-specification.md](./10-master-20-skills-specification.md)): mọi nhân sự AI khi đề xuất cắt lỗ quảng cáo, định giá gói sản phẩm, viết báo giá B2B hay duyệt trang bán hàng đều phải dựa trên ngưỡng định lượng rõ ràng.

---

## 1. Hệ Toán Học Quảng Cáo & Thu Hồi Vốn (`Ads & Payback Math` — Nhúng vào Skill 17 & 18)

### 1.1. Khai tử chỉ số `LTV:CAC` — Thay bằng `Gross-Margin Payback Period`
Phân tích từ `payback-period.md` và dữ liệu Baremetrics chỉ ra **4 lý do khiến `LTV:CAC = 3:1` có thể làm doanh nghiệp hết sạch tiền mặt dù báo cáo vẫn đẹp**:
1. **Đánh đồng thời điểm rời bỏ (Churn):** Phần lớn khách hàng rời bỏ dồn cục vào **3 tháng đầu tiên**, không rải đều theo đường thẳng.
2. **Trộn lẫn các gói giá (`Blended ARPU`):** Gộp chung gói nhỏ (\$9) và gói lớn (\$999) tạo ra con số trung bình ảo khiến AI đề xuất đổ tiền quảng cáo sai gói.
3. **Bỏ qua biên lợi nhuận gộp (`Gross Margin`):** Hai doanh nghiệp có cùng `CAC / ARPU = 3 tháng`, nhưng biên lãi gộp 80% hoàn vốn sau `3.8 tháng`, còn biên lãi gộp 20% mất tới `15.2 tháng`.
4. **Bỏ qua độ trễ dòng tiền:** Dùng thử miễn phí, công nợ B2B `Net-30/60`, hoặc tiền COD giam ở đơn vị vận chuyển làm đứt dòng tiền lưu động.

**Công thức bắt buộc trong Skill 17 (`ads-retention-and-killswitch`) & Skill 18 (`real-cash-and-roi-reconciler`):**

$$\text{Gross-Margin Payback (tháng)} = \frac{\text{CAC}_{\text{all-in}}}{\text{ARPU}_{\text{tháng}} \times \text{Gross Margin}}$$

Và với dữ liệu theo từng lứa khách hàng (**Cohort Recovery**), tìm tháng $n$ nhỏ nhất thỏa mãn (đã tính độ trễ thu tiền thực tế):

$$\sum_{t=1}^{n} \left( \text{ARPU}_t \times \text{GrossMargin}_t \times \text{RetainedFraction}_t \right) \ge \text{CAC}_{\text{all-in}}$$

- **Ngưỡng tham chiếu lập kế hoạch:** `3–12 tháng` đối chiếu trực tiếp với quỹ tiền mặt dự phòng (Runway) của doanh nghiệp. Nếu cohort thực tế chưa thu hồi đủ `CAC`, AI bắt buộc báo cáo thẳng *"chưa hoàn vốn"*, cấm nội suy ngày hoàn vốn giả định.
- **Công thức Hòa vốn B2B / Dịch vụ (`Breakeven CPL & CPC`):**
  - `Breakeven CPL = Giá trị hợp đồng trung bình (ACV) × Tỉ lệ chốt (Lead-to-Close Rate) × Biên lãi gộp`
  - `TCPL (Target Cost Per Qualified Lead) = Breakeven CPL × (1 − Biên lợi nhuận mục tiêu giữ lại)`
  - `Breakeven CPC = TCPL × Tỉ lệ chuyển đổi trang đích (LP CVR)`

---

### 1.2. Trần Số Lượng Quảng Cáo & Cấu Trúc Ngân Sách `80/20` (`Meta Decision System`)
Sai lầm phổ biến nhất của SME là bật 15–20 mẫu quảng cáo trên ngân sách nhỏ khiến không mẫu nào thoát giai đoạn máy học. Skill 17 áp dụng công thức cứng:

$$\text{Trần Số Ad Đang Bật (Max Active Ads)} = \left\lfloor \frac{\text{Ngân sách ngày} \times 14}{2 \times \text{TCPL}} \right\rfloor$$

- **Phân bổ ngân sách chuẩn:**
  - **80% vào Chiến dịch Nhân bản (`Scaling CBO`):** Chỉ chứa các mẫu quảng cáo đã vượt qua cổng tốt nghiệp.
  - **20% vào Chiến dịch Thử nghiệm (`Testing CBO`):** Lưu lượng test hàng tháng $\approx \frac{\text{Ngân sách tháng} \times 0.20}{3 \times \text{TCPL}}$. Tỉ lệ thắng thực tế trung bình là **~25% khi biến thể từ mẫu thắng cũ** và **~10% với ý tưởng mới hoàn toàn** (trung bình `1/6` → muốn có $N$ mẫu thắng phải lên kế hoạch sản xuất $6 \times N$ mẫu thử).
- **Luật Tồn kho Sáng tạo (`Minimum Proven-Ad Inventory`):** Không bao giờ đề xuất tăng ngân sách vượt trước số lượng mẫu quảng cáo thắng đang có (mỗi mẫu thắng B2B hấp thụ tối đa khoảng tương đương `\$5,000/tháng` trước khi bão hòa tần suất).

---

### 1.3. Cây Quyết Định Cắt Lỗ – Nuôi Tiếp – Tốt Nghiệp (`2-Stage Kill & Scale Tree`)

```mermaid
flowchart TD
    A["Mẫu Ad Thử Nghiệm Mới"] --> B{"Ngày 7: Kiểm tra Phân phối<br/>Spend < (Budget/Ads)*7*0.5?"}
    B -->|"Có (hoặc 0đ spend)"| C["CẮT NGAY (Delivery Kill)<br/>Làm lại: Chỉ đổi Hook / Hình / Định dạng"]
    B -->|"Không"| D{"Cửa sổ 14 ngày trượt:<br/>Tổng chi < 3x TCPL?"}
    D -->|"Có"| E["CHỜ THÊM DỮ LIỆU<br/>(Dưới 3x TCPL chưa đủ độ tin cậy 95%)"]
    D -->|"Không (>= 3x TCPL)"| F{"Có Lead trên Pixel không?"}
    F -->|"0 Lead"| G["KHAI TỬ Ý TƯỞNG (Abandon Concept)<br/>Không sửa lặt vặt trên ý tưởng chết"]
    F -->|"Có Lead"| H{"Đối chiếu CRM thật:<br/>Tỉ lệ Lead Đạt Chuẩn (QL Rate)?"}
    H -->|"< 40% (hoặc 0 QL)"| I["THAY GÓC TIẾP CẬN (Quality Kill)<br/>Giữ định dạng, thêm câu chữ lọc đúng chân dung khách"]
    H -->|"40% - 60%"| J["Theo dõi thêm 7 ngày"]
    H -->|">= 60%"| K{"Chi phí / QL thực tế?"}
    K -->|"> 1.5x TCPL"| L["THAY MẪU (Cost Kill)<br/>Xem lại Offer & Tệp đối tượng"]
    K -->|"1.0x - 1.5x TCPL"| J
    K -->|"<= 1.0x TCPL"| M{"Đủ 5 chuẩn Tốt nghiệp?<br/>(>=5 QL, QL>=60%, <=TCPL, >=14 ngày, >=1 QL tuần qua)"}
    M -->|"Đạt đủ 5"| N["CHUYỂN SANG SCALING CBO"]
```

**Các quy tắc bảo vệ tài khoản đi kèm trong Skill 17:**
- **Không bao giờ tắt mẫu đang ra đơn khi chưa có mẫu thay thế chờ sẵn (`Never pause without a replacement`).**
- **Không bao giờ sửa nội dung trực tiếp bên trong mẫu đang chạy tốt** (làm reset máy học); luôn tạo mẫu mới chạy song song.
- **Tốc độ tăng ngân sách an toàn:** Tối đa **`+20% mỗi 5 ngày`** (tăng `≥30%` một lần sẽ phá vỡ giai đoạn học). Nếu sau khi tăng mà `Cost/QL > 1.5× TCPL` → lùi ngân sách `20–30%` ngay lập tức, giữ ổn định 2 tuần.
- **Ngưỡng chuyển sang `Advantage+`:** Chỉ bật khi chiến dịch đã đạt tối thiểu **`~50 chuyển đổi/tuần`** trên sự kiện tối ưu.
- **Tín hiệu cảnh báo sớm cấp tài khoản (`Rolling MoM Unique Reach`):** Khi số người tiếp cận duy nhất hàng tháng đi ngang hoặc giảm (báo trước việc tần suất vượt `3.5` và giá thầu tăng vọt) → đề xuất chạy **Quảng cáo Đồng thương hiệu cùng Creator (`Partnership Ads`)** có tệp người xem trùng khít chân dung khách hàng, đi kèm bộ ảnh tĩnh đời thường (*low-fi statics*) để mở tệp khách mới hoàn toàn.
- **Chống hội chứng *"Điền form xong quên sạch"* (`Social Amnesia` trên Lead Form):** Bắt buộc chọn loại biểu mẫu **Higher Intent** (có bước xác nhận lại), bắt nhập **Email công việc / thông tin không tự điền sẵn**, và cài **1–3 câu hỏi trắc nghiệm phân loại** sắp xếp từ dễ đến khó (cấm hỏi từ 4 câu trở lên vì làm gãy tỉ lệ hoàn tất).

---

## 2. Giải Phẫu Offer, Báo Giá B2B & Vòng Đời Doanh Thu (`Offer, SOW & RevOps` — Nhúng vào Skill 10, 12, 13, 14)

### 2.1. Chẩn Đoán 4 Đòn Bẩy Giá Trị (`Hormozi Value Equation`)
Khi sản phẩm khó bán, Skill 10 (`offer-and-b2b-proposal`) không được khuyên chủ doanh nghiệp hạ giá ngay mà chấm điểm 4 đòn bẩy:

$$\text{Giá Trị Cảm Nhận} = \frac{\text{Kết Quả Mơ Ước (Dream Outcome)} \times \text{Độ Tin Tưởng Đạt Được (Perceived Likelihood)}}{\text{Độ Trễ Thời Gian (Time Delay)} \times \text{Công Sức & Sự Đánh Đổi (Effort \& Sacrifice)}}$$

- **Nguyên lý cốt lõi từ thực chiến:** 80% Offer bị chững lại **không phải vì thiếu tính năng** (*Dream Outcome*), mà vì khách hàng nghĩ *"người khác làm được chứ tôi thì không"* (*Perceived Likelihood* thấp) hoặc phải đợi quá lâu mới thấy kết quả đầu tiên (*Time Delay* cao).
- **Cách nâng tử số & ép mẫu số:**
  1. Đặt tên cụ thể cho quy trình thực thi + gắn bằng chứng của người có xuất phát điểm giống hệt khách hàng.
  2. Thiết kế **Chiến thắng Đầu tiên trong 5–10 phút (`Time-to-First-Value`)** ngay ở Ngày 0 sau thanh toán (liên kết trực tiếp với Skill 12 `post-purchase-onboarding-0-2-7`).
  3. **Quy tắc Thiết kế Quà tặng kèm (`Targeted Bonus Stack`):** Mỗi quà tặng kèm bắt buộc phải **triệt tiêu đúng 1 lời từ chối cụ thể** (Ví dụ: Sợ không có thời gian → Tặng bản cài đặt sẵn Ngày 1; Sợ đồng đội không duyệt → Tặng bản trình bày tóm tắt 1 trang cho cấp trên).
  4. **Luật Chống Thổi Phồng Mất Uy Tín:** Tổng giá trị quy đổi của toàn bộ quà tặng kèm phải **nhỏ hơn `2×` giá bán chính thức** (tuyệt đối cấm kiểu định giá quà ảo gấp 10–20 lần giá sản phẩm làm khách nghi ngờ lừa đảo).

### 2.2. Thứ Tự Triển Khai Phễu B2B Từ Đáy Lên (`Bottom-Up Demand Lifecycle`)
Thay vì đốt tiền vào nội dung đại trà ở đỉnh phễu rồi chờ 6 tháng không thấy tiền về, với khách hàng thuộc nhóm **Agency / Dịch vụ B2B**, `CAO` và `ads_and_finance` ưu tiên triển khai ngược theo 5 nấc:
1. **`Expand` (Mở rộng trên khách hiện hữu):** Bán thêm dịch vụ bổ trợ / chương trình giới thiệu (chi phí thấp nhất, hoàn vốn `<60 ngày`).
2. **`Revive` (Đánh thức tệp từng hỏi nhưng chưa chốt — `Closed-Lost`):** Gửi lại kết quả mới / gói dùng thử có hướng dẫn (hoàn vốn `<45 ngày`).
3. **`Accelerate` (Đẩy nhanh các báo giá đang treo):** Tung Case Study đúng ngành + giải đáp rào cản kỹ thuật.
4. **`Capture` (Bắt nhóm khách đang chủ động đi tìm giải pháp):** Trang đích chuyển đổi + tìm kiếm có ý định mua cao.
5. **`Create` (Tạo nhu cầu mới diện rộng):** Đầu tư sau cùng khi 4 tầng dưới đã sinh dòng tiền đều.

### 2.3. Hàng Rào Chống Phình Việc Trong Báo Giá B2B (`SOW Scope-Creep Firewall`) & SLA Bàn Giao Lead
Mọi bản Đề xuất Giải pháp / Báo giá B2B xuất ra từ Skill 10 bắt buộc có đủ:
- **Khung 9 phần thuyết phục cấp quản lý:** *(1) Vấn đề hiện tại → (2) Chi phí của sự trì hoãn (tính ra giờ/tiền mất mỗi tháng) → (3) Thay đổi tất yếu của thị trường → (4) Phương pháp giải quyết khác biệt → (5) Minh họa 3–4 luồng công việc chính → (6) Bằng chứng & Số liệu thật → (7) Câu chuyện khách hàng tương đồng → (8) Lộ trình triển khai & Hạng mục bàn giao → (9) Tính toán thời gian hoàn vốn & Gói đầu tư*.
- **Bảng 3 Cột Chống Trượt Phạm Vi:** `Bao gồm trong gói (In-scope)` · `Không bao gồm (Out-of-scope)` · `Hạng mục mở rộng tính phí riêng`.
- **Luật Bằng Chứng Đối Thủ Trung Thực (`Honest Battlecard Rule` — áp dụng cho cả Skill 07 & Skill 10):**
  - Chỉ ghi *"Không thấy công bố trên website ngày YYYY-MM-DD"*, tuyệt đối không khẳng định bừa *"Đối thủ không có tính năng này"*.
  - Luôn có mục **"Trường hợp nào khách hàng nên chọn giải pháp khác thay vì chúng tôi"** — chi tiết này giúp nhân viên tư vấn giữ chữ tín tuyệt đối trước các chủ doanh nghiệp sành sỏi.
- **Chuẩn bàn giao `RevOps` giữa Marketing & Chốt đơn (Skill 13):** Một khách hàng chỉ được tính là `MQL` khi đạt **cả Điểm Phù Hợp (`Fit`) lẫn Điểm Tương Tác Mua (`Engagement`)**; cảnh báo chuyển người thật phải được phản hồi trong **`< 4 giờ làm việc`** và phân loại Đạt/Loại trong **`< 48 giờ`** kèm mã lý do để đưa về luồng chăm sóc lại.
- **Chuỗi Cứu Huỷ Gia Hạn (`Churn Prevention` — bổ trợ Skill 12):** Tách bạch *Huỷ chủ động (50–70%)* bằng quy trình `Khảo sát 1 câu lý do → Đề xuất giữ chân động khớp đúng lý do (Tạm dừng bảo lưu / Hạ gói / Hỗ trợ cài đặt 1-1)` và *Huỷ bị động do quên thanh toán (30–50%)* bằng lịch nhắc thanh toán lịch sự trước và sau hạn.

---

## 3. Lưới Diệt Văn Mẫu AI & Kiểm Định Trang Bán Hàng (`Anti-AI-Slop & UI Gates` — Nhúng vào Skill 08, 11, 16, 20)

### 3.1. Phát Hiện Quan Trọng: Sửa Sai Trực Tiếp Lỗi "Văn Mẫu AI" Trong Ebook Đối Thủ
Trong Ebook 78 trang của `vanphongai.tech`, đối thủ hướng dẫn nhân sự Copywriter dùng cấu trúc câu *"Không phải X — mà là Y"*. Tuy nhiên, dữ liệu kiểm định năm 2026 từ cả `Nutlope/hallmark` (**Floor Gate 19**) lẫn `coreyhaines31/marketingskills` (`copy-editing` & `ad-creative`) đều chỉ đích danh **nhịp phản đề *"Not X. It's Y."* / *"Không phải X, mà là Y"* đi kèm dấu gạch ngang dài (`—`) là dấu vết văn mẫu AI lộ liễu bậc nhất hiện nay** khiến người đọc mất thiện cảm ngay lập tức!

Do đó, Repo của chúng ta tích hợp thẳng **Từ Điển Chặn Văn Mẫu AI Song Ngữ Việt – Anh (`Bilingual Sloplint`)** vào script kiểm tra tự động của Skill 11 và Skill 20:

| Nhóm Dấu Vết AI (`AI Slop Tell`) | Mẫu câu bị cấm trong Tiếng Việt & Tiếng Anh | Cách viết thay thế bắt buộc |
| :--- | :--- | :--- |
| **1. Nhịp phản đề máy móc (`Rebuttal Cadence`)** | *"Không phải X — mà là Y"*, *"Đây không chỉ là..., đây là..."*, *"Not a feature. A platform."* | Nói thẳng sản phẩm làm được việc gì bằng danh từ và động từ cụ thể. |
| **2. Từ ngữ sáo rỗng bơm thổi (`Buzzwords`)** | *Đột phá, toàn diện, tối ưu hóa vượt trội, nâng tầm, giải pháp hoàn hảo, liền mạch, kỷ nguyên mới, khai phóng tiềm năng* (`seamless, robust, empower, supercharge, unleash, elevate, world-class`) | Thay bằng con số đo được: *"Rút thời gian tổng hợp đơn từ 3 giờ xuống 15 phút"*. |
| **3. Câu mở đầu vô thưởng vô phạt (`Filler Openers`)** | *"Trong bối cảnh thị trường cạnh tranh khốc liệt hiện nay..."*, *"Thời đại 4.0 / AI bùng nổ..."*, *"In today's fast-paced landscape..."* | Cắt bỏ hoàn toàn câu dẫn nhập; vào thẳng tình huống đau thật của khách ở giây đầu tiên. |
| **4. Lạm dụng dấu câu khuôn mẫu (`Template Punctuation` — Gate 63)** | Lạm dụng dấu gạch ngang dài `—` trong mọi đoạn văn; nối chữ bằng dấu chấm giữa `Uy tín · Tốc độ · Hiệu quả`; gắn mũi tên máy móc vào mọi nút `Tìm hiểu thêm →` | Tách câu ngắn dứt khoát; nút bấm ghi rõ động từ + kết quả nhận được (*"Nhận báo giá chi tiết"*). |
| **5. Nhãn trang trí thừa trên đầu tiêu đề (`Inert Eyebrow` — Gate 54)** | Dòng chữ in hoa nhỏ giãn cách rộng nằm ngay trên tiêu đề chính ở mọi phần (*`TÍNH NĂNG NỔI BẬT`*, *`VỀ CHÚNG TÔI`*, *`TRUSTED BY`*) | Xóa bỏ nếu không mang thông tin định danh mới; để tiêu đề chính tự làm tròn vai trò dẫn dắt. |
| **6. Con số & Tên giả định (`Placeholder / Invented Proof` — Gate 46a)** | Tự điền tên *"Anh Minh (Hà Nội)"*, *"Hơn 10.000+ khách hàng tin dùng"*, công ty *"ABC Corp"* khi `proof-case-studies.md` chưa có | Chỉ lấy đúng dữ liệu thật từ `hive/ssot/`; nếu chưa có khách hàng cũ thì để ô trống đánh dấu `[CẦN BỔ SUNG BẰNG CHỨNG THẬT]` hoặc dùng cam kết bảo hành thật. |

---

### 3.2. Quy Trình Biên Tập 7 Lượt Quét Hồi Quy (`Copyhackers Seven Sweeps`) & Hội Đồng Chấm Điểm
Trước khi bàn giao bất kỳ Sales Page hay kịch bản bán hàng chủ lực nào, Skill 11 chạy tuần tự **7 lượt quét** (mỗi khi sửa ở lượt sau phải liếc kiểm tra lại các lượt trước để không làm hỏng mạch bài):
1. **Lượt 1 — Độ Rõ Ràng (`Clarity` & `Rule of One`):** Đúng 1 người đọc mục tiêu, 1 ý tưởng lớn, 1 lời hứa cốt lõi, 1 hành động duy nhất.
2. **Lượt 2 — Đúng Giọng Thương Hiệu (`Voice & Tone`):** Đối chiếu từng từ xưng hô và danh sách từ cấm trong `hive/ssot/brand-voice.md`.
3. **Lượt 3 — *"Thì sao?"* (`So What?`):** Sau mỗi tính năng, tự hỏi *"Việc này mang lại lợi ích đời thực gì cho túi tiền hoặc thời gian của khách?"*.
4. **Lượt 4 — *"Chứng minh đi!"* (`Prove It`):** Gắn bằng chứng hoặc cơ chế giải thích hợp lý cho mọi lời khẳng định; mệnh đề nào không chứng minh được phải hạ tông hoặc cắt bỏ.
5. **Lượt 5 — Độ Cụ Thể Hóa (`Specificity`):** Đổi mọi tính từ chung chung (*"nhanh chóng, tiết kiệm nhiều thời gian, hỗ trợ tận tình"*) thành con số, mốc thời gian và ví dụ thật (*"phản hồi trong 2 giờ làm việc"*).
6. **Lượt 6 — Chạm Cảm Xúc Thật (`Heightened Emotion`):** Miêu tả sống động cảnh tượng bức bối *trước khi có giải pháp* bằng chính câu chữ nguyên văn khách từng than phiền (`VoC`).
7. **Lượt 7 — Triệt Tiêu Rủi Ro Sát Nút Bấm (`Zero Risk`):** Đặt chính sách bảo vệ rủi ro, câu trả lời cho nỗi lo lớn nhất và mô tả rõ *"chuyện gì diễn ra ngay sau khi bấm nút"* sát cạnh nút CTA.

---

### 3.3. 10 Cổng Kiểm Định Kỹ Thuật & Hiển Thị Cho Trang Bán Hàng (`Hallmark Floor/Reflex Gates` — Skill 19 & 20)
Khi `tech_and_qa` lắp ráp và nghiệm thu trang đích/form thanh toán, hệ thống quét cứng 10 cổng kỹ thuật sau (**vi phạm cổng `Floor` là chặn xuất bản ngay lập tức**):
1. **Cổng `Fake Send` (`Gate 70 — Floor`):** Tuyệt đối cấm biểu mẫu hiện thông báo *"Đã đăng ký / Đã gửi thành công"* khi phía sau chưa đấu nối vào endpoint/webhook nhận dữ liệu thật.
2. **Cổng `Hidden at Rest` (`Gate 62 — Floor`):** Cấm đặt `opacity: 0` hoặc `visibility: hidden` mặc định cho nội dung chữ rồi chờ JavaScript tải xong mới hiện (khi mạng di động yếu hoặc lỗi script, khách hàng sẽ thấy trang trắng tinh).
3. **Cổng Ngân Sách Màn Hình (`Gate 58`):** Trung bình khoảng **80 chữ trên mỗi khung nhìn cao 900px**; màn hình đầu tiên (Hero) chỉ gồm Tiêu đề chính, 1 câu giải thích rõ giá trị, hình ảnh sản phẩm thật và nút hành động chính — không nhồi chữ đặc kín.
4. **Cổng Chống Vọng Lặp (`The Echo — Gate 69`):** Không lặp lại cùng một con số/mức giá ở 4 khu vực trở lên trên cùng một trang như người bí ý.
5. **Cổng Độ Tương Phản & Chạm Di Động (`Gates 39b, 40, 49a — Floor`):** Tương phản chữ thân bài đạt chuẩn `≥ 4.5:1`; chiều cao nút bấm/ô nhập liệu trên trang bán hàng từ `44–52px`; nhãn nút bấm không được rớt dòng ở mọi kích thước màn hình từ `320px` đến `1920px`.
6. **Cổng Tốc Độ Khung Đầu (`Gate 28a — Floor`):** Không gắn `loading="lazy"` lên ảnh chính đầu trang (LCP); phải gắn `fetchpriority="high"`; video tự chạy bắt buộc có `autoplay muted loop playsinline` và ảnh bìa `poster`.
7. **Cổng Biểu Tượng Sạch (`Gate 30a — Floor`):** Không dùng biểu tượng cảm xúc (Emoji `🚀🔥💡`) thay cho icon giao diện trên trang bán hàng chuyên nghiệp; chỉ dùng thống nhất 1 bộ SVG.
8. **Cổng Khung Giả (`Gates 47a & 68`):** Không tự vẽ thanh trình duyệt giả bằng CSS hay xếp hàng loạt khung ảnh xám trống rỗng kiểu bản nháp quên hoàn thiện (*Wireframe Page*).
9. **Cổng Chỉ Sửa Hiệu Ứng Nhẹ (`Gate 10a — Floor`):** Cấm dùng `transition: all`; chỉ chuyển động trên `transform` và `opacity` kèm hỗ trợ `prefers-reduced-motion: reduce`.
10. **Cổng Kiểm Định Ngữ Cảnh Độc Lập (`Fresh-Context Subagent Review`):** Agent vừa viết trang bán hàng là người chấm lỗi kém nhất của chính nó. Skill 20 (`release-and-ssot-qa-gate`) bắt buộc chạy trong **một phiên subagent độc lập hoàn toàn mới**, chỉ nhận mã nguồn/ảnh chụp trang và các file `hive/ssot/` để soi lỗi khách quan từ đầu.

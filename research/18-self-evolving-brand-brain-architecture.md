# 18. Kiến Trúc "Bộ Não Chung Của Brand" Tự Học & Tự Phát Triển (`Per-Brand Isolated & Self-Evolving Brain`)

Tài liệu này hợp nhất toàn bộ các mảnh ghép bộ nhớ trước đó (`8 file SSOT` từ Ebook, `brand_context.json` từ Slide Dev `ALL1`, `voc.json` + `Taste-Loop` + cơ chế đa thương hiệu `brands/<slug>/` từ `boring-marketing-skills`, và `Retro 1/5` từ `mattpocock/skills`) thành **kiến trúc `Mỗi Brand Một Thư Mục Bộ Não Độc Lập` (`workspace/brands/<brand-slug>/`)** — đảm bảo không bao giờ lẫn dữ liệu giữa các sản phẩm/khách hàng, đồng thời mỗi Brand tự tích lũy trí khôn riêng qua từng chiến dịch.

---

## 1. Kiến Trúc "Mỗi Brand 1 Folder Bộ Não Riêng" (`workspace/brands/<brand-slug>/`)

Thay vì dùng chung một thư mục phẳng dễ bị ghi đè khi bạn test sản phẩm thứ 2, thứ 3 (hoặc khi một doanh nghiệp có nhiều thương hiệu con / Agency quản lý nhiều khách hàng), **mỗi Brand sở hữu một thư mục Bộ Não khép kín hoàn toàn**, trong khi toàn bộ `CAO` và `Skills` ở gốc Repo dùng chung:

```text
VanPhongAI/
├── skills/                                  # KỸ NĂNG NGHỀ NGHIỆP CHUNG (Nâng cấp 1 lần, mọi Brand cùng khôn lên)
├── workspace/                               # Vùng dữ liệu thực tế (Gitignored khỏi Repo khung)
│   └── brands/
│       ├── active.json                      # Con trỏ đang làm việc với Brand nào (VD: { "activeBrand": "serum-acne" })
│       │
│       ├── serum-acne/                      # 📁 BỘ NÃO ĐỘC LẬP CỦA BRAND 1
│       │   ├── .env                         # (Tùy chọn) Token Meta Ads / Cấu hình nhóm All1 Browser riêng của Brand 1
│       │   ├── input/                       # Tài liệu sản phẩm thô công ty giao cho Brand 1
│       │   ├── manifest.json                # Phiên bản, gói ngành (Pack #01..#04), TTL & quyền đọc/ghi
│       │   ├── ssot/                        # TẦNG 1 — SỰ THẬT CỐT LÕI CỦA RIÊNG BRAND 1 (Chủ duyệt)
│       │   │   ├── 01-business-and-usp.md
│       │   │   ├── 02-products-pricing-margins.md
│       │   │   ├── 03-icp-and-segments.md
│       │   │   ├── 04-brand-voice-and-visuals.md
│       │   │   └── 05-approved-faq-and-proof.md
│       │   ├── memory/                      # TẦNG 2 — KÝ ỨC SỐNG TỰ HỌC CỦA RIÊNG BRAND 1
│       │   │   ├── voc-bank.json            # Câu chữ thật khách của Brand 1 hay hỏi/than phiền
│       │   │   ├── winning-priors.json      # Góc Hook, định dạng, giờ đăng đã ra đơn thật cho Brand 1
│       │   │   ├── lessons-and-checks.md    # Lỗi đã bắt & checklist riêng của Brand 1
│       │   │   └── gold-samples/            # Các bài mẫu chuẩn gu bạn đã sửa duyệt cho Brand 1
│       │   ├── campaigns/                   # Lịch 30 ngày, kịch bản, ad-matrix (MA-H1..H4) & tasks của Brand 1
│       │   ├── .history/                    # Lưu lịch sử tự động theo ngày mỗi khi cập nhật SSOT
│       │   └── dist/                        # TẦNG 3 — BẢN BIÊN DỊCH XUẤT CHO HỆ SINH THÁI ALL1
│       │       ├── brand_context.json       # Chuẩn TenantBrandProfile truyền sang WorkFlow & All1 Browser
│       │       └── all1-chat-kb/            # Gói tri thức đẩy thẳng xuống huấn luyện ALL1 Chat cho Brand 1
│       │
│       └── nha-khoa-smile/                  # 📁 BỘ NÃO ĐỘC LẬP CỦA BRAND 2 (Cách ly tuyệt đối với Brand 1!)
│           ├── input/
│           ├── ssot/
│           ├── memory/
│           ├── campaigns/
│           └── dist/
```

### 3 Lợi thế thực chiến cực lớn của cấu trúc "Mỗi Brand 1 Folder Bộ Não":
1. **Cách ly tuyệt đối (`Zero Cross-Brand Leakage`):** Khi `activeBrand = "serum-acne"`, khóa cứng đường dẫn chỉ cho phép các Agent đọc/ghi bên trong `workspace/brands/serum-acne/` — không bao giờ rò rỉ bảng giá, giọng văn hay số liệu Ads từ Brand này sang Brand khác.
2. **Test nhiều sản phẩm song song không cần xóa cài lại:** Hôm nay công ty giao Sản phẩm A, tuần sau giao thêm Sản phẩm B — bạn chỉ cần tạo `brands/san-pham-b/`, giữ nguyên 100% trí nhớ đã dày công huấn luyện của Sản phẩm A. Gõ 1 lệnh chuyển Brand là cả dàn AI đổi bộ não ngay tức thì.
3. **Tách bạch "Trí nhớ riêng từng Brand" và "Trình độ nghề nghiệp chung của Repo":**
   - *Tri thức riêng của Brand* (giá, màu thương hiệu, góc Hook hợp tệp mỹ phẩm, từ cấm riêng) → Nằm trong `workspace/brands/<slug>/`.
   - *Kinh nghiệm nghề nghiệp phổ quát* (cách bắt bệnh Meta Ads chuẩn hơn, công thức viết chuyển đổi mượt hơn cho mọi ngành) → Đúc lên thư mục `skills/` ở gốc Repo để tất cả các Brand cũ và mới đều mạnh lên cùng lúc!

---

## 2. Bốn Vòng Lặp "Tự Học – Tự Phát Triển" Khép Kín Của Bộ Não Brand

Một hệ thống AI chỉ thực sự gọi là **tự phát triển** khi kết quả chạy thật của tuần này tự động làm thay đổi chất lượng đầu ra của tuần sau mà người dùng không phải dạy lại từ đầu:

```mermaid
flowchart TD
    BRAIN[("BỘ NÃO CHUNG CỦA BRAND<br/>(ssot/ + memory/ -> brand_context.json)")]

    BRAIN -->|"1. Bơm ngữ cảnh & Phản xạ thắng cũ"| EXEC["Thực thi Tầng 1, 2, 3, 4<br/>(Viết Content -> WorkFlow -> All1 Browser / Meta Ads -> ALL1 Chat)"]

    EXEC --> L1["Vòng học 1: Từ Tiền & Số liệu Ads thật<br/>(Agent 06 đọc CTR, Giữ chân, CPA từng ô MA-H1..H4)"]
    EXEC --> L2["Vòng học 2: Từ Tiếng nói Khách hàng thật<br/>(ALL1 Chat đổ câu hỏi mới & Lý do từ chối)"]
    EXEC --> L3["Vòng học 3: Từ Gu Sửa Bài của Chủ<br/>(Bạn sửa tay kịch bản / Chấm chéo trả bài)"]
    EXEC --> L4["Vòng học 4: Tự Kiểm Toán & Dọn Rác Định Kỳ<br/>(CAO chạy Retro 1/5 + Quét mâu thuẫn SSOT)"]

    L1 -->|"Cập nhật winning-priors.json<br/>(Góc nào thắng -> Ưu tiên nhân bản; Góc nào chết -> Cấm lặp lại)"| BRAIN
    L2 -->|"Làm giàu voc-bank.json + Đề xuất FAQ mới<br/>(Chờ Chủ gật đầu -> Nạp ngược xuống ALL1 Chat)"| BRAIN
    L3 -->|"Lưu gold-samples/ + checks.md<br/>(Lỗi lặp lần 3 -> Skill Factory đúc bản nâng cấp đấu A/B)"| BRAIN
    L4 -->|"Đánh dấu [ĐÃ THAY THẾ], nén ký ức cũ<br/>& Biến lỗi cơ học thành Script chặn tự động"| BRAIN
```

### Chi tiết cơ chế vận hành của 4 vòng tự tiến hóa:

1. **Vòng học 1 — Tự khôn lên từ Số liệu Quảng cáo & Bài đăng thật (`Performance Priors Loop`):**
   - Sau mỗi chu kỳ chạy trên `All1 Browser` và tài khoản `Meta Ads` thật, `Agent 06` đối chiếu kết quả về từng mã ô `MA-H{1-4}-{A-C}` rồi ghi kết luận có định lượng vào `memory/winning-priors.json` (ví dụ: *"`[2026-11-30]` Với Brand này, Hook nhóm `Contrarian` mở đầu bằng con số chi phí đạt `Unique Outbound CTR = 3.8%` cao gấp `2.4x` nhóm `Question` (`n = 6 mẫu`, nguồn: `Meta Ads`)"*).
   - Ở đợt lập `Content Matrix` kế tiếp, `Agent 03` bắt buộc đọc `winning-priors.json` trước tiên: tự động dành **70% công suất khai thác sâu các quy luật đã thắng tiền thật của Brand**, 30% thử nghiệm góc mới — đồng thời **tự động loại bỏ các góc tiếp cận đã bị chứng minh là thất bại** để không đốt lại tiền quảng cáo lần hai!

2. **Vòng học 2 — Tự làm giàu Vốn từ Khách hàng & Kịch bản Sale (`VoC & FAQ Compounding Loop`):**
   - Dữ liệu câu hỏi khách hàng chưa trả lời được trên `ALL1 Chat` + bình luận mới dưới bài viết của đối thủ (`Agent 02`) liên tục được trích xuất vào `memory/voc-bank.json` theo mã chuẩn `VOC-P.. / VOC-O.. / VOC-S..`.
   - `CAO` gom các câu hỏi mới xuất hiện nhiều nhất thành bản nháp bổ sung `05-approved-faq-and-proof.md`. Ngay khi bạn bấm **Duyệt**, `brain-compiler` tự động xuất lại `brand_context.json` và gói `all1-chat-kb/` để AI Sale trên `ALL1 Chat` trả lời trơn tru từ ngày hôm sau.

3. **Vòng học 3 — Học Gu Của Chủ & Tự Đúc Nâng Cấp Skill (`Taste-Loop & A/B Skill Evolution`):**
   - **Học ngay sau 1 lần bạn sửa bài (`Taste-Loop`):** Khi bạn chỉnh sửa trực tiếp câu chữ một kịch bản cho hợp ý hơn, hệ thống tự cất bản đó vào `memory/gold-samples/<skill>/` và trích ra `1–3 câu kiểm tra Có/Không` vào `lessons-and-checks.md` để mọi bài sau tự soi vào đó trước khi nộp.
   - **Tự rèn lại Skill khi lặp lỗi 3 lần (`Rule of 3 + A/B Arena`):** Khi một dạng lỗi phán đoán xuất hiện đủ 3 lần trong `lessons-and-checks.md`, `CAO` tự kích hoạt `Skill Factory`: tạo bản nháp nâng cấp của Skill đó, cho **thi đấu mù A/B** với bản Skill hiện tại trên cùng một đề bài thực tế của Brand — bản mới thắng điểm rõ rệt mới trình bạn duyệt thay thế!

4. **Vòng học 4 — Vệ sinh Trí nhớ, Chống Phình Token & Chống "Tự Học Sai" (`Safe Evolution Guardrails`):**
   - **Cổng an toàn sống còn (Chống AI tự học bậy / Poisoning):** AI được tự động ghi nhận vào tầng `memory/` (`voc-bank`, `winning-priors` có gắn nguồn số liệu thật), nhưng **mọi thay đổi chạm vào tầng `ssot/` (giá bán, chính sách bảo hành, cam kết thương hiệu) hoặc thay đổi file `SKILL.md` đều bắt buộc qua cổng `Chờ Bạn Duyệt`**. Nhờ vậy Bộ Não tự lớn lên mỗi ngày mà không bao giờ tự ý "sáng tác" lệch chuẩn công ty!
   - **Lịch sử không mất gốc & Chống mâu thuẫn (`Brain Lint`):** Khi đổi chính sách mới (ví dụ đổi giá khuyến mãi tháng 12), bản cũ tự lưu vào `.history/`, dòng quyết định cũ gắn nhãn `[ĐÃ THAY THẾ ngày YYYY-MM-DD]` (để AI hiểu lý do đổi chứ không đề xuất quay lại giá cũ), đồng thời trình quét `Brain Lint` hàng tuần tự kiểm tra xem còn file FAQ nào sót giá cũ không để báo sửa đồng bộ.

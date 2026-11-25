# 18. Kiến Trúc "Bộ Não Chung Của Brand" Tự Học & Tự Phát Triển (`Self-Evolving Brand Brain`)

Tài liệu này hợp nhất toàn bộ các mảnh ghép bộ nhớ trước đó (`8 file SSOT` từ Ebook, `brand_context.json` từ Slide Dev `ALL1`, `voc.json` + `Taste-Loop` từ `boring-marketing-skills`, và `Retro 1/5` + lịch sử có ngày tháng từ `mattpocock/skills`) thành **một khối kiến trúc trung tâm duy nhất: `Brand Brain` (`workspace/hive/brain/`)** — đảm bảo văn phòng AI **không đứng yên như bộ prompt tĩnh**, mà càng chạy thực chiến càng hiểu sâu thương hiệu, hiểu khách và tự nâng tỉ lệ thắng quảng cáo.

---

## 1. Giải Quyết Triệt Để Vấn Đề "Rời Rạc Giữa Hồ Sơ Chữ & JSON Hệ Thống"

Trước đây, tài liệu cho người đọc (`SSOT .md`) và dữ liệu máy đọc (`brand_context.json`) dễ bị lệch nhau. Kiến trúc mới gom về **1 nguồn gốc duy nhất trong `workspace/hive/brain/`** kèm bộ biên dịch tự động (`brain-compiler`):

```text
workspace/hive/brain/                  # BỘ NÃO CHUNG DUY NHẤT CỦA BRAND
├── manifest.json                      # Chỉ mục phiên bản, thời hạn làm mới (TTL) & ma trận quyền đọc/ghi
├── ssot/                              # TẦNG 1 — SỰ THẬT CỐT LÕI (Chỉ sửa khi Chủ duyệt, cấm AI tự bịa)
│   ├── 01-business-and-usp.md         # Định vị, cơ chế giải quyết vấn đề, điểm khác biệt độc nhất
│   ├── 02-products-pricing-margins.md # Bảng giá, biên lãi gộp, hoàn COD, chính sách bảo hành/đổi trả
│   ├── 03-icp-and-segments.md         # Phân khúc khách hàng, nỗi đau, rào cản mua & người ra quyết định
│   ├── 04-brand-voice-and-visuals.md  # Xưng hô, tông giọng theo kênh, mã màu/font, từ cấm Nghị định 38
│   └── 05-approved-faq-and-proof.md   # Câu hỏi thường gặp đã duyệt & Bằng chứng/con số thật có nguồn
├── memory/                            # TẦNG 2 — KÝ ỨC SỐNG TỰ HỌC & TÍCH LŨY MỖI NGÀY
│   ├── voc-bank.json                  # Kho câu chữ thật của khách từ ALL1 Chat & Đối thủ (VOC-P/O/S/V)
│   ├── winning-priors.json            # "Phản xạ thắng cuộc": góc Hook, định dạng, giờ đăng đã chứng minh ra đơn
│   ├── lessons-and-checks.md          # Lỗi đã bắt + các câu kiểm tra Có/Không (lặp 3 lần -> nâng cấp Skill)
│   └── gold-samples/                  # Các bài mẫu chuẩn gu đã được chính tay bạn biên tập duyệt
├── .history/                          # Tự động lưu bản cũ theo ngày YYYY-MM-DD trước mỗi lần cập nhật
└── dist/                              # TẦNG 3 — BẢN BIÊN DỊCH TỰ ĐỘNG XUẤT CHO CẢ HỆ SINH THÁI ALL1
    ├── brand_context.json             # Chuẩn TenantBrandProfile bơm tự động vào cả 8 Agents, WorkFlow & Browser
    └── all1-chat-kb/                  # Gói tri thức sạch đẩy thẳng xuống huấn luyện AI Sale trên ALL1 Chat
```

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

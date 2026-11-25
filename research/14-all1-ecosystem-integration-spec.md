# 14. Kiến Trúc Đấu Nối Hệ Sinh Thái `ALL1`: `Văn Phòng AI (Tầng 1)` ↔ `ALL1 WorkFlow (Tầng 2)` ↔ `ALL1 Chat (Tầng 4)`

> **Tài liệu tham chiếu hình ảnh gốc:** [`assets/all1-ecosystem-4-layers.jpg`](./assets/all1-ecosystem-4-layers.jpg)

Tài liệu này chốt lại **ranh giới nhiệm vụ chính** của dự án **Văn Phòng AI** khi đặt vào bức tranh tổng thể hệ sinh thái **ALL1**, đặc biệt giải quyết bài toán thực tế: **cả `ALL1 WorkFlow` và `ALL1 Chat` hiện vẫn đang trong quá trình hoàn thiện song song**, chưa khóa cứng API cuối cùng.

---

## 1. Phân Định Ranh Giới: Cái Gì `ALL1` Đã Làm vs. Nhiệm Vụ Chính Của Chúng Ta

Theo quyết định phạm vi Giai đoạn 1 (**tạm bỏ qua Tầng 3 `ALL1 Browser`**, tập trung nối **Tầng 1 ↔ Tầng 2** và **Tầng 1 ↔ Tầng 4**, đồng thời giữ tính linh hoạt theo Bộ Quiz như Ebook):

```mermaid
flowchart TD
    subgraph T1["TẦNG 1: VĂN PHÒNG AI — AI BRAIN (NHIỆM VỤ CHÍNH CỦA DỰ ÁN NÀY)"]
        CAO["Con CAO + Bộ Quiz 10 Câu<br/>(Chọn đội hình, Chia việc 1 cửa, Chấm chéo 10đ, Skill Factory)"]
        B1["Bước 1: Master Brand Bible & SSOT<br/>(Nhận diện, Chân dung KH, Bảng giá, Đóng gói Offer/Báo giá)"]
        B2["Bước 2: Nghiên cứu & Giải phẫu Đối thủ<br/>(Quét Lightpanda/Web + Đọc nỗi đau thật của khách)"]
        B3["Bước 3: Ma trận Content đa phễu & Kịch bản bán hàng<br/>(Hook-Story-Offer, Bài đa kênh, Sales Page 9 khối)"]
        FIN["Phân tích Hiệu quả Ads & Kế toán Đối soát ROI<br/>(Đo giữ chân, Cắt lỗ TCPL, Đối soát tiền thật về)"]
        CAO --> B1 --> B2 --> B3
        CAO --> FIN
    end

    subgraph ADAPTER["LỚP CỔNG CHUYỂN ĐỔI (ADAPTER 2 CHẾ ĐỘ: FILE HÔM NAY -> API NGÀY MAI)"]
        AW["Adapter ALL1 WorkFlow<br/>(hive/exports/workflow/)"]
        AC["Adapter ALL1 Chat 2 Chiều<br/>(hive/exports/chat-kb/ & hive/imports/chat-logs/)"]
    end

    subgraph T2["TẦNG 2: ALL1 WORKFLOW (Đang hoàn thiện)"]
        WF["Bước 4: Nhà máy sản xuất Hình ảnh & Video hàng loạt"]
    end

    subgraph T4["TẦNG 4: ALL1 CHAT (Đang hoàn thiện)"]
        CHAT["Bước 7: Hợp nhất hội thoại (Zalo, Zalo OA, FB, Web)<br/>& AI CSKH chốt đơn 24/7"]
    end

    B3 -->|"Xuất gói Kịch bản + Prompt + Mã màu Brand"| AW --> WF
    WF -.->|"Trả link file Video/Ảnh để QA nghiệm thu"| AW

    B1 -->|"1. Nạp Brand Knowledge Base + FAQ + 8 Xử lý từ chối"| AC --> CHAT
    CHAT -.->|"2. Đổ ngược câu hỏi thật, lý do từ chối & đơn hàng"| AC
    AC -.->|"Tối ưu lại Content, Ads, FAQ & Đối soát"| B2
    AC -.-> FIN
```

### Nhờ có `ALL1 WorkFlow` và `ALL1 Chat`, Văn Phòng AI của chúng ta KHÔNG tốn công làm trùng 2 việc nặng nề sau:
1. **Không tự xây lò render video/cắt ghép FFmpeg phức tạp:** Văn Phòng AI chỉ lo phần **"Não Sáng Tạo & Kiểm Chuẩn"** — xuất ra bản đặc tả phân cảnh chuẩn chỉnh (Hook, lời đọc từng giây, prompt tạo hình đồng nhất phong cách, mã màu/font từ `Master Brand Bible`) đẩy sang cho `ALL1 WorkFlow` chạy hàng loạt.
2. **Không tự xây phần mềm gom tin nhắn Zalo/Zalo OA/FB hay trực webhook chat:** `ALL1 Chat` đã gánh toàn bộ hạ tầng nhận/gửi tin đa kênh. Văn Phòng AI đóng vai **"Giám Đốc Đào Tạo & Kiểm Toán cho AI Sale trên ALL1 Chat"**:
   - **Chiều đi (`Tầng 1 → Tầng 4`):** Biên soạn và cập nhật `Master Brand Bible`, `Bảng giá`, `FAQ đã duyệt`, `Kịch bản xử lý 8 câu từ chối`, `5 còi báo động chuyển người thật` và `Chuỗi chăm sóc sau mua 0–2–7` thành bộ tài liệu chuẩn sạch để nạp cho con AI trên `ALL1 Chat`.
   - **Chiều về (`Tầng 4 → Tầng 1`):** Nhận dữ liệu câu hỏi thật khách hay hỏi, những câu AI Sale chưa trả lời được, và lý do khách từ chối mua từ `ALL1 Chat` để: (a) bổ sung vào `FAQ đã duyệt`, và (b) giao cho `Nghiên cứu` + `Content` + `Ads` viết ngay video/bài quảng cáo xoáy trúng thắc mắc đó!

---

## 2. Giải Thích Dễ Hiểu: "Lớp Adapter Linh Hoạt" Là Gì Khi Cả 2 Bên `ALL1` Vẫn Đang Hoàn Thiện?

Vì cả `ALL1 WorkFlow` lẫn `ALL1 Chat` đều **đang được phát triển song song** (chưa chốt xong API cuối cùng hoặc cấu trúc dữ liệu còn thay đổi), nếu ta viết cứng lệnh gọi API vào bên trong 20 Skill của Văn Phòng AI thì mỗi lần bên kia đổi API, ta phải đi sửa lại hàng loạt Skill.

**Giải pháp "Lớp Adapter (Ổ Cắm Chuyển Đổi) 2 Chế Độ"** giải quyết cực gọn như sau:

1. **Bên trong 20 Skill của Văn Phòng AI giữ cố định 100%:** Các nhân sự AI chỉ đọc và xuất dữ liệu ra **2 thư mục giao nhận chuẩn** nằm ngay trong kho `hive/`:
   - `hive/exports/workflow-jobs/` *(Chứa gói lệnh sản xuất Video/Ảnh gửi sang Tầng 2)*
   - `hive/exports/all1-chat-kb/` *(Chứa gói Tri thức Thương hiệu & Kịch bản Sale gửi xuống Tầng 4)*
   - `hive/imports/all1-chat-insights/` *(Nơi nhận lại lịch sử câu hỏi thật của khách & đơn chốt từ Tầng 4)*
2. **Ở ngay cửa ra vào, ta đặt đúng 2 file "Ổ cắm chuyển đổi" nhỏ gọn (`adapters/workflow-bridge.ts` & `adapters/chat-bridge.ts`) có công tắc bật/tắt 2 chế độ:**
   - **Giai đoạn hiện tại (`MODE = file` — Chạy được ngay hôm nay, không phải chờ ai):**
     - Văn Phòng AI xuất ra file `.md` (tài liệu huấn luyện AI Sale dễ đọc) và file `.json` / `.csv` (kịch bản phân cảnh video). Bạn có thể cầm thẳng file đó upload vào bản thử nghiệm của `ALL1 Chat` / `ALL1 WorkFlow`, hoặc xuất file câu hỏi khách hàng từ `ALL1 Chat` thả vào thư mục `imports/` là Văn Phòng AI đọc hiểu ngay!
   - **Khi `ALL1 WorkFlow` và `ALL1 Chat` hoàn thiện xong API (`MODE = api`):**
     - Chỉ cần điền đường dẫn API + Token vào file `.env` và map trường dữ liệu trong đúng 2 file `bridge.ts` (~50 dòng code). Khi `CAO` duyệt xong kịch bản hoặc cập nhật bảng giá mới, hệ thống tự động bắn thẳng sang `ALL1 WorkFlow` để dựng video và tự động đồng bộ tri thức mới xuống `ALL1 Chat` trong 1 giây — **mà không phải sửa bất kỳ dòng nào trong bộ 20 Skill!**
3. **Lợi thế chủ động cho bạn:** Bằng cách chốt trước mẫu dữ liệu đầu ra của Văn Phòng AI ở Mục 3 dưới đây, bạn có thể **đưa luôn mẫu JSON này cho đội code `ALL1 WorkFlow` và `ALL1 Chat`** để họ làm cổng nhận khớp theo chuẩn của bạn ngay từ đầu!

---

## 3. Hợp Đồng Dữ Liệu Đề Xuất Giữa `Văn Phòng AI` Và 2 Nền Tảng `ALL1`

### 3.1. Gói Lệnh Sản Xuất Gửi Sang `ALL1 WorkFlow` (`workflow-job.json`)
```json
{
  "job_id": "wf_20261125_001",
  "campaign_goal_id": "goal_012",
  "format": "vertical_video_9_16",
  "brand_tokens": {
    "primary_hex": "#111827",
    "accent_hex": "#F59E0B",
    "font_heading": "Be Vietnam Pro Bold",
    "voice_profile_id": "vn_female_warm_01",
    "handle_watermark": "@ten_thuong_hieu"
  },
  "hook_variants": [
    "90% chủ shop mất khách lúc 11h đêm chỉ vì chậm trả lời 5 phút...",
    "Đừng thuê thêm nhân viên trực page trước khi kiểm tra con số này..."
  ],
  "scenes": [
    {
      "scene_index": 1,
      "time_range_sec": [0, 3],
      "spoken_text": "Chín mươi phần trăm chủ shop mất khách lúc mười một giờ đêm.",
      "on_screen_title": "Mất khách vì chậm 5 phút?",
      "visual_prompt": "Minimal flat illustration dark background, glowing smartphone with unread messages, brand accent #F59E0B, no real human face, no third-party logos"
    }
  ],
  "qa_requirements": {
    "duration_sec_range": [45, 60],
    "safe_zone_bottom_px": 320,
    "safe_zone_right_px": 140
  }
}
```

### 3.2. Gói Tri Thức Huấn Luyện Nạp Xuống `ALL1 Chat` (`hive/exports/all1-chat-kb/`)
Xuất đồng thời bản `.md` (để nạp RAG / Vector Knowledge Base của `ALL1 Chat`) và `manifest.json`:
1. `01-master-brand-and-tone.md`: Cách xưng hô, giọng điệu thương hiệu, **5 nguyên tắc vàng khi nhắn tin** (tối đa 3 câu/tin, mỗi tin hỏi 1 câu, không hứa lố, danh sách từ cấm pháp lý Việt Nam).
2. `02-products-pricing-and-offers.md`: Bảng giá chính xác từng chữ từ `SSOT`, quyền lợi trong gói / ngoài gói, link thanh toán hoặc cú pháp tạo đơn.
3. `03-approved-faq.md`: Toàn bộ câu hỏi thường gặp đã được Chủ doanh nghiệp duyệt xanh.
4. `04-objection-and-escalation-rules.md`: Bảng **8 tình huống từ chối phổ biến** (kèm câu trả lời cô lập rào cản) + **5 Còi Báo Động Bắt Buộc Chuyển Người Thật** (khiếu nại bức xúc, đã chuyển khoản chưa nổi đơn, đòi giảm giá ngoài khung, hỏi pháp lý/hóa đơn sâu, câu hỏi ngoài tài liệu).
5. `05-post-purchase-care-0-2-7.md`: Mẫu tin xác nhận Ngày 0, hỏi thăm giờ thứ 42–44 (trong cửa sổ 48h Zalo OA) và kịch bản Ngày 7.

### 3.3. Gói Phản Hồi Đổ Ngược Từ `ALL1 Chat` Về `Văn Phòng AI` (`chat-feedback-batch.json`)
```json
{
  "period": "2026-11-18_to_2026-11-25",
  "total_conversations": 340,
  "closed_orders_count": 48,
  "unanswered_or_escalated_questions": [
    {
      "verbatim_customer_text": "Bên mình có xuất hóa đơn đỏ VAT cho công ty không em?",
      "channel": "zalo_oa",
      "frequency": 14
    }
  ],
  "top_lost_objections": [
    {
      "objection_theme": "Sợ nhân viên lớn tuổi không biết bấm dùng",
      "verbatim_samples": [
        "Chị thích lắm mà sợ mấy bạn kho bên chị lớn tuổi không biết xài"
      ],
      "count": 19
    }
  ]
}
```
*(Ngay khi gói này đổ về, Văn Phòng AI tự động chạy 2 luồng: `Skill 13` soạn nháp câu trả lời VAT trình Chủ duyệt để nạp ngược lại cho `ALL1 Chat`; còn `Skill 06` & `Skill 08` biến nỗi sợ "nhân viên lớn tuổi không biết xài" thành kịch bản video mới gửi sang `ALL1 WorkFlow`!)*

---

## 4. Tinh Chỉnh Vai Trò Trong Bộ 20 Skill Để Khớp Khít 100% Với `ALL1`

Số lượng **8 vai (`CAO` + 7 AI chuyên môn) và 20 Skill** trong [10-master-20-skills-specification.md](./10-master-20-skills-specification.md) vẫn giữ nguyên tính gọn nhẹ, nhưng **2 vai ở điểm chạm với `ALL1`** được định vị sắc nét hơn hẳn (không tốn công làm việc hạ tầng nữa):

| Nhân sự AI trong Văn Phòng AI | Vai trò cũ (nếu làm lẻ một mình) | Vai trò MỚI khi ghép vào Hệ sinh thái `ALL1` |
| :--- | :--- | :--- |
| **`CAO` (`Skills 01–05`)** | Điều phối nội bộ | **Tổng chỉ huy Tầng 1 (`AI Brain`):** Chạy Quiz doanh nghiệp → Khởi tạo **`Master Brand Bible` (Bước 1)** → Điều phối chuỗi việc và kiểm soát cổng đồng bộ sang `ALL1 WorkFlow` & `ALL1 Chat`. |
| **`market_researcher` (`Skills 06–07`)** | Quét web/group thủ công | **Bước 2 trên sơ đồ:** Giải phẫu đối thủ tự động bằng `Lightpanda` + **ăn trực tiếp dữ liệu câu hỏi thật của khách từ `ALL1 Chat` đổ về** để tìm khoảng trống thị trường. |
| **`content_writer` (`Skills 08–09`)** & **`conversion_copywriter` (`Skills 10–12`)** | Viết bài rời rạc | **Bước 3 trên sơ đồ:** Thiết kế **Ma trận Content đa phễu**, kịch bản `Hook–Story–Offer`, đóng gói Offer/Báo giá B2B và viết **Sales Page 9 khối** (bật/tắt linh hoạt theo kết quả Quiz của từng doanh nghiệp). |
| **`creative_designer` (`Skills 15–16`)** | Phải tự lo dựng video CapCut/FFmpeg trên máy | **Kiến trúc sư Nhận diện & Đầu vào cho `ALL1 WorkFlow`:** Khóa `Master Brand Visual` + đóng gói kịch bản thành `workflow-job.json` chuẩn mực đẩy sang Tầng 2 sản xuất hàng loạt, sau đó chấm QA thành phẩm. |
| **`inbound_closer` (`Skills 13–14`)** | Phải tự ngồi trả lời từng tin nhắn lẻ | **Huấn luyện viên & Kiểm toán viên cho `ALL1 Chat`:** Đóng gói & cập nhật `Brand Knowledge Base + FAQ + 8 Xử lý từ chối` nạp xuống Tầng 4; đồng thời phân tích log chat từ Tầng 4 trả về để vá lỗ hổng chốt sale. |
| **`ads_and_finance` (`Skills 17–18`)** & **`tech_and_qa` (`Skills 19–20`)** | Đọc số Ads, lắp trang bán & đối soát | Giữ trọn kỷ luật cắt lỗ/nhân bản Ads chính thống, lắp Sales Page/SePay (khi doanh nghiệp dùng luồng Web bên cạnh `ALL1 Chat`), đối soát **tiền thật về tài khoản** và kiểm định chống văn mẫu AI trước khi xuất bản. |

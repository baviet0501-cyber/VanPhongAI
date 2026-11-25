# VanPhongAI — Hệ Điều Hành Văn Phòng AI & Hệ Sinh Thái ALL1 (Tầng 1 & Tầng 3)

Bộ mã nguồn trung tâm (**AI Office-in-a-Box**) đóng vai trò **Bộ Não Chiến Lược & Điều Phối Đa Agent (`Tầng 1 — AI Brain`)** kết hợp **Phân Phối Đa Kênh & Tối Ưu Quảng Cáo (`Tầng 3 — Multi-Channel & Ads Performance`)**, đấu nối trực tiếp với **`ALL1 WorkFlow` (Tầng 2)** và **`ALL1 Chat` (Tầng 4)**.

---

## Trạng Thái Dự Án Hiện Tại

- **Giai đoạn 0 — Nghiên cứu & Chốt Kiến trúc Kỹ thuật (`Hoàn tất`):**
  Toàn bộ **19 tài liệu nghiên cứu chuyên sâu**, bản thiết kế kỹ thuật đã khóa, 12 mô hình phễu bán hàng (`Bowtie / 5A / See-Think-Do-Care / ACCA / RARRA`), công thức định lượng, đặc tả Skills chuẩn 4 file, giải phẫu `All1 Browser MCP` và kịch bản quét dữ liệu bằng `Lightpanda` được lưu trữ đầy đủ tại **[`research/README.md`](./research/README.md)**.
- **Giai đoạn 1 — Xây dựng Lõi Văn Phòng AI, Đa Bộ Não Thương Hiệu & Bộ Skill Tầng 1 + Tầng 3 (`Chuẩn bị triển khai`):**
  - **Con `CAO` + Luồng Onboarding tự chọn Phễu (< 5 phút chạm "Aha Moment"):** Tự quét khảo sát thương hiệu (`Auto-Recon`) → Khớp **Ma trận 5 Gói Ngành & Mô Hình Phễu (`PACK #01..#05` hoặc lai ghép)** → Hỏi bù `Delta Quiz` 3–5 câu → Xuất `brand_context.json` chuẩn mực.
  - **Tầng 1 (`AI Brain` — Agents 01, 02, 03):** `Brand Architect`, `Competitor Spy`, `Content Matrix` (12 mô hình phễu tâm lý & kênh số, 18 chiến thuật Hook + nhân bản 5 mở đầu, bộ lọc chống văn mẫu AI, xuất kép `JSON + CSV` sang `ALL1 WorkFlow` và gói tri thức Hình Nơ `all1-chat-kb/` sang `ALL1 Chat`).
  - **Tầng 3 (`Phân phối & Ads` — Agents 05, 06):** Điều khiển trình duyệt chính chủ qua **`All1 Browser MCP` (`127.0.0.1:47860/mcp`) / Claude / Antigravity / `Chrome DevTools MCP`**, quản trị hệ thống đa Fanpage chuyên đề không trùng lặp, bình luận đầu tiên chính chủ giải quyết bước `ASK` (`5A Kotler`), và kết nối **Meta Ads thật** (`Read-Only API + CSV` + tạo nháp `PAUSED`) xuất `ad_diagnostics.json`.
  - **Mỗi Brand Một Folder Bộ Não Độc Lập & Tự Học (`workspace/brands/<slug>/`):** Cách ly tuyệt đối từng sản phẩm/khách hàng (`input/`, `ssot/`, `memory/`, `campaigns/`, `dist/`), tự động khôn lên qua 4 vòng lặp học từ số liệu Ads thật, câu hỏi khách trên `ALL1 Chat` và gu sửa bài của chủ mà không làm bẩn khung mã nguồn chung.
- **Giai đoạn 2 — Không gian Văn Phòng Robot Công Nghệ Cao 3D (`Three.js`):** Tạm để dành sau khi hoàn thiện và thử lửa thực chiến Giai đoạn 1 (bản mẫu nghiên cứu lưu tại [`research/prototypes-3d/`](./research/prototypes-3d/)).

---

## Tài Liệu Trọng Tâm Nên Đọc Trước

1. **[Mục lục toàn bộ 19 chuyên đề nghiên cứu](./research/README.md)**
2. **[Đồng bộ Slide Dev V2 (`12 Slides`): 4 Nhóm Mô Hình Phễu, Sơ Đồ Hình Nơ & Ma Trận 5 Ngành (`19-funnel-models-and-bowtie-v2-alignment.md`)](./research/19-funnel-models-and-bowtie-v2-alignment.md)**
3. **[Kiến trúc "Mỗi Brand Một Folder Bộ Não Riêng" Tự Học & Tự Phát Triển (`18-self-evolving-brand-brain-architecture.md`)](./research/18-self-evolving-brand-brain-architecture.md)**
4. **[Giải phẫu mã nguồn `All1 Browser` (`profiledeck-pure-rust`) & Đấu nối Kịch bản Đăng bài (`17-all1-browser-native-mcp-and-post-integration.md`)](./research/17-all1-browser-native-mcp-and-post-integration.md)**
5. **[Đồng bộ chuẩn bàn giao Dev ALL1 — Trọng tâm Tầng 1 & Tầng 3 (`15-all1-dev-handover-alignment-t1-t3.md`)](./research/15-all1-dev-handover-alignment-t1-t3.md)**
6. **[Chưng cất 3 Repo Slide 08 & Giao thức Trình duyệt Hợp pháp (`16-slide08-repos-deep-dive-and-browser-ops.md`)](./research/16-slide08-repos-deep-dive-and-browser-ops.md)**
7. **[Bộ Quiz Đa Chiều 5 Trục & Tự Đọc Thư Mục (`04-b2b-diagnostic-quiz-engine.md`)](./research/04-b2b-diagnostic-quiz-engine.md)**
8. **[Đặc tả chi tiết Bộ 20 Skill Chính (`10-master-20-skills-specification.md`)](./research/10-master-20-skills-specification.md)**

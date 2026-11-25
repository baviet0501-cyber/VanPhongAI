# VanPhongAI — Hệ Điều Hành Văn Phòng AI & Hệ Sinh Thái ALL1 (Tầng 1 & Tầng 3)

Bộ mã nguồn trung tâm (**AI Office-in-a-Box**) đóng vai trò **Bộ Não Chiến Lược & Điều Phối Đa Agent (`Tầng 1 — AI Brain`)** kết hợp **Phân Phối Đa Kênh & Tối Ưu Quảng Cáo (`Tầng 3 — Multi-Channel & Ads Performance`)**, đấu nối trực tiếp với **`ALL1 WorkFlow` (Tầng 2)** và **`ALL1 Chat` (Tầng 4)**.

---

## Trạng Thái Dự Án Hiện Tại

- **Giai đoạn 0 — Nghiên cứu & Chốt Kiến trúc Kỹ thuật (`Hoàn tất`):**
  Toàn bộ **16 tài liệu nghiên cứu chuyên sâu**, bản thiết kế kỹ thuật đã khóa, công thức định lượng, đặc tả 20+ Skills, chuẩn JSON Schema bàn giao Dev và kịch bản quét dữ liệu bằng `Lightpanda` được lưu trữ đầy đủ tại **[`research/README.md`](./research/README.md)**.
- **Giai đoạn 1 — Xây dựng Lõi Văn Phòng AI, Bộ Quiz Đa Chiều & Bộ Skill Tầng 1 + Tầng 3 (`Chuẩn bị triển khai`):**
  - **Con `CAO` + Luồng Onboarding thông minh:** Tự quét khảo sát thương hiệu (`Auto-Recon`) → Khớp **4 Gói Ngành Thương Mại (`Industry Skill Packs`)** hoặc lai ghép → Hỏi bù `Delta Quiz` 3–5 câu → Xuất `brand_context.json` chuẩn mực.
  - **Tầng 1 (`AI Brain` — Agents 01, 02, 03):** `Brand Architect`, `Competitor Spy`, `Content Matrix` (18 chiến thuật Hook, lịch đa phễu 40/35/25, bộ lọc chống văn mẫu AI, xuất `storyboard_batch.json` sang `ALL1 WorkFlow` và bộ tri thức sang `ALL1 Chat`).
  - **Tầng 3 (`Phân phối & Ads` — Agents 05, 06):** Điều khiển trình duyệt hợp pháp trên kênh chính chủ (Claude / Antigravity / `Chrome DevTools MCP` / `ALL1 Browser`), quản trị nội dung đa trang không trùng lặp, kỹ thuật `Link-in-reply`, và kết nối **Meta Ads thật** (`Read-Only API + CSV` + tạo nháp `PAUSED`) xuất `ad_diagnostics.json`.
  - **Cô lập dữ liệu kiểm thử (`workspace/`):** Cho phép thả bất kỳ bộ tài liệu sản phẩm nào vào `workspace/input/` để chạy thử nghiệm thực chiến mà không làm bẩn khung mã nguồn chung của Repo.
- **Giai đoạn 2 — Không gian Văn Phòng Robot Công Nghệ Cao 3D (`Three.js`):** Tạm để dành sau khi hoàn thiện và thử lửa thực chiến Giai đoạn 1 (bản mẫu nghiên cứu lưu tại [`research/prototypes-3d/`](./research/prototypes-3d/)).

---

## Tài Liệu Trọng Tâm Nên Đọc Trước

1. **[Mục lục toàn bộ 16 chuyên đề nghiên cứu](./research/README.md)**
2. **[Bản thiết kế tổng thể V1 đã chốt (`08-locked-v1-design-spec.md`)](./research/08-locked-v1-design-spec.md)**
3. **[Đồng bộ chuẩn bàn giao Dev ALL1 — Trọng tâm Tầng 1 & Tầng 3 (`15-all1-dev-handover-alignment-t1-t3.md`)](./research/15-all1-dev-handover-alignment-t1-t3.md)**
4. **[Chưng cất 3 Repo Slide 08 & Giao thức Trình duyệt Hợp pháp (`16-slide08-repos-deep-dive-and-browser-ops.md`)](./research/16-slide08-repos-deep-dive-and-browser-ops.md)**
5. **[Giải phẫu mã nguồn `All1 Browser` (`profiledeck-pure-rust`) & Đấu nối Kịch bản Đăng bài (`17-all1-browser-native-mcp-and-post-integration.md`)](./research/17-all1-browser-native-mcp-and-post-integration.md)**
6. **[Kiến trúc "Bộ Não Chung Của Brand" Tự Học & Tự Phát Triển (`18-self-evolving-brand-brain-architecture.md`)](./research/18-self-evolving-brand-brain-architecture.md)**
7. **[Bộ Quiz Đa Chiều 5 Trục & Tự Đọc Thư Mục (`04-b2b-diagnostic-quiz-engine.md`)](./research/04-b2b-diagnostic-quiz-engine.md)**
8. **[Đặc tả chi tiết Bộ 20 Skill Chính (`10-master-20-skills-specification.md`)](./research/10-master-20-skills-specification.md)**

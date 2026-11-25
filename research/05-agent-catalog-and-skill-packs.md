# 05. Danh Mục Khung Nhân Sự AI (Agent Catalog) & Cơ Chế Gói Skill Chọn Lọc

Tài liệu này định nghĩa **Kho Nhân Sự Mẫu (15 Agent Archetypes chia 5 Cụm)** để phục vụ mọi loại hình doanh nghiệp sau khi làm Quiz, đồng thời thiết kế cơ chế kỹ thuật đảm bảo **mỗi AI chỉ mang đúng bộ Skill thuộc chuyên môn của nó**.

---

## 1. Kiến Trúc Gói Skill 3 Tầng Cho Mỗi Nhân Sự AI

Để vừa tận dụng sức mạnh từ hệ sinh thái công cụ sẵn có, vừa cá nhân hóa sâu cho từng doanh nghiệp mua Repo, bộ Skill của mỗi AI được lắp ghép từ **3 tầng tách biệt**:

1. **Tầng 0 — Hiến pháp Chung (`Universal Office Rules`):** Mọi AI đều phải nạp quy tắc đọc `8 file SSOT`, chống bịa (`[DỮ KIỆN]` vs `[GIẢ ĐỊNH]`), tự chấm thang 10 điểm trước khi nộp và tôn trọng 4 lằn ranh đỏ về tiền bạc/xuất bản.
2. **Tầng 1 — Gói Skill Chuyên Môn Tuyển Chọn (`Curated Role Skill Pack`):** Bộ công cụ và quy trình chuẩn của riêng nghề đó (ví dụ: AI Nghiên cứu được mở Semrush & Browser; AI Thiết kế được mở Canva & Stitch; AI Lập trình được mở TDD, Vercel, Code Review; tất cả skill của nghề khác bị **ẩn hoàn toàn**).
3. **Tầng 2 — Skill Đặc Thù Doanh Nghiệp (`Custom Company Skills`):** Các file `SKILL.md` do **CAO** tự sinh ra từ tài liệu riêng hoặc quy trình lặp lại lần thứ 3 của chính doanh nghiệp khách hàng, chỉ gắn đích danh cho nhân sự phụ trách khâu đó.

---

## 2. Danh Mục 15 Nhân Sự Chuẩn Trong Kho Của Repo (`Master Agent Catalog`)

> **Lưu ý vận hành:** Không doanh nghiệp nào bật hết 15 vị trí cùng lúc. Dựa trên kết quả Quiz (file `04`), con **CAO** chỉ kích hoạt **4–7 vị trí phù hợp nhất** cho giai đoạn đầu.

### Cụm 0: Trung Tâm Chỉ Huy (Luôn kích hoạt)
| Mã Agent | Chức danh (≤ 3 chữ cốt lõi) | Nhiệm vụ trọng tâm | Gói Skill Chọn Lọc (Chuẩn + Hệ sinh thái) |
| :--- | :--- | :--- | :--- |
| **`cao`** | **Giám đốc AI (CAO)** *(Điều phối & Tạo Skill)* | Cửa giao tiếp duy nhất với chủ; phỏng vấn lập SSOT; đọc kết quả Quiz tuyển quân; tạo & test `SKILL.md` mới; chia việc, quét kẹt, tính ROI đội. | `interview-me`, `brainstorming`, `writing-plans`, `writing-skills`, `dispatching-parallel-agents`, `run-workflow`, `automation`, `bot-roi-auditor` *(Khóa toàn bộ skill sản xuất trực tiếp)*. |

### Cụm 1: Nghiên Cứu, Thị Trường & Đóng Gói Sản Phẩm
| Mã Agent | Chức danh | Dùng cho Archetype | Gói Skill Chọn Lọc Riêng | Người Chấm Chéo Mặc Định |
| :--- | :--- | :--- | :--- | :--- |
| **`market_researcher`** | **Nghiên cứu thị trường** *(Săn nỗi đau & Đối thủ)* | Mọi mô hình (`A1`–`A5`) | `competitor-gap`, `keyword-research`, `serp-analysis`, `backlink-audit` (*Semrush*), `browser`, `search_web`, `pain-point-extractor` | `product_strategist` hoặc `proposal_strategist` |
| **`product_strategist`** | **Thiết kế sản phẩm** *(Đóng gói giải pháp/Offer)* | `A1`, `A2`, `A4`, `A5` | `brainstorming`, `offer-packaging`, `mvp-scoper`, `pricing-hypothesis` *(Chỉ đề xuất giá, cấm tự chốt giá)* | `inbound_closer` (góc khách hàng) |

### Cụm 2: Nội Dung, Chuyển Đổi & Sáng Tạo Thương Hiệu
| Mã Agent | Chức danh | Dùng cho Archetype | Gói Skill Chọn Lọc Riêng | Người Chấm Chéo Mặc Định |
| :--- | :--- | :--- | :--- | :--- |
| **`content_writer`** | **Biên kịch & Content** *(Nội dung thu hút & SEO)* | `A1`, `A2`, `A3`, `A4`, `A5` | `content-brief`, `internal-link-audit`, `schema-markup` (*Semrush*), `hook-story-offer-script`, `seo-article-writer` | `conversion_copywriter` |
| **`conversion_copywriter`** | **Viết bán hàng** *(Sales Page, Email, Ads Copy)* | `A1`, `A2`, `A5` | `sales-page-9-blocks`, `email-sequence-0-2-7`, `ad-copy-variants`, `anti-hype-verifier` | `inbound_closer` + `tech_builder` |
| **`creative_designer`** | **Thiết kế & Media** *(Nhận diện, Ảnh, Video khuôn)* | `A1`, `A2`, `A3`, `A5` | `canva-brand-check`, `canva-bulk-create`, `canva-edit-design`, `canva-design-feedback`, `canva-resize-for-social-media`, `StitchMCP`, `image-generator`, `faceless-video-template` | `social_publisher` |
| **`social_publisher`** | **Quản lý đa kênh** *(Đóng gói & Lịch đăng bài)* | `A1`, `A2`, `A5` | `multi-channel-captioner`, `content-calendar-manager`, `platform-format-checker` | `cao` |

### Cụm 3: Doanh Thu, Bán Hàng & Chăm Sóc Khách Hàng
| Mã Agent | Chức danh | Dùng cho Archetype | Gói Skill Chọn Lọc Riêng | Người Chấm Chéo Mặc Định |
| :--- | :--- | :--- | :--- | :--- |
| **`ads_analyst`** | **Phân tích quảng cáo** *(Đọc số giữ chân & CPA)* | `A1`, `A2`, `A5` | `ads-retention-24h-evaluator`, `cpa-killswitch-planner` *(Read-only 100%, cấm quyền gọi API sửa ngân sách)* | `finance_reconciler` |
| **`inbound_closer`** | **Tư vấn chốt đơn** *(Trực Inbox 2 tầng & CSKH)* | `A1`, `A2`, `A5`, `A6` | `inbox-2-tier-responder`, `objection-8-patterns`, `faq-harvester`, `escalation-detector` | `conversion_copywriter` |
| **`proposal_strategist`** | **Báo giá & Đấu thầu** *(Lập Proposal & Scope B2B)* | `A3`, `A4`, `A5` | `b2b-proposal-generator`, `sow-contract-drafter`, `case-study-matcher`, `client-discovery-prep` | `cao` + `finance_reconciler` |
| **`customer_success`** | **Chăm sóc sau mua** *(Onboarding, Giữ chân, Upsell)* | `A1`, `A3`, `A4`, `A5` | `post-purchase-journey`, `churn-signal-detector`, `client-weekly-report`, `review-request-ethical` | `inbound_closer` |

### Cụm 4: Kỹ Thuật, Tự Động Hóa & Kiểm Thử Chất Lượng
| Mã Agent | Chức danh | Dùng cho Archetype | Gói Skill Chọn Lọc Riêng | Người Chấm Chéo Mặc Định |
| :--- | :--- | :--- | :--- | :--- |
| **`tech_builder`** | **Kỹ sư hệ thống** *(Web, Thanh toán, Webhook, App)* | `A1`, `A2`, `A4` (và cài đặt cho mọi DN) | `karpathy-guidelines`, `test-driven-development`, `systematic-debugging`, `create-a-backend`, `ai-sdk`, `workflow`, `queues`, `auth`, `deployments-cicd`, `payment-webhook-integrator` | `qa_reviewer` |
| **`qa_reviewer`** | **Kiểm định kỹ thuật** *(Code Review, Bảo mật, Giao diện)* | `A4` (và kiểm thử trang bán cho `A1`, `A2`) | `code-review`, `autofix` (*CodeRabbit*), `qodo-review`, `qodo-codebase-wisdom`, `chrome-devtools`, `a11y-debugging`, `debug-optimize-lcp`, `technical-seo-audit`, `verification-before-completion` | `cao` |

### Cụm 5: Tài Chính, Đối Soát & Vận Hành Nội Bộ
| Mã Agent | Chức danh | Dùng cho Archetype | Gói Skill Chọn Lọc Riêng | Người Chấm Chéo Mặc Định |
| :--- | :--- | :--- | :--- | :--- |
| **`finance_reconciler`** | **Kế toán đối soát** *(Đơn hàng, Công nợ, Lãi lỗ)* | Mọi mô hình (`A1`–`A6`) | `real-cash-reconciliation`, `ar-ap-tracker`, `ad-spend-vs-revenue`, `bot-token-cost-ledger` | `cao` |
| **`internal_ops_sop`** | **Vận hành nội bộ** *(SOP nhân sự, Kho, Quy chuẩn)* | `A2`, `A3`, `A6` | `sop-wiki-curator`, `staff-faq-assistant`, `branch-checklist-auditor`, `vendor-order-drafter` | `cao` |

---

## 3. Thiết Kế Khuôn Mẫu Cấu Hình Cho Từng Nhân Sự (`Agent Blueprint Schema`)

Để cơ chế lọc Skill hoạt động tự động trên nhiều Engine (Antigravity, Claude Code, Codex, SDK riêng...), mỗi nhân sự trong Repo được định nghĩa bằng một thư mục gọn nhẹ:

```text
catalog/agents/market_researcher/
├── SOUL.md                  # Bản sắc, giọng điệu, ranh giới cấm (có biến {{COMPANY_NAME}}, {{CUSTOMER}})
├── RUBRIC.md                # Thang tự chấm 10 điểm riêng của vai trò này
└── manifest.json            # Cấu hình định tuyến, model, cô lập skill và quyền hạn
```

**Mẫu `manifest.json` chuẩn hóa (kết hợp tinh hoa `HireManifest` của Munder Difflin + Quy luật Quản trị Ebook):**

```json
{
  "schema": "vanphongai-b2b/agent@1",
  "id": "market_researcher",
  "display_name": "Nghiên Cứu Thị Trường & SEO",
  "three_word_scope": "Săn nỗi đau",
  "department": "growth",
  "recommended_model_tier": "search_and_long_context",
  "capabilities": ["market-research", "competitor-analysis", "keyword-gap", "customer-pain-mining"],
  "skills_policy": {
    "mode": "strict_allowlist",
    "allowed_skills": [
      "competitor-gap",
      "keyword-research",
      "serp-analysis",
      "backlink-audit",
      "pain-point-extractor"
    ],
    "custom_company_skills": []
  },
  "mcp_policy": {
    "safe_readonly": ["semrush_mcp"],
    "consent_required": []
  },
  "governance": {
    "default_autonomy_tier": 3,
    "max_allowed_autonomy_tier": 5,
    "default_peer_reviewer": "product_strategist",
    "max_review_loops": 2,
    "red_lines": [
      "Không thu thập dữ liệu định danh cá nhân trái phép",
      "Không ghi nhận định thiếu link nguồn gốc"
    ]
  }
}
```

### Cơ chế biên dịch cô lập Skill khi khởi chạy (`Skill Isolation Compiler`)
Khi CAO khởi chạy nhân sự `market_researcher`:
1. Nếu chạy trên **Claude Code CLI**: Bộ khởi chạy đối chiếu `allowed_skills` với toàn bộ thư mục skill trên máy và tự động điền toàn bộ skill còn lại vào `permissions.deny` + `skillOverrides: "off"` trong file `--settings` của riêng phiên đó (giống `agentSkills.ts` của Munder Difflin).
2. Nếu chạy trên **Antigravity Workspace / Subagent / SDK**: Bộ khởi chạy mount thư mục `.agents/skills/` của workspace con (hoặc cấu hình `AgentSkills` trong SDK) chỉ chứa symlink tới đúng danh sách `allowed_skills` + `custom_company_skills` của nhân sự đó.
3. **Kết quả:** Nhân sự `market_researcher` hoàn toàn không nhìn thấy skill sửa code, không nhìn thấy skill thiết kế Canva, không nhìn thấy skill kế toán — tiết kiệm hàng nghìn token ngữ cảnh mỗi lượt gọi và triệt tiêu 100% rủi ro gọi nhầm công cụ.

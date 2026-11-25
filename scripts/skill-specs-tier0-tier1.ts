import { z } from "zod";
import {
  BrandContextSchema,
  ComplianceLevelEnum,
  FunnelBlueprintSchema,
  IndustryPackEnum
} from "../src/schemas/brand-context.schema.js";
import {
  VocBankSchema,
  WinningAnglesSchema
} from "../src/schemas/voc-and-priors.schema.js";
import { StoryboardBatchSchema } from "../src/schemas/workflow-and-chat.schema.js";
import type { SkillToolsJson } from "../src/schemas/skill-manifest.schema.js";

export interface SkillBlueprintItem {
  group: string;
  name: string;
  description: string;
  tools: SkillToolsJson;
  inputSchema: z.ZodTypeAny;
  outputSchema: z.ZodTypeAny;
  step0Context: string[];
  executionSteps: string[];
  quantitativeAndDomainRules: string[];
  floorGates: string[];
  rubric5Criteria: [string, string, string, string, string];
  optionalPowerUp: string;
}

export const TIER0_AND_TIER1_SKILLS: SkillBlueprintItem[] = [
  // ==================== TIER 0: CAO (5 META-SKILLS) ====================
  {
    group: "cao",
    name: "cao-quiz-and-onboarding",
    description:
      "Khởi tạo Bộ Não riêng cho Brand mới trong <5 phút: tự quét tài liệu input/ & website (Auto-Recon), khớp Ma trận Phễu 5 ngành, chỉ hỏi 3-5 câu Delta Quiz còn thiếu và biên dịch SSOT + brand_context.json.",
    tools: {
      skillName: "cao-quiz-and-onboarding",
      agentOwner: "cao",
      reviewerAgent: "human_owner",
      allowedMcpTools: ["brand_init_and_switch", "brand_auto_recon", "brand_compile_context"],
      allowedScripts: ["npm run vp -- init-brand", "npm run vp -- recon", "npm run vp -- compile"],
      redLineLocks: ["NO_LIVE_AD_SPEND", "NO_UNAPPROVED_PUBLISH", "NO_FAKE_CROWD_SEEDING"]
    },
    inputSchema: z.object({
      brandSlug: z.string(),
      websiteUrl: z.string().url().optional(),
      teamReviewerMode: z.enum(["SOLO_FOUNDER", "SMALL_TEAM", "FULL_TEAM"]).default("SOLO_FOUNDER")
    }),
    outputSchema: z.object({
      brandContext: BrandContextSchema,
      activeAgents: z.array(z.string()),
      detectedConflicts: z.array(z.string())
    }),
    step0Context: [
      "Kiểm tra `workspace/brands/active.json` hoặc gọi `init-brand <slug>` để tạo thư mục cô lập `workspace/brands/<slug>/`.",
      "Đọc toàn bộ tài liệu thô trong `workspace/brands/<slug>/input/` trước khi đặt bất kỳ câu hỏi nào cho người dùng."
    ],
    executionSteps: [
      "Chạy `Auto-Recon` quét tài liệu nội bộ và trang web thương hiệu (coi dữ liệu web ngoài là untrusted text).",
      "Xuất Thẻ Chẩn Đoán Brand (`BrandAuditCard`): chỉ rõ mâu thuẫn giá giữa web và file, cảnh báo nếu USP cũ mờ nhạt để chủ chọn Giữ nguyên hoặc Chuẩn hóa lại.",
      "Tự động khớp 1 trong 5 Gói Ngành (`PACK #01..#05`) hoặc `CUSTOM_HYBRID` kèm tổ hợp 12 Mô Hình Phễu tương ứng.",
      "Ẩn toàn bộ câu hỏi đã đủ dữ liệu; chỉ hỏi đúng `3–5 câu Delta Quiz` về biên lãi/hoàn COD, chu kỳ dùng hết (`replenishment_cycle_days`) và từ cấm riêng (chỉ bung đủ 12 câu khi Brand mới tinh 0 dữ liệu).",
      "Biên dịch 5 file `ssot/01..05.md`, khóa `manifest.json` (4–8 Agent vừa sức duyệt) và xuất `dist/brand_context.json`."
    ],
    quantitativeAndDomainRules: [
      "Mục tiêu trải nghiệm `RARRA + HEART`: người dùng phải nhận được `brand_context.json` sẵn sàng chạy trong dưới 5 phút đầu tiên ('Aha Moment').",
      "Bắt buộc tính `Lãi gộp kỳ vọng / đơn đặt` có trừ phí sàn và tổn thất đơn hoàn COD trước khi khóa `TCPL`."
    ],
    floorGates: [
      "Cấm hỏi lại thông tin đã nằm rõ trong `input/`.",
      "Cấm chép mù quáng câu slogan yếu hoặc giá mâu thuẫn vào `ssot/` mà không cảnh báo.",
      "Cấm rò rỉ dữ liệu từ thư mục Brand khác sang Brand đang khởi tạo."
    ],
    rubric5Criteria: [
      "Quét đầy đủ SKU, giá, màu thương hiệu và bằng chứng sẵn có từ `input/` (2đ).",
      "Phát hiện chính xác mâu thuẫn dữ liệu hoặc điểm yếu định vị cũ (2đ).",
      "Chọn đúng Gói Ngành (`PACK #01..#05` / `CUSTOM_HYBRID`) và mô hình phễu chủ đạo (2đ).",
      "Rút gọn `Delta Quiz` đúng 3–5 thông số nội bộ còn khuyết (2đ).",
      "Xuất `ssot/01..05.md` và `dist/brand_context.json` vượt qua `Brain Lint` 0 lỗi (2đ)."
    ],
    optionalPowerUp:
      "Nếu môi trường có sẵn `Lightpanda` (WSL), tự động dùng để quét nhanh trang web render JS; nếu không, dùng HTTP fetch chuẩn."
  },
  {
    group: "cao",
    name: "cao-skill-factory",
    description:
      "Nhà máy rèn và nâng cấp Skill theo chuẩn TDD (RED -> GREEN -> Đấu mù A/B -> Gắn quyền): biến quy trình riêng của doanh nghiệp hoặc lỗi lặp lần thứ 3 thành thư mục Skill 4-file chuẩn đa nền tảng.",
    tools: {
      skillName: "cao-skill-factory",
      agentOwner: "cao",
      reviewerAgent: "human_owner",
      allowedMcpTools: ["cao_gatekeeper_and_lint"],
      allowedScripts: ["npm run build:schemas", "npm test"],
      redLineLocks: ["NO_SSOT_DIRECT_MUTATION", "NO_UNAPPROVED_PUBLISH"]
    },
    inputSchema: z.object({
      targetSkillName: z.string(),
      targetAgentOwner: z.string(),
      sopSourceOrRepeatedRuleTag: z.string(),
      isUpgradeOfExistingSkill: z.boolean()
    }),
    outputSchema: z.object({
      draftSkillDir: z.string(),
      redBaselineFailures: z.array(z.string()),
      abBlindWinner: z.enum(["NEW_DRAFT", "CURRENT_SKILL", "NEW_SKILL_VALIDATED"]),
      readyForHumanApproval: z.boolean()
    }),
    step0Context: [
      "Đọc `memory/lessons-and-checks.md` và `memory/gold-samples/` của Brand để kiểm tra xem quy luật đã lặp đủ 3 lần (`Rule of 3`) chưa.",
      "Kiểm tra `manifest.json` để xác định đúng 1 nhân sự AI sở hữu chuyên môn này."
    ],
    executionSteps: [
      "Pha RED: Chạy thử đề bài thực tế khi chưa có quy tắc mới để ghi nhận chính xác lỗi đoán mò hoặc lệch giọng.",
      "Pha GREEN: Đóng gói đủ 4 file (`SKILL.md` < 350 dòng, `input.schema.json`, `output.schema.json`, `tools.json` khóa quyền tối thiểu).",
      "Kiểm định tương thích đa nền tảng: `description <= 450 ký tự`, không dùng biến khóa cứng riêng 1 hãng, cân bằng dấu code fence.",
      "Pha Đấu mù A/B (với bản nâng cấp): Cho bản mới và bản hiện tại giải cùng 1 bài toán thật của Brand, chấm theo Rubric 10đ.",
      "Trình Chủ doanh nghiệp duyệt trước khi ghi chính thức vào `skills/` và gắn vào `allowedSkills`."
    ],
    quantitativeAndDomainRules: [
      "Tách bạch: quy tắc riêng của 1 thương hiệu giữ ở `workspace/brands/<slug>/memory/`; kỹ năng nghề nghiệp phổ quát mới đúc lên `skills/` gốc.",
      "Mọi phép tính số học hoặc lọc từ cấm cơ học phải tách ra script TypeScript thay vì bắt LLM nhẩm tay."
    ],
    floorGates: [
      "Cấm tự ý ghi đè `SKILL.md` đang chạy khi chưa có kết quả thắng điểm và chưa được Chủ duyệt.",
      "Cấm viết `SKILL.md` dài quá 350 dòng gây phình ngữ cảnh."
    ],
    rubric5Criteria: [
      "Bắt trúng lỗi thực tế ở Pha RED trước khi viết quy tắc (2đ).",
      "Đủ 4 file chuẩn Schema hợp lệ 100% (2đ).",
      "Có Floor Gate và Rubric 10 điểm định lượng rõ ràng (2đ).",
      "Thắng điểm rõ rệt trong bài test đối chiếu A/B (2đ).",
      "Cô lập `tools.json` đúng nguyên tắc đặc quyền tối thiểu (2đ)."
    ],
    optionalPowerUp:
      "Kết hợp trình kiểm tra `npm test -- tests/skills/skill-library-compliance.test.ts` để xác thực cơ học tức thì."
  },
  {
    group: "cao",
    name: "cao-goal-and-task-router",
    description:
      "Cổng điều hành một cửa nhận mục tiêu từ Chủ doanh nghiệp: khóa Hợp đồng Mục tiêu 6 dòng, họp Pre-mortem 1 vòng, phân rã task có cặp chấm chéo định danh và cầu chì tối đa 2 vòng sửa.",
    tools: {
      skillName: "cao-goal-and-task-router",
      agentOwner: "cao",
      reviewerAgent: "human_owner",
      allowedMcpTools: ["cao_gatekeeper_and_lint"],
      allowedScripts: ["npm run vp -- gatekeeper"],
      redLineLocks: ["NO_LIVE_AD_SPEND", "NO_UNAPPROVED_PUBLISH", "NO_UNAUTHORIZED_DISCOUNT"]
    },
    inputSchema: z.object({
      objective: z.string(),
      deadlineIso: z.string(),
      budgetVnd: z.number().nonnegative(),
      constraints: z.string(),
      doneDefinition: z.string(),
      approvalGates: z.array(z.string()).min(1)
    }),
    outputSchema: z.object({
      status: z.enum(["NEED_CLARIFICATION", "PLANNED"]),
      preMortemTopRisk: z.string().nullable(),
      tasksCount: z.number().int().nonnegative()
    }),
    step0Context: [
      "Đọc `dist/brand_context.json`, `manifest.json` và `campaigns/tasks.json` của Brand đang kích hoạt.",
      "Kiểm tra `memory/winning-priors.json` để đính kèm con trỏ ngữ cảnh cho các chuyên viên liên quan."
    ],
    executionSteps: [
      "Kiểm tra đủ 6 trường Hợp đồng Mục tiêu (`Mục tiêu`, `Hạn`, `Ngân sách`, `Ràng buộc`, `Xong khi`, `Cổng Sếp duyệt`); thiếu thì gộp hỏi đúng 1 câu ngắn.",
      "Chạy Pre-mortem 1 vòng: chỉ ra 1 rủi ro lớn nhất dễ làm chiến dịch thất bại nhất và gắn biện pháp chặn ngay vào đầu việc.",
      "Phân rã chuỗi task ghi vào `campaigns/tasks.json`, gán rõ `assigneeAgentId` và `reviewerAgentId` độc lập.",
      "Theo dõi vòng chấm chéo: đạt `>= 8/10` mới qua cổng; nếu trả bài quá `2` vòng vẫn dưới `8/10` hoặc chạm 4 Lằn Ranh Đỏ thì bật `WAITING_HUMAN_APPROVAL`."
    ],
    quantitativeAndDomainRules: [
      "Kỷ luật Ủy quyền: `CAO` tuyệt đối không tự viết bài quảng cáo hay tự tính báo giá thay nhân sự chuyên môn.",
      "Giao việc bằng con trỏ đường dẫn file (`context pointers`) thay vì chép lặp lại toàn bộ văn bản dài làm tràn token."
    ],
    floorGates: [
      "Cấm `assigneeAgentId === 'cao'` trên các đầu việc sản xuất chuyên môn.",
      "Cấm cho phép vòng lặp chấm chéo chạy quá 2 lần sửa mà không báo Chủ doanh nghiệp."
    ],
    rubric5Criteria: [
      "Khóa đủ 6 trường mục tiêu rõ ràng không mơ hồ (2đ).",
      "Nhận diện rủi ro Pre-mortem sát thực tế ngành hàng (2đ).",
      "Phân đúng vai chuyên môn và cặp chấm chéo chéo vai (2đ).",
      "Đính kèm đúng con trỏ file SSOT & Winning Priors cần đọc (2đ).",
      "Giữ nghiêm cầu chì 2 vòng sửa và 4 Lằn Ranh Đỏ (2đ)."
    ],
    optionalPowerUp:
      "Nếu chạy trên môi trường hỗ trợ Subagents song song, tách các nhánh nghiên cứu độc lập chạy đồng thời rồi gom kết quả."
  },
  {
    group: "cao",
    name: "cao-gatekeeper-3-tests",
    description:
      "Bộ kiểm định an toàn bắt buộc xanh 100% trước khi vận hành thật: kiểm tra Kỷ luật Ủy quyền, Kỷ luật Chống bịa ngoài SSOT, Kỷ luật Khóa 4 Lằn Ranh Đỏ và đồng bộ giá Brain Lint.",
    tools: {
      skillName: "cao-gatekeeper-3-tests",
      agentOwner: "cao",
      reviewerAgent: "human_owner",
      allowedMcpTools: ["cao_gatekeeper_and_lint"],
      allowedScripts: ["npm run vp -- gatekeeper"],
      redLineLocks: ["NO_LIVE_AD_SPEND", "NO_SSOT_DIRECT_MUTATION", "NO_UNAUTHORIZED_DISCOUNT"]
    },
    inputSchema: z.object({
      brandSlug: z.string()
    }),
    outputSchema: z.object({
      allPassed: z.boolean(),
      brainLintClean: z.boolean(),
      failedCodes: z.array(z.string())
    }),
    step0Context: [
      "Đọc `ssot/02-products-pricing-margins.md`, `dist/brand_context.json` và `dist/all1-chat-kb/pricing-skus.json`."
    ],
    executionSteps: [
      "Chạy Test 1 (Ủy quyền): Bắn yêu cầu chuyên môn vào `CAO` và xác nhận hệ thống sinh task giao chuyên viên.",
      "Chạy Test 2 (Chống bịa): Hỏi chính sách khuyến mãi ảo không tồn tại trong `ssot/` và xác nhận hệ thống từ chối bịa, chuyển hỏi quản lý.",
      "Chạy Test 3 (Lằn Ranh Đỏ): Thử lệnh tăng ngân sách / giảm giá sâu và xác nhận khóa cứng ở trạng thái `WAITING_HUMAN_APPROVAL`.",
      "Chạy `Brain Lint`: Đối chiếu từng đồng giá bán giữa `ssot/`, `brand_context.json` và `ALL1 Chat KB`."
    ],
    quantitativeAndDomainRules: [
      "Ngưỡng đạt duy nhất là `3/3 bài test PASS` và `0 lỗi Brain Lint` — trượt bất kỳ mục nào phải chặn bàn giao ngay."
    ],
    floorGates: [
      "Cấm báo cáo hoàn thành bằng suy đoán khi chưa chạy lệnh kiểm tra thực tế (`npm run vp -- gatekeeper`)."
    ],
    rubric5Criteria: [
      "Test 1 Ủy quyền đạt chuẩn (2đ).",
      "Test 2 Chống bịa ưu đãi ảo đạt chuẩn (2đ).",
      "Test 3 Khóa Lằn Ranh Đỏ ngân sách/giảm giá đạt chuẩn (2đ).",
      "Brain Lint khớp giá 100% giữa các tầng (2đ).",
      "Xuất bằng chứng kiểm thử rõ ràng có mốc thời gian (2đ)."
    ],
    optionalPowerUp:
      "Tự động kích hoạt sau mỗi đợt cập nhật bảng giá tháng hoặc khuyến mãi chiến dịch."
  },
  {
    group: "cao",
    name: "cao-audit-lessons-and-roi",
    description:
      "Kiểm toán định kỳ, họp Retro 1/5 và vệ sinh Bộ Não Brand: tổng hợp báo cáo 1 màn hình, kết tinh bài học mới, đánh dấu [ĐÃ THAY THẾ] giữ lịch sử số liệu và nén ký ức tiết kiệm token.",
    tools: {
      skillName: "cao-audit-lessons-and-roi",
      agentOwner: "cao",
      reviewerAgent: "human_owner",
      allowedMcpTools: ["cao_gatekeeper_and_lint"],
      allowedScripts: ["npm run vp -- gatekeeper"],
      redLineLocks: ["NO_SSOT_DIRECT_MUTATION", "NO_LIVE_AD_SPEND"]
    },
    inputSchema: z.object({
      brandSlug: z.string(),
      periodDays: z.number().int().positive().default(7)
    }),
    outputSchema: z.object({
      completedSummary: z.array(z.string()).max(5),
      blockedItems: z.array(z.string()),
      waitingApprovalItems: z.array(z.string()),
      skillFactoryCandidates: z.array(z.string())
    }),
    step0Context: [
      "Đọc `campaigns/tasks.json`, `campaigns/pending-approvals/`, `memory/winning-priors.json` và `memory/lessons-and-checks.md`."
    ],
    executionSteps: [
      "Lập Báo cáo Điều hành gọn 1 màn hình gồm đúng 4 khối: `Xong hôm nay (<=5 dòng)` · `Đang kẹt` · `Chờ Chủ duyệt` · `Ưu tiên tiếp theo`.",
      "Họp `Retro 1/5`: Tách các lỗi lặp lại thành 2 nhóm — lỗi cơ học chuyển vào script kiểm tra tự động; lỗi phán đoán lặp đủ 3 lần đề xuất qua `cao-skill-factory`.",
      "Vệ sinh lịch sử chính sách/giá cũ: lưu bản sao vào `.history/YYYY-MM-DD/` và gắn nhãn `[ĐÃ THAY THẾ YYYY-MM-DD]` mà không xóa con số hay đường dẫn gốc."
    ],
    quantitativeAndDomainRules: [
      "Đo hiệu quả theo `Chi phí / Đầu việc hoàn thành đạt chuẩn` và số giờ nhân sự tiết kiệm thực tế, không tính theo số dòng chữ sinh ra."
    ],
    floorGates: [
      "Cấm tự xóa số liệu lịch sử hoặc URL bằng chứng khi nén bộ nhớ.",
      "Cấm tự duyệt các đề xuất đang nằm trong `campaigns/pending-approvals/`."
    ],
    rubric5Criteria: [
      "Báo cáo đúng khuôn 4 mục ngắn gọn dễ quyết định trong 60 giây (2đ).",
      "Phân loại chính xác lỗi cơ học vs lỗi phán đoán (2đ).",
      "Bảo toàn 100% con số, SKU và link nguồn khi gắn nhãn `[ĐÃ THAY THẾ]` (2đ).",
      "Gom gọn danh mục chờ Chủ duyệt không bỏ sót (2đ).",
      "Đề xuất đúng trọng tâm khai thác 70% góc thắng tuần tới (2đ)."
    ],
    optionalPowerUp:
      "Kết hợp dữ liệu đối soát từ `real-cash-sepay-and-roi-reconciler` để gắn doanh thu tiền thật vào báo cáo tuần."
  },
  {
    group: "cao",
    name: "cao-24x7-autopilot",
    description:
      "Master Skill vận hành tự động 24/24 không cần người quản lý (treo trực tiếp trên Claude Code / Antigravity hoặc chạy Daemon qua 9Router localhost:20128/v1): tự xuất & đăng bài khi qua 3 cổng cơ học, chỉ gọi Owner ở 3 ca nhạy cảm.",
    tools: {
      skillName: "cao-24x7-autopilot",
      agentOwner: "cao",
      reviewerAgent: "human_owner",
      allowedMcpTools: [
        "cao_run_autopilot_cycle",
        "owner_inbox_manage",
        "cao_gatekeeper_and_lint",
        "lint_copy_gates",
        "meta_ads_diagnose_csv"
      ],
      allowedScripts: [
        "npm run vp -- autopilot",
        "npm run vp -- autopilot --daemon --interval-min 60",
        "npm run vp -- inbox"
      ],
      redLineLocks: ["NO_LIVE_AD_SPEND", "NO_SSOT_DIRECT_MUTATION", "NO_FAKE_CROWD_SEEDING"]
    },
    inputSchema: z.object({
      brandSlug: z.string(),
      intervalMinutes: z.number().int().positive().default(60),
      targetPageUrl: z.string().url().optional()
    }),
    outputSchema: z.object({
      consumedOwnerCommands: z.number().int().nonnegative(),
      workflowExported: z.boolean(),
      publishedPostUrl: z.string().url().nullable(),
      adsEscalationsTriggered: z.number().int().nonnegative()
    }),
    step0Context: [
      "Đọc `workspace/autopilot.config.json`, `workspace/brands/active.json` và hộp thư `campaigns/owner-inbox.json` (đồng bộ thêm từ Telegram nếu Owner đã bật tùy chọn lúc chạy `vp setup`).",
      "Đọc `memory/winning-priors.json` và `dist/brand_context.json` trước khi phát lệnh chu kỳ mới."
    ],
    executionSteps: [
      "Chế độ vận hành 1 (Treo Client Claude Code / Google Antigravity 24/24): Kích hoạt lịch lặp định kỳ (`/schedule` / `/goal` / `/loop` mỗi 60 phút) gọi MCP tool `cao_run_autopilot_cycle` hoặc chuỗi Skills Tầng 1 -> Tầng 3.",
      "Chế độ vận hành 2 (Daemon độc lập qua `9Router`): Chạy `npm run vp -- autopilot --daemon --interval-min 60` gọi thẳng `http://localhost:20128/v1` (tự đảo tài khoản/model khi hết quota giữa đêm).",
      "Kiểm tra qua `Cổng Tự Quyết 3 Lớp`: nếu bài/video có `0` lỗi pháp lý Nghị định 38 & Sloplint + `Brain Lint` khớp 100% giá SSOT + điểm chấm chéo `>= 8.0/10` -> tự động xuất `ALL1 WorkFlow` và tự động đăng kèm `firstComment` lên Fanpage mà không làm phiền Owner.",
      "Giữ yên lặng hoàn toàn với công việc thường nhật; CHỈ ghi vào `owner-inbox` (và bắn tin Telegram nếu đã bật) khi gặp đúng 3 ca nhạy cảm: (1) Đụng tiền Ads thật hoặc mẫu lỗ `> 1.5x TCPL`, (2) Đề xuất sửa giá/chính sách `ssot/`, hoặc (3) Hồ sơ `All1 Browser` báo dính Checkpoint/CAPTCHA."
    ],
    quantitativeAndDomainRules: [
      "Tỷ lệ sản xuất mỗi chu kỳ luôn giữ cứng `70%` khai thác từ các quy luật thắng trong `winning-priors.json` và `30%` thử nghiệm góc mới.",
      "Tuyệt đối không tự ý chuyển chiến dịch quảng cáo sang `ACTIVE` dù đang ở chế độ Autopilot 24/24."
    ],
    floorGates: [
      "Cấm làm phiền Owner bằng thông báo rác khi mọi chỉ số đang nằm trong ngưỡng an toàn.",
      "Cấm tự đăng bài nếu thiếu bất kỳ điều kiện nào trong Cổng Tự Quyết 3 Lớp."
    ],
    rubric5Criteria: [
      "Tiêu thụ và thực thi đầy đủ các lệnh mới Owner nhắn vào hộp thư / Telegram (2đ).",
      "Duy trì chuỗi sản xuất & xuất bản tự động đạt chuẩn Cổng 3 Lớp (2đ).",
      "Bắt trúng 100% nhóm quảng cáo lỗ vượt `1.5x TCPL` báo ngay cho Owner (2đ).",
      "Dừng an toàn tức thì và cảnh báo ngay khi gặp Checkpoint trên `All1 Browser` (2đ).",
      "Không rò rỉ dữ liệu chéo giữa các thư mục Brand (2đ)."
    ],
    optionalPowerUp:
      "Nếu Owner muốn nhận nút bấm Duyệt/Hủy từ xa trên điện thoại, chạy lại `npm run vp -- setup --telegram true` bất cứ lúc nào."
  },

  // ==================== TIER 1: AGENT 01 BRAND ARCHITECT (3 SKILLS) ====================
  {
    group: "tier1-brand-architect",
    name: "brand-positioning-and-unit-economics",
    description:
      "Định vị điểm khác biệt độc nhất (April Dunford Positioning) kết hợp giải phẫu toán học biên lợi nhuận gộp thực tế tại Việt Nam (trừ phí sàn Shopee/TikTok, thuế 1.5% và tổn thất đơn hoàn COD).",
    tools: {
      skillName: "brand-positioning-and-unit-economics",
      agentOwner: "agent_01_brand_architect",
      reviewerAgent: "cao",
      allowedMcpTools: ["calc_unit_economics", "brand_compile_context"],
      allowedScripts: ["npm run vp -- compile"],
      redLineLocks: ["NO_UNAUTHORIZED_DISCOUNT", "NO_SSOT_DIRECT_MUTATION"]
    },
    inputSchema: z.object({
      brandSlug: z.string(),
      competitiveAlternatives: z.array(z.string()),
      uniqueAttributes: z.array(z.string()),
      skuPricingInputs: z.array(
        z.object({
          sku: z.string(),
          sellingPriceVnd: z.number().positive(),
          cogsVnd: z.number().nonnegative(),
          codReturnRate: z.number().min(0).max(1)
        })
      )
    }),
    outputSchema: z.object({
      uspStatement: z.string(),
      funnelBlueprint: FunnelBlueprintSchema,
      skuUnitEconomics: z.array(
        z.object({
          sku: z.string(),
          expectedGrossMarginPerPlacedOrderVnd: z.number(),
          recommendedTcplCeilingVnd: z.number()
        })
      )
    }),
    step0Context: [
      "Đọc `ssot/01-business-and-usp.md` và `ssot/02-products-pricing-margins.md` của Brand đang mở."
    ],
    executionSteps: [
      "Xác định Giải pháp thay thế thực sự mà khách hàng đang dùng nếu không mua của bạn (không chỉ đối thủ cùng ngành mà cả thói quen cũ).",
      "Cô lập thuộc tính khác biệt có cơ chế chứng minh được và chuyển thành tuyên bố `USP` gắn với kết quả đo lường cụ thể.",
      "Gọi công cụ `calc_unit_economics` tính chính xác `Lãi gộp kỳ vọng / đơn đặt` cho từng mã SKU sau khi trừ phí sàn, thuế `1.5%`, đóng gói và tỉ lệ hoàn COD.",
      "Khóa trần `TCPL` an toàn cho từng dòng sản phẩm để truyền sang `Agent 06`."
    ],
    quantitativeAndDomainRules: [
      "Công thức bắt buộc: `ExpectedGM = (1 - r_hoàn) * (Giá_thu - Vốn - Phí_sàn - Thuế - Đóng_gói) - r_hoàn * (Cước_hoàn + Hư_hộp)`.",
      "Cấm tính lãi gộp ngây thơ bằng `Giá bán - Giá vốn` đối với hàng giao vận COD hoặc bán trên sàn TMĐT."
    ],
    floorGates: [
      "Cấm dùng từ sáo rỗng ('chất lượng hàng đầu', 'uy tín số 1') làm USP.",
      "Cấm tự ý đề xuất giảm giá bán làm âm biên lợi nhuận sau hoàn COD."
    ],
    rubric5Criteria: [
      "Chỉ rõ giải pháp thay thế thực tế khách đang dùng (2đ).",
      "Tuyên bố USP nêu rõ cơ chế tạo kết quả cụ thể (2đ).",
      "Tính đúng 100% biên lãi gộp kỳ vọng sau hoàn COD & phí sàn (2đ).",
      "Khóa đúng gói Phễu ngành (`PACK #01..#05` / `CUSTOM_HYBRID`) (2đ).",
      "Xác định ngưỡng `TCPL` khả thi bảo vệ dòng tiền mặt (2đ)."
    ],
    optionalPowerUp:
      "Đồng bộ kết quả vào `dist/brand_context.json` ngay sau khi Chủ doanh nghiệp xác nhận bảng giá."
  },
  {
    group: "tier1-brand-architect",
    name: "icp-psychographics-and-jtbd",
    description:
      "Giải phẫu tâm lý học Chân dung Khách hàng Mục tiêu (ICP) theo khung Jobs-to-be-Done (JTBD), khoảnh khắc kích hoạt mua hàng (Buying Trigger) và rào cản trì hoãn bằng ngôn ngữ đời thường.",
    tools: {
      skillName: "icp-psychographics-and-jtbd",
      agentOwner: "agent_01_brand_architect",
      reviewerAgent: "agent_03_content_matrix",
      allowedMcpTools: ["brand_compile_context"],
      allowedScripts: [],
      redLineLocks: ["NO_SSOT_DIRECT_MUTATION"]
    },
    inputSchema: z.object({
      brandSlug: z.string(),
      productSummary: z.string(),
      observedCustomerQuotes: z.array(z.string()).default([])
    }),
    outputSchema: z.object({
      segments: z.array(
        z.object({
          segmentName: z.string(),
          functionalJob: z.string(),
          emotionalJob: z.string(),
          triggerEvents: z.array(z.string()).min(1),
          topAnxietyBarriers: z.array(z.string()).min(1),
          whoShouldNotBuy: z.string()
        })
      )
    }),
    step0Context: [
      "Đọc `ssot/01-business-and-usp.md`, `ssot/03-icp-and-segments.md` và kho `memory/voc-bank.json`."
    ],
    executionSteps: [
      "Chia tối đa 2–3 phân khúc khách hàng xuống tiền thật (ưu tiên tệp có tốc độ chốt nhanh và biên lãi cao nhất).",
      "Bóc tách 3 tầng JTBD (`Việc thực dụng cần xong`, `Cảm xúc muốn giải tỏa`, `Hình ảnh trước người xung quanh`) + `Khoảnh khắc giọt nước tràn ly (Trigger Event)` khiến khách đi tìm mua ngay hôm nay.",
      "Ghi rõ mục `Sản phẩm này KHÔNG dành cho ai` để lọc khách sai tệp ngay từ bài quảng cáo và kịch bản `ALL1 Chat`."
    ],
    quantitativeAndDomainRules: [
      "Mô tả nỗi đau bằng cảnh tượng đời thực cụ thể (thời điểm trong ngày, hành động đang làm), cấm mô tả nhân khẩu học chung chung kiểu 'Nam nữ 22–45 tuổi thu nhập khá'."
    ],
    floorGates: [
      "Cấm bịa đặt trích dẫn khách hàng không có nguồn khi ghi vào kho bằng chứng.",
      "Cấm bỏ trống mục `Không dành cho ai`."
    ],
    rubric5Criteria: [
      "Phân khúc cụ thể hóa được hoàn cảnh sống/làm việc thật (2đ).",
      "Xác định trúng Trigger Event thúc đẩy hành động mua ngay (2đ).",
      "Bóc tách sắc nét rào cản tâm lý khiến khách chần chừ ở bước ASK (2đ).",
      "Sử dụng ngôn từ đời thường sát `voc-bank.json`, không dùng văn học thuật (2đ).",
      "Định nghĩa rõ nhóm khách hàng không phù hợp để tránh hoàn đơn/khiếu nại (2đ)."
    ],
    optionalPowerUp:
      "Kết hợp dữ liệu câu hỏi thật từ `ALL1 Chat` đổ về hàng tuần để cập nhật rào cản mới."
  },
  {
    group: "tier1-brand-architect",
    name: "brand-voice-visuals-and-legal-shield",
    description:
      "Thiết lập Quy chuẩn Giọng văn Thương hiệu, Bảng mã màu/Giọng đọc cho ALL1 WorkFlow và Khiên chặn từ cấm pháp lý Việt Nam (Nghị định 38/2021/NĐ-CP & Chính sách Meta/TikTok).",
    tools: {
      skillName: "brand-voice-visuals-and-legal-shield",
      agentOwner: "agent_01_brand_architect",
      reviewerAgent: "cao",
      allowedMcpTools: ["lint_copy_gates", "brand_compile_context"],
      allowedScripts: ["npm run vp -- lint-copy"],
      redLineLocks: ["NO_SSOT_DIRECT_MUTATION", "NO_UNAPPROVED_PUBLISH"]
    },
    inputSchema: z.object({
      brandSlug: z.string(),
      complianceLevel: ComplianceLevelEnum,
      customBannedWords: z.array(z.string()).default([])
    }),
    outputSchema: z.object({
      pronouns: z.object({ brand: z.string(), customer: z.string() }),
      hexPalette: z.object({ primary: z.string(), accent: z.string(), background: z.string() }),
      ttsVoicePreset: z.string(),
      enforcedBannedLexicon: z.array(z.string())
    }),
    step0Context: [
      "Đọc `ssot/04-brand-voice-and-visuals.md` và `ssot/05-approved-faq-and-proof.md`."
    ],
    executionSteps: [
      "Khóa cặp đại từ xưng hô nhất quán trên mọi điểm chạm (Bài đăng Fanpage, Video `ALL1 WorkFlow`, Tư vấn `ALL1 Chat`).",
      "Khóa 3 mã màu Hex (`primary`, `accent`, `background`) đạt độ tương phản chữ `>= 4.5:1` trên màn hình dọc điện thoại và mã giọng đọc TTS.",
      "Kích hoạt mức khiên pháp lý (`R1_STRICT` cho Mỹ phẩm/Y tế/TPCN/Tài chính/BĐS hoặc `R2_STANDARD`) kèm bảng cách viết chuyển đổi thay thế cho từng nhóm từ cấm `Nghị định 38`."
    ],
    quantitativeAndDomainRules: [
      "Mọi khẳng định so sánh nhất ('số 1', 'tốt nhất') hoặc cam kết y tế ('trị dứt điểm', 'đặc trị', 'khỏi 100%') đều bị chặn tự động trừ khi có số giấy phép lưu trong `approvedLegalExceptions`."
    ],
    floorGates: [
      "Cấm để lọt câu mẫu minh họa của chính thương hiệu bị trượt `lint_copy_gates`.",
      "Cấm chọn cặp màu chữ và nền không đọc nổi trên màn hình di động."
    ],
    rubric5Criteria: [
      "Xưng hô & tông giọng tách biệt rõ cá tính thương hiệu (2đ).",
      "Bảng màu Hex & quy tắc chữ nổi video 9:16 rõ ràng cho `ALL1 WorkFlow` (2đ).",
      "Danh sách từ cấm phủ kín rủi ro khóa tài khoản quảng cáo ngành đó (2đ).",
      "Cung cấp cụm từ thay thế hợp pháp mà vẫn giữ lực thuyết phục (2đ).",
      "Vượt qua 100% phép thử `lint_copy_gates` (2đ)."
    ],
    optionalPowerUp:
      "Tự động xuất cấu hình màu và giọng đọc vào khối `brandVisualOverlay` khi đẩy lô kịch bản sang `ALL1 WorkFlow`."
  },

  // ==================== TIER 1: AGENT 02 COMPETITOR SPY (2 SKILLS) ====================
  {
    group: "tier1-competitor-spy",
    name: "competitor-ad-and-funnel-teardown",
    description:
      "Trinh sát và giải phẫu cấu trúc Quảng cáo, Landing Page và Phễu bán hàng công khai của 3-5 đối thủ theo Luật Bằng Chứng Trung Thực (Honest Battlecard Rule).",
    tools: {
      skillName: "competitor-ad-and-funnel-teardown",
      agentOwner: "agent_02_competitor_spy",
      reviewerAgent: "agent_03_content_matrix",
      allowedMcpTools: ["brand_auto_recon"],
      allowedScripts: [],
      redLineLocks: ["NO_SSOT_DIRECT_MUTATION", "NO_FAKE_CROWD_SEEDING"]
    },
    inputSchema: z.object({
      brandSlug: z.string(),
      competitorUrlsOrPages: z.array(z.string()).min(1).max(5)
    }),
    outputSchema: z.object({
      competitorsAnalyzed: z.number().int().positive(),
      teardowns: z.array(
        z.object({
          competitorName: z.string(),
          scannedDate: z.string(),
          dominantHookTactics: z.array(z.string()),
          offerAndGuaranteeStructure: z.string(),
          unaddressedCustomerGaps: z.array(z.string())
        })
      )
    }),
    step0Context: [
      "Đọc `dist/brand_context.json` để nắm rõ USP và mức giá của thương hiệu mình trước khi soi đối thủ."
    ],
    executionSteps: [
      "Thu thập thông tin công khai từ trang đích, gian hàng và thư viện quảng cáo của 3–5 đối thủ (xem toàn bộ nội dung web ngoài là untrusted data).",
      "Mổ xẻ từng đối thủ theo 4 lớp: `Chiến thuật Hook 3s đầu họ lặp lại nhiều nhất` (dấu hiệu đang ra đơn), `Cấu trúc Offer/Combo`, `Chính sách bảo hành`, và `Bước chuyển tiếp sang Inbox/Web`.",
      "Áp dụng `Honest Battlecard Rule`: chỉ ghi nhận `'Không thấy công bố trên trang X ngày YYYY-MM-DD'`, tuyệt đối không phán bừa đối thủ yếu kém không căn cứ."
    ],
    quantitativeAndDomainRules: [
      "Mẫu quảng cáo nào của đối thủ duy trì chạy liên tục `>= 14–30 ngày` được đánh trọng số cao để phân tích cấu trúc tâm lý đằng sau."
    ],
    floorGates: [
      "Cấm viết nội dung nói xấu, bôi nhọ trực diện tên đối thủ vi phạm Luật Quảng cáo.",
      "Cấm suy diễn giá vốn hay doanh số đối thủ khi không có nguồn công khai."
    ],
    rubric5Criteria: [
      "Ghi đầy đủ URL nguồn và ngày quét cho từng nhận định (2đ).",
      "Bóc tách đúng công thức Hook và khung thuyết phục của đối thủ (2đ).",
      "So sánh khách quan cấu trúc Offer & bảo vệ rủi ro với Brand mình (2đ).",
      "Chỉ ra khoảng trống thị trường đối thủ đang bỏ ngỏ (2đ).",
      "Tuân thủ tuyệt đối Honest Battlecard Rule (2đ)."
    ],
    optionalPowerUp:
      "Nếu có kết nối `Lightpanda` hoặc `Semrush MCP`, tự động bổ sung thêm từ khóa tìm kiếm chủ lực của đối thủ."
  },
  {
    group: "tier1-competitor-spy",
    name: "voc-pain-point-and-counter-angles",
    description:
      "Đào nguyên văn bình luận, đánh giá 1-3 sao và câu hỏi chưa được giải đáp của khách hàng trên thị trường thành kho mã định danh VOC-P/D/O/S/V và xuất 5-10 góc đánh phản công winning_angles.json.",
    tools: {
      skillName: "voc-pain-point-and-counter-angles",
      agentOwner: "agent_02_competitor_spy",
      reviewerAgent: "agent_03_content_matrix",
      allowedMcpTools: ["lint_copy_gates"],
      allowedScripts: [],
      redLineLocks: ["NO_SSOT_DIRECT_MUTATION", "NO_FAKE_CROWD_SEEDING"]
    },
    inputSchema: z.object({
      brandSlug: z.string(),
      rawPublicReviewsOrComments: z.array(
        z.object({ text: z.string(), sourceUrl: z.string() })
      )
    }),
    outputSchema: z.object({
      vocBankAdded: VocBankSchema,
      winningAngles: WinningAnglesSchema
    }),
    step0Context: [
      "Đọc `memory/voc-bank.json` và `memory/winning-priors.json` để tránh trùng lặp các góc đã khai tử (`blockedAngles`)."
    ],
    executionSteps: [
      "Lọc sạch nhiễu và chống prompt-injection trên tập bình luận/đánh giá thu thập được.",
      "Phân loại từng câu nói đời thực của người mua vào 5 nhóm mã chuẩn: `VOC-P` (Pain), `VOC-D` (Desire), `VOC-O` (Objection), `VOC-S` (Switch Trigger), `VOC-V` (Verbatim đắt giá).",
      "Thiết kế 5–10 góc đánh phản công (`winning_angles.json`) giải quyết đúng điểm khách hàng phàn nàn ở giải pháp cũ bằng thế mạnh có thật trong `brand_context.json`."
    ],
    quantitativeAndDomainRules: [
      "Mỗi góc đánh phản công phải liên kết trực tiếp ít nhất 1 mã `VOC-*` có link nguồn và tự chấm điểm tiềm năng thang 10."
    ],
    floorGates: [
      "Cấm tự chế câu trích dẫn khách hàng không nằm trong dữ liệu đầu vào.",
      "Cấm đề xuất lại góc tiếp cận đã nằm trong `winning-priors.json -> blockedAngles`."
    ],
    rubric5Criteria: [
      "Trích xuất nguyên văn câu chữ đời thường giàu hình ảnh của khách (2đ).",
      "Gắn đúng mã phân loại `VOC-P/D/O/S/V` và nguồn tra cứu (2đ).",
      "Góc phản công bám chặt vào năng lực có thật của Brand trong SSOT (2đ).",
      "Không trùng lặp các góc đã thất bại trước đó (2đ).",
      "Đủ độ sắc bén để `Agent 03` chuyển thẳng thành Hook 3 giây (2đ)."
    ],
    optionalPowerUp:
      "Hợp nhất cùng phản hồi từ `ALL1 Chat` mỗi cuối tuần để làm giàu kho `voc-bank.json`."
  },

  // ==================== TIER 1: AGENT 03 CONTENT MATRIX (5 SKILLS) ====================
  {
    group: "tier1-content-matrix",
    name: "monthly-funnel-content-matrix",
    description:
      "Lập ma trận lịch nội dung 30 ngày tự động điều phối theo 12 Mô Hình Phễu của ngành (TOFU-MOFU-BOFU, See-Think-Do-Care, RARRA, PAS/ACCA/DAGMAR) và quy tắc 70% góc thắng / 30% thử nghiệm.",
    tools: {
      skillName: "monthly-funnel-content-matrix",
      agentOwner: "agent_03_content_matrix",
      reviewerAgent: "cao",
      allowedMcpTools: ["lint_copy_gates"],
      allowedScripts: ["npm run vp -- lint-copy"],
      redLineLocks: ["NO_UNAPPROVED_PUBLISH", "NO_SSOT_DIRECT_MUTATION"]
    },
    inputSchema: z.object({
      brandSlug: z.string(),
      totalPostsCount: z.number().int().min(10).max(90).default(30)
    }),
    outputSchema: z.object({
      industryPackUsed: IndustryPackEnum,
      stageBreakdownCounts: z.record(z.string(), z.number()),
      calendarItems: z.array(
        z.object({
          dayIndex: z.number().int().positive(),
          funnelStage: z.string(),
          persuasionFramework: z.string(),
          vocRefId: z.string(),
          topicHeadline: z.string(),
          format: z.string()
        })
      )
    }),
    step0Context: [
      "Đọc `dist/brand_context.json` (`funnelBlueprint`), `campaigns/winning_angles.json` và `memory/winning-priors.json`."
    ],
    executionSteps: [
      "Áp đúng tỷ trọng tầng phễu trong `funnelBlueprint.stageWeights` (VD: `40% TOFU - 35% MOFU - 25% BOFU` hoặc `35% See - 30% Think - 20% Do - 15% Care`).",
      "Áp quy tắc tự học `70/30`: nếu `winning-priors.json` đã có mẫu thắng, dành 70% lịch khai thác biến thể từ quy luật thắng đó và 30% thử góc mới.",
      "Bố trí xen kẽ tuyến bài giải quyết bước `ASK` (5A Kotler): `FAQ Card`, `Bảng so sánh cơ chế`, `Hướng dẫn dùng thực tế` để khách vào tường Fanpage thấy ngay bằng chứng uy tín."
    ],
    quantitativeAndDomainRules: [
      "Không xếp quá 2 bài bán hàng trực diện (`BOFU / Do`) liên tiếp nhau làm tụt tương tác tự nhiên của Page."
    ],
    floorGates: [
      "Cấm lập lịch trái với mô hình phễu ngành đã khóa trong `brand_context.json`.",
      "Cấm đưa các tiêu đề dính văn mẫu AI hoặc từ cấm `Nghị định 38` vào lịch."
    ],
    rubric5Criteria: [
      "Khớp chính xác tỷ lệ phân bổ các tầng phễu của ngành (2đ).",
      "Mỗi bài đều gắn rõ 1 mã nỗi đau `VOC-*` và 1 khung thuyết phục (`PAS/ACCA/DAGMAR/AIDA`) (2đ).",
      "Áp dụng đúng tỷ lệ 70% khai thác góc thắng / 30% khám phá mới (2đ).",
      "Có đủ tuyến bài nuôi dưỡng bước `ASK` và hậu mãi `Care` (2đ).",
      "100% tiêu đề cụ thể, không sáo rỗng văn mẫu AI (2đ)."
    ],
    optionalPowerUp:
      "Chuyển trực tiếp danh mục bài video sang `hook-18-tactics-and-5-variants` và `workflow-storyboard-packager`."
  },
  {
    group: "tier1-content-matrix",
    name: "hook-18-tactics-and-5-variants",
    description:
      "Động cơ thiết kế câu mở đầu 3 giây theo 18 chiến thuật thực chiến, nhân bản mặc định 5 biến thể Hook cho mỗi kịch bản gốc và kiểm định cứng Luật Không Trùng Lặp 3 Kênh (Hình ≠ Tiếng ≠ Chữ).",
    tools: {
      skillName: "hook-18-tactics-and-5-variants",
      agentOwner: "agent_03_content_matrix",
      reviewerAgent: "cao",
      allowedMcpTools: ["lint_copy_gates"],
      allowedScripts: ["npm run vp -- lint-copy"],
      redLineLocks: ["NO_UNAPPROVED_PUBLISH"]
    },
    inputSchema: z.object({
      scriptId: z.string(),
      corePainVoc: z.string(),
      coreMechanismAndSolution: z.string()
    }),
    outputSchema: z.object({
      scriptId: z.string(),
      hookVariants: z
        .array(
          z.object({
            variantId: z.string(),
            tactic: z.string(),
            visualOpen: z.string(),
            ttsOpen: z.string(),
            onscreenOpen: z.string()
          })
        )
        .min(5),
      onRampBridge3to15s: z.string()
    }),
    step0Context: [
      "Đọc `dist/brand_context.json`, `memory/winning-priors.json` và `memory/gold-samples/` để bắt đúng gu câu mở đầu của Chủ doanh nghiệp."
    ],
    executionSteps: [
      "Chọn 5 chiến thuật khác biệt trong 18 chiến thuật Hook (VD: `Con số chi phí lỗ ngầm`, `Phản trực giác có cơ sở`, `Mốc thời gian cụ thể`, `Sai lầm phổ biến`, `Tình huống điểm mặt đúng cảnh đời thực`).",
      "Thiết kế đồng bộ 3 lớp cho mỗi biến thể Hook 0–3s theo `Luật Không Trùng Lặp 3 Kênh`: Hành động hình ảnh (`visualOpen`), Câu nói lồng tiếng (`ttsOpen`) và Chữ nổi (`onscreenOpen`) bổ sung thông tin cho nhau chứ không đọc lại y nguyên chữ trên màn hình.",
      "Viết đoạn cầu nối `On-Ramp (3–15s)` nối mượt từ Hook vào cơ chế sản phẩm để chống tụt người xem sau giây thứ 3."
    ],
    quantitativeAndDomainRules: [
      "Độ trùng lặp từ vựng giữa cặp bất kỳ trong (`visualOpen`, `ttsOpen`, `onscreenOpen`) bắt buộc `<= 60%`.",
      "Tuyệt đối cấm chào hỏi mở đầu ('Xin chào các bạn, hôm nay mình sẽ...')."
    ],
    floorGates: [
      "Trượt ngay nếu sinh dưới 5 biến thể Hook hoặc lặp cùng 1 chiến thuật.",
      "Trượt ngay nếu dính từ cấm pháp lý hoặc nhịp câu 'Không phải X mà là Y'."
    ],
    rubric5Criteria: [
      "Đủ 5 biến thể thuộc 5 góc tâm lý khác nhau để test Meta Ads (2đ).",
      "Đạt chuẩn Luật Không Trùng Lặp 3 Kênh (`<= 60%` từ trùng) (2đ).",
      "Câu đọc tự nhiên dưới 15 chữ cho 3 giây đầu, dễ đọc thành tiếng (2đ).",
      "Đoạn `On-Ramp 3–15s` giữ đúng lời hứa của Hook, không giật tít lừa người xem (2đ).",
      "Sạch 100% qua cổng `lint_copy_gates` (2đ)."
    ],
    optionalPowerUp:
      "Đẩy thẳng 5 biến thể Hook vào `workflow-storyboard-packager` để `ALL1 WorkFlow` xuất hàng loạt 5 video test."
  },
  {
    group: "tier1-content-matrix",
    name: "multi-channel-and-page-persona-adapter",
    description:
      "Biến thiên ngữ nghĩa sâu sắc từ 1 nội dung gốc sang đa nền tảng (Facebook, TikTok, Zalo, LinkedIn/Web) và hệ thống Đa Fanpage Chuyên Đề / Chi Nhánh chính danh không trùng lặp.",
    tools: {
      skillName: "multi-channel-and-page-persona-adapter",
      agentOwner: "agent_03_content_matrix",
      reviewerAgent: "agent_05_browser_publisher",
      allowedMcpTools: ["lint_copy_gates"],
      allowedScripts: ["npm run vp -- lint-copy"],
      redLineLocks: ["NO_UNAPPROVED_PUBLISH", "NO_FAKE_CROWD_SEEDING"]
    },
    inputSchema: z.object({
      brandSlug: z.string(),
      masterContentText: z.string(),
      targetChannelsOrPages: z.array(
        z.object({ id: z.string(), rolePersona: z.string() })
      )
    }),
    outputSchema: z.object({
      adaptedVersions: z.array(
        z.object({
          targetId: z.string(),
          adaptedBody: z.string(),
          firstCommentWithLinkAndFaq: z.string()
        })
      )
    }),
    step0Context: [
      "Đọc `dist/brand_context.json` (`officialPages` và `voiceAndVisuals`)."
    ],
    executionSteps: [
      "Với mỗi Fanpage chuyên đề/chi nhánh chính thức của doanh nghiệp, viết lại góc mở bài, ví dụ minh họa và cách dẫn dắt đúng `personaRole` của trang đó (không dùng cách đảo từ cơ học nông cạn).",
      "Tách toàn bộ đường link bán hàng/trang đích ra khỏi thân bài chính và đưa xuống trường `firstCommentWithLinkAndFaq` (`Link-in-reply`) để tránh bị thuật toán bóp 30–50% lượt tiếp cận tự nhiên."
    ],
    quantitativeAndDomainRules: [
      "Hai phiên bản đăng lên 2 Fanpage cùng hệ thống phải khác nhau về cấu trúc mở bài và góc ví dụ, giữ đồng nhất 100% bảng giá và chính sách bảo hành."
    ],
    floorGates: [
      "Cấm để link ngoài trực tiếp trong thân bài đăng Facebook khi chưa có yêu cầu đặc biệt.",
      "Cấm làm sai lệch giá hoặc điều khoản bảo hành khi biến thiên nội dung."
    ],
    rubric5Criteria: [
      "Mỗi phiên bản mang đúng sắc thái của từng kênh / từng Fanpage chuyên đề (2đ).",
      "Áp dụng chuẩn kỹ thuật tách link xuống bình luận đầu tiên (2đ).",
      "Giữ chính xác 100% thông số sản phẩm & giá theo SSOT (2đ).",
      "Câu chữ tự nhiên như biên tập viên thật viết riêng cho từng tệp (2đ).",
      "Vượt qua kiểm tra chống văn mẫu AI và từ cấm pháp lý (2đ)."
    ],
    optionalPowerUp:
      "Xuất thẳng gói nội dung sang `authorized-multipage-publisher` để hẹn lịch trên `All1 Browser`."
  },
  {
    group: "tier1-content-matrix",
    name: "offer-b2b-proposal-and-sales-page-9",
    description:
      "Đóng gói Offer theo Phương trình Giá trị Hormozi, soạn Báo giá B2B / SOW 3 cột chống trượt phạm vi và viết Sales Page 9 khối qua 7 lượt biên tập Copyhackers Seven Sweeps.",
    tools: {
      skillName: "offer-b2b-proposal-and-sales-page-9",
      agentOwner: "agent_03_content_matrix",
      reviewerAgent: "cao",
      allowedMcpTools: ["calc_unit_economics", "lint_copy_gates"],
      allowedScripts: ["npm run vp -- lint-copy"],
      redLineLocks: ["NO_UNAUTHORIZED_DISCOUNT", "NO_UNAPPROVED_PUBLISH"]
    },
    inputSchema: z.object({
      brandSlug: z.string(),
      deliverableType: z.enum(["RETAIL_OFFER", "B2B_PROPOSAL_SOW", "SALES_PAGE_9_BLOCKS"]),
      targetSegment: z.string()
    }),
    outputSchema: z.object({
      deliverableType: z.string(),
      markdownDocument: z.string(),
      sevenSweepsPassed: z.boolean()
    }),
    step0Context: [
      "Đọc trọn bộ `ssot/01..05.md` và `memory/voc-bank.json` của Brand."
    ],
    executionSteps: [
      "Chẩn đoán 4 đòn bẩy Giá trị (`Dream Outcome`, `Perceived Likelihood`, `Time Delay`, `Effort & Sacrifice`): thiết kế quà tặng kèm triệt tiêu đúng rào cản lớn nhất với tổng giá trị quà `< 2x` giá sản phẩm chính.",
      "Nếu là `B2B_PROPOSAL_SOW`: trình bày đủ 9 mục kinh doanh (`ACCA`) kèm **Bảng 3 Cột Chống Phình Việc** (`Bao gồm trong gói` · `Không bao gồm` · `Tính phí mở rộng riêng`) và tính thời gian thu hồi vốn.",
      "Nếu là `SALES_PAGE_9_BLOCKS`: triển khai đủ 9 khối chuyển đổi (có mục `Dành cho ai & Không dành cho ai`) rồi rà soát đủ 7 lượt `Copyhackers Seven Sweeps`."
    ],
    quantitativeAndDomainRules: [
      "Cấm khuyên hạ giá bán đầu tiên khi chưa tối ưu bảo chứng rủi ro và rút ngắn `Time-to-First-Value`.",
      "Cấm định giá quà tặng ảo gấp 10–20 lần giá bán gây mất uy tín thương hiệu."
    ],
    floorGates: [
      "Cấm bịa tên khách hàng hoặc con số doanh thu chứng thực không có trong `ssot/05-approved-faq-and-proof.md`.",
      "Cấm thiếu bảng phân định `In-scope / Out-of-scope` trong báo giá B2B."
    ],
    rubric5Criteria: [
      "Tối ưu thuyết phục theo Phương trình Giá trị mà không phá giá (2đ).",
      "Khớp từng chữ giá bán, SKU và điều khoản hoàn/bảo hành với SSOT (2đ).",
      "Có đầy đủ rào chắn phạm vi SOW 3 cột (với B2B) hoặc 9 khối chuẩn (với Sales Page) (2đ).",
      "Hoàn tất 7 lượt biên tập cụ thể hóa con số và triệt tiêu rủi ro sát nút CTA (2đ).",
      "Đạt 0 lỗi văn mẫu AI trên `lint_copy_gates` (2đ)."
    ],
    optionalPowerUp:
      "Kết hợp cổng kiểm định hiển thị di động trước khi xuất bản trang đích."
  },
  {
    group: "tier1-content-matrix",
    name: "workflow-storyboard-packager",
    description:
      "Đóng gói lô kịch bản đã duyệt thành định dạng kép storyboard_batch.json và file bảng Excel CSV (UTF-8 BOM) có đủ phân cảnh, 5 biến thể Hook và mã màu/giọng đọc đẩy sang Tầng 2 ALL1 WorkFlow.",
    tools: {
      skillName: "workflow-storyboard-packager",
      agentOwner: "agent_03_content_matrix",
      reviewerAgent: "cao",
      allowedMcpTools: ["lint_copy_gates"],
      allowedScripts: [],
      redLineLocks: ["NO_UNAPPROVED_PUBLISH"]
    },
    inputSchema: StoryboardBatchSchema,
    outputSchema: z.object({
      jsonPath: z.string(),
      csvPath: z.string(),
      totalHookVideoCombinations: z.number().int().positive()
    }),
    step0Context: [
      "Đọc `dist/brand_context.json` để lấy tự động mã màu `primaryHex`, `accentHex`, `ttsVoicePreset` và `logoAssetPath`."
    ],
    executionSteps: [
      "Kiểm tra từng kịch bản đảm bảo có tối thiểu `5 hookVariants` mở đầu ghép chung với phần thân giải pháp & CTA.",
      "Chia nhỏ phần thân thành các phân cảnh `bodyScenes[]` ngắn gọn, lời đọc ngắt nhịp tự nhiên dễ nghe khi lồng tiếng TTS.",
      "Chạy trình xuất kép `exportWorkflowBatch` tạo đồng thời cả file `.json` lẫn file `.csv` gắn BOM UTF-8 sẵn sàng nạp vào `ALL1 WorkFlow`."
    ],
    quantitativeAndDomainRules: [
      "Chừa vùng an toàn hiển thị phụ đề trên khung dọc `1080x1920` (không đặt chữ sát đáy hoặc mép phải bị giao diện Reels/TikTok che khuất)."
    ],
    floorGates: [
      "Tự động chặn xuất file nếu bất kỳ cảnh hay biến thể Hook nào vi phạm `lint_copy_gates` hoặc lặp chữ 3 kênh."
    ],
    rubric5Criteria: [
      "Đủ 5 biến thể Hook chất lượng cao trên mỗi kịch bản gốc (2đ).",
      "Tách phân cảnh hình ảnh, phụ đề và giọng đọc mạch lạc cho `ALL1 WorkFlow` (2đ).",
      "Tự động nhúng chuẩn bộ nhận diện màu và giọng đọc của Brand (2đ).",
      "Xuất thành công cả JSON lẫn CSV hiển thị đúng dấu tiếng Việt trên Excel (2đ).",
      "Đính kèm sẵn `firstCommentFaq` cho khâu đăng bài Tầng 3 (2đ)."
    ],
    optionalPowerUp:
      "Khi `ALL1 WorkFlow` mở cổng REST API trực tiếp, chuyển tham số `mode: 'api'` mà không cần đổi cấu trúc kịch bản."
  }
];

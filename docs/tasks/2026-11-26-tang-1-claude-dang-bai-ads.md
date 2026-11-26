# Giao việc: Claude Code điều khiển 100% chuỗi Tầng 1 → Đăng bài chữ → Ads

Đọc trước:
- `CLAUDE.md`, `AGENTS.md`
- **`docs/intent/tang-1-claude-dang-bai-ads.md`** (bản chốt mục tiêu đã được chủ duyệt; mọi chỗ mơ hồ thì theo file này)

Quy tắc chung:
- Chạy `npx vitest run` cho chắc mọi test đang qua trước khi sửa.
- Mỗi Phần là 1 commit riêng, không push.
- Không xóa đường 9Router (giữ cho sau này), nhưng khi `llmProvider = "CLAUDE_CODE"` thì không bước nào được gọi tới 9Router.
- Không động vào module bộ nhớ (`src/brain/memory/`) ngoài những chỗ ghi rõ bên dưới.
- Tuyệt đối không làm seeding, nick ảo, tương tác giả.

---

## Phần 0 — Sửa `src/bridges/all1-browser-client.ts` (bắt buộc xong trước Phần 3)

> **ĐÃ XONG trong commit `d8a9803`** (reviewer đã kiểm: chỉ nhận profile chrome + live, `ALL1_SUCCESS_STATUSES`, `PUBLISHED_UNCONFIRMED`, `RUN_STILL_IN_PROGRESS` / `PUBLISHING_UNCONFIRMED` có khóa, `origin: "AGENT"`; 93/93 test qua 3 lần). **Bỏ qua Phần 0** và test 1–4, bắt đầu từ Phần 1. Mô tả bên dưới giữ lại để đối chiếu.

1. `listEligiblePageProfiles`: CHỈ nhận profile có `browserType` đúng là `"chrome"` VÀ `health` đúng là `"live"` (sau trim + lowercase). Thiếu trường hoặc `"unknown"` → loại.
2. Kết quả lượt chạy:
   - `PUBLISHED` chỉ khi trạng thái cuối là thành công (liệt kê rõ các giá trị thành công của All1, ví dụ `succeeded` / `completed`) VÀ có `postUrl`.
   - Thành công mà thiếu `postUrl` → `PUBLISHED_UNCONFIRMED` + mục trong Owner Inbox.
   - Mọi trạng thái khác (`failed`, `cancelled`, `error`, `timeout`, không rõ) → ném lỗi, không bao giờ báo `PUBLISHED`.
3. Hết thời gian chờ (180 giây):
   - Trả `RUN_STILL_IN_PROGRESS` kèm `runId`.
   - Nháp chuyển sang `PUBLISHING_UNCONFIRMED`, KHÔNG quay về `READY_FOR_BROWSER_PUBLISH`.
   - Publish lock từ chối đăng lại nháp ở trạng thái này cho tới khi chủ bấm "Kiểm tra lại" (gọi `all1_get_run` theo runId) hoặc "Đánh dấu chưa đăng".
4. `src/agents/specialist-runners.ts` (dòng `origin: p.origin ?? "AGENT"`): đổi thành luôn `origin: "AGENT"`.

## Phần 1 — Claude Code làm nhà cung cấp LLM (thay 9Router)

1. Global config thêm `llmProvider: "CLAUDE_CODE" | "NINEROUTER"`, mặc định `"CLAUDE_CODE"`. Setup wizard (CLI + web) không hỏi 9Router khi provider là `CLAUDE_CODE`.
2. Tạo `src/llm/claude-cli-provider.ts`:
   - Gọi `claude` bằng `execFile`/`spawn` (KHÔNG qua shell). Prompt truyền qua **stdin** vì Windows giới hạn độ dài dòng lệnh.
   - Cờ bắt buộc: `-p`, `--output-format json`, `--json-schema <schema>`, `--tools ""` (không tool nào), `--strict-mcp-config` (không MCP), `--no-session-persistence`. `--model` lấy từ config (để trống thì dùng mặc định của tài khoản).
   - Timeout 120 giây; kết quả validate bằng zod.
   - Lỗi, timeout hoặc hết lượt (gói Max) → trả lỗi rõ ràng, **không bao giờ trả điểm mặc định**.
   - Runner tiêm được (để test không gọi `claude` thật).
   - Đếm số lượt gọi mỗi ngày vào `workspace/.claude-usage/<YYYY-MM-DD>.json`. Vượt `maxClaudeCallsPerDay` (config, mặc định 60) → từ chối và báo Owner Inbox.
3. `evaluateIndependentReviewerScore` nhận interface reviewer chung. Khi `CLAUDE_CODE` thì dùng `ClaudeCliProvider` với prompt reviewer:
   - đầu vào: SSOT, bảng giá, nội dung cần chấm;
   - đầu ra: `{ score, factCheckFlags, critique }`.
   - Reviewer lỗi → `independentScore = null` → bài **không** được tự duyệt (đóng an toàn).
4. MCP `memory_recall` (và tool `content_context` ở Phần 2) phải trả kèm `winning-priors.json`, `voc-bank.json`, `lessons-and-checks.md` (luật 4 trong CLAUDE.md, quy tắc 70/30). Hiện `recallMemory` chưa trả 3 file này.

## Phần 2 — Tool MCP cho Claude làm "bộ não" (`src/mcp/server.ts`)

Mỗi tool validate input bằng zod, chỉ thao tác trên brand trong `active.json`.

| Tool | Việc |
|---|---|
| `brand_setup_status` | Trả phần Brand Bible và quyền tự động còn thiếu. |
| `brand_setup_submit` | Ghi `ssot/` từ câu trả lời phỏng vấn. Chỉ ghi thẳng khi brand **chưa có** ssot (setup lần đầu). Đã có ssot → tạo đề xuất chờ chủ duyệt trên UI, không ghi đè. |
| `autonomy_get` | Đọc quyền tự động hiện tại. |
| `autonomy_setup_submit` | Ghi quyền tự động **chỉ khi `autonomy.json` chưa tồn tại** (setup lần đầu). Đã tồn tại → MCP chỉ được **tắt** quyền, không được bật. |
| `competitor_fetch_page` | `readPublicPage` + lưu `sources/competitors/...`. Trả `sourcePath` và text đã sanitize (cắt tối đa 30.000 ký tự). |
| `competitor_submit_findings` | Nhận `sourcePath` + `findings[{insight, quote, counterAngle}]`. Code kiểm quote (≥ 20 ký tự, ≥ 4 từ, nguyên văn trong file nguồn), loại cái sai, ghi báo cáo `campaigns/competitor-reports/<YYYY-MM-DD>.md`, đề xuất bộ nhớ với `origin: "MCP"`, `evidence: "INFERRED"`. |
| `content_context` | Trả SSOT tóm tắt, sản phẩm + giá, voice profile, bộ nhớ (kèm priors / voc / lessons), báo cáo đối thủ mới nhất. |
| `content_submit_matrix` | Nhận ma trận (`cellId`, tầng phễu, mô hình thuyết phục, 5 hook, caption, first comment, kịch bản). Lint từng mục. Mục qua lint → lưu ma trận + xuất `storyboard_batch` (dùng `exportWorkflowBatch`). Mục trượt → trả lý do, không xuất. |
| `post_submit_draft` | Nhận `{cellId, caption, firstCommentFaq}`. Lint + kiểm giá SSOT + reviewer Claude độc lập → lưu hàng nháp (`dataMode: "REAL"`). Trả `draftId`, điểm, cờ. |
| `post_publish_draft` | Nhận `{draftId}` và **KHÔNG có tham số `humanApproved`** (truyền vào cũng bỏ qua). Xem chi tiết dưới bảng. |
| `ads_launch_for_post` | Xem Phần 4. |
| `ads_status` | Đọc insights. Chạy luật tự tắt quảng cáo lỗ (`evaluateAdAction`) và kiểm trần ngân sách. Kết quả đưa vào winning-priors với `dataOrigin` đúng thực tế. |
| `ads_pause` | Tắt campaign / adset / ad do hệ thống tạo. Luôn được phép. |

Chi tiết `post_publish_draft`:
- Chỉ đăng khi `autonomy.autoPublish.enabled` + gate cấp chứng nhận (điểm ≥ 8, không có cờ, lint sạch) + chưa vượt `maxPostsPerDay`. Đăng qua `publishWebDraftViaBrowser`.
- Không đủ điều kiện → trả `WAITING_OWNER_APPROVAL` + báo Owner Inbox/Telegram. **Không** gọi All1.

Duyệt tay của chủ chỉ đi qua UI (session token) hoặc Telegram của chủ, không bao giờ qua MCP.

`VP_DRY_RUN=1`: mọi tool đăng bài và Ads chỉ trả về "sẽ làm gì" (payload đầy đủ), không gọi All1 hay Meta. Dùng cho lần chạy thử đầu tiên trên brand thật.

## Phần 3 — Quyền tự động theo brand (setup lần đầu)

1. File `workspace/brands/<slug>/autonomy.json`, schema zod:
   ```
   autoPublish: { enabled: boolean, maxPostsPerDay: number (1–10) }
   autoAds: { enabled: boolean, dailyCapVnd: number, totalCapVnd: number,
              startDate: "YYYY-MM-DD", endDate: "YYYY-MM-DD", maxActiveCampaigns: number }
   grantedAt, grantedVia: "SETUP" | "OWNER_UI" | "TELEGRAM_OWNER"
   history: [{ at, via, change }]
   ```
   - `autoAds.enabled = true` mà thiếu `dailyCapVnd` / `totalCapVnd` (> 0) hoặc thiếu ngày → lỗi schema. **Không có giá trị mặc định cho trần.**
2. Câu hỏi setup (CLI wizard, web 4 bước, và file `.claude/commands/setup-brand.md` ở Phần 5):
   - dạng trắc nghiệm, có phương án "(Khuyến nghị)", giải thích rõ hệ quả từng lựa chọn;
   - câu về Ads phải nói thẳng: "agent sẽ tiêu tiền thật tới mức trần bạn nhập".
3. Bật / đổi quyền sau setup: UI (session token) hoặc lệnh Telegram của chủ (`/batdang`, `/batads <trần ngày> <trần tổng> <ngày kết thúc>`). Mọi thay đổi ghi vào `history`.
4. Lệnh dừng khẩn `/dung` (Telegram) và nút trên UI: tắt mọi quảng cáo do hệ thống tạo và tắt cả 2 quyền tự động.
5. Thang tin cậy: `autoPublishUnlocked = ladder.unlocked || autonomy.autoPublish.enabled`. Áp dụng ở `post_publish_draft`, `daemon-runner.ts`, `live-web-composer.ts`.

## Phần 4 — Meta Ads ghi được, có trần cứng (`src/bridges/meta-ads-writer.ts`)

1. Phiên bản API lấy từ config, không hardcode. Tách 2 khóa riêng: `metaMarketingApiVersion` (mọi lệnh Ads: insights, tạo/bật/tắt campaign) và `metaGraphApiVersion` (đọc Page/post).
   - `meta-ads-connector.ts:198` đang gọi `/act_<id>/insights` (Marketing API) bằng `v21.0`. Theo bảng trên https://developers.facebook.com/docs/graph-api/changelog/versions (đọc ngày 26/11/2026), **Marketing API v21.0 đã hết hạn từ 09/09/2025**. Các bản v22, v23, v24 cũng đã hết hạn. Bản Marketing API còn hiệu lực là **v25.0** (ra 18/02/2026, chưa có ngày hết hạn).
   - Graph API thường: v21.0 còn dùng được tới 21/01/2027. Bản mới nhất là v26.0 theo bảng changelog, nhưng trang https://developers.facebook.com/docs/apps/versions ghi là v27.0; hai trang đang lệch nhau.
   - Mặc định đặt `metaMarketingApiVersion = "v25.0"`. Trước khi chốt, đọc https://developers.facebook.com/docs/marketing-api/versions (gồm mục auto-upgrade, ra mắt 29/07/2026) để xác nhận.
   - Thêm 1 test chạy thật tùy chọn (`META_LIVE_CHECK=1`): gọi `GET /<version>/me?fields=id` bằng token thật. Nếu Meta báo phiên bản không hợp lệ thì báo lỗi rõ ràng.
2. Token (`ads_management`, `ads_read`) và `adAccountId`, `pageId`:
   - lưu trong brand connections, che khi hiển thị;
   - **không bao giờ** trả qua MCP, không ghi log, không ghi vào `workspace/` dạng thô ngoài file connections.
3. `ads_launch_for_post({draftId, dailyBudgetVnd, durationDays, objective?})`:
   - chỉ cho nháp `PUBLISHED_ON_BROWSER` có `postUrl`;
   - lấy `object_story_id` (`<pageId>_<postId>`) từ kết quả All1 hoặc Graph API. Không đoán; không lấy được → lỗi rõ ràng.
4. Tạo campaign + adset + ad. Bắt buộc:
   - `special_ad_categories: []`;
   - adset có `end_time = autonomy.autoAds.endDate`;
   - **campaign có `spend_cap` = trần tổng còn lại** (trần cứng phía Meta);
   - ngân sách đổi đúng đơn vị theo `currency` của tài khoản quảng cáo (đọc qua API, dùng bảng currency offset của Meta, không đoán);
   - status `ACTIVE` nếu `autoAds.enabled`, ngược lại `PAUSED`.
5. Sổ `campaigns/ads-ledger.json` ghi mọi id đã tạo, ngân sách, thời điểm.
   - Mỗi `draftId` chỉ launch 1 lần (idempotent).
   - Trước khi tạo, chặn nếu vi phạm 1 trong 3 điều kiện:
     - tổng ngân sách ngày của các adset ACTIVE do hệ thống tạo + mới > `dailyCapVnd`;
     - chi thực tế + (ngân sách ngày × số ngày còn lại) > `totalCapVnd`;
     - số campaign ACTIVE ≥ `maxActiveCampaigns`.
6. `ads_status` và scheduler: chi thực tế ≥ `totalCapVnd` hoặc quá `endDate` → tắt mọi quảng cáo của hệ thống và báo Telegram.
7. `buildPausedCampaignDraftPayload` giữ nguyên cho đường cũ. Đường mới đi qua writer này và kiểm `autonomy`.
8. Không có chỗ nào nhập, đọc hay sửa thông tin thanh toán.

## Phần 5 — Cấu hình Claude Code trong repo

1. `.mcp.json.example`: đăng ký **chỉ** `vanphongai-mcp` (`npx tsx src/mcp/server.ts`). README ghi: copy thành `.mcp.json`. File `.mcp.json` đang bị gitignore, giữ nguyên.
2. `.claude/settings.json` (commit):
   - `permissions.deny` chặn mọi tool MCP của All1 Browser nếu có (ví dụ `mcp__all1-browser`) và `WebFetch(domain:graph.facebook.com)`;
   - hook `PreToolUse` cho Bash: chặn lệnh chứa `47860`, `graph.facebook.com`, `access_token`.
3. Subagent mỗi việc một agent (`.claude/agents/`), mỗi file giới hạn `tools:` đúng các tool MCP của việc đó:
   - `doi-thu.md`: `competitor_*`, `memory_recall`;
   - `noi-dung.md`: `content_*`, `memory_recall`, `lint_copy_gates`;
   - `dang-bai.md`: `post_*`, `autonomy_get`;
   - `quang-cao.md`: `ads_*`, `autonomy_get`.
4. Lệnh `.claude/commands/`:
   - `setup-brand.md`: phỏng vấn Brand Bible + quyền tự động, từng câu một, có khuyến nghị; xong gọi `brand_setup_submit` + `autonomy_setup_submit`.
   - `tang1-chay-chuoi.md`: điều phối theo thứ tự đối thủ → nội dung → đăng → quảng cáo bằng 4 subagent. Cuối cùng tóm tắt kết quả (số bài, link, chi tiêu, quảng cáo bị tắt) gửi Owner Inbox/Telegram.
     - Nếu không có trang đối thủ mới (sha256 không đổi) và không có dữ liệu Ads mới thì dừng sớm, để tiết kiệm lượt gói Max.

## Phần 6 — Sửa CLAUDE.md (chủ đã duyệt ngày 26/11/2026)

Luật 2, thay 2 gạch đầu dòng về Meta Ads và All1 Browser bằng:

```
- Meta Ads: chiến dịch do agent tạo mặc định `status: "PAUSED"`. Chỉ được tạo `ACTIVE` khi chủ đã bật quyền `autoAds` trong `autonomy.json` của brand (qua setup, UI hoặc Telegram của chủ), kèm trần ngân sách ngày và trần tổng; code chặn cứng khi vượt trần.
- Đăng bài qua All1 Browser: bắt buộc `humanApproved: true` HOẶC chứng nhận Autopilot ký số khi chủ đã bật quyền `autoPublish` trong `autonomy.json`; chỉ chạy trên profile nhân Chrome đang `live`, tải ảnh bằng `dataBase64`, dừng ngay khi gặp Checkpoint / CAPTCHA / 2FA. Tuyệt đối không seeding, không nick ảo, không tương tác giả.
- Claude Code và mọi AI agent chỉ thao tác đăng bài / Ads qua tool MCP của repo (`vanphongai-mcp`); không gọi trực tiếp All1 Browser MCP hay Meta Graph API.
```

## Test bắt buộc (`tests/claude-brain-tang1.test.ts`)

Mock `claude` CLI, Meta API, All1 bằng runner / fetch tiêm vào. Không gọi mạng thật.

**Phần 0**
1. Profile `health: "unknown"`, thiếu health, thiếu `browserType` → bị loại.
2. Run `cancelled` / `error` không có errorCode → ném lỗi, nháp không thành `PUBLISHED_ON_BROWSER`.
3. Thành công không có `postUrl` → `PUBLISHED_UNCONFIRMED` + Owner Inbox.
4. Hết thời gian chờ → `PUBLISHING_UNCONFIRMED`, publish lại bị từ chối.

**Phần 1**

5. `llmProvider = CLAUDE_CODE`: chạy cả chuỗi, client 9Router không bị gọi lần nào.
6. Reviewer: tham số gọi `claude` có `--tools ""`, `--strict-mcp-config`, `--json-schema`; prompt đi qua stdin. CLI lỗi → bài không được tự duyệt.
7. Vượt `maxClaudeCallsPerDay` → từ chối + Owner Inbox.
8. `memory_recall` / `content_context` trả kèm priors, voc-bank, lessons.

**Phần 2–3**

9. `post_publish_draft` truyền `humanApproved: true` khi chưa bật `autoPublish` → `WAITING_OWNER_APPROVAL`, All1 không bị gọi.
10. Đã bật `autoPublish` + điểm ≥ 8 → đăng ngay bài đầu tiên (không cần 10 bài duyệt).
11. Vượt `maxPostsPerDay` → từ chối.
12. `autonomy_setup_submit` khi `autonomy.json` đã có → từ chối bật; tắt thì được.
13. `autoAds.enabled = true` thiếu trần → lỗi schema.
14. `/dung` → mọi quảng cáo hệ thống bị tắt, 2 quyền tự động tắt.
15. `brand_setup_submit` khi đã có ssot → tạo đề xuất chờ duyệt, file ssot giữ nguyên byte-by-byte.
16. `competitor_submit_findings`: quote < 20 ký tự hoặc không có trong nguồn → bị loại; đề xuất bộ nhớ có `origin: "MCP"`, `evidence: "INFERRED"`.
17. `content_submit_matrix`: mục trượt lint không được xuất `storyboard_batch`.
18. `VP_DRY_RUN=1` → không có request nào tới All1 / Meta.

**Phần 4**

19. `autoAds` tắt → campaign tạo ở `PAUSED`.
20. Vượt trần ngày, trần tổng dự kiến hoặc `maxActiveCampaigns` → từ chối, không gọi Meta.
21. Payload có `spend_cap` = trần tổng còn lại, `end_time` = `endDate`, `special_ad_categories: []`.
22. Cùng `draftId` launch lần 2 → từ chối.
23. Insights cho thấy chi ≥ trần tổng → tắt hết.
24. Ad dính luật `COST_KILL` → tự tắt.
25. Token Meta không xuất hiện trong bất kỳ output MCP, log hay file nào ngoài file connections.
26. `metaGraphApiVersion` lấy từ config.

## Điều kiện hoàn thành

- `npx tsc --noEmit` sạch.
- `npx vitest run` qua **5 lần liên tiếp** (ghi kết quả từng lần).
- `npm run vp -- lint-copy "<một bài do chuỗi sinh ra>"` qua.
- Không sửa `ssot/` của brand thật, `skills/*/SKILL.md`. CLAUDE.md chỉ sửa đúng phần ở Phần 6.
- Báo lại: danh sách commit theo Phần, file đã đổi, kết quả 5 lần test, và những gì làm khác file này kèm lý do.

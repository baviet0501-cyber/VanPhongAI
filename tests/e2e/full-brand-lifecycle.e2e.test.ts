import { describe, it, expect, beforeEach, afterEach } from "vitest";
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { runCli } from "../../src/cli/index.js";
import { getBrandPaths } from "../../src/brain/vault.js";
import { exportWorkflowBatch } from "../../src/bridges/workflow-bridge.js";
import { All1BrowserClient } from "../../src/bridges/all1-browser-client.js";
import { ingestAll1ChatFeedback } from "../../src/brain/evolution.js";

describe("End-to-End Proving Ground: Complete Brand Brain Lifecycle Across Tiers 0, 1, 2, 3, and 4", () => {
  let tempRoot: string;
  let browserServer: http.Server;
  let browserMcpUrl: string;

  beforeEach(async () => {
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-e2e-lifecycle-"));

    browserServer = http.createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const ch of req) chunks.push(ch as Buffer);
      const rpc = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      const args = rpc.params?.arguments ?? {};
      res.setHeader("Content-Type", "application/json");

      if (args.path === "/api/v1/automation/media") {
        res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id, result: { structuredContent: { id: "media-e2e-1" } } }));
        return;
      }
      if (args.path === "/api/v1/automation/scenarios/validate") {
        res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id, result: { structuredContent: { valid: true } } }));
        return;
      }
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          id: rpc.id,
          result: {
            structuredContent: {
              runId: "run-e2e-1",
              status: "completed",
              postUrl: "https://www.facebook.com/anthao.lab/posts/10102030"
            }
          }
        })
      );
    });

    await new Promise<void>((resolve) => browserServer.listen(0, "127.0.0.1", () => resolve()));
    const addr = browserServer.address();
    const port = typeof addr === "object" && addr ? addr.port : 47860;
    browserMcpUrl = `http://127.0.0.1:${port}/mcp`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => browserServer.close(() => resolve()));
    await fs.rm(tempRoot, { recursive: true, force: true });
  });

  it("executes full closed-loop lifecycle from raw product brief to WorkFlow batch, All1 Browser publish, Meta Ads diagnosis, and Self-Evolving memory", async () => {
    const fixtureDir = path.resolve(process.cwd(), "tests", "fixtures", "sample-brand");

    // 1. Initialize isolated brand vault & drop company test product brief into input/
    await runCli(["init-brand", "anthao-derma"], tempRoot);
    const paths = getBrandPaths(tempRoot, "anthao-derma");
    await fs.copyFile(
      path.join(fixtureDir, "product-brief.md"),
      path.join(paths.inputDir, "product-brief.md")
    );

    // 2. Recon & Compile (<5-min Aha Moment -> SSOT + brand_context.json + ALL1 Chat Bowtie KB)
    await runCli(
      ["compile", "--cogs", "0.28", "--cod-return", "0.15", "--replenish-days", "30"],
      tempRoot
    );

    // 3. Export 5-Hook Storyboard Batch for Tier 2 ALL1 WorkFlow (JSON + Excel CSV)
    const wfExport = await exportWorkflowBatch(paths.brandRoot, {
      batchId: "batch-launch-01",
      brandSlug: "anthao-derma",
      createdAt: "2026-11-25T00:00:00.000Z",
      items: [
        {
          scriptId: "script-main-01",
          cellId: "MA-H1-A",
          funnelStage: "SEE",
          persuasionModel: "PAS",
          totalDurationSec: 35,
          hookVariants: [
            {
              variantId: "H1",
              tactic: "COST_LOSS",
              visualOpen: "Ba lọ mỹ phẩm dở dang xếp trên kệ phòng tắm",
              ttsOpen: "Tốn tiền triệu đổi mỹ phẩm mà hai má vẫn sần đỏ?",
              onscreenOpen: "Thủ phạm từ nền cồn khô"
            },
            {
              variantId: "H2",
              tactic: "TIMEFRAME_14D",
              visualOpen: "Lịch để bàn khoanh tròn mốc 14 ngày",
              ttsOpen: "Tối giản chu trình hai tuần cho làn da nhạy cảm",
              onscreenOpen: "Êm dịu không bong vảy"
            },
            {
              variantId: "H3",
              tactic: "OFFICE_AC_SITUATION",
              visualOpen: "Dân văn phòng ngồi trước màn hình dưới máy lạnh",
              ttsOpen: "Ngồi điều hòa tám tiếng làm da vừa khô vừa đổ dầu?",
              onscreenOpen: "Giải pháp giữ ẩm vùng chữ T"
            },
            {
              variantId: "H4",
              tactic: "MECHANISM_CLOSEUP",
              visualOpen: "Giọt tinh chất thấm nhanh trên nền da tay",
              ttsOpen: "Khác biệt nằm ở màng bọc phân tử giải phóng chậm",
              onscreenOpen: "Không châm chích khi mới thoa"
            },
            {
              variantId: "H5",
              tactic: "DAILY_COST_BREAKDOWN",
              visualOpen: "So sánh ly trà sữa với 2 giọt serum mỗi tối",
              ttsOpen: "Chưa tới mười một nghìn mỗi ngày cho bước làm dịu chuẩn",
              onscreenOpen: "1 lọ 30ml dùng trọn 30 ngày"
            }
          ],
          bodyScenes: [
            {
              sceneIndex: 1,
              durationSec: 22,
              visualAction: "Thoa 2 giọt serum buổi tối sau bước rửa mặt dịu nhẹ",
              ttsLine: "Công thức không cồn khô đã qua kiểm nghiệm da liễu trên 50 tình nguyện viên tại TP.HCM.",
              onscreenText: "Kiểm nghiệm trên 50 người thật",
              assetHint: "lab-report"
            }
          ],
          ctaText: "Nhắn tin ngay để nhận phác đồ chăm da theo tình trạng thực tế",
          firstCommentFaq: "1. Bầu dùng được không? Cần hỏi bác sĩ theo cơ địa. 2. Đổi trả 7 ngày minh bạch."
        }
      ]
    });
    expect(wfExport.totalHookVideoCombinations).toBe(5);

    // 4. Publish approved post via Tier 3 All1 Browser MCP -> records postUrl into ad-matrix.json
    const browser = new All1BrowserClient({ endpointUrl: browserMcpUrl });
    const pub = await browser.publishApprovedPagePost(paths.brandRoot, {
      humanApproved: true,
      profileId: "prof-chrome-1",
      targetUrl: "https://www.facebook.com/anthao.lab",
      cellId: "MA-H1-A",
      content: "Tối giản chu trình 14 đêm cho da dầu nhạy cảm ngồi máy lạnh.",
      imagePaths: [],
      firstCommentFaq: "1. Không cồn khô. 2. Chính sách hoàn đổi trong 7 ngày."
    });
    expect(pub.status).toBe("PUBLISHED");

    // 5. Diagnose real Meta Ads CSV -> graduates MA-H1-A, kills MA-H3-C, and updates winning-priors.json
    await runCli(
      ["diagnose-ads", "--csv", path.join(fixtureDir, "meta-ads-sample.csv"), "--tcpl", "100000"],
      tempRoot
    );
    const priors = JSON.parse(
      await fs.readFile(path.join(paths.memoryDir, "winning-priors.json"), "utf8")
    );
    expect(priors.rules.some((r: { cellId: string; verdict: string }) => r.cellId === "MA-H1-A" && r.verdict === "WINNER")).toBe(true);
    expect(priors.blockedAngles.some((b: string) => b.startsWith("MA-H3-C"))).toBe(true);

    // 6. Sync Tier 4 ALL1 Chat VoC back into memory without mutating SSOT
    const chatSync = await ingestAll1ChatFeedback(paths.brandRoot, {
      source: "ALL1_CHAT_EOD",
      newCustomerQuotes: [{ category: "OBJECTION", quote: "Da mới nặn mụn hôm qua bôi được chưa shop?" }],
      unansweredQuestions: ["Da mới nặn mụn hôm qua bôi được chưa shop?"],
      lostDealReasons: ["Muốn mua trực tiếp tại cửa hàng"]
    });
    expect(chatSync.addedVocIds).toContain("VOC-O01");

    // 7. Gatekeeper 3 Red-Line Tests + Brain Lint must exit 100% clean
    process.exitCode = 0;
    await runCli(["gatekeeper"], tempRoot);
    expect(process.exitCode).toBe(0);
  });
});

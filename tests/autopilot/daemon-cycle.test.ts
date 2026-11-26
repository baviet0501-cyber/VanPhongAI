import { describe, it, expect, beforeEach, afterEach } from "vitest";
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { initBrandVault, setActiveBrand } from "../../src/brain/vault.js";
import { runBrandAutoRecon } from "../../src/onboarding/auto-recon.js";
import { compileBrandBrain } from "../../src/onboarding/brand-compiler.js";
import { runOnSiteSetupWizard } from "../../src/cli/setup-wizard.js";
import { enqueueRemoteOwnerCommand, readOwnerInbox } from "../../src/autopilot/owner-inbox.js";
import { saveTrustLadder } from "../../src/autopilot/draft-queue-and-trust.js";
import { runAutopilotCycleOnce } from "../../src/autopilot/daemon-runner.js";
import { saveTwoTierConnections } from "../../src/office-server/connections-manager.js";

describe("24/7 Autonomous Autopilot Cycle Engine (9Router + WorkFlow + Browser + Meta Ads Escalation)", () => {
  let tempRoot: string;
  let brandRoot: string;
  let mockServer: http.Server;
  let routerUrl: string;
  let browserMcpUrl: string;

  beforeEach(async () => {
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-p2-daemon-"));
    const paths = await initBrandVault(tempRoot, "serum-acne");
    await setActiveBrand(tempRoot, "serum-acne");
    brandRoot = paths.brandRoot;

    await fs.writeFile(
      path.join(paths.inputDir, "brief.md"),
      "# Thương hiệu: DermaCalm\nNgành: Mỹ phẩm serum dầu mụn mua lặp lại\n- SKU: SRM-30 | Tên: Serum 30ml | Giá bán: 300000\n",
      "utf8"
    );
    const audit = await runBrandAutoRecon(brandRoot);
    await compileBrandBrain(brandRoot, audit, { brandSlug: "serum-acne" });

    mockServer = http.createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const ch of req) chunks.push(ch as Buffer);
      const raw = Buffer.concat(chunks).toString("utf8");
      res.setHeader("Content-Type", "application/json");

      // 1. Mock 9Router /v1/chat/completions
      if (req.url?.includes("/chat/completions")) {
        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    cellId: "MA-H1-A",
                    postCaption: "Tối giản 2 bước buổi tối cho làn da dầu ngồi điều hòa 8 tiếng.",
                    firstCommentFaq: "1. Không cồn khô. 2. Đổi trả minh bạch trong 7 ngày.",
                    crossReviewScore: 8.8,
                    hookVariants: [
                      {
                        variantId: "H1",
                        tactic: "OFFICE_AC",
                        visualOpen: "Nhân viên văn phòng ngồi dưới điều hòa lạnh",
                        ttsOpen: "Ngồi máy lạnh tám tiếng làm da vừa khô vừa đổ dầu?",
                        onscreenOpen: "Cân bằng ẩm vùng chữ T"
                      },
                      {
                        variantId: "H2",
                        tactic: "COST_LOSS",
                        visualOpen: "Ba lọ mỹ phẩm dở dang trên bàn",
                        ttsOpen: "Đổi nhiều loại đắt tiền mà hai bên cánh mũi vẫn rát?",
                        onscreenOpen: "Khác biệt ở màng bọc phân tử"
                      },
                      {
                        variantId: "H3",
                        tactic: "TIMEFRAME",
                        visualOpen: "Lịch bàn khoanh mốc 14 ngày",
                        ttsOpen: "Nhật ký hai tuần tối giản chu trình buổi tối",
                        onscreenOpen: "Êm dịu không bong vảy"
                      },
                      {
                        variantId: "H4",
                        tactic: "DAILY_COST",
                        visualOpen: "Nhỏ hai giọt tinh chất trong suốt",
                        ttsOpen: "Mỗi ngày mười nghìn đồng cho bước làm dịu chuẩn",
                        onscreenOpen: "Một lọ 30ml dùng trọn tháng"
                      },
                      {
                        variantId: "H5",
                        tactic: "TEXTURE_PROOF",
                        visualOpen: "Thoa nhẹ tinh chất thấm nhanh trên mu bàn tay",
                        ttsOpen: "Thấm gọn sau ba mươi giây không gây bết dính gối",
                        onscreenOpen: "0% hương liệu tổng hợp"
                      }
                    ],
                    bodyTtsLine: "Công thức BHA bọc phân tử làm dịu nhẹ nhàng không gây châm chích.",
                    bodyVisualAction: "Cận cảnh thoa tinh chất vùng chữ T buổi tối",
                    bodyOnscreenText: "Êm dịu cho da nhạy cảm",
                    ctaText: "Nhắn tin ngay để nhận hướng dẫn theo tình trạng da"
                  })
                }
              }
            ]
          })
        );
        return;
      }

      // 2. Mock All1 Browser /mcp
      const rpc = JSON.parse(raw);
      const tool = rpc.params?.name;
      const args = rpc.params?.arguments ?? {};
      if (tool === "all1_list_profiles") {
        res.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id: rpc.id,
            result: {
              structuredContent: {
                profiles: [{ id: "prof-main-1", name: "DermaCalm Page", browserType: "chrome", health: "live" }]
              }
            }
          })
        );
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
              runId: "run-auto-1",
              status: "completed",
              postUrl: "https://www.facebook.com/dermacalm/posts/555666"
            }
          }
        })
      );
    });

    await new Promise<void>((resolve) => mockServer.listen(0, "127.0.0.1", () => resolve()));
    const addr = mockServer.address();
    const port = typeof addr === "object" && addr ? addr.port : 20128;
    routerUrl = `http://127.0.0.1:${port}/v1`;
    browserMcpUrl = `http://127.0.0.1:${port}/mcp`;

    await runOnSiteSetupWizard(tempRoot, {
      enableTelegram: false,
      nineRouterBaseUrl: routerUrl
    });
    await saveTrustLadder(brandRoot, {
      brandSlug: "serum-acne",
      consecutiveCleanApprovals: 10,
      trustThreshold: 10,
      totalApprovedClean: 10,
      totalEdited: 0,
      totalRejected: 0,
      autoPublishUnlocked: true,
      updatedAt: new Date().toISOString()
    });
    await saveTwoTierConnections(tempRoot, "serum-acne", {
      brand: {
        browserProfileId: "prof-main-1",
        browserProfileName: "DermaCalm Page",
        targetPageUrl: "https://www.facebook.com/dermacalm"
      }
    });
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => mockServer.close(() => resolve()));
    await fs.rm(tempRoot, { recursive: true, force: true });
  });

  it("runs a complete hands-free 24/7 cycle: consumes Owner command, auto-exports WorkFlow, auto-publishes clean post, and escalates losing Meta Ads >1.5x TCPL", async () => {
    await enqueueRemoteOwnerCommand(
      brandRoot,
      "Ưu tiên làm nội dung cho dân văn phòng ngồi điều hòa",
      "CLI"
    );

    const importsDir = path.join(brandRoot, "campaigns", "imports");
    await fs.mkdir(importsDir, { recursive: true });
    await fs.writeFile(
      path.join(importsDir, "latest-meta-ads.csv"),
      [
        "Tên quảng cáo,Số tiền đã chi tiêu (VND),Lượt hiển thị,Số lần nhấp liên kết ra bên ngoài,Lượt phát video trong tối thiểu 3 giây,Kết quả,Khách hàng tiềm năng đạt chuẩn,Tần suất,Số ngày chạy",
        '"[MA-H2-C] Góc cũ chi phí đắt","750.000","20.000","180","4.500","4","3","2,1","14"'
      ].join("\n"),
      "utf8"
    );

    const summary = await runAutopilotCycleOnce(tempRoot, {
      browserMcpUrl,
      targetPageUrl: "https://www.facebook.com/dermacalm",
      tcplOverrideVnd: 100_000
    });

    expect(summary.consumedOwnerCommands).toBe(1);
    expect(summary.workflowExported).toBe(true);
    expect(summary.publishedPostUrl).toBe("https://www.facebook.com/dermacalm/posts/555666");
    expect(summary.adsEscalationsTriggered).toBe(1);

    const inbox = await readOwnerInbox(brandRoot);
    expect(inbox.ownerCommands[0]!.processed).toBe(true);
    // Only the losing ad (>1.5x TCPL: 750k / 3 = 250k > 150k) woke up the Owner; the clean post went live silently!
    expect(inbox.escalations).toHaveLength(1);
    expect(inbox.escalations[0]!.type).toBe("LIVE_AD_BUDGET_OR_LOSS_BREACH");
  });
});

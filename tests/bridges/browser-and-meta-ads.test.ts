import { describe, it, expect, beforeEach, afterEach } from "vitest";
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { initBrandVault } from "../../src/brain/vault.js";
import { runBrandAutoRecon } from "../../src/onboarding/auto-recon.js";
import { compileBrandBrain } from "../../src/onboarding/brand-compiler.js";
import {
  All1BrowserClient,
  RedLineSecurityError
} from "../../src/bridges/all1-browser-client.js";
import {
  parseMetaAdsCsv,
  diagnoseBrandMetaAdsFromCsv,
  buildPausedCampaignDraftPayload
} from "../../src/bridges/meta-ads-connector.js";

describe("Tier 3 Native All1 Browser MCP Client & Meta Ads Connector", () => {
  let tempRoot: string;
  let brandRoot: string;
  let server: http.Server;
  let mcpUrl: string;
  let simulateCheckpoint = false;

  beforeEach(async () => {
    simulateCheckpoint = false;
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-tier3-test-"));
    const paths = await initBrandVault(tempRoot, "serum-acne");
    brandRoot = paths.brandRoot;

    await fs.writeFile(
      path.join(paths.inputDir, "brief.md"),
      "# Thương hiệu: DermaCalm\nNgành: Mỹ phẩm serum dầu mụn\n- SKU: SRM-30 | Tên: Serum 30ml | Giá bán: 300000\n",
      "utf8"
    );
    const audit = await runBrandAutoRecon(brandRoot);
    await compileBrandBrain(brandRoot, audit, { brandSlug: "serum-acne" });

    // Local mock server replicating profiledeck-pure-rust /mcp Streamable HTTP JSON-RPC
    server = http.createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const ch of req) chunks.push(ch as Buffer);
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      const toolName = body.params?.name;
      const args = body.params?.arguments ?? {};

      res.setHeader("Content-Type", "application/json");

      if (toolName === "all1_list_profiles") {
        res.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id: body.id,
            result: {
              structuredContent: {
                profiles: [
                  { id: "prof-firefox-1", name: "FF Page", browserType: "firefox", health: "live" },
                  { id: "prof-dead-1", name: "Broken Chrome", browserType: "chrome", health: "dead" },
                  { id: "prof-chrome-main", name: "DermaCalm Official Page", browserType: "chrome", health: "live" }
                ]
              }
            }
          })
        );
        return;
      }

      if (toolName === "all1_api_request") {
        if (args.path === "/api/v1/automation/media" && args.method === "POST") {
          // Enforce exact Rust rule: block disk "path" with 403 when called via external MCP!
          if ("path" in (args.body ?? {})) {
            res.statusCode = 403;
            res.end(JSON.stringify({ error: "path forbidden when from_ui=false" }));
            return;
          }
          if (!args.body?.dataBase64) {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: "missing dataBase64" }));
            return;
          }
          res.end(
            JSON.stringify({
              jsonrpc: "2.0",
              id: body.id,
              result: { structuredContent: { id: "media-uuid-001" } }
            })
          );
          return;
        }

        if (args.path === "/api/v1/automation/scenarios/validate") {
          res.end(
            JSON.stringify({
              jsonrpc: "2.0",
              id: body.id,
              result: { structuredContent: { valid: true } }
            })
          );
          return;
        }

        if (args.path === "/api/v1/automation/runs") {
          if (simulateCheckpoint) {
            res.end(
              JSON.stringify({
                jsonrpc: "2.0",
                id: body.id,
                result: {
                  structuredContent: {
                    runId: "run-chk",
                    status: "failed",
                    errorCode: "checkpoint_956",
                    postUrl: null
                  }
                }
              })
            );
            return;
          }

          res.end(
            JSON.stringify({
              jsonrpc: "2.0",
              id: body.id,
              result: {
                structuredContent: {
                  runId: "run-ok-01",
                  status: "completed",
                  postUrl: "https://www.facebook.com/dermacalm/posts/99887766"
                }
              }
            })
          );
          return;
        }
      }

      res.statusCode = 404;
      res.end(JSON.stringify({ error: "unknown tool" }));
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : 47860;
    mcpUrl = `http://127.0.0.1:${port}/mcp`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await fs.rm(tempRoot, { recursive: true, force: true });
  });

  it("filters Chrome+live profiles, blocks unapproved publish, uploads via dataBase64, records postUrl, and halts on checkpoint_956", async () => {
    const client = new All1BrowserClient({ endpointUrl: mcpUrl, apiKey: "test-key" });
    const eligible = await client.listEligiblePageProfiles("He_Thong_Fanpage");
    expect(eligible).toHaveLength(1);
    expect(eligible[0]!.id).toBe("prof-chrome-main");

    const sampleImgPath = path.join(tempRoot, "banner.png");
    await fs.writeFile(sampleImgPath, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));

    // Unapproved publish must throw RedLineSecurityError
    await expect(
      client.publishApprovedPagePost(brandRoot, {
        humanApproved: false,
        profileId: "prof-chrome-main",
        targetUrl: "https://www.facebook.com/dermacalm",
        cellId: "MA-H1-A",
        content: "2 tuần làm dịu vùng chữ T cho da dầu nhạy cảm.",
        imagePaths: [sampleImgPath],
        firstCommentFaq: "1. Không cồn khô. 2. Đổi trả trong 7 ngày."
      })
    ).rejects.toThrow(RedLineSecurityError);

    // Approved publish succeeds with dataBase64 and writes postUrl into ad-matrix.json
    const pub = await client.publishApprovedPagePost(brandRoot, {
      humanApproved: true,
      profileId: "prof-chrome-main",
      targetUrl: "https://www.facebook.com/dermacalm",
      cellId: "MA-H1-A",
      content: "2 tuần làm dịu vùng chữ T cho da dầu nhạy cảm.",
      imagePaths: [sampleImgPath],
      firstCommentFaq: "1. Không cồn khô. 2. Đổi trả trong 7 ngày."
    });
    expect(pub.status).toBe("PUBLISHED");
    expect(pub.postUrl).toBe("https://www.facebook.com/dermacalm/posts/99887766");

    // Simulate Facebook security checkpoint -> immediate deterministic halt without retry
    simulateCheckpoint = true;
    const chk = await client.publishApprovedPagePost(brandRoot, {
      humanApproved: true,
      profileId: "prof-chrome-main",
      targetUrl: "https://www.facebook.com/dermacalm",
      cellId: "MA-H1-B",
      content: "Nhật ký 14 ngày tối giản chu trình chăm da.",
      imagePaths: [],
      firstCommentFaq: "FAQ chính hãng"
    });
    expect(chk.status).toBe("HALTED_SECURITY_CHECKPOINT");
  });

  it("parses Vietnamese Meta Ads CSV, updates winning-priors.json, and hard-locks draft campaigns to PAUSED", async () => {
    const vnCsv = [
      "\uFEFFTên quảng cáo,Số tiền đã chi tiêu (VND),Lượt hiển thị,Số lần nhấp liên kết ra bên ngoài,Lượt phát video trong tối thiểu 3 giây,Kết quả,Khách hàng tiềm năng đạt chuẩn,Tần suất,Số ngày chạy",
      '"[MA-H1-A] Hook Contrarian Chi Phí","540.000","25.000","480","9.200","8","6","1,5","15"',
      '"[MA-H2-C] Hook Hỏi Chung Chung","450.000","12.000","45","1.400","0","0","1,8","10"'
    ].join("\n");

    const rows = parseMetaAdsCsv(vnCsv, { dailySetBudget: 400_000, activeAdsInSet: 2 });
    expect(rows).toHaveLength(2);
    expect(rows[0]!.cellId).toBe("MA-H1-A");
    expect(rows[0]!.spend).toBe(540_000);
    expect(rows[0]!.frequency).toBeCloseTo(1.5, 2);

    const diag = await diagnoseBrandMetaAdsFromCsv(brandRoot, vnCsv, {
      tcplOverride: 100_000,
      dailySetBudget: 400_000,
      activeAdsInSet: 2
    });
    expect(diag.decisions.find((d) => d.cellId === "MA-H1-A")?.action).toBe("GRADUATE_TO_SCALING_CBO");
    expect(diag.decisions.find((d) => d.cellId === "MA-H2-C")?.action).toBe("ABANDON_CONCEPT");

    // Hard-lock PAUSED status on Meta Ads draft creation
    expect(() =>
      buildPausedCampaignDraftPayload({
        campaignName: "Test Campaign",
        dailyBudgetVnd: 300_000,
        existingPostId: "99887766",
        requestedStatus: "ACTIVE" as "PAUSED"
      })
    ).toThrow(RedLineSecurityError);

    const safeDraft = buildPausedCampaignDraftPayload({
      campaignName: "Test Campaign Safe",
      dailyBudgetVnd: 300_000,
      existingPostId: "99887766"
    });
    expect(safeDraft.campaign.status).toBe("PAUSED");
    expect(safeDraft.adSet.status).toBe("PAUSED");
    expect(safeDraft.ad.status).toBe("PAUSED");
  });
});

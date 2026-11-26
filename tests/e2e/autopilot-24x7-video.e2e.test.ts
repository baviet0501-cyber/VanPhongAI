import { describe, it, expect, beforeEach, afterEach } from "vitest";
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { runCli } from "../../src/cli/index.js";
import { getBrandPaths } from "../../src/brain/vault.js";
import { runAutopilotCycleOnce } from "../../src/autopilot/daemon-runner.js";
import { saveTrustLadder } from "../../src/autopilot/draft-queue-and-trust.js";
import { readOwnerInbox } from "../../src/autopilot/owner-inbox.js";
import { saveTwoTierConnections } from "../../src/office-server/connections-manager.js";

describe("Phase 2 E2E: Hands-Free 24/7 Autopilot Over 9Router + MP4 Video Reels + Native First-Comment", () => {
  let tempRoot: string;
  let mockServer: http.Server;
  let routerUrl: string;
  let browserMcpUrl: string;
  let uploadedMimeCheck: string | null = null;
  let receivedFirstComment: string | null = null;

  beforeEach(async () => {
    uploadedMimeCheck = null;
    receivedFirstComment = null;
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-p2-e2e-mp4-"));

    mockServer = http.createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const ch of req) chunks.push(ch as Buffer);
      const raw = Buffer.concat(chunks).toString("utf8");
      res.setHeader("Content-Type", "application/json");

      if (req.url?.includes("/chat/completions")) {
        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    cellId: "MA-H1-A",
                    postCaption: "Video Reels 35s: 2 bước làm dịu vùng chữ T cho dân văn phòng.",
                    firstCommentFaq: "1. Không cồn khô. 2. Đổi trả 7 ngày: https://anthao.vn",
                    crossReviewScore: 9.1,
                    hookVariants: [
                      {
                        variantId: "H1",
                        tactic: "AC_DRY_OILY",
                        visualOpen: "Dân văn phòng ngồi trước máy tính dưới điều hòa",
                        ttsOpen: "Ngồi máy lạnh tám tiếng làm da vừa khô vừa bóng dầu?",
                        onscreenOpen: "Cân bằng ẩm vùng chữ T"
                      },
                      {
                        variantId: "H2",
                        tactic: "COST_WASTE",
                        visualOpen: "Ba lọ serum dở dang trên bàn trang điểm",
                        ttsOpen: "Đổi nhiều loại đắt tiền mà hai má vẫn châm chích?",
                        onscreenOpen: "Khác biệt ở màng bọc phân tử"
                      },
                      {
                        variantId: "H3",
                        tactic: "TIMELINE_14D",
                        visualOpen: "Lịch bàn khoanh tròn ngày thứ 14",
                        ttsOpen: "Hai tuần tối giản chu trình buổi tối không bong tróc",
                        onscreenOpen: "Êm dịu cho da nhạy cảm"
                      },
                      {
                        variantId: "H4",
                        tactic: "COST_PER_DAY",
                        visualOpen: "Nhỏ hai giọt tinh chất trong suốt lên tay",
                        ttsOpen: "Chưa tới mười một nghìn mỗi ngày cho bước làm dịu",
                        onscreenOpen: "Lọ 30ml dùng trọn 30 ngày"
                      },
                      {
                        variantId: "H5",
                        tactic: "FAST_ABSORB",
                        visualOpen: "Thoa nhẹ tinh chất thấm gọn sau 30 giây",
                        ttsOpen: "Thấm nhanh không bết dính gối khi đi ngủ",
                        onscreenOpen: "0% hương liệu tổng hợp"
                      }
                    ],
                    bodyTtsLine: "Tinh chất đã qua kiểm nghiệm da liễu trên 50 tình nguyện viên tại TP.HCM.",
                    bodyVisualAction: "Cận cảnh thoa tinh chất buổi tối",
                    bodyOnscreenText: "Kiểm nghiệm trên 50 tình nguyện viên",
                    ctaText: "Nhắn tin ngay để nhận hướng dẫn theo tình trạng da"
                  })
                }
              }
            ]
          })
        );
        return;
      }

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
                profiles: [{ id: "prof-chrome-1", name: "AnThao Page", browserType: "chrome", health: "live" }]
              }
            }
          })
        );
        return;
      }

      if (tool === "all1_api_request" && args.path === "/api/v1/automation/media") {
        const b64 = String(args.body?.dataBase64 ?? "");
        const decoded = Buffer.from(b64, "base64");
        if (decoded.length >= 12 && decoded.subarray(4, 8).toString("ascii") === "ftyp") {
          uploadedMimeCheck = "video/mp4";
        }
        res.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id: rpc.id,
            result: { structuredContent: { id: "media-mp4-001", mimeType: uploadedMimeCheck } }
          })
        );
        return;
      }

      if (tool === "all1_api_request" && args.path === "/api/v1/automation/scenarios/validate") {
        receivedFirstComment = args.body?.input?.firstComment ?? null;
        res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id, result: { structuredContent: { valid: true } } }));
        return;
      }

      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          id: rpc.id,
          result: {
            structuredContent: {
              runId: "run-reel-01",
              status: "completed",
              postUrl: "https://www.facebook.com/anthao/reel/99001122"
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
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => mockServer.close(() => resolve()));
    await fs.rm(tempRoot, { recursive: true, force: true });
  });

  it("runs setup with Telegram opted-out, auto-publishes MP4 Reel + native firstComment via All1 Browser, and keeps Owner Inbox quiet until needed", async () => {
    const fixtureDir = path.resolve(process.cwd(), "tests", "fixtures", "sample-brand");

    await runCli(["setup", "--telegram", "false", "--9router-url", routerUrl], tempRoot);
    await runCli(["init-brand", "anthao-derma"], tempRoot);

    const paths = getBrandPaths(tempRoot, "anthao-derma");
    await fs.copyFile(
      path.join(fixtureDir, "product-brief.md"),
      path.join(paths.inputDir, "product-brief.md")
    );
    await runCli(["compile", "--cogs", "0.28", "--cod-return", "0.15", "--replenish-days", "30"], tempRoot);
    await saveTrustLadder(paths.brandRoot, {
      brandSlug: "anthao-derma",
      consecutiveCleanApprovals: 10,
      trustThreshold: 10,
      totalApprovedClean: 10,
      totalEdited: 0,
      totalRejected: 0,
      autoPublishUnlocked: true,
      updatedAt: new Date().toISOString()
    });
    await saveTwoTierConnections(tempRoot, "anthao-derma", {
      brand: {
        browserProfileId: "prof-chrome-1",
        browserProfileName: "AnThao Page",
        targetPageUrl: "https://www.facebook.com/anthao"
      }
    });

    // Create a valid ISO-BMFF MP4 file (ftyp mp42 header) representing ALL1 WorkFlow rendered video
    const sampleMp4Path = path.join(tempRoot, "rendered-reel.mp4");
    await fs.writeFile(
      sampleMp4Path,
      Buffer.from([
        0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32,
        0x00, 0x00, 0x00, 0x00, 0x69, 0x73, 0x6f, 0x6d, 0x6d, 0x70, 0x34, 0x32
      ])
    );

    const cycle = await runAutopilotCycleOnce(tempRoot, {
      browserMcpUrl,
      targetPageUrl: "https://www.facebook.com/anthao",
      mediaPaths: [sampleMp4Path]
    });

    expect(cycle.workflowExported).toBe(true);
    expect(cycle.publishedPostUrl).toBe("https://www.facebook.com/anthao/reel/99001122");
    expect(uploadedMimeCheck).toBe("video/mp4");
    expect(receivedFirstComment).toContain("https://anthao.vn");

    // Because everything passed the 3-layer gate and there were no losing ads, Owner was NOT bothered!
    const inbox = await readOwnerInbox(paths.brandRoot);
    expect(inbox.escalations).toHaveLength(0);
  });
});

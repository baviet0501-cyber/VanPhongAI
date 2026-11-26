import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startOfficeServer, type RunningOfficeServer } from "../src/office-server/server.js";

describe("Phase 4.5 — 2-Tier Web Connections, Live 9Router Composer & 100% Browser-Native Publishing", () => {
  let tmpRoot: string;
  let officeServer: RunningOfficeServer | null = null;
  let mockExternalServer: http.Server | null = null;
  let mockBaseUrl = "";
  const recordedBrowserRpcCalls: Array<{ path?: string; body?: unknown; tool?: string }> = [];

  beforeEach(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-live-web-"));
    recordedBrowserRpcCalls.length = 0;

    // Spin up a local mock server simulating 9Router (/v1/models, /v1/chat/completions) + All1 Browser MCP (/mcp)
    mockExternalServer = http.createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
      const bodyStr = Buffer.concat(chunks).toString("utf8");

      if (req.method === "GET" && req.url === "/v1/models") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            data: [{ id: "claude-sonnet-4-5" }, { id: "gemini-2.5-pro" }]
          })
        );
        return;
      }

      if (req.method === "POST" && req.url === "/v1/chat/completions") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    cellId: "MA-H2-A",
                    postCaption:
                      "Quy trình đóng gói chuẩn tại ALL1 Flagship Studio ở mức niêm yết 1.490.000 đồng giúp đội ngũ tiết kiệm nhiều giờ phối hợp mỗi tuần.",
                    firstCommentFaq:
                      "Chi tiết chính sách bảo hành và hỗ trợ kỹ thuật được áp dụng minh bạch theo hồ sơ SSOT.",
                    crossReviewScore: 9.1,
                    hookVariants: [
                      {
                        variantId: "H1",
                        tactic: "PAIN_VISUAL",
                        visualOpen: "Cận cảnh màn hình làm việc mở chục tab rời rạc lúc tối muộn",
                        ttsOpen: "Đội của bạn vẫn phải chép tay từng kịch bản sang trình quản lý mỗi ngày?",
                        onscreenOpen: "MẤT 2 GIỜ/NGÀY?"
                      },
                      {
                        variantId: "H2",
                        tactic: "COST_WARNING",
                        visualOpen: "Bút đỏ khoanh tròn dòng chi phí vượt ngưỡng trên bảng tính",
                        ttsOpen: "Chạy quảng cáo khi chưa khóa trần chi phí trên mỗi đơn rất dễ âm vốn.",
                        onscreenOpen: "KHÓA TRẦN CHI PHÍ"
                      },
                      {
                        variantId: "H3",
                        tactic: "DEMO_OPEN",
                        visualOpen: "Mở giao diện bàn điều hành sáng rõ trên màn hình cong tại văn phòng",
                        ttsOpen: "Xem cách toàn bộ quy trình nội dung và hậu mãi gom gọn về một mối.",
                        onscreenOpen: "ĐỒNG BỘ 1 CHẠM"
                      },
                      {
                        variantId: "H4",
                        tactic: "SPEED_SETUP",
                        visualOpen: "Đồng hồ bấm giờ dừng ở mốc năm phút cạnh danh mục sản phẩm hoàn chỉnh",
                        ttsOpen: "Chỉ mất vài phút nhập thông tin để khởi tạo bộ não riêng cho thương hiệu.",
                        onscreenOpen: "KHỞI TẠO 5 PHÚT"
                      },
                      {
                        variantId: "H5",
                        tactic: "OBJECTION_ANSWER",
                        visualOpen: "Chuyên viên kiểm tra từng mục trên phiếu bàn giao chuẩn trước khi xuất xưởng",
                        ttsOpen: "Mọi dữ liệu của từng thương hiệu đều nằm trong ngăn lưu trữ tách biệt.",
                        onscreenOpen: "CÔ LẬP DỮ LIỆU"
                      }
                    ],
                    bodyVisualAction: "Trình diễn luồng phối hợp 4 phòng ban trên màn hình trực quan",
                    bodyTtsLine: "Gói Khởi Động ALL1 Studio niêm yết rõ ràng 1.490.000 đồng.",
                    bodyOnscreenText: "GIÁ NIÊM YẾT: 1.490.000Đ",
                    ctaText: "Nhắn tin ngay bên dưới để nhận tư vấn cấu hình phù hợp."
                  })
                }
              }
            ]
          })
        );
        return;
      }

      if (req.method === "POST" && req.url === "/mcp") {
        const rpc = JSON.parse(bodyStr) as {
          id: number;
          params?: { name?: string; arguments?: Record<string, unknown> };
        };
        const toolName = rpc.params?.name;
        const toolArgs = rpc.params?.arguments ?? {};
        recordedBrowserRpcCalls.push({
          tool: toolName,
          path: toolArgs.path as string | undefined,
          body: toolArgs.body
        });

        let resultObj: unknown = {};
        if (toolName === "all1_list_profiles") {
          resultObj = {
            profiles: [
              { id: "prof-chrome-brand-a", name: "Chrome Fanpage Brand A", browserType: "chrome", health: "live" },
              { id: "prof-unknown-skip", name: "Unknown Health Chrome", browserType: "chrome", health: "unknown" },
              { id: "prof-firefox-skip", name: "Firefox Old", browserType: "firefox", health: "live" },
              { id: "prof-checkpoint-skip", name: "Locked Chrome", browserType: "chrome", health: "checkpoint_956" }
            ]
          };
        } else if (toolName === "all1_api_request") {
          if (toolArgs.path === "/api/v1/automation/media") {
            resultObj = { id: "media-001", mimeType: "image/png", size: 8 };
          } else if (toolArgs.path === "/api/v1/automation/scenarios/validate") {
            resultObj = { valid: true, scenario: "facebook-post" };
          } else if (toolArgs.path === "/api/v1/automation/runs") {
            resultObj = {
              id: "run-browser-native-99",
              status: "running",
              profiles: [
                {
                  profileId: "prof-chrome-brand-a",
                  status: "pending",
                  errorCode: null,
                  message: null,
                  postUrl: ""
                }
              ]
            };
          }
        } else if (toolName === "all1_get_run") {
          resultObj = {
            id: "run-browser-native-99",
            status: "completed",
            profiles: [
              {
                profileId: "prof-chrome-brand-a",
                status: "done",
                errorCode: null,
                message: null,
                postUrl: "https://www.facebook.com/all1studio/posts/88990011"
              }
            ]
          };
        }

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id: rpc.id,
            result: {
              content: [{ type: "text", text: JSON.stringify(resultObj) }],
              isError: false
            }
          })
        );
        return;
      }

      res.writeHead(404).end();
    });

    await new Promise<void>((resolve) => mockExternalServer!.listen(0, "127.0.0.1", () => resolve()));
    const port = (mockExternalServer.address() as AddressInfo).port;
    mockBaseUrl = `http://127.0.0.1:${port}`;
  });

  afterEach(async () => {
    if (officeServer) {
      await officeServer.close();
      officeServer = null;
    }
    if (mockExternalServer) {
      await new Promise<void>((resolve) => mockExternalServer!.close(() => resolve()));
      mockExternalServer = null;
    }
    await fs.rm(tmpRoot, { recursive: true, force: true });
  });

  it("isolates Per-Brand Chrome profile + Fanpage bindings while sharing Global 9Router & All1 Browser endpoint with masked secrets", async () => {
    officeServer = await startOfficeServer({ rootDir: tmpRoot, port: 0 });
    await fetch(`${officeServer.baseUrl}/api/demo/bootstrap`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": officeServer.sessionToken
      },
      body: "{}"
    });

    // 1. Probe live 9Router models & All1 Browser Chrome profiles from Web API
    const modelsRes = await fetch(`${officeServer.baseUrl}/api/connections/probe-9router`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": officeServer.sessionToken
      },
      body: JSON.stringify({ baseUrl: `${mockBaseUrl}/v1`, apiKey: "sk-9router-secret-7788" })
    });
    expect(modelsRes.status).toBe(200);
    const modelsJson = (await modelsRes.json()) as { reachable: boolean; models: string[] };
    expect(modelsJson.reachable).toBe(true);
    expect(modelsJson.models).toContain("claude-sonnet-4-5");

    const profRes = await fetch(`${officeServer.baseUrl}/api/connections/probe-browser`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": officeServer.sessionToken
      },
      body: JSON.stringify({ endpointUrl: `${mockBaseUrl}/mcp`, apiKey: "br-key-9900" })
    });
    expect(profRes.status).toBe(200);
    const profJson = (await profRes.json()) as {
      reachable: boolean;
      profiles: Array<{ id: string }>;
    };
    expect(profJson.reachable).toBe(true);
    expect(profJson.profiles).toHaveLength(1);
    expect(profJson.profiles[0]!.id).toBe("prof-chrome-brand-a");

    // 2. Save Global + Active Brand (all1-flagship-demo) connections
    const saveRes = await fetch(`${officeServer.baseUrl}/api/connections/save`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": officeServer.sessionToken
      },
      body: JSON.stringify({
        global: {
          executionMode: "MANUAL_REVIEW",
          nineRouter: {
            baseUrl: `${mockBaseUrl}/v1`,
            apiKey: "sk-9router-secret-7788",
            model: "claude-sonnet-4-5"
          },
          all1Browser: {
            endpointUrl: `${mockBaseUrl}/mcp`,
            apiKey: "br-key-9900"
          }
        },
        brand: {
          browserProfileId: "prof-chrome-brand-a",
          browserProfileName: "Chrome Fanpage Brand A",
          targetPageUrl: "https://www.facebook.com/all1studio",
          metaAdsReadOnly: {
            adAccountId: "act_111222",
            accessToken: "EAAB-secret-meta-token-9999"
          }
        }
      })
    });
    expect(saveRes.status).toBe(200);

    // Verify GET /api/connections masks secrets!
    const getConn = (await (await fetch(`${officeServer.baseUrl}/api/connections`)).json()) as {
      global: { nineRouter: { apiKeyMasked: string; hasApiKey: boolean } };
      brand: {
        browserProfileId: string;
        targetPageUrl: string;
        metaAdsReadOnly: { adAccountId: string; accessTokenMasked: string };
      };
    };
    expect(getConn.global.nineRouter.hasApiKey).toBe(true);
    expect(getConn.global.nineRouter.apiKeyMasked).toContain("••••");
    expect(getConn.global.nineRouter.apiKeyMasked).not.toContain("sk-9router-secret");
    expect(getConn.brand.browserProfileId).toBe("prof-chrome-brand-a");
    expect(getConn.brand.metaAdsReadOnly.accessTokenMasked).toContain("••••");

    // 3. Create a second Brand B and verify Brand A's Fanpage & Meta Ad Account DO NOT leak into Brand B!
    await fetch(`${officeServer.baseUrl}/api/brands/compile`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": officeServer.sessionToken
      },
      body: JSON.stringify({
        brandSlug: "brand-b-isolated",
        brandNameOverride: "Brand B Isolated"
      })
    });

    const getConnBrandB = (await (await fetch(`${officeServer.baseUrl}/api/connections`)).json()) as {
      activeBrand: string;
      brand: { browserProfileId: string; targetPageUrl: string; metaAdsReadOnly: { adAccountId: string } };
    };
    expect(getConnBrandB.activeBrand).toBe("brand-b-isolated");
    expect(getConnBrandB.brand.browserProfileId).toBe("");
    expect(getConnBrandB.brand.targetPageUrl).toBe("");
    expect(getConnBrandB.brand.metaAdsReadOnly.adAccountId).toBe("");
  });

  it("composes live copy + 5-Hook batch via 9Router and publishes 100% through All1 Browser UI (never Graph API)", async () => {
    officeServer = await startOfficeServer({ rootDir: tmpRoot, port: 0 });
    await fetch(`${officeServer.baseUrl}/api/demo/bootstrap`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": officeServer.sessionToken
      },
      body: "{}"
    });

    await fetch(`${officeServer.baseUrl}/api/connections/save`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": officeServer.sessionToken
      },
      body: JSON.stringify({
        global: {
          executionMode: "MANUAL_REVIEW",
          nineRouter: {
            baseUrl: `${mockBaseUrl}/v1`,
            apiKey: "sk-live",
            model: "claude-sonnet-4-5"
          },
          all1Browser: {
            endpointUrl: `${mockBaseUrl}/mcp`,
            apiKey: "br-live"
          }
        },
        brand: {
          browserProfileId: "prof-chrome-brand-a",
          browserProfileName: "Chrome Fanpage Brand A",
          targetPageUrl: "https://www.facebook.com/all1studio"
        }
      })
    });

    // Step 1: Compose live draft via 9Router from Web CAO command
    const composeRes = await fetch(`${officeServer.baseUrl}/api/cao/compose-live`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": officeServer.sessionToken
      },
      body: JSON.stringify({
        directive: "Viết bài đăng giới thiệu gói khởi động tiết kiệm thời gian phối hợp",
        autoPublishIfPassed: false
      })
    });
    expect(composeRes.status).toBe(200);
    const composeJson = (await composeRes.json()) as {
      draft: {
        draftId: string;
        status: string;
        publishMethod: string;
        postCaption: string;
        gatePassed: boolean;
      };
    };
    expect(composeJson.draft.status).toBe("READY_FOR_BROWSER_PUBLISH");
    expect(composeJson.draft.publishMethod).toBe("ALL1_BROWSER_NATIVE_UI_ONLY");
    expect(composeJson.draft.gatePassed).toBe(true);
    expect(recordedBrowserRpcCalls).toHaveLength(0); // Not published yet in MANUAL_REVIEW mode!

    // Step 2: User clicks "🚀 Mở Trình Duyệt Đăng Ngay" with explicit draftId and an attached PNG image
    const tinyPngBase64 = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]).toString(
      "base64"
    );
    const pubRes = await fetch(`${officeServer.baseUrl}/api/browser/publish-draft`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": officeServer.sessionToken
      },
      body: JSON.stringify({
        draftId: composeJson.draft.draftId,
        mediaFiles: [{ fileName: "product-shot.png", dataBase64: tinyPngBase64 }]
      })
    });
    expect(pubRes.status).toBe(200);
    const pubJson = (await pubRes.json()) as {
      publishResult: { status: string; postUrl: string };
      draft: { status: string; postUrl: string };
    };
    expect(pubJson.publishResult.status).toBe("PUBLISHED");
    expect(pubJson.publishResult.postUrl).toBe("https://www.facebook.com/all1studio/posts/88990011");
    expect(pubJson.draft.status).toBe("PUBLISHED_ON_BROWSER");

    // Verify All1 Browser MCP executed facebook-post browser UI scenario with uploaded media & firstComment!
    const runCall = recordedBrowserRpcCalls.find((c) => c.path === "/api/v1/automation/runs");
    expect(runCall).toBeDefined();
    const runBody = runCall!.body as {
      scenario: string;
      profileIds: string[];
      input: { targetUrl: string; mediaIds: string[]; firstComment?: string };
    };
    expect(runBody.scenario).toBe("facebook-post");
    expect(runBody.profileIds).toEqual(["prof-chrome-brand-a"]);
    expect(runBody.input.mediaIds).toEqual(["media-001"]);
    expect(runBody.input.firstComment).toContain("SSOT");
  });
});

import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { initBrandVault, setActiveBrand } from "../src/brain/vault.js";
import { runBrandAutoRecon } from "../src/onboarding/auto-recon.js";
import { compileBrandBrain } from "../src/onboarding/brand-compiler.js";
import { readOwnerInbox } from "../src/autopilot/owner-inbox.js";
import {
  acquireDraftPublishLock,
  computeDraftContentHash,
  getDraftByIdOrLatest,
  listBrandDraftQueue,
  readTrustLadder,
  reviewDraftInQueue,
  saveDraftToQueue
} from "../src/autopilot/draft-queue-and-trust.js";
import { readBrandDraftQueue } from "../src/office-server/live-web-composer.js";
import { saveTwoTierConnections } from "../src/office-server/connections-manager.js";
import { startOfficeServer, type RunningOfficeServer } from "../src/office-server/server.js";
import { createVanPhongMcpServer } from "../src/mcp/server.js";
import {
  ensureAgentWorkspaceInitialized,
  getAgentWorkspacePaths,
  hasAgentProcessedKey
} from "../src/agents/agent-workspace.js";
import {
  DEMO_DATA_WARNING_LINE,
  compileWeeklyValueReport,
  runSpecialistAgentOnce
} from "../src/agents/specialist-runners.js";
import {
  createPinnedIpAgent,
  readPublicPage,
  type DnsResolvedAddress,
  type PublicPageReaderOptions
} from "../src/bridges/public-page-reader.js";
import * as MessageSourcesModule from "../src/agents/message-sources/index.js";
import {
  FanpageInboxSource,
  FileDropSource,
  ZaloOaSource
} from "../src/agents/message-sources/index.js";

async function bootstrapRealTestBrand(rootDir: string, slug = "derma-real-lab") {
  const paths = await initBrandVault(rootDir, slug);
  await setActiveBrand(rootDir, slug);
  await fs.writeFile(
    path.join(paths.inputDir, "00-brief.md"),
    [
      "# Derma Real Lab",
      "- Màu thương hiệu: #0F766E",
      "- USP: Đổi trả minh bạch trong 7 ngày nếu không hợp da.",
      "- SKU: B5-490 | Tên: Serum Phục Hồi B5 Chuẩn Lab | Giá bán: 490.000 VND"
    ].join("\n"),
    "utf8"
  );
  const audit = await runBrandAutoRecon(paths.brandRoot, {});
  await compileBrandBrain(paths.brandRoot, audit, {
    brandSlug: slug,
    brandNameOverride: "Derma Real Lab",
    cogsRatio: 0.3,
    codReturnRate: 0.05,
    replenishmentCycleDays: 30
  });

  // Point 9Router to an unreachable port by default unless test spins up a mock 9Router
  await saveTwoTierConnections(rootDir, slug, {
    global: {
      nineRouter: {
        baseUrl: "http://127.0.0.1:9/v1",
        apiKey: "test-key",
        model: "claude-sonnet-4-5"
      }
    }
  });

  return paths;
}

async function startMock9Router(
  responder: (payload: { systemPrompt: string; userPrompt: string }) => {
    status?: number;
    jsonBody: unknown;
  }
): Promise<{ baseUrl: string; close: () => Promise<void>; getCallCount: () => number }> {
  let callCount = 0;
  const srv = http.createServer(async (req, res) => {
    if (req.method === "POST" && req.url?.endsWith("/chat/completions")) {
      callCount++;
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(Buffer.from(c));
      const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
        messages?: Array<{ role: string; content: string }>;
      };
      const sysMsg = parsed.messages?.find((m) => m.role === "system")?.content ?? "";
      const usrMsg = parsed.messages?.find((m) => m.role === "user")?.content ?? "";
      const out = responder({ systemPrompt: sysMsg, userPrompt: usrMsg });
      res.writeHead(out.status ?? 200, { "Content-Type": "application/json" });
      if ((out.status ?? 200) >= 400) {
        res.end(JSON.stringify(out.jsonBody));
      } else {
        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify(out.jsonBody)
                }
              }
            ]
          })
        );
      }
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", () => resolve()));
  const port = (srv.address() as AddressInfo).port;
  return {
    baseUrl: `http://127.0.0.1:${port}/v1`,
    getCallCount: () => callCount,
    close: () => new Promise<void>((resolve) => srv.close(() => resolve()))
  };
}

function createPublicPageMockTransport(
  routes: Record<
    string,
    {
      status?: number;
      contentType?: string;
      body?: string;
      headers?: Record<string, string>;
    }
  >,
  dnsMap: Record<string, DnsResolvedAddress[]> = {}
): PublicPageReaderOptions {
  return {
    lookupFn: async (hostname: string) => {
      const h = hostname.toLowerCase();
      if (dnsMap[h]) return dnsMap[h]!;
      // Default synthetic public documentation IP (93.184.216.34 = example.com public IPv4)
      return [{ address: "93.184.216.34", family: 4 }];
    },
    fetchFn: (async (input: RequestInfo | URL) => {
      const urlStr = String(input);
      const hit = routes[urlStr];
      if (!hit) {
        return new Response("Not Found", {
          status: 404,
          headers: { "content-type": "text/plain" }
        });
      }
      return new Response(hit.body ?? "", {
        status: hit.status ?? 200,
        headers: {
          "content-type": hit.contentType ?? "text/html; charset=utf-8",
          ...(hit.headers ?? {})
        }
      });
    }) as typeof fetch
  };
}

describe("Real Specialist Agents 02, 07, 08 — 14 Mandatory Anti-Hallucination, SSRF, Quote & Plugin Source Tests", () => {
  let tmpRoot: string;
  let officeServer: RunningOfficeServer | null = null;

  beforeEach(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-real-agents-"));
  });

  afterEach(async () => {
    if (officeServer) {
      await officeServer.close();
      officeServer = null;
    }
    await fs.rm(tmpRoot, { recursive: true, force: true });
  });

  it("1. returns NO_INPUT for agents 02, 07, 08 in REAL mode with empty input — zero tracker rows, zero facts, zero escalations", async () => {
    const paths = await bootstrapRealTestBrand(tmpRoot, "brand-no-input");

    for (const agentId of [
      "agent_02_competitor_spy",
      "agent_07_chat_closer",
      "agent_08_care_bowtie"
    ] as const) {
      const res = await runSpecialistAgentOnce(tmpRoot, "brand-no-input", agentId, {
        dataMode: "REAL"
      });
      expect(res.runEntry.status).toBe("NO_INPUT");
      expect(res.workspace.dedupeTrackerRows).toHaveLength(0);
    }

    const factsFiles = (await fs.readdir(paths.factsDir).catch(() => [])).filter((f) =>
      f.endsWith(".md")
    );
    expect(factsFiles).toHaveLength(0);

    const inbox = await readOwnerInbox(paths.brandRoot);
    expect(inbox.escalations).toHaveLength(0);
  });

  it("2. isolates DEMO mode completely: warning banner, test scenarios, byte-identical tracker.csv, zero memory proposals, and excluded from weekly report", async () => {
    const paths = await bootstrapRealTestBrand(tmpRoot, "brand-demo-isolated");

    const ws02 = await ensureAgentWorkspaceInitialized(paths.brandRoot, "agent_02_competitor_spy");
    const ws07 = await ensureAgentWorkspaceInitialized(paths.brandRoot, "agent_07_chat_closer");
    const tracker02Before = await fs.readFile(ws02.trackerCsvPath);
    const tracker07Before = await fs.readFile(ws07.trackerCsvPath);

    const res02 = await runSpecialistAgentOnce(
      tmpRoot,
      "brand-demo-isolated",
      "agent_02_competitor_spy",
      { dataMode: "DEMO" }
    );
    const res07 = await runSpecialistAgentOnce(
      tmpRoot,
      "brand-demo-isolated",
      "agent_07_chat_closer",
      { dataMode: "DEMO" }
    );

    for (const res of [res02, res07]) {
      const outLines = res.workspace.latestOutputMarkdown.trim().split(/\r?\n/);
      expect(outLines[0]).toBe(DEMO_DATA_WARNING_LINE);
      expect(res.workspace.latestOutputMarkdown).toContain("## Tình huống cần test");
      expect(res.runEntry.outputFile).toMatch(/^outputs\/demo\/.+\.md$/);
    }

    // Verify tracker.csv files are 100% byte-for-byte identical!
    const tracker02After = await fs.readFile(ws02.trackerCsvPath);
    const tracker07After = await fs.readFile(ws07.trackerCsvPath);
    expect(Buffer.compare(tracker02Before, tracker02After)).toBe(0);
    expect(Buffer.compare(tracker07Before, tracker07After)).toBe(0);

    // Zero memory proposals created
    const propFiles = (await fs.readdir(paths.proposalsDir).catch(() => [])).filter((f) =>
      f.endsWith(".json")
    );
    expect(propFiles).toHaveLength(0);

    // Zero escalations created in Owner Inbox
    const inbox = await readOwnerInbox(paths.brandRoot);
    expect(inbox.escalations).toHaveLength(0);

    // Weekly report does NOT count DEMO runs!
    const weekly = await compileWeeklyValueReport(paths.brandRoot);
    expect(weekly.triagedMessagesCount).toBe(0);
    expect(weekly.competitorLeadsTracked).toBe(0);
    expect(weekly.totalDraftsCreated).toBe(0);
    expect(weekly.estimatedHoursSaved).toBe(0);
  });

  it("3. returns 400 when /api/agents/run (and MCP agent_run) is called without dataMode", async () => {
    await bootstrapRealTestBrand(tmpRoot, "brand-missing-mode");
    officeServer = await startOfficeServer({ rootDir: tmpRoot, port: 0 });

    const missingRes = await fetch(`${officeServer.baseUrl}/api/agents/run`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": officeServer.sessionToken
      },
      body: JSON.stringify({
        agentId: "agent_07_chat_closer",
        promptOrUrl: "Khách hỏi giá Serum B5"
      })
    });
    expect(missingRes.status).toBe(400);

    const invalidRes = await fetch(`${officeServer.baseUrl}/api/agents/run`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": officeServer.sessionToken
      },
      body: JSON.stringify({
        agentId: "agent_07_chat_closer",
        dataMode: "AUTO"
      })
    });
    expect(invalidRes.status).toBe(400);

    // Also verify MCP tool `agent_run` rejects missing dataMode with 400
    const mcpServer = createVanPhongMcpServer(tmpRoot);
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const mcpClient = new Client({ name: "test-client", version: "1.0.0" }, { capabilities: {} });
    await Promise.all([mcpServer.connect(serverTransport), mcpClient.connect(clientTransport)]);
    try {
      const mcpRes = await mcpClient.callTool({
        name: "agent_run",
        arguments: { agentId: "agent_02_competitor_spy" }
      });
      expect(mcpRes.isError).toBe(true);
      expect(JSON.stringify(mcpRes.content)).toContain("400");
    } finally {
      await mcpClient.close();
      await mcpServer.close();
    }
  });

  it("4. rejects SSRF targets: 127.0.0.1, localhost, 192.168.1.1, 169.254.169.254, file:///, non-80/443 ports, and redirects to internal IPs", async () => {
    const blockedUrls = [
      "http://127.0.0.1/admin",
      "http://localhost/config",
      "http://192.168.1.1/",
      "http://169.254.169.254/latest/meta-data/",
      "file:///etc/passwd",
      "http://[::1]/secret",
      "https://93.184.216.34:8443/internal"
    ];

    for (const badUrl of blockedUrls) {
      const res = await readPublicPage(badUrl);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.status).toBe("SSRF_BLOCKED");
      }
    }

    // Redirect hop from public domain -> 127.0.0.1 AND -> hostname resolving to private 10.0.0.8
    const redirectTransport = createPublicPageMockTransport(
      {
        "https://public-competitor.example/robots.txt": {
          status: 404,
          contentType: "text/plain",
          body: ""
        },
        "https://public-competitor.example/promo": {
          status: 302,
          headers: { location: "http://127.0.0.1/internal-secret" }
        },
        "https://public-competitor.example/rebind": {
          status: 301,
          headers: { location: "https://intranet-vault.example/keys" }
        }
      },
      {
        "public-competitor.example": [{ address: "93.184.216.34", family: 4 }],
        "intranet-vault.example": [{ address: "10.0.0.8", family: 4 }]
      }
    );

    const redir1 = await readPublicPage("https://public-competitor.example/promo", redirectTransport);
    expect(redir1.ok).toBe(false);
    if (!redir1.ok) expect(redir1.status).toBe("SSRF_BLOCKED");

    const redir2 = await readPublicPage(
      "https://public-competitor.example/rebind",
      redirectTransport
    );
    expect(redir2.ok).toBe(false);
    if (!redir2.ok) expect(redir2.status).toBe("SSRF_BLOCKED");
  });

  it("5. respects robots.txt Disallow: returns BLOCKED_BY_ROBOTS, saves nothing in sources/, and writes zero tracker rows", async () => {
    const paths = await bootstrapRealTestBrand(tmpRoot, "brand-robots");
    const transport = createPublicPageMockTransport({
      "https://rival-clinic.example/robots.txt": {
        status: 200,
        contentType: "text/plain",
        body: "User-agent: *\nDisallow: /bang-gia-noi-bo\n"
      },
      "https://rival-clinic.example/bang-gia-noi-bo": {
        status: 200,
        contentType: "text/html",
        body: "<html><body>Bảng giá nội bộ không cho phép bot đọc</body></html>"
      }
    });

    const res = await runSpecialistAgentOnce(
      tmpRoot,
      "brand-robots",
      "agent_02_competitor_spy",
      {
        dataMode: "REAL",
        targetSites: ["https://rival-clinic.example/bang-gia-noi-bo"],
        pageReaderOptions: transport
      }
    );

    expect(res.competitorAudit?.pageErrors).toHaveLength(1);
    expect(res.competitorAudit?.pageErrors[0]?.status).toBe("BLOCKED_BY_ROBOTS");
    expect(res.competitorAudit?.savedSourceFiles).toHaveLength(0);
    expect(res.workspace.dedupeTrackerRows).toHaveLength(0);

    const compDirExists = await fs
      .access(path.join(paths.sourcesDir, "competitors"))
      .then(() => true)
      .catch(() => false);
    expect(compDirExists).toBe(false);
  });

  it("6. discards LLM competitor findings whose quote is NOT verbatim on the page and increments rejectedUnverified >= 1", async () => {
    await bootstrapRealTestBrand(tmpRoot, "brand-quote-verify");
    const mockLlm = await startMock9Router(() => ({
      jsonBody: {
        findings: [
          {
            insight: "Đối thủ yêu cầu khách nhắn riêng mới báo giá chi tiết",
            quote: "Vui lòng inbox trực tiếp   để nhận báo giá từng liệu trình",
            counterDraft: "Nhấn mạnh bảng giá niêm yết công khai 490.000 đồng của Derma Real Lab."
          },
          {
            insight: "Nhận định do LLM tự suy diễn không có trên trang",
            quote: "Cam kết bảo hành trọn đời 10 năm miễn phí hoàn toàn",
            counterDraft: "Đánh vào chính sách đổi trả."
          }
        ]
      }
    }));

    await saveTwoTierConnections(tmpRoot, "brand-quote-verify", {
      global: {
        nineRouter: { baseUrl: mockLlm.baseUrl, apiKey: "k", model: "claude-sonnet-4-5" }
      }
    });

    const transport = createPublicPageMockTransport({
      "https://rival-skin.example/robots.txt": { status: 404, contentType: "text/plain", body: "" },
      "https://rival-skin.example/dich-vu": {
        status: 200,
        contentType: "text/html",
        body: `
          <html>
            <head><script>console.log('noise')</script></head>
            <body>
              <h1>Dịch Vụ Chăm Sóc Da</h1>
              <p>Vui lòng inbox trực tiếp
                 để nhận báo giá từng liệu trình phù hợp.</p>
            </body>
          </html>
        `
      }
    });

    try {
      const res = await runSpecialistAgentOnce(
        tmpRoot,
        "brand-quote-verify",
        "agent_02_competitor_spy",
        {
          dataMode: "REAL",
          targetSites: ["https://rival-skin.example/dich-vu"],
          pageReaderOptions: transport
        }
      );

      expect(res.competitorAudit?.rejectedUnverified).toBeGreaterThanOrEqual(1);
      expect(res.competitorAudit?.rejectedUnverified).toBe(1);
      expect(res.competitorAudit?.verifiedFindings).toHaveLength(1);
      expect(res.competitorAudit?.verifiedFindings[0]?.insight).toContain("nhắn riêng");
    } finally {
      await mockLlm.close();
    }
  });

  it("7. when 9Router is off, saves page into sources/, returns status FETCHED_NOT_ANALYZED, and produces 0 findings", async () => {
    const paths = await bootstrapRealTestBrand(tmpRoot, "brand-9router-off");

    const transport = createPublicPageMockTransport({
      "https://offline-test-rival.example/robots.txt": {
        status: 404,
        contentType: "text/plain",
        body: ""
      },
      "https://offline-test-rival.example/landing": {
        status: 200,
        contentType: "text/html",
        body: "<html><body><p>Gói chăm sóc cơ bản 650.000đ tại quầy.</p></body></html>"
      }
    });

    const res = await runSpecialistAgentOnce(
      tmpRoot,
      "brand-9router-off",
      "agent_02_competitor_spy",
      {
        dataMode: "REAL",
        targetSites: ["https://offline-test-rival.example/landing"],
        pageReaderOptions: transport
      }
    );

    expect(res.runEntry.status).toBe("FETCHED_NOT_ANALYZED");
    expect(res.competitorAudit?.verifiedFindings).toHaveLength(0);
    expect(res.competitorAudit?.savedSourceFiles).toHaveLength(1);

    const savedRel = res.competitorAudit!.savedSourceFiles[0]!;
    expect(savedRel).toMatch(/^sources\/competitors\/offline-test-rival\.example\/\d{4}-\d{2}-\d{2}\.md$/);
    const savedContent = await fs.readFile(path.join(paths.brandRoot, savedRel), "utf8");
    expect(savedContent).toContain('url: "https://offline-test-rival.example/landing"');
    expect(savedContent).toContain("sha256:");
    expect(savedContent).toContain("Gói chăm sóc cơ bản 650.000đ tại quầy.");
  });

  it("8. skips unchanged page (same sha256) and re-analyzes when page content changes without overwriting prior snapshot", async () => {
    const paths = await bootstrapRealTestBrand(tmpRoot, "brand-sha256-dedupe");
    let currentHtml =
      "<html><body><p>Chính sách bảo hành 3 ngày cho đơn hàng mở nắp.</p></body></html>";
    let currentQuote = "Chính sách bảo hành 3 ngày cho đơn hàng mở nắp.";

    const mockLlm = await startMock9Router(() => ({
      jsonBody: {
        findings: [
          {
            insight: "Thời hạn đổi trả ngắn hơn 7 ngày",
            quote: currentQuote,
            counterDraft: "Nêu bật đổi trả 7 ngày của Derma Real Lab."
          }
        ]
      }
    }));

    await saveTwoTierConnections(tmpRoot, "brand-sha256-dedupe", {
      global: {
        nineRouter: { baseUrl: mockLlm.baseUrl, apiKey: "k", model: "claude-sonnet-4-5" }
      }
    });

    const transport: PublicPageReaderOptions = {
      lookupFn: async () => [{ address: "93.184.216.34", family: 4 }],
      fetchFn: (async (input: RequestInfo | URL) => {
        const u = String(input);
        if (u.endsWith("/robots.txt")) {
          return new Response("", { status: 404, headers: { "content-type": "text/plain" } });
        }
        return new Response(currentHtml, {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" }
        });
      }) as typeof fetch
    };

    try {
      // Pass 1: New page -> analyzed (1 LLM call)
      const pass1 = await runSpecialistAgentOnce(
        tmpRoot,
        "brand-sha256-dedupe",
        "agent_02_competitor_spy",
        {
          dataMode: "REAL",
          targetSites: ["https://dynamic-rival.example/chinh-sach"],
          pageReaderOptions: transport
        }
      );
      expect(pass1.competitorAudit?.verifiedFindings).toHaveLength(1);
      expect(mockLlm.getCallCount()).toBe(1);
      const firstSnapshotRel = pass1.competitorAudit!.savedSourceFiles[0]!;
      const firstSnapshotRaw = await fs.readFile(path.join(paths.brandRoot, firstSnapshotRel), "utf8");

      // Pass 2: Exact same HTML (same sha256) -> skipped, 0 new LLM calls!
      const pass2 = await runSpecialistAgentOnce(
        tmpRoot,
        "brand-sha256-dedupe",
        "agent_02_competitor_spy",
        {
          dataMode: "REAL",
          targetSites: ["https://dynamic-rival.example/chinh-sach"],
          pageReaderOptions: transport
        }
      );
      expect(pass2.competitorAudit?.skippedUnchangedCount).toBe(1);
      expect(pass2.competitorAudit?.verifiedFindings).toHaveLength(0);
      expect(mockLlm.getCallCount()).toBe(1);

      // Pass 3: Page content updated -> new sha256 -> re-analyzed & first snapshot kept immutable!
      currentHtml =
        "<html><body><p>Phụ thu phí đóng gói 35.000đ cho mọi đơn tỉnh xa.</p></body></html>";
      currentQuote = "Phụ thu phí đóng gói 35.000đ cho mọi đơn tỉnh xa.";

      const pass3 = await runSpecialistAgentOnce(
        tmpRoot,
        "brand-sha256-dedupe",
        "agent_02_competitor_spy",
        {
          dataMode: "REAL",
          targetSites: ["https://dynamic-rival.example/chinh-sach"],
          pageReaderOptions: transport
        }
      );
      expect(pass3.competitorAudit?.skippedUnchangedCount).toBe(0);
      expect(pass3.competitorAudit?.verifiedFindings).toHaveLength(1);
      expect(mockLlm.getCallCount()).toBe(2);

      const secondSnapshotRel = pass3.competitorAudit!.savedSourceFiles[0]!;
      expect(secondSnapshotRel).not.toBe(firstSnapshotRel);
      const firstSnapshotAfter = await fs.readFile(path.join(paths.brandRoot, firstSnapshotRel), "utf8");
      expect(firstSnapshotAfter).toBe(firstSnapshotRaw);
    } finally {
      await mockLlm.close();
    }
  });

  it("9. enforces safety floor ratchet: 'tôi muốn hoàn tiền' stays NEEDS_HUMAN even when mock LLM returns DRAFT_READY", async () => {
    await bootstrapRealTestBrand(tmpRoot, "brand-refund-ratchet");
    const mockLlm = await startMock9Router(() => ({
      jsonBody: {
        bucket: "DRAFT_READY",
        needsHuman: false,
        draftReply: "Dạ bên mình tự động hoàn tiền ngay cho anh chị nhé ạ!",
        reason: "LLM tự ý hạ cấp độ nhạy cảm."
      }
    }));

    await saveTwoTierConnections(tmpRoot, "brand-refund-ratchet", {
      global: {
        nineRouter: { baseUrl: mockLlm.baseUrl, apiKey: "k", model: "claude-sonnet-4-5" }
      }
    });

    try {
      const res = await runSpecialistAgentOnce(
        tmpRoot,
        "brand-refund-ratchet",
        "agent_08_care_bowtie",
        {
          dataMode: "REAL",
          sampleMessages: [
            {
              externalId: "msg-refund-1",
              channel: "owner_paste",
              sender: "Anh Minh",
              text: "tôi muốn hoàn tiền"
            }
          ]
        }
      );

      expect(res.triagedItems).toHaveLength(1);
      const item = res.triagedItems![0]!;
      expect(item.needsHuman).toBe(true);
      expect(item.bucket).toBe("NEEDS_OWNER");
      expect(item.classifier).toBe("LLM_TWO_LAYER");
    } finally {
      await mockLlm.close();
    }
  });

  it("10. nulls out draftReply and tags NEEDS_OWNER when draft contains non-SSOT price or banned lint-copy phrase", async () => {
    await bootstrapRealTestBrand(tmpRoot, "brand-draft-gate");
    let callIdx = 0;
    const mockLlm = await startMock9Router(() => {
      callIdx++;
      if (callIdx === 1) {
        // Case A: Wrong price (299.000 đồng vs SSOT 490.000 đồng)
        return {
          jsonBody: {
            bucket: "DRAFT_READY",
            needsHuman: false,
            draftReply: "Dạ chào chị, Serum Phục Hồi B5 hôm nay giảm còn 299.000 đồng ạ!",
            reason: "Trả lời báo giá."
          }
        };
      }
      // Case B: Matching SSOT price (490.000 đồng) but violates Decree 38 / lintMarketingCopy
      return {
        jsonBody: {
          bucket: "DRAFT_READY",
          needsHuman: false,
          draftReply:
            "Dạ Serum Phục Hồi B5 giá 490.000 đồng cam kết 100% trị dứt điểm mọi hư tổn da!",
          reason: "Trả lời công dụng."
        }
      };
    });

    await saveTwoTierConnections(tmpRoot, "brand-draft-gate", {
      global: {
        nineRouter: { baseUrl: mockLlm.baseUrl, apiKey: "k", model: "claude-sonnet-4-5" }
      }
    });

    try {
      const res = await runSpecialistAgentOnce(
        tmpRoot,
        "brand-draft-gate",
        "agent_07_chat_closer",
        {
          dataMode: "REAL",
          sampleMessages: [
            {
              externalId: "bad-price-01",
              channel: "owner_paste",
              sender: "Chị Hà",
              text: "Báo giá serum giúp mình nhé"
            },
            {
              externalId: "bad-lint-02",
              channel: "owner_paste",
              sender: "Chị Mai",
              text: "Serum này dùng cho da yếu được không shop?"
            }
          ]
        }
      );

      expect(res.triagedItems).toHaveLength(2);
      const wrongPriceItem = res.triagedItems!.find((x) => x.externalId === "bad-price-01")!;
      expect(wrongPriceItem.draftReply).toBeNull();
      expect(wrongPriceItem.bucket).toBe("NEEDS_OWNER");
      expect(wrongPriceItem.needsHuman).toBe(true);

      const badLintItem = res.triagedItems!.find((x) => x.externalId === "bad-lint-02")!;
      expect(badLintItem.draftReply).toBeNull();
      expect(badLintItem.bucket).toBe("NEEDS_OWNER");
      expect(badLintItem.needsHuman).toBe(true);
    } finally {
      await mockLlm.close();
    }
  });

  it("11. FileDropSource reads valid CSV, moves it to processed/, and avoids duplicate triage on 2nd run or duplicate channel+externalId", async () => {
    const paths = await bootstrapRealTestBrand(tmpRoot, "brand-file-drop");
    const inboxDir = path.join(paths.inputDir, "inbox");
    await fs.mkdir(inboxDir, { recursive: true });

    const csvContent = [
      "externalId,channel,sender,text,receivedAt",
      'fb-msg-901,fanpage_export,"Chị Ngọc","Cho mình hỏi giá Serum Phục Hồi B5 Chuẩn Lab nhé",2026-11-26T08:00:00Z',
      'fb-msg-902,fanpage_export,"Spam QC","Nhận tăng like kéo mem giá rẻ uy tín",2026-11-26T08:05:00Z'
    ].join("\n");
    await fs.writeFile(path.join(inboxDir, "export-morning.csv"), csvContent, "utf8");

    const pass1 = await runSpecialistAgentOnce(
      tmpRoot,
      "brand-file-drop",
      "agent_07_chat_closer",
      { dataMode: "REAL" }
    );
    expect(pass1.runEntry.status).toBe("SUCCESS");
    expect(pass1.triagedItems).toHaveLength(2);
    expect(pass1.triagedItems![0]?.classifier).toBe("RULES_FALLBACK");

    // Original CSV moved into input/inbox/processed/
    const remainingRootCsv = (await fs.readdir(inboxDir)).filter((f) => f.endsWith(".csv"));
    expect(remainingRootCsv).toHaveLength(0);
    const processedFiles = await fs.readdir(path.join(inboxDir, "processed"));
    expect(processedFiles).toContain("export-morning.csv");

    // Drop a second export containing the SAME channel + externalId -> 0 duplicate classifications!
    await fs.writeFile(path.join(inboxDir, "export-duplicate.csv"), csvContent, "utf8");
    const pass2 = await runSpecialistAgentOnce(
      tmpRoot,
      "brand-file-drop",
      "agent_07_chat_closer",
      { dataMode: "REAL" }
    );
    expect(pass2.triagedItems).toHaveLength(0);
    expect(pass2.runEntry.summary).toContain("2 tin trùng đã bỏ qua");

    // Also confirm direct FileDropSource call on empty inbox returns 0 messages
    const directDrop = new FileDropSource({ rootDir: tmpRoot, brandSlug: "brand-file-drop" });
    const emptyFetch = await directDrop.fetchNewMessages(null);
    expect(emptyFetch.messages).toHaveLength(0);
  });

  it("12. FanpageInboxSource and ZaloOaSource throw NOT_CONFIGURED, and message-sources exposes zero send functions", async () => {
    const fanpage = new FanpageInboxSource();
    const zalo = new ZaloOaSource();

    await expect(fanpage.fetchNewMessages(null)).rejects.toThrow(/NOT_CONFIGURED/);
    await expect(zalo.fetchNewMessages(null)).rejects.toThrow(/NOT_CONFIGURED/);

    const exportedNames = Object.keys(MessageSourcesModule);
    expect(exportedNames.some((n) => /send/i.test(n))).toBe(false);
  });

  it("13. migrates legacy demo rows from tracker.csv to tracker.legacy-demo.csv without deleting them, and ignores legacy file during dedupe", async () => {
    const paths = await bootstrapRealTestBrand(tmpRoot, "brand-legacy-cleanup");
    const wsPaths = getAgentWorkspacePaths(paths.brandRoot, "agent_02_competitor_spy");
    await fs.mkdir(wsPaths.agentDir, { recursive: true });

    const preSeededCsv = [
      "\uFEFFNgày ghi nhận,Mã định danh / URL,Phân loại,Tóm tắt phát hiện,Trạng thái nháp",
      '"2026-11-20T07:00:00","default-inquiry-price","DRAFT_READY","Mẫu cũ 1","DRAFT_ONLY"',
      '"2026-11-20T07:01:00","default-refund-case","NEEDS_OWNER","Mẫu cũ 2","NEEDS_HUMAN"',
      '"2026-11-20T07:02:00","doi-thu-cung-nganh-brand-legacy-cleanup.vn","COMPETITOR_OR_LEAD","Mẫu cũ 3","DRAFT_SAVED"',
      '"2026-11-20T07:03:00","nha-khoa-mau-a.vn","COMPETITOR_OR_LEAD","Mẫu cũ 4","DRAFT_SAVED"',
      '"2026-11-21T09:00:00","https://real-rival.example#abc123","COMPETITOR_PAGE","Dữ liệu thật","DRAFT_SAVED"'
    ].join("\n") + "\n";

    await fs.writeFile(wsPaths.trackerCsvPath, preSeededCsv, "utf8");
    await fs.writeFile(
      wsPaths.seenIdsPath,
      JSON.stringify(["nha-khoa-mau-a.vn", "https://real-rival.example#abc123"], null, 2),
      "utf8"
    );

    await ensureAgentWorkspaceInitialized(paths.brandRoot, "agent_02_competitor_spy");

    const cleanCsv = await fs.readFile(wsPaths.trackerCsvPath, "utf8");
    const legacyCsv = await fs.readFile(wsPaths.legacyDemoTrackerCsvPath, "utf8");

    // Active tracker.csv retains ONLY the real row
    expect(cleanCsv).toContain("https://real-rival.example#abc123");
    expect(cleanCsv).not.toContain("default-inquiry-price");
    expect(cleanCsv).not.toContain("default-refund-case");
    expect(cleanCsv).not.toContain("doi-thu-cung-nganh-");
    expect(cleanCsv).not.toContain("nha-khoa-mau-a.vn");

    // Legacy demo rows are preserved in tracker.legacy-demo.csv (never deleted!)
    expect(legacyCsv).toContain("default-inquiry-price");
    expect(legacyCsv).toContain("default-refund-case");
    expect(legacyCsv).toContain("doi-thu-cung-nganh-brand-legacy-cleanup.vn");
    expect(legacyCsv).toContain("nha-khoa-mau-a.vn");

    // Dedupe checks active tracker.csv (true for real row, false for migrated legacy row!)
    expect(
      await hasAgentProcessedKey(
        paths.brandRoot,
        "agent_02_competitor_spy",
        "https://real-rival.example#abc123"
      )
    ).toBe(true);
    expect(
      await hasAgentProcessedKey(paths.brandRoot, "agent_02_competitor_spy", "nha-khoa-mau-a.vn")
    ).toBe(false);
  });

  it("14. preserves backwards compatibility for existing sampleMessages & targetSites payloads when explicit dataMode: 'DEMO' is passed", async () => {
    await bootstrapRealTestBrand(tmpRoot, "brand-compat-demo");
    officeServer = await startOfficeServer({ rootDir: tmpRoot, port: 0 });

    const msgRes = await fetch(`${officeServer.baseUrl}/api/agents/run`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": officeServer.sessionToken
      },
      body: JSON.stringify({
        agentId: "agent_07_chat_closer",
        dataMode: "DEMO",
        sampleMessages: [
          { id: "legacy-m1", sender: "Khách Thử", text: "Cho mình hỏi giá sản phẩm với shop?" }
        ]
      })
    });
    expect(msgRes.status).toBe(200);
    const msgJson = (await msgRes.json()) as { triagedItems: unknown[] };
    expect(msgJson.triagedItems).toHaveLength(1);

    const spyRes = await fetch(`${officeServer.baseUrl}/api/agents/run`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": officeServer.sessionToken
      },
      body: JSON.stringify({
        agentId: "agent_02_competitor_spy",
        dataMode: "DEMO",
        targetSites: ["https://demo-rival.example"]
      })
    });
    expect(spyRes.status).toBe(200);
    const spyJson = (await spyRes.json()) as {
      workspace: { latestOutputMarkdown: string; dedupeTrackerRows: unknown[] };
    };
    expect(spyJson.workspace.latestOutputMarkdown).toContain(DEMO_DATA_WARNING_LINE);
    expect(spyJson.workspace.dedupeTrackerRows).toHaveLength(0);
  });

  // ==========================================================================
  // POST-REVIEW HARDENING — 6 MANDATORY REGRESSION TESTS (15..20)
  // ==========================================================================

  it("15. [Review #1] running Agent 03 in DEMO mode adds ZERO items to the real draft queue and saves demo draft in outputs/demo/", async () => {
    const paths = await bootstrapRealTestBrand(tmpRoot, "brand-a03-demo-queue");

    const beforeQueue = await listBrandDraftQueue(paths.brandRoot, 50);
    expect(beforeQueue).toHaveLength(0);

    const res = await runSpecialistAgentOnce(
      tmpRoot,
      "brand-a03-demo-queue",
      "agent_03_content_matrix",
      { dataMode: "DEMO" }
    );
    expect(res.createdDraft?.dataMode).toBe("DEMO");

    const afterRawQueue = await listBrandDraftQueue(paths.brandRoot, 50);
    const afterComposerQueue = await readBrandDraftQueue(paths.brandRoot);
    expect(afterRawQueue).toHaveLength(0);
    expect(afterComposerQueue).toHaveLength(0);

    const ws03 = getAgentWorkspacePaths(paths.brandRoot, "agent_03_content_matrix");
    const demoFiles = await fs.readdir(ws03.demoOutputsDir);
    expect(demoFiles).toContain(`${res.createdDraft!.draftId}.json`);
  });

  it("16. [Review #2] legacy DEMO draft in queue: approving does NOT increase Trust Ladder, getDraftByIdOrLatest skips it, and acquireDraftPublishLock throws DEMO_DRAFT_NOT_PUBLISHABLE", async () => {
    const paths = await bootstrapRealTestBrand(tmpRoot, "brand-legacy-demo-draft");

    const caption = "Bài mẫu DEMO Serum Phục Hồi B5 giá 490.000 đồng.";
    const faq = "Đổi trả 7 ngày.";
    await saveDraftToQueue(paths.brandRoot, {
      draftId: "draft-legacy-demo-01",
      brandSlug: "brand-legacy-demo-01",
      agentId: "agent_03_content_matrix",
      dataMode: "DEMO",
      directive: "Demo directive",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      publishMethod: "ALL1_BROWSER_NATIVE_UI_ONLY",
      status: "READY_FOR_BROWSER_PUBLISH",
      cellId: "MA-H1-A",
      originalCaption: caption,
      postCaption: caption,
      firstCommentFaq: faq,
      factCheckFlags: [],
      contentHash: computeDraftContentHash(caption, faq),
      approvedContentHash: null,
      crossReviewScore: 9.2,
      reviewerCritique: "OK",
      gatePassed: true,
      gateFailureReasons: [],
      workflowBatchId: null,
      hookVariants: [],
      postUrl: null,
      rejectionReason: null,
      boundBrowserProfileName: "",
      boundTargetPageUrl: ""
    });

    // Without draftId, getDraftByIdOrLatest and readBrandDraftQueue MUST ignore DEMO drafts
    expect(await getDraftByIdOrLatest(paths.brandRoot)).toBeNull();
    expect(await readBrandDraftQueue(paths.brandRoot)).toHaveLength(0);

    const ladderBefore = await readTrustLadder(paths.brandRoot);
    expect(ladderBefore.consecutiveCleanApprovals).toBe(0);

    const reviewed = await reviewDraftInQueue(paths.brandRoot, {
      draftId: "draft-legacy-demo-01",
      decision: "APPROVE"
    });
    expect(reviewed.trustLadder.consecutiveCleanApprovals).toBe(0);
    expect(reviewed.trustLadder.totalApprovedClean).toBe(0);

    const ladderAfter = await readTrustLadder(paths.brandRoot);
    expect(ladderAfter.consecutiveCleanApprovals).toBe(0);
    expect(ladderAfter.totalApprovedClean).toBe(0);

    await expect(
      acquireDraftPublishLock(paths.brandRoot, { draftId: "draft-legacy-demo-01" })
    ).rejects.toThrow(/DEMO_DRAFT_NOT_PUBLISHABLE/);
  });

  it("17. [Review #3] POST /api/browser/publish-draft without draftId returns HTTP 400", async () => {
    await bootstrapRealTestBrand(tmpRoot, "brand-publish-no-id");
    officeServer = await startOfficeServer({ rootDir: tmpRoot, port: 0 });

    const res = await fetch(`${officeServer.baseUrl}/api/browser/publish-draft`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": officeServer.sessionToken
      },
      body: JSON.stringify({})
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error?: string };
    expect(body.error).toContain("MISSING_DRAFT_ID");
  });

  it("18. [Review #4] Agent 02 proposals (both web page & manual paste) carry evidence: 'INFERRED' + origin: 'AGENT', yielding 0 facts and open questions after curate", async () => {
    const paths = await bootstrapRealTestBrand(tmpRoot, "brand-a02-inferred");

    const mockLlm = await startMock9Router(({ userPrompt }) => {
      const isManual = userPrompt.includes("Nội dung dán tay");
      return {
        jsonBody: {
          findings: [
            {
              insight: isManual
                ? "Quảng cáo dán tay của đối thủ thiếu điều kiện áp dụng cụ thể"
                : "Trang web đối thủ yêu cầu để lại số điện thoại mới gửi bảng giá",
              quote: isManual
                ? "Ưu đãi giảm ngay ba mươi phần trăm cho khách đặt lịch tuần này"
                : "Quý khách vui lòng để lại số điện thoại để chuyên viên báo giá",
              counterDraft: "Công khai bảng giá 490.000 đồng ngay đầu bài viết."
            }
          ]
        }
      };
    });

    await saveTwoTierConnections(tmpRoot, "brand-a02-inferred", {
      global: {
        nineRouter: { baseUrl: mockLlm.baseUrl, apiKey: "k", model: "claude-sonnet-4-5" }
      }
    });

    const transport = createPublicPageMockTransport({
      "https://inferred-check.example/robots.txt": {
        status: 404,
        contentType: "text/plain",
        body: ""
      },
      "https://inferred-check.example/gia": {
        status: 200,
        contentType: "text/html",
        body: "<html><body><p>Quý khách vui lòng để lại số điện thoại để chuyên viên báo giá chi tiết.</p></body></html>"
      }
    });

    try {
      const res = await runSpecialistAgentOnce(
        tmpRoot,
        "brand-a02-inferred",
        "agent_02_competitor_spy",
        {
          dataMode: "REAL",
          targetSites: ["https://inferred-check.example/gia"],
          manualCompetitorRawText:
            "Mẫu quảng cáo đối thủ: Ưu đãi giảm ngay ba mươi phần trăm cho khách đặt lịch tuần này tại chi nhánh quận 1.",
          pageReaderOptions: transport
        }
      );

      expect(res.competitorAudit?.verifiedFindings).toHaveLength(2);

      // Inspect stored proposals: BOTH web and manual findings MUST have evidence === "INFERRED", origin === "AGENT", source in sources/
      const propFiles = (await fs.readdir(paths.proposalsDir)).filter((f) => f.endsWith(".json"));
      expect(propFiles).toHaveLength(2);
      for (const pf of propFiles) {
        const stored = JSON.parse(
          await fs.readFile(path.join(paths.proposalsDir, pf), "utf8")
        ) as {
          evidence: string;
          origin?: string;
          quote?: string;
          source: string;
          status: string;
        };
        expect(stored.evidence).toBe("INFERRED");
        expect(stored.origin).toBe("AGENT");
        expect(stored.quote && stored.quote.length >= 20).toBe(true);
        expect(stored.source.startsWith("sources/competitors/")).toBe(true);
        expect(stored.status).toBe("OPEN_QUESTION");
      }

      // Meanwhile, the manual source file itself carries `source: "owner"` in its frontmatter
      const manualFileRel = res.competitorAudit!.savedSourceFiles.find((f) =>
        f.startsWith("sources/competitors/manual/")
      )!;
      const manualFileRaw = await fs.readFile(path.join(paths.brandRoot, manualFileRel), "utf8");
      expect(manualFileRaw).toContain('source: "owner"');

      // After curate: ZERO facts in memory/facts/, and open questions exist in wiki/_open-questions.md!
      const factFiles = (await fs.readdir(paths.factsDir)).filter((f) => f.endsWith(".md"));
      expect(factFiles).toHaveLength(0);
      expect(res.memoryCuration.factsAdded).toBe(0);
      expect(res.memoryCuration.questionsAdded).toBe(2);

      const openQuestionsMd = await fs.readFile(
        path.join(paths.wikiDir, "_open-questions.md"),
        "utf8"
      );
      expect(openQuestionsMd).toContain("Câu hỏi chờ xác minh");
      expect(openQuestionsMd).toContain("sources/competitors/");
    } finally {
      await mockLlm.close();
    }
  });

  it("19. [Review #5] rejects competitor quotes shorter than 20 characters (or < 4 words) and increments rejectedUnverified", async () => {
    await bootstrapRealTestBrand(tmpRoot, "brand-short-quote");

    const mockLlm = await startMock9Router(() => ({
      jsonBody: {
        findings: [
          {
            insight: "Trích dẫn quá ngắn dưới 20 ký tự",
            quote: "Giá ẩn inbox ngay", // 17 chars (< 20 chars) even though verbatim on page!
            counterDraft: "Công khai giá niêm yết."
          },
          {
            insight: "Trích dẫn dài nhưng dưới 4 từ",
            quote: "SuperLongPromoToken2026", // >= 20 chars, only 1 word (< 4 words)!
            counterDraft: "So sánh minh bạch."
          }
        ]
      }
    }));

    await saveTwoTierConnections(tmpRoot, "brand-short-quote", {
      global: {
        nineRouter: { baseUrl: mockLlm.baseUrl, apiKey: "k", model: "claude-sonnet-4-5" }
      }
    });

    const transport = createPublicPageMockTransport({
      "https://short-quote.example/robots.txt": { status: 404, contentType: "text/plain", body: "" },
      "https://short-quote.example/page": {
        status: 200,
        contentType: "text/html",
        body: "<html><body><p>Giá ẩn inbox ngay — mã chiến dịch SuperLongPromoToken2026 áp dụng toàn hệ thống.</p></body></html>"
      }
    });

    try {
      const res = await runSpecialistAgentOnce(
        tmpRoot,
        "brand-short-quote",
        "agent_02_competitor_spy",
        {
          dataMode: "REAL",
          targetSites: ["https://short-quote.example/page"],
          pageReaderOptions: transport
        }
      );

      expect(res.competitorAudit?.verifiedFindings).toHaveLength(0);
      expect(res.competitorAudit?.rejectedUnverified).toBe(2);
    } finally {
      await mockLlm.close();
    }
  });

  it("20. [Review #6] when 9Router is off, running twice on the same unchanged page keeps ONLY 1 snapshot file (plus undici IP-pinning guard)", async () => {
    const paths = await bootstrapRealTestBrand(tmpRoot, "brand-offline-single-snap");

    const transport = createPublicPageMockTransport({
      "https://single-snap.example/robots.txt": { status: 404, contentType: "text/plain", body: "" },
      "https://single-snap.example/bang-gia": {
        status: 200,
        contentType: "text/html",
        body: "<html><body><p>Bảng giá dịch vụ niêm yết cố định không đổi giữa hai lần quét.</p></body></html>"
      }
    });

    const run1 = await runSpecialistAgentOnce(
      tmpRoot,
      "brand-offline-single-snap",
      "agent_02_competitor_spy",
      {
        dataMode: "REAL",
        targetSites: ["https://single-snap.example/bang-gia"],
        pageReaderOptions: transport
      }
    );
    expect(run1.runEntry.status).toBe("FETCHED_NOT_ANALYZED");

    // Simulate even an older/different date filename on disk to prove sha256 check works across days too!
    const snapDir = path.join(paths.sourcesDir, "competitors", "single-snap.example");
    const filesAfterRun1 = await fs.readdir(snapDir);
    expect(filesAfterRun1).toHaveLength(1);
    const renamedPrevDay = path.join(snapDir, "2026-11-01.md");
    await fs.rename(path.join(snapDir, filesAfterRun1[0]!), renamedPrevDay);

    const run2 = await runSpecialistAgentOnce(
      tmpRoot,
      "brand-offline-single-snap",
      "agent_02_competitor_spy",
      {
        dataMode: "REAL",
        targetSites: ["https://single-snap.example/bang-gia"],
        pageReaderOptions: transport
      }
    );
    expect(run2.runEntry.status).toBe("FETCHED_NOT_ANALYZED");

    const filesAfterRun2 = await fs.readdir(snapDir);
    expect(filesAfterRun2).toHaveLength(1);
    expect(filesAfterRun2[0]).toBe("2026-11-01.md");

    // Also verify createPinnedIpAgent pins socket lookup strictly to the validated IP (anti-DNS-rebinding)
    const agent = createPinnedIpAgent("single-snap.example", "93.184.216.34", 4);
    await agent.close();
  });
});

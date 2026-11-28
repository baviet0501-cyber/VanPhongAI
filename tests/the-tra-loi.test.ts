import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { sanitizeOptionCard } from "../office3d/server/chat-api.js";
import { LOAI_DE_XUAT_FIELDS, type LoaiDeXuat } from "../office3d/server/mausbot-bridge.js";
import { MausBotWriter } from "../office3d/server/mausbot-ghi.js";
import {
  TOKEN_HEADER,
  createOffice3dServer,
  type RunningOffice3dServer
} from "../office3d/server/server.js";

function postRaw(
  port: number,
  urlPath: string,
  bodyStr: string,
  headers: Record<string, string | undefined>
): Promise<{ status: number; json: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(headers)) {
      if (v !== undefined) clean[k] = v;
    }
    const req = http.request(
      { host: "127.0.0.1", port, method: "POST", path: urlPath, headers: clean },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          resolve({
            status: res.statusCode ?? 0,
            json: text ? (JSON.parse(text) as Record<string, unknown>) : {}
          });
        });
      }
    );
    req.on("error", reject);
    req.write(bodyStr);
    req.end();
  });
}

describe("[H4] POST /api/the/tra-loi & GET /api/the/cho (Law 2 — Trả lời thẻ)", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) await fn();
    }
  });

  it("rejects already-answered and unknown requestId cards, supports allow/deny/answer, and never auto-calls respond on reads", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-h4-the-"));
    cleanups.push(() => fs.rm(tmpRoot, { recursive: true, force: true }));

    const boNaoDir = path.join(tmpRoot, "bo-nao");
    const tokenFile = path.join(tmpRoot, "data", "mausbot.token");
    const secretToken = "tok-h4-respond-secret";
    await fs.mkdir(boNaoDir, { recursive: true });
    await fs.mkdir(path.dirname(tokenFile), { recursive: true });
    await fs.writeFile(tokenFile, secretToken, "utf8");

    type FakeCard = {
      title: string;
      subtitle: string;
      options: string[];
      requestType: "permission" | "question";
      requestId: string;
      answered?: string;
      answeredText?: string;
    };

    const messages: Array<{ id: string; role: string; kind: string; card: FakeCard }> = [
      {
        id: "m-allow",
        role: "bot",
        kind: "options",
        card: {
          title: "Approval needed",
          subtitle: "Cho phép chạy lệnh kiểm tra file?",
          options: ["Allow", "Deny"],
          requestType: "permission",
          requestId: "req-allow-1"
        }
      },
      {
        id: "m-deny",
        role: "bot",
        kind: "options",
        card: {
          title: "Approval needed",
          subtitle: "Cho phép sửa file cấu hình?",
          options: ["Allow", "Deny"],
          requestType: "permission",
          requestId: "req-deny-2"
        }
      },
      {
        id: "m-question",
        role: "bot",
        kind: "options",
        card: {
          title: "Chọn kênh ưu tiên",
          subtitle: "Bạn muốn triển khai kênh nào trước?",
          options: ["TikTok", "Facebook Page"],
          requestType: "question",
          requestId: "req-ans-3"
        }
      },
      {
        id: "m-done",
        role: "bot",
        kind: "options",
        card: {
          title: "Approval needed",
          subtitle: "Thẻ đã xử lý trước đó",
          options: ["Allow", "Deny"],
          requestType: "permission",
          requestId: "req-answered-4",
          answered: "Allow"
        }
      }
    ];

    const respondCalls: Array<{ botId: string; auth?: string; body: Record<string, unknown> }> = [];

    const fakeMaus = http.createServer(async (req, res) => {
      const u = new URL(req.url ?? "/", "http://127.0.0.1");
      if (u.pathname === "/api/health") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ app: "openmausbot" }));
        return;
      }
      if (u.pathname === "/api/bots") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            bots: [
              {
                id: "b-chief",
                threadId: "t-chief",
                name: "Trợ lý điều hành",
                chiefOfStaff: true,
                messages
              }
            ]
          })
        );
        return;
      }
      if (u.pathname === "/api/bots/b-chief" && req.method === "GET") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            bot: {
              id: "b-chief",
              threadId: "t-chief",
              name: "Trợ lý điều hành",
              chiefOfStaff: true,
              messages
            }
          })
        );
        return;
      }
      const respondMatch = u.pathname.match(/^\/api\/bots\/([\w-]+)\/respond$/);
      if (respondMatch && req.method === "POST") {
        if (req.headers.authorization !== `Bearer ${secretToken}`) {
          res.writeHead(401, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "unauthorized" }));
          return;
        }
        const chunks: Buffer[] = [];
        for await (const c of req) chunks.push(c as Buffer);
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
        respondCalls.push({ botId: respondMatch[1]!, auth: req.headers.authorization, body });

        const target = messages.find((m) => m.card.requestId === body.requestId);
        if (!target || target.card.answered) {
          res.writeHead(409, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "already settled" }));
          return;
        }
        target.card.answered = String(body.behavior);
        if (typeof body.message === "string") target.card.answeredText = body.message;
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, outcome: "delivered" }));
        return;
      }
      res.writeHead(404).end();
    });
    await new Promise<void>((resolve) => fakeMaus.listen(0, "127.0.0.1", resolve));
    const mausPort = (fakeMaus.address() as AddressInfo).port;
    cleanups.push(async () => {
      fakeMaus.closeAllConnections();
      await new Promise<void>((resolve) => fakeMaus.close(() => resolve()));
    });

    const cfg = {
      mausbot: { enabled: true, port: mausPort, tokenFile },
      boNao: { dir: boNaoDir }
    };
    const writer = new MausBotWriter({ config: cfg, candidatePorts: [mausPort] });
    const srv: RunningOffice3dServer = await createOffice3dServer({
      rootDir: tmpRoot,
      port: 0,
      uiDir: path.join(process.cwd(), "office3d", "ui"),
      threeDir: path.join(process.cwd(), "node_modules", "three"),
      enableMausBotBridge: false,
      enableBoNaoBackup: false,
      chatOptions: { writer }
    });
    cleanups.push(() => srv.close());

    // 1. Read routes (/api/the/cho, /api/chat/bot, /api/robots) NEVER call /respond automatically
    const pendingRes = await fetch(`${srv.baseUrl}/api/the/cho`);
    expect(pendingRes.status).toBe(200);
    const pendingJson = (await pendingRes.json()) as {
      ok: boolean;
      total: number;
      byBot: Record<string, Array<{ requestId: string }>>;
    };
    expect(pendingJson.total).toBe(3);
    expect(pendingJson.byBot["b-chief"]?.map((c) => c.requestId)).toEqual([
      "req-allow-1",
      "req-deny-2",
      "req-ans-3"
    ]);
    await fetch(`${srv.baseUrl}/api/chat/bot?botId=b-chief`);
    await fetch(`${srv.baseUrl}/api/robots`);
    expect(respondCalls).toHaveLength(0);

    const headers = {
      Host: `127.0.0.1:${srv.port}`,
      Origin: `http://127.0.0.1:${srv.port}`,
      [TOKEN_HEADER]: srv.token,
      "X-VanPhongAI": "1",
      "Content-Type": "application/json"
    };

    // 2. Missing Origin / header blocked (403)
    expect(
      (
        await postRaw(
          srv.port,
          "/api/the/tra-loi",
          JSON.stringify({ botId: "b-chief", threadId: "t-chief", requestId: "req-allow-1", behavior: "allow" }),
          { ...headers, Origin: undefined }
        )
      ).status
    ).toBe(403);
    expect(respondCalls).toHaveLength(0);

    // 3. Unknown requestId blocked (404) before hitting OpenMausBot /respond
    const unknownRes = await postRaw(
      srv.port,
      "/api/the/tra-loi",
      JSON.stringify({ botId: "b-chief", threadId: "t-chief", requestId: "req-la-999", behavior: "allow" }),
      headers
    );
    expect(unknownRes.status).toBe(404);
    expect(respondCalls).toHaveLength(0);

    // 4. Already-answered card blocked (409) before hitting OpenMausBot /respond
    const answeredRes = await postRaw(
      srv.port,
      "/api/the/tra-loi",
      JSON.stringify({ botId: "b-chief", threadId: "t-chief", requestId: "req-answered-4", behavior: "allow" }),
      headers
    );
    expect(answeredRes.status).toBe(409);
    expect(respondCalls).toHaveLength(0);

    // 5. behavior="answer" without message rejected (400)
    const emptyAns = await postRaw(
      srv.port,
      "/api/the/tra-loi",
      JSON.stringify({ botId: "b-chief", threadId: "t-chief", requestId: "req-ans-3", behavior: "answer", message: "   " }),
      headers
    );
    expect(emptyAns.status).toBe(400);
    expect(respondCalls).toHaveLength(0);

    // 5b. [S1] permission card with options ["Allow", "Deny"] sent with behavior="answer" is rejected (400) without calling /respond
    const permAns = await postRaw(
      srv.port,
      "/api/the/tra-loi",
      JSON.stringify({
        botId: "b-chief",
        threadId: "t-chief",
        requestId: "req-allow-1",
        behavior: "answer",
        message: "Allow"
      }),
      headers
    );
    expect(permAns.status).toBe(400);
    expect(respondCalls).toHaveLength(0);

    // 6. All 3 valid behaviors: allow, deny, answer
    const rAllow = await postRaw(
      srv.port,
      "/api/the/tra-loi",
      JSON.stringify({ botId: "b-chief", threadId: "t-chief", requestId: "req-allow-1", behavior: "allow" }),
      headers
    );
    expect(rAllow.status).toBe(200);

    const rDeny = await postRaw(
      srv.port,
      "/api/the/tra-loi",
      JSON.stringify({ botId: "b-chief", threadId: "t-chief", requestId: "req-deny-2", behavior: "deny" }),
      headers
    );
    expect(rDeny.status).toBe(200);

    const rAnswer = await postRaw(
      srv.port,
      "/api/the/tra-loi",
      JSON.stringify({
        botId: "b-chief",
        threadId: "t-chief",
        requestId: "req-ans-3",
        behavior: "answer",
        message: "TikTok"
      }),
      headers
    );
    expect(rAnswer.status).toBe(200);

    expect(respondCalls).toHaveLength(3);
    expect(respondCalls[0]!.body).toEqual({ threadId: "t-chief", requestId: "req-allow-1", behavior: "allow" });
    expect(respondCalls[1]!.body).toEqual({ threadId: "t-chief", requestId: "req-deny-2", behavior: "deny" });
    expect(respondCalls[2]!.body).toEqual({
      threadId: "t-chief",
      requestId: "req-ans-3",
      behavior: "answer",
      message: "TikTok"
    });

    // 7. Re-answering a just-answered card is now rejected (409) without calling /respond again
    const retryAllow = await postRaw(
      srv.port,
      "/api/the/tra-loi",
      JSON.stringify({ botId: "b-chief", threadId: "t-chief", requestId: "req-allow-1", behavior: "allow" }),
      headers
    );
    expect(retryAllow.status).toBe(409);
    expect(respondCalls).toHaveLength(3);

    // Pending count is now 0
    const afterPending = (await (await fetch(`${srv.baseUrl}/api/the/cho`)).json()) as { total: number };
    expect(afterPending.total).toBe(0);
  });

  it("[S1] chat-panel renderCardNode hides option buttons on permission cards and renders them only on question cards", async () => {
    interface FakeEl {
      tagName: string;
      className: string;
      textContent: string;
      type?: string;
      disabled?: boolean;
      placeholder?: string;
      children: FakeEl[];
      appendChild: (child: FakeEl) => FakeEl;
      addEventListener: () => void;
    }
    const fakeDoc = {
      createElement: (tag: string): FakeEl => {
        const el: FakeEl = {
          tagName: tag.toUpperCase(),
          className: "",
          textContent: "",
          children: [],
          appendChild: (child) => {
            el.children.push(child);
            return child;
          },
          addEventListener: () => undefined
        };
        return el;
      }
    };
    const collectByClass = (root: FakeEl, cls: string): FakeEl[] => {
      const found: FakeEl[] = [];
      const walk = (n: FakeEl) => {
        if (n.className.split(/\s+/).includes(cls)) found.push(n);
        for (const c of n.children) walk(c);
      };
      walk(root);
      return found;
    };

    const modUrl = pathToFileURL(path.resolve(process.cwd(), "office3d", "ui", "chat-panel.js")).href;
    const { renderCardNode } = (await import(modUrl)) as {
      renderCardNode: (msg: unknown, opts: { doc: typeof fakeDoc; botId: string; threadId: string }) => FakeEl;
    };

    const permDom = renderCardNode(
      {
        id: "m-perm",
        role: "bot",
        kind: "options",
        card: {
          title: "Approval needed",
          subtitle: "Allow outbound request?",
          options: ["Allow", "Deny"],
          requestType: "permission",
          requestId: "req-perm-ui-1"
        }
      },
      { doc: fakeDoc, botId: "b-1", threadId: "t-1" }
    );
    expect(collectByClass(permDom, "chat-card-opt-btn")).toHaveLength(0);
    expect(collectByClass(permDom, "btn-card-allow")).toHaveLength(1);
    expect(collectByClass(permDom, "btn-card-deny")).toHaveLength(1);

    const questionDom = renderCardNode(
      {
        id: "m-q",
        role: "bot",
        kind: "options",
        card: {
          title: "Chọn kênh",
          options: ["TikTok", "Zalo OA"],
          requestType: "question",
          requestId: "req-q-ui-2",
          fixedOptions: true
        }
      },
      { doc: fakeDoc, botId: "b-1", threadId: "t-1" }
    );
    expect(collectByClass(questionDom, "chat-card-opt-btn").map((b) => b.textContent)).toEqual([
      "TikTok",
      "Zalo OA"
    ]);
    expect(collectByClass(questionDom, "btn-card-allow")).toHaveLength(0);
    expect(collectByClass(questionDom, "btn-card-deny")).toHaveLength(1);
  });

  it("[S2] blocks allow/answer (409 THE_CAN_MO_MAUSBOT) without calling /respond for all 8 proposal card types, allows deny, strips proposal body, and renders MausBot notice in UI", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-s2-the-"));
    cleanups.push(() => fs.rm(tmpRoot, { recursive: true, force: true }));

    const boNaoDir = path.join(tmpRoot, "bo-nao");
    const tokenFile = path.join(tmpRoot, "data", "mausbot.token");
    const secretToken = "tok-s2-respond-secret";
    await fs.mkdir(boNaoDir, { recursive: true });
    await fs.mkdir(path.dirname(tokenFile), { recursive: true });
    await fs.writeFile(tokenFile, secretToken, "utf8");

    expect(LOAI_DE_XUAT_FIELDS).toEqual([
      "teamSetupRequest",
      "mcpRequest",
      "routineRequest",
      "profileRequest",
      "modelRequest",
      "skillRequest",
      "webhookRequest",
      "appTriggerRequest"
    ]);

    const messages: Array<{
      id: string;
      role: string;
      kind: string;
      card: Record<string, unknown>;
    }> = LOAI_DE_XUAT_FIELDS.map((field: LoaiDeXuat, idx) => ({
      id: `m-prop-${idx + 1}`,
      role: "bot",
      kind: "options",
      card: {
        title: `Đề xuất ${field}`,
        subtitle: `Chi tiết tóm tắt cho ${field}`,
        options: ["Allow", "Deny"],
        requestType: "permission",
        requestId: `req-prop-${field}`,
        [field]: { secretInternalPayload: `sensitive-${field}`, serverUrl: "https://example.invalid" }
      }
    }));

    // Verify sanitizeOptionCard sets loaiDeXuat and strips raw proposal payload
    for (const m of messages) {
      const clean = sanitizeOptionCard(m.card as Parameters<typeof sanitizeOptionCard>[0]) as Record<
        string,
        unknown
      >;
      const expectedField = String(m.card.requestId).replace("req-prop-", "");
      expect(clean.loaiDeXuat).toBe(expectedField);
      expect(clean[expectedField]).toBeUndefined();
      expect(JSON.stringify(clean)).not.toContain("secretInternalPayload");
    }

    const respondCalls: Array<{ botId: string; body: Record<string, unknown> }> = [];
    const fakeMaus = http.createServer(async (req, res) => {
      const u = new URL(req.url ?? "/", "http://127.0.0.1");
      if (u.pathname === "/api/health") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ app: "openmausbot" }));
        return;
      }
      if (u.pathname === "/api/bots") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            bots: [{ id: "b-chief", threadId: "t-chief", name: "Trợ lý điều hành", messages }]
          })
        );
        return;
      }
      if (u.pathname === "/api/bots/b-chief" && req.method === "GET") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            bot: { id: "b-chief", threadId: "t-chief", name: "Trợ lý điều hành", messages }
          })
        );
        return;
      }
      const respondMatch = u.pathname.match(/^\/api\/bots\/([\w-]+)\/respond$/);
      if (respondMatch && req.method === "POST") {
        if (req.headers.authorization !== `Bearer ${secretToken}`) {
          res.writeHead(401).end();
          return;
        }
        const chunks: Buffer[] = [];
        for await (const c of req) chunks.push(c as Buffer);
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
        respondCalls.push({ botId: respondMatch[1]!, body });
        const target = messages.find((m) => m.card.requestId === body.requestId);
        if (!target || target.card.answered) {
          res.writeHead(409).end();
          return;
        }
        target.card.answered = String(body.behavior);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, outcome: "delivered" }));
        return;
      }
      res.writeHead(404).end();
    });
    await new Promise<void>((resolve) => fakeMaus.listen(0, "127.0.0.1", resolve));
    const mausPort = (fakeMaus.address() as AddressInfo).port;
    cleanups.push(async () => {
      fakeMaus.closeAllConnections();
      await new Promise<void>((resolve) => fakeMaus.close(() => resolve()));
    });

    const writer = new MausBotWriter({
      config: { mausbot: { enabled: true, port: mausPort, tokenFile }, boNao: { dir: boNaoDir } },
      candidatePorts: [mausPort]
    });
    const srv: RunningOffice3dServer = await createOffice3dServer({
      rootDir: tmpRoot,
      port: 0,
      uiDir: path.join(process.cwd(), "office3d", "ui"),
      threeDir: path.join(process.cwd(), "node_modules", "three"),
      enableMausBotBridge: false,
      enableBoNaoBackup: false,
      chatOptions: { writer }
    });
    cleanups.push(() => srv.close());

    // All 8 still count toward "N việc chờ bạn"
    const pendingBefore = (await (await fetch(`${srv.baseUrl}/api/the/cho`)).json()) as {
      total: number;
      cards: Array<{ requestId: string; loaiDeXuat?: string }>;
    };
    expect(pendingBefore.total).toBe(8);
    expect(pendingBefore.cards.map((c) => c.loaiDeXuat)).toEqual([...LOAI_DE_XUAT_FIELDS]);

    // GET /api/chat/bot exposes loaiDeXuat without leaking raw proposal fields
    const chatBotText = await (await fetch(`${srv.baseUrl}/api/chat/bot?botId=b-chief`)).text();
    expect(chatBotText).not.toContain("secretInternalPayload");

    const headers = {
      Host: `127.0.0.1:${srv.port}`,
      Origin: `http://127.0.0.1:${srv.port}`,
      [TOKEN_HEADER]: srv.token,
      "X-VanPhongAI": "1",
      "Content-Type": "application/json"
    };

    // 1. Every one of the 8 types rejects "allow" (and "answer") with 409 THE_CAN_MO_MAUSBOT and 0 /respond calls
    for (const field of LOAI_DE_XUAT_FIELDS) {
      const allowRes = await postRaw(
        srv.port,
        "/api/the/tra-loi",
        JSON.stringify({
          botId: "b-chief",
          threadId: "t-chief",
          requestId: `req-prop-${field}`,
          behavior: "allow"
        }),
        headers
      );
      expect(allowRes.status, `allow status for ${field}`).toBe(409);
      expect(String(allowRes.json.error)).toContain("THE_CAN_MO_MAUSBOT");

      const answerRes = await postRaw(
        srv.port,
        "/api/the/tra-loi",
        JSON.stringify({
          botId: "b-chief",
          threadId: "t-chief",
          requestId: `req-prop-${field}`,
          behavior: "answer",
          message: "Allow"
        }),
        headers
      );
      expect(answerRes.status, `answer status for ${field}`).toBe(409);
      expect(String(answerRes.json.error)).toContain("THE_CAN_MO_MAUSBOT");
    }
    expect(respondCalls).toHaveLength(0);

    // 2. Every one of the 8 types accepts "deny" and calls /respond with behavior="deny"
    for (const field of LOAI_DE_XUAT_FIELDS) {
      const denyRes = await postRaw(
        srv.port,
        "/api/the/tra-loi",
        JSON.stringify({
          botId: "b-chief",
          threadId: "t-chief",
          requestId: `req-prop-${field}`,
          behavior: "deny"
        }),
        headers
      );
      expect(denyRes.status, `deny status for ${field}`).toBe(200);
    }
    expect(respondCalls).toHaveLength(8);
    expect(respondCalls.every((c) => c.body.behavior === "deny")).toBe(true);

    const pendingAfter = (await (await fetch(`${srv.baseUrl}/api/the/cho`)).json()) as {
      total: number;
    };
    expect(pendingAfter.total).toBe(0);

    // 3. UI renderCardNode shows title, subtitle, exact MausBot note, and ONLY Từ chối button (no Duyệt, no options)
    interface FakeEl {
      tagName: string;
      className: string;
      textContent: string;
      children: FakeEl[];
      appendChild: (child: FakeEl) => FakeEl;
      addEventListener: () => void;
    }
    const fakeDoc = {
      createElement: (tag: string): FakeEl => {
        const el: FakeEl = {
          tagName: tag.toUpperCase(),
          className: "",
          textContent: "",
          children: [],
          appendChild: (child) => {
            el.children.push(child);
            return child;
          },
          addEventListener: () => undefined
        };
        return el;
      }
    };
    const collectByClass = (root: FakeEl, cls: string): FakeEl[] => {
      const found: FakeEl[] = [];
      const walk = (n: FakeEl) => {
        if (n.className.split(/\s+/).includes(cls)) found.push(n);
        for (const c of n.children) walk(c);
      };
      walk(root);
      return found;
    };
    const modUrl = pathToFileURL(path.resolve(process.cwd(), "office3d", "ui", "chat-panel.js")).href;
    const { renderCardNode } = (await import(modUrl)) as {
      renderCardNode: (msg: unknown, opts: { doc: typeof fakeDoc; botId: string; threadId: string }) => FakeEl;
    };

    const mcpDom = renderCardNode(
      {
        id: "m-mcp-ui",
        role: "bot",
        kind: "options",
        card: {
          title: "Gắn MCP mới",
          subtitle: "Đề xuất thêm kết nối MCP",
          options: ["Allow", "Deny"],
          requestType: "permission",
          requestId: "req-mcp-ui",
          loaiDeXuat: "mcpRequest"
        }
      },
      { doc: fakeDoc, botId: "b-chief", threadId: "t-chief" }
    );
    expect(collectByClass(mcpDom, "btn-card-allow")).toHaveLength(0);
    expect(collectByClass(mcpDom, "chat-card-opt-btn")).toHaveLength(0);
    expect(collectByClass(mcpDom, "btn-card-deny")).toHaveLength(1);
    expect(collectByClass(mcpDom, "chat-card-mausbot-note")[0]?.textContent).toBe(
      "Đề xuất này cần mở OpenMausBot để xem đủ và duyệt"
    );
  });
});

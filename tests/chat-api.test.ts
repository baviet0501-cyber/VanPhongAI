import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  MausBotWriter,
  MAX_CHAT_TEXT_LENGTH,
  defaultCliRunner
} from "../office3d/server/mausbot-ghi.js";
import {
  TOKEN_HEADER,
  createOffice3dServer,
  type OfficeBusEvent,
  type RunningOffice3dServer
} from "../office3d/server/server.js";

async function waitFor(predicate: () => boolean, timeoutMs = 4000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error("Timed out waiting for condition");
}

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

describe("[H2] office3d/server/chat-api.ts & 3D chat SSE bridge", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    delete process.env.FAKE_CLI_SENT_LOG;
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) await fn();
    }
  });

  it("blocks unknown botId, missing Origin/headers, oversized text; sends exact CLI flags with distinct random send-id on 2 clicks; never puts message text in events", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-h2-chat-"));
    cleanups.push(() => fs.rm(tmpRoot, { recursive: true, force: true }));

    const boNaoDir = path.join(tmpRoot, "bo-nao");
    const tokenFile = path.join(tmpRoot, "data", "mausbot.token");
    const sentLogFile = path.join(tmpRoot, "sent.jsonl");
    await fs.mkdir(boNaoDir, { recursive: true });
    await fs.mkdir(path.dirname(tokenFile), { recursive: true });
    await fs.writeFile(tokenFile, "tok-h2-secret", "utf8");
    process.env.FAKE_CLI_SENT_LOG = sentLogFile;

    let sseRes: http.ServerResponse | null = null;
    const botsOnMaus = [
      {
        id: "b-chief",
        threadId: "t-chief",
        name: "Trợ lý điều hành",
        chiefOfStaff: true,
        activity: "idle",
        messages: [
          {
            id: "m-1",
            role: "bot",
            kind: "text",
            text: "Xin chào **Chủ**! Đã đọc file `3-Kien-thuc/Docs-Wiki/Ho-so-doanh-nghiep.md`.",
            at: 1_764_300_000_000
          }
        ]
      },
      {
        id: "b-content",
        threadId: "t-content",
        name: "Content",
        activity: "idle",
        messages: []
      }
    ];

    const fakeMaus = http.createServer((req, res) => {
      const u = new URL(req.url ?? "/", "http://127.0.0.1");
      if (u.pathname === "/api/health") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ app: "openmausbot" }));
        return;
      }
      if (u.pathname === "/api/bots") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ bots: botsOnMaus, groups: [] }));
        return;
      }
      if (u.pathname.startsWith("/api/bots/")) {
        const id = decodeURIComponent(u.pathname.slice("/api/bots/".length));
        const found = botsOnMaus.find((b) => b.id === id);
        if (!found) {
          res.writeHead(404, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "no such bot" }));
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ bot: found }));
        return;
      }
      if (u.pathname === "/api/events") {
        res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
        sseRes = res;
        res.write(`data: ${JSON.stringify({ kind: "hello", cursor: "h2:1", resumed: false })}\n\n`);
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

    const fixtureCli = path.resolve(process.cwd(), "tests", "fixtures", "fake-openmausbot-cli.mjs");
    const cfg = {
      mausbot: { enabled: true, port: mausPort, cli: ["node", fixtureCli], tokenFile },
      boNao: { dir: boNaoDir }
    };
    await fs.mkdir(path.join(tmpRoot, "workspace"), { recursive: true });
    await fs.writeFile(
      path.join(tmpRoot, "workspace", "vanphongai.config.json"),
      JSON.stringify(cfg),
      "utf8"
    );

    const seenCliCalls: string[][] = [];
    const writer = new MausBotWriter({
      config: cfg,
      candidatePorts: [mausPort],
      cliRunner: async (cmd, args, opts) => {
        seenCliCalls.push([...args]);
        return defaultCliRunner(cmd, args, opts);
      }
    });

    const srv: RunningOffice3dServer = await createOffice3dServer({
      rootDir: tmpRoot,
      port: 0,
      uiDir: path.join(process.cwd(), "office3d", "ui"),
      threeDir: path.join(process.cwd(), "node_modules", "three"),
      enableMausBotBridge: true,
      enableBoNaoBackup: false,
      mausbotBridgeOptions: { candidatePorts: [mausPort], retryIntervalMs: 40 },
      chatOptions: { writer }
    });
    cleanups.push(() => srv.close());

    const busEvents: OfficeBusEvent[] = [];
    const unsub = srv.eventBus.subscribe((evt) => busEvents.push(evt));
    cleanups.push(async () => unsub());

    await waitFor(() => sseRes !== null && srv.bridge?.getBots().length === 2);

    const baseHeaders = {
      Host: `127.0.0.1:${srv.port}`,
      Origin: `http://127.0.0.1:${srv.port}`,
      [TOKEN_HEADER]: srv.token,
      "X-VanPhongAI": "1",
      "Content-Type": "application/json"
    };

    // 1. Missing Origin / wrong Origin / missing X-VanPhongAI / wrong Content-Type / missing token -> 403
    const validBody = JSON.stringify({ botId: "b-content", text: "Viết nháp 3 tiêu đề" });
    expect((await postRaw(srv.port, "/api/chat/gui", validBody, { ...baseHeaders, Origin: undefined })).status).toBe(403);
    expect((await postRaw(srv.port, "/api/chat/gui", validBody, { ...baseHeaders, Origin: "http://evil.example" })).status).toBe(403);
    expect((await postRaw(srv.port, "/api/chat/gui", validBody, { ...baseHeaders, "X-VanPhongAI": undefined })).status).toBe(403);
    expect((await postRaw(srv.port, "/api/chat/gui", validBody, { ...baseHeaders, "Content-Type": "text/plain" })).status).toBe(403);
    expect((await postRaw(srv.port, "/api/chat/gui", validBody, { ...baseHeaders, [TOKEN_HEADER]: undefined })).status).toBe(403);
    expect(seenCliCalls).toHaveLength(0);

    // 2. Unknown botId -> 404, CLI never invoked
    const unknownRes = await postRaw(
      srv.port,
      "/api/chat/gui",
      JSON.stringify({ botId: "b-khong-co", text: "Chào" }),
      baseHeaders
    );
    expect(unknownRes.status).toBe(404);
    expect(seenCliCalls).toHaveLength(0);

    // 3. Text > 8000 chars -> 400
    const tooLong = await postRaw(
      srv.port,
      "/api/chat/gui",
      JSON.stringify({ botId: "b-content", text: "a".repeat(MAX_CHAT_TEXT_LENGTH + 1) }),
      baseHeaders
    );
    expect(tooLong.status).toBe(400);
    expect(seenCliCalls).toHaveLength(0);

    // 4. Two clicks with identical text generate two distinct random send-ids and send 2 messages
    const secretChatText = "Tin nhắn bí mật của Chủ không được in ra sự kiện";
    const click1 = await postRaw(
      srv.port,
      "/api/chat/gui",
      JSON.stringify({ botId: "b-content", text: secretChatText }),
      baseHeaders
    );
    const click2 = await postRaw(
      srv.port,
      "/api/chat/gui",
      JSON.stringify({ botId: "b-content", text: secretChatText }),
      baseHeaders
    );
    expect(click1.status).toBe(200);
    expect(click2.status).toBe(200);
    expect(click1.json.botId).toBe("b-content");
    expect(click1.json.kyTu).toBe(secretChatText.length);
    expect(typeof click1.json.sendId).toBe("string");
    expect(typeof click2.json.sendId).toBe("string");
    expect(click1.json.sendId).not.toBe(click2.json.sendId);

    // Verify exact CLI flags on fake CLI
    expect(seenCliCalls).toHaveLength(2);
    const tail1 = seenCliCalls[0]!.slice(1);
    expect(tail1[0]).toBe("send");
    expect(tail1[1]).toBe("b-content");
    expect(tail1).toContain("--message-file");
    expect(tail1[tail1.indexOf("--task") + 1]).toBe("current");
    expect(tail1[tail1.indexOf("--send-id") + 1]).toBe(click1.json.sendId);
    expect(tail1[tail1.indexOf("--url") + 1]).toBe(`http://127.0.0.1:${mausPort}`);
    expect(tail1[tail1.indexOf("--token-file") + 1]).toBe(tokenFile);
    expect(tail1).toContain("--json");

    // Both messages delivered to fake CLI log
    const delivered = (await fs.readFile(sentLogFile, "utf8"))
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l) as { botId: string; sendId: string; text: string });
    expect(delivered).toHaveLength(2);
    expect(delivered[0]!.sendId).not.toBe(delivered[1]!.sendId);
    expect(delivered[0]!.text).toBe(secretChatText);
    expect(delivered[1]!.text).toBe(secretChatText);

    // chat_sent bus events contain ONLY kyTu, never the secret message text
    const sentEvents = busEvents.filter((e) => e.type === "chat_sent");
    expect(sentEvents).toHaveLength(2);
    expect(JSON.stringify(sentEvents)).not.toContain(secretChatText);

    // 5. GET /api/chat/bot returns bot's current conversation
    const chatRes = await fetch(`${srv.baseUrl}/api/chat/bot?botId=b-chief`);
    expect(chatRes.status).toBe(200);
    const chatJson = (await chatRes.json()) as {
      ok: boolean;
      threadId: string;
      messages: Array<{ id: string; text?: string }>;
    };
    expect(chatJson.ok).toBe(true);
    expect(chatJson.threadId).toBe("t-chief");
    expect(chatJson.messages).toHaveLength(1);
    expect(chatJson.messages[0]!.id).toBe("m-1");

    // 6. SSE message frame from OpenMausBot is forwarded to eventBus as chat_message
    sseRes!.write(
      `data: ${JSON.stringify({
        kind: "message",
        threadId: "t-chief",
        message: { id: "m-2", role: "bot", kind: "text", text: "Trả lời mới qua SSE", at: 1_764_300_005_000 }
      })}\n\n`
    );
    await waitFor(() =>
      busEvents.some(
        (e) =>
          e.type === "chat_message" &&
          (e.payload as { botId?: string; message?: { id?: string } }).botId === "b-chief" &&
          (e.payload as { message?: { id?: string } }).message?.id === "m-2"
      )
    );
  });
});

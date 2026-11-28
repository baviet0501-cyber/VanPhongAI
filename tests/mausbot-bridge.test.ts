import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  buildCandidatePorts,
  MausBotBridge,
  mausbotGet,
  readVanPhongConfig,
  type MausBotServerFrame,
  type MausBotStatusEvent
} from "../office3d/server/mausbot-bridge.js";

async function startMockServer(
  handler: (req: http.IncomingMessage, res: http.ServerResponse) => void
): Promise<{ server: http.Server; port: number; close: () => Promise<void> }> {
  const server = http.createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    server,
    port,
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  };
}

async function waitFor(predicate: () => boolean, timeoutMs = 4000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error("Timed out waiting for condition");
}

describe("[K3] office3d/server/mausbot-bridge.ts", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) await fn();
    }
  });

  it("enforces GET-only in mausbotGet and blocks non-loopback URLs", async () => {
    await expect(
      mausbotGet("http://127.0.0.1:8799/api/health", {
        // runtime check against non-GET method smuggling
        ...({ method: "POST" } as Record<string, unknown>)
      })
    ).rejects.toThrow("MAUSBOT_READ_ONLY_GET_ONLY");

    await expect(mausbotGet("http://example.com/api/health")).rejects.toThrow(
      "MAUSBOT_LOOPBACK_ONLY"
    );
  });

  it("reads workspace/vanphongai.config.json with default enabled=true and builds discovery port order", async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "vp-k3-cfg-"));
    cleanups.push(() => fs.rm(tmp, { recursive: true, force: true }));

    const defaultCfg = await readVanPhongConfig(tmp);
    expect(defaultCfg).toEqual({ mausbot: { enabled: true } });

    await fs.mkdir(path.join(tmp, "workspace"), { recursive: true });
    await fs.writeFile(
      path.join(tmp, "workspace", "vanphongai.config.json"),
      JSON.stringify({ mausbot: { enabled: true, port: 19000 } }),
      "utf8"
    );

    const customCfg = await readVanPhongConfig(tmp);
    expect(customCfg).toEqual({ mausbot: { enabled: true, port: 19000 } });
    expect(buildCandidatePorts(customCfg.mausbot.port)).toEqual([19000, 8799, 18799, 28799]);
    expect(buildCandidatePorts(8799)).toEqual([8799, 18799, 28799]);
  });

  it("discovers openmausbot port, reads /api/bots, builds threadId->botId, consumes SSE, ignores ping, and uses ONLY GET", async () => {
    const methodsSeen: string[] = [];
    const sseQuerySeen: string[] = [];
    let activeSseRes: http.ServerResponse | null = null;

    // Non-mausbot server on first candidate port (must be skipped)
    const decoy = await startMockServer((req, res) => {
      methodsSeen.push(req.method ?? "");
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ app: "other-app" }));
    });
    cleanups.push(decoy.close);

    // Mock OpenMausBot server on second candidate port
    const mockMaus = await startMockServer((req, res) => {
      methodsSeen.push(req.method ?? "");
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      if (url.pathname === "/api/health") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ app: "openmausbot", version: "0.1.184" }));
        return;
      }
      if (url.pathname === "/api/bots") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            bots: [
              {
                id: "bot-1",
                name: "MausBot",
                threadId: "thread-main-1",
                tasks: [{ threadId: "thread-task-1", title: "Giao việc" }]
              },
              {
                id: "bot-2",
                name: "Nội dung",
                threadId: "thread-main-2",
                tasks: []
              }
            ],
            groups: []
          })
        );
        return;
      }
      if (url.pathname === "/api/events") {
        sseQuerySeen.push(url.search);
        res.writeHead(200, {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache"
        });
        activeSseRes = res;
        res.write(`data: ${JSON.stringify({ kind: "hello", cursor: "s1:10", resumed: false })}\n\n`);
        res.write(": ping\n\n");
        res.write("event: ping\ndata: {}\n\n");
        res.write(`data: ${JSON.stringify({ kind: "ping" })}\n\n`);
        res.write(
          `id: s1:11\ndata: ${JSON.stringify({
            kind: "runtime",
            event: { type: "turn.started", threadId: "thread-task-1" }
          })}\n\n`
        );
        return;
      }
      res.writeHead(404).end();
    });
    cleanups.push(mockMaus.close);

    const statuses: MausBotStatusEvent[] = [];
    const frames: MausBotServerFrame[] = [];

    const bridge = new MausBotBridge({
      candidatePorts: [decoy.port, mockMaus.port],
      retryIntervalMs: 50,
      onStatus: (s) => statuses.push(s),
      onFrame: (f) => frames.push(f)
    });
    cleanups.push(() => bridge.stop());

    await bridge.start();

    await waitFor(() => frames.some((f) => f.kind === "runtime"));

    expect(statuses).toContainEqual({
      status: "connected",
      port: mockMaus.port,
      botCount: 2
    });
    expect(bridge.getBotIdForThread("thread-main-1")).toBe("bot-1");
    expect(bridge.getBotIdForThread("thread-task-1")).toBe("bot-1");
    expect(bridge.getBotIdForThread("thread-main-2")).toBe("bot-2");
    expect(sseQuerySeen[0]).toBe("?screens=off&frames=thread");
    expect(frames.some((f) => f.kind === "ping")).toBe(false);
    expect(frames.some((f) => f.kind === "hello")).toBe(true);

    // Every single HTTP request to MausBot (and decoy) was GET
    expect(methodsSeen.length).toBeGreaterThanOrEqual(4);
    expect(new Set(methodsSeen)).toEqual(new Set(["GET"]));

    if (activeSseRes) (activeSseRes as http.ServerResponse).end();
  });

  it("emits disconnected on SSE drop, reconnects with Last-Event-ID, and re-reads /api/bots when hello has resumed: false", async () => {
    let botsFetchCount = 0;
    let sseConnections = 0;
    const lastEventIds: Array<string | undefined> = [];
    const methodsSeen: string[] = [];

    const mockMaus = await startMockServer((req, res) => {
      methodsSeen.push(req.method ?? "");
      const url = new URL(req.url ?? "/", "http://127.0.0.1");

      if (url.pathname === "/api/health") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ app: "openmausbot" }));
        return;
      }

      if (url.pathname === "/api/bots") {
        botsFetchCount += 1;
        res.writeHead(200, { "Content-Type": "application/json" });
        const bots =
          botsFetchCount === 1
            ? [{ id: "bot-1", name: "MausBot", threadId: "t1", tasks: [] }]
            : [
                { id: "bot-1", name: "MausBot", threadId: "t1", tasks: [] },
                { id: "bot-2", name: "Quảng cáo", threadId: "t2", tasks: [] }
              ];
        res.end(JSON.stringify({ bots, groups: [] }));
        return;
      }

      if (url.pathname === "/api/events") {
        sseConnections += 1;
        lastEventIds.push(
          typeof req.headers["last-event-id"] === "string"
            ? req.headers["last-event-id"]
            : undefined
        );
        res.writeHead(200, { "Content-Type": "text/event-stream" });

        if (sseConnections === 1) {
          res.write(`data: ${JSON.stringify({ kind: "hello", cursor: "stream:42", resumed: false })}\n\n`);
          // Drop the connection right after hello
          setTimeout(() => res.end(), 25);
        } else {
          res.write(`data: ${JSON.stringify({ kind: "hello", cursor: "stream:99", resumed: false })}\n\n`);
        }
        return;
      }

      res.writeHead(404).end();
    });
    cleanups.push(mockMaus.close);

    const statuses: MausBotStatusEvent[] = [];
    const bridge = new MausBotBridge({
      candidatePorts: [mockMaus.port],
      retryIntervalMs: 40,
      onStatus: (s) => statuses.push(s)
    });
    cleanups.push(() => bridge.stop());

    await bridge.start();

    await waitFor(() => botsFetchCount >= 2 && sseConnections >= 2);

    expect(lastEventIds[0]).toBeUndefined();
    expect(lastEventIds[1]).toBe("stream:42");
    expect(statuses.some((s) => s.status === "disconnected")).toBe(true);
    expect(bridge.getBotIdForThread("t2")).toBe("bot-2");
    expect(statuses[statuses.length - 1]).toEqual({
      status: "connected",
      port: mockMaus.port,
      botCount: 2
    });
    expect(new Set(methodsSeen)).toEqual(new Set(["GET"]));
  });

  it("emits not_running when no OpenMausBot port responds", async () => {
    const decoy = await startMockServer((_req, res) => {
      res.writeHead(503).end();
    });
    cleanups.push(decoy.close);

    const statuses: MausBotStatusEvent[] = [];
    const bridge = new MausBotBridge({
      candidatePorts: [decoy.port],
      retryIntervalMs: 100,
      probeTimeoutMs: 200,
      onStatus: (s) => statuses.push(s)
    });
    cleanups.push(() => bridge.stop());

    await bridge.start();
    await waitFor(() => statuses.length >= 1);
    expect(statuses[0]).toEqual({ status: "not_running" });
  });
});

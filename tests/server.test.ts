import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  createOffice3dServer,
  resolveSafeStaticPath,
  TOKEN_HEADER,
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

function rawHttpGet(
  port: number,
  rawPath: string,
  headers?: http.OutgoingHttpHeaders
): Promise<{ statusCode: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port,
        method: "GET",
        path: rawPath,
        ...(headers ? { headers } : {})
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          resolve({
            statusCode: res.statusCode ?? 0,
            body: Buffer.concat(chunks).toString("utf8")
          });
        });
      }
    );
    req.on("error", reject);
    req.end();
  });
}

describe("[K2] office3d/server/server.ts", () => {
  const runningServers: RunningOffice3dServer[] = [];
  const tempDirs: string[] = [];

  afterEach(async () => {
    while (runningServers.length > 0) {
      const srv = runningServers.pop();
      if (srv) await srv.close();
    }
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) await fs.rm(dir, { recursive: true, force: true });
    }
  });

  async function makeFixtureUiDir(): Promise<string> {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "vp-k2-ui-"));
    tempDirs.push(dir);
    await fs.writeFile(
      path.join(dir, "index.html"),
      "<!DOCTYPE html><html><head><title>Test</title></head><body>OK</body></html>",
      "utf8"
    );
    return dir;
  }

  it("binds strictly to 127.0.0.1", async () => {
    const uiDir = await makeFixtureUiDir();
    const srv = await createOffice3dServer({ port: 0, uiDir, enableMausBotBridge: false });
    runningServers.push(srv);

    const addr = srv.server.address() as AddressInfo;
    expect(addr.address).toBe("127.0.0.1");
    expect(srv.host).toBe("127.0.0.1");
    expect(srv.baseUrl).toBe(`http://127.0.0.1:${srv.port}`);
  });

  it("blocks path traversal on UI and /vendor/three/ routes", async () => {
    const uiDir = await makeFixtureUiDir();
    const srv = await createOffice3dServer({ port: 0, uiDir, enableMausBotBridge: false });
    runningServers.push(srv);

    const attempts = [
      "/../package.json",
      "/%2e%2e/package.json",
      "/vendor/three/../../package.json",
      "/vendor/three/%2e%2e/%2e%2e/package.json",
      "/vendor/three/..%5c..%5cpackage.json"
    ];

    for (const rawPath of attempts) {
      const res = await rawHttpGet(srv.port, rawPath);
      expect(res.statusCode).toBe(403);
      expect(res.body).not.toContain('"vanphongai"');
    }

    expect(await resolveSafeStaticPath(uiDir, "../package.json")).toBeNull();
    expect(await resolveSafeStaticPath(uiDir, "%2e%2e/package.json")).toBeNull();
  });

  it("rejects POST requests with missing or invalid x-vanphongai-token (403) and accepts valid injected token", async () => {
    const uiDir = await makeFixtureUiDir();
    const srv = await createOffice3dServer({
      port: 0,
      uiDir,
      enableMausBotBridge: false,
      handleApiRoute: async (req, res, url) => {
        if (req.method === "POST" && url.pathname === "/api/test-echo") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true }));
          return true;
        }
        return false;
      }
    });
    runningServers.push(srv);

    const missingRes = await fetch(`${srv.baseUrl}/api/test-echo`, { method: "POST" });
    expect(missingRes.status).toBe(403);

    const wrongRes = await fetch(`${srv.baseUrl}/api/test-echo`, {
      method: "POST",
      headers: { [TOKEN_HEADER]: "wrong-token" }
    });
    expect(wrongRes.status).toBe(403);

    const htmlRes = await fetch(`${srv.baseUrl}/`);
    expect(htmlRes.status).toBe(200);
    const html = await htmlRes.text();
    const match = html.match(/<meta name="vanphongai-token" content="([0-9a-f]+)"/i);
    expect(match?.[1]).toBe(srv.token);

    const okRes = await fetch(`${srv.baseUrl}/api/test-echo`, {
      method: "POST",
      headers: { [TOKEN_HEADER]: match![1]! }
    });
    expect(okRes.status).toBe(200);
  });

  it("serves GET /api/health, /vendor/three/, and SSE /api/events with eventBus + periodic ping", async () => {
    const uiDir = await makeFixtureUiDir();
    const srv = await createOffice3dServer({
      port: 0,
      uiDir,
      pingIntervalMs: 40,
      enableMausBotBridge: false
    });
    runningServers.push(srv);

    const health = await fetch(`${srv.baseUrl}/api/health`);
    expect(health.status).toBe(200);
    expect(await health.json()).toMatchObject({ ok: true, app: "vanphongai", version: "2.0.0" });

    const threeMod = await fetch(`${srv.baseUrl}/vendor/three/build/three.module.js`);
    expect(threeMod.status).toBe(200);
    expect(threeMod.headers.get("content-type")).toContain("javascript");

    const ctrl = new AbortController();
    const sseRes = await fetch(`${srv.baseUrl}/api/events`, { signal: ctrl.signal });
    expect(sseRes.status).toBe(200);
    expect(sseRes.headers.get("content-type")).toContain("text/event-stream");

    const reader = sseRes.body!.getReader();
    const decoder = new TextDecoder();
    let collected = "";

    setTimeout(() => {
      srv.eventBus.emit("mausbot_status", { status: "not_running" });
    }, 20);

    while (!collected.includes(": ping") || !collected.includes("mausbot_status")) {
      const { value, done } = await reader.read();
      if (done) break;
      collected += decoder.decode(value, { stream: true });
    }
    ctrl.abort();

    expect(collected).toContain(": ping");
    expect(collected).toContain('"type":"mausbot_status"');
    expect(collected).toContain('"status":"not_running"');
  });

  it("[N2] emits robots_map_updated when bot name/title changes, and NOT when only activity or tasks change", async () => {
    const uiDir = await makeFixtureUiDir();
    let sseRes: http.ServerResponse | null = null;

    const mockMaus = http.createServer((req, res) => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      if (url.pathname === "/api/health") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ app: "openmausbot" }));
        return;
      }
      if (url.pathname === "/api/bots") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            bots: [
              {
                id: "b1",
                name: "Nội dung",
                title: "",
                threadId: "t1",
                activity: "working",
                tasks: []
              }
            ],
            groups: []
          })
        );
        return;
      }
      if (url.pathname === "/api/events") {
        res.writeHead(200, {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache"
        });
        sseRes = res;
        res.write(`data: ${JSON.stringify({ kind: "hello", cursor: "c:1", resumed: false })}\n\n`);
        return;
      }
      res.writeHead(404).end();
    });
    await new Promise<void>((resolve) => mockMaus.listen(0, "127.0.0.1", resolve));
    const mockPort = (mockMaus.address() as AddressInfo).port;
    runningServers.push({
      close: async () => {
        mockMaus.closeAllConnections();
        await new Promise<void>((resolve) => mockMaus.close(() => resolve()));
      }
    } as unknown as RunningOffice3dServer);

    const srv = await createOffice3dServer({
      port: 0,
      uiDir,
      enableMausBotBridge: true,
      mausbotBridgeOptions: {
        candidatePorts: [mockPort],
        retryIntervalMs: 40
      }
    });
    runningServers.push(srv);

    const events: OfficeBusEvent[] = [];
    const unsubscribe = srv.eventBus.subscribe((evt) => events.push(evt));

    try {
      await waitFor(
        () =>
          sseRes !== null &&
          events.some(
            (e) =>
              e.type === "mausbot_status" &&
              (e.payload as { status?: string }).status === "connected"
          )
      );

      const writeBotFrame = (bot: Record<string, unknown>) => {
        sseRes!.write(`data: ${JSON.stringify({ kind: "bot", bot })}\n\n`);
      };

      // 1. Chỉ đổi activity và tasks -> không phát robots_map_updated
      writeBotFrame({
        id: "b1",
        name: "Nội dung",
        title: "",
        threadId: "t1",
        activity: "idle",
        tasks: [{ threadId: "t-task-1", title: "Nháp" }]
      });
      await waitFor(() =>
        events.some(
          (e) =>
            e.type === "agent_activity" &&
            (e.payload as { phase?: string }).phase === "idle"
        )
      );
      expect(events.filter((e) => e.type === "robots_map_updated")).toHaveLength(0);

      // 2. Đổi tên bot -> phát đúng 1 robots_map_updated và /api/robots cập nhật tên mới
      writeBotFrame({
        id: "b1",
        name: "Biên kịch mới",
        title: "",
        threadId: "t1",
        activity: "idle",
        tasks: [{ threadId: "t-task-1", title: "Nháp" }]
      });
      await waitFor(() => events.filter((e) => e.type === "robots_map_updated").length === 1);

      const robotsRes = await fetch(`${srv.baseUrl}/api/robots`);
      expect(robotsRes.status).toBe(200);
      const robotsJson = (await robotsRes.json()) as {
        bots: Array<{ id: string; name: string; title: string }>;
      };
      expect(robotsJson.bots[0]?.name).toBe("Biên kịch mới");

      // 3. Đổi chức danh (title) -> phát thêm 1 robots_map_updated
      writeBotFrame({
        id: "b1",
        name: "Biên kịch mới",
        title: "Trưởng Content",
        threadId: "t1",
        activity: "idle",
        tasks: [{ threadId: "t-task-1", title: "Nháp" }]
      });
      await waitFor(() => events.filter((e) => e.type === "robots_map_updated").length === 2);
    } finally {
      unsubscribe();
    }
  });

  it("[N4] rejects requests with non-loopback or mismatched-port Host header (403) and allows 127.0.0.1:<port> & localhost:<port>", async () => {
    const uiDir = await makeFixtureUiDir();
    const srv = await createOffice3dServer({
      port: 0,
      uiDir,
      enableMausBotBridge: false
    });
    runningServers.push(srv);

    const evilHealth = await rawHttpGet(srv.port, "/api/health", {
      Host: "evil.example:4173"
    });
    expect(evilHealth.statusCode).toBe(403);

    const evilRobots = await rawHttpGet(srv.port, "/api/robots", {
      Host: `evil.example:${srv.port}`
    });
    expect(evilRobots.statusCode).toBe(403);

    const wrongPort = await rawHttpGet(srv.port, "/api/health", {
      Host: `127.0.0.1:${srv.port + 1}`
    });
    expect(wrongPort.statusCode).toBe(403);

    const okIp = await rawHttpGet(srv.port, "/api/health", {
      Host: `127.0.0.1:${srv.port}`
    });
    expect(okIp.statusCode).toBe(200);

    const okLocalhost = await rawHttpGet(srv.port, "/api/robots", {
      Host: `localhost:${srv.port}`
    });
    expect(okLocalhost.statusCode).toBe(200);
  });

  it("[D1] keeps 'cao' robot mapping by botId and emits robots_map_updated when MausBot is renamed to Trợ lý điều hành", async () => {
    const uiDir = await makeFixtureUiDir();
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-d1-3d-"));
    tempDirs.push(tmpRoot);

    let sseRes: http.ServerResponse | null = null;
    const mockMaus = http.createServer((req, res) => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      if (url.pathname === "/api/health") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ app: "openmausbot" }));
        return;
      }
      if (url.pathname === "/api/bots") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            bots: [
              {
                id: "b-maus-default",
                name: "MausBot",
                title: "",
                defaultBot: true,
                threadId: "t-maus",
                activity: "idle",
                tasks: []
              }
            ],
            groups: []
          })
        );
        return;
      }
      if (url.pathname === "/api/events") {
        res.writeHead(200, {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache"
        });
        sseRes = res;
        res.write(`data: ${JSON.stringify({ kind: "hello", cursor: "c:1", resumed: false })}\n\n`);
        return;
      }
      res.writeHead(404).end();
    });
    await new Promise<void>((resolve) => mockMaus.listen(0, "127.0.0.1", resolve));
    const mockPort = (mockMaus.address() as AddressInfo).port;
    runningServers.push({
      close: async () => {
        mockMaus.closeAllConnections();
        await new Promise<void>((resolve) => mockMaus.close(() => resolve()));
      }
    } as unknown as RunningOffice3dServer);

    const srv = await createOffice3dServer({
      rootDir: tmpRoot,
      port: 0,
      uiDir,
      enableMausBotBridge: true,
      enableBoNaoBackup: false,
      mausbotBridgeOptions: {
        candidatePorts: [mockPort],
        retryIntervalMs: 40
      }
    });
    runningServers.push(srv);

    const events: OfficeBusEvent[] = [];
    const unsubscribe = srv.eventBus.subscribe((evt) => events.push(evt));

    try {
      await waitFor(
        () =>
          sseRes !== null &&
          events.some(
            (e) =>
              e.type === "mausbot_status" &&
              (e.payload as { status?: string }).status === "connected"
          )
      );

      // Before rename: MausBot sits on robot "cao"
      const beforeRes = await fetch(`${srv.baseUrl}/api/robots`);
      const beforeJson = (await beforeRes.json()) as {
        bots: Array<{ id: string; name: string }>;
        map: Record<string, string | null>;
      };
      expect(beforeJson.map["b-maus-default"]).toBe("cao");
      expect(beforeJson.bots[0]?.name).toBe("MausBot");

      // Rename via SSE bot frame (same botId, new name "Trợ lý điều hành")
      sseRes!.write(
        `data: ${JSON.stringify({
          kind: "bot",
          bot: {
            id: "b-maus-default",
            name: "Trợ lý điều hành",
            title: "",
            defaultBot: true,
            chiefOfStaff: true,
            threadId: "t-maus",
            activity: "idle",
            tasks: []
          }
        })}\n\n`
      );

      await waitFor(() => events.some((e) => e.type === "robots_map_updated"));
      const updateEvent = events.find((e) => e.type === "robots_map_updated");
      expect((updateEvent?.payload as { map?: Record<string, string | null> })?.map?.["b-maus-default"]).toBe("cao");

      const afterRes = await fetch(`${srv.baseUrl}/api/robots`);
      const afterJson = (await afterRes.json()) as {
        bots: Array<{ id: string; name: string }>;
        map: Record<string, string | null>;
      };
      expect(afterJson.map["b-maus-default"]).toBe("cao");
      expect(afterJson.bots[0]?.id).toBe("b-maus-default");
      expect(afterJson.bots[0]?.name).toBe("Trợ lý điều hành");
    } finally {
      unsubscribe();
    }
  });
});

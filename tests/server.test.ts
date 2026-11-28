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
  type RunningOffice3dServer
} from "../office3d/server/server.js";

function rawHttpGet(port: number, rawPath: string): Promise<{ statusCode: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port,
        method: "GET",
        path: rawPath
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
});

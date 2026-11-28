import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { CaiDoiWriterLike } from "../office3d/server/cai-doi.js";
import {
  TOKEN_HEADER,
  createOffice3dServer,
  type RunningOffice3dServer
} from "../office3d/server/server.js";

describe("[S1] Retired /cai-doi.html redirect & /api/cai-doi/* 410 Gone", () => {
  const servers: RunningOffice3dServer[] = [];
  const tempDirs: string[] = [];

  afterEach(async () => {
    while (servers.length > 0) {
      const s = servers.pop();
      if (s) await s.close();
    }
    while (tempDirs.length > 0) {
      const d = tempDirs.pop();
      if (d) await fs.rm(d, { recursive: true, force: true });
    }
  });

  function rawRequest(
    port: number,
    method: "GET" | "POST",
    urlPath: string,
    headers: Record<string, string> = {},
    body?: string
  ): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
    return new Promise((resolve, reject) => {
      const req = http.request(
        {
          host: "127.0.0.1",
          port,
          method,
          path: urlPath,
          headers: {
            Host: `127.0.0.1:${port}`,
            ...headers
          }
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on("data", (c: Buffer) => chunks.push(c));
          res.on("end", () => {
            resolve({
              status: res.statusCode ?? 0,
              headers: res.headers,
              body: Buffer.concat(chunks).toString("utf8")
            });
          });
        }
      );
      req.on("error", reject);
      if (body !== undefined) req.write(body);
      req.end();
    });
  }

  it("returns 410 Gone for /api/cai-doi/xem-truoc, /api/cai-doi/cai, and /api/cai-doi/trang-thai without calling MausBot", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-s1-gone-"));
    tempDirs.push(tmpRoot);

    let mausBotCalls = 0;
    const spyWriter: CaiDoiWriterLike = {
      teamApply: async () => {
        mausBotCalls += 1;
        throw new Error("must not be called");
      },
      taoLich: async () => {
        mausBotCalls += 1;
        throw new Error("must not be called");
      },
      docLich: async () => {
        mausBotCalls += 1;
        throw new Error("must not be called");
      },
      docModel: async () => {
        mausBotCalls += 1;
        throw new Error("must not be called");
      },
      docBot: async () => {
        mausBotCalls += 1;
        throw new Error("must not be called");
      },
      docBotMoi: async () => {
        mausBotCalls += 1;
        throw new Error("must not be called");
      }
    };

    const srv = await createOffice3dServer({
      rootDir: tmpRoot,
      port: 0,
      uiDir: path.join(process.cwd(), "office3d", "ui"),
      threeDir: path.join(process.cwd(), "node_modules", "three"),
      enableMausBotBridge: false,
      enableBoNaoBackup: false,
      caiDoiOptions: { writer: spyWriter }
    });
    servers.push(srv);

    const postHeaders = {
      Origin: `http://127.0.0.1:${srv.port}`,
      [TOKEN_HEADER]: srv.token,
      "X-VanPhongAI": "1",
      "Content-Type": "application/json"
    };

    const expectedBody = {
      ok: false,
      error: "Trang Cài đội đã thay bằng Lộ trình",
      chuyenToi: "/lo-trinh.html"
    };

    const rPreview = await rawRequest(
      srv.port,
      "POST",
      "/api/cai-doi/xem-truoc",
      postHeaders,
      "{}"
    );
    expect(rPreview.status).toBe(410);
    expect(JSON.parse(rPreview.body)).toEqual(expectedBody);

    const rApply = await rawRequest(srv.port, "POST", "/api/cai-doi/cai", postHeaders, "{}");
    expect(rApply.status).toBe(410);
    expect(JSON.parse(rApply.body)).toEqual(expectedBody);

    const rStatus = await rawRequest(srv.port, "GET", "/api/cai-doi/trang-thai");
    expect(rStatus.status).toBe(410);
    expect(JSON.parse(rStatus.body)).toEqual(expectedBody);

    expect(mausBotCalls).toBe(0);
  });

  it("redirects GET /cai-doi.html with 302 to /lo-trinh.html", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-s1-redir-"));
    tempDirs.push(tmpRoot);

    const srv = await createOffice3dServer({
      rootDir: tmpRoot,
      port: 0,
      uiDir: path.join(process.cwd(), "office3d", "ui"),
      threeDir: path.join(process.cwd(), "node_modules", "three"),
      enableMausBotBridge: false,
      enableBoNaoBackup: false
    });
    servers.push(srv);

    const r = await rawRequest(srv.port, "GET", "/cai-doi.html");
    expect(r.status).toBe(302);
    expect(r.headers.location).toBe("/lo-trinh.html");
    expect(r.body).toBe("");
  });
});

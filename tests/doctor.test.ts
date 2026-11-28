import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  formatDoctorReport,
  isNodeVersionSupported,
  runDoctorChecks
} from "../scripts/doctor.js";

describe("[K7] scripts/doctor.ts", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) await fn();
    }
  });

  it("validates Node >= 22.12.0 semver comparisons", () => {
    expect(isNodeVersionSupported("22.12.0")).toBe(true);
    expect(isNodeVersionSupported("22.13.1")).toBe(true);
    expect(isNodeVersionSupported("24.0.0")).toBe(true);
    expect(isNodeVersionSupported("22.11.9")).toBe(false);
    expect(isNodeVersionSupported("20.18.0")).toBe(false);
  });

  it("reports Node, three, and detected OpenMausBot port in concise Vietnamese", async () => {
    const server = http.createServer((req, res) => {
      if (req.url === "/api/health") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ app: "openmausbot" }));
        return;
      }
      res.writeHead(404).end();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as AddressInfo).port;
    cleanups.push(async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    });

    const result = await runDoctorChecks({
      rootDir: process.cwd(),
      candidatePorts: [port],
      probeTimeoutMs: 500
    });

    expect(result.nodeOk).toBe(true);
    expect(result.threeOk).toBe(true);
    expect(result.mausbotPort).toBe(port);

    const report = formatDoctorReport(result);
    expect(report).toContain("[ĐẠT] Node.js");
    expect(report).toContain("[ĐẠT] Thư viện three");
    expect(report).toContain(`cổng ${port}`);
  });

  it("reports missing three and stopped OpenMausBot cleanly", async () => {
    const emptyDir = await fs.mkdtemp(path.join(os.tmpdir(), "vp-k7-doc-"));
    cleanups.push(() => fs.rm(emptyDir, { recursive: true, force: true }));

    const result = await runDoctorChecks({
      rootDir: emptyDir,
      nodeVersion: "22.11.0",
      candidatePorts: [59999],
      probeTimeoutMs: 150
    });

    expect(result.nodeOk).toBe(false);
    expect(result.threeOk).toBe(false);
    expect(result.mausbotPort).toBeNull();

    const report = formatDoctorReport(result);
    expect(report).toContain("[LỖI] Node.js");
    expect(report).toContain("[LỖI] Thiếu thư viện three");
    expect(report).toContain("[CẢNH BÁO]");
  });
});

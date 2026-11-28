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
import { taoBoNao } from "../scripts/bo-nao-tao.js";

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
    expect(report).toContain("Chưa cấu hình boNao.dir");
    expect(report).toContain("Chưa cấu hình mausbot.dataDir");
  });

  it("[B6] checks Brain git repo, boNao.gitRemote, and mausbot.dataDir cleanly in Vietnamese", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-b6-doc-"));
    cleanups.push(() => fs.rm(tmpRoot, { recursive: true, force: true }));

    const boNaoDir = path.join(tmpRoot, "bo-nao");
    const mausbotDataDir = path.join(tmpRoot, "mausbot-data");
    await taoBoNao({ rootDir: process.cwd(), targetDir: boNaoDir });
    await fs.mkdir(mausbotDataDir, { recursive: true });
    await fs.mkdir(path.join(tmpRoot, "workspace"), { recursive: true });
    await fs.writeFile(
      path.join(tmpRoot, "workspace", "vanphongai.config.json"),
      JSON.stringify({
        mausbot: { enabled: true, dataDir: mausbotDataDir },
        boNao: { dir: boNaoDir, gitRemote: "https://example.com/private/bo-nao.git" }
      }),
      "utf8"
    );

    const okResult = await runDoctorChecks({
      rootDir: tmpRoot,
      candidatePorts: [59999],
      probeTimeoutMs: 120
    });
    expect(okResult.boNaoExists).toBe(true);
    expect(okResult.boNaoIsGitRepo).toBe(true);
    expect(okResult.boNaoGitRemoteConfigured).toBe(true);
    expect(okResult.mausbotDataDirExists).toBe(true);

    const okReport = formatDoctorReport(okResult);
    expect(okReport).toContain("[ĐẠT] Bộ não tồn tại và đã có kho git");
    expect(okReport).toContain("[ĐẠT] boNao.gitRemote đã cấu hình");
    expect(okReport).toContain("[ĐẠT] Thư mục dữ liệu OpenMausBot tồn tại");
    // Remote URL itself is not leaked in report
    expect(okReport).not.toContain("https://example.com/private/bo-nao.git");

    // Non-git Brain without remote and missing dataDir -> warnings
    const nonGitBrain = path.join(tmpRoot, "plain-brain");
    await fs.mkdir(nonGitBrain, { recursive: true });
    await fs.writeFile(
      path.join(tmpRoot, "workspace", "vanphongai.config.json"),
      JSON.stringify({
        mausbot: { enabled: true, dataDir: path.join(tmpRoot, "missing-data") },
        boNao: { dir: nonGitBrain }
      }),
      "utf8"
    );

    const warnResult = await runDoctorChecks({
      rootDir: tmpRoot,
      candidatePorts: [59999],
      probeTimeoutMs: 120
    });
    expect(warnResult.boNaoExists).toBe(true);
    expect(warnResult.boNaoIsGitRepo).toBe(false);
    expect(warnResult.boNaoGitRemoteConfigured).toBe(false);
    expect(warnResult.mausbotDataDirExists).toBe(false);

    const warnReport = formatDoctorReport(warnResult);
    expect(warnReport).toContain("[CẢNH BÁO] Thư mục Bộ não chưa phải kho git");
    expect(warnReport).toContain("[CẢNH BÁO] boNao.gitRemote chưa cấu hình");
    expect(warnReport).toContain("[CẢNH BÁO] Thư mục mausbot.dataDir chưa tồn tại");
  });
});

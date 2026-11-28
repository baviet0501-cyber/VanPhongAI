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

  it("[C5] checks mausbot.cli, tokenFile outside Brain, GET /api/routines (200 & 401), and GMT+7 timezone without leaking token", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-c5-doc-"));
    cleanups.push(() => fs.rm(tmpRoot, { recursive: true, force: true }));

    const boNaoDir = path.join(tmpRoot, "bo-nao");
    const tokenOutside = path.join(tmpRoot, "data", "mausbot.token");
    const tokenInside = path.join(boNaoDir, "mausbot.token");
    const secretVal = "tok_c5_must_never_leak_12345";

    await taoBoNao({ rootDir: process.cwd(), targetDir: boNaoDir });
    await fs.mkdir(path.dirname(tokenOutside), { recursive: true });
    await fs.writeFile(tokenOutside, secretVal, "utf8");
    await fs.writeFile(tokenInside, secretVal, "utf8");
    await fs.mkdir(path.join(tmpRoot, "workspace"), { recursive: true });

    let routineStatus = 200;
    const server = http.createServer((req, res) => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      if (url.pathname === "/api/health") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ app: "openmausbot" }));
        return;
      }
      if (url.pathname === "/api/routines") {
        res.writeHead(routineStatus, { "Content-Type": "application/json" });
        res.end(JSON.stringify(routineStatus === 200 ? { routines: [] } : { error: "unauthorized" }));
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

    await fs.writeFile(
      path.join(tmpRoot, "workspace", "vanphongai.config.json"),
      JSON.stringify({
        mausbot: { enabled: true, port, cli: ["openmausbot"], tokenFile: tokenOutside },
        boNao: { dir: boNaoDir }
      }),
      "utf8"
    );

    // 1. Valid CLI, tokenFile outside Brain, GET /api/routines = 200, GMT+7
    const okRes = await runDoctorChecks({
      rootDir: tmpRoot,
      candidatePorts: [port],
      checkCli: async () => true,
      timezoneOffsetMinutes: -420
    });
    expect(okRes.mausbotCliOk).toBe(true);
    expect(okRes.tokenOutsideBoNao).toBe(true);
    expect(okRes.tokenState).toBe("valid");
    expect(okRes.isGmtPlus7).toBe(true);
    const okRep = formatDoctorReport(okRes);
    expect(okRep).toContain("[ĐẠT] Chạy được mausbot.cli");
    expect(okRep).toContain("[ĐẠT] tokenFile nằm ngoài thư mục Bộ não");
    expect(okRep).toContain("[ĐẠT] Token OpenMausBot còn hiệu lực (GET /api/routines trả 200)");
    expect(okRep).toContain("[ĐẠT] Múi giờ máy là GMT+7");
    expect(okRep).not.toContain(secretVal);

    // 2. Expired token (401) + non-GMT+7 timezone + failing CLI -> warns & prints exact 2 recreate commands
    routineStatus = 401;
    const expRes = await runDoctorChecks({
      rootDir: tmpRoot,
      candidatePorts: [port],
      checkCli: async () => false,
      timezoneOffsetMinutes: 0
    });
    expect(expRes.mausbotCliOk).toBe(false);
    expect(expRes.tokenState).toBe("expired");
    expect(expRes.isGmtPlus7).toBe(false);
    const expRep = formatDoctorReport(expRes);
    expect(expRep).toContain("[CẢNH BÁO] Không chạy được mausbot.cli");
    expect(expRep).toContain("openmausbot login");
    expect(expRep).toContain(`openmausbot token create vanphongai --scope admin --expires 180d --out ${tokenOutside}`);
    expect(expRep).toContain("[CẢNH BÁO] Múi giờ máy hiện là GMT+0");
    expect(expRep).not.toContain(secretVal);

    // 3. tokenFile inside Brain -> error
    await fs.writeFile(
      path.join(tmpRoot, "workspace", "vanphongai.config.json"),
      JSON.stringify({
        mausbot: { enabled: true, port, cli: ["openmausbot"], tokenFile: tokenInside },
        boNao: { dir: boNaoDir }
      }),
      "utf8"
    );
    const insideRes = await runDoctorChecks({
      rootDir: tmpRoot,
      candidatePorts: [port],
      checkCli: async () => true,
      timezoneOffsetMinutes: -420
    });
    expect(insideRes.tokenOutsideBoNao).toBe(false);
    expect(insideRes.tokenState).toBe("inside_bo_nao");
    expect(formatDoctorReport(insideRes)).toContain("[LỖI] tokenFile nằm BÊN TRONG thư mục Bộ não");
  });
});

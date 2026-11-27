import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { initBrandVault, setActiveBrand } from "../src/brain/vault.js";
import { runBrandAutoRecon } from "../src/onboarding/auto-recon.js";
import { compileBrandBrain } from "../src/onboarding/brand-compiler.js";
import { updateAutonomyByOwner } from "../src/autopilot/brand-autonomy.js";
import { saveTwoTierConnections } from "../src/office-server/connections-manager.js";
import { runVpDoctor } from "../src/onboarding/vp-doctor.js";

describe("Package 9 — Schedule Registration Without Manual Tasks (-ChapNhanKhongTelegram, -ChayThuLuc & claudeCliPath)", () => {
  let tmpRoot = "";
  let brandRoot = "";

  beforeEach(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-pkg9-schedule-"));
    const paths = await initBrandVault(tmpRoot, "sched-brand");
    await setActiveBrand(tmpRoot, "sched-brand");
    brandRoot = paths.brandRoot;

    await fs.writeFile(
      path.join(tmpRoot, ".mcp.json"),
      JSON.stringify({
        mcpServers: {
          "vanphongai-mcp": { command: "npx", args: ["tsx", "src/mcp/server.ts"] }
        }
      }),
      "utf8"
    );

    await fs.writeFile(
      path.join(paths.inputDir, "brief.md"),
      "# Thương hiệu Lịch Tự Hành\n- SKU: SP-01 | Tên: Gói Tư Vấn Chiến Lược | Giá bán: 600000\n",
      "utf8"
    );
    const audit = await runBrandAutoRecon(brandRoot);
    await compileBrandBrain(brandRoot, audit, { brandSlug: "sched-brand" });

    await saveTwoTierConnections(tmpRoot, "sched-brand", {
      global: {
        llmProvider: "CLAUDE_CODE",
        all1Browser: { endpointUrl: "http://127.0.0.1:47860/mcp" },
        telegram: { enabled: false, botToken: "", ownerChatId: "" }
      },
      brand: {
        browserProfileId: "prof-live-1",
        browserProfileName: "Chrome Live",
        targetPageUrl: "https://www.facebook.com/fanpage-lich",
        targetType: "page"
      }
    });
  });

  afterEach(async () => {
    if (tmpRoot) {
      await fs.rm(tmpRoot, { recursive: true, force: true }).catch(() => undefined);
    }
  });

  const mockAll1HealthyFetch = (async () =>
    new Response(
      JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        result: {
          structuredContent: {
            profiles: [{ id: "prof-live-1", name: "Chrome Live", browserType: "chrome", health: "live" }]
          }
        }
      }),
      { status: 200, headers: { "content-type": "application/json" } }
    )) as unknown as typeof fetch;

  it("1. changes vp doctor Check #7 (Telegram) between THÔNG TIN (both permissions off), LỖI (auto on without confirm), and CẢNH BÁO with timestamp (confirmed via -ChapNhanKhongTelegram / Web UI)", async () => {
    // State 1: Both `autoPublish` and `autoAds` OFF + Telegram OFF -> `THÔNG TIN`, 0 errors
    await updateAutonomyByOwner(brandRoot, "SETUP", {
      autoPublish: { enabled: false, maxPostsPerDay: 1 },
      autoAds: { enabled: false }
    });
    const docBothOff = await runVpDoctor({
      rootDir: tmpRoot,
      skipClaude: true,
      timezoneOffsetMinutes: 420,
      fetchFn: mockAll1HealthyFetch
    });
    const tgRowOff = docBothOff.rows.find((r) => r.id === "7_TELEGRAM");
    expect(tgRowOff?.status).toBe("THÔNG TIN");
    expect(docBothOff.hasErrors).toBe(false);

    // State 2: `autoPublish` ON + Telegram OFF + NO confirmation -> `LỖI`
    await updateAutonomyByOwner(brandRoot, "OWNER_UI", {
      autoPublish: { enabled: true, maxPostsPerDay: 2 }
    });
    const docUnconfirmed = await runVpDoctor({
      rootDir: tmpRoot,
      skipClaude: true,
      timezoneOffsetMinutes: 420,
      fetchFn: mockAll1HealthyFetch
    });
    const tgRowErr = docUnconfirmed.rows.find((r) => r.id === "7_TELEGRAM");
    expect(tgRowErr?.status).toBe("LỖI");
    expect(tgRowErr?.fix).toContain("-ChapNhanKhongTelegram");
    expect(docUnconfirmed.hasErrors).toBe(true);

    // State 3: Owner confirms no-Telegram (via Web UI / config) -> `CẢNH BÁO` with `acceptedBy` & `acceptedAt`, 0 errors!
    const acceptedAt = "2026-11-27T02:30:00.000Z";
    await saveTwoTierConnections(tmpRoot, "sched-brand", {
      global: {
        telegramBypassConfirmation: {
          accepted: true,
          acceptedBy: "DESKTOP-VPS\\Owner",
          acceptedAt
        }
      }
    });
    const docConfirmed = await runVpDoctor({
      rootDir: tmpRoot,
      skipClaude: true,
      timezoneOffsetMinutes: 420,
      fetchFn: mockAll1HealthyFetch
    });
    const tgRowWarn = docConfirmed.rows.find((r) => r.id === "7_TELEGRAM");
    expect(tgRowWarn?.status).toBe("CẢNH BÁO");
    expect(tgRowWarn?.detail).toContain("DESKTOP-VPS\\Owner");
    expect(tgRowWarn?.detail).toContain(acceptedAt);
    expect(docConfirmed.hasErrors).toBe(false);
  });

  it("2. prepares autopilot.config.json via register-schedule.ps1 (-ChapNhanKhongTelegram, -ChayThuLuc, claudeCliPath) without creating real OS Scheduled Tasks", async () => {
    if (process.platform !== "win32") return;

    // Spin up a local mock All1 HTTP server so `doctor --skip-claude` inside `register-schedule.ps1` passes 100%
    const http = await import("node:http");
    const srv = http.createServer((_req, res) => {
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          result: {
            structuredContent: {
              profiles: [{ id: "prof-live-1", name: "Chrome Live", browserType: "chrome", health: "live" }]
            }
          }
        })
      );
    });
    await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", () => resolve()));
    const port = (srv.address() as { port: number }).port;

    try {
      await updateAutonomyByOwner(brandRoot, "OWNER_UI", {
        autoPublish: { enabled: true, maxPostsPerDay: 2 },
        autoAds: { enabled: false }
      });
      await saveTwoTierConnections(tmpRoot, "sched-brand", {
        global: {
          all1Browser: { endpointUrl: `http://127.0.0.1:${port}/mcp` },
          telegram: { enabled: false, botToken: "", ownerChatId: "" }
        }
      });

      // Fake PATH: broken claude.cmd first, valid npm claude.cmd second
      const brokenBin = path.join(tmpRoot, "broken-bin");
      const validBin = path.join(tmpRoot, "valid-bin");
      const fakeHome = path.join(tmpRoot, "fake-home");
      await Promise.all([
        fs.mkdir(brokenBin, { recursive: true }),
        fs.mkdir(validBin, { recursive: true }),
        fs.mkdir(fakeHome, { recursive: true })
      ]);
      await fs.writeFile(
        path.join(brokenBin, "claude.cmd"),
        `@echo off\r\n"%~dp0\\missing\\claude.exe" %*\r\n`,
        "utf8"
      );
      await fs.writeFile(path.join(validBin, "cli.js"), "console.log('ok');\n", "utf8");
      const validShim = path.join(validBin, "claude.cmd");
      await fs.writeFile(
        validShim,
        `@echo off\r\n"${process.execPath}" "%~dp0\\cli.js" %*\r\n`,
        "utf8"
      );

      const scriptPath = path.resolve(process.cwd(), "scripts", "register-schedule.ps1");
      const sysRoot = process.env.SystemRoot || "C:\\Windows";
      const envForPs: NodeJS.ProcessEnv = {
        ...process.env,
        USERPROFILE: fakeHome,
        PATH: `${brokenBin};${validBin};${path.dirname(process.execPath)};${sysRoot}\\System32;${sysRoot}\\System32\\WindowsPowerShell\\v1.0`
      };
      delete envForPs.CLAUDE_CLI_PATH;

      // Rejects invalid `-ChayThuLuc` format
      const badTimeRes = spawnSync(
        "powershell.exe",
        [
          "-NoProfile",
          "-ExecutionPolicy",
          "Bypass",
          "-File",
          scriptPath,
          "-ChayThuLuc",
          "26:99",
          "-RootDirOverride",
          tmpRoot,
          "-SkipTaskRegistration"
        ],
        { cwd: tmpRoot, encoding: "utf8", env: envForPs, timeout: 30_000 }
      );
      expect(badTimeRes.status).not.toBe(0);

      // [N3] Rejects `-ChayThuLuc` that has already passed today (`CHAY_THU_DA_QUA_GIO`)
      const pastTimeRes = spawnSync(
        "powershell.exe",
        [
          "-NoProfile",
          "-ExecutionPolicy",
          "Bypass",
          "-File",
          scriptPath,
          "-ChayThuLuc",
          "00:00",
          "-RootDirOverride",
          tmpRoot,
          "-SkipTaskRegistration"
        ],
        { cwd: tmpRoot, encoding: "utf8", env: envForPs, timeout: 30_000 }
      );
      expect(pastTimeRes.status).not.toBe(0);
      expect(`${pastTimeRes.stdout}\n${pastTimeRes.stderr}`).toContain("CHAY_THU_DA_QUA_GIO");

      const runPsAsync = (args: string[]) =>
        new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve, reject) => {
          const child = spawn("powershell.exe", args, {
            cwd: tmpRoot,
            env: envForPs,
            windowsHide: true,
            stdio: ["ignore", "pipe", "pipe"]
          });
          let stdout = "";
          let stderr = "";
          child.stdout.setEncoding("utf8");
          child.stderr.setEncoding("utf8");
          child.stdout.on("data", (c: string) => {
            stdout += c;
          });
          child.stderr.on("data", (c: string) => {
            stderr += c;
          });
          child.on("error", reject);
          child.on("close", (code) => resolve({ code, stdout, stderr }));
        });

      // Valid `-ChapNhanKhongTelegram -ChayThuLuc "23:59"`: persists bypass + `claudeCliPath`, passes `doctor`!
      const okRes = await runPsAsync([
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        scriptPath,
        "-ChapNhanKhongTelegram",
        "-ChayThuLuc",
        "23:59",
        "-RootDirOverride",
        tmpRoot,
        "-SkipTaskRegistration"
      ]);
      expect(okRes.code, okRes.stderr || okRes.stdout).toBe(0);
      expect(okRes.stdout).toContain('"mode":"ONE_SHOT"');

      const savedCfg = JSON.parse(
        await fs.readFile(path.join(tmpRoot, "workspace", "autopilot.config.json"), "utf8")
      ) as {
        claudeCliPath?: string;
        telegramBypassConfirmation?: { accepted: boolean; acceptedBy: string; acceptedAt: string };
      };
      expect(savedCfg.claudeCliPath).toBe(validShim);
      expect(savedCfg.telegramBypassConfirmation?.accepted).toBe(true);
      expect(savedCfg.telegramBypassConfirmation?.acceptedBy.length).toBeGreaterThan(0);
      expect(Number.isFinite(Date.parse(savedCfg.telegramBypassConfirmation?.acceptedAt ?? ""))).toBe(
        true
      );

      // [S4] Backup `autopilot.config.json.bak` was created before overwriting valid config
      const bakRaw = await fs.readFile(
        path.join(tmpRoot, "workspace", "autopilot.config.json.bak"),
        "utf8"
      );
      const bakParsed = JSON.parse(bakRaw) as { all1Browser?: { endpointUrl?: string } };
      expect(bakParsed.all1Browser?.endpointUrl).toBe(`http://127.0.0.1:${port}/mcp`);
    } finally {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
  });

  it("4. [S4] aborts with non-zero exit code and leaves malformed workspace/autopilot.config.json untouched", async () => {
    if (process.platform !== "win32") return;

    const cfgPath = path.join(tmpRoot, "workspace", "autopilot.config.json");
    const bakPath = `${cfgPath}.bak`;
    await fs.rm(bakPath, { force: true }).catch(() => undefined);

    const corruptedRaw =
      '{\n  "telegram": { "enabled": true, "botToken": "999888:SECRET_MUST_NOT_BE_WIPED" },\n  "maxClaudeCallsPerDay": 25,\n  BROKEN_JSON_HERE\n';
    await fs.writeFile(cfgPath, corruptedRaw, "utf8");

    const scriptPath = path.resolve(process.cwd(), "scripts", "register-schedule.ps1");
    const res = spawnSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        scriptPath,
        "-RootDirOverride",
        tmpRoot,
        "-SkipTaskRegistration"
      ],
      { cwd: tmpRoot, encoding: "utf8", timeout: 30_000 }
    );

    expect(res.status).not.toBe(0);
    expect(`${res.stdout}\n${res.stderr}`).toContain("INVALID_AUTOPILOT_CONFIG");

    const afterRaw = await fs.readFile(cfgPath, "utf8");
    expect(afterRaw).toBe(corruptedRaw);
    const bakExists = await fs
      .stat(bakPath)
      .then(() => true)
      .catch(() => false);
    expect(bakExists).toBe(false);
  });

  it("3. audits register-schedule.ps1 flags/triggers, separate one-shot task VanPhongAI-VpChay-Thu [S1], and README prohibition on manual Scheduled Task creation", async () => {
    const [rawPs1, rawReadme] = await Promise.all([
      fs.readFile(path.resolve(process.cwd(), "scripts", "register-schedule.ps1"), "utf8"),
      fs.readFile(path.resolve(process.cwd(), "README.md"), "utf8")
    ]);

    expect(rawPs1).toContain("$ChapNhanKhongTelegram");
    expect(rawPs1).toContain("$ChayThuLuc");
    expect(rawPs1).toContain("CHAY_THU_DA_QUA_GIO");
    expect(rawPs1).toContain("$OneShotCandidateAt -le $NowLocal");
    expect(rawPs1).toContain("New-ScheduledTaskTrigger -Once -At");
    expect(rawPs1).toContain("claudeCliPath");

    // [S1] One-shot branch MUST register separate task `VanPhongAI-VpChay-Thu`, NEVER `VanPhongAI-VpChay`, and `-Unregister` removes it too
    expect(rawPs1).toContain('$VpChayTestTaskName = "VanPhongAI-VpChay-Thu"');
    const unregisterMatch = /if\s*\(\$Unregister\)\s*\{[\s\S]*?foreach\s*\(\$taskName\s+in\s+@\(([^)]+)\)\)/m.exec(
      rawPs1
    );
    expect(unregisterMatch?.[1]).toContain("$VpChayTestTaskName");

    const task2Start = rawPs1.indexOf("# 7. Task 2:");
    const oneShotIfStart = rawPs1.indexOf("if ($IsOneShotRun)", task2Start);
    const task2Section = rawPs1.slice(oneShotIfStart, rawPs1.indexOf("# 7B. Task 3"));
    const [oneShotBlock = "", dailyBlock = ""] = task2Section.split(/\}\s*else\s*\{/);
    expect(oneShotBlock).toContain("-TaskName $VpChayTestTaskName");
    expect(oneShotBlock).not.toContain("-TaskName $VpChayTaskName");
    expect(dailyBlock).toContain("-TaskName $VpChayTaskName");
    expect(dailyBlock).not.toContain("-TaskName $VpChayTestTaskName");

    expect(rawReadme).toContain("-ChapNhanKhongTelegram");
    expect(rawReadme).toContain("-ChayThuLuc");
    expect(rawReadme).toContain("không tự tạo, sửa hay xoá Scheduled Task");
  });
});

import http from "node:http";
import type { AddressInfo } from "node:net";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { initBrandVault, setActiveBrand } from "../src/brain/vault.js";
import { runBrandAutoRecon } from "../src/onboarding/auto-recon.js";
import { compileBrandBrain } from "../src/onboarding/brand-compiler.js";
import { readOwnerInbox } from "../src/autopilot/owner-inbox.js";
import { saveTwoTierConnections } from "../src/office-server/connections-manager.js";
import {
  CLAUDE_RATE_LIMIT_EXIT_CODE,
  buildRunTang1RetrySpawnArgs,
  classifyVpChayRunOutcome
} from "../src/autopilot/vp-chay-run-tracker.js";
import { runLightweightGuardOnce } from "../src/autopilot/daemon-runner.js";

describe("Package 8 — Claude 429 Rate Limit Detection (Exit Code 75), retryAfter & Single Guard Retry", () => {
  let tmpRoot = "";
  let brandRoot = "";
  let mockTgServer: http.Server | null = null;
  let tgMessages: string[] = [];

  beforeEach(async () => {
    tgMessages = [];
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-pkg8-429-"));
    const paths = await initBrandVault(tmpRoot, "quota-brand");
    await setActiveBrand(tmpRoot, "quota-brand");
    brandRoot = paths.brandRoot;

    await fs.writeFile(
      path.join(paths.inputDir, "brief.md"),
      "# Thương hiệu Kiểm Thử Hạn Mức\n- SKU: SP-01 | Tên: Gói Quản Trị Hệ Thống | Giá bán: 500000\n",
      "utf8"
    );
    const audit = await runBrandAutoRecon(brandRoot);
    await compileBrandBrain(brandRoot, audit, { brandSlug: "quota-brand" });

    mockTgServer = http.createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const raw = Buffer.concat(chunks).toString("utf8");
      if (req.url?.includes("/sendMessage")) {
        const body = JSON.parse(raw) as { text?: string };
        if (body.text) tgMessages.push(body.text);
      }
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ ok: true, result: [] }));
    });
    await new Promise<void>((resolve) => mockTgServer!.listen(0, "127.0.0.1", () => resolve()));
    const tgPort = (mockTgServer.address() as AddressInfo).port;

    await saveTwoTierConnections(tmpRoot, "quota-brand", {
      global: {
        telegram: {
          enabled: true,
          botToken: "123456:TEST_TOKEN_PKG8",
          ownerChatId: "777888"
        }
      }
    });
    mockTgServer.on("close", () => undefined);
    (globalThis as Record<string, unknown>).__pkg8TgPort = tgPort;
  });

  afterEach(async () => {
    if (mockTgServer) {
      await new Promise<void>((resolve) => mockTgServer!.close(() => resolve()));
      mockTgServer = null;
    }
    if (tmpRoot) {
      await fs.rm(tmpRoot, { recursive: true, force: true }).catch(() => undefined);
    }
  });

  it("1. classifies sample JSON & text outputs accurately into exit codes 0, 2, 75 (with parsed retryAfter), and 1", () => {
    const refNow = new Date("2026-11-26T16:25:30.000Z"); // 23:25:30 in Asia/Bangkok (UTC+7)

    // Real-world Sim3s 429 JSON envelope ("resets 11:40pm (Asia/Bangkok)" -> 2026-11-26T16:40:00.000Z)
    const sim3sSample = JSON.stringify({
      is_error: true,
      subtype: "success",
      api_error_status: 429,
      api_error_type: "rate_limit_error",
      api_error: "usage_limit_reached",
      result: "You've hit your 5-hour limit · resets 11:40pm (Asia/Bangkok)",
      type: "result"
    });
    const out429Json = classifyVpChayRunOutcome({
      rawExitCode: 1,
      stdout: sim3sSample,
      referenceNow: refNow
    });
    expect(out429Json.exitCode).toBe(CLAUDE_RATE_LIMIT_EXIT_CODE);
    expect(out429Json.reason).toBe("RATE_LIMITED");
    expect(out429Json.retryAfter).toBe("2026-11-26T16:40:00.000Z");

    // Plain-text rate limit with 24h reset time
    const out429Text = classifyVpChayRunOutcome({
      rawExitCode: 1,
      stdout: "",
      stderr: "HTTP 429 rate_limit: usage limit exceeded, resets at 14:15 (Asia/Ho_Chi_Minh)",
      referenceNow: new Date("2026-11-27T05:00:00.000Z") // 12:00 ICT -> 14:15 ICT = 07:15 UTC
    });
    expect(out429Text.exitCode).toBe(75);
    expect(out429Text.retryAfter).toBe("2026-11-27T07:15:00.000Z");

    // Not logged in -> exitCode 2
    const outLogin = classifyVpChayRunOutcome({
      rawExitCode: 1,
      stdout: JSON.stringify({ is_error: true, result: "Not logged in · Please run /login" }),
      referenceNow: refNow
    });
    expect(outLogin.exitCode).toBe(2);

    // Clean run mentioning "429" inside normal marketing copy -> MUST stay exitCode 0!
    const outClean = classifyVpChayRunOutcome({
      rawExitCode: 0,
      stdout: JSON.stringify({ is_error: false, result: "Đã kiểm tra 429 dòng dữ liệu thành công." }),
      referenceNow: refNow
    });
    expect(outClean.exitCode).toBe(0);
    expect(outClean.retryAfter).toBeNull();

    // Generic error -> exitCode 1
    const outGeneric = classifyVpChayRunOutcome({
      rawExitCode: 1,
      stdout: "",
      stderr: "Unexpected network socket hang up",
      referenceNow: refNow
    });
    expect(outGeneric.exitCode).toBe(1);

    // [N1] Failed run (`rawExitCode: 1` or `is_error: true`) containing "giá 429.000đ" MUST be exitCode 1, NEVER 75!
    const outPrice429Text = classifyVpChayRunOutcome({
      rawExitCode: 1,
      stdout: "",
      stderr: "Lỗi đối chiếu SKU: Gói cước niêm yết giá 429.000đ bị lệch thông tin",
      referenceNow: refNow
    });
    expect(outPrice429Text.exitCode).toBe(1);
    expect(outPrice429Text.retryAfter).toBeNull();

    const outPrice429Envelope = classifyVpChayRunOutcome({
      rawExitCode: 1,
      stdout: JSON.stringify({
        type: "result",
        is_error: true,
        result: "Bài viết nhắc giá 429.000đ không khớp SSOT."
      }),
      referenceNow: refNow
    });
    expect(outPrice429Envelope.exitCode).toBe(1);
    expect(outPrice429Envelope.retryAfter).toBeNull();

    // Phrase "limit reached" still maps to 75
    const outLimitReached = classifyVpChayRunOutcome({
      rawExitCode: 1,
      stdout: "",
      stderr: "Claude session limit reached · resets 4:00pm (Asia/Bangkok)",
      referenceNow: new Date("2026-11-27T07:00:00.000Z")
    });
    expect(outLimitReached.exitCode).toBe(75);
  });

  it("2. retries via lightweight guard AT MOST 1 TIME after (retryAfter + 5m), notifies Owner Inbox + Telegram, and skips retry when reset is after 22:00", async () => {
    const tgPort = Number((globalThis as Record<string, unknown>).__pkg8TgPort);
    const tgApiBase = `http://127.0.0.1:${tgPort}`;
    const runsDir = path.join(tmpRoot, "workspace", ".runs");
    await fs.mkdir(runsDir, { recursive: true });
    const lastRunPath = path.join(runsDir, "last-vp-chay.json");

    // Case A: Daytime rate-limit reset at 14:00 UTC+7 (`2026-11-27T07:00:00.000Z`)
    await fs.writeFile(
      lastRunPath,
      JSON.stringify({
        startedAt: "2026-11-27T06:10:00.000Z",
        finishedAt: "2026-11-27T06:11:00.000Z",
        exitCode: 75,
        dryRun: true,
        logPath: "workspace/logs/vp-chay-20261127-131000.log",
        retryAfter: "2026-11-27T07:00:00.000Z",
        retryAttempted: false
      }),
      "utf8"
    );

    let retryCount = 0;
    const retryRunner = async () => {
      retryCount += 1;
    };

    // 1) At 14:03 UTC+7 (`07:03Z`, < `retryAfter + 5m` = `07:05Z`) -> waits, 0 retries
    const tickEarly = await runLightweightGuardOnce(tmpRoot, {
      now: new Date("2026-11-27T07:03:00.000Z"),
      timezoneOffsetMinutes: 420,
      telegramApiBaseUrl: tgApiBase,
      vpChayRetryRunner: retryRunner
    });
    expect(tickEarly.rateLimitRetryAction).toBe("WAITING_UNTIL_RETRY_AFTER");
    expect(retryCount).toBe(0);

    // 2) At 14:06 UTC+7 (`07:06Z`, >= `07:05Z`) -> triggers retry ONCE + alerts Inbox & Telegram!
    const tickDue = await runLightweightGuardOnce(tmpRoot, {
      now: new Date("2026-11-27T07:06:00.000Z"),
      timezoneOffsetMinutes: 420,
      telegramApiBaseUrl: tgApiBase,
      vpChayRetryRunner: retryRunner
    });
    expect(tickDue.rateLimitRetryAction).toBe("RETRIED_ONCE");
    expect(retryCount).toBe(1);

    // 3) Subsequent guard ticks -> NEVER retries a 2nd time!
    const tickAgain1 = await runLightweightGuardOnce(tmpRoot, {
      now: new Date("2026-11-27T07:08:00.000Z"),
      timezoneOffsetMinutes: 420,
      telegramApiBaseUrl: tgApiBase,
      vpChayRetryRunner: retryRunner
    });
    const tickAgain2 = await runLightweightGuardOnce(tmpRoot, {
      now: new Date("2026-11-27T07:12:00.000Z"),
      timezoneOffsetMinutes: 420,
      telegramApiBaseUrl: tgApiBase,
      vpChayRetryRunner: retryRunner
    });
    expect(tickAgain1.rateLimitRetryAction).toBe("NONE");
    expect(tickAgain2.rateLimitRetryAction).toBe("NONE");
    expect(retryCount).toBe(1);

    const inboxAfterRetry = await readOwnerInbox(brandRoot);
    expect(inboxAfterRetry.escalations.some((e) => e.type === "CLAUDE_QUOTA_LIMIT_REACHED")).toBe(true);
    expect(tgMessages.length).toBeGreaterThanOrEqual(1);

    // Case B: Reset falls after 22:00 UTC+7 (`23:40` = `2026-11-27T16:40:00.000Z`) -> MUST NOT retry!
    await fs.writeFile(
      lastRunPath,
      JSON.stringify({
        startedAt: "2026-11-27T16:25:00.000Z",
        finishedAt: "2026-11-27T16:26:00.000Z",
        exitCode: 75,
        dryRun: true,
        logPath: "workspace/logs/vp-chay-20261127-232500.log",
        retryAfter: "2026-11-27T16:40:00.000Z",
        retryAttempted: false
      }),
      "utf8"
    );

    const tickLateNight = await runLightweightGuardOnce(tmpRoot, {
      now: new Date("2026-11-27T16:50:00.000Z"),
      timezoneOffsetMinutes: 420,
      telegramApiBaseUrl: tgApiBase,
      vpChayRetryRunner: retryRunner
    });
    expect(tickLateNight.rateLimitRetryAction).toBe("SKIPPED_AFTER_22H");
    expect(retryCount).toBe(1); // still 1 — zero late-night retry!
  });

  it("3. writes exitCode=75 and retryAfter into workspace/.runs/last-vp-chay.json when scripts/run-tang1.ps1 hits a 429 response", async () => {
    if (process.platform !== "win32") return;

    const fakeBin = path.join(tmpRoot, "bin-429");
    const wsDir = path.join(tmpRoot, "ws-429");
    await Promise.all([
      fs.mkdir(fakeBin, { recursive: true }),
      fs.mkdir(wsDir, { recursive: true })
    ]);

    const mockJs = path.join(fakeBin, "cli.js");
    await fs.writeFile(
      mockJs,
      `console.log(JSON.stringify({ type: "result", is_error: true, api_error_status: 429, api_error_type: "rate_limit_error", result: "You've hit your 5-hour limit · resets 3:30pm (Asia/Bangkok)" }));\nprocess.exit(1);\n`,
      "utf8"
    );
    const mockCmd = path.join(fakeBin, "claude.cmd");
    await fs.writeFile(mockCmd, `@echo off\r\n"${process.execPath}" "%~dp0\\cli.js" %*\r\n`, "utf8");

    const scriptPath = path.resolve(process.cwd(), "scripts", "run-tang1.ps1");
    const psRes = spawnSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        scriptPath,
        "-DryRun",
        "-ClaudeCliPath",
        mockCmd,
        "-WorkspaceDir",
        wsDir
      ],
      { cwd: tmpRoot, encoding: "utf8", timeout: 45_000 }
    );

    const rawRunTang1 = await fs.readFile(scriptPath, "utf8");
    expect(rawRunTang1).not.toContain("\\b429\\b");

    expect(psRes.status).toBe(75);
    const lastRunRaw = JSON.parse(
      await fs.readFile(path.join(wsDir, ".runs", "last-vp-chay.json"), "utf8")
    ) as { exitCode: number; retryAfter?: string; retryAttempted?: boolean };
    expect(lastRunRaw.exitCode).toBe(75);
    expect(typeof lastRunRaw.retryAfter).toBe("string");
    expect(Number.isFinite(Date.parse(lastRunRaw.retryAfter!))).toBe(true);
    expect(lastRunRaw.retryAttempted).toBe(false);
  }, 30_000);

  it("4. [S3] passes -LaChayLai on guard retry and marks retryAttempted=true so a repeated 429 returns NONE", async () => {
    if (process.platform !== "win32") return;

    const retrySpawnArgs = buildRunTang1RetrySpawnArgs({ rootDir: tmpRoot, dryRun: true });
    expect(retrySpawnArgs).toContain("-LaChayLai");
    expect(retrySpawnArgs).toContain("-DryRun");

    const fakeBin = path.join(tmpRoot, "bin-429-retry");
    const retryWorkspace = path.join(tmpRoot, "workspace");
    await Promise.all([
      fs.mkdir(fakeBin, { recursive: true }),
      fs.mkdir(retryWorkspace, { recursive: true })
    ]);

    const mockJs = path.join(fakeBin, "cli.js");
    await fs.writeFile(
      mockJs,
      `console.log(JSON.stringify({ type: "result", is_error: true, api_error_status: 429, api_error_type: "rate_limit_error", result: "You've hit your 5-hour limit · resets 3:30pm (Asia/Bangkok)" }));\nprocess.exit(1);\n`,
      "utf8"
    );
    const mockCmd = path.join(fakeBin, "claude.cmd");
    await fs.writeFile(mockCmd, `@echo off\r\n"${process.execPath}" "%~dp0\\cli.js" %*\r\n`, "utf8");

    const scriptPath = path.resolve(process.cwd(), "scripts", "run-tang1.ps1");
    const psRetryRes = spawnSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        scriptPath,
        "-LaChayLai",
        "-DryRun",
        "-ClaudeCliPath",
        mockCmd,
        "-WorkspaceDir",
        retryWorkspace
      ],
      { cwd: tmpRoot, encoding: "utf8", timeout: 45_000 }
    );
    expect(psRetryRes.status).toBe(75);

    const retryLastRun = JSON.parse(
      await fs.readFile(path.join(retryWorkspace, ".runs", "last-vp-chay.json"), "utf8")
    ) as { exitCode: number; retryAfter?: string; retryAttempted?: boolean };
    expect(retryLastRun.exitCode).toBe(75);
    expect(retryLastRun.retryAttempted).toBe(true);

    let chainedRetries = 0;
    const afterRetry429Ms = Date.parse(retryLastRun.retryAfter!) + 10 * 60_000;
    const guardAfterRetry429 = await runLightweightGuardOnce(tmpRoot, {
      now: new Date(afterRetry429Ms),
      timezoneOffsetMinutes: 420,
      vpChayRetryRunner: async () => {
        chainedRetries += 1;
      }
    });
    expect(guardAfterRetry429.rateLimitRetryAction).toBe("NONE");
    expect(chainedRetries).toBe(0);
  }, 30_000);
});

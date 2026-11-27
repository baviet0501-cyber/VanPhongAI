import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  prepareWin32SpawnTarget,
  resolveClaudeCliExecutable,
  spawnClaudeCliRunner
} from "../src/llm/claude-cli-provider.js";
import { runVpDoctor } from "../src/onboarding/vp-doctor.js";

describe("Package 7 — Multi-Candidate Claude CLI Resolution, npm .cmd Shims, Run Log & Doctor --version", () => {
  let tmpRoot = "";

  beforeEach(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-pkg7-claude-cli-"));
  });

  afterEach(async () => {
    if (tmpRoot) {
      await fs.rm(tmpRoot, { recursive: true, force: true }).catch(() => undefined);
    }
  });

  it("1. skips a broken claude.cmd shim first in PATH and selects the valid claude.cmd shim behind it, and supports npm cli.js shims without .exe", async () => {
    const brokenDir = "C:\\FakePath\\BrokenFirst";
    const goodExeDir = "C:\\FakePath\\GoodSecond";
    const npmJsDir = "C:\\FakePath\\NpmJsThird";

    const brokenShimPath = `${brokenDir}\\claude.cmd`;
    const goodShimPath = `${goodExeDir}\\claude.cmd`;
    const goodExePath = `${goodExeDir}\\node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe`;
    const npmJsShimPath = `${npmJsDir}\\claude.cmd`;
    const npmJsEntryPath = `${npmJsDir}\\node_modules\\@anthropic-ai\\claude-code\\cli.js`;

    const existingPaths = new Set([
      brokenShimPath,
      goodShimPath,
      goodExePath,
      npmJsShimPath,
      npmJsEntryPath
    ]);

    const shimContents: Record<string, string> = {
      [brokenShimPath]: `@ECHO off\r\n"%~dp0\\missing_folder\\claude.exe" %*\r\n`,
      [goodShimPath]: `@ECHO off\r\n"%~dp0\\node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe" %*\r\n`,
      [npmJsShimPath]: `@ECHO off\r\nnode "%~dp0\\node_modules\\@anthropic-ai\\claude-code\\cli.js" %*\r\n`
    };

    // Case A: Broken shim first, good exe-backed shim second -> picks `goodExePath`
    const resGoodSecond = resolveClaudeCliExecutable({
      env: {
        PATH: `${brokenDir};${goodExeDir};${npmJsDir}`,
        USERPROFILE: "C:\\NoLocalBinUser"
      },
      platform: "win32",
      pathExistsFn: (p) => existingPaths.has(p),
      readFileSyncFn: (p) => shimContents[p] ?? ""
    });
    expect(resGoodSecond.found).toBe(true);
    expect(resGoodSecond.source).toBe("WIN32_CMD_SHIM");
    expect(resGoodSecond.executablePath).toBe(goodExePath);

    // Case B: Broken shim first, npm `node ... cli.js` shim second (no claude.exe!) -> picks `.cmd` file itself
    const resNpmJs = resolveClaudeCliExecutable({
      env: {
        PATH: `${brokenDir};${npmJsDir}`,
        USERPROFILE: "C:\\NoLocalBinUser"
      },
      platform: "win32",
      pathExistsFn: (p) => existingPaths.has(p),
      readFileSyncFn: (p) => shimContents[p] ?? ""
    });
    expect(resNpmJs.found).toBe(true);
    expect(resNpmJs.source).toBe("WIN32_CMD_SHIM");
    expect(resNpmJs.executablePath).toBe(npmJsShimPath);
  });

  it("2. executes a real npm-style claude.cmd shim (node cli.js, no .exe) after a broken claude.cmd shim in both spawnClaudeCliRunner and scripts/run-tang1.ps1, logging CLAUDE_CLI_RESOLVED", async () => {
    if (process.platform !== "win32") return;

    const brokenDir = path.join(tmpRoot, "bin-broken-1");
    const npmDir = path.join(tmpRoot, "bin-npm-2");
    const fakeHome = path.join(tmpRoot, "fake-user-home");
    const workspaceDir = path.join(tmpRoot, "workspace");
    await Promise.all([
      fs.mkdir(brokenDir, { recursive: true }),
      fs.mkdir(path.join(npmDir, "pkg"), { recursive: true }),
      fs.mkdir(fakeHome, { recursive: true }),
      fs.mkdir(workspaceDir, { recursive: true })
    ]);

    // 1) First PATH entry: broken claude.cmd pointing to non-existent claude.exe
    await fs.writeFile(
      path.join(brokenDir, "claude.cmd"),
      `@echo off\r\n"%~dp0\\does-not-exist\\claude.exe" %*\r\n`,
      "utf8"
    );

    // 2) Second PATH entry: npm-style claude.cmd running `node "%~dp0\pkg\cli.js" %*` (NO claude.exe!)
    const cliJsPath = path.join(npmDir, "pkg", "cli.js");
    await fs.writeFile(
      cliJsPath,
      `const args = process.argv.slice(2);\nif (args.includes("--version")) {\n  console.log("2.1.304 (Claude Code Mock)");\n  process.exit(0);\n}\nconsole.log(JSON.stringify({ type: "result", subtype: "success", is_error: false, result: "OK_FROM_NPM_CMD_SHIM", structured_output: { ok: true } }));\n`,
      "utf8"
    );
    const npmCmdPath = path.join(npmDir, "claude.cmd");
    await fs.writeFile(
      npmCmdPath,
      `@echo off\r\n"${process.execPath}" "%~dp0\\pkg\\cli.js" %*\r\n`,
      "utf8"
    );

    // Verify `spawnClaudeCliRunner` runs `npmCmdPath` directly on Windows without shell:true or EINVAL
    const directRes = await spawnClaudeCliRunner({
      command: npmCmdPath,
      args: ["--version"],
      stdinPrompt: "",
      timeoutMs: 10_000,
      cwd: tmpRoot
    });
    expect(directRes.exitCode).toBe(0);
    expect(directRes.stdout.trim()).toContain("2.1.304 (Claude Code Mock)");

    // Verify `scripts/run-tang1.ps1` skips broken shim #1, runs npm `.cmd` shim #2, exits 0, and logs `CLAUDE_CLI_RESOLVED: <npmCmdPath>`
    const scriptPath = path.resolve(process.cwd(), "scripts", "run-tang1.ps1");
    const sysRoot = process.env.SystemRoot || "C:\\Windows";
    const psEnv: NodeJS.ProcessEnv = {
      ...process.env,
      CLAUDE_CLI_PATH: "",
      USERPROFILE: fakeHome,
      PATH: `${brokenDir};${npmDir};${path.dirname(process.execPath)};${sysRoot}\\System32;${sysRoot}\\System32\\WindowsPowerShell\\v1.0`
    };
    delete psEnv.CLAUDE_CLI_PATH;

    const psRes = spawnSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        scriptPath,
        "-DryRun",
        "-WorkspaceDir",
        workspaceDir
      ],
      { cwd: tmpRoot, encoding: "utf8", env: psEnv, timeout: 45_000 }
    );

    expect(psRes.status).toBe(0);
    const logsDir = path.join(workspaceDir, "logs");
    const logFiles = await fs.readdir(logsDir);
    expect(logFiles.length).toBe(1);
    const logText = await fs.readFile(path.join(logsDir, logFiles[0]!), "utf8");
    expect(logText).toContain(`CLAUDE_CLI_RESOLVED: ${npmCmdPath}`);
    expect(logText).toContain("OK_FROM_NPM_CMD_SHIM");
  });

  it("3. displays both the resolved Claude CLI path and --version output in vp doctor Check #2", async () => {
    const fakeExe = "C:\\Tools\\Claude\\claude.exe";
    await fs.mkdir(path.join(tmpRoot, "workspace"), { recursive: true });
    await fs.writeFile(
      path.join(tmpRoot, ".mcp.json"),
      JSON.stringify({ mcpServers: { "vanphongai-mcp": { command: "npx", args: ["tsx", "src/mcp/server.ts"] } } }),
      "utf8"
    );
    await fs.writeFile(
      path.join(tmpRoot, "workspace", "autopilot.config.json"),
      JSON.stringify({ llmProvider: "CLAUDE_CODE", claudeCliPath: fakeExe }),
      "utf8"
    );

    const report = await runVpDoctor({
      rootDir: tmpRoot,
      skipClaude: false,
      timezoneOffsetMinutes: 420,
      claudeRunner: async (req) => {
        if (req.args.includes("--version")) {
          return { exitCode: 0, stdout: "2.1.304 (Claude Code)\n", stderr: "" };
        }
        if (req.args.includes("WebSearch")) {
          return {
            exitCode: 0,
            stdout: JSON.stringify({
              is_error: false,
              result: "WHO Home",
              permission_denials: [],
              usage: { server_tool_use: { web_search_requests: 1 } }
            }),
            stderr: ""
          };
        }
        return {
          exitCode: 0,
          stdout: JSON.stringify({
            type: "result",
            is_error: false,
            structured_output: { ok: true }
          }),
          stderr: ""
        };
      }
    });

    const claudeRow = report.rows.find((r) => r.id === "2_CLAUDE_AND_WEBSEARCH");
    expect(claudeRow?.status).toBe("ĐẠT");
    expect(claudeRow?.detail).toContain(fakeExe);
    expect(claudeRow?.detail).toContain("--version: 2.1.304 (Claude Code)");
  });

  it('4. [N4] preserves special arguments like "a|b" verbatim via npm .cmd shims and rejects raw cmd_script batch shims clearly instead of invoking cmd.exe', async () => {
    const npmDir = path.join(tmpRoot, "n4-npm-shim");
    await fs.mkdir(path.join(npmDir, "pkg"), { recursive: true });

    const cliJsPath = path.join(npmDir, "pkg", "cli.js");
    await fs.writeFile(
      cliJsPath,
      `console.log(JSON.stringify({ argv: process.argv.slice(2) }));\n`,
      "utf8"
    );
    const npmCmdPath = path.join(npmDir, "claude.cmd");
    await fs.writeFile(
      npmCmdPath,
      `@echo off\r\n"${process.execPath}" "%~dp0\\pkg\\cli.js" %*\r\n`,
      "utf8"
    );

    if (process.platform === "win32") {
      const specialArgs = ["--json-schema", '"a|b"', '{"expr":"x&y<z>^w%PATH%"}'];
      const runRes = await spawnClaudeCliRunner({
        command: npmCmdPath,
        args: specialArgs,
        stdinPrompt: "",
        timeoutMs: 10_000,
        cwd: tmpRoot
      });
      expect(runRes.exitCode).toBe(0);
      const parsed = JSON.parse(runRes.stdout.trim()) as { argv: string[] };
      expect(parsed.argv).toEqual(specialArgs);
    }

    // Raw batch file (`cmd_script`, without claude.exe or .js) MUST be rejected with a clear error, never passed to cmd.exe
    const markerPath = path.join(tmpRoot, "must-not-run.txt");
    const rawBatchPath = path.join(tmpRoot, "unsafe-custom.cmd");
    await fs.writeFile(
      rawBatchPath,
      `@echo off\r\necho PWNED > "${markerPath}"\r\n`,
      "utf8"
    );

    expect(() => prepareWin32SpawnTarget(rawBatchPath, ['"a|b"'], "win32")).toThrow(
      /UNSUPPORTED_CMD_SCRIPT_SHIM/
    );

    if (process.platform === "win32") {
      await expect(
        spawnClaudeCliRunner({
          command: rawBatchPath,
          args: ['"a|b"'],
          stdinPrompt: "",
          timeoutMs: 5_000,
          cwd: tmpRoot
        })
      ).rejects.toThrow(/UNSUPPORTED_CMD_SCRIPT_SHIM/);

      const markerExists = await fs
        .stat(markerPath)
        .then(() => true)
        .catch(() => false);
      expect(markerExists).toBe(false);
    }
  });
});

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCli } from "../src/cli/index.js";
import { saveTwoTierConnections } from "../src/office-server/connections-manager.js";
import { runVpDoctor } from "../src/onboarding/vp-doctor.js";

describe("Package 10 — Clean-Machine Non-Interactive Setup (--khong-hoi), allowScripts & 8-Step README", () => {
  let tmpRoot = "";

  beforeEach(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-pkg10-setup-"));
  });

  afterEach(async () => {
    if (tmpRoot) {
      await fs.rm(tmpRoot, { recursive: true, force: true }).catch(() => undefined);
    }
  });

  it("1. creates .mcp.json (only vanphongai-mcp) and default workspace/autopilot.config.json via 'vp setup --khong-hoi' with zero prompts and zero secret inputs, and preserves existing settings on re-run", async () => {
    // Run on completely blank directory
    await runCli(["setup", "--khong-hoi"], tmpRoot);

    const mcpRaw = JSON.parse(await fs.readFile(path.join(tmpRoot, ".mcp.json"), "utf8")) as {
      mcpServers?: Record<string, { command: string; args: string[]; cwd: string }>;
    };
    expect(Object.keys(mcpRaw.mcpServers ?? {})).toEqual(["vanphongai-mcp"]);
    expect(mcpRaw.mcpServers?.["vanphongai-mcp"]?.cwd).toBe(tmpRoot);

    const cfgPath = path.join(tmpRoot, "workspace", "autopilot.config.json");
    const cfgRaw = JSON.parse(await fs.readFile(cfgPath, "utf8")) as Record<string, unknown>;
    expect(cfgRaw.llmProvider).toBe("CLAUDE_CODE");
    expect((cfgRaw.telegram as { enabled?: boolean })?.enabled).toBe(false);

    // Save All1 key + Telegram bypass confirmation, then re-run `setup --khong-hoi` -> preserves existing config!
    await saveTwoTierConnections(tmpRoot, null, {
      global: {
        all1Browser: { endpointUrl: "http://127.0.0.1:47860/mcp", apiKey: "all1-secret-keep" },
        telegramBypassConfirmation: {
          accepted: true,
          acceptedBy: "OWNER_WEB_UI",
          acceptedAt: "2026-11-27T02:00:00.000Z"
        }
      }
    });

    await runCli(["setup", "--khong-hoi"], tmpRoot);
    const cfgAfter = JSON.parse(await fs.readFile(cfgPath, "utf8")) as {
      all1Browser?: { apiKey?: string };
      telegramBypassConfirmation?: { accepted?: boolean };
    };
    expect(cfgAfter.all1Browser?.apiKey).toBe("all1-secret-keep");
    expect(cfgAfter.telegramBypassConfirmation?.accepted).toBe(true);
  });

  it("2. recommends 'npm run vp -- setup --khong-hoi' in vp doctor when .mcp.json is missing, configures esbuild in package.json allowScripts, and documents the 8-step clean install in README.md", async () => {
    const docMissingMcp = await runVpDoctor({
      rootDir: tmpRoot,
      skipClaude: true,
      timezoneOffsetMinutes: 420
    });
    const row1 = docMissingMcp.rows.find((r) => r.id === "1_NODE_AND_MCP");
    expect(row1?.status).toBe("LỖI");
    expect(row1?.fix).toContain("npm run vp -- setup --khong-hoi");
    expect(row1?.fix).not.toContain("Copy-Item");

    const [pkgJsonRaw, readmeRaw] = await Promise.all([
      fs.readFile(path.resolve(process.cwd(), "package.json"), "utf8"),
      fs.readFile(path.resolve(process.cwd(), "README.md"), "utf8")
    ]);
    const pkgJson = JSON.parse(pkgJsonRaw) as { allowScripts?: Record<string, boolean> };
    const allowKeys = Object.keys(pkgJson.allowScripts ?? {});
    expect(allowKeys.some((k) => k === "esbuild" || k.startsWith("esbuild@"))).toBe(true);

    // Verify 8-step order in README.md
    expect(readmeRaw).not.toContain("copy .mcp.json.example .mcp.json");
    const idx1 = readmeRaw.indexOf("1. **Đăng nhập Claude CLI:**");
    const idx2 = readmeRaw.indexOf("2. **Cài đặt gói phụ thuộc:**");
    const idx3 = readmeRaw.indexOf("npm run vp -- setup --khong-hoi", idx2);
    const idx4 = readmeRaw.indexOf("4. **Mở phiên Claude Code mới**");
    const idx5 = readmeRaw.indexOf("5. **Chạy `/vp-setup`**");
    const idx6 = readmeRaw.indexOf("6. **Mở Văn Phòng Kính AI 3D & nhập kết nối:**");
    const idx7 = readmeRaw.indexOf("7. **Chạy kiểm tra tổng thể (`doctor`):**");
    const idx8 = readmeRaw.indexOf("8. **Đặt lịch chạy tự động:**");
    expect(idx1).toBeGreaterThan(0);
    expect(idx2).toBeGreaterThan(idx1);
    expect(idx3).toBeGreaterThan(idx2);
    expect(idx4).toBeGreaterThan(idx3);
    expect(idx5).toBeGreaterThan(idx4);
    expect(idx6).toBeGreaterThan(idx5);
    expect(idx7).toBeGreaterThan(idx6);
    expect(idx8).toBeGreaterThan(idx7);
  });
});

import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import {
  AGENT_ROLE_IDS,
  AgentRuntimeConfigSchema,
  SUBAGENT_ROLE_IDS,
  applyAgentRuntimePreset,
  parseClaudeAgentMarkdown,
  readAgentRuntime,
  renderClaudeLaunch,
  updateRoleModel,
  updateRoleSkills
} from "../src/agents/agent-runtime-config.js";
import {
  ClaudeCliProvider,
  setDefaultClaudeCliRunnerForTests
} from "../src/llm/claude-cli-provider.js";
import {
  CodexCliProvider,
  parseCodexCmdShim,
  setDefaultCodexCliRunnerForTests
} from "../src/llm/codex-cli-provider.js";
import {
  parseClaudeJsonUsage,
  parseCodexJsonlUsage,
  recordVpChayUsageRun,
  summarizeUsageLast7Days
} from "../src/llm/usage-ledger.js";
import { compareReviewerModels } from "../src/llm/reviewer-compare.js";
import { createVanPhongMcpServer } from "../src/mcp/server.js";
import { handleReportSummary } from "../src/mcp/claude-brain-tools.js";
import { startOfficeServer } from "../src/office-server/server.js";
import { runVpDoctor } from "../src/onboarding/vp-doctor.js";
import { initBrandVault, setActiveBrand } from "../src/brain/vault.js";
import { runBrandAutoRecon } from "../src/onboarding/auto-recon.js";
import { compileBrandBrain } from "../src/onboarding/brand-compiler.js";
import { saveDraftToQueue } from "../src/autopilot/draft-queue-and-trust.js";
import { runCli } from "../src/cli/index.js";

const REPO_ROOT = process.cwd();
const tempDirs: string[] = [];

async function makeTempWorkspace(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  await fs.mkdir(path.join(dir, ".claude", "agents"), { recursive: true });
  for (const role of SUBAGENT_ROLE_IDS) {
    const srcMd = await fs.readFile(path.join(REPO_ROOT, ".claude", "agents", `${role}.md`), "utf8");
    await fs.writeFile(path.join(dir, ".claude", "agents", `${role}.md`), srcMd, "utf8");
  }
  return dir;
}

async function setupBrand(rootDir: string, slug: string): Promise<string> {
  const paths = await initBrandVault(rootDir, slug);
  await setActiveBrand(rootDir, slug);
  await fs.writeFile(
    path.join(paths.inputDir, "brief.md"),
    [
      "# DermaCalm Demo",
      "- USP: Phục hồi hàng rào da dịu nhẹ chuẩn da liễu",
      "- SKU: DC-B5 | Tên: Serum Phục Hồi B5 30ml | Giá bán: 420000 VND"
    ].join("\n"),
    "utf8"
  );
  const audit = await runBrandAutoRecon(paths.brandRoot);
  await compileBrandBrain(paths.brandRoot, audit, {
    brandSlug: slug,
    cogsRatio: 0.3,
    codReturnRate: 0.08
  });
  return paths.brandRoot;
}

function sha256(content: Buffer | string): string {
  return crypto.createHash("sha256").update(content).digest("hex");
}

describe("Model Selection, Codex Reviewer & 7-Day Usage Accounting (Branch B)", () => {
  beforeEach(() => {
    setDefaultClaudeCliRunnerForTests(null);
    setDefaultCodexCliRunnerForTests(null);
  });

  afterEach(async () => {
    setDefaultClaudeCliRunnerForTests(null);
    setDefaultCodexCliRunnerForTests(null);
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
  });

  it("1. keeps launch args unchanged when workspace/agent-runtime.json does not exist", async () => {
    const root = await makeTempWorkspace("vp-b-t1-");
    const rendered = await renderClaudeLaunch(root, { claudeVersionOverride: "2.1.304" });

    expect(rendered.hasRuntimeConfig).toBe(false);
    expect(rendered.extraArgs).toEqual([]);
    expect(rendered.generatedAgentsFilePath).toBeNull();
    expect(rendered.skippedDueToVersion).toBe(false);
    await expect(
      fs.access(path.join(root, "workspace", ".runs", "agents.generated.json"))
    ).rejects.toThrow();
  });

  it("2. rejects unknown role IDs, out-of-list models, [1m], opusplan, inherit on primary roles, and CODEX for non-reviewer roles", async () => {
    const root = await makeTempWorkspace("vp-b-t2-");

    // Unknown role ID
    const defaultCfg = (await readAgentRuntime(root)).config;
    const unknownRoleRes = AgentRuntimeConfigSchema.safeParse({
      ...defaultCfg,
      roles: {
        ...defaultCfg.roles,
        "hacker-role": { provider: "CLAUDE_CODE", model: "sonnet" }
      }
    });
    expect(unknownRoleRes.success).toBe(false);

    // Out-of-list Claude model
    await expect(
      updateRoleModel(root, "noi-dung", { provider: "CLAUDE_CODE", model: "gpt-4o" }, "OWNER_CLI")
    ).rejects.toThrow();

    // Blocked [1m] variants
    await expect(
      updateRoleModel(
        root,
        "orchestrator",
        { provider: "CLAUDE_CODE", model: "opus[1m]" },
        "OWNER_CLI"
      )
    ).rejects.toThrow(/\[1m\]/i);

    await expect(
      updateRoleModel(
        root,
        "noi-dung",
        { provider: "CLAUDE_CODE", model: "claude-sonnet-4-6[1m]" },
        "OWNER_CLI"
      )
    ).rejects.toThrow(/\[1m\]/i);

    // Blocked opusplan
    await expect(
      updateRoleModel(
        root,
        "orchestrator",
        { provider: "CLAUDE_CODE", model: "opusplan" },
        "OWNER_CLI"
      )
    ).rejects.toThrow(/opusplan/i);

    // `inherit` allowed only on subagents, rejected on orchestrator & reviewer
    await expect(
      updateRoleModel(root, "orchestrator", { provider: "CLAUDE_CODE", model: "inherit" }, "OWNER_CLI")
    ).rejects.toThrow();
    await expect(
      updateRoleModel(root, "reviewer", { provider: "CLAUDE_CODE", model: "inherit" }, "OWNER_CLI")
    ).rejects.toThrow();

    // CODEX rejected on non-reviewer roles with exact required message
    for (const nonReviewer of ["orchestrator", "doi-thu", "tin-tuc", "noi-dung", "dang-bai", "quang-cao"]) {
      await expect(
        updateRoleModel(root, nonReviewer, { provider: "CODEX", model: "gpt-5.4" }, "OWNER_CLI")
      ).rejects.toThrow(/Chạy chuỗi bằng Codex: đợt sau/);
    }

    // Fallback model more expensive than primary rejected
    await expect(
      updateRoleModel(
        root,
        "tin-tuc",
        { provider: "CLAUDE_CODE", model: "haiku", fallbackModel: "opus" },
        "OWNER_CLI"
      )
    ).rejects.toThrow();

    // Valid presets + CODEX on reviewer + updateRoleSkills (A2 contract)
    await applyAgentRuntimePreset(root, "tiet-kiem", "OWNER_CLI");
    await updateRoleModel(root, "reviewer", { provider: "CODEX", model: "gpt-5.4" }, "OWNER_CLI");
    const withSkills = await updateRoleSkills(root, "noi-dung", [
      "tier1-content-matrix/monthly-funnel-content-matrix",
      "tier1-content-matrix/hook-18-tactics-and-5-variants"
    ]);
    expect(withSkills.roles.reviewer.provider).toBe("CODEX");
    expect(withSkills.roles["noi-dung"].skills).toEqual([
      "tier1-content-matrix/monthly-funnel-content-matrix",
      "tier1-content-matrix/hook-18-tactics-and-5-variants"
    ]);
    expect(Object.keys(withSkills.roles).sort()).toEqual([...AGENT_ROLE_IDS].sort());
  });

  it("3 & 4. generates --agents JSON with identical tools from .claude/agents/*.md, configured models/skills, skips old Claude < 2.1.281, and leaves .claude/agents/*.md byte-for-byte untouched", async () => {
    const root = await makeTempWorkspace("vp-b-t3-4-");

    // Snapshot hashes of .claude/agents/*.md before render
    const beforeHashes = new Map<string, string>();
    for (const role of SUBAGENT_ROLE_IDS) {
      const buf = await fs.readFile(path.join(root, ".claude", "agents", `${role}.md`));
      beforeHashes.set(role, sha256(buf));
    }

    await applyAgentRuntimePreset(root, "tiet-kiem", "OWNER_CLI");
    await updateRoleModel(
      root,
      "orchestrator",
      { provider: "CLAUDE_CODE", model: "opus", fallbackModel: "sonnet,haiku" },
      "OWNER_CLI"
    );
    await updateRoleSkills(root, "doi-thu", [
      "tier1-competitor-spy/competitor-ad-and-funnel-teardown"
    ]);

    // Older Claude CLI (< 2.1.281) must skip per-role config and emit warning
    const oldVerRes = await renderClaudeLaunch(root, { claudeVersionOverride: "2.1.280" });
    expect(oldVerRes.skippedDueToVersion).toBe(true);
    expect(oldVerRes.extraArgs).toEqual([]);
    expect(oldVerRes.warnings.length).toBeGreaterThan(0);

    // Supported Claude CLI (>= 2.1.281) renders agents.generated.json
    const rendered = await renderClaudeLaunch(root, { claudeVersionOverride: "2.1.304" });
    expect(rendered.hasRuntimeConfig).toBe(true);
    expect(rendered.skippedDueToVersion).toBe(false);
    expect(rendered.generatedAgentsFilePath).toBe(
      path.join(root, "workspace", ".runs", "agents.generated.json")
    );
    expect(rendered.extraArgs).toEqual([
      "--model",
      "opus",
      "--agents",
      path.join(root, "workspace", ".runs", "agents.generated.json"),
      "--fallback-model",
      "sonnet,haiku",
      "--plugin-dir",
      path.join(root, "workspace", ".runtime", "vp-skills")
    ]);

    const genJson = JSON.parse(
      await fs.readFile(rendered.generatedAgentsFilePath!, "utf8")
    ) as Record<string, { tools: string[]; model: string; skills?: string[]; prompt: string }>;

    for (const role of SUBAGENT_ROLE_IDS) {
      const mdPath = path.join(root, ".claude", "agents", `${role}.md`);
      const mdContent = await fs.readFile(mdPath, "utf8");
      expect(sha256(Buffer.from(mdContent, "utf8"))).toBe(beforeHashes.get(role));

      const parsedMd = parseClaudeAgentMarkdown(mdContent, role);
      expect(genJson[role]).toBeDefined();
      expect(genJson[role]!.tools).toEqual(parsedMd.tools);
    }

    expect(genJson["doi-thu"]!.model).toBe("sonnet");
    expect(genJson["doi-thu"]!.skills).toEqual(["vp-pin-competitor-ad-and-funnel-teardown"]);
    expect(genJson["tin-tuc"]!.model).toBe("haiku");
    expect(genJson["dang-bai"]!.model).toBe("haiku");
    expect(genJson["quang-cao"]!.model).toBe("haiku");
  });

  it("3c. a full-config save keeps attached skills and ignores skills sent by the client", async () => {
    const { writeAgentRuntime } = await import("../src/agents/agent-runtime-config.js");
    const root = await makeTempWorkspace("vp-b-t3c-");
    await applyAgentRuntimePreset(root, "tiet-kiem", "OWNER_CLI");
    await updateRoleSkills(root, "noi-dung", [
      "tier1-content-matrix/monthly-funnel-content-matrix"
    ]);

    const stale = (await readAgentRuntime(root)).config;
    const clientRoles = JSON.parse(JSON.stringify(stale.roles));
    clientRoles["noi-dung"].skills = ["injected-a", "injected-b"];
    clientRoles["doi-thu"].skills = ["injected-c"];
    clientRoles["tin-tuc"].model = "sonnet";

    const saved = await writeAgentRuntime(root, { roles: clientRoles }, "OWNER_UI");
    expect(saved.roles["tin-tuc"].model).toBe("sonnet");
    expect(saved.roles["noi-dung"].skills).toEqual([
      "tier1-content-matrix/monthly-funnel-content-matrix"
    ]);
    expect(saved.roles["doi-thu"].skills).toBeUndefined();
  });

  it("3b. refuses to render --agents when a subagent definition has no tools line or a mismatched name", async () => {
    const root = await makeTempWorkspace("vp-b-t3b-");
    await applyAgentRuntimePreset(root, "tiet-kiem", "OWNER_CLI");
    const mdPath = path.join(root, ".claude", "agents", "dang-bai.md");
    const original = await fs.readFile(mdPath, "utf8");

    await fs.writeFile(mdPath, original.replace(/^tools:.*\r?\n/m, ""), "utf8");
    await expect(
      renderClaudeLaunch(root, { claudeVersionOverride: "2.1.304" })
    ).rejects.toThrow(/AGENT_TOOLS_EMPTY/);
    await expect(
      fs.access(path.join(root, "workspace", ".runs", "agents.generated.json"))
    ).rejects.toThrow();

    await fs.writeFile(mdPath, original.replace(/^name:.*$/m, "name: dang-bai-2"), "utf8");
    await expect(
      renderClaudeLaunch(root, { claudeVersionOverride: "2.1.304" })
    ).rejects.toThrow(/AGENT_NAME_MISMATCH/);
  });

  it("5. rejects Office API model save routes without X-VP-Session-Token (403) and saves cleanly with valid token on test port 4175", async () => {
    const root = await makeTempWorkspace("vp-b-t5-");
    await setupBrand(root, "derma-port-4175");
    const server = await startOfficeServer({ rootDir: root, port: 4175 });

    try {
      // Missing session token -> 403
      const unauthSave = await fetch(`${server.baseUrl}/api/models/runtime`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roleId: "tin-tuc",
          provider: "CLAUDE_CODE",
          model: "haiku"
        })
      });
      expect(unauthSave.status).toBe(403);

      const unauthPreset = await fetch(`${server.baseUrl}/api/models/preset`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preset: "tiet-kiem" })
      });
      expect(unauthPreset.status).toBe(403);

      // Valid session token -> 200
      const okPreset = await fetch(`${server.baseUrl}/api/models/preset`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-VP-Session-Token": server.sessionToken
        },
        body: JSON.stringify({ preset: "tiet-kiem" })
      });
      expect(okPreset.status).toBe(200);
      const presetBody = (await okPreset.json()) as {
        exists: boolean;
        config: { updatedBy: string; roles: Record<string, { model: string }> };
      };
      expect(presetBody.exists).toBe(true);
      expect(presetBody.config.updatedBy).toBe("OWNER_UI");
      expect(presetBody.config.roles["tin-tuc"]!.model).toBe("haiku");

      // Blocked model via UI route -> 400
      const blockedSave = await fetch(`${server.baseUrl}/api/models/runtime`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-VP-Session-Token": server.sessionToken
        },
        body: JSON.stringify({
          roleId: "noi-dung",
          provider: "CLAUDE_CODE",
          model: "opus[1m]"
        })
      });
      expect(blockedSave.status).toBe(400);

      // GET /api/models/runtime returns config & 7-day usage
      const getRes = await fetch(`${server.baseUrl}/api/models/runtime`);
      expect(getRes.status).toBe(200);
      const getBody = (await getRes.json()) as {
        exists: boolean;
        usageLast7Days: { note: string };
      };
      expect(getBody.exists).toBe(true);
      expect(getBody.usageLast7Days.note).toContain("ước tính");
      expect(getBody.usageLast7Days.note).toContain("gói Max không tính tiền theo số này");

      // Check index.html has Model button & model-panel.js script tag
      const htmlRes = await fetch(`${server.baseUrl}/`);
      const html = await htmlRes.text();
      expect(html).toContain('id="btn-open-models"');
      expect(html).toContain('src="/model-panel.js"');
    } finally {
      await server.close();
    }
  });

  it("6. exposes ZERO MCP tools for changing models, attaching skills, approving posts, or enabling permissions", async () => {
    const root = await makeTempWorkspace("vp-b-t6-");
    await setupBrand(root, "derma-mcp-tools");
    const mcpServer = createVanPhongMcpServer(root);
    const client = new Client({ name: "model-audit-client", version: "1.0.0" });
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await Promise.all([mcpServer.connect(st), client.connect(ct)]);

    try {
      const listed = await client.listTools();
      const toolNames = listed.tools.map((t) => t.name);
      for (const name of toolNames) {
        expect(name).not.toMatch(/model|skill|viewer|approve|enable_auto|raise_cap/i);
      }
      expect(toolNames).toContain("report_summary");
    } finally {
      await client.close();
      await mcpServer.close();
    }
  });

  it("7 & 9. enforces CodexCliProvider sandbox, temp cwd, sanitized env, schema maxLength, Windows shim, error codes, secret redaction, and maxCodexCallsPerDay cap", async () => {
    const root = await makeTempWorkspace("vp-b-t7-9-");
    const brandRoot = await setupBrand(root, "derma-codex");
    const TestReviewSchema = z.object({
      score: z.number().min(0).max(10),
      factCheckFlags: z.array(z.string()),
      critique: z.string().min(1)
    });

    // Windows .cmd shim parsing check
    const shimParsed = parseCodexCmdShim(
      "C:\\nvm\\codex.cmd",
      '@ECHO off\r\n"%~dp0\\node_modules\\@openai\\codex\\bin\\codex.js" %*\r\n'
    );
    expect(shimParsed).toBeTruthy();
    expect(shimParsed!.prefixArgs[0]).toContain("codex.js");

    // 7A: Missing CLI -> CODEX_CLI_NOT_FOUND
    const missingProvider = new CodexCliProvider({
      rootDir: root,
      brandRoot,
      codexCliPath: path.join(root, "nonexistent-codex.exe"),
      skipQuotaTracking: true,
      skipUsageLedger: true
    });
    await expect(
      missingProvider.completeStructured({
        systemInstruction: "sys",
        userPrompt: "usr",
        outputSchema: TestReviewSchema
      })
    ).rejects.toMatchObject({ code: "CODEX_CLI_NOT_FOUND" });

    // 7B: Not logged in -> CODEX_NOT_LOGGED_IN
    const notLoggedInProvider = new CodexCliProvider({
      rootDir: root,
      brandRoot,
      codexCliPath: "codex",
      skipQuotaTracking: true,
      skipUsageLedger: true,
      runner: async () => ({
        exitCode: 1,
        stdout: "",
        stderr: "Not logged in. Please run codex login."
      })
    });
    await expect(
      notLoggedInProvider.completeStructured({
        systemInstruction: "sys",
        userPrompt: "usr",
        outputSchema: TestReviewSchema
      })
    ).rejects.toMatchObject({ code: "CODEX_NOT_LOGGED_IN" });

    // 7C: Successful call verifies args, temp cwd, sanitized env, schema maxLength, and secret redaction
    let capturedArgs: string[] = [];
    let capturedCwd = "";
    let capturedEnv: NodeJS.ProcessEnv = {};
    let capturedSchemaContent = "";

    const codexFixture = await fs.readFile(
      path.join(REPO_ROOT, "tests", "fixtures", "codex-exec-reviewer-output.jsonl"),
      "utf8"
    );

    const fakeEnv: NodeJS.ProcessEnv = {
      PATH: process.env.PATH,
      TEMP: os.tmpdir(),
      ALL1_BROWSER_API_KEY: "sk-all1-secret-9999999999",
      TELEGRAM_BOT_TOKEN: "12345678:ABC_SECRET_BOT_TOKEN_XYZ",
      META_ACCESS_TOKEN: "EAAB_SECRET_META_TOKEN_1234567890",
      NINE_ROUTER_API_KEY: "sk-9router-secret-1234567890"
    };

    const okProvider = new CodexCliProvider({
      rootDir: root,
      brandRoot,
      model: "gpt-5.4",
      maxCodexCallsPerDay: 2,
      env: fakeEnv,
      runner: async (req) => {
        capturedArgs = req.args;
        capturedCwd = req.cwd;
        capturedEnv = req.env;
        capturedSchemaContent = await fs.readFile(req.schemaFilePath, "utf8");
        const dirFiles = await fs.readdir(req.cwd);
        expect(dirFiles).toEqual([]); // Empty temporary cwd!

        await fs.writeFile(
          req.outputFilePath,
          JSON.stringify({
            score: 8.7,
            factCheckFlags: ["Token leak test sk-leaked-secret-key-99999"],
            critique:
              "Bản nháp tốt nhưng chứa EAABLeakedMetaToken12345 và EAAB_LEAKED_META_TOKEN_12345 và 99887766:BOT_SECRET_TOKEN_ABCDE và access_token=secret123"
          }),
          "utf8"
        );
        return {
          exitCode: 0,
          stdout: codexFixture,
          stderr: ""
        };
      }
    });

    const out = await okProvider.completeStructured({
      systemInstruction: "Review",
      userPrompt: "Draft",
      outputSchema: TestReviewSchema,
      purpose: "independent-reviewer"
    });

    expect(capturedArgs).toContain("exec");
    expect(capturedArgs).toContain("--sandbox");
    expect(capturedArgs[capturedArgs.indexOf("--sandbox") + 1]).toBe("read-only");
    expect(capturedArgs).toContain("--skip-git-repo-check");
    expect(capturedArgs).toContain("--output-schema");
    expect(capturedArgs).toContain("-o");
    expect(capturedArgs).toContain("--json");
    expect(capturedArgs).toContain("--model");
    expect(capturedArgs[capturedArgs.indexOf("--model") + 1]).toBe("gpt-5.4");
    expect(capturedCwd).not.toBe(root);
    expect(capturedEnv.ALL1_BROWSER_API_KEY).toBeUndefined();
    expect(capturedEnv.TELEGRAM_BOT_TOKEN).toBeUndefined();
    expect(capturedEnv.META_ACCESS_TOKEN).toBeUndefined();
    expect(capturedEnv.NINE_ROUTER_API_KEY).toBeUndefined();

    const parsedSchema = JSON.parse(capturedSchemaContent) as {
      properties: { critique: { maxLength?: number } };
    };
    expect(parsedSchema.properties.critique.maxLength).toBeTypeOf("number");
    expect(parsedSchema.properties.critique.maxLength).toBeLessThanOrEqual(4000);

    // Tokens redacted in returned object!
    expect(out.critique).not.toContain("EAABLeakedMetaToken12345");
    expect(out.critique).not.toContain("EAAB_LEAKED_META_TOKEN_12345");
    expect(out.critique).not.toContain("BOT_SECRET_TOKEN_ABCDE");
    expect(out.critique).not.toContain("access_token=secret123");
    expect(out.factCheckFlags[0]).not.toContain("sk-leaked-secret-key-99999");

    // 9: maxCodexCallsPerDay = 2 blocks 3rd call
    await okProvider.completeStructured({
      systemInstruction: "Review",
      userPrompt: "Draft 2",
      outputSchema: TestReviewSchema,
      purpose: "independent-reviewer"
    });
    await expect(
      okProvider.completeStructured({
        systemInstruction: "Review",
        userPrompt: "Draft 3",
        outputSchema: TestReviewSchema,
        purpose: "independent-reviewer"
      })
    ).rejects.toMatchObject({ code: "CODEX_DAILY_LIMIT_EXCEEDED" });

    // Reviewer uses configured Claude model when provider=CLAUDE_CODE
    await updateRoleModel(
      root,
      "reviewer",
      { provider: "CLAUDE_CODE", model: "haiku", fallbackModel: "haiku" },
      "OWNER_CLI"
    );
    let claudeArgs: string[] = [];
    const claudeReviewer = new ClaudeCliProvider({
      rootDir: root,
      brandRoot,
      model: "opus",
      runner: async (req) => {
        claudeArgs = req.args;
        return {
          exitCode: 0,
          stderr: "",
          stdout: JSON.stringify({
            type: "result",
            is_error: false,
            result: JSON.stringify({
              score: 9.0,
              factCheckFlags: [],
              critique: "Chuẩn SSOT."
            }),
            total_cost_usd: 0.01,
            usage: { input_tokens: 500, output_tokens: 80 }
          })
        };
      }
    });
    await claudeReviewer.completeStructured({
      purpose: "independent-reviewer",
      systemInstruction: "sys",
      userPrompt: "usr",
      outputSchema: TestReviewSchema
    });
    expect(claudeArgs).toContain("--tools");
    expect(claudeArgs[claudeArgs.indexOf("--tools") + 1]).toBe("");
    expect(claudeArgs).toContain("--strict-mcp-config");
    expect(claudeArgs).toContain("--no-session-persistence");
    expect(claudeArgs[claudeArgs.indexOf("--model") + 1]).toBe("haiku");
  });

  it("8. parses Claude --output-format json & Codex --json fixtures into usage ledger and surfaces 7-day summary in report_summary", async () => {
    const root = await makeTempWorkspace("vp-b-t8-");
    const brandRoot = await setupBrand(root, "derma-usage-7d");

    await applyAgentRuntimePreset(root, "tiet-kiem", "OWNER_CLI");
    await saveDraftToQueue(brandRoot, {
      draftId: "draft-usage-1",
      brandSlug: "derma-usage-7d",
      agentId: "noi-dung",
      dataMode: "REAL",
      directive: "test",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      publishMethod: "ALL1_BROWSER_NATIVE_UI_ONLY",
      status: "READY_FOR_BROWSER_PUBLISH",
      cellId: "MA-H1-A",
      originalCaption: "Serum Phục Hồi B5 30ml giá 420.000 đồng.",
      postCaption: "Serum Phục Hồi B5 30ml giá 420.000 đồng.",
      firstCommentFaq: "Giao hàng toàn quốc.",
      factCheckFlags: [],
      contentHash: "h1",
      approvedContentHash: null,
      crossReviewScore: 8.8,
      reviewerCritique: "Đạt chuẩn",
      gatePassed: true,
      gateFailureReasons: [],
      workflowBatchId: null,
      hookVariants: [],
      postUrl: null,
      rejectionReason: null,
      boundBrowserProfileName: "",
      boundTargetPageUrl: ""
    });

    const claudeFixture = await fs.readFile(
      path.join(REPO_ROOT, "tests", "fixtures", "claude-vp-chay-output.json"),
      "utf8"
    );
    const parsedClaude = parseClaudeJsonUsage(claudeFixture);
    expect(parsedClaude.totalCostUsd).toBeCloseTo(0.1842, 4);
    expect(Object.keys(parsedClaude.modelUsage)).toEqual([
      "claude-sonnet-4-5-20250929",
      "claude-haiku-4-5-20251001"
    ]);

    const ledgerPath = await recordVpChayUsageRun(root, {
      rawStdout: claudeFixture,
      exitCode: 0,
      durationMs: 48210,
      orchestratorModel: "sonnet"
    });
    const ledgerLines = (await fs.readFile(ledgerPath, "utf8"))
      .trim()
      .split(/\r?\n/)
      .map((l) => JSON.parse(l) as { runType: string; modelUsage: Record<string, unknown> });
    expect(ledgerLines).toHaveLength(1);
    expect(ledgerLines[0]!.runType).toBe("vp-chay");
    expect(Object.keys(ledgerLines[0]!.modelUsage)).toEqual([
      "claude-sonnet-4-5-20250929",
      "claude-haiku-4-5-20251001"
    ]);

    const codexFixture = await fs.readFile(
      path.join(REPO_ROOT, "tests", "fixtures", "codex-exec-reviewer-output.jsonl"),
      "utf8"
    );
    const parsedCodex = parseCodexJsonlUsage(codexFixture);
    expect(parsedCodex.inputTokens).toBe(1450);
    expect(parsedCodex.cacheReadTokens).toBe(600);
    expect(parsedCodex.outputTokens).toBe(92);

    const summary = await summarizeUsageLast7Days(root);
    expect(summary.note).toContain("ước tính");
    expect(summary.note).toContain("gói Max không tính tiền theo số này");
    const sonnetRow = summary.byModel.find((r) => r.model === "claude-sonnet-4-5-20250929");
    expect(sonnetRow?.inputTokens).toBe(12400);
    expect(sonnetRow?.estimatedCostUsd).toBeCloseTo(0.1492, 4);

    // report_summary MCP handler includes usageLast7Days (read-only)
    const report = (await handleReportSummary(root)) as {
      usageLast7Days?: { note: string; byModel: Array<{ model: string; avgReviewerScore: number | null }> };
    };
    expect(report.usageLast7Days).toBeDefined();
    expect(report.usageLast7Days!.note).toContain("gói Max không tính tiền theo số này");
    const repSonnet = report.usageLast7Days!.byModel.find(
      (r) => r.model === "claude-sonnet-4-5-20250929"
    );
    expect(repSonnet?.avgReviewerScore).toBe(8.8);
  });

  it("10. runs read-only reviewer comparison (models compare), vp doctor model check, CLI commands, and .claude/settings.json guard", async () => {
    const root = await makeTempWorkspace("vp-b-t10-");
    const brandRoot = await setupBrand(root, "derma-compare");

    await fs.writeFile(
      path.join(root, ".mcp.json"),
      JSON.stringify({ mcpServers: { "vanphongai-mcp": { command: "npx" } } }),
      "utf8"
    );

    await saveDraftToQueue(brandRoot, {
      draftId: "draft-cmp-1",
      brandSlug: "derma-compare",
      agentId: "noi-dung",
      dataMode: "REAL",
      directive: "test",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      publishMethod: "ALL1_BROWSER_NATIVE_UI_ONLY",
      status: "READY_FOR_BROWSER_PUBLISH",
      cellId: "MA-H1-A",
      originalCaption: "Serum Phục Hồi B5 30ml giá 420.000 đồng.",
      postCaption: "Serum Phục Hồi B5 30ml giá 420.000 đồng.",
      firstCommentFaq: "Đổi trả 7 ngày.",
      factCheckFlags: [],
      contentHash: "h-cmp-1",
      approvedContentHash: null,
      crossReviewScore: 8.5,
      reviewerCritique: "Tốt",
      gatePassed: true,
      gateFailureReasons: [],
      workflowBatchId: null,
      hookVariants: [],
      postUrl: null,
      rejectionReason: null,
      boundBrowserProfileName: "",
      boundTargetPageUrl: ""
    });

    const compareReport = await compareReviewerModels(root, {
      role: "reviewer",
      sampleCount: 1,
      claudeModel: "sonnet",
      codexModel: "gpt-5.4",
      claudeRunner: async () => ({
        exitCode: 0,
        stderr: "",
        stdout: JSON.stringify({
          type: "result",
          is_error: false,
          result: JSON.stringify({ score: 8.6, factCheckFlags: [], critique: "Đạt" }),
          usage: { input_tokens: 300, output_tokens: 40 }
        })
      }),
      codexRunner: async (req) => {
        await fs.writeFile(
          req.outputFilePath,
          JSON.stringify({ score: 8.9, factCheckFlags: [], critique: "Tốt" }),
          "utf8"
        );
        return {
          exitCode: 0,
          stderr: "",
          stdout: `{"type":"turn.completed","usage":{"input_tokens":320,"cached_input_tokens":0,"output_tokens":45}}\n`
        };
      }
    });

    expect(compareReport.readOnly).toBe(true);
    expect(compareReport.sampleCount).toBe(1);
    expect(compareReport.agreementRatePct).toBe(100);
    expect(compareReport.avgAbsScoreDiff).toBeCloseTo(0.3, 2);
    expect(compareReport.claudeTokens.input).toBe(300);
    expect(compareReport.codexTokens.input).toBe(320);

    // Draft remains untouched on disk
    const draftAfter = JSON.parse(
      await fs.readFile(path.join(brandRoot, "campaigns", "drafts", "draft-cmp-1.json"), "utf8")
    ) as { crossReviewScore: number };
    expect(draftAfter.crossReviewScore).toBe(8.5);

    // CLI models preset + models set
    await runCli(["models", "preset", "can-bang"], root);
    await runCli(["models", "set", "reviewer", "CODEX:gpt-5.4"], root);
    const cliRt = await readAgentRuntime(root);
    expect(cliRt.exists).toBe(true);
    expect(cliRt.config.updatedBy).toBe("OWNER_CLI");
    expect(cliRt.config.roles.reviewer).toEqual({ provider: "CODEX", model: "gpt-5.4" });

    // vp doctor detects old Claude < 2.1.281 and unauthenticated Codex
    const docFail = await runVpDoctor({
      rootDir: root,
      skipClaude: true,
      claudeVersionOverride: "2.1.200",
      codexStatusRunner: async () => ({
        exitCode: 1,
        stdout: "",
        stderr: "Not logged in"
      })
    });
    const row10Fail = docFail.rows.find((r) => r.id === "10_MODEL_RUNTIME");
    expect(row10Fail?.status).toBe("LỖI");
    expect(row10Fail?.detail).toContain("2.1.281");
    expect(row10Fail?.detail).toContain("chưa đăng nhập");

    // vp doctor passes when Claude >= 2.1.281 and Codex logged in
    const docOk = await runVpDoctor({
      rootDir: root,
      skipClaude: true,
      claudeVersionOverride: "2.1.304",
      codexStatusRunner: async () => ({
        exitCode: 0,
        stdout: "Logged in using ChatGPT",
        stderr: ""
      })
    });
    const row10Ok = docOk.rows.find((r) => r.id === "10_MODEL_RUNTIME");
    expect(row10Ok?.status).toBe("ĐẠT");

    // Verify .claude/settings.json blocks agent-runtime.json in both deny list and Bash hook
    const settings = JSON.parse(
      await fs.readFile(path.join(REPO_ROOT, ".claude", "settings.json"), "utf8")
    ) as {
      permissions: { deny: string[] };
      hooks: { PreToolUse: Array<{ matcher: string; hooks: Array<{ command: string }> }> };
    };
    expect(settings.permissions.deny).toContain("Read(workspace/agent-runtime.json)");
    expect(settings.permissions.deny).toContain("Edit(workspace/agent-runtime.json)");
    expect(settings.permissions.deny).toContain("Write(workspace/agent-runtime.json)");
    const bashHook = settings.hooks.PreToolUse.find((h) => h.matcher === "Bash")?.hooks[0]?.command;
    const hookBlock = spawnSync(bashHook!, {
      shell: true,
      input: JSON.stringify({
        tool_name: "Bash",
        tool_input: { command: "cat workspace/agent-runtime.json" }
      }),
      encoding: "utf8"
    });
    expect(hookBlock.status).toBe(2);
  });

  it("11. executes scripts/run-tang1.ps1 end-to-end with agent-runtime.json (--output-format json, --model, --agents) and records redacted usage ledger", async () => {
    const root = await makeTempWorkspace("vp-b-t11-ps1-");
    await setupBrand(root, "derma-ps1-usage");
    await fs.writeFile(
      path.join(root, ".mcp.json"),
      JSON.stringify({ mcpServers: { "vanphongai-mcp": { command: "npx" } } }),
      "utf8"
    );
    await applyAgentRuntimePreset(root, "tiet-kiem", "OWNER_CLI");

    const argsCaptureFile = path.join(root, "captured-args.json");
    const claudeFixturePath = path.join(REPO_ROOT, "tests", "fixtures", "claude-vp-chay-output.json");
    const mockClaudeJs = path.join(root, "mock-claude-usage.mjs");
    await fs.writeFile(
      mockClaudeJs,
      [
        'import fs from "node:fs";',
        "const args = process.argv.slice(2);",
        'if (args[0] === "--version") { process.stdout.write("2.1.304 (Claude Code)\\n"); process.exit(0); }',
        `fs.writeFileSync(${JSON.stringify(argsCaptureFile)}, JSON.stringify(args));`,
        `process.stdout.write(fs.readFileSync(${JSON.stringify(claudeFixturePath)}, "utf8"));`
      ].join("\n"),
      "utf8"
    );
    const mockClaudeCmd = path.join(root, "mock-claude-usage.cmd");
    await fs.writeFile(
      mockClaudeCmd,
      `@echo off\r\n"${process.execPath}" "${mockClaudeJs}" %*\r\n`,
      "utf8"
    );

    const scriptPath = path.join(REPO_ROOT, "scripts", "run-tang1.ps1");
    const res = spawnSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        scriptPath,
        "-DryRun",
        "-ClaudeCliPath",
        mockClaudeCmd,
        "-WorkspaceDir",
        path.join(root, "workspace")
      ],
      { encoding: "utf8" }
    );
    expect(res.status).toBe(0);

    const capturedArgs = JSON.parse(await fs.readFile(argsCaptureFile, "utf8")) as string[];
    expect(capturedArgs).toContain("--output-format");
    expect(capturedArgs[capturedArgs.indexOf("--output-format") + 1]).toBe("json");
    expect(capturedArgs).toContain("--model");
    expect(capturedArgs[capturedArgs.indexOf("--model") + 1]).toBe("sonnet");
    expect(capturedArgs).toContain("--agents");
    expect(capturedArgs[capturedArgs.indexOf("--agents") + 1]).toContain("agents.generated.json");

    const usageDir = path.join(root, "workspace", ".runs", "usage");
    const usageFiles = await fs.readdir(usageDir);
    expect(usageFiles.length).toBeGreaterThanOrEqual(1);
    const ledgerRaw = await fs.readFile(path.join(usageDir, usageFiles[0]!), "utf8");
    const entry = JSON.parse(ledgerRaw.trim().split(/\r?\n/)[0]!) as {
      runType: string;
      model: string;
      totalCostUsd: number;
      modelUsage: Record<string, unknown>;
      outcome: string;
    };
    expect(entry.runType).toBe("vp-chay");
    expect(entry.model).toBe("sonnet");
    expect(entry.totalCostUsd).toBeCloseTo(0.1842, 4);
    expect(entry.outcome).toBe("OK");
    expect(Object.keys(entry.modelUsage)).toEqual([
      "claude-sonnet-4-5-20250929",
      "claude-haiku-4-5-20251001"
    ]);
  }, 20_000);
});

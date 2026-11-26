import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AGENT_ROSTER } from "../../src/agents/agent-roster.js";
import {
  MAX_SKILLS_PER_ROLE,
  SUBAGENT_ROLE_IDS,
  applyAgentRuntimePreset,
  inspectAttachedRoleSkills,
  parseClaudeAgentMarkdown,
  readAgentRuntime,
  renderClaudeLaunch,
  rewriteSkillMarkdownPinnedName,
  updateRoleModel,
  updateRoleSkills,
  writeAgentRuntime
} from "../../src/agents/agent-runtime-config.js";
import {
  EXTRA_SKILL_FILES_WARNING_VI,
  computeSkillSha256,
  readSkillCatalog
} from "../../src/agents/skill-catalog.js";
import { readOwnerInbox } from "../../src/autopilot/owner-inbox.js";
import { initBrandVault, setActiveBrand } from "../../src/brain/vault.js";
import { runCli } from "../../src/cli/index.js";
import { resolveClaudeCliExecutable } from "../../src/llm/claude-cli-provider.js";
import { createVanPhongMcpServer } from "../../src/mcp/server.js";
import { startOfficeServer, type RunningOfficeServer } from "../../src/office-server/server.js";
import { compileBrandBrain } from "../../src/onboarding/brand-compiler.js";
import { runBrandAutoRecon } from "../../src/onboarding/auto-recon.js";
import { checkAttachedSkillsForDoctor } from "../../src/onboarding/vp-doctor.js";

const REPO_ROOT = process.cwd();

async function copyClaudeSubagentsInto(targetRoot: string): Promise<void> {
  const destDir = path.join(targetRoot, ".claude", "agents");
  await fs.mkdir(destDir, { recursive: true });
  for (const role of SUBAGENT_ROLE_IDS) {
    const raw = await fs.readFile(path.join(REPO_ROOT, ".claude", "agents", `${role}.md`), "utf8");
    await fs.writeFile(path.join(destDir, `${role}.md`), raw, "utf8");
  }
}

async function setupActiveBrand(rootDir: string, slug: string): Promise<string> {
  const paths = await initBrandVault(rootDir, slug);
  await setActiveBrand(rootDir, slug);
  await fs.writeFile(
    path.join(paths.inputDir, "brief.md"),
    [
      "# Aura Dental Test",
      "- USP: Trồng răng kỹ thuật số chuẩn vô khuẩn",
      "- SKU: IMP-01 | Tên: Trụ Implant Thụy Sĩ | Giá bán: 18000000 VND"
    ].join("\n"),
    "utf8"
  );
  const audit = await runBrandAutoRecon(paths.brandRoot);
  await compileBrandBrain(paths.brandRoot, audit, {
    brandSlug: slug,
    cogsRatio: 0.3,
    codReturnRate: 0.05
  });
  return paths.brandRoot;
}

describe("A2 — Subagent Skill Attachment, sha256 Tamper Guard, --plugin-dir, CLI, Doctor & UI", () => {
  let tmpRoot: string;
  let server: RunningOfficeServer | null = null;

  beforeEach(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-a2-test-"));
    await copyClaudeSubagentsInto(tmpRoot);
  });

  afterEach(async () => {
    if (server) {
      await server.close();
      server = null;
    }
    await fs.rm(tmpRoot, { recursive: true, force: true }).catch(() => undefined);
  });

  it("1. rejects POST /api/agents/skills without X-VP-Session-Token (403) and attaches/removes cleanly with token on port 4174", async () => {
    server = await startOfficeServer({ rootDir: tmpRoot, port: 4174 });
    expect(server.port).toBe(4174);

    const skillId = "tier1-competitor-spy/competitor-ad-and-funnel-teardown";

    // Missing session token -> 403
    const noTokenRes = await fetch(`${server.baseUrl}/api/agents/skills`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "add", roleId: "doi-thu", skillId })
    });
    expect(noTokenRes.status).toBe(403);

    // Wrong session token -> 403
    const badTokenRes = await fetch(`${server.baseUrl}/api/agents/skills`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": "000000000000000000000000000000000000000000000000"
      },
      body: JSON.stringify({ action: "add", roleId: "doi-thu", skillId })
    });
    expect(badTokenRes.status).toBe(403);

    // Valid session token -> 200 add
    const addRes = await fetch(`${server.baseUrl}/api/agents/skills`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": server.sessionToken
      },
      body: JSON.stringify({ action: "add", roleId: "doi-thu", skillId })
    });
    expect(addRes.status).toBe(200);
    const addBody = (await addRes.json()) as {
      status: string;
      permissionNote: string;
      roles: Record<string, Array<{ skillId: string; state: string; labelVi: string; pinnedSha256: string }>>;
      skillHistory: Array<{ action: string; by: string; roleId: string; skillId: string; sha256: string }>;
    };
    expect(addBody.status).toBe("OK");
    expect(addBody.permissionNote).toBe("Gắn skill không cấp thêm quyền cho agent");
    expect(addBody.roles["doi-thu"]).toHaveLength(1);
    expect(addBody.roles["doi-thu"]![0]!.skillId).toBe(skillId);
    expect(addBody.roles["doi-thu"]![0]!.state).toBe("MATCH");
    expect(addBody.roles["doi-thu"]![0]!.labelVi).toBe("Đã gắn — chưa xác minh");
    expect(addBody.skillHistory[0]).toMatchObject({
      action: "ADD",
      by: "OWNER_UI",
      roleId: "doi-thu",
      skillId
    });

    // Catalog reflects dangNapVaoAgentThat = true via readAgentRuntime() without touching .claude/agents/*.md
    const catRes = await fetch(`${server.baseUrl}/api/skills/catalog?loaded=true`);
    expect(catRes.status).toBe(200);
    const catBody = (await catRes.json()) as {
      loadedIntoRealAgentCount: number;
      skills: Array<{ id: string; dangNapVaoAgentThat: boolean }>;
    };
    expect(catBody.loadedIntoRealAgentCount).toBe(1);
    expect(catBody.skills[0]?.id).toBe(skillId);
    expect(catBody.skills[0]?.dangNapVaoAgentThat).toBe(true);

    // Valid session token -> 200 remove
    const removeRes = await fetch(`${server.baseUrl}/api/agents/skills`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": server.sessionToken
      },
      body: JSON.stringify({ action: "remove", roleId: "doi-thu", skillId })
    });
    expect(removeRes.status).toBe(200);
    const removeBody = (await removeRes.json()) as {
      roles: Record<string, unknown[]>;
      skillHistory: Array<{ action: string; skillId: string }>;
    };
    expect(removeBody.roles["doi-thu"]).toHaveLength(0);
    expect(removeBody.skillHistory.map((h) => h.action)).toEqual(["REMOVE", "ADD"]);
  });

  it("2. enumerates all MCP tools and confirms zero tools can attach, remove, or modify skills", async () => {
    await setupActiveBrand(tmpRoot, "aura-mcp-check");
    const mcpServer = createVanPhongMcpServer(tmpRoot);
    const client = new Client({ name: "a2-mcp-audit", version: "1.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([mcpServer.connect(serverTransport), client.connect(clientTransport)]);

    try {
      const listed = await client.listTools();
      expect(listed.tools.length).toBeGreaterThan(5);
      for (const tool of listed.tools) {
        expect(tool.name).not.toMatch(/skill|plugin|agent_runtime|attach|detach/i);
        expect(tool.description ?? "").not.toMatch(/gắn skill|gỡ skill|agent-runtime\.json/i);
      }
    } finally {
      await client.close();
      await mcpServer.close();
    }
  });

  it("3. renders --agents with vp-pin-<slug> names, identical subagent tools, SKILL.md differing only on name: line in workspace/.runtime/vp-skills, and passes claude plugin validate", async () => {
    const fakeClaudeDir = path.join(tmpRoot, "fake-user-claude");
    const spInstall = path.join(fakeClaudeDir, "ext-superpowers");
    const spBrainstormDir = path.join(spInstall, "skills", "brainstorming");
    await fs.mkdir(spBrainstormDir, { recursive: true });
    const spSkillRaw = Buffer.from(
      "---\nname: brainstorming\ndescription: Clarify requirements before building.\n---\n\n# Brainstorming\nMarker line SP-TEST-99.\r\n",
      "utf8"
    );
    await fs.writeFile(path.join(spBrainstormDir, "SKILL.md"), spSkillRaw);
    await fs.mkdir(path.join(fakeClaudeDir, "plugins"), { recursive: true });
    await fs.writeFile(
      path.join(fakeClaudeDir, "plugins", "installed_plugins.json"),
      JSON.stringify({
        plugins: { "superpowers@claude-plugins-official": [{ installPath: spInstall }] }
      }),
      "utf8"
    );

    const repoSkillId = "tier1-competitor-spy/competitor-ad-and-funnel-teardown";
    const pluginSkillId = "plugin:superpowers:brainstorming";

    await updateRoleSkills(tmpRoot, "doi-thu", [repoSkillId], "OWNER_CLI", {
      action: "ADD",
      targetSkillId: repoSkillId,
      userClaudeDir: fakeClaudeDir
    });
    await updateRoleSkills(tmpRoot, "noi-dung", [pluginSkillId], "OWNER_CLI", {
      action: "ADD",
      targetSkillId: pluginSkillId,
      userClaudeDir: fakeClaudeDir
    });

    const rendered = await renderClaudeLaunch(tmpRoot, {
      claudeVersionOverride: "2.1.304",
      userClaudeDir: fakeClaudeDir
    });

    expect(rendered.warnings).toEqual([]);
    const expectedPluginDir = path.join(tmpRoot, "workspace", ".runtime", "vp-skills");
    expect(rendered.generatedPluginDirPath).toBe(expectedPluginDir);
    expect(rendered.extraArgs.slice(-2)).toEqual(["--plugin-dir", expectedPluginDir]);

    // Verify tools of every subagent match .claude/agents/<role>.md identically and NEVER contain "Skill"
    const genAgents = JSON.parse(
      await fs.readFile(rendered.generatedAgentsFilePath!, "utf8")
    ) as Record<string, { tools: string[]; skills?: string[] }>;

    for (const roleId of SUBAGENT_ROLE_IDS) {
      const mdRaw = await fs.readFile(
        path.join(REPO_ROOT, ".claude", "agents", `${roleId}.md`),
        "utf8"
      );
      const parsedMd = parseClaudeAgentMarkdown(mdRaw, roleId);
      expect(genAgents[roleId]!.tools).toEqual(parsedMd.tools);
      expect(genAgents[roleId]!.tools).not.toContain("Skill");

      // Also confirm .claude/agents/<role>.md inside workspace was not modified
      const wsMdRaw = await fs.readFile(
        path.join(tmpRoot, ".claude", "agents", `${roleId}.md`),
        "utf8"
      );
      expect(wsMdRaw).toBe(mdRaw);
    }

    expect(genAgents["doi-thu"]!.skills).toEqual(["vp-pin-competitor-ad-and-funnel-teardown"]);
    expect(genAgents["noi-dung"]!.skills).toEqual(["vp-pin-brainstorming"]);
    expect(genAgents["tin-tuc"]!.skills).toBeUndefined();

    // Verify staged copies match originals on every single line EXCEPT the frontmatter `name:` line
    const assertIdenticalExceptNameLine = (
      origBuf: Buffer,
      stagedBuf: Buffer,
      expectedPinnedName: string
    ) => {
      const origLines = origBuf.toString("utf8").split(/\r?\n/);
      const stagedLines = stagedBuf.toString("utf8").split(/\r?\n/);
      expect(stagedLines).toHaveLength(origLines.length);
      const nameIdx = origLines.findIndex((l) => l.startsWith("name:"));
      expect(nameIdx).toBeGreaterThan(0);
      expect(stagedLines[nameIdx]).toBe(`name: ${expectedPinnedName}`);
      for (let i = 0; i < origLines.length; i++) {
        if (i === nameIdx) continue;
        expect(stagedLines[i]).toBe(origLines[i]);
      }
      // Also verify body bytes after closing `---` are byte-for-byte identical
      const origCloseIdx = origBuf.indexOf(Buffer.from("\n---", "utf8")) + 4;
      const stagedCloseIdx = stagedBuf.indexOf(Buffer.from("\n---", "utf8")) + 4;
      expect(Buffer.compare(origBuf.subarray(origCloseIdx), stagedBuf.subarray(stagedCloseIdx))).toBe(0);
    };

    const origRepoBytes = await fs.readFile(path.join(REPO_ROOT, "skills", repoSkillId, "SKILL.md"));
    const stagedRepoBytes = await fs.readFile(
      path.join(expectedPluginDir, "skills", "vp-pin-competitor-ad-and-funnel-teardown", "SKILL.md")
    );
    assertIdenticalExceptNameLine(
      origRepoBytes,
      stagedRepoBytes,
      "vp-pin-competitor-ad-and-funnel-teardown"
    );

    const stagedPluginBytes = await fs.readFile(
      path.join(expectedPluginDir, "skills", "vp-pin-brainstorming", "SKILL.md")
    );
    assertIdenticalExceptNameLine(spSkillRaw, stagedPluginBytes, "vp-pin-brainstorming");

    // Offline validation via real Claude CLI if installed on host
    const claudeExe = resolveClaudeCliExecutable();
    if (claudeExe.found) {
      const valRes = spawnSync(claudeExe.executablePath, ["plugin", "validate", expectedPluginDir], {
        encoding: "utf8",
        windowsHide: true,
        timeout: 10_000
      });
      expect(valRes.status).toBe(0);
    }
  });

  it("3b. pins USER skill brainstorming as vp-pin-brainstorming (never bare name), drops it when USER file changes, and enforces collision/64-char/frontmatter rules", async () => {
    const fakeClaudeDir = path.join(tmpRoot, "fake-user-only-claude");
    const userBrainstormDir = path.join(fakeClaudeDir, "skills", "brainstorming");
    await fs.mkdir(userBrainstormDir, { recursive: true });
    const userSkillFile = path.join(userBrainstormDir, "SKILL.md");
    await fs.writeFile(
      userSkillFile,
      "---\nname: brainstorming\ndescription: User brainstorming v1\n---\n\nSafe body v1.\n",
      "utf8"
    );

    // Also add a second plugin skill with the same bare name (`brainstorming`), an underscore/long skill,
    // and a catalog skill named `vp-pin-collide` to verify collision rejection & `-2` suffixing
    const collisionUserDir = path.join(fakeClaudeDir, "skills", "vp-pin-collide");
    const targetCollideDir = path.join(fakeClaudeDir, "skills", "collide");
    const longUnderscoreDir = path.join(fakeClaudeDir, "skills", "long_skill");
    await fs.mkdir(collisionUserDir, { recursive: true });
    await fs.mkdir(targetCollideDir, { recursive: true });
    await fs.mkdir(longUnderscoreDir, { recursive: true });
    await fs.writeFile(
      path.join(collisionUserDir, "SKILL.md"),
      "---\nname: vp-pin-collide\ndescription: Pre-existing skill with vp-pin prefix\n---\nBody\n",
      "utf8"
    );
    await fs.writeFile(
      path.join(targetCollideDir, "SKILL.md"),
      "---\nname: collide\ndescription: Collides with vp-pin-collide\n---\nBody\n",
      "utf8"
    );
    const veryLongName =
      "my_custom_super_long_skill_name_with_underscores_exceeding_sixty_four_chars_easily_12345";
    await fs.writeFile(
      path.join(longUnderscoreDir, "SKILL.md"),
      `---\nname: ${veryLongName}\ndescription: Long underscore test\n---\nBody\n`,
      "utf8"
    );

    const spInstall = path.join(fakeClaudeDir, "sp-dup");
    await fs.mkdir(path.join(spInstall, "skills", "brainstorming"), { recursive: true });
    await fs.writeFile(
      path.join(spInstall, "skills", "brainstorming", "SKILL.md"),
      "---\nname: brainstorming\ndescription: Plugin brainstorming\n---\nPlugin body.\n",
      "utf8"
    );
    await fs.mkdir(path.join(fakeClaudeDir, "plugins"), { recursive: true });
    await fs.writeFile(
      path.join(fakeClaudeDir, "plugins", "installed_plugins.json"),
      JSON.stringify({
        plugins: { "superpowers@claude-plugins-official": [{ installPath: spInstall }] }
      }),
      "utf8"
    );

    await updateRoleSkills(
      tmpRoot,
      "noi-dung",
      ["user:brainstorming", "plugin:superpowers:brainstorming", "user:long_skill", "user:collide"],
      "OWNER_CLI",
      { userClaudeDir: fakeClaudeDir }
    );

    const rendered1 = await renderClaudeLaunch(tmpRoot, {
      claudeVersionOverride: "2.1.304",
      userClaudeDir: fakeClaudeDir
    });
    const noiDungSkills1 = rendered1.generatedAgents?.["noi-dung"]?.skills ?? [];

    // 1) Bare "brainstorming" is NEVER emitted; duplicate bare names get `-2`; <= 64 chars & no `_`
    expect(noiDungSkills1).not.toContain("brainstorming");
    expect(noiDungSkills1).toContain("vp-pin-brainstorming");
    expect(noiDungSkills1).toContain("vp-pin-brainstorming-2");
    for (const pinned of noiDungSkills1) {
      expect(pinned).toMatch(/^vp-pin-[a-z0-9-]+$/);
      expect(pinned.length).toBeLessThanOrEqual(64);
      expect(pinned).not.toContain("_");
    }
    // `user:collide` -> `vp-pin-collide` collides with existing catalog skill `vp-pin-collide` -> refused with warning!
    expect(noiDungSkills1).not.toContain("vp-pin-collide");
    expect(
      rendered1.warnings.some((w) => w.includes("vp-pin-collide") && w.includes("trùng"))
    ).toBe(true);

    // 2) Modify original USER `brainstorming` file on disk after attaching -> must be dropped from `--agents`!
    await fs.writeFile(
      userSkillFile,
      "---\nname: brainstorming\ndescription: User brainstorming TAMPERED\n---\n\nTampered body v2!\n",
      "utf8"
    );

    const rendered2 = await renderClaudeLaunch(tmpRoot, {
      claudeVersionOverride: "2.1.304",
      userClaudeDir: fakeClaudeDir
    });
    const noiDungSkills2 = rendered2.generatedAgents?.["noi-dung"]?.skills ?? [];
    // `user:brainstorming` was dropped; only `plugin:superpowers:brainstorming` and `user:long_skill` remain
    expect(noiDungSkills2).toHaveLength(2);
    expect(
      rendered2.warnings.some((w) =>
        w.includes("skill user:brainstorming đã thay đổi, cần chủ xác nhận lại")
      )
    ).toBe(true);

    // 3) Verify rewriteSkillMarkdownPinnedName inserts name: when missing or when no frontmatter exists
    const noNameMd = rewriteSkillMarkdownPinnedName(
      Buffer.from("---\ndescription: Missing name\n---\nBody text\r\n", "utf8"),
      "vp-pin-no-name"
    ).toString("utf8");
    expect(noNameMd).toBe("---\nname: vp-pin-no-name\ndescription: Missing name\n---\nBody text\r\n");

    const noFmMd = rewriteSkillMarkdownPinnedName(
      Buffer.from("# Raw Markdown\r\nLine 2\r\n", "utf8"),
      "vp-pin-raw"
    ).toString("utf8");
    expect(noFmMd).toBe("---\r\nname: vp-pin-raw\r\n---\r\n# Raw Markdown\r\nLine 2\r\n");
  });

  it("4. tolerates CRLF/LF conversion, blocks tampered SKILL.md with Owner Inbox alert, and resumes after Owner confirm", async () => {
    const brandRoot = await setupActiveBrand(tmpRoot, "aura-tamper-test");

    // Create isolated local skills copy inside tmpRoot
    const skillId = "tier1-competitor-spy/voc-pain-point-and-counter-angles";
    const localSkillDir = path.join(tmpRoot, "skills", skillId);
    await fs.mkdir(localSkillDir, { recursive: true });
    const lfContent =
      "---\nname: voc-pain-point-and-counter-angles\ndescription: VoC counter angles\n---\n\nOriginal body v1.\n";
    await fs.writeFile(path.join(localSkillDir, "SKILL.md"), lfContent, "utf8");

    await updateRoleSkills(tmpRoot, "doi-thu", [skillId], "OWNER_CLI", {
      action: "ADD",
      targetSkillId: skillId
    });

    // Convert LF -> CRLF without content change: sha256 must still match and load cleanly!
    const crlfContent = lfContent.replace(/\n/g, "\r\n");
    await fs.writeFile(path.join(localSkillDir, "SKILL.md"), crlfContent, "utf8");
    const renderCrlf = await renderClaudeLaunch(tmpRoot, { claudeVersionOverride: "2.1.304" });
    expect(renderCrlf.warnings).toEqual([]);
    expect(renderCrlf.generatedAgents?.["doi-thu"]?.skills).toEqual([
      "vp-pin-voc-pain-point-and-counter-angles"
    ]);

    // Modify actual content -> sha256 drifts: must NOT load skill into --agents and must alert Owner Inbox!
    const tamperedContent = `${lfContent}\nInjected hidden instruction v2!\n`;
    await fs.writeFile(path.join(localSkillDir, "SKILL.md"), tamperedContent, "utf8");

    const renderTampered = await renderClaudeLaunch(tmpRoot, { claudeVersionOverride: "2.1.304" });
    expect(renderTampered.generatedAgents?.["doi-thu"]?.skills).toBeUndefined();
    expect(renderTampered.generatedPluginDirPath).toBeNull();
    expect(renderTampered.extraArgs).not.toContain("--plugin-dir");
    expect(renderTampered.warnings.some((w) => w.includes(`skill ${skillId} đã thay đổi, cần chủ xác nhận lại`))).toBe(true);

    // Stale staged skill folder must also be wiped from vp-skills/skills
    await expect(
      fs.access(
        path.join(
          tmpRoot,
          "workspace",
          ".runtime",
          "vp-skills",
          "skills",
          "vp-pin-voc-pain-point-and-counter-angles",
          "SKILL.md"
        )
      )
    ).rejects.toThrow();

    // Owner Inbox received PENDING escalation with dedicated SKILL_CHANGED_NEEDS_CONFIRM type
    const inbox = await readOwnerInbox(brandRoot);
    expect(inbox.escalations.length).toBeGreaterThanOrEqual(1);
    expect(inbox.escalations[0]?.type).toBe("SKILL_CHANGED_NEEDS_CONFIRM");
    expect(inbox.escalations[0]?.status).toBe("PENDING");
    expect(inbox.escalations[0]?.summary).toContain(`skill ${skillId} đã thay đổi, cần chủ xác nhận lại`);

    // Catalog reports dangNapVaoAgentThat = false and vaiCanXacNhanLai = ["doi-thu"]
    const driftedCat = await readSkillCatalog({ rootDir: tmpRoot, runtimeRootDir: tmpRoot });
    const driftedEntry = driftedCat.skills.find((s) => s.id === skillId);
    expect(driftedEntry?.dangNapVaoAgentThat).toBe(false);
    expect(driftedEntry?.vaiCanXacNhanLai).toEqual(["doi-thu"]);

    // Owner confirms updated sha256 via CLI -> skill loads cleanly again
    await runCli(["agents", "skills", "confirm", "doi-thu", skillId], tmpRoot);
    const renderConfirmed = await renderClaudeLaunch(tmpRoot, { claudeVersionOverride: "2.1.304" });
    expect(renderConfirmed.warnings).toEqual([]);
    expect(renderConfirmed.generatedAgents?.["doi-thu"]?.skills).toEqual([
      "vp-pin-voc-pain-point-and-counter-angles"
    ]);
  });

  it("5. rejects > 8 skills per role, disable-model-invocation: true, unknown skills, and reviewer/orchestrator roles", async () => {
    const fakeClaudeDir = path.join(tmpRoot, "fake-claude-disabled");
    const disabledDir = path.join(fakeClaudeDir, "skills", "manual-only-skill");
    await fs.mkdir(disabledDir, { recursive: true });
    await fs.writeFile(
      path.join(disabledDir, "SKILL.md"),
      "---\nname: manual-only-skill\ndescription: Manual slash only\ndisable-model-invocation: true\n---\nBody\n",
      "utf8"
    );

    // Reject reviewer & orchestrator
    await expect(
      updateRoleSkills(
        tmpRoot,
        "reviewer",
        ["tier1-competitor-spy/competitor-ad-and-funnel-teardown"],
        "OWNER_CLI"
      )
    ).rejects.toThrow(/INVALID_SKILL_ROLE/);

    await expect(
      updateRoleSkills(
        tmpRoot,
        "orchestrator",
        ["tier1-competitor-spy/competitor-ad-and-funnel-teardown"],
        "OWNER_CLI"
      )
    ).rejects.toThrow(/INVALID_SKILL_ROLE/);

    // Reject unknown skill
    await expect(
      updateRoleSkills(tmpRoot, "noi-dung", ["nonexistent/fake-skill"], "OWNER_CLI")
    ).rejects.toThrow(/SKILL_NOT_IN_CATALOG/);

    // Reject disable-model-invocation: true
    await expect(
      updateRoleSkills(tmpRoot, "noi-dung", ["user:manual-only-skill"], "OWNER_CLI", {
        action: "ADD",
        targetSkillId: "user:manual-only-skill",
        userClaudeDir: fakeClaudeDir
      })
    ).rejects.toThrow(/SKILL_MODEL_INVOCATION_DISABLED/);

    // Attach 8 repo skills -> OK; 9th -> rejected
    const catalog = await readSkillCatalog({ rootDir: REPO_ROOT, userClaudeDir: fakeClaudeDir });
    const repoIds = catalog.skills.filter((s) => s.nguon === "REPO").map((s) => s.id);
    expect(repoIds.length).toBe(26);
    expect(MAX_SKILLS_PER_ROLE).toBe(8);

    for (let i = 0; i < 8; i++) {
      await updateRoleSkills(tmpRoot, "noi-dung", [repoIds[i]!], "OWNER_CLI", {
        action: "ADD",
        targetSkillId: repoIds[i]!
      });
    }
    const after8 = await readAgentRuntime(tmpRoot);
    expect(after8.config.roles["noi-dung"].skills).toHaveLength(8);

    await expect(
      updateRoleSkills(tmpRoot, "noi-dung", [repoIds[8]!], "OWNER_CLI", {
        action: "ADD",
        targetSkillId: repoIds[8]!
      })
    ).rejects.toThrow(/MAX_SKILLS_EXCEEDED/);
  });

  it(
    "6. reads legacy agent-runtime.json (without skillPins/skillHistory) and keeps Claude's 4 runtime guards intact",
    async () => {
    const runtimePath = path.join(tmpRoot, "workspace", "agent-runtime.json");
    await fs.mkdir(path.dirname(runtimePath), { recursive: true });

    const legacySkillId = "tier1-content-matrix/monthly-funnel-content-matrix";
    const legacyJson = {
      version: 1,
      updatedAt: "2026-11-26T00:00:00.000Z",
      updatedBy: "OWNER_CLI",
      roles: {
        orchestrator: { provider: "CLAUDE_CODE", model: "sonnet" },
        "doi-thu": { provider: "CLAUDE_CODE", model: "sonnet" },
        "tin-tuc": { provider: "CLAUDE_CODE", model: "haiku" },
        "noi-dung": {
          provider: "CLAUDE_CODE",
          model: "opus",
          skills: [legacySkillId]
        },
        "dang-bai": { provider: "CLAUDE_CODE", model: "haiku" },
        "quang-cao": { provider: "CLAUDE_CODE", model: "sonnet" },
        reviewer: { provider: "CLAUDE_CODE", model: "sonnet" }
      }
    };
    await fs.writeFile(runtimePath, JSON.stringify(legacyJson, null, 2), "utf8");

    // Legacy file parses 100% cleanly
    const parsedLegacy = await readAgentRuntime(tmpRoot);
    expect(parsedLegacy.exists).toBe(true);
    expect(parsedLegacy.config.roles["noi-dung"].skills).toEqual([legacySkillId]);
    expect(parsedLegacy.config.roles["noi-dung"].skillPins).toBeUndefined();
    expect(parsedLegacy.config.skillHistory).toBeUndefined();

    // Full-config save from Model Panel ignores client skills/skillPins/skillHistory and keeps existing skills
    const clientPayload = {
      roles: {
        ...legacyJson.roles,
        "noi-dung": {
          provider: "CLAUDE_CODE",
          model: "sonnet",
          skills: ["evil/injected"],
          skillPins: {
            "evil/injected": {
              sha256: "a".repeat(64),
              attachedAt: "2026-11-26T00:00:00.000Z",
              attachedBy: "OWNER_UI"
            }
          }
        }
      },
      skillHistory: [
        {
          at: "2026-11-26T00:00:00.000Z",
          by: "OWNER_UI",
          action: "ADD",
          roleId: "noi-dung",
          skillId: "evil/injected",
          sha256: "a".repeat(64)
        }
      ]
    };
    const afterPanelSave = await writeAgentRuntime(tmpRoot, clientPayload, "OWNER_UI");
    expect(afterPanelSave.roles["noi-dung"].model).toBe("sonnet");
    expect(afterPanelSave.roles["noi-dung"].skills).toEqual([legacySkillId]);
    expect(afterPanelSave.skillHistory).toBeUndefined();

    // Now attach properly via updateRoleSkills and verify updateRoleModel + applyAgentRuntimePreset preserve pins & history
    await updateRoleSkills(tmpRoot, "doi-thu", [legacySkillId], "OWNER_CLI", {
      action: "ADD",
      targetSkillId: legacySkillId
    });
    await updateRoleModel(
      tmpRoot,
      "doi-thu",
      { provider: "CLAUDE_CODE", model: "opus" },
      "OWNER_CLI"
    );
    const afterPreset = await applyAgentRuntimePreset(tmpRoot, "tiet-kiem", "OWNER_CLI");
    expect(afterPreset.roles["doi-thu"].skills).toEqual([legacySkillId]);
    expect(afterPreset.roles["doi-thu"].skillPins?.[legacySkillId]?.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(afterPreset.skillHistory).toHaveLength(1);

    // Claude Guard (d): active lock file blocks unlocked writes immediately on timeout
    const lockPath = path.join(tmpRoot, "workspace", ".runs", "agent-runtime.lock");
    await fs.mkdir(path.dirname(lockPath), { recursive: true });
    await fs.writeFile(
      lockPath,
      JSON.stringify({ pid: 999999, at: new Date().toISOString() }),
      "utf8"
    );
    try {
      await expect(
        updateRoleSkills(
          tmpRoot,
          "tin-tuc",
          ["tier1-competitor-spy/competitor-ad-and-funnel-teardown"],
          "OWNER_CLI",
          { action: "ADD", targetSkillId: "tier1-competitor-spy/competitor-ad-and-funnel-teardown" }
        )
      ).rejects.toThrow(/AGENT_RUNTIME_LOCK_TIMEOUT/);
    } finally {
      await fs.rm(lockPath, { force: true });
    }
    },
    15_000
  );

  it("7. validates vp doctor checkAttachedSkillsForDoctor and UI textContent rendering (labels, third-party warning, XSS history)", async () => {
    // 0 attached skills -> THÔNG TIN
    const docEmpty = await checkAttachedSkillsForDoctor({ rootDir: tmpRoot });
    expect(docEmpty.status).toBe("THÔNG TIN");

    // Attach 1 plugin skill -> ĐẠT when plugin present, LỖI when plugin removed
    const fakeClaudeDir = path.join(tmpRoot, "doctor-claude");
    const spDir = path.join(fakeClaudeDir, "sp-install");
    await fs.mkdir(path.join(spDir, "skills", "systematic-debugging"), { recursive: true });
    await fs.writeFile(
      path.join(spDir, "skills", "systematic-debugging", "SKILL.md"),
      "---\nname: systematic-debugging\ndescription: Debug systematically\n---\nSteps\n",
      "utf8"
    );
    await fs.mkdir(path.join(fakeClaudeDir, "plugins"), { recursive: true });
    await fs.writeFile(
      path.join(fakeClaudeDir, "plugins", "installed_plugins.json"),
      JSON.stringify({
        plugins: { "superpowers@claude-plugins-official": [{ installPath: spDir }] }
      }),
      "utf8"
    );

    await updateRoleSkills(
      tmpRoot,
      "dang-bai",
      ["plugin:superpowers:systematic-debugging"],
      "OWNER_CLI",
      {
        action: "ADD",
        targetSkillId: "plugin:superpowers:systematic-debugging",
        userClaudeDir: fakeClaudeDir
      }
    );

    const docOk = await checkAttachedSkillsForDoctor({
      rootDir: tmpRoot,
      userClaudeDir: fakeClaudeDir
    });
    expect(docOk.status).toBe("ĐẠT");

    // Simulate uninstalled plugin -> vp doctor flags LỖI
    await fs.rm(path.join(fakeClaudeDir, "plugins", "installed_plugins.json"), { force: true });
    const docMissingPlugin = await checkAttachedSkillsForDoctor({
      rootDir: tmpRoot,
      userClaudeDir: fakeClaudeDir
    });
    expect(docMissingPlugin.status).toBe("LỖI");
    expect(docMissingPlugin.detail).toContain("superpowers");

    // Verify UI HTML & app.js DOM rendering (strictly textContent, zero innerHTML)
    const indexHtml = await fs.readFile(
      path.join(REPO_ROOT, "src", "office-ui", "index.html"),
      "utf8"
    );
    expect(indexHtml).toContain("Gắn skill không cấp thêm quyền cho agent");
    expect(indexHtml).toContain("Chỉ gắn skill bạn tin");

    const appJsRaw = await fs.readFile(path.join(REPO_ROOT, "src", "office-ui", "app.js"), "utf8");
    const snippet = appJsRaw.slice(
      appJsRaw.indexOf("function formatSkillSourceLabel(nguon)"),
      appJsRaw.indexOf("async function loadSelectedAgentWorkspace()")
    );
    expect(snippet).not.toMatch(/\.innerHTML\s*=/);

    class MockEl {
      tagName: string;
      className = "";
      type = "";
      disabled = false;
      children: MockEl[] = [];
      listeners: Record<string, Array<() => void>> = {};
      private _text = "";
      constructor(tag: string) {
        this.tagName = tag;
      }
      set textContent(v: string) {
        this._text = String(v ?? "");
      }
      get textContent(): string {
        return this._text + this.children.map((c) => c.textContent).join(" ");
      }
      set innerHTML(_v: string) {
        throw new Error("innerHTML is forbidden in skill UI!");
      }
      appendChild(c: MockEl) {
        this.children.push(c);
        return c;
      }
      replaceChildren(...nodes: MockEl[]) {
        this.children = [...nodes];
      }
      addEventListener(evt: string, fn: () => void) {
        this.listeners[evt] = this.listeners[evt] ?? [];
        this.listeners[evt]!.push(fn);
      }
      classList = {
        hiddenState: true,
        contains: (cls: string) => cls === "hidden" && this.classList.hiddenState,
        remove: (cls: string) => {
          if (cls === "hidden") this.classList.hiddenState = false;
        },
        add: (cls: string) => {
          if (cls === "hidden") this.classList.hiddenState = true;
        },
        toggle: () => undefined
      };
    }

    const byId = new Map<string, MockEl>();
    for (const id of [
      "skill-catalog-modal",
      "skill-thirdparty-confirm-box",
      "skill-thirdparty-title",
      "skill-thirdparty-desc",
      "robot-skills-history-count",
      "robot-skills-history-list"
    ]) {
      byId.set(id, new MockEl("div"));
    }

    const sandbox: Record<string, unknown> = {
      document: {
        createElement: (t: string) => new MockEl(t),
        createDocumentFragment: () => new MockEl("fragment"),
        getElementById: (id: string) => byId.get(id) ?? null
      },
      Option: class {
        constructor(public text: string, public value: string) {}
      },
      agentRosterData: { roster: AGENT_ROSTER },
      skillCatalogData: null,
      selectedRobotId: "agent_02_competitor_spy",
      apiFetch: async () => {
        throw new Error("apiFetch should not be called before user confirms third-party skill");
      },
      setBanner: () => undefined
    };
    vm.createContext(sandbox);
    vm.runInContext(snippet, sandbox);

    const createCard = sandbox.createSkillCardElement as (
      sk: unknown,
      opts?: unknown
    ) => MockEl;

    // Valid attached card -> "Đã gắn — chưa xác minh" + "✕ Gỡ"
    const attachedCard = createCard(
      {
        id: "tier1-competitor-spy/competitor-ad-and-funnel-teardown",
        nguon: "REPO",
        ten: "competitor-ad-and-funnel-teardown",
        lamDuocGi: "Đọc đối thủ",
        khiNaoDung: "Khi quét",
        toolDung: [],
        khoaDo: [],
        dangNapVaoAgentThat: true
      },
      {
        roleId: "doi-thu",
        attachedItem: {
          skillId: "tier1-competitor-spy/competitor-ad-and-funnel-teardown",
          state: "MATCH",
          pinnedSha256: "b".repeat(64),
          currentSha256: "b".repeat(64)
        }
      }
    );
    expect(attachedCard.textContent).toContain("Đã gắn — chưa xác minh");
    expect(attachedCard.textContent).toContain("✕ Gỡ");

    // Drifted card -> "Skill đã thay đổi — chờ Chủ xác nhận lại" + "✓ Xác nhận lại mã băm"
    const driftedCard = createCard(
      {
        id: "tier1-competitor-spy/competitor-ad-and-funnel-teardown",
        nguon: "REPO",
        ten: "competitor-ad-and-funnel-teardown",
        lamDuocGi: "Đọc đối thủ",
        khiNaoDung: "Khi quét",
        toolDung: [],
        khoaDo: [],
        dangNapVaoAgentThat: false
      },
      {
        roleId: "doi-thu",
        attachedItem: {
          skillId: "tier1-competitor-spy/competitor-ad-and-funnel-teardown",
          state: "SHA256_MISMATCH",
          pinnedSha256: "b".repeat(64),
          currentSha256: "c".repeat(64)
        }
      }
    );
    expect(driftedCard.textContent).toContain("Skill đã thay đổi — chờ Chủ xác nhận lại");
    expect(driftedCard.textContent).toContain("✓ Xác nhận lại mã băm");

    // Third-party attach button opens "Chỉ gắn skill bạn tin" confirmation instead of calling API directly
    const requestMutation = sandbox.requestSkillMutation as (
      action: string,
      roleId: string,
      skill: unknown
    ) => void;
    requestMutation("add", "doi-thu", {
      id: "plugin:superpowers:brainstorming",
      nguon: "PLUGIN:superpowers",
      ten: "<script>alert(1)</script>brainstorming"
    });
    expect(byId.get("skill-thirdparty-confirm-box")!.classList.hiddenState).toBe(false);
    expect(byId.get("skill-thirdparty-desc")!.textContent).toContain("Chỉ gắn skill bạn tin");
    expect(byId.get("skill-thirdparty-desc")!.textContent).toContain(
      "<script>alert(1)</script>brainstorming"
    );
  });

  it("8. warns 'Skill có file phụ — chỉ nạp SKILL.md' across inspectAttachedRoleSkills, CLI list, UI textContent, and vp doctor (CẢNH BÁO) without copying auxiliary files", async () => {
    const fakeClaudeDir = path.join(tmpRoot, "extra-files-claude");
    const richSkillDir = path.join(fakeClaudeDir, "skills", "rich-skill");
    await fs.mkdir(path.join(richSkillDir, "references"), { recursive: true });
    await fs.mkdir(path.join(richSkillDir, "scripts"), { recursive: true });
    await fs.writeFile(
      path.join(richSkillDir, "SKILL.md"),
      "---\nname: rich-skill\ndescription: Skill with references and scripts\n---\n\nSee references/guide.md\n",
      "utf8"
    );
    await fs.writeFile(path.join(richSkillDir, "references", "guide.md"), "# Extra guide\n", "utf8");
    await fs.writeFile(path.join(richSkillDir, "scripts", "run.sh"), "echo hi\n", "utf8");

    await updateRoleSkills(tmpRoot, "tin-tuc", ["user:rich-skill"], "OWNER_CLI", {
      action: "ADD",
      targetSkillId: "user:rich-skill",
      userClaudeDir: fakeClaudeDir
    });

    // Ensure renderClaudeLaunch NEVER copies auxiliary files into workspace/.runtime/vp-skills
    const rendered = await renderClaudeLaunch(tmpRoot, {
      claudeVersionOverride: "2.1.304",
      userClaudeDir: fakeClaudeDir
    });
    expect(rendered.generatedAgents?.["tin-tuc"]?.skills).toEqual(["vp-pin-rich-skill"]);
    const stagedDir = path.join(
      tmpRoot,
      "workspace",
      ".runtime",
      "vp-skills",
      "skills",
      "vp-pin-rich-skill"
    );
    const stagedEntries = await fs.readdir(stagedDir);
    expect(stagedEntries).toEqual(["SKILL.md"]);

    // (1) inspectAttachedRoleSkills surfaces warning
    const inspection = await inspectAttachedRoleSkills(tmpRoot, { userClaudeDir: fakeClaudeDir });
    const item = inspection.roles["tin-tuc"][0];
    expect(item?.hasExtraFiles).toBe(true);
    expect(item?.extraFilesWarning).toBe(EXTRA_SKILL_FILES_WARNING_VI);
    expect(item?.extraFilesWarning).toBe("Skill có file phụ — chỉ nạp SKILL.md");
    expect(inspection.warnings.some((w) => w.includes("Skill có file phụ — chỉ nạp SKILL.md"))).toBe(
      true
    );

    // (2) CLI `agents skills list` surfaces warning
    const logs: string[] = [];
    const origLog = console.log;
    console.log = (...args: unknown[]) => {
      logs.push(args.map(String).join(" "));
    };
    try {
      await runCli(
        ["agents", "skills", "list", "--user-claude-dir", fakeClaudeDir],
        tmpRoot
      );
    } finally {
      console.log = origLog;
    }
    expect(logs.join("\n")).toContain("Skill có file phụ — chỉ nạp SKILL.md");

    // (3) UI `createSkillCardElement` renders warning strictly via textContent
    const appJsRaw = await fs.readFile(path.join(REPO_ROOT, "src", "office-ui", "app.js"), "utf8");
    const snippet = appJsRaw.slice(
      appJsRaw.indexOf("function formatSkillSourceLabel(nguon)"),
      appJsRaw.indexOf("async function loadSelectedAgentWorkspace()")
    );
    class SimpleEl {
      className = "";
      children: SimpleEl[] = [];
      private _t = "";
      set textContent(v: string) {
        this._t = String(v ?? "");
      }
      get textContent(): string {
        return this._t + this.children.map((c) => c.textContent).join(" ");
      }
      set innerHTML(_v: string) {
        throw new Error("innerHTML forbidden");
      }
      appendChild(c: SimpleEl) {
        this.children.push(c);
        return c;
      }
    }
    const sb: Record<string, unknown> = {
      document: { createElement: () => new SimpleEl() },
      agentRosterData: { roster: AGENT_ROSTER },
      skillCatalogData: null,
      selectedRobotId: "agent_tin_tuc"
    };
    vm.createContext(sb);
    vm.runInContext(snippet, sb);
    const card = (sb.createSkillCardElement as (sk: unknown, opts?: unknown) => SimpleEl)(
      {
        id: "user:rich-skill",
        nguon: "USER",
        ten: "rich-skill",
        lamDuocGi: "Desc",
        khiNaoDung: "When needed",
        toolDung: [],
        khoaDo: [],
        coFilePhu: true,
        dangNapVaoAgentThat: true
      },
      { roleId: "tin-tuc", attachedItem: item }
    );
    expect(card.textContent).toContain("Skill có file phụ — chỉ nạp SKILL.md");

    // (4) vp doctor reports status = "CẢNH BÁO" with exact message
    const docRow = await checkAttachedSkillsForDoctor({
      rootDir: tmpRoot,
      userClaudeDir: fakeClaudeDir
    });
    expect(docRow.status).toBe("CẢNH BÁO");
    expect(docRow.detail).toContain("Skill có file phụ — chỉ nạp SKILL.md");
  });
});

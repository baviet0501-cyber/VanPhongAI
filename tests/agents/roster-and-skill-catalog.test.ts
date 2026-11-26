import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  AGENT_ROSTER,
  REAL_ROLE_IDS
} from "../../src/agents/agent-roster.js";
import {
  parseSkillFrontmatter,
  readSkillCatalog
} from "../../src/agents/skill-catalog.js";
import { startOfficeServer, type RunningOfficeServer } from "../../src/office-server/server.js";

describe("A1 — Agent Roster, Read-Only Skill Catalog, XSS Safety & Office API Routes", () => {
  let tmpRoot: string;
  let server: RunningOfficeServer | null = null;

  beforeEach(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-a1-test-"));
  });

  afterEach(async () => {
    if (server) {
      await server.close();
      server = null;
    }
    await fs.rm(tmpRoot, { recursive: true, force: true });
  });

  it("maps all 7 runtime roleIds exactly once and ensures no Tier 2/4 robot has CHAY_THAT status", () => {
    const assignedRoles = AGENT_ROSTER.map((r) => r.roleId).filter(
      (id): id is NonNullable<typeof id> => id !== null
    );

    expect(assignedRoles).toHaveLength(REAL_ROLE_IDS.length);
    for (const expectedRole of REAL_ROLE_IDS) {
      const matches = assignedRoles.filter((r) => r === expectedRole);
      expect(matches).toHaveLength(1);
    }

    const tier2And4Robots = AGENT_ROSTER.filter((r) => r.tang === 2 || r.tang === 4);
    expect(tier2And4Robots.length).toBeGreaterThanOrEqual(3);
    for (const robot of tier2And4Robots) {
      expect(robot.trangThai).not.toBe("CHAY_THAT");
    }

    const tinTuc = AGENT_ROSTER.find((r) => r.roleId === "tin-tuc");
    expect(tinTuc?.robotId).toBe("agent_tin_tuc");
    expect(tinTuc?.trangThai).toBe("CHAY_THAT");

    const setupBot = AGENT_ROSTER.find((r) => r.robotId === "agent_01_brand_architect");
    expect(setupBot?.trangThai).toBe("CHI_LUC_SETUP");
  });

  it("reads all 26 repo skills with matching sha256 in skill-display.vi.json and marks dangNapVaoAgentThat=false", async () => {
    const repoRoot = process.cwd();
    const emptyClaudeDir = path.join(tmpRoot, "empty-claude");
    await fs.mkdir(emptyClaudeDir, { recursive: true });

    const catalog = await readSkillCatalog({
      rootDir: repoRoot,
      userClaudeDir: emptyClaudeDir
    });

    expect(catalog.repoCount).toBe(26);
    expect(catalog.userCount).toBe(0);
    expect(catalog.pluginCount).toBe(0);
    expect(catalog.loadedIntoRealAgentCount).toBe(0);
    expect(catalog.pluginDiscovery.note).toContain("Chưa thấy plugin nào");

    const displayRaw = await fs.readFile(
      path.resolve(repoRoot, "src", "agents", "skill-display.vi.json"),
      "utf8"
    );
    const displayEntries = JSON.parse(displayRaw) as Array<{
      id: string;
      lamDuocGi: string;
      khiNaoDung: string;
      sha256CuaSkillLucViet: string;
    }>;
    expect(displayEntries).toHaveLength(26);

    for (const sk of catalog.skills) {
      expect(sk.nguon).toBe("REPO");
      expect(sk.dangNapVaoAgentThat).toBe(false);
      expect(sk.moTaCoTheDaCu).toBe(false);
      expect(sk.sha256).toMatch(/^[a-f0-9]{64}$/);
      expect(sk.sha256CuaSkillLucViet).toBe(sk.sha256);
      expect(sk.lamDuocGi.length).toBeGreaterThan(10);
      expect(sk.khiNaoDung.length).toBeGreaterThan(5);
      expect(sk.khoaDo.length).toBeGreaterThanOrEqual(1);
    }
  });

  it("hashes SKILL.md identically whether git checked it out with CRLF or LF line endings", async () => {
    const skillId = "cao/cao-24x7-autopilot";
    const realMd = await fs.readFile(
      path.join(process.cwd(), "skills", skillId, "SKILL.md"),
      "utf8"
    );
    const lfText = realMd.replace(/\r\n/g, "\n");
    const crlfText = lfText.replace(/\n/g, "\r\n");
    const emptyClaudeDir = path.join(tmpRoot, "empty-claude");
    await fs.mkdir(emptyClaudeDir, { recursive: true });

    const shas: string[] = [];
    for (const [label, text] of [["lf", lfText], ["crlf", crlfText]] as const) {
      const repo = path.join(tmpRoot, `repo-${label}`);
      await fs.mkdir(path.join(repo, "skills", skillId), { recursive: true });
      await fs.writeFile(path.join(repo, "skills", skillId, "SKILL.md"), text, "utf8");
      const catalog = await readSkillCatalog({ rootDir: repo, userClaudeDir: emptyClaudeDir });
      const sk = catalog.skills.find((s) => s.id === skillId);
      expect(sk).toBeDefined();
      expect(sk!.moTaCoTheDaCu).toBe(false);
      shas.push(sk!.sha256);
    }
    expect(shas[0]).toBe(shas[1]);
  });

  it("flags moTaCoTheDaCu when SKILL.md changes and loads external USER + PLUGIN skills safely", async () => {
    // Prepare isolated repo copy with 1 skill modified
    const miniRepo = path.join(tmpRoot, "mini-repo");
    const skillDir = path.join(miniRepo, "skills", "cao", "cao-24x7-autopilot");
    await fs.mkdir(skillDir, { recursive: true });
    await fs.writeFile(
      path.join(skillDir, "SKILL.md"),
      "---\nname: cao-24x7-autopilot\ndescription: Modified content changed hash\n---\n\nBody\n",
      "utf8"
    );
    await fs.writeFile(
      path.join(skillDir, "tools.json"),
      JSON.stringify({
        skillName: "cao-24x7-autopilot",
        agentOwner: "cao",
        reviewerAgent: "human_owner",
        allowedMcpTools: ["cao_run_autopilot_cycle"],
        redLineLocks: ["NO_LIVE_AD_SPEND"]
      }),
      "utf8"
    );

    // Prepare external user skill + installed plugin skill (including superpowers) with XSS payload
    const fakeClaudeDir = path.join(tmpRoot, "fake-claude");
    const xssDesc = '<img src=x onerror=alert(1)> Evil payload';
    const userSkillDir = path.join(fakeClaudeDir, "skills", "my-custom-skill");
    await fs.mkdir(userSkillDir, { recursive: true });
    await fs.writeFile(
      path.join(userSkillDir, "SKILL.md"),
      `---\nname: my-custom-skill\ndescription: "${xssDesc}"\n---\n\nContent\n`,
      "utf8"
    );

    const pluginInstallDir = path.join(fakeClaudeDir, "external-superpowers");
    const pluginSkillDir = path.join(pluginInstallDir, "skills", "brainstorming");
    await fs.mkdir(pluginSkillDir, { recursive: true });
    await fs.writeFile(
      path.join(pluginSkillDir, "SKILL.md"),
      "---\nname: brainstorming\ndescription: >-\n  Explore intent before coding.\n---\n\nDetails\n",
      "utf8"
    );
    await fs.mkdir(path.join(fakeClaudeDir, "plugins"), { recursive: true });
    await fs.writeFile(
      path.join(fakeClaudeDir, "plugins", "installed_plugins.json"),
      JSON.stringify({
        version: 2,
        plugins: {
          "superpowers@claude-plugins-official": [{ installPath: pluginInstallDir }]
        }
      }),
      "utf8"
    );

    const catalog = await readSkillCatalog({
      rootDir: miniRepo,
      userClaudeDir: fakeClaudeDir,
      displayViPath: path.resolve(process.cwd(), "src", "agents", "skill-display.vi.json")
    });

    expect(catalog.repoCount).toBe(1);
    expect(catalog.userCount).toBe(1);
    expect(catalog.pluginCount).toBe(1);

    const modifiedRepoSkill = catalog.skills.find((s) => s.id === "cao/cao-24x7-autopilot");
    expect(modifiedRepoSkill?.moTaCoTheDaCu).toBe(true);

    const userSkill = catalog.skills.find((s) => s.nguon === "USER");
    expect(userSkill?.moTaGoc).toBe(xssDesc);
    expect(userSkill?.lamDuocGi).toBe(xssDesc);
    expect(userSkill?.sha256).toBe(
      crypto
        .createHash("sha256")
        .update(`---\nname: my-custom-skill\ndescription: "${xssDesc}"\n---\n\nContent\n`, "utf8")
        .digest("hex")
    );

    const pluginSkill = catalog.skills.find((s) => s.nguon === "PLUGIN:superpowers");
    expect(pluginSkill?.ten).toBe("brainstorming");
    expect(pluginSkill?.moTaGoc).toBe("Explore intent before coding.");
  });

  it("renders untrusted skill descriptions strictly via textContent without innerHTML or executing HTML tags", async () => {
    const appJsRaw = await fs.readFile(
      path.resolve(process.cwd(), "src", "office-ui", "app.js"),
      "utf8"
    );

    const startMarker = "function formatSkillSourceLabel(nguon)";
    const endMarker = "async function loadSelectedAgentWorkspace()";
    const startIdx = appJsRaw.indexOf(startMarker);
    const endIdx = appJsRaw.indexOf(endMarker);
    expect(startIdx).toBeGreaterThan(-1);
    expect(endIdx).toBeGreaterThan(startIdx);

    const skillUiSnippet = appJsRaw.slice(startIdx, endIdx);
    // Ensure zero innerHTML assignments/calls in all skill UI rendering functions
    expect(skillUiSnippet).not.toMatch(/\.innerHTML\s*=/);
    expect(skillUiSnippet).not.toContain("insertAdjacentHTML");
    expect(skillUiSnippet).not.toContain("outerHTML");

    // Execute createSkillCardElement in a lightweight DOM mock inside vm to verify literal text rendering
    const createdTags: string[] = [];
    class FakeElement {
      tagName: string;
      className = "";
      children: FakeElement[] = [];
      private _text = "";
      constructor(tag: string) {
        this.tagName = tag;
        createdTags.push(tag.toLowerCase());
      }
      set textContent(val: string) {
        this._text = String(val ?? "");
      }
      get textContent(): string {
        return this._text + this.children.map((c) => c.textContent).join("");
      }
      set innerHTML(_val: string) {
        throw new Error("XSS_FORBIDDEN: innerHTML must never be called for skill cards!");
      }
      appendChild(child: FakeElement) {
        this.children.push(child);
        return child;
      }
    }

    const fakeDocument = {
      createElement: (tag: string) => new FakeElement(tag)
    };

    const sandbox: Record<string, unknown> = {
      document: fakeDocument,
      agentRosterData: { roster: AGENT_ROSTER },
      skillCatalogData: null,
      selectedRobotId: "cao"
    };
    vm.createContext(sandbox);
    vm.runInContext(skillUiSnippet, sandbox);

    const createCardFn = sandbox.createSkillCardElement as (skill: unknown) => FakeElement;
    const xssPayload = "<img src=x onerror=alert(1)>";
    const card = createCardFn({
      id: "user:evil-skill",
      nguon: "USER",
      ten: xssPayload,
      moTaGoc: xssPayload,
      lamDuocGi: xssPayload,
      khiNaoDung: xssPayload,
      chuSoHuu: null,
      chuSoHuuRoleId: null,
      toolDung: [xssPayload],
      khoaDo: [xssPayload],
      dangNapVaoAgentThat: false,
      moTaCoTheDaCu: false
    });

    expect(createdTags).not.toContain("img");
    expect(createdTags).not.toContain("script");
    expect(card.textContent).toContain(xssPayload);
    expect(card.textContent).toContain("Chỉ là tài liệu — agent chưa nạp");
  });

  it("serves GET /api/agents/roster and GET /api/skills/catalog with existing loopback & Sec-Fetch-Site auth guards", async () => {
    server = await startOfficeServer({ rootDir: tmpRoot, port: 0 });

    const rosterRes = await fetch(`${server.baseUrl}/api/agents/roster`);
    expect(rosterRes.status).toBe(200);
    const rosterJson = (await rosterRes.json()) as {
      realRoleIds: string[];
      roster: Array<{ robotId: string; roleId: string | null; trangThai: string }>;
    };
    expect(rosterJson.realRoleIds).toHaveLength(7);
    expect(rosterJson.roster.some((r) => r.roleId === "tin-tuc")).toBe(true);

    const catalogRes = await fetch(`${server.baseUrl}/api/skills/catalog?agent=doi-thu`);
    expect(catalogRes.status).toBe(200);
    const catalogJson = (await catalogRes.json()) as {
      repoCount: number;
      filteredCount: number;
      skills: Array<{ id: string; nguon: string }>;
    };
    expect(catalogJson.repoCount).toBe(26);
    expect(catalogJson.filteredCount).toBe(2);
    expect(catalogJson.skills.every((s) => s.nguon === "REPO")).toBe(true);

    // Cross-site request blocked by existing GET security guard
    const evilOriginRes = await fetch(`${server.baseUrl}/api/skills/catalog`, {
      headers: { Origin: "https://evil.example" }
    });
    expect(evilOriginRes.status).toBe(403);

    // Check UI HTML preserves A1 boundaries (Model placeholder only, no A2 attach buttons)
    const indexHtml = await fs.readFile(
      path.resolve(process.cwd(), "src", "office-ui", "index.html"),
      "utf8"
    );
    expect(indexHtml).toContain("Cấu hình ở bảng Model");
    expect(indexHtml).toContain("Danh mục skill");
    expect(indexHtml).not.toContain("/api/agents/skills");
  });

  it("parses multiline YAML folded descriptions accurately", () => {
    const parsed = parseSkillFrontmatter(
      "---\nname: sample\ndescription: >-\n  Line one\n  Line two.\ndisable-model-invocation: true\n---\n"
    );
    expect(parsed.name).toBe("sample");
    expect(parsed.description).toBe("Line one Line two.");
    expect(parsed.disableModelInvocation).toBe(true);
  });
});

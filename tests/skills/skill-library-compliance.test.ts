import { describe, it, expect } from "vitest";
import fs from "node:fs/promises";
import path from "node:path";
import {
  SkillFrontmatterSchema,
  SkillToolsJsonSchema
} from "../../src/schemas/skill-manifest.schema.js";

const EXPECTED_22_SKILLS: Array<{ group: string; name: string }> = [
  { group: "cao", name: "cao-quiz-and-onboarding" },
  { group: "cao", name: "cao-skill-factory" },
  { group: "cao", name: "cao-goal-and-task-router" },
  { group: "cao", name: "cao-gatekeeper-3-tests" },
  { group: "cao", name: "cao-audit-lessons-and-roi" },
  { group: "cao", name: "cao-24x7-autopilot" },
  { group: "tier1-brand-architect", name: "brand-positioning-and-unit-economics" },
  { group: "tier1-brand-architect", name: "icp-psychographics-and-jtbd" },
  { group: "tier1-brand-architect", name: "brand-voice-visuals-and-legal-shield" },
  { group: "tier1-competitor-spy", name: "competitor-ad-and-funnel-teardown" },
  { group: "tier1-competitor-spy", name: "voc-pain-point-and-counter-angles" },
  { group: "tier1-content-matrix", name: "monthly-funnel-content-matrix" },
  { group: "tier1-content-matrix", name: "hook-18-tactics-and-5-variants" },
  { group: "tier1-content-matrix", name: "multi-channel-and-page-persona-adapter" },
  { group: "tier1-content-matrix", name: "offer-b2b-proposal-and-sales-page-9" },
  { group: "tier1-content-matrix", name: "workflow-storyboard-packager" },
  { group: "tier1-content-matrix", name: "carousel-and-static-ad-architect" },
  { group: "tier2-studio-motion", name: "brand-motion-html-promo" },
  { group: "tier3-browser-publisher", name: "authorized-multipage-publisher" },
  { group: "tier3-browser-publisher", name: "kotler-5a-ask-first-comment-and-proof" },
  { group: "tier3-browser-publisher", name: "author-comment-reply-6-tier" },
  { group: "tier3-ads-performance", name: "ad-creative-matrix-builder" },
  { group: "tier3-ads-performance", name: "meta-ads-doctor-and-tcpl-scaler" },
  { group: "tier3-ads-performance", name: "multi-platform-ads-audit-and-tiktok" },
  { group: "tier3-ads-performance", name: "real-cash-sepay-and-roi-reconciler" },
  { group: "tier4-chat-bowtie", name: "all1-chat-kb-and-bowtie-care-compiler" }
];

function parseSimpleYamlFrontmatter(md: string): { name: string; description: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(md);
  if (!match || !match[1]) {
    throw new Error("Missing YAML frontmatter");
  }
  const block = match[1];
  const nameMatch = /^name:\s*(.+)$/m.exec(block);
  const descMatch = /^description:\s*(.+)$/m.exec(block);
  return {
    name: (nameMatch?.[1] ?? "").trim().replace(/^["']|["']$/g, ""),
    description: (descMatch?.[1] ?? "").trim().replace(/^["']|["']$/g, "")
  };
}

describe("22-Skill Dual-Mode 4-File Library Compliance", () => {
  it("verifies all 22 skills contain valid SKILL.md (<350 lines, <=450 char description, Floor Gate, 10-pt Rubric), input.schema.json, output.schema.json, and tools.json", async () => {
    const skillsRoot = path.resolve(process.cwd(), "skills");

    for (const item of EXPECTED_22_SKILLS) {
      const dir = path.join(skillsRoot, item.group, item.name);
      const [skillMd, inSchemaRaw, outSchemaRaw, toolsRaw] = await Promise.all([
        fs.readFile(path.join(dir, "SKILL.md"), "utf8"),
        fs.readFile(path.join(dir, "input.schema.json"), "utf8"),
        fs.readFile(path.join(dir, "output.schema.json"), "utf8"),
        fs.readFile(path.join(dir, "tools.json"), "utf8")
      ]);

      const lines = skillMd.split(/\r?\n/);
      expect(lines.length).toBeGreaterThanOrEqual(35);
      expect(lines.length).toBeLessThan(350);

      const fenceCount = lines.filter((l) => l.startsWith("```")).length;
      expect(fenceCount % 2).toBe(0);

      const fm = SkillFrontmatterSchema.parse(parseSimpleYamlFrontmatter(skillMd));
      expect(fm.name).toBe(item.name);

      expect(skillMd).toContain("## Bước 0");
      expect(skillMd).toContain("## Quy Trình Thực Thi");
      expect(skillMd).toContain("## Floor Gate");
      expect(skillMd).toContain("## Rubric 10 Điểm");
      expect(skillMd).not.toContain("CLAUDE_PLUGIN_ROOT");

      const inSchema = JSON.parse(inSchemaRaw) as Record<string, unknown>;
      const outSchema = JSON.parse(outSchemaRaw) as Record<string, unknown>;
      expect(inSchema.$schema || inSchema.type).toBeTruthy();
      expect(outSchema.$schema || outSchema.type).toBeTruthy();

      const tools = SkillToolsJsonSchema.parse(JSON.parse(toolsRaw));
      expect(tools.skillName).toBe(item.name);
    }
  });
});

import fs from "node:fs/promises";
import path from "node:path";
import { zodToJsonSchema } from "zod-to-json-schema";
import {
  TIER0_AND_TIER1_SKILLS,
  type SkillBlueprintItem
} from "./skill-specs-tier0-tier1.js";
import { TIER3_AND_TIER4_SKILLS } from "./skill-specs-tier3-tier4.js";
import { DISTILLED_POWERUP_SKILLS } from "./skill-specs-distilled-powerups.js";
import { SkillToolsJsonSchema } from "../src/schemas/skill-manifest.schema.js";

function renderSkillMarkdown(spec: SkillBlueprintItem): string {
  return [
    "---",
    `name: ${spec.name}`,
    `description: "${spec.description.replace(/"/g, '\\"')}"`,
    "---",
    "",
    `# Skill: \`${spec.name}\``,
    "",
    `- **Nhân sự sở hữu (\`Owner\`):** \`${spec.tools.agentOwner}\``,
    `- **Người chấm chéo (\`Reviewer\`):** \`${spec.tools.reviewerAgent}\``,
    `- **Khóa an toàn (\`Red-Line Locks\`):** ${spec.tools.redLineLocks.map((r) => `\`${r}\``).join(", ")}`,
    "",
    "## Bước 0 — Kiểm Tra Ngữ Cảnh Bộ Não Thương Hiệu (`workspace/brands/<slug>/`)",
    "",
    ...spec.step0Context.map((line, i) => `${i + 1}. ${line}`),
    "",
    "## Quy Trình Thực Thi Chuẩn (`SOP`)",
    "",
    ...spec.executionSteps.map((step, i) => `${i + 1}. ${step}`),
    "",
    "## Công Thức Định Lượng & Quy Luật Nghiệp Vụ Cốt Lõi",
    "",
    ...spec.quantitativeAndDomainRules.map((rule) => `- ${rule}`),
    "",
    "## Floor Gate (Điều Kiện Liệt — Vi Phạm Là Trượt Ngay Lập Tức)",
    "",
    ...spec.floorGates.map((gate) => `- **[LIỆT]** ${gate}`),
    "",
    "## Rubric 10 Điểm (`Đạt >= 8/10 Mới Chuyển Bước Kế Tiếp`)",
    "",
    ...spec.rubric5Criteria.map((crit, i) => `${i + 1}. ${crit}`),
    "",
    "## Nâng Cấp Tùy Chọn (`Optional Power-Up`)",
    "",
    `- ${spec.optionalPowerUp}`,
    ""
  ].join("\n");
}

export async function buildAllSkillFolders(rootDir = process.cwd()): Promise<number> {
  const allSpecs: SkillBlueprintItem[] = [
    ...TIER0_AND_TIER1_SKILLS,
    ...TIER3_AND_TIER4_SKILLS,
    ...DISTILLED_POWERUP_SKILLS
  ];

  for (const spec of allSpecs) {
    const skillDir = path.join(rootDir, "skills", spec.group, spec.name);
    await fs.mkdir(skillDir, { recursive: true });

    const validatedTools = SkillToolsJsonSchema.parse(spec.tools);
    const inputJsonSchema = zodToJsonSchema(spec.inputSchema, `${spec.name}_input`);
    const outputJsonSchema = zodToJsonSchema(spec.outputSchema, `${spec.name}_output`);
    const skillMd = renderSkillMarkdown(spec);

    await Promise.all([
      fs.writeFile(path.join(skillDir, "SKILL.md"), skillMd, "utf8"),
      fs.writeFile(
        path.join(skillDir, "input.schema.json"),
        JSON.stringify(inputJsonSchema, null, 2) + "\n",
        "utf8"
      ),
      fs.writeFile(
        path.join(skillDir, "output.schema.json"),
        JSON.stringify(outputJsonSchema, null, 2) + "\n",
        "utf8"
      ),
      fs.writeFile(
        path.join(skillDir, "tools.json"),
        JSON.stringify(validatedTools, null, 2) + "\n",
        "utf8"
      )
    ]);
  }

  return allSpecs.length;
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]).endsWith(path.join("scripts", "build-skill-schemas.ts"));

if (isMain) {
  buildAllSkillFolders()
    .then((count) => {
      console.log(`Built ${count} dual-mode 4-file skills in skills/`);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}

import { z } from "zod";

export const FactTypeEnum = z.enum(["user", "preference", "business", "decision"]);
export type FactType = z.infer<typeof FactTypeEnum>;

export const FactEvidenceEnum = z.enum(["VERIFIED", "OWNER_STATED", "INFERRED"]);
export type FactEvidence = z.infer<typeof FactEvidenceEnum>;

export function isValidFactSource(rawSource: string): boolean {
  const trimmed = rawSource.trim().replace(/\\/g, "/");
  if (trimmed === "owner") return true;
  if (!trimmed.startsWith("sources/")) return false;
  if (trimmed.includes("..") || trimmed.startsWith("sources//") || trimmed === "sources/") {
    return false;
  }
  return true;
}

export const FactFrontmatterSchema = z.object({
  id: z.string().min(1),
  type: FactTypeEnum,
  title: z.string().min(1),
  description: z.string().min(1).max(100),
  source: z.string().min(1).refine(isValidFactSource, {
    message: 'source must be "owner" or a valid relative path inside "sources/"'
  }),
  evidence: FactEvidenceEnum,
  createdAt: z.string().min(1),
  effectiveFrom: z.string().min(1).optional(),
  supersededBy: z.string().min(1).optional(),
  learnLock: z.boolean().optional(),
  revoked: z.boolean().optional(),
  subject: z.string().min(1).optional()
});

export type FactFrontmatter = z.infer<typeof FactFrontmatterSchema>;

const DECISION_WHY_REGEX = /(?:^|\r?\n)\s*(?:\*\*|#+\s*|-\s*)?Vì sao\s*:/i;
const DECISION_APPLY_REGEX = /(?:^|\r?\n)\s*(?:\*\*|#+\s*|-\s*)?Áp dụng\s*:/i;

export const FactDocumentSchema = z
  .object({
    frontmatter: FactFrontmatterSchema,
    body: z.string().min(1)
  })
  .superRefine((doc, ctx) => {
    if (doc.frontmatter.type === "decision") {
      if (!DECISION_WHY_REGEX.test(doc.body)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["body"],
          message: 'Fact loại "decision" bắt buộc có mục "Vì sao:" trong thân bài.'
        });
      }
      if (!DECISION_APPLY_REGEX.test(doc.body)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["body"],
          message: 'Fact loại "decision" bắt buộc có mục "Áp dụng:" trong thân bài.'
        });
      }
    }
  });

export type FactDocument = z.infer<typeof FactDocumentSchema>;

export function serializeFactMarkdown(doc: FactDocument): string {
  const validated = FactDocumentSchema.parse(doc);
  const fm = validated.frontmatter;
  const lines: string[] = ["---"];

  const writeScalar = (key: string, val: string | boolean | undefined) => {
    if (val === undefined) return;
    if (typeof val === "boolean") {
      lines.push(`${key}: ${val ? "true" : "false"}`);
    } else {
      lines.push(`${key}: ${JSON.stringify(val)}`);
    }
  };

  writeScalar("id", fm.id);
  writeScalar("type", fm.type);
  writeScalar("title", fm.title);
  writeScalar("description", fm.description);
  writeScalar("source", fm.source.replace(/\\/g, "/"));
  writeScalar("evidence", fm.evidence);
  writeScalar("createdAt", fm.createdAt);
  writeScalar("effectiveFrom", fm.effectiveFrom);
  writeScalar("supersededBy", fm.supersededBy);
  writeScalar("learnLock", fm.learnLock);
  writeScalar("revoked", fm.revoked);
  writeScalar("subject", fm.subject);

  lines.push("---", "", validated.body.trim(), "");
  return lines.join("\n");
}

function parseYamlValue(rawVal: string): unknown {
  const trimmed = rawVal.trim();
  if (trimmed === "true") return true;
  if (trimmed === "false") return false;
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    if (trimmed.startsWith('"')) {
      try {
        return JSON.parse(trimmed);
      } catch {
        return trimmed.slice(1, -1);
      }
    }
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

export function parseMarkdownFrontmatterRaw(markdown: string): {
  meta: Record<string, unknown>;
  body: string;
} {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(markdown);
  if (!match) {
    return { meta: {}, body: markdown.trim() };
  }
  const meta: Record<string, unknown> = {};
  for (const line of match[1]!.split(/\r?\n/)) {
    const idx = line.indexOf(":");
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim();
    const val = parseYamlValue(line.slice(idx + 1));
    if (key) {
      meta[key] = val;
    }
  }
  return { meta, body: (match[2] ?? "").trim() };
}

export function parseFactMarkdown(markdown: string): FactDocument {
  const { meta, body } = parseMarkdownFrontmatterRaw(markdown);
  return FactDocumentSchema.parse({
    frontmatter: meta,
    body
  });
}

export function hasLearnLockInMarkdown(markdown: string): boolean {
  const { meta } = parseMarkdownFrontmatterRaw(markdown);
  return meta.learnLock === true || meta.learn_lock === true;
}

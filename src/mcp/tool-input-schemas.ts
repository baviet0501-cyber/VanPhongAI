import { z, ZodError } from "zod";
import {
  AdsLaunchForPostInputSchema,
  AdsPauseInputSchema,
  AdsStatusInputSchema,
  BrandSetupStatusInputSchema,
  BrandSetupSubmitInputSchema,
  CompetitorFetchPageInputSchema,
  CompetitorSubmitFindingsInputSchema,
  ContentSubmitMatrixInputSchema,
  EmergencyStopInputSchema,
  PostPublishDraftInputSchema,
  PostSubmitDraftInputSchema,
  ReportSummaryInputSchema
} from "./claude-brain-tools.js";
import {
  CompetitorAddManualInputSchema,
  CompetitorsDiscoverySubmitInputSchema
} from "../brain/competitors-registry.js";
import { NewsSubmitBriefInputSchema } from "../brain/news-briefs.js";
import { AutonomySubmitInputSchema } from "../autopilot/brand-autonomy.js";
import { FactEvidenceEnum, FactTypeEnum } from "../brain/memory/fact-schema.js";

export const MemoryProposalItemMcpSchema = z
  .object({
    proposalId: z.string().min(1).optional(),
    kind: z.enum(["fact", "wiki", "lesson"]).optional(),
    origin: z.enum(["OWNER", "AGENT", "MCP"]).optional(),
    targetPath: z.string().min(1).optional(),
    slug: z.string().min(1).optional(),
    subject: z.string().min(1).optional(),
    type: FactTypeEnum.optional(),
    title: z.string().min(1),
    description: z.string().min(1),
    body: z.string().min(1),
    quote: z.string().optional(),
    source: z.string().min(1),
    evidence: FactEvidenceEnum,
    effectiveFrom: z.string().optional(),
    replacesFactId: z.string().optional(),
    agentId: z.string().optional()
  })
  .passthrough();

export const MemoryProposeMcpInputSchema = z.object({
  proposals: z.array(MemoryProposalItemMcpSchema).min(1)
});

/**
 * Every MCP tool backed by a Zod schema (including all `*_submit` tools and tools with nested
 * object arrays) generates its advertised `inputSchema` from the exact same Zod schema used at
 * runtime so agents see every required field, enum, pattern, and array constraint up front.
 */
export const ZOD_TOOL_INPUT_SCHEMAS: Record<string, z.ZodType> = {
  memory_propose: MemoryProposeMcpInputSchema,
  brand_setup_status: BrandSetupStatusInputSchema,
  brand_setup_submit: BrandSetupSubmitInputSchema,
  autonomy_setup_submit: AutonomySubmitInputSchema,
  competitors_discovery_submit: CompetitorsDiscoverySubmitInputSchema,
  competitors_add: CompetitorAddManualInputSchema,
  competitor_fetch_page: CompetitorFetchPageInputSchema,
  competitor_submit_findings: CompetitorSubmitFindingsInputSchema,
  news_submit_brief: NewsSubmitBriefInputSchema,
  content_submit_matrix: ContentSubmitMatrixInputSchema,
  post_submit_draft: PostSubmitDraftInputSchema,
  post_publish_draft: PostPublishDraftInputSchema,
  ads_launch_for_post: AdsLaunchForPostInputSchema,
  ads_status: AdsStatusInputSchema,
  ads_pause: AdsPauseInputSchema,
  report_summary: ReportSummaryInputSchema,
  emergency_stop: EmergencyStopInputSchema
};

export function zodToToolInputSchema(schema: z.ZodType): Record<string, unknown> {
  // `io: "input"` keeps fields with `.default(...)` optional for callers, matching `.parse()`.
  const raw = z.toJSONSchema(schema, {
    target: "draft-07",
    reused: "inline",
    io: "input"
  }) as Record<string, unknown>;
  const { $schema: _ignored, ...clean } = raw;
  return clean;
}

export function applyZodInputSchemas<T extends { name: string; inputSchema: unknown }>(
  tools: T[]
): T[] {
  return tools.map((tool) => {
    const schema = ZOD_TOOL_INPUT_SCHEMAS[tool.name];
    if (!schema) return tool;
    const generated = zodToToolInputSchema(schema);
    if (generated.type !== "object") return tool;
    return { ...tool, inputSchema: generated };
  });
}

export function formatZodIssuePath(pathSegments: ReadonlyArray<PropertyKey>): string {
  if (pathSegments.length === 0) return "<gốc>";
  let out = "";
  for (const seg of pathSegments) {
    if (typeof seg === "number") {
      out += `[${seg}]`;
    } else {
      const key = String(seg);
      out += out.length === 0 ? key : `.${key}`;
    }
  }
  return out;
}

function describeSingleZodIssueVi(issue: z.core.$ZodIssue): string {
  const raw = issue as unknown as Record<string, unknown>;
  if (issue.code === "custom") {
    return issue.message;
  }
  if (issue.code === "invalid_type") {
    const expected = typeof raw.expected === "string" ? raw.expected : "hợp lệ";
    if (raw.input === undefined) {
      return `thiếu trường bắt buộc (cần kiểu ${expected})`;
    }
    return `sai kiểu dữ liệu (cần kiểu ${expected})`;
  }
  if (issue.code === "too_small") {
    const min = raw.minimum;
    const inclusive = raw.inclusive !== false;
    const origin = String(raw.origin ?? "");
    if (origin === "array") {
      return inclusive ? `cần ít nhất ${min} phần tử` : `cần nhiều hơn ${min} phần tử`;
    }
    if (origin === "string") {
      return inclusive ? `cần ít nhất ${min} ký tự` : `cần dài hơn ${min} ký tự`;
    }
    return inclusive ? `phải >= ${min}` : `phải > ${min}`;
  }
  if (issue.code === "too_big") {
    const max = raw.maximum;
    const inclusive = raw.inclusive !== false;
    const origin = String(raw.origin ?? "");
    if (origin === "array") {
      return inclusive ? `tối đa ${max} phần tử` : `ít hơn ${max} phần tử`;
    }
    if (origin === "string") {
      return inclusive ? `tối đa ${max} ký tự` : `ngắn hơn ${max} ký tự`;
    }
    return inclusive ? `phải <= ${max}` : `phải < ${max}`;
  }
  if (issue.code === "invalid_value") {
    const values = Array.isArray(raw.values) ? raw.values.map((v) => String(v)) : [];
    if (values.length > 0) {
      return `giá trị không hợp lệ (chỉ nhận: ${values.join(", ")})`;
    }
    return "giá trị không hợp lệ";
  }
  if (issue.code === "invalid_format") {
    const fmt = typeof raw.format === "string" ? raw.format : "";
    if (fmt === "url") {
      return "URL không hợp lệ";
    }
    if (typeof raw.pattern === "string") {
      return `không khớp mẫu ${raw.pattern}`;
    }
    return "sai định dạng";
  }
  if (issue.code === "unrecognized_keys") {
    const keys = Array.isArray(raw.keys) ? raw.keys.map(String) : [];
    return `không cho phép trường lạ (${keys.join(", ")})`;
  }
  return issue.message;
}

/**
 * Formats a `ZodError` into a short single-paragraph Vietnamese message listing each failing
 * field path and reason (never dumping raw multi-line Zod JSON arrays).
 */
export function formatMcpZodErrorVi(toolName: string, err: ZodError): string {
  const maxShown = 12;
  const parts = err.issues.slice(0, maxShown).map((issue) => {
    const fieldPath = formatZodIssuePath(issue.path);
    const reason = describeSingleZodIssueVi(issue);
    return `${fieldPath}: ${reason}`;
  });
  const extraCount = err.issues.length - parts.length;
  if (extraCount > 0) {
    parts.push(`... (+${extraCount} lỗi khác)`);
  }
  return `INVALID_TOOL_INPUT (${toolName}) — Tham số không hợp lệ: ${parts.join("; ")}`;
}

import fs from "node:fs/promises";
import path from "node:path";
import {
  getRosterByRoleId,
  REAL_ROLE_IDS,
  type RealRoleId
} from "../agents/agent-roster.js";

/**
 * Agent Activity Log (`campaigns/activity.jsonl`).
 *
 * Written by `vanphongai-mcp` during `/vp-chay` (running in a separate `claude` process) and
 * tailed by the Web Office server to animate 3D robots and refresh panels in real time.
 *
 * Security & Privacy Invariants:
 * - Stores ONLY `{ at, phase, tool, roleId, label, ok?, durationMs?, errorCode? }`.
 * - NEVER logs tool arguments, post captions, fetched page contents, URLs, or credentials.
 * - Read-only `/vp-baocao` tools (`report_summary`, `autonomy_get`) NEVER write to disk.
 * - Capped at `ACTIVITY_LOG_MAX_BYTES` with automatic single-backup rotation (`activity.jsonl.1`).
 */

export const ACTIVITY_LOG_REL = "campaigns/activity.jsonl";
export const ACTIVITY_LOG_MAX_BYTES = 1024 * 1024;

export interface AgentActivityEntry {
  at: string;
  phase: "start" | "end";
  tool: string;
  roleId: RealRoleId;
  label: string;
  ok?: boolean;
  durationMs?: number;
  errorCode?: string;
}

/** Read-only reporting tools used by `/vp-baocao` must write nothing to disk. */
export const ACTIVITY_SILENT_TOOLS: ReadonlySet<string> = new Set([
  "report_summary",
  "autonomy_get"
]);

export interface ToolActivitySpec {
  roleId: RealRoleId;
  label: string;
}

export const TOOL_ACTIVITY_SPECS: Readonly<Record<string, ToolActivitySpec>> = {
  // Trinh Sát Đối Thủ (`doi-thu`)
  competitors_list: { roleId: "doi-thu", label: "Xem danh sách đối thủ" },
  competitors_discovery_due: { roleId: "doi-thu", label: "Kiểm tra lịch tìm đối thủ" },
  competitors_discovery_submit: { roleId: "doi-thu", label: "Nộp đối thủ mới tìm được" },
  competitors_add: { roleId: "doi-thu", label: "Thêm đối thủ theo dõi" },
  competitor_fetch_page: { roleId: "doi-thu", label: "Đọc trang đối thủ" },
  competitor_submit_findings: { roleId: "doi-thu", label: "Nộp phân tích đối thủ" },

  // Biên Tập Bản Tin Ngành (`tin-tuc`)
  news_brief_due: { roleId: "tin-tuc", label: "Kiểm tra bản tin hôm nay" },
  news_submit_brief: { roleId: "tin-tuc", label: "Nộp bản tin ngành" },

  // Chuyên Gia Nội Dung 5-Hook (`noi-dung`)
  content_context: { roleId: "noi-dung", label: "Đọc SSOT & góc thắng" },
  memory_recall: { roleId: "noi-dung", label: "Tra bộ nhớ góc thắng" },
  memory_propose: { roleId: "noi-dung", label: "Đề xuất bài học bộ nhớ" },
  lint_copy_gates: { roleId: "noi-dung", label: "Chạy cổng lint-copy" },
  content_submit_matrix: { roleId: "noi-dung", label: "Nộp ma trận nội dung" },

  // Giám Khảo Độc Lập (`reviewer`)
  post_submit_draft: { roleId: "reviewer", label: "Giám khảo chấm bài nháp" },

  // Chuyên Viên Đăng Bài (`dang-bai`)
  post_publish_draft: { roleId: "dang-bai", label: "Đăng bài lên trang đích" },

  // Bác Sĩ Meta Ads (`quang-cao`)
  ads_launch_for_post: { roleId: "quang-cao", label: "Dựng chiến dịch Meta Ads" },
  ads_status: { roleId: "quang-cao", label: "Kiểm tra chi tiêu Ads" },
  ads_pause: { roleId: "quang-cao", label: "Tạm dừng quảng cáo" },
  meta_ads_diagnose_csv: { roleId: "quang-cao", label: "Chẩn đoán báo cáo Meta Ads" },

  // Tổng Quản Điều Hành (`orchestrator`)
  brand_init_and_switch: { roleId: "orchestrator", label: "Khởi tạo & chuyển thương hiệu" },
  brand_auto_recon: { roleId: "orchestrator", label: "Khảo sát tự động thương hiệu" },
  brand_compile_context: { roleId: "orchestrator", label: "Biên dịch hồ sơ thương hiệu" },
  brand_setup_status: { roleId: "orchestrator", label: "Kiểm tra hồ sơ thương hiệu" },
  brand_setup_submit: { roleId: "orchestrator", label: "Nộp thiết lập thương hiệu" },
  autonomy_setup_submit: { roleId: "orchestrator", label: "Thiết lập quyền tự động ban đầu" },
  calc_unit_economics: { roleId: "orchestrator", label: "Tính toán biên lãi đơn vị" },
  cao_gatekeeper_and_lint: { roleId: "orchestrator", label: "Kiểm định cổng chặn & SSOT" },
  cao_run_autopilot_cycle: { roleId: "orchestrator", label: "Chạy chu kỳ điều phối" },
  owner_inbox_manage: { roleId: "orchestrator", label: "Cập nhật Hộp thư Chủ" },
  memory_queue_list: { roleId: "orchestrator", label: "Xem hàng chờ bộ nhớ" },
  memory_resolve: { roleId: "orchestrator", label: "Xử lý đề xuất bộ nhớ" },
  memory_undo: { roleId: "orchestrator", label: "Hoàn tác lần học gần nhất" },
  agent_run: { roleId: "orchestrator", label: "Điều phối chạy chuyên viên" },
  emergency_stop: { roleId: "orchestrator", label: "Dừng khẩn cấp" }
};

const VALID_ROLE_SET: ReadonlySet<string> = new Set<string>(REAL_ROLE_IDS);

export function describeToolActivity(tool: string): ToolActivitySpec {
  return TOOL_ACTIVITY_SPECS[tool] ?? { roleId: "orchestrator", label: "Gọi công cụ điều phối" };
}

export function resolveRobotIdForRole(roleId: RealRoleId): string {
  return getRosterByRoleId(roleId)?.robotId ?? "cao";
}

function sanitizeToolIdentifier(tool: string): string {
  return /^[a-zA-Z0-9_-]{1,64}$/.test(tool) ? tool : "unknown_tool";
}

/** Extracts only a short uppercase error code or Error class name — never raw user/page strings. */
export function toActivityErrorCode(err: unknown): string {
  if (err && typeof err === "object" && "name" in err && err.name === "ZodError") {
    return "ZOD_VALIDATION_ERROR";
  }
  const msg = err instanceof Error ? err.message : String(err);
  const code = /^([A-Z][A-Z0-9_]{2,60})\b/.exec(msg.trim())?.[1];
  if (code) return code;
  if (err instanceof Error && /^[A-Za-z][A-Za-z0-9_]{1,59}$/.test(err.name)) {
    return err.name;
  }
  return "TOOL_ERROR";
}

export async function appendAgentActivity(
  brandRoot: string,
  entry: AgentActivityEntry,
  maxBytes = ACTIVITY_LOG_MAX_BYTES
): Promise<void> {
  const filePath = path.join(brandRoot, ...ACTIVITY_LOG_REL.split("/"));
  await fs.mkdir(path.dirname(filePath), { recursive: true });

  const cleanEntry: AgentActivityEntry = {
    at: entry.at,
    phase: entry.phase,
    tool: sanitizeToolIdentifier(entry.tool),
    roleId: VALID_ROLE_SET.has(entry.roleId) ? entry.roleId : "orchestrator",
    label: entry.label,
    ...(typeof entry.ok === "boolean" ? { ok: entry.ok } : {}),
    ...(typeof entry.durationMs === "number" ? { durationMs: Math.max(0, Math.round(entry.durationMs)) } : {}),
    ...(typeof entry.errorCode === "string" && entry.errorCode ? { errorCode: entry.errorCode } : {})
  };

  const line = JSON.stringify(cleanEntry) + "\n";
  const lineBytes = Buffer.byteLength(line, "utf8");
  const currentSize = await fs
    .stat(filePath)
    .then((s) => s.size)
    .catch(() => 0);

  if (currentSize > 0 && currentSize + lineBytes > maxBytes) {
    await fs.rm(`${filePath}.1`, { force: true }).catch(() => undefined);
    await fs.rename(filePath, `${filePath}.1`).catch(() => undefined);
  }
  await fs.appendFile(filePath, line, "utf8");
}

/**
 * Wraps an MCP tool execution and logs start/end phases into the active brand's `campaigns/activity.jsonl`.
 * Logging is fault-isolated and never alters tool return values or thrown errors.
 */
export async function withAgentActivity<T>(
  resolveBrandRoot: () => Promise<string | null>,
  tool: string,
  run: () => Promise<T>
): Promise<T> {
  if (ACTIVITY_SILENT_TOOLS.has(tool)) {
    return run();
  }
  const spec = describeToolActivity(tool);
  const safeTool = sanitizeToolIdentifier(tool);
  const startedAt = Date.now();
  let brandRoot = await resolveBrandRoot().catch(() => null);

  const writePhase = async (
    partial: Omit<AgentActivityEntry, "tool" | "roleId" | "label">
  ): Promise<void> => {
    if (!brandRoot) {
      brandRoot = await resolveBrandRoot().catch(() => null);
    }
    if (!brandRoot) return;
    await appendAgentActivity(brandRoot, {
      ...partial,
      tool: safeTool,
      roleId: spec.roleId,
      label: spec.label
    }).catch(() => undefined);
  };

  await writePhase({ at: new Date(startedAt).toISOString(), phase: "start" });
  try {
    const result = await run();
    const isMcpErrorResult =
      Boolean(result) &&
      typeof result === "object" &&
      (result as { isError?: unknown }).isError === true;
    await writePhase({
      at: new Date().toISOString(),
      phase: "end",
      ok: !isMcpErrorResult,
      durationMs: Date.now() - startedAt,
      ...(isMcpErrorResult ? { errorCode: "INVALID_TOOL_INPUT" } : {})
    });
    return result;
  } catch (err) {
    await writePhase({
      at: new Date().toISOString(),
      phase: "end",
      ok: false,
      durationMs: Date.now() - startedAt,
      errorCode: toActivityErrorCode(err)
    });
    throw err;
  }
}

/**
 * Reads complete JSONL entries appended after `offset` bytes.
 * Automatically resets to byte 0 if the file shrank due to rotation.
 */
export async function readAgentActivitySince(
  filePath: string,
  offset: number
): Promise<{ entries: AgentActivityEntry[]; nextOffset: number }> {
  let handle: fs.FileHandle;
  try {
    handle = await fs.open(filePath, "r");
  } catch {
    return { entries: [], nextOffset: 0 };
  }
  try {
    const { size } = await handle.stat();
    const start = size < offset ? 0 : offset;
    if (size === start) {
      return { entries: [], nextOffset: start };
    }
    const buf = Buffer.alloc(size - start);
    await handle.read(buf, 0, buf.length, start);
    const text = buf.toString("utf8");
    const lastNewline = text.lastIndexOf("\n");
    if (lastNewline < 0) {
      return { entries: [], nextOffset: start };
    }
    const complete = text.slice(0, lastNewline);
    const entries: AgentActivityEntry[] = [];
    for (const line of complete.split("\n")) {
      if (!line.trim()) continue;
      try {
        const parsed = JSON.parse(line) as Partial<AgentActivityEntry>;
        if (
          parsed &&
          typeof parsed.tool === "string" &&
          typeof parsed.roleId === "string" &&
          VALID_ROLE_SET.has(parsed.roleId) &&
          (parsed.phase === "start" || parsed.phase === "end")
        ) {
          entries.push(parsed as AgentActivityEntry);
        }
      } catch {
        // Ignore malformed line
      }
    }
    return { entries, nextOffset: start + Buffer.byteLength(complete, "utf8") + 1 };
  } finally {
    await handle.close();
  }
}

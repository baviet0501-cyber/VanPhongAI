import { spawn } from "node:child_process";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getActiveBrand, getBrandPaths } from "../brain/vault.js";
import {
  inspectBrandProductNameWarnings,
  inspectUnconfirmedEconomicAssumptions
} from "./brand-compiler.js";
import { readBrandAutonomy } from "../autopilot/brand-autonomy.js";
import { readBrandCompetitors, MIN_HEALTHY_COMPETITOR_TARGETS } from "../brain/competitors-registry.js";
import { checkNewsBriefDue } from "../brain/news-briefs.js";
import { redactVpChayLogSecrets } from "../autopilot/vp-chay-run-tracker.js";
import {
  AGENT_REGISTRY_SPECS,
  type AgentScheduleState,
  type SpecialistAgentId
} from "../agents/agent-workspace.js";
import {
  normalizePublishTargetType,
  readBrandConnections,
  readGlobalConnections,
  validateTargetUrlMatchesType
} from "../office-server/connections-manager.js";
import {
  resolveClaudeCliExecutable,
  runClaudeCliSelfTest,
  spawnClaudeCliRunner,
  type ClaudeCliRunRequest,
  type ClaudeCliRunResult,
  type ClaudeCliRunner
} from "../llm/claude-cli-provider.js";
import {
  MIN_CLAUDE_CLI_AGENTS_FILE_VERSION,
  SUBAGENT_ROLE_IDS,
  checkClaudeCliAgentsSupport,
  inspectAttachedRoleSkills,
  readAgentRuntime
} from "../agents/agent-runtime-config.js";
import {
  EXTRA_SKILL_FILES_WARNING_VI,
  readSkillCatalog
} from "../agents/skill-catalog.js";
import { checkCodexCliStatus } from "../llm/codex-cli-provider.js";
import {
  isLoopbackHost,
  readViewerAuthFile,
  readViewerConfig
} from "../viewer-server/viewer-config.js";

export type DoctorCheckSeverity = "ĐẠT" | "LỖI" | "CẢNH BÁO" | "THÔNG TIN" | "BỎ QUA";

export interface DoctorCheckRow {
  id: string;
  label: string;
  status: DoctorCheckSeverity;
  detail: string;
  fix: string;
}

export interface VpDoctorReport {
  checkedAt: string;
  activeBrand: string | null;
  hasErrors: boolean;
  errorCount: number;
  warningCount: number;
  rows: DoctorCheckRow[];
  formattedTable: string;
}

export interface RunVpDoctorOptions {
  rootDir?: string;
  skipClaude?: boolean;
  nodeVersion?: string;
  timezoneOffsetMinutes?: number;
  now?: Date;
  fetchFn?: typeof fetch;
  claudeRunner?: ClaudeCliRunner;
  metaGraphBaseUrl?: string;
  telegramApiBaseUrl?: string;
  claudeVersionOverride?: string;
  userClaudeDir?: string;
  codexStatusRunner?: (req: {
    command: string;
    args: string[];
    env: NodeJS.ProcessEnv;
    timeoutMs: number;
  }) => Promise<{ exitCode: number; stdout: string; stderr: string }>;
  viewerEnabled?: boolean;
  viewerHost?: string;
  officeHost?: string;
}

function scrubSecrets(text: string, knownSecrets: Array<string | undefined | null>): string {
  let out = redactVpChayLogSecrets(text);
  for (const raw of knownSecrets) {
    const s = (raw ?? "").trim();
    if (s.length >= 6) {
      out = out.split(s).join("[REDACTED]");
    }
  }
  return out;
}

function formatUtcOffsetLabel(offsetMinutes: number): string {
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMinutes);
  const hh = String(Math.floor(abs / 60)).padStart(2, "0");
  const mm = String(abs % 60).padStart(2, "0");
  return `UTC${sign}${hh}:${mm}`;
}

async function defaultSpawnClaudeRunner(req: ClaudeCliRunRequest): Promise<ClaudeCliRunResult> {
  return spawnClaudeCliRunner(req);
}

async function probeClaudeVersionString(params: {
  executablePath: string;
  cwd: string;
  runner?: ClaudeCliRunner;
  versionOverride?: string;
}): Promise<string> {
  if (params.versionOverride !== undefined) {
    return params.versionOverride.trim();
  }
  const runFn = params.runner ?? defaultSpawnClaudeRunner;
  try {
    const res = await runFn({
      command: params.executablePath,
      args: ["--version"],
      stdinPrompt: "",
      timeoutMs: 10_000,
      cwd: params.cwd
    });
    const firstLine = (res.stdout || res.stderr || "").trim().split(/\r?\n/)[0]?.trim() ?? "";
    if (res.exitCode === 0 && firstLine && !firstLine.startsWith("{")) {
      return firstLine.slice(0, 80);
    }
    return "";
  } catch {
    return "";
  }
}

async function runLiveWebSearchProbe(params: {
  executablePath: string;
  model?: string;
  cwd: string;
  runner?: ClaudeCliRunner;
}): Promise<{ ok: boolean; detail: string }> {
  const emptyMcpPath = path.join(
    os.tmpdir(),
    `vp-doctor-ws-mcp-${process.pid}-${Date.now()}.json`
  );
  await fs.writeFile(emptyMcpPath, '{"mcpServers":{}}', "utf8");

  const args = [
    "-p",
    "--output-format",
    "json",
    "--tools",
    "WebSearch",
    "--allowedTools",
    "WebSearch",
    "--strict-mcp-config",
    "--mcp-config",
    emptyMcpPath,
    "--permission-prompts",
    "none",
    "--no-session-persistence"
  ];
  if (params.model && params.model.trim()) {
    args.push("--model", params.model.trim());
  }

  const runFn = params.runner ?? defaultSpawnClaudeRunner;
  try {
    const res = await runFn({
      command: params.executablePath,
      args,
      stdinPrompt:
        "Gọi trực tiếp công cụ WebSearch để tìm trang chủ who.int và trả 1 dòng tiêu đề kết quả.",
      timeoutMs: 45_000,
      cwd: params.cwd
    });
    if (res.timedOut) {
      return { ok: false, detail: "Quá thời gian chờ (45s) khi kiểm thử WebSearch." };
    }
    const raw = (res.stdout || res.stderr || "").trim();
    if (res.exitCode !== 0) {
      return { ok: false, detail: `claude -p --tools WebSearch thoát mã ${res.exitCode}: ${raw.slice(0, 200)}` };
    }
    try {
      const parsed = JSON.parse(res.stdout) as {
        is_error?: boolean;
        result?: string;
        permission_denials?: unknown[];
        usage?: { server_tool_use?: { web_search_requests?: number } };
      };
      if (parsed.is_error) {
        return { ok: false, detail: `WebSearch trả lỗi: ${String(parsed.result ?? "").slice(0, 200)}` };
      }
      if (Array.isArray(parsed.permission_denials) && parsed.permission_denials.length > 0) {
        return { ok: false, detail: "WebSearch bị từ chối quyền (permission_denials > 0)." };
      }
      const wsRequests = Number(parsed.usage?.server_tool_use?.web_search_requests ?? 0);
      const resultText = String(parsed.result ?? "").trim();
      if (
        wsRequests === 0 &&
        /(not available|only available in the us|cannot search|không khả dụng|không thể tìm)/i.test(
          resultText
        )
      ) {
        return { ok: false, detail: `WebSearch bị giới hạn gói/khu vực: ${resultText.slice(0, 180)}` };
      }
      if (!resultText && wsRequests === 0) {
        return { ok: false, detail: "WebSearch trả kết quả rỗng (0 lượt web_search_requests)." };
      }
      return {
        ok: true,
        detail: `WebSearch hoạt động tốt (${wsRequests > 0 ? `${wsRequests} lượt tìm kiếm thật` : "phản hồi hợp lệ"}).`
      };
    } catch {
      return {
        ok: Boolean(raw.length > 0),
        detail: raw.length > 0 ? "WebSearch phản hồi thành công." : "Đầu ra WebSearch rỗng."
      };
    }
  } catch (err) {
    return {
      ok: false,
      detail: err instanceof Error ? err.message : String(err)
    };
  } finally {
    await fs.rm(emptyMcpPath, { force: true }).catch(() => undefined);
  }
}

export function formatVpDoctorTable(rows: DoctorCheckRow[], activeBrand: string | null): string {
  const lines: string[] = [
    `=== KIỂM TRA SẴN SÀNG HỆ THỐNG (vp doctor) — Brand: ${activeBrand ?? "(chưa chọn)"} ===`,
    ""
  ];
  for (const r of rows) {
    const padStatus = `[${r.status}]`.padEnd(12, " ");
    lines.push(`${padStatus} ${r.label}: ${r.detail}`);
    if (r.fix && (r.status === "LỖI" || r.status === "CẢNH BÁO")) {
      lines.push(`             ↳ Cách sửa: ${r.fix}`);
    }
  }
  const errCount = rows.filter((r) => r.status === "LỖI").length;
  const warnCount = rows.filter((r) => r.status === "CẢNH BÁO").length;
  lines.push("");
  lines.push(
    `Tổng kết: ${errCount} LỖI · ${warnCount} CẢNH BÁO · Kết luận: ${
      errCount === 0 ? "ĐẠT ĐIỀU KIỆN CHẠY" : "CHƯA ĐẠT — CẦN SỬA CÁC MỤC LỖI TRƯỚC KHI CHẠY"
    }`
  );
  return lines.join("\n");
}

/**
 * Pure read-only preflight doctor (`npm run vp -- doctor [--skip-claude]`):
 * Evaluates all 9 mandatory VPS readiness checks without mutating `workspace/`.
 */
export async function runVpDoctor(opts?: RunVpDoctorOptions): Promise<VpDoctorReport> {
  const rootDir = path.resolve(opts?.rootDir ?? process.cwd());
  const now = opts?.now ?? new Date();
  const fetchFn = opts?.fetchFn ?? globalThis.fetch;
  const nodeVer = opts?.nodeVersion ?? process.version;
  const utcOffsetMin =
    opts?.timezoneOffsetMinutes !== undefined
      ? opts.timezoneOffsetMinutes
      : -now.getTimezoneOffset();

  const globalCfg = await readGlobalConnections(rootDir);
  let activeBrand: string | null = null;
  try {
    activeBrand = await getActiveBrand(rootDir);
  } catch {
    activeBrand = null;
  }

  const brandCfg = activeBrand ? await readBrandConnections(rootDir, activeBrand) : null;
  const sessionTokenRaw = await fs
    .readFile(path.join(rootDir, "workspace", ".office-session.token"), "utf8")
    .catch(() => null);

  const secretsToScrub = [
    brandCfg?.metaAdsReadOnly.accessToken,
    globalCfg.telegram.botToken,
    globalCfg.nineRouter.apiKey,
    globalCfg.all1Browser.apiKey,
    sessionTokenRaw?.trim()
  ];

  const rows: DoctorCheckRow[] = [];

  // --------------------------------------------------------------------------
  // 1. Node >= 22.12.0 & `.mcp.json` exists with ONLY `vanphongai-mcp`
  // --------------------------------------------------------------------------
  const [nodeMajorRaw = "0", nodeMinorRaw = "0"] = nodeVer
    .replace(/^v/i, "")
    .split("-")[0]!
    .split(".");
  const nodeMajor = Number(nodeMajorRaw);
  const nodeMinor = Number(nodeMinorRaw);
  const nodeVersionOk =
    Number.isFinite(nodeMajor) &&
    Number.isFinite(nodeMinor) &&
    (nodeMajor > 22 || (nodeMajor === 22 && nodeMinor >= 12));
  let mcpCheckOk = false;
  let mcpDetail = "";
  const mcpPath = path.join(rootDir, ".mcp.json");
  try {
    const rawMcp = await fs.readFile(mcpPath, "utf8");
    const parsedMcp = JSON.parse(rawMcp) as { mcpServers?: Record<string, unknown> };
    const serverNames = Object.keys(parsedMcp.mcpServers ?? {});
    if (serverNames.length === 1 && serverNames[0] === "vanphongai-mcp") {
      mcpCheckOk = true;
      mcpDetail = ".mcp.json hợp lệ (chỉ có vanphongai-mcp)";
    } else {
      mcpDetail = `.mcp.json khai báo danh sách MCP không đúng chuẩn: [${serverNames.join(", ")}]`;
    }
  } catch {
    mcpDetail = "Thiếu hoặc hỏng file .mcp.json ở thư mục gốc repo";
  }

  if (nodeVersionOk && mcpCheckOk) {
    rows.push({
      id: "1_NODE_AND_MCP",
      label: "1. Node.js & .mcp.json",
      status: "ĐẠT",
      detail: `Node ${nodeVer} (>= 22.12.0); ${mcpDetail}.`,
      fix: ""
    });
  } else {
    const fixes: string[] = [];
    if (!nodeVersionOk) {
      fixes.push("Cài Node.js LTS >= 22.12.0 (winget install -e --id OpenJS.NodeJS.LTS)");
    }
    if (!mcpCheckOk) {
      fixes.push("Chạy: npm run vp -- setup --khong-hoi (tự tạo .mcp.json chỉ giữ duy nhất vanphongai-mcp)");
    }
    rows.push({
      id: "1_NODE_AND_MCP",
      label: "1. Node.js & .mcp.json",
      status: "LỖI",
      detail: `Node ${nodeVer}; ${mcpDetail}.`,
      fix: fixes.join(" | ")
    });
  }

  // --------------------------------------------------------------------------
  // 2. Claude CLI (`claude-selftest`) + `--version` + 1 live `WebSearch` probe
  // --------------------------------------------------------------------------
  if (opts?.skipClaude) {
    const resolvedOnly = resolveClaudeCliExecutable({
      claudeCliPath: globalCfg.claudeCliPath,
      legacyCommand: globalCfg.claudeCli.command
    });
    rows.push({
      id: "2_CLAUDE_AND_WEBSEARCH",
      label: "2. Claude CLI & WebSearch",
      status: "BỎ QUA",
      detail: resolvedOnly.found
        ? `Đã bỏ qua kiểm tra Claude CLI và WebSearch theo cờ --skip-claude (đường dẫn dự kiến: ${resolvedOnly.executablePath}).`
        : "Đã bỏ qua kiểm tra Claude CLI và WebSearch theo cờ --skip-claude.",
      fix: ""
    });
  } else {
    const selfTest = await runClaudeCliSelfTest({
      rootDir,
      runner: opts?.claudeRunner,
      timeoutMs: 30_000
    });
    const versionText = await probeClaudeVersionString({
      executablePath: selfTest.executablePath,
      cwd: rootDir,
      runner: opts?.claudeRunner,
      versionOverride: opts?.claudeVersionOverride
    });
    const versionSuffix = versionText ? `, --version: ${versionText}` : "";
    if (!selfTest.ok) {
      rows.push({
        id: "2_CLAUDE_AND_WEBSEARCH",
        label: "2. Claude CLI & WebSearch",
        status: "LỖI",
        detail: `${selfTest.errorCode ?? "CLAUDE_ERROR"} (${selfTest.executablePath}${versionSuffix}): ${selfTest.message}`,
        fix: "Cài đặt Claude Code (claude.exe / npm), mở 'claude' rồi gõ '/login' bằng tài khoản gói Max."
      });
    } else {
      const wsProbe = await runLiveWebSearchProbe({
        executablePath: selfTest.executablePath,
        model: globalCfg.claudeCli.model,
        cwd: rootDir,
        runner: opts?.claudeRunner
      });
      if (!wsProbe.ok) {
        rows.push({
          id: "2_CLAUDE_AND_WEBSEARCH",
          label: "2. Claude CLI & WebSearch",
          status: "LỖI",
          detail: `Claude đã đăng nhập (${selfTest.executablePath}${versionSuffix}) nhưng WebSearch lỗi: ${wsProbe.detail}`,
          fix: "Kiểm tra gói Max / khu vực IP của VPS. Không tự chuyển sang công cụ khác; báo chủ dự án quyết định dịch vụ tìm kiếm thay thế nếu bị chặn khu vực."
        });
      } else {
        rows.push({
          id: "2_CLAUDE_AND_WEBSEARCH",
          label: "2. Claude CLI & WebSearch",
          status: "ĐẠT",
          detail: `Đã đăng nhập (${selfTest.executablePath}${versionSuffix}); ${wsProbe.detail}`,
          fix: ""
        });
      }
    }
  }

  // --------------------------------------------------------------------------
  // 3. System Timezone (`UTC+07:00`)
  // --------------------------------------------------------------------------
  const tzLabel = formatUtcOffsetLabel(utcOffsetMin);
  if (utcOffsetMin === 420) {
    rows.push({
      id: "3_TIMEZONE",
      label: "3. Múi giờ hệ thống",
      status: "ĐẠT",
      detail: `${tzLabel} (chuẩn Bangkok, Hanoi, Jakarta).`,
      fix: ""
    });
  } else {
    rows.push({
      id: "3_TIMEZONE",
      label: "3. Múi giờ hệ thống",
      status: "CẢNH BÁO",
      detail: `Máy đang ở múi giờ ${tzLabel} (khác UTC+07:00) — giờ chạy lịch và trần ngày tính theo giờ máy.`,
      fix: 'Chạy PowerShell: Set-TimeZone -Id "SE Asia Standard Time"'
    });
  }

  // --------------------------------------------------------------------------
  // 4. Active Brand: `ssot/`, `autonomy.json`, `competitors.json`, daily news brief
  // --------------------------------------------------------------------------
  if (!activeBrand) {
    rows.push({
      id: "4_BRAND_SSOT_AUTONOMY",
      label: "4. Hồ sơ Brand (ssot/ & autonomy.json)",
      status: "LỖI",
      detail: "Chưa có thương hiệu nào đang mở trong workspace/brands/active.json.",
      fix: "Mở 'claude' rồi gõ '/vp-setup' (hoặc tạo brand trên giao diện http://127.0.0.1:4173)."
    });
  } else {
    const paths = getBrandPaths(rootDir, activeBrand);
    const [ssotFiles, autonomyState, compState, newsDue, productWarnings, econAssumptions] =
      await Promise.all([
        fs
          .readdir(paths.ssotDir)
          .then((list) => list.filter((f) => f.endsWith(".md")))
          .catch(() => [] as string[]),
        readBrandAutonomy(paths.brandRoot),
        readBrandCompetitors(rootDir, activeBrand),
        checkNewsBriefDue(rootDir, activeBrand, now),
        inspectBrandProductNameWarnings(paths.brandRoot),
        inspectUnconfirmedEconomicAssumptions(paths.brandRoot)
      ]);

    const missingParts: string[] = [];
    if (ssotFiles.length === 0) missingParts.push("thiếu file trong ssot/");
    if (!autonomyState.exists) missingParts.push("thiếu autonomy.json");

    if (missingParts.length > 0) {
      rows.push({
        id: "4_BRAND_SSOT_AUTONOMY",
        label: "4. Hồ sơ Brand (ssot/ & autonomy.json)",
        status: "LỖI",
        detail: `Brand "${activeBrand}": ${missingParts.join(", ")}.`,
        fix: "Mở 'claude' trong thư mục repo và gõ '/vp-setup' để thiết lập Brand Bible và chốt quyền tự động."
      });
    } else if (productWarnings.length > 0) {
      rows.push({
        id: "4_BRAND_SSOT_AUTONOMY",
        label: "4. Hồ sơ Brand (ssot/ & autonomy.json)",
        status: "CẢNH BÁO",
        detail: `Brand "${activeBrand}" có ${ssotFiles.length} file SSOT & autonomy.json, nhưng phát hiện cảnh báo tên sản phẩm: ${productWarnings.join(" | ")}`,
        fix: "Sửa tên sản phẩm đầy đủ trong ssot/02-products-pricing-margins.md rồi chạy: npm run vp -- compile"
      });
    } else {
      rows.push({
        id: "4_BRAND_SSOT_AUTONOMY",
        label: "4. Hồ sơ Brand (ssot/ & autonomy.json)",
        status: "ĐẠT",
        detail: `Brand "${activeBrand}" có ${ssotFiles.length} file SSOT và đã có autonomy.json.`,
        fix: ""
      });
    }

    // 4b. Competitors count (< 3 -> CẢNH BÁO "sẽ tự tìm ở lần chạy tới")
    const validCompCount = compState.data.targets.length;
    if (!compState.exists || validCompCount < MIN_HEALTHY_COMPETITOR_TARGETS) {
      rows.push({
        id: "4B_COMPETITORS",
        label: "4b. Danh sách đối thủ (competitors.json)",
        status: "CẢNH BÁO",
        detail: `Hiện có ${validCompCount}/5 đối thủ hợp lệ (< ${MIN_HEALTHY_COMPETITOR_TARGETS}) — sẽ tự tìm ở lần chạy tới.`,
        fix: "Không cần nhập tay: subagent doi-thu sẽ tự tìm ở lượt chạy /vp-chay kế tiếp."
      });
    } else {
      rows.push({
        id: "4B_COMPETITORS",
        label: "4b. Danh sách đối thủ (competitors.json)",
        status: "ĐẠT",
        detail: `Đang theo dõi ${validCompCount}/5 đối thủ (cập nhật gần nhất: ${compState.data.lastDiscoveryAt ?? "rõ"}).`,
        fix: ""
      });
    }

    // 4c. Today's news brief -> informational only
    rows.push({
      id: "4C_NEWS_BRIEF",
      label: "4c. Bản tin ngành hôm nay",
      status: "THÔNG TIN",
      detail: newsDue.due
        ? `Chưa có bản tin ngày ${newsDue.dateYmd} (UTC+07:00) — subagent tin-tuc sẽ tự lấy khi chạy /vp-chay.`
        : `Đã có bản tin ngày ${newsDue.dateYmd} (${newsDue.briefPath}).`,
      fix: ""
    });

    if (econAssumptions.count > 0 && econAssumptions.summaryVi) {
      rows.push({
        id: "4D_ECONOMIC_ASSUMPTIONS",
        label: "4d. Số liệu kinh tế SSOT 02",
        status: "CẢNH BÁO",
        detail: `Brand "${activeBrand}" ${econAssumptions.summaryVi}.`,
        fix: "Xác nhận lại số thật với Chủ và cập nhật nhãn [DU_KIEN] trong ssot/02-products-pricing-margins.md / brand_context.json."
      });
    }
  }

  // --------------------------------------------------------------------------
  // 5. All1 Browser endpoint & bound profile (`browserType = chrome` & `health = live`)
  // --------------------------------------------------------------------------
  try {
    const res = await fetchFn(globalCfg.all1Browser.endpointUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(globalCfg.all1Browser.apiKey
          ? { Authorization: `Bearer ${globalCfg.all1Browser.apiKey}` }
          : {})
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "all1_list_profiles", arguments: {} }
      })
    });
    if (!res.ok) {
      rows.push({
        id: "5_ALL1_BROWSER",
        label: "5. All1 Browser & Profile Chrome",
        status: "LỖI",
        detail: `All1 Browser tại ${globalCfg.all1Browser.endpointUrl} trả HTTP ${res.status}.`,
        fix: "Mở ứng dụng All1 Browser trên VPS và kiểm tra lại URL / Bearer Key trong mục 🔌 Kết Nối."
      });
    } else {
      const rpc = (await res.json()) as {
        result?: {
          structuredContent?: { profiles?: Array<Record<string, unknown>> };
          content?: Array<{ text?: string }>;
        };
      };
      const rawProfiles =
        rpc.result?.structuredContent?.profiles ??
        (rpc.result?.content?.[0]?.text
          ? ((JSON.parse(rpc.result.content[0].text) as { profiles?: Array<Record<string, unknown>> })
              .profiles ?? [])
          : []);

      const boundId = (brandCfg?.browserProfileId ?? "").trim();
      if (!boundId) {
        rows.push({
          id: "5_ALL1_BROWSER",
          label: "5. All1 Browser & Profile Chrome",
          status: "LỖI",
          detail: `All1 Browser kết nối được (${rawProfiles.length} profile), nhưng brand chưa gắn browserProfileId.`,
          fix: "Mở http://127.0.0.1:4173 -> 🔌 Kết Nối -> chọn Profile Chrome live của Fanpage."
        });
      } else {
        const matched = rawProfiles.find((p) => String(p.id ?? "").trim() === boundId);
        const bType = String(matched?.browserType ?? "").trim().toLowerCase();
        const health = String(matched?.health ?? "").trim().toLowerCase();
        if (!matched) {
          rows.push({
            id: "5_ALL1_BROWSER",
            label: "5. All1 Browser & Profile Chrome",
            status: "LỖI",
            detail: `Không tìm thấy profile "${boundId}" trên All1 Browser.`,
            fix: "Mở lại đúng profile trên All1 Browser hoặc chọn lại profile trong mục 🔌 Kết Nối."
          });
        } else if (bType !== "chrome" || health !== "live") {
          rows.push({
            id: "5_ALL1_BROWSER",
            label: "5. All1 Browser & Profile Chrome",
            status: "LỖI",
            detail: `Profile "${boundId}" có browserType="${bType || "unknown"}", health="${health || "unknown"}" (yêu cầu chrome + live).`,
            fix: "Đổi sang profile nhân Chrome và mở sẵn cửa sổ ở trạng thái live trên All1 Browser."
          });
        } else {
          const targetType = normalizePublishTargetType(brandCfg?.targetType);
          const targetUrlRaw = (brandCfg?.targetPageUrl ?? "").trim();
          const urlShapeCheck = targetUrlRaw
            ? validateTargetUrlMatchesType(targetUrlRaw, targetType)
            : { valid: true };
          if (!urlShapeCheck.valid) {
            rows.push({
              id: "5_ALL1_BROWSER",
              label: "5. All1 Browser & Profile Chrome",
              status: "LỖI",
              detail: `Profile "${boundId}" là chrome + live, nhưng URL trang đích không khớp loại đích (${targetType}): ${urlShapeCheck.reason}`,
              fix: "Mở http://127.0.0.1:4173 -> 🔌 Kết Nối -> chỉnh lại Link Trang Đích hoặc Loại trang đích (page / profile / group)."
            });
          } else {
            rows.push({
              id: "5_ALL1_BROWSER",
              label: "5. All1 Browser & Profile Chrome",
              status: "ĐẠT",
              detail: `All1 phản hồi tốt; profile "${boundId}" là browserType=chrome, health=live (targetType=${targetType}).`,
              fix: ""
            });
          }
        }
      }
    }
  } catch (err) {
    rows.push({
      id: "5_ALL1_BROWSER",
      label: "5. All1 Browser & Profile Chrome",
      status: "LỖI",
      detail: `Không kết nối được All1 Browser tại ${globalCfg.all1Browser.endpointUrl} (${err instanceof Error ? err.message : String(err)}).`,
      fix: "Khởi động All1 Browser trên VPS và kiểm tra cổng MCP 47860."
    });
  }

  // --------------------------------------------------------------------------
  // 6. Meta Marketing API (if brand enabled autoAds OR configured Ads credentials)
  // --------------------------------------------------------------------------
  const brandPathsForAut = activeBrand ? getBrandPaths(rootDir, activeBrand) : null;
  const autState = brandPathsForAut ? await readBrandAutonomy(brandPathsForAut.brandRoot) : null;
  const autoAdsEnabled = Boolean(autState?.autonomy.autoAds.enabled);
  const rawAcctId = (brandCfg?.metaAdsReadOnly.adAccountId ?? "").trim();
  const rawMetaToken = (brandCfg?.metaAdsReadOnly.accessToken ?? "").trim();
  const hasAdsConfig = Boolean(rawAcctId || rawMetaToken);

  if (!autoAdsEnabled && !hasAdsConfig) {
    rows.push({
      id: "6_META_ADS",
      label: "6. Meta Marketing API",
      status: "THÔNG TIN",
      detail: "Brand chưa bật autoAds và chưa khai báo tài khoản quảng cáo (bỏ qua kiểm tra Meta).",
      fix: ""
    });
  } else if (!rawAcctId || !rawMetaToken) {
    rows.push({
      id: "6_META_ADS",
      label: "6. Meta Marketing API",
      status: "LỖI",
      detail: "Đã bật autoAds hoặc khai báo dở dang nhưng thiếu Ad Account ID hoặc Meta Access Token.",
      fix: "Nhập đủ Ad Account ID (act_...) và System User Access Token trong mục 🔌 Kết Nối."
    });
  } else {
    const graphBase = (opts?.metaGraphBaseUrl ?? "https://graph.facebook.com").replace(/\/+$/, "");
    const ver = globalCfg.metaMarketingApiVersion || "v25.0";
    const cleanAct = rawAcctId.replace(/^act_/i, "");
    try {
      const authHeaders = { Authorization: `Bearer ${rawMetaToken}` };
      const [meRes, actRes] = await Promise.all([
        fetchFn(`${graphBase}/${ver}/me?fields=id`, { headers: authHeaders }),
        fetchFn(`${graphBase}/${ver}/act_${cleanAct}?fields=currency`, { headers: authHeaders })
      ]);
      const meJson = (await meRes.json().catch(() => ({}))) as {
        id?: string;
        error?: { message?: string };
      };
      const actJson = (await actRes.json().catch(() => ({}))) as {
        currency?: string;
        error?: { message?: string };
      };

      if (!meRes.ok || !meJson.id) {
        rows.push({
          id: "6_META_ADS",
          label: "6. Meta Marketing API",
          status: "LỖI",
          detail: `GET /${ver}/me?fields=id thất bại (HTTP ${meRes.status}: ${meJson.error?.message ?? "token không hợp lệ"}).`,
          fix: "Tạo lại Meta System User Access Token có quyền ads_management, ads_read và cập nhật trong 🔌 Kết Nối."
        });
      } else if (!actRes.ok || !actJson.currency) {
        rows.push({
          id: "6_META_ADS",
          label: "6. Meta Marketing API",
          status: "LỖI",
          detail: `Không đọc được currency của tài khoản act_${cleanAct} (HTTP ${actRes.status}: ${actJson.error?.message ?? "thiếu quyền tài khoản"}).`,
          fix: `Cấp quyền quản trị tài khoản quảng cáo act_${cleanAct} cho System User trong Business Manager.`
        });
      } else {
        rows.push({
          id: "6_META_ADS",
          label: "6. Meta Marketing API",
          status: "ĐẠT",
          detail: `Kết nối ${ver} thành công (me.id=${meJson.id}, tài khoản act_${cleanAct}, currency=${actJson.currency}).`,
          fix: ""
        });
      }
    } catch (err) {
      rows.push({
        id: "6_META_ADS",
        label: "6. Meta Marketing API",
        status: "LỖI",
        detail: `Lỗi mạng khi gọi Meta Marketing API ${ver}: ${err instanceof Error ? err.message : String(err)}`,
        fix: "Kiểm tra kết nối mạng ra graph.facebook.com trên VPS."
      });
    }
  }

  // --------------------------------------------------------------------------
  // 7. Telegram Bot (`getMe` & non-empty `ownerChatId` — QĐ3-a severity levels)
  // --------------------------------------------------------------------------
  const tgToken = globalCfg.telegram.botToken.trim();
  const tgChatId = globalCfg.telegram.ownerChatId.trim();
  const autoPublishEnabled = Boolean(autState?.exists && autState.autonomy.autoPublish.enabled);
  const anyAutoPermissionEnabled = autoPublishEnabled || autoAdsEnabled;
  if (!globalCfg.telegram.enabled || !tgToken || !tgChatId) {
    const missingReason = !globalCfg.telegram.enabled
      ? "Telegram đang tắt (enabled=false)"
      : !tgChatId
        ? "Thiếu ownerChatId"
        : "Thiếu botToken";
    const bypass = globalCfg.telegramBypassConfirmation;
    if (!anyAutoPermissionEnabled) {
      rows.push({
        id: "7_TELEGRAM",
        label: "7. Telegram Bot & Owner Chat ID",
        status: "THÔNG TIN",
        detail: `${missingReason}; cả autoPublish và autoAds đều đang tắt nên Chủ điều hành trực tiếp trên Web UI.`,
        fix: ""
      });
    } else if (bypass?.accepted) {
      rows.push({
        id: "7_TELEGRAM",
        label: "7. Telegram Bot & Owner Chat ID",
        status: "CẢNH BÁO",
        detail: `${missingReason} khi quyền tự động đang bật; Chủ đã xác nhận bỏ qua Telegram (${bypass.acceptedBy} lúc ${bypass.acceptedAt}) — cảnh báo và tổng kết chỉ hiện trên Web UI.`,
        fix: "Nếu muốn nhận cảnh báo từ xa sau này, bật Telegram trong mục 🔌 Kết Nối trên Web UI."
      });
    } else {
      rows.push({
        id: "7_TELEGRAM",
        label: "7. Telegram Bot & Owner Chat ID",
        status: "LỖI",
        detail: `${missingReason} trong khi autoPublish hoặc autoAds đang bật và chưa có xác nhận bỏ qua.`,
        fix: "Bật Telegram trong mục 🔌 Kết Nối, hoặc đặt lịch kèm cờ -ChapNhanKhongTelegram (hoặc tích xác nhận không dùng Telegram trong 🔌 Kết Nối trên Web UI)."
      });
    }
  } else {
    const tgBase = (opts?.telegramApiBaseUrl ?? "https://api.telegram.org").replace(/\/+$/, "");
    try {
      const tgRes = await fetchFn(`${tgBase}/bot${tgToken}/getMe`);
      const tgJson = (await tgRes.json().catch(() => ({}))) as {
        ok?: boolean;
        result?: { username?: string; id?: number };
        description?: string;
      };
      if (!tgRes.ok || !tgJson.ok) {
        rows.push({
          id: "7_TELEGRAM",
          label: "7. Telegram Bot & Owner Chat ID",
          status: "LỖI",
          detail: `Telegram getMe thất bại (HTTP ${tgRes.status}: ${tgJson.description ?? "token không hợp lệ"}).`,
          fix: "Kiểm tra lại Bot Token từ @BotFather trong mục 🔌 Kết Nối."
        });
      } else {
        rows.push({
          id: "7_TELEGRAM",
          label: "7. Telegram Bot & Owner Chat ID",
          status: "ĐẠT",
          detail: `Bot @${tgJson.result?.username ?? "ok"} hoạt động tốt; ownerChatId="${tgChatId}".`,
          fix: ""
        });
      }
    } catch (err) {
      rows.push({
        id: "7_TELEGRAM",
        label: "7. Telegram Bot & Owner Chat ID",
        status: "LỖI",
        detail: `Không gọi được Telegram getMe: ${err instanceof Error ? err.message : String(err)}`,
        fix: "Kiểm tra kết nối mạng tới api.telegram.org trên VPS."
      });
    }
  }

  // --------------------------------------------------------------------------
  // 8. Legacy specialist agent schedules enabled while `llmProvider = CLAUDE_CODE`
  // --------------------------------------------------------------------------
  if (activeBrand && globalCfg.llmProvider === "CLAUDE_CODE") {
    const paths = getBrandPaths(rootDir, activeBrand);
    const agentIds = Object.keys(AGENT_REGISTRY_SPECS) as SpecialistAgentId[];
    const enabledLegacy: string[] = [];
    await Promise.all(
      agentIds.map(async (agentId) => {
        try {
          const raw = await fs.readFile(
            path.join(paths.brandRoot, "agents", agentId, "schedule.json"),
            "utf8"
          );
          const sched = JSON.parse(raw) as AgentScheduleState;
          if (sched.enabled && sched.mode !== "MANUAL_ONLY") {
            enabledLegacy.push(agentId);
          }
        } catch {
          // Not scheduled
        }
      })
    );
    enabledLegacy.sort();
    if (enabledLegacy.length > 0) {
      rows.push({
        id: "8_LEGACY_SCHEDULES",
        label: "8. Lịch riêng của Agent cũ",
        status: "CẢNH BÁO",
        detail: `Đang dùng CLAUDE_CODE nhưng có ${enabledLegacy.length} agent cũ đang bật lịch riêng: ${enabledLegacy.join(", ")}.`,
        fix: "Tắt lịch riêng của các agent cũ trong tab Nhân Sự -> 4. Lịch Riêng để tránh chạy song song tốn lượt gói Max và đăng trùng."
      });
    } else {
      rows.push({
        id: "8_LEGACY_SCHEDULES",
        label: "8. Lịch riêng của Agent cũ",
        status: "ĐẠT",
        detail: "Không có agent cũ nào chạy lịch song song với /vp-chay.",
        fix: ""
      });
    }
  } else {
    rows.push({
      id: "8_LEGACY_SCHEDULES",
      label: "8. Lịch riêng của Agent cũ",
      status: "ĐẠT",
      detail: "Không phát hiện xung đột lịch song song.",
      fix: ""
    });
  }

  // --------------------------------------------------------------------------
  // 9. Autonomy Summary (read-only)
  // --------------------------------------------------------------------------
  if (autState?.exists) {
    const ap = autState.autonomy.autoPublish;
    const aa = autState.autonomy.autoAds;
    const pubSummary = ap.enabled
      ? `Tự đăng=BẬT (maxPostsPerDay=${ap.maxPostsPerDay})`
      : "Tự đăng=TẮT";
    const adsSummary = aa.enabled
      ? `Tự Ads=BẬT (trần ngày=${Number(aa.dailyCapVnd ?? 0).toLocaleString("vi-VN")}đ, trần tổng=${Number(aa.totalCapVnd ?? 0).toLocaleString("vi-VN")}đ, kết thúc=${aa.endDate ?? "n/a"})`
      : "Tự Ads=TẮT (PAUSED)";
    rows.push({
      id: "9_AUTONOMY_SUMMARY",
      label: "9. Tóm tắt quyền tự động",
      status: "ĐẠT",
      detail: `${pubSummary} | ${adsSummary}.`,
      fix: ""
    });
  } else {
    rows.push({
      id: "9_AUTONOMY_SUMMARY",
      label: "9. Tóm tắt quyền tự động",
      status: "THÔNG TIN",
      detail: "Chưa thiết lập autonomy.json (mặc định khóa tự đăng và khóa tự chạy Ads).",
      fix: ""
    });
  }

  rows.push(
    await checkModelRuntimeForDoctor({
      rootDir,
      claudeCliPath: globalCfg.claudeCliPath,
      skipClaude: Boolean(opts?.skipClaude),
      claudeVersionOverride: opts?.claudeVersionOverride,
      codexStatusRunner: opts?.codexStatusRunner
    })
  );

  const viewerRows = await checkRemoteViewerDoctor(rootDir, opts);
  rows.push(...viewerRows);

  rows.push(
    await checkAttachedSkillsForDoctor({
      rootDir,
      userClaudeDir: opts?.userClaudeDir
    })
  );

  // Final strict secret scrubbing across every row & rendered table
  const scrubbedRows: DoctorCheckRow[] = rows.map((r) => ({
    ...r,
    detail: scrubSecrets(r.detail, secretsToScrub),
    fix: scrubSecrets(r.fix, secretsToScrub)
  }));

  const errorCount = scrubbedRows.filter((r) => r.status === "LỖI").length;
  const warningCount = scrubbedRows.filter((r) => r.status === "CẢNH BÁO").length;
  const formattedTable = scrubSecrets(
    formatVpDoctorTable(scrubbedRows, activeBrand),
    secretsToScrub
  );

  return {
    checkedAt: now.toISOString(),
    activeBrand,
    hasErrors: errorCount > 0,
    errorCount,
    warningCount,
    rows: scrubbedRows,
    formattedTable
  };
}

export async function checkModelRuntimeForDoctor(params: {
  rootDir: string;
  claudeCliPath?: string;
  skipClaude?: boolean;
  claudeVersionOverride?: string;
  codexStatusRunner?: RunVpDoctorOptions["codexStatusRunner"];
}): Promise<DoctorCheckRow> {
  let runtimeState: Awaited<ReturnType<typeof readAgentRuntime>>;
  try {
    runtimeState = await readAgentRuntime(params.rootDir);
  } catch (err) {
    return {
      id: "10_MODEL_RUNTIME",
      label: "10. Cấu hình Model theo vai (agent-runtime.json)",
      status: "LỖI",
      detail: `workspace/agent-runtime.json không hợp lệ: ${err instanceof Error ? err.message : String(err)}`,
      fix: "Chỉnh lại qua Giao diện Web (🧠 Model) hoặc lệnh: npm run vp -- models preset can-bang"
    };
  }

  if (!runtimeState.exists) {
    return {
      id: "10_MODEL_RUNTIME",
      label: "10. Cấu hình Model theo vai (agent-runtime.json)",
      status: "THÔNG TIN",
      detail: "Chưa cấu hình model theo vai (đang dùng mặc định hệ thống).",
      fix: ""
    };
  }

  const issues: string[] = [];
  const fixes: string[] = [];

  if (!params.skipClaude || params.claudeVersionOverride !== undefined) {
    const claudeSupport = await checkClaudeCliAgentsSupport({
      claudeCliPath: params.claudeCliPath,
      versionStringOverride: params.claudeVersionOverride
    });
    if (!claudeSupport.supported) {
      issues.push(
        claudeSupport.reason ??
          `Claude CLI chưa đạt phiên bản >= ${MIN_CLAUDE_CLI_AGENTS_FILE_VERSION} để dùng --agents <file>.`
      );
      fixes.push(`Cập nhật Claude Code lên >= ${MIN_CLAUDE_CLI_AGENTS_FILE_VERSION} (claude update).`);
    }
  }

  const usesCodex = Object.values(runtimeState.config.roles).some((r) => r.provider === "CODEX");
  if (usesCodex) {
    const codexStatus = await checkCodexCliStatus({ runner: params.codexStatusRunner });
    if (!codexStatus.installed) {
      issues.push(`Vai reviewer đang chọn CODEX nhưng chưa cài Codex CLI (${codexStatus.detail}).`);
      fixes.push("Cài đặt Codex CLI (npm i -g @openai/codex) rồi chạy 'codex login'.");
    } else if (!codexStatus.loggedIn) {
      issues.push(`Vai reviewer đang chọn CODEX nhưng chưa đăng nhập (${codexStatus.detail}).`);
      fixes.push("Mở terminal và chạy 'codex login' trước khi vận hành.");
    }
  }

  if (issues.length > 0) {
    return {
      id: "10_MODEL_RUNTIME",
      label: "10. Cấu hình Model theo vai (agent-runtime.json)",
      status: "LỖI",
      detail: issues.join(" | "),
      fix: fixes.join(" | ")
    };
  }

  const rev = runtimeState.config.roles.reviewer;
  return {
    id: "10_MODEL_RUNTIME",
    label: "10. Cấu hình Model theo vai (agent-runtime.json)",
    status: "ĐẠT",
    detail: `Cấu hình hợp lệ (orchestrator=${runtimeState.config.roles.orchestrator.model}, reviewer=${rev.provider}:${rev.model}).`,
    fix: ""
  };
}

/**
 * Append-only remote viewer security check for `vp doctor`.
 * Runs ONLY when remote viewer is enabled (`workspace/viewer.json` or `workspace/viewer-auth.json` exists, or `opts.viewerEnabled`).
 */
export async function checkRemoteViewerDoctor(
  rootDir: string,
  opts?: Pick<RunVpDoctorOptions, "viewerEnabled" | "viewerHost" | "officeHost">
): Promise<DoctorCheckRow[]> {
  const [viewerCfgState, viewerAuthState] = await Promise.all([
    readViewerConfig(rootDir).catch(() => null),
    readViewerAuthFile(rootDir).catch(() => null)
  ]);

  const hasViewerFiles = Boolean(viewerCfgState?.exists || viewerAuthState?.exists);
  const explicitlyEnabled = opts?.viewerEnabled === true;
  if (!hasViewerFiles && !explicitlyEnabled) {
    return [];
  }
  if (viewerCfgState?.exists && viewerCfgState.config.enabled === false && !explicitlyEnabled) {
    return [];
  }

  const cfg = viewerCfgState?.config;
  const authUsersCount = viewerAuthState?.data.users.length ?? 0;
  const rows: DoctorCheckRow[] = [];

  // 1. Auth configured check
  const authMode = cfg?.authMode ?? "PASSWORD";
  const accessConfigured = Boolean(
    cfg?.cloudflareAccess?.teamDomain?.trim() && cfg?.cloudflareAccess?.aud?.trim()
  );
  const authReady =
    authMode === "CLOUDFLARE_ACCESS" ? accessConfigured : authUsersCount > 0;

  if (!authReady) {
    rows.push({
      id: "10A_VIEWER_AUTH",
      label: "10a. Xác thực Trang xem từ xa",
      status: "LỖI",
      detail:
        authMode === "CLOUDFLARE_ACCESS"
          ? "Chế độ CLOUDFLARE_ACCESS chưa cấu hình đủ teamDomain và aud."
          : "Chế độ PASSWORD chưa có tài khoản nào trong workspace/viewer-auth.json.",
      fix:
        authMode === "CLOUDFLARE_ACCESS"
          ? "Điền cloudflareAccess.teamDomain và cloudflareAccess.aud trong workspace/viewer.json."
          : "Chạy: npm run vp -- viewer add-user <ten-tai-khoan>"
    });
  } else {
    rows.push({
      id: "10A_VIEWER_AUTH",
      label: "10a. Xác thực Trang xem từ xa",
      status: "ĐẠT",
      detail:
        authMode === "CLOUDFLARE_ACCESS"
          ? "Đã cấu hình Cloudflare Access (JWT verification)."
          : `Đã có ${authUsersCount} tài khoản chỉ xem (PASSWORD).`,
      fix: ""
    });
  }

  // 2. Viewer loopback + Office loopback check (ERROR if either is non-loopback)
  const viewerHost = (opts?.viewerHost ?? cfg?.host ?? "127.0.0.1").trim();
  let configuredOfficeHost = opts?.officeHost ?? process.env.VP_OFFICE_HOST ?? "";
  if (!configuredOfficeHost) {
    try {
      const rawAuto = JSON.parse(
        await fs.readFile(path.join(rootDir, "workspace", "autopilot.config.json"), "utf8")
      ) as { officeHost?: string };
      configuredOfficeHost = typeof rawAuto.officeHost === "string" ? rawAuto.officeHost : "127.0.0.1";
    } catch {
      configuredOfficeHost = "127.0.0.1";
    }
  }
  const officeHost = configuredOfficeHost.trim() || "127.0.0.1";
  const viewerLoopbackOk = isLoopbackHost(viewerHost);
  const officeLoopbackOk = isLoopbackHost(officeHost);

  if (!viewerLoopbackOk || !officeLoopbackOk) {
    const problems: string[] = [];
    if (!viewerLoopbackOk) problems.push(`Trang xem đang cấu hình host="${viewerHost}" (khác loopback)`);
    if (!officeLoopbackOk) problems.push(`Máy chủ văn phòng đang cấu hình host="${officeHost}" (khác loopback)`);
    rows.push({
      id: "10B_VIEWER_LOOPBACK",
      label: "10b. Cô lập Loopback (Trang xem & Văn phòng)",
      status: "LỖI",
      detail: problems.join("; "),
      fix: "Đặt cả máy chủ Trang xem và máy chủ Văn phòng chỉ nghe trên 127.0.0.1. Tuyệt đối không đưa cổng văn phòng ra Internet."
    });
  } else {
    rows.push({
      id: "10B_VIEWER_LOOPBACK",
      label: "10b. Cô lập Loopback (Trang xem & Văn phòng)",
      status: "ĐẠT",
      detail: `Trang xem (${viewerHost}) và Văn phòng (${officeHost}) đều chỉ nghe trên loopback.`,
      fix: ""
    });
  }

  // 3. Warn when using Quick Tunnel for production/real run
  if (cfg?.tunnelMode === "QUICK_TUNNEL") {
    rows.push({
      id: "10C_VIEWER_QUICK_TUNNEL",
      label: "10c. Chế độ Cloudflare Tunnel",
      status: "CẢNH BÁO",
      detail:
        "Đang dùng Quick Tunnel (trycloudflare.com) — không cam kết uptime, URL đổi mỗi lần chạy, chỉ dùng để thử nghiệm (không dùng cho tuần chạy thật).",
      fix: "Chuyển sang Named Tunnel (cloudflared service install) kèm Cloudflare Access cho tuần chạy thật."
    });
  }

  return rows;
}

export async function checkAttachedSkillsForDoctor(params: {
  rootDir: string;
  userClaudeDir?: string;
}): Promise<DoctorCheckRow> {
  let runtimeState: Awaited<ReturnType<typeof readAgentRuntime>>;
  try {
    runtimeState = await readAgentRuntime(params.rootDir);
  } catch (err) {
    return {
      id: "11_ATTACHED_SKILLS",
      label: "11. Kỹ năng gắn cho Subagent (skills & sha256)",
      status: "LỖI",
      detail: `Không đọc được workspace/agent-runtime.json: ${err instanceof Error ? err.message : String(err)}`,
      fix: "Kiểm tra lại workspace/agent-runtime.json hoặc chạy 'npm run vp -- agents skills list'."
    };
  }

  const totalAttached = SUBAGENT_ROLE_IDS.reduce(
    (sum, roleId) => sum + (runtimeState.config.roles[roleId].skills?.length ?? 0),
    0
  );
  if (!runtimeState.exists || totalAttached === 0) {
    return {
      id: "11_ATTACHED_SKILLS",
      label: "11. Kỹ năng gắn cho Subagent (skills & sha256)",
      status: "THÔNG TIN",
      detail: "Chưa gắn thêm skill nào cho 5 subagent (đang dùng prompt chuẩn).",
      fix: ""
    };
  }

  const repoFallback = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
  const effectiveCatalogRoot = fsSync.existsSync(path.join(params.rootDir, "skills"))
    ? params.rootDir
    : repoFallback;

  const [inspection, catalog] = await Promise.all([
    inspectAttachedRoleSkills(params.rootDir, {
      catalogRootDir: effectiveCatalogRoot,
      ...(params.userClaudeDir ? { userClaudeDir: params.userClaudeDir } : {})
    }),
    readSkillCatalog({
      rootDir: effectiveCatalogRoot,
      runtimeRootDir: params.rootDir,
      ...(params.userClaudeDir ? { userClaudeDir: params.userClaudeDir } : {}),
      skipRuntimeLookup: true
    })
  ]);

  const installedPluginNames = new Set(
    catalog.pluginDiscovery.installedPluginsFound.map((p) => p.name)
  );
  const issues: string[] = [];
  const extraFileRefs: string[] = [];
  let rolesWithSkills = 0;

  for (const roleId of SUBAGENT_ROLE_IDS) {
    const items = inspection.roles[roleId] ?? [];
    if (items.length > 0) rolesWithSkills++;
    for (const item of items) {
      if (item.skillId.startsWith("plugin:")) {
        const parts = item.skillId.split(":");
        const pluginName = parts[1] ?? "";
        if (pluginName && !installedPluginNames.has(pluginName)) {
          issues.push(
            `Vai '${roleId}' gắn '${item.skillId}' nhưng thiếu plugin '${pluginName}' trên máy`
          );
          continue;
        }
      }
      if (item.state === "MISSING_ON_DISK") {
        issues.push(`Vai '${roleId}': không tìm thấy file SKILL.md của '${item.skillId}'`);
      } else if (item.state === "DISABLED_INVOCATION") {
        issues.push(`Vai '${roleId}': skill '${item.skillId}' đặt disable-model-invocation: true`);
      } else if (item.state === "UNPINNED" || item.state === "SHA256_MISMATCH") {
        issues.push(
          `Vai '${roleId}': skill '${item.skillId}' lệch sha256 so với bản đã gắn (cần Chủ xác nhận lại)`
        );
      } else if (item.hasExtraFiles) {
        extraFileRefs.push(`${roleId}:${item.skillId}`);
      }
    }
  }

  if (issues.length > 0) {
    return {
      id: "11_ATTACHED_SKILLS",
      label: "11. Kỹ năng gắn cho Subagent (skills & sha256)",
      status: "LỖI",
      detail: issues.join(" | "),
      fix: "Chạy 'npm run vp -- agents skills confirm <vai> <id>' sau khi kiểm tra nội dung SKILL.md, hoặc gỡ bằng 'npm run vp -- agents skills remove <vai> <id>'."
    };
  }

  if (extraFileRefs.length > 0) {
    return {
      id: "11_ATTACHED_SKILLS",
      label: "11. Kỹ năng gắn cho Subagent (skills & sha256)",
      status: "CẢNH BÁO",
      detail: `${EXTRA_SKILL_FILES_WARNING_VI} (${extraFileRefs.join(", ")}).`,
      fix: "Hệ thống cố ý không chép file phụ ngoài mã băm đã ghim; kiểm tra SKILL.md tự đủ nội dung hướng dẫn khi chạy."
    };
  }

  return {
    id: "11_ATTACHED_SKILLS",
    label: "11. Kỹ năng gắn cho Subagent (skills & sha256)",
    status: "ĐẠT",
    detail: `Tất cả ${totalAttached} lượt gắn skill trên ${rolesWithSkills} subagent đều tìm thấy trên đĩa, khớp sha256 và đủ plugin nguồn.`,
    fix: ""
  };
}

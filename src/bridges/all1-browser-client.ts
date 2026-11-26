import fs from "node:fs/promises";
import path from "node:path";
import { BrandContextSchema } from "../schemas/brand-context.schema.js";
import { AdMatrixSchema, type AdMatrix } from "../schemas/voc-and-priors.schema.js";
import { lintMarketingCopy } from "../engines/compliance-gates.js";
import {
  isValidAutopilotReceipt,
  type AutopilotGateReceipt
} from "../autopilot/autopilot-gate.js";

export class RedLineSecurityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RedLineSecurityError";
  }
}

export interface All1Profile {
  id: string;
  name: string;
  browserType: string;
  health: string;
}

export interface PublishPageRequest {
  humanApproved?: boolean;
  autopilotGateReceipt?: AutopilotGateReceipt;
  draftId?: string;
  profileId: string;
  targetUrl: string;
  cellId: string;
  content: string;
  imagePaths: string[];
  firstCommentFaq: string;
  scheduledAt?: string;
}

export interface PublishPageResult {
  status: "PUBLISHED" | "SCHEDULED" | "HALTED_SECURITY_CHECKPOINT";
  runId: string | null;
  postUrl: string | null;
  firstCommentFaqQueued: string;
  haltReason?: string;
}

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB for JPG/PNG/WebP
const MAX_VIDEO_BYTES = 150 * 1024 * 1024; // 150 MB for MP4 Reels video
const SECURITY_HALT_PATTERNS =
  /(checkpoint|956|282|captcha|2fa|two_factor|not_logged_in|logged_out|login_required|domain_mismatch|restricted|bị khóa|xác minh danh tính|chưa đăng nhập)/i;
const ELIGIBLE_HEALTH_VALUES = new Set(["live", "unknown"]);

interface All1RunProfileEntry {
  profileId?: string;
  status?: string;
  step?: string | null;
  errorCode?: string | null;
  message?: string | null;
  postUrl?: string | null;
}

interface All1RunResponse {
  id?: string;
  runId?: string;
  status?: string;
  errorCode?: string | null;
  message?: string | null;
  postUrl?: string | null;
  profiles?: All1RunProfileEntry[];
}

export class All1BrowserClient {
  private readonly endpointUrl: string;
  private readonly apiKey: string;
  private readonly pollIntervalMs: number;
  private readonly maxWaitMs: number;
  private rpcCounter = 1;

  constructor(opts?: {
    endpointUrl?: string;
    apiKey?: string;
    pollIntervalMs?: number;
    maxWaitMs?: number;
  }) {
    this.endpointUrl =
      opts?.endpointUrl ?? process.env.ALL1_BROWSER_MCP_URL ?? "http://127.0.0.1:47860/mcp";
    this.apiKey = opts?.apiKey ?? process.env.ALL1_BROWSER_API_KEY ?? "";
    this.pollIntervalMs = Math.max(10, opts?.pollIntervalMs ?? 1_000);
    this.maxWaitMs = Math.max(500, opts?.maxWaitMs ?? 180_000);
  }

  private async callMcpTool<T>(toolName: string, args: Record<string, unknown>): Promise<T> {
    const id = this.rpcCounter++;
    const res = await fetch(this.endpointUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(this.apiKey ? { Authorization: `Bearer ${this.apiKey}` } : {})
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id,
        method: "tools/call",
        params: {
          name: toolName,
          arguments: args
        }
      })
    });

    if (!res.ok) {
      throw new Error(`All1 Browser MCP HTTP ${res.status}: ${await res.text()}`);
    }

    const payload = (await res.json()) as {
      error?: { message?: string };
      result?: {
        isError?: boolean;
        structuredContent?: T;
        content?: Array<{ type?: string; text?: string }>;
      };
    };

    if (payload.error) {
      throw new Error(`All1 Browser MCP RPC error: ${payload.error.message ?? "Unknown"}`);
    }

    if (payload.result?.isError === true) {
      const errText = payload.result.content?.[0]?.text ?? "Unknown MCP tool error";
      throw new Error(`All1 Browser MCP tool error (${toolName}): ${errText}`);
    }

    if (payload.result?.structuredContent !== undefined) {
      return payload.result.structuredContent;
    }

    const firstText = payload.result?.content?.[0]?.text;
    if (firstText !== undefined) {
      return JSON.parse(firstText) as T;
    }
    throw new Error(`Empty response from All1 Browser MCP tool ${toolName}`);
  }

  /**
   * Per All1 Browser contract: automation only supports Chrome kernel profiles
   * (Firefox is rejected) and excludes accounts flagged dead/logged_out/checkpoint/restricted.
   */
  async listEligiblePageProfiles(group?: string): Promise<All1Profile[]> {
    const data = await this.callMcpTool<{
      profiles?: Array<{
        id?: string;
        name?: string | null;
        browserType?: string | null;
        health?: string | null;
      }>;
    }>("all1_list_profiles", {
      ...(group ? { group } : {})
    });
    const profiles = data.profiles ?? [];
    const eligible: All1Profile[] = [];
    for (const p of profiles) {
      if (!p.id) continue;
      const browserType = (p.browserType ?? "chrome").trim().toLowerCase();
      const rawHealth = (p.health ?? "unknown").trim().toLowerCase();
      const normalizedHealth = rawHealth || "unknown";
      if (browserType === "chrome" && ELIGIBLE_HEALTH_VALUES.has(normalizedHealth)) {
        eligible.push({
          id: p.id,
          name: p.name ?? p.id,
          browserType,
          health: normalizedHealth
        });
      }
    }
    return eligible;
  }

  private async waitForRunCompletion(runId: string): Promise<All1RunResponse> {
    const deadline = Date.now() + this.maxWaitMs;
    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, this.pollIntervalMs));
      const cur = await this.callMcpTool<All1RunResponse>("all1_get_run", { runId });
      const status = (cur.status ?? "").toLowerCase();
      if (status !== "running" && status !== "pending") {
        return cur;
      }
    }
    throw new Error(`All1 Browser run ${runId} timed out after ${this.maxWaitMs}ms`);
  }

  async publishApprovedPagePost(
    brandRoot: string,
    req: PublishPageRequest
  ): Promise<PublishPageResult> {
    const authorized =
      req.humanApproved === true ||
      isValidAutopilotReceipt(req.autopilotGateReceipt, {
        content: req.content,
        firstCommentFaq: req.firstCommentFaq,
        draftId: req.draftId
      });
    if (!authorized) {
      throw new RedLineSecurityError(
        "WAITING_HUMAN_APPROVAL: Cấm đăng bài công khai lên Fanpage khi chưa bấm duyệt tay hoặc chưa có chứng nhận Autopilot 3 Lớp hợp lệ."
      );
    }

    const contextPath = path.join(brandRoot, "dist", "brand_context.json");
    const brandContext = BrandContextSchema.parse(
      JSON.parse(await fs.readFile(contextPath, "utf8"))
    );

    const copyCheck = lintMarketingCopy(`${req.content}\n${req.firstCommentFaq}`, {
      complianceLevel: brandContext.complianceLevel,
      brandBannedWords: brandContext.voiceAndVisuals.bannedWords,
      approvedLegalExceptions: brandContext.voiceAndVisuals.approvedLegalExceptions,
      approvedProofSnippets: brandContext.approvedProofSnippets
    });
    if (!copyCheck.passed) {
      throw new Error(
        `Publish blocked by compliance gates: ${copyCheck.floorViolations
          .map((v) => v.code)
          .join(", ")}`
      );
    }

    // Upload images & MP4 Reels strictly via dataBase64 (never send disk "path" -> blocked 403 when from_ui=false!)
    const mediaIds: string[] = [];
    for (const mediaPath of req.imagePaths.slice(0, 10)) {
      const buf = await fs.readFile(mediaPath);
      const isMp4 = path.extname(mediaPath).toLowerCase() === ".mp4";
      const maxAllowed = isMp4 ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
      if (buf.byteLength > maxAllowed) {
        throw new Error(
          `Media exceeds ${isMp4 ? "150MB MP4" : "10MB image"} All1 Browser limit: ${mediaPath}`
        );
      }
      const mediaRes = await this.callMcpTool<{ id: string }>("all1_api_request", {
        method: "POST",
        path: "/api/v1/automation/media",
        body: {
          name: path.basename(mediaPath),
          dataBase64: buf.toString("base64")
        }
      });
      mediaIds.push(mediaRes.id);
    }

    const scenarioInput = {
      targetType: "page",
      targetUrl: req.targetUrl,
      content: req.content,
      mediaIds,
      ...(req.firstCommentFaq.trim() ? { firstComment: req.firstCommentFaq.trim() } : {})
    };

    const validation = await this.callMcpTool<{ valid: boolean }>("all1_api_request", {
      method: "POST",
      path: "/api/v1/automation/scenarios/validate",
      body: {
        scenario: "facebook-post",
        input: scenarioInput
      }
    });
    if (!validation.valid) {
      throw new Error("All1 Browser rejected facebook-post scenario payload validation.");
    }

    const runRes = await this.callMcpTool<All1RunResponse>("all1_api_request", {
      method: "POST",
      path: "/api/v1/automation/runs",
      body: {
        scenario: "facebook-post",
        profileIds: [req.profileId],
        input: scenarioInput,
        ...(req.scheduledAt ? { scheduledAt: req.scheduledAt } : {})
      }
    });

    const resolvedRunId = runRes.id ?? runRes.runId ?? null;
    let finalRun: All1RunResponse = runRes;
    const initialStatus = (runRes.status ?? "").toLowerCase();
    if (
      !req.scheduledAt &&
      resolvedRunId &&
      (initialStatus === "running" || initialStatus === "pending")
    ) {
      finalRun = await this.waitForRunCompletion(resolvedRunId);
    }

    const profileEntry =
      finalRun.profiles?.find((p) => p.profileId === req.profileId) ?? finalRun.profiles?.[0];
    const errorCode = (profileEntry?.errorCode ?? finalRun.errorCode ?? "") || "";
    const errorMessage = (profileEntry?.message ?? finalRun.message ?? "") || "";
    const combinedSignal = `${errorCode} ${errorMessage}`.trim();

    // Deterministic halt on Checkpoint / CAPTCHA / 2FA / Not-Logged-In / Domain-Mismatch — NEVER retry!
    if (
      (errorCode && SECURITY_HALT_PATTERNS.test(errorCode)) ||
      ((profileEntry?.status === "failed" || finalRun.status === "failed") &&
        combinedSignal.length > 0 &&
        SECURITY_HALT_PATTERNS.test(combinedSignal))
    ) {
      const reasonTag = errorCode || errorMessage || "security_gate";
      return {
        status: "HALTED_SECURITY_CHECKPOINT",
        runId: resolvedRunId,
        postUrl: null,
        firstCommentFaqQueued: req.firstCommentFaq,
        haltReason: `Dừng an toàn tức thì do phát hiện cổng bảo mật nền tảng (${reasonTag}). Cần người thật mở All1 Browser kiểm tra trực tiếp.`
      };
    }

    const rawPostUrl = profileEntry?.postUrl ?? finalRun.postUrl ?? null;
    const postUrl =
      typeof rawPostUrl === "string" && rawPostUrl.trim().length > 0 ? rawPostUrl.trim() : null;

    if (
      !req.scheduledAt &&
      !postUrl &&
      (profileEntry?.status === "failed" || finalRun.status === "failed")
    ) {
      throw new Error(
        `All1 Browser facebook-post run failed: ${errorMessage || errorCode || "unknown error"}`
      );
    }

    if (postUrl) {
      await recordPostUrlInAdMatrix(brandRoot, brandContext.brandSlug, req.cellId, postUrl);
    }

    return {
      status: req.scheduledAt ? "SCHEDULED" : "PUBLISHED",
      runId: resolvedRunId,
      postUrl,
      firstCommentFaqQueued: req.firstCommentFaq
    };
  }
}

async function recordPostUrlInAdMatrix(
  brandRoot: string,
  brandSlug: string,
  cellId: string,
  postUrl: string
): Promise<void> {
  const matrixPath = path.join(brandRoot, "campaigns", "ad-matrix.json");
  let matrix: AdMatrix = {
    brandSlug,
    updatedAt: new Date().toISOString(),
    cells: []
  };

  try {
    matrix = AdMatrixSchema.parse(JSON.parse(await fs.readFile(matrixPath, "utf8")));
  } catch {
    // Create fresh matrix if none exists
  }

  const existing = matrix.cells.find((c) => c.cellId === cellId);
  if (existing) {
    existing.postUrl = postUrl;
    existing.status = "ORGANIC_TESTING";
  } else {
    matrix.cells.push({
      cellId,
      hookTactic: "PUBLISHED_VIA_ALL1_BROWSER",
      hookText: cellId,
      angleType: "ORGANIC_PROOF",
      format: "SHORT_VIDEO_9_16",
      postUrl,
      status: "ORGANIC_TESTING"
    });
  }
  matrix.updatedAt = new Date().toISOString();
  await fs.mkdir(path.dirname(matrixPath), { recursive: true });
  await fs.writeFile(matrixPath, JSON.stringify(AdMatrixSchema.parse(matrix), null, 2), "utf8");
}

import fs from "node:fs/promises";
import path from "node:path";
import { BrandContextSchema } from "../schemas/brand-context.schema.js";
import { AdMatrixSchema, type AdMatrix } from "../schemas/voc-and-priors.schema.js";
import { lintMarketingCopy } from "../engines/compliance-gates.js";
import {
  isValidAutopilotReceipt,
  type AutopilotGateReceipt
} from "../autopilot/autopilot-gate.js";
import { enqueueOwnerEscalation } from "../autopilot/owner-inbox.js";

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
  targetType?: "page" | "profile" | "group";
  cellId: string;
  content: string;
  imagePaths: string[];
  firstCommentFaq: string;
  scheduledAt?: string;
}

export interface PublishPageResult {
  status:
    | "PUBLISHED"
    | "PUBLISHED_UNCONFIRMED"
    | "RUN_STILL_IN_PROGRESS"
    | "SCHEDULED"
    | "HALTED_SECURITY_CHECKPOINT";
  runId: string | null;
  postUrl: string | null;
  firstCommentFaqQueued: string;
  haltReason?: string;
}

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB for JPG/PNG/WebP
const MAX_VIDEO_BYTES = 150 * 1024 * 1024; // 150 MB for MP4 Reels video
const SECURITY_HALT_PATTERNS =
  /(checkpoint|956|282|captcha|2fa|two_factor|not_logged_in|logged_out|login_required|domain_mismatch|restricted|bị khóa|xác minh danh tính|chưa đăng nhập)/i;

/**
 * Explicit terminal success statuses recognized from All1 Browser runs & per-profile entries.
 * Any status outside this set (e.g. "failed", "cancelled", "canceled", "error", "timeout", "", unknown)
 * is NEVER treated as PUBLISHED.
 */
export const ALL1_SUCCESS_STATUSES = new Set([
  "succeeded",
  "completed",
  "done",
  "success"
]);

export const ALL1_IN_PROGRESS_STATUSES = new Set([
  "running",
  "pending",
  "queued",
  "in_progress"
]);

const ALL1_SCHEDULED_ACCEPT_STATUSES = new Set([
  "scheduled",
  "queued",
  "pending",
  ...ALL1_SUCCESS_STATUSES
]);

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
    this.maxWaitMs = Math.max(20, opts?.maxWaitMs ?? 180_000);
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
   * Per CLAUDE.md Law #2: ONLY accept profiles whose `browserType` is strictly "chrome"
   * AND whose `health` is strictly "live" (after trim + lowercase).
   * Missing fields or `"unknown"` health are strictly rejected.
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
      const browserType =
        typeof p.browserType === "string" ? p.browserType.trim().toLowerCase() : "";
      const health = typeof p.health === "string" ? p.health.trim().toLowerCase() : "";
      if (browserType === "chrome" && health === "live") {
        eligible.push({
          id: p.id,
          name: p.name ?? p.id,
          browserType,
          health
        });
      }
    }
    return eligible;
  }

  private async waitForRunCompletion(
    runId: string
  ): Promise<{ timedOut: true } | { timedOut: false; run: All1RunResponse }> {
    const deadline = Date.now() + this.maxWaitMs;
    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, this.pollIntervalMs));
      const cur = await this.callMcpTool<All1RunResponse>("all1_get_run", { runId });
      const status = (cur.status ?? "").trim().toLowerCase();
      if (!ALL1_IN_PROGRESS_STATUSES.has(status)) {
        return { timedOut: false, run: cur };
      }
    }
    return { timedOut: true };
  }

  private async evaluateRunOutcome(
    brandRoot: string,
    brandSlug: string,
    finalRun: All1RunResponse,
    opts: {
      resolvedRunId: string | null;
      profileId?: string;
      cellId: string;
      firstCommentFaq: string;
      draftId?: string;
      scheduledAt?: string;
    }
  ): Promise<PublishPageResult> {
    const profileEntry = opts.profileId
      ? (finalRun.profiles?.find((p) => p.profileId === opts.profileId) ?? finalRun.profiles?.[0])
      : finalRun.profiles?.[0];

    const runStatus = (finalRun.status ?? "").trim().toLowerCase();
    const profileStatus = (profileEntry?.status ?? "").trim().toLowerCase();
    const errorCode = (profileEntry?.errorCode ?? finalRun.errorCode ?? "") || "";
    const errorMessage = (profileEntry?.message ?? finalRun.message ?? "") || "";
    const combinedSignal = `${errorCode} ${errorMessage}`.trim();

    // 1. Deterministic halt on Checkpoint / CAPTCHA / 2FA / Not-Logged-In / Domain-Mismatch — NEVER retry!
    if (
      (errorCode && SECURITY_HALT_PATTERNS.test(errorCode)) ||
      ((profileStatus === "failed" || runStatus === "failed") &&
        combinedSignal.length > 0 &&
        SECURITY_HALT_PATTERNS.test(combinedSignal))
    ) {
      const reasonTag = errorCode || errorMessage || "security_gate";
      return {
        status: "HALTED_SECURITY_CHECKPOINT",
        runId: opts.resolvedRunId,
        postUrl: null,
        firstCommentFaqQueued: opts.firstCommentFaq,
        haltReason: `Dừng an toàn tức thì do phát hiện cổng bảo mật nền tảng (${reasonTag}). Cần người thật mở All1 Browser kiểm tra trực tiếp.`
      };
    }

    // 2. Scheduled run handling
    if (opts.scheduledAt) {
      const profileFailed =
        profileStatus.length > 0 &&
        !ALL1_SCHEDULED_ACCEPT_STATUSES.has(profileStatus);
      if (!ALL1_SCHEDULED_ACCEPT_STATUSES.has(runStatus) || profileFailed) {
        throw new Error(
          `All1 Browser scheduled facebook-post run failed (runStatus="${runStatus || "unknown"}", profileStatus="${profileStatus || "none"}"): ${errorMessage || errorCode || "non-success scheduled state"}`
        );
      }
      return {
        status: "SCHEDULED",
        runId: opts.resolvedRunId,
        postUrl: null,
        firstCommentFaqQueued: opts.firstCommentFaq
      };
    }

    // 3. Still running / pending (e.g. inspected via all1_get_run before completion)
    if (ALL1_IN_PROGRESS_STATUSES.has(runStatus)) {
      return {
        status: "RUN_STILL_IN_PROGRESS",
        runId: opts.resolvedRunId,
        postUrl: null,
        firstCommentFaqQueued: opts.firstCommentFaq
      };
    }

    // 4. Terminal state MUST explicitly be in ALL1_SUCCESS_STATUSES (and profileStatus, if present, must also succeed).
    // Any other state ("failed", "cancelled", "canceled", "error", "timeout", "", unknown) MUST throw!
    const isRunSuccess = ALL1_SUCCESS_STATUSES.has(runStatus);
    const isProfileSuccess = !profileStatus || ALL1_SUCCESS_STATUSES.has(profileStatus);
    if (!isRunSuccess || !isProfileSuccess) {
      throw new Error(
        `All1 Browser facebook-post run ended without success (runStatus="${runStatus || "unknown"}", profileStatus="${profileStatus || "none"}"): ${errorMessage || errorCode || "non-success terminal status"}`
      );
    }

    // 5. Terminal success: require postUrl for PUBLISHED; otherwise return PUBLISHED_UNCONFIRMED + escalate to Owner Inbox!
    const rawPostUrl = profileEntry?.postUrl ?? finalRun.postUrl ?? null;
    const postUrl =
      typeof rawPostUrl === "string" && rawPostUrl.trim().length > 0 ? rawPostUrl.trim() : null;

    if (!postUrl) {
      await enqueueOwnerEscalation(brandRoot, {
        type: "BROWSER_PUBLISH_UNCONFIRMED",
        title: `Lượt đăng All1 Browser hoàn tất nhưng thiếu postUrl (${opts.draftId ?? opts.cellId})`,
        summary: `Run ${opts.resolvedRunId ?? "unknown"} báo trạng thái "${runStatus}" nhưng không trả về đường dẫn bài đăng (postUrl). Chủ doanh nghiệp cần mở Fanpage kiểm tra tay trước khi thao tác tiếp.`,
        dedupeKey: `PUBLISHED_UNCONFIRMED:${opts.resolvedRunId ?? opts.draftId ?? opts.cellId}`
      });
      return {
        status: "PUBLISHED_UNCONFIRMED",
        runId: opts.resolvedRunId,
        postUrl: null,
        firstCommentFaqQueued: opts.firstCommentFaq
      };
    }

    await recordPostUrlInAdMatrix(brandRoot, brandSlug, opts.cellId, postUrl);
    return {
      status: "PUBLISHED",
      runId: opts.resolvedRunId,
      postUrl,
      firstCommentFaqQueued: opts.firstCommentFaq
    };
  }

  /**
   * Re-checks an existing All1 Browser run by `runId` via `all1_get_run` (used by Owner "Kiểm tra lại").
   */
  async inspectPublishRun(
    brandRoot: string,
    params: {
      runId: string;
      profileId?: string;
      cellId: string;
      firstCommentFaq: string;
      draftId?: string;
    }
  ): Promise<PublishPageResult> {
    const cleanRunId = params.runId.trim();
    if (!cleanRunId) {
      throw new Error("MISSING_RUN_ID: Không có mã runId để kiểm tra lại trên All1 Browser.");
    }
    const contextPath = path.join(brandRoot, "dist", "brand_context.json");
    const brandContext = BrandContextSchema.parse(
      JSON.parse(await fs.readFile(contextPath, "utf8"))
    );
    const curRun = await this.callMcpTool<All1RunResponse>("all1_get_run", { runId: cleanRunId });
    const resolvedRunId = curRun.id ?? curRun.runId ?? cleanRunId;
    return this.evaluateRunOutcome(brandRoot, brandContext.brandSlug, curRun, {
      resolvedRunId,
      profileId: params.profileId,
      cellId: params.cellId,
      firstCommentFaq: params.firstCommentFaq,
      draftId: params.draftId
    });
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
      targetType: req.targetType ?? "page",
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
    const initialStatus = (runRes.status ?? "").trim().toLowerCase();
    if (
      !req.scheduledAt &&
      resolvedRunId &&
      ALL1_IN_PROGRESS_STATUSES.has(initialStatus)
    ) {
      const polled = await this.waitForRunCompletion(resolvedRunId);
      if (polled.timedOut) {
        return {
          status: "RUN_STILL_IN_PROGRESS",
          runId: resolvedRunId,
          postUrl: null,
          firstCommentFaqQueued: req.firstCommentFaq
        };
      }
      finalRun = polled.run;
    }

    return this.evaluateRunOutcome(brandRoot, brandContext.brandSlug, finalRun, {
      resolvedRunId: finalRun.id ?? finalRun.runId ?? resolvedRunId,
      profileId: req.profileId,
      cellId: req.cellId,
      firstCommentFaq: req.firstCommentFaq,
      draftId: req.draftId,
      scheduledAt: req.scheduledAt
    });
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

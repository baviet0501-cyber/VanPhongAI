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
const SECURITY_HALT_PATTERNS = /(checkpoint|956|282|captcha|2fa|login_required|domain_mismatch)/i;

export class All1BrowserClient {
  private readonly endpointUrl: string;
  private readonly apiKey: string;
  private rpcCounter = 1;

  constructor(opts?: { endpointUrl?: string; apiKey?: string }) {
    this.endpointUrl =
      opts?.endpointUrl ?? process.env.ALL1_BROWSER_MCP_URL ?? "http://127.0.0.1:47860/mcp";
    this.apiKey = opts?.apiKey ?? process.env.ALL1_BROWSER_API_KEY ?? "";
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
      result?: { structuredContent?: T; content?: Array<{ text?: string }> };
    };

    if (payload.error) {
      throw new Error(`All1 Browser MCP RPC error: ${payload.error.message ?? "Unknown"}`);
    }

    if (payload.result?.structuredContent !== undefined) {
      return payload.result.structuredContent;
    }

    const firstText = payload.result?.content?.[0]?.text;
    if (firstText) {
      return JSON.parse(firstText) as T;
    }
    throw new Error(`Empty response from All1 Browser MCP tool ${toolName}`);
  }

  /**
   * Per profiledeck-pure-rust HANDOVER.md: automation only supports Chrome kernel profiles
   * (Firefox is rejected) and requires health === "live".
   */
  async listEligiblePageProfiles(group?: string): Promise<All1Profile[]> {
    const data = await this.callMcpTool<{ profiles?: All1Profile[] }>("all1_list_profiles", {
      ...(group ? { group } : {})
    });
    const profiles = data.profiles ?? [];
    return profiles.filter(
      (p) => p.browserType.toLowerCase() === "chrome" && p.health.toLowerCase() === "live"
    );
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

    const runRes = await this.callMcpTool<{
      runId: string;
      status: string;
      errorCode?: string;
      postUrl?: string | null;
    }>("all1_api_request", {
      method: "POST",
      path: "/api/v1/automation/runs",
      body: {
        scenario: "facebook-post",
        profileIds: [req.profileId],
        input: scenarioInput,
        ...(req.scheduledAt ? { scheduledAt: req.scheduledAt } : {})
      }
    });

    // Deterministic halt on Checkpoint / CAPTCHA / 2FA — NEVER retry or attempt to bypass!
    if (runRes.errorCode && SECURITY_HALT_PATTERNS.test(runRes.errorCode)) {
      return {
        status: "HALTED_SECURITY_CHECKPOINT",
        runId: runRes.runId,
        postUrl: null,
        firstCommentFaqQueued: req.firstCommentFaq,
        haltReason: `Dừng an toàn tức thì do phát hiện cổng bảo mật nền tảng (${runRes.errorCode}). Cần người thật mở All1 Browser kiểm tra trực tiếp.`
      };
    }

    if (runRes.postUrl) {
      await recordPostUrlInAdMatrix(brandRoot, brandContext.brandSlug, req.cellId, runRes.postUrl);
    }

    return {
      status: req.scheduledAt ? "SCHEDULED" : "PUBLISHED",
      runId: runRes.runId,
      postUrl: runRes.postUrl ?? null,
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

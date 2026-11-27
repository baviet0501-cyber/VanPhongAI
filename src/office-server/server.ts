import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  BrandIsolationError,
  getActiveBrand,
  getBrandPaths,
  initBrandVault,
  setActiveBrand
} from "../brain/vault.js";
import { runBrandAutoRecon } from "../onboarding/auto-recon.js";
import { selectFunnelAndDeltaQuiz } from "../onboarding/funnel-selector.js";
import { compileBrandBrain, type QuizAnswers } from "../onboarding/brand-compiler.js";
import { exportAll1ChatKnowledgeBase } from "../bridges/chat-bridge.js";
import { diagnoseBrandMetaAdsFromCsv } from "../bridges/meta-ads-connector.js";
import {
  enqueueOwnerEscalation,
  enqueueRemoteOwnerCommand,
  resolveOwnerEscalation,
  snoozeOwnerEscalation
} from "../autopilot/owner-inbox.js";
import { reviewDraftInQueue } from "../autopilot/draft-queue-and-trust.js";
import { reconcileDraftWaitingEscalations } from "../autopilot/draft-escalation-sync.js";
import {
  executeEmergencyStopForBrand,
  readBrandAutonomy,
  updateAutonomyByOwner
} from "../autopilot/brand-autonomy.js";
import {
  excludeCompetitorByOwner,
  readBrandCompetitors
} from "../brain/competitors-registry.js";
import {
  checkNewsBriefDue,
  excludeNewsSourceByOwner,
  readBrandNewsSources,
  readLatestUsableNewsBriefForContent
} from "../brain/news-briefs.js";
import {
  listMemoryReviewQueue,
  resolveMemoryQueueItem,
  undoLastLearn
} from "../brain/memory/index.js";
import { addGoldVoiceSample } from "../brain/voice-profile.js";
import {
  AGENT_REGISTRY_SPECS,
  proposeAgentPlaybookUpdate,
  readAgentWorkspaceSnapshot,
  resolveAgentPlaybookProposal,
  saveAgentIntakeAnswers,
  updateAgentSchedule,
  type SpecialistAgentId
} from "../agents/agent-workspace.js";
import {
  runDueAgentSchedules,
  runSpecialistAgentOnce
} from "../agents/specialist-runners.js";
import { runHandoverSelfTestSuite } from "../onboarding/selftest.js";
import { createGoalPlan } from "../cao/task-router.js";
import {
  DEFAULT_LIGHTWEIGHT_GUARD_INTERVAL_MS,
  runAutopilotCycleOnce,
  runLightweightGuardOnce
} from "../autopilot/daemon-runner.js";
import { generateBrandMotionPromoHtml } from "../engines/motion-html-promo.js";
import {
  proposeThreeVisualDirectionsAndPick,
  type AwarenessStage
} from "../engines/carousel-and-look-ledger.js";
import {
  auditAdAccountWith4StateEvidence,
  type AdAuditPlatform
} from "../engines/ads-audit-evidence.js";
import {
  getMaskedConnectionsView,
  probeAll1BrowserProfiles,
  probeNineRouterModels,
  readGlobalConnections,
  saveDaemonPersistenceConfig,
  saveTwoTierConnections
} from "./connections-manager.js";
import {
  composeBrandDraftVia9Router,
  markDraftAsUnpublished,
  publishWebDraftViaBrowser,
  pullAndDiagnoseMetaAdsReadOnly,
  recheckUnconfirmedDraftRun,
  type StagedMediaUpload
} from "./live-web-composer.js";
import {
  OfficeEventBus,
  bootstrapDemoBrand,
  createDefaultStarterBatchForBrand,
  deleteBrandSafely,
  listBrandsSummary,
  readBrandFullSnapshot,
  resetAllBrandsClean,
  resolveActiveBrandOrNull,
  updateBrandSsotFileSafely
} from "./office-state.js";
import { handleModelsApiRoute } from "./routes-models.js";
import { handleSkillsAndRosterGetRoute } from "./routes-skills.js";
import { createActivityWatcherState, pollActivityOnce } from "./activity-watcher.js";

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_UI_DIR = path.resolve(MODULE_DIR, "..", "office-ui");
const DEFAULT_THREE_DIR = path.resolve(MODULE_DIR, "..", "..", "node_modules", "three");

const MIME_MAP: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".csv": "text/csv; charset=utf-8"
};

export interface OfficeServerOptions {
  rootDir?: string;
  port?: number;
  host?: string;
  uiDir?: string;
  threeDir?: string;
  guardIntervalMs?: number;
  activityPollIntervalMs?: number;
}

export interface RunningOfficeServer {
  port: number;
  host: string;
  baseUrl: string;
  sessionToken: string;
  sessionTokenFilePath: string;
  eventBus: OfficeEventBus;
  close: () => Promise<void>;
}

const LOOPBACK_HOST_REGEX = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i;

export function getSessionTokenFilePath(rootDir: string): string {
  return path.resolve(rootDir, "workspace", ".office-session.token");
}

async function writeUserOnlySessionTokenFile(rootDir: string, token: string): Promise<string> {
  const tokenPath = getSessionTokenFilePath(rootDir);
  await fs.mkdir(path.dirname(tokenPath), { recursive: true });
  await fs.writeFile(tokenPath, `${token}\n`, { encoding: "utf8", mode: 0o600 });
  await fs.chmod(tokenPath, 0o600).catch(() => undefined);

  if (process.platform === "win32") {
    try {
      const username = os.userInfo().username;
      await new Promise<void>((resolve) => {
        execFile(
          "icacls",
          [tokenPath, "/inheritance:r", "/grant:r", `${username}:(R,W)`],
          () => resolve()
        );
      });
    } catch {
      // Fallback gracefully if OS user lookup is restricted
    }
  }
  return tokenPath;
}

export async function readLocalCliSessionToken(rootDir: string): Promise<string> {
  const raw = await fs.readFile(getSessionTokenFilePath(rootDir), "utf8");
  return raw.trim();
}

function normalizeHttpEndpoint(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  const parsed = new URL(trimmed);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http:// and https:// endpoints are allowed.");
  }
  if (parsed.hostname === "169.254.169.254" || parsed.hostname === "metadata.google.internal") {
    throw new Error("Cloud metadata endpoints are blocked.");
  }
  return trimmed;
}

function verifyLocalApiSecurity(
  req: http.IncomingMessage,
  actualPort: number,
  sessionToken: string
): { allowed: true } | { allowed: false; statusCode: number; reason: string } {
  const hostHeader = String(req.headers.host ?? "").trim();
  if (!hostHeader || !LOOPBACK_HOST_REGEX.test(hostHeader)) {
    return {
      allowed: false,
      statusCode: 403,
      reason: "Blocked non-loopback Host header (DNS rebinding protection)."
    };
  }

  const secFetchSite = String(req.headers["sec-fetch-site"] ?? "").trim().toLowerCase();
  if (secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "none") {
    return {
      allowed: false,
      statusCode: 403,
      reason: `Blocked cross-site browser request (Sec-Fetch-Site=${secFetchSite}).`
    };
  }

  const originHeader = req.headers.origin ? String(req.headers.origin).trim() : "";
  if (originHeader) {
    const allowedOrigins = new Set([
      `http://127.0.0.1:${actualPort}`,
      `http://localhost:${actualPort}`,
      `http://[::1]:${actualPort}`
    ]);
    if (!allowedOrigins.has(originHeader)) {
      return {
        allowed: false,
        statusCode: 403,
        reason: `Blocked untrusted Origin header: ${originHeader}`
      };
    }
  }

  const method = (req.method ?? "GET").toUpperCase();
  if (method === "POST" || method === "PUT" || method === "DELETE" || method === "PATCH") {
    const ct = String(req.headers["content-type"] ?? "").toLowerCase();
    if (!ct.startsWith("application/json")) {
      return {
        allowed: false,
        statusCode: 415,
        reason: "Mutating API requests must use Content-Type: application/json."
      };
    }

    const incomingToken = req.headers["x-vp-session-token"]
      ? String(req.headers["x-vp-session-token"]).trim()
      : "";
    const incomingBuf = Buffer.from(incomingToken, "utf8");
    const expectedBuf = Buffer.from(sessionToken, "utf8");
    if (
      incomingBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(incomingBuf, expectedBuf)
    ) {
      return {
        allowed: false,
        statusCode: 403,
        reason: "Missing or invalid X-VP-Session-Token."
      };
    }
  }

  return { allowed: true };
}

async function readJsonBody(
  req: http.IncomingMessage,
  maxBytes = 10 * 1024 * 1024
): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw new Error(`Request body exceeds ${Math.round(maxBytes / (1024 * 1024))}MB limit.`);
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

function sendJson(res: http.ServerResponse, statusCode: number, data: unknown): void {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(body);
}

async function serveSafeStaticFile(
  res: http.ServerResponse,
  baseDir: string,
  subPath: string
): Promise<void> {
  let decoded: string;
  try {
    decoded = decodeURIComponent(subPath);
  } catch {
    sendJson(res, 400, { error: "Malformed URI encoding." });
    return;
  }

  if (decoded.includes("\0") || decoded.includes("..")) {
    sendJson(res, 403, { error: "Path traversal blocked." });
    return;
  }

  const normalizedRel = decoded.replace(/^[/\\]+/, "");
  const resolved = path.resolve(baseDir, normalizedRel);
  const relCheck = path.relative(baseDir, resolved);
  if (relCheck.startsWith("..") || path.isAbsolute(relCheck)) {
    sendJson(res, 403, { error: "Path escaped static directory." });
    return;
  }

  try {
    const stat = await fs.stat(resolved);
    if (!stat.isFile()) {
      sendJson(res, 404, { error: "File not found." });
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    const contentType = MIME_MAP[ext] ?? "application/octet-stream";
    const buf = await fs.readFile(resolved);
    res.writeHead(200, {
      "Content-Type": contentType,
      "Cache-Control": baseDir.includes("three") ? "public, max-age=3600" : "no-cache"
    });
    res.end(buf);
  } catch {
    sendJson(res, 404, { error: "Static asset not found." });
  }
}

export async function startOfficeServer(
  opts: OfficeServerOptions = {}
): Promise<RunningOfficeServer> {
  const rootDir = path.resolve(opts.rootDir ?? process.cwd());
  const host = opts.host ?? "127.0.0.1";
  const requestedPort = opts.port ?? 4173;
  const uiDir = opts.uiDir ?? DEFAULT_UI_DIR;
  const threeDir = opts.threeDir ?? DEFAULT_THREE_DIR;
  const eventBus = new OfficeEventBus();

  await fs.mkdir(path.resolve(rootDir, "workspace", "brands"), { recursive: true });

  let daemonTimer: NodeJS.Timeout | null = null;
  let daemonCycleInFlight = false;
  let daemonIntervalMinutes = 60;
  let daemonRestoredEvent: ReturnType<OfficeEventBus["emitEvent"]> | null = null;
  let boundPort = requestedPort;
  const sessionToken = crypto.randomBytes(24).toString("hex");
  const sessionTokenFilePath = await writeUserOnlySessionTokenFile(rootDir, sessionToken);
  const activeSseResponses = new Set<http.ServerResponse>();

  function armDaemonInterval(intervalMinutes: number, fallbackBrand: string): void {
    if (daemonTimer) {
      clearInterval(daemonTimer);
      daemonTimer = null;
    }
    daemonIntervalMinutes = Math.max(1, Math.floor(Number(intervalMinutes) || 60));
    daemonTimer = setInterval(() => {
      if (daemonCycleInFlight) return;
      daemonCycleInFlight = true;
      runAutopilotCycleOnce(rootDir)
        .then((summary) => {
          eventBus.emitEvent("autopilot_cycle", summary.activeBrand, {
            phase: "COMPLETED",
            summary
          });
        })
        .catch(async (err) => {
          const currentBrand = (await resolveActiveBrandOrNull(rootDir)) ?? fallbackBrand;
          eventBus.emitEvent("autopilot_cycle", currentBrand, {
            phase: "ERROR",
            error: err instanceof Error ? err.message : String(err)
          });
        })
        .finally(() => {
          daemonCycleInFlight = false;
        });
    }, daemonIntervalMinutes * 60_000);
    daemonTimer.unref?.();
  }

  const server = http.createServer(async (req, res) => {
    try {
      const reqUrl = new URL(req.url ?? "/", `http://${host}`);
      const pathname = reqUrl.pathname;
      const method = req.method ?? "GET";

      if (pathname.startsWith("/api/")) {
        const sec = verifyLocalApiSecurity(req, boundPort, sessionToken);
        if (!sec.allowed) {
          sendJson(res, sec.statusCode, { error: sec.reason });
          return;
        }
      }

      if (
        await handleSkillsAndRosterGetRoute({
          method,
          pathname,
          reqUrl,
          rootDir,
          req,
          res,
          readJsonBody
        })
      ) {
        return;
      }

      // 1. Live Server-Sent Events Stream
      if (method === "GET" && pathname === "/api/events") {
        const activeBrand = (await resolveActiveBrandOrNull(rootDir)) ?? "uninitialized";
        res.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive"
        });
        activeSseResponses.add(res);

        const initialEvt = {
          type: "connected",
          timestamp: new Date().toISOString(),
          brandSlug: activeBrand,
          payload: {
            autopilotDaemonRunning: daemonTimer !== null,
            autopilotIntervalMinutes: daemonIntervalMinutes,
            recentEvents: eventBus.getRecentEvents().slice(0, 10)
          }
        };
        res.write(`data: ${JSON.stringify(initialEvt)}\n\n`);
        if (daemonTimer !== null && daemonRestoredEvent) {
          res.write(`data: ${JSON.stringify(daemonRestoredEvent)}\n\n`);
        }

        const unsubscribe = eventBus.subscribe((evt) => {
          res.write(`data: ${JSON.stringify(evt)}\n\n`);
        });

        const heartbeat = setInterval(() => {
          res.write(`: heartbeat\n\n`);
        }, 15_000);

        req.on("close", () => {
          clearInterval(heartbeat);
          unsubscribe();
          activeSseResponses.delete(res);
        });
        return;
      }

      // 1B. On-Site Pre-Flight System Health Doctor
      if (method === "GET" && pathname === "/api/system/preflight") {
        const nodeMajor = Number(process.versions.node.split(".")[0] ?? "0");
        const globalCfg = await readGlobalConnections(rootDir);
        const [nineRouterProbe, browserProbe] = await Promise.all([
          globalCfg.llmProvider === "NINEROUTER"
            ? probeNineRouterModels({
                baseUrl: globalCfg.nineRouter.baseUrl,
                apiKey: globalCfg.nineRouter.apiKey
              })
            : Promise.resolve({ reachable: false, models: [] as string[] }),
          probeAll1BrowserProfiles({
            endpointUrl: globalCfg.all1Browser.endpointUrl,
            apiKey: globalCfg.all1Browser.apiKey
          })
        ]);

        sendJson(res, 200, {
          nodeVersion: process.version,
          nodeOk: nodeMajor >= 22,
          workspaceWritable: true,
          llmProvider: globalCfg.llmProvider,
          maxClaudeCallsPerDay: globalCfg.maxClaudeCallsPerDay,
          nineRouter: {
            baseUrl: globalCfg.nineRouter.baseUrl,
            reachable: nineRouterProbe.reachable,
            models: nineRouterProbe.models,
            skippedForClaudeCode: globalCfg.llmProvider === "CLAUDE_CODE"
          },
          all1Browser: {
            endpointUrl: globalCfg.all1Browser.endpointUrl,
            reachable: browserProbe.reachable,
            liveChromeProfiles: browserProbe.profiles
          }
        });
        return;
      }

      // 2. Full Office State Snapshot (Supports Clean First-Run Setup Mode!)
      if (method === "GET" && pathname === "/api/state") {
        const [activeBrand, globalCfg] = await Promise.all([
          resolveActiveBrandOrNull(rootDir),
          readGlobalConnections(rootDir)
        ]);
        if (!activeBrand) {
          sendJson(res, 200, {
            needsFirstTimeSetup: true,
            activeBrand: null,
            llmProvider: globalCfg.llmProvider,
            autopilotDaemonRunning: daemonTimer !== null,
            autopilotIntervalMinutes: daemonIntervalMinutes,
            brands: [],
            snapshot: null,
            recentEvents: eventBus.getRecentEvents().slice(0, 15)
          });
          return;
        }

        const [brands, snapshot] = await Promise.all([
          listBrandsSummary(rootDir),
          readBrandFullSnapshot(rootDir, activeBrand)
        ]);
        sendJson(res, 200, {
          needsFirstTimeSetup: false,
          activeBrand,
          llmProvider: globalCfg.llmProvider,
          autopilotDaemonRunning: daemonTimer !== null,
          autopilotIntervalMinutes: daemonIntervalMinutes,
          brands,
          snapshot,
          recentEvents: eventBus.getRecentEvents().slice(0, 15)
        });
        return;
      }

      // 2B. Explicit Demo Brand Bootstrap & Brand Delete / Clean Reset
      if (method === "POST" && pathname === "/api/demo/bootstrap") {
        const demoSlug = await bootstrapDemoBrand(rootDir);
        const [brands, snapshot] = await Promise.all([
          listBrandsSummary(rootDir),
          readBrandFullSnapshot(rootDir, demoSlug)
        ]);
        eventBus.emitEvent("brand_created", demoSlug, {
          brandName: snapshot.brandContext.brandName
        });
        sendJson(res, 200, {
          needsFirstTimeSetup: false,
          activeBrand: demoSlug,
          brands,
          snapshot
        });
        return;
      }

      if (method === "POST" && pathname === "/api/brands/delete") {
        const body = await readJsonBody(req);
        const slug = String(body.brandSlug ?? "").trim();
        const delResult = await deleteBrandSafely(rootDir, slug);
        if (delResult.needsFirstTimeSetup || !delResult.remainingActiveBrand) {
          sendJson(res, 200, {
            needsFirstTimeSetup: true,
            activeBrand: null,
            brands: [],
            snapshot: null
          });
          return;
        }
        const [brands, snapshot] = await Promise.all([
          listBrandsSummary(rootDir),
          readBrandFullSnapshot(rootDir, delResult.remainingActiveBrand)
        ]);
        sendJson(res, 200, {
          needsFirstTimeSetup: false,
          activeBrand: delResult.remainingActiveBrand,
          brands,
          snapshot
        });
        return;
      }

      if (method === "POST" && pathname === "/api/workspace/reset-clean") {
        await resetAllBrandsClean(rootDir);
        sendJson(res, 200, {
          needsFirstTimeSetup: true,
          activeBrand: null,
          brands: [],
          snapshot: null
        });
        return;
      }

      // 3. Switch Active Brand (Recolors 3D Office Instantly)
      if (method === "POST" && pathname === "/api/brands/switch") {
        const body = await readJsonBody(req);
        const slug = String(body.brandSlug ?? "").trim();
        await setActiveBrand(rootDir, slug);
        const [brands, snapshot] = await Promise.all([
          listBrandsSummary(rootDir),
          readBrandFullSnapshot(rootDir, slug)
        ]);
        eventBus.emitEvent("brand_switched", slug, {
          brandName: snapshot.brandContext.brandName,
          primaryHex: snapshot.brandContext.voiceAndVisuals.hexColors.primary,
          industryPack: snapshot.brandContext.funnelBlueprint.industryPack
        });
        sendJson(res, 200, { activeBrand: slug, brands, snapshot });
        return;
      }

      // 4. Web Brand Onboarding Step 1: Auto-Recon + Structured SKUs + Uploaded Files (Website Optional!)
      if (method === "POST" && pathname === "/api/brands/recon-preview") {
        const body = await readJsonBody(req);
        const slug = String(body.brandSlug ?? "").trim();
        const websiteUrl = body.websiteUrl ? String(body.websiteUrl).trim() : undefined;
        const uspText = body.uspText ? String(body.uspText).trim() : "";
        const rawProductNotes = body.rawProductNotes ? String(body.rawProductNotes).trim() : "";

        const paths = await initBrandVault(rootDir, slug);

        const structuredSkus = Array.isArray(body.structuredSkus)
          ? (body.structuredSkus as Array<{ sku?: string; name?: string; priceVnd?: number }>)
          : [];

        const formattedLines: string[] = [];
        if (uspText) {
          formattedLines.push(`USP: ${uspText}`);
        }
        structuredSkus.forEach((item, idx) => {
          const name = String(item.name ?? "").trim();
          const price = Number(item.priceVnd ?? 0);
          if (name && price > 0) {
            const skuCode =
              item.sku && String(item.sku).trim()
                ? String(item.sku).trim()
                : `SKU-${String(idx + 1).padStart(2, "0")}`;
            formattedLines.push(`- SKU: ${skuCode} | Tên: ${name} | Giá bán: ${price} VND`);
          }
        });
        if (rawProductNotes) {
          formattedLines.push(rawProductNotes);
        }

        if (formattedLines.length > 0) {
          await fs.writeFile(
            path.join(paths.inputDir, "00-web-onboarding-notes.md"),
            formattedLines.join("\n") + "\n",
            "utf8"
          );
        }

        const uploadedFiles = Array.isArray(body.uploadedFiles)
          ? (body.uploadedFiles as Array<{ fileName?: string; content?: string }>)
          : [];
        for (const uf of uploadedFiles.slice(0, 10)) {
          const safeName =
            String(uf.fileName ?? "client-doc.txt").replace(/[^a-zA-Z0-9._-]/g, "_") ||
            "client-doc.txt";
          const ext = path.extname(safeName).toLowerCase();
          const finalName = [".md", ".txt", ".csv", ".json"].includes(ext)
            ? safeName
            : `${safeName}.txt`;
          const content = String(uf.content ?? "").trim();
          if (content) {
            await fs.writeFile(path.join(paths.inputDir, finalName), content + "\n", "utf8");
          }
        }

        const audit = await runBrandAutoRecon(paths.brandRoot, { websiteUrl });
        const selection = selectFunnelAndDeltaQuiz(audit);
        sendJson(res, 200, {
          brandSlug: slug,
          audit,
          funnelBlueprint: selection.funnelBlueprint,
          deltaQuestions: selection.deltaQuestions
        });
        return;
      }

      // 5. Web Brand Onboarding Step 2: Compile Brand Brain + Custom Primary Color + Switch
      if (method === "POST" && pathname === "/api/brands/compile") {
        const body = await readJsonBody(req);
        const slug = String(body.brandSlug ?? "").trim();
        const websiteUrl = body.websiteUrl ? String(body.websiteUrl).trim() : undefined;
        const primaryHexRaw = body.primaryHex ? String(body.primaryHex).trim() : undefined;

        const paths = await initBrandVault(rootDir, slug);
        const audit = await runBrandAutoRecon(paths.brandRoot, { websiteUrl });

        const quizAnswers: QuizAnswers = {
          brandSlug: slug,
          brandNameOverride: body.brandNameOverride ? String(body.brandNameOverride).trim() : undefined,
          uspOverride: body.uspOverride ? String(body.uspOverride).trim() : undefined,
          cogsRatio: body.cogsRatio !== undefined ? Number(body.cogsRatio) : undefined,
          codReturnRate: body.codReturnRate !== undefined ? Number(body.codReturnRate) : undefined,
          replenishmentCycleDays:
            body.replenishmentCycleDays !== undefined && body.replenishmentCycleDays !== null
              ? Number(body.replenishmentCycleDays)
              : undefined,
          ahaMomentMilestone: body.ahaMomentMilestone ? String(body.ahaMomentMilestone) : undefined,
          primaryConversionChannels: Array.isArray(body.primaryConversionChannels)
            ? (body.primaryConversionChannels as QuizAnswers["primaryConversionChannels"])
            : ["ALL1_CHAT"],
          bannedWords: Array.isArray(body.bannedWords)
            ? body.bannedWords.map((w) => String(w).trim()).filter(Boolean)
            : [],
          teamReviewerMode:
            body.teamReviewerMode === "SOLO_FOUNDER" ||
            body.teamReviewerMode === "SMALL_TEAM" ||
            body.teamReviewerMode === "FULL_TEAM"
              ? body.teamReviewerMode
              : "FULL_TEAM"
        };

        const compiled = await compileBrandBrain(paths.brandRoot, audit, quizAnswers);

        if (primaryHexRaw && /^#[0-9A-Fa-f]{6}$/.test(primaryHexRaw)) {
          compiled.brandContext.voiceAndVisuals.hexColors.primary = primaryHexRaw.toUpperCase();
          await fs.writeFile(
            compiled.brandContextPath,
            JSON.stringify(compiled.brandContext, null, 2),
            "utf8"
          );
          await fs.writeFile(
            path.join(paths.ssotDir, "04-brand-voice-and-visuals.md"),
            `# 04. Giọng Văn, Nhận Diện & Từ Cấm\n- Cấp kiểm duyệt: ${compiled.brandContext.complianceLevel}\n- Màu chính: ${compiled.brandContext.voiceAndVisuals.hexColors.primary}\n- Từ cấm riêng: ${compiled.brandContext.voiceAndVisuals.bannedWords.join(", ") || "(Không)"}\n`,
            "utf8"
          );
        }

        await exportAll1ChatKnowledgeBase(paths.brandRoot);
        await createDefaultStarterBatchForBrand(paths.brandRoot, compiled.brandContext);
        await setActiveBrand(rootDir, slug);

        if (body.autonomySetup && typeof body.autonomySetup === "object") {
          await updateAutonomyByOwner(
            paths.brandRoot,
            "SETUP",
            body.autonomySetup,
            "Thiết lập quyền tự động lần đầu từ Trình Định Hình Web 4 Bước"
          );
        }

        if (body.browserProfileId || body.targetPageUrl) {
          await saveTwoTierConnections(rootDir, slug, {
            brand: {
              browserProfileId: String(body.browserProfileId ?? ""),
              browserProfileName: String(body.browserProfileName ?? ""),
              targetPageUrl: String(body.targetPageUrl ?? "")
            }
          });
        }

        const [brands, snapshot] = await Promise.all([
          listBrandsSummary(rootDir),
          readBrandFullSnapshot(rootDir, slug)
        ]);

        eventBus.emitEvent("brand_created", slug, {
          brandName: snapshot.brandContext.brandName,
          primaryHex: snapshot.brandContext.voiceAndVisuals.hexColors.primary,
          industryPack: snapshot.brandContext.funnelBlueprint.industryPack
        });

        sendJson(res, 200, { activeBrand: slug, brands, snapshot });
        return;
      }

      // 6. Resolve Owner Inbox Escalation (Approve / Reject)
      if (method === "POST" && pathname === "/api/inbox/resolve") {
        const body = await readJsonBody(req);
        const activeBrand = await getActiveBrand(rootDir);
        const { brandRoot } = getBrandPaths(rootDir, activeBrand);
        const escalationId = String(body.escalationId ?? "");
        const decision = body.decision === "REJECTED" ? "REJECTED" : "APPROVED";
        const note = body.note ? String(body.note) : undefined;

        const resolved = await resolveOwnerEscalation(brandRoot, escalationId, decision, note);
        eventBus.emitEvent("inbox_updated", activeBrand, {
          escalationId,
          decision,
          agentId: "cao",
          motion: "APPROVAL_PILLAR_CONFIRMED"
        });
        const snapshot = await readBrandFullSnapshot(rootDir, activeBrand);
        sendJson(res, 200, { resolved, snapshot });
        return;
      }

      // 7. Send Direct Owner Command to CAO from Web 3D Office
      if (method === "POST" && pathname === "/api/inbox/command") {
        const body = await readJsonBody(req);
        const activeBrand = await getActiveBrand(rootDir);
        const { brandRoot } = getBrandPaths(rootDir, activeBrand);
        const text = String(body.text ?? "").trim();
        if (!text) {
          sendJson(res, 400, { error: "Command text is required." });
          return;
        }
        const budgetVnd = body.budgetVnd !== undefined ? Number(body.budgetVnd) : 3_000_000;

        const command = await enqueueRemoteOwnerCommand(brandRoot, text, "WEB_OFFICE");
        const routing = await createGoalPlan(brandRoot, {
          objective: text,
          deadlineIso: new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10),
          budgetVnd,
          constraints: "Tuân thủ tuyệt đối SSOT, Nghị định 38 và trần cắt lỗ TCPL",
          doneDefinition: "Đạt điểm chấm chéo >= 8.0/10 và xuất đủ gói kịch bản + nháp PAUSED",
          approvalGates: ["Owner duyệt trước khi kích hoạt ngân sách thật"]
        });

        eventBus.emitEvent("command_routed", activeBrand, {
          commandText: text,
          tasks: routing.tasks
        });

        const snapshot = await readBrandFullSnapshot(rootDir, activeBrand);
        sendJson(res, 200, { command, routing, snapshot });
        return;
      }

      // 8. Edit SSOT Markdown Safely with Automatic .history Backup
      if (method === "POST" && pathname === "/api/ssot/update") {
        const body = await readJsonBody(req);
        const activeBrand = await getActiveBrand(rootDir);
        const fileName = String(body.fileName ?? "");
        const content = String(body.content ?? "");

        const result = await updateBrandSsotFileSafely(rootDir, activeBrand, fileName, content);
        eventBus.emitEvent("ssot_updated", activeBrand, {
          fileName,
          clean: result.brainLint.clean,
          agentId: "agent_01_brand_architect"
        });
        const snapshot = await readBrandFullSnapshot(rootDir, activeBrand);
        sendJson(res, 200, { ...result, snapshot });
        return;
      }

      // 9. Upload & Diagnose Meta Ads CSV Directly in Browser
      if (method === "POST" && pathname === "/api/ads/diagnose-csv") {
        const body = await readJsonBody(req);
        const activeBrand = await getActiveBrand(rootDir);
        const { brandRoot } = getBrandPaths(rootDir, activeBrand);
        const csvContent = String(body.csvContent ?? "");
        if (!csvContent.trim()) {
          sendJson(res, 400, { error: "csvContent is empty." });
          return;
        }
        const tcplOverride =
          body.tcplOverride !== undefined && Number(body.tcplOverride) > 0
            ? Number(body.tcplOverride)
            : undefined;

        const diag = await diagnoseBrandMetaAdsFromCsv(brandRoot, csvContent, { tcplOverride });
        let escalationsTriggered = 0;
        for (const dec of diag.decisions) {
          if (
            dec.action === "COST_KILL_NEW_CREATIVE" ||
            dec.action === "ABANDON_CONCEPT" ||
            dec.action === "HOLD_NO_REPLACEMENT_YET"
          ) {
            await enqueueOwnerEscalation(brandRoot, {
              type: "LIVE_AD_BUDGET_OR_LOSS_BREACH",
              title: `Cảnh báo Ads [${dec.cellId ?? dec.adId}] cần duyệt (${dec.action})`,
              summary: dec.rationale
            });
            escalationsTriggered++;
          }
        }

        eventBus.emitEvent("ads_diagnosed", activeBrand, {
          tcplUsed: diag.tcplUsed,
          decisionCount: diag.decisions.length,
          escalationsTriggered
        });

        const snapshot = await readBrandFullSnapshot(rootDir, activeBrand);
        sendJson(res, 200, {
          tcplUsed: diag.tcplUsed,
          decisions: diag.decisions,
          escalationsTriggered,
          snapshot
        });
        return;
      }

      // 10. Download Latest 5-Hook WorkFlow Batch CSV (UTF-8 BOM)
      if (method === "GET" && pathname === "/api/workflow/latest-csv") {
        const activeBrand = await getActiveBrand(rootDir);
        const paths = getBrandPaths(rootDir, activeBrand);
        const snapshot = await readBrandFullSnapshot(rootDir, activeBrand);
        if (!snapshot.latestWorkflowCsvFile) {
          sendJson(res, 404, { error: "No workflow CSV batch available yet." });
          return;
        }
        const csvAbs = path.join(paths.workflowBatchesDir, snapshot.latestWorkflowCsvFile);
        const buf = await fs.readFile(csvAbs);
        res.writeHead(200, {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${snapshot.latestWorkflowCsvFile}"`
        });
        res.end(buf);
        return;
      }

      // 10B. Playable 9:16 Bang-Motion HTML Promo Preview
      if (method === "GET" && pathname === "/api/studio/motion-promo") {
        const activeBrand = await getActiveBrand(rootDir);
        const paths = getBrandPaths(rootDir, activeBrand);
        const snapshot = await readBrandFullSnapshot(rootDir, activeBrand);
        const promo = await generateBrandMotionPromoHtml(paths.brandRoot, snapshot.brandContext);
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
        res.end(promo.html);
        return;
      }

      // 10C. Propose 3 Visual Directions & 3:4 Carousel via Look Ledger
      if (method === "POST" && pathname === "/api/studio/carousel-propose") {
        const body = await readJsonBody(req);
        const activeBrand = await getActiveBrand(rootDir);
        const paths = getBrandPaths(rootDir, activeBrand);
        const snapshot = await readBrandFullSnapshot(rootDir, activeBrand);
        const stage = (body.awarenessStage as AwarenessStage) || "PROBLEM_AWARE";
        const result = await proposeThreeVisualDirectionsAndPick(paths.brandRoot, {
          awarenessStage: stage,
          productName: snapshot.brandContext.products[0]?.name ?? snapshot.brandContext.brandName,
          primaryHex: snapshot.brandContext.voiceAndVisuals.hexColors.primary
        });
        sendJson(res, 200, result);
        return;
      }

      // 10D. 4-State Multi-Platform Evidence Audit (Claude Ads distilled)
      if (method === "POST" && pathname === "/api/ads/audit-4state") {
        const body = await readJsonBody(req);
        const platform: AdAuditPlatform =
          body.platform === "GOOGLE" || body.platform === "META" ? body.platform : "TIKTOK";
        const report = auditAdAccountWith4StateEvidence({
          platform,
          creativesInAdGroup: body.creativesInAdGroup !== undefined ? Number(body.creativesInAdGroup) : 4,
          aspectRatio: "9:16",
          hookRate2s: body.hookRate2s !== undefined ? Number(body.hookRate2s) : 0.29,
          safeZoneCleared: true,
          usesSparkOrExistingPost: true,
          frequency: 1.9,
          conversionTrackingVerified: true
        });
        sendJson(res, 200, report);
        return;
      }

      // 10E. 2-Tier Connections Manager (Global Machine + Isolated Per-Brand; works even before first brand!)
      if (method === "GET" && pathname === "/api/connections") {
        const activeBrand = await resolveActiveBrandOrNull(rootDir);
        const view = await getMaskedConnectionsView(rootDir, activeBrand);
        sendJson(res, 200, view);
        return;
      }

      if (method === "POST" && pathname === "/api/connections/save") {
        const body = await readJsonBody(req);
        const activeBrand = await resolveActiveBrandOrNull(rootDir);
        const saved = await saveTwoTierConnections(rootDir, activeBrand, {
          global: body.global as Record<string, unknown> | undefined,
          brand: body.brand as Record<string, unknown> | undefined
        });
        const snapshot = activeBrand ? await readBrandFullSnapshot(rootDir, activeBrand) : null;
        sendJson(res, 200, { connections: saved, snapshot });
        return;
      }

      if (method === "POST" && pathname === "/api/connections/probe-9router") {
        const body = await readJsonBody(req);
        const stored = await readGlobalConnections(rootDir);
        const storedBaseUrl = stored.nineRouter.baseUrl.trim().replace(/\/+$/, "");
        const incomingUrlRaw =
          typeof body.baseUrl === "string" && body.baseUrl.trim()
            ? body.baseUrl.trim()
            : storedBaseUrl;
        let baseUrl: string;
        try {
          baseUrl = normalizeHttpEndpoint(incomingUrlRaw);
        } catch (e) {
          sendJson(res, 400, { error: e instanceof Error ? e.message : "Invalid baseUrl" });
          return;
        }
        const rawKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
        const isPlainNewKey = Boolean(rawKey && !rawKey.includes("••••"));
        // P0-2 SSRF Key Leak Guard: NEVER attach stored secret key if target URL differs from saved URL!
        const apiKey = isPlainNewKey
          ? rawKey
          : baseUrl === storedBaseUrl
            ? stored.nineRouter.apiKey
            : "";
        const result = await probeNineRouterModels({ baseUrl, apiKey });
        sendJson(res, 200, result);
        return;
      }

      if (method === "POST" && pathname === "/api/connections/probe-browser") {
        const body = await readJsonBody(req);
        const stored = await readGlobalConnections(rootDir);
        const storedEndpoint = stored.all1Browser.endpointUrl.trim().replace(/\/+$/, "");
        const incomingEndpointRaw =
          typeof body.endpointUrl === "string" && body.endpointUrl.trim()
            ? body.endpointUrl.trim()
            : storedEndpoint;
        let endpointUrl: string;
        try {
          endpointUrl = normalizeHttpEndpoint(incomingEndpointRaw);
        } catch (e) {
          sendJson(res, 400, { error: e instanceof Error ? e.message : "Invalid endpointUrl" });
          return;
        }
        const rawKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
        const isPlainNewKey = Boolean(rawKey && !rawKey.includes("••••"));
        const apiKey = isPlainNewKey
          ? rawKey
          : endpointUrl === storedEndpoint
            ? stored.all1Browser.apiKey
            : "";
        const result = await probeAll1BrowserProfiles({ endpointUrl, apiKey });
        sendJson(res, 200, result);
        return;
      }

      // 10F. Compose Real Post + 5-Hook Batch via 9Router & Optional Auto-Browser Publish
      if (method === "POST" && pathname === "/api/cao/compose-live") {
        const body = await readJsonBody(req);
        const activeBrand = await getActiveBrand(rootDir);
        const directive = String(body.directive ?? "").trim();
        if (!directive) {
          sendJson(res, 400, { error: "Vui lòng nhập yêu cầu/chủ đề cho CAO." });
          return;
        }
        const result = await composeBrandDraftVia9Router(rootDir, activeBrand, {
          directive,
          autoPublishIfPassed: Boolean(body.autoPublishIfPassed)
        });
        eventBus.emitEvent("command_routed", activeBrand, {
          commandText: `[9Router Live] ${directive}`,
          cellId: result.draft.cellId,
          status: result.draft.status
        });
        const snapshot = await readBrandFullSnapshot(rootDir, activeBrand);
        sendJson(res, 200, { ...result, snapshot });
        return;
      }

      // 10G. Execute 100% Browser-Native UI Post via All1 Browser (Supports <=150MB MP4 + Images)
      if (method === "POST" && pathname === "/api/browser/publish-draft") {
        const body = await readJsonBody(req, 220 * 1024 * 1024);
        const draftId = typeof body.draftId === "string" ? body.draftId.trim() : "";
        if (!draftId) {
          sendJson(res, 400, {
            error:
              "MISSING_DRAFT_ID: Bắt buộc truyền trường draftId khi gọi /api/browser/publish-draft (không tự chọn nháp mới nhất)."
          });
          return;
        }
        const activeBrand = await getActiveBrand(rootDir);
        const mediaFiles = Array.isArray(body.mediaFiles)
          ? (body.mediaFiles as StagedMediaUpload[])
          : [];
        const result = await publishWebDraftViaBrowser(rootDir, activeBrand, {
          draftId,
          expectedContentHash:
            typeof body.expectedContentHash === "string" ? body.expectedContentHash : undefined,
          captionOverride: typeof body.captionOverride === "string" ? body.captionOverride : undefined,
          firstCommentOverride:
            typeof body.firstCommentOverride === "string" ? body.firstCommentOverride : undefined,
          mediaFiles
        });
        eventBus.emitEvent("autopilot_cycle", activeBrand, {
          phase: "BROWSER_NATIVE_PUBLISHED",
          postUrl: result.publishResult.postUrl,
          status: result.publishResult.status
        });
        const snapshot = await readBrandFullSnapshot(rootDir, activeBrand);
        sendJson(res, 200, { ...result, snapshot });
        return;
      }

      if (method === "POST" && pathname === "/api/browser/recheck-draft-run") {
        const body = await readJsonBody(req);
        const draftId = typeof body.draftId === "string" ? body.draftId.trim() : "";
        if (!draftId) {
          sendJson(res, 400, { error: "MISSING_DRAFT_ID: Bắt buộc truyền draftId khi kiểm tra lại." });
          return;
        }
        const activeBrand = await getActiveBrand(rootDir);
        const rechecked = await recheckUnconfirmedDraftRun(rootDir, activeBrand, { draftId });
        const snapshot = await readBrandFullSnapshot(rootDir, activeBrand);
        sendJson(res, 200, { ...rechecked, snapshot });
        return;
      }

      if (method === "POST" && pathname === "/api/browser/mark-unpublished") {
        const body = await readJsonBody(req);
        const draftId = typeof body.draftId === "string" ? body.draftId.trim() : "";
        if (!draftId) {
          sendJson(res, 400, { error: "MISSING_DRAFT_ID: Bắt buộc truyền draftId khi đánh dấu chưa đăng." });
          return;
        }
        const activeBrand = await getActiveBrand(rootDir);
        const { brandRoot } = getBrandPaths(rootDir, activeBrand);
        const draft = await markDraftAsUnpublished(brandRoot, draftId);
        const snapshot = await readBrandFullSnapshot(rootDir, activeBrand);
        sendJson(res, 200, { draft, snapshot });
        return;
      }

      // 10H. Pull Read-Only Meta Ads Insights (Solely Reading Metrics for TCPL Doctor)
      if (method === "POST" && pathname === "/api/ads/pull-readonly") {
        const body = await readJsonBody(req);
        const activeBrand = await getActiveBrand(rootDir);
        const tcplOverride =
          body.tcplOverride !== undefined && Number(body.tcplOverride) > 0
            ? Number(body.tcplOverride)
            : undefined;
        const diag = await pullAndDiagnoseMetaAdsReadOnly(rootDir, activeBrand, {
          datePreset: typeof body.datePreset === "string" ? body.datePreset : "last_14d",
          tcplOverride
        });
        eventBus.emitEvent("ads_diagnosed", activeBrand, {
          tcplUsed: diag.tcplUsed,
          decisionCount: diag.decisions.length,
          escalationsTriggered: diag.escalationsTriggered
        });
        const snapshot = await readBrandFullSnapshot(rootDir, activeBrand);
        sendJson(res, 200, { ...diag, snapshot });
        return;
      }

      // 10I. Per-Agent Isolated Workspace, Playbook Diff, Schedule, Draft Queue Review, Voice & Self-Test
      if (method === "GET" && pathname === "/api/competitors") {
        const activeBrand = await getActiveBrand(rootDir);
        const { exists, data } = await readBrandCompetitors(rootDir, activeBrand);
        sendJson(res, 200, { activeBrand, exists, ...data });
        return;
      }

      if (method === "POST" && pathname === "/api/competitors/exclude") {
        const body = await readJsonBody(req);
        const activeBrand = await getActiveBrand(rootDir);
        const domainOrUrl = String(body.domain ?? body.url ?? "").trim();
        if (!domainOrUrl) {
          sendJson(res, 400, { error: "MISSING_DOMAIN: Bắt buộc truyền domain hoặc url đối thủ cần gạch." });
          return;
        }
        const resEx = await excludeCompetitorByOwner(rootDir, activeBrand, domainOrUrl, "OWNER_UI");
        sendJson(res, 200, { activeBrand, ...resEx });
        return;
      }

      if (method === "GET" && pathname === "/api/news") {
        const activeBrand = await getActiveBrand(rootDir);
        const [dueState, sourcesState, latestBrief] = await Promise.all([
          checkNewsBriefDue(rootDir, activeBrand),
          readBrandNewsSources(rootDir, activeBrand),
          readLatestUsableNewsBriefForContent(rootDir, activeBrand)
        ]);
        sendJson(res, 200, {
          activeBrand,
          due: dueState.due,
          dateYmd: dueState.dateYmd,
          excluded: sourcesState.data.excluded,
          latestBrief
        });
        return;
      }

      if (method === "POST" && pathname === "/api/news/exclude") {
        const body = await readJsonBody(req);
        const activeBrand = await getActiveBrand(rootDir);
        const domainOrUrl = String(body.domain ?? body.url ?? "").trim();
        if (!domainOrUrl) {
          sendJson(res, 400, { error: "MISSING_DOMAIN: Bắt buộc truyền domain hoặc url nguồn tin cần gạch." });
          return;
        }
        const resEx = await excludeNewsSourceByOwner(rootDir, activeBrand, domainOrUrl, "OWNER_UI");
        sendJson(res, 200, { activeBrand, ...resEx });
        return;
      }

      if (method === "GET" && pathname === "/api/agents/workspace") {
        const activeBrand = await getActiveBrand(rootDir);
        const { brandRoot } = getBrandPaths(rootDir, activeBrand);
        const rawAgentId = (reqUrl.searchParams.get("agentId") ?? "agent_03_content_matrix").trim() as SpecialistAgentId;
        if (!AGENT_REGISTRY_SPECS[rawAgentId]) {
          sendJson(res, 400, { error: `Unknown agentId: ${rawAgentId}` });
          return;
        }
        const workspace = await readAgentWorkspaceSnapshot(brandRoot, rawAgentId);
        sendJson(res, 200, { activeBrand, workspace });
        return;
      }

      if (method === "POST" && pathname === "/api/agents/run") {
        const body = await readJsonBody(req);
        const activeBrand = await getActiveBrand(rootDir);
        const agentId = String(body.agentId ?? "agent_03_content_matrix").trim() as SpecialistAgentId;
        if (!AGENT_REGISTRY_SPECS[agentId]) {
          sendJson(res, 400, { error: `Unknown agentId: ${agentId}` });
          return;
        }
        if (body.dataMode !== "REAL" && body.dataMode !== "DEMO") {
          sendJson(res, 400, {
            error:
              'MISSING_DATA_MODE: Trường dataMode ("REAL" | "DEMO") là bắt buộc, không có giá trị mặc định ngầm.'
          });
          return;
        }
        const result = await runSpecialistAgentOnce(rootDir, activeBrand, agentId, {
          dataMode: body.dataMode,
          promptOrUrl: typeof body.promptOrUrl === "string" ? body.promptOrUrl : undefined,
          manualCompetitorRawText:
            typeof body.manualCompetitorRawText === "string"
              ? body.manualCompetitorRawText
              : undefined,
          sampleMessages: Array.isArray(body.sampleMessages)
            ? (body.sampleMessages as Array<{ id?: string; channel?: string; sender: string; text: string }>)
            : undefined,
          targetSites: Array.isArray(body.targetSites)
            ? body.targetSites.map((s) => String(s))
            : undefined,
          trigger: "MANUAL"
        });
        eventBus.emitEvent("command_routed", activeBrand, {
          agentId,
          commandText: `[${agentId}] ${result.runEntry.summary}`
        });
        const snapshot = await readBrandFullSnapshot(rootDir, activeBrand);
        sendJson(res, 200, { ...result, snapshot });
        return;
      }

      if (method === "POST" && pathname === "/api/agents/intake") {
        const body = await readJsonBody(req);
        const activeBrand = await getActiveBrand(rootDir);
        const { brandRoot } = getBrandPaths(rootDir, activeBrand);
        const agentId = String(body.agentId ?? "").trim() as SpecialistAgentId;
        const answers = (body.answers ?? {}) as Record<string, string>;
        const workspace = await saveAgentIntakeAnswers(brandRoot, agentId, answers);
        sendJson(res, 200, { workspace });
        return;
      }

      if (method === "POST" && pathname === "/api/agents/playbook/propose") {
        const body = await readJsonBody(req);
        const activeBrand = await getActiveBrand(rootDir);
        const { brandRoot } = getBrandPaths(rootDir, activeBrand);
        const agentId = String(body.agentId ?? "").trim() as SpecialistAgentId;
        const feedbackText = String(body.feedbackText ?? "");
        const proposal = await proposeAgentPlaybookUpdate(brandRoot, agentId, feedbackText);
        const workspace = await readAgentWorkspaceSnapshot(brandRoot, agentId);
        sendJson(res, 200, { proposal, workspace });
        return;
      }

      if (method === "POST" && pathname === "/api/agents/playbook/resolve") {
        const body = await readJsonBody(req);
        const activeBrand = await getActiveBrand(rootDir);
        const { brandRoot } = getBrandPaths(rootDir, activeBrand);
        const agentId = String(body.agentId ?? "").trim() as SpecialistAgentId;
        const proposalId = String(body.proposalId ?? "");
        const decision = body.decision === "REJECT" ? "REJECT" : "ACCEPT";
        const workspace = await resolveAgentPlaybookProposal(
          brandRoot,
          agentId,
          proposalId,
          decision
        );
        sendJson(res, 200, { workspace });
        return;
      }

      if (method === "POST" && pathname === "/api/agents/schedule") {
        const body = await readJsonBody(req);
        const activeBrand = await getActiveBrand(rootDir);
        const { brandRoot } = getBrandPaths(rootDir, activeBrand);
        const agentId = String(body.agentId ?? "").trim() as SpecialistAgentId;

        const [globalCfg, prevWorkspace] = await Promise.all([
          readGlobalConnections(rootDir),
          readAgentWorkspaceSnapshot(brandRoot, agentId)
        ]);
        const nextEnabled =
          body.enabled !== undefined ? Boolean(body.enabled) : prevWorkspace.schedule.enabled;
        const nextMode =
          body.mode === "DAILY_CLOCK" ||
          body.mode === "INTERVAL_MINUTES" ||
          body.mode === "MANUAL_ONLY"
            ? body.mode
            : prevWorkspace.schedule.mode;

        if (
          globalCfg.llmProvider === "CLAUDE_CODE" &&
          nextEnabled &&
          nextMode !== "MANUAL_ONLY" &&
          (!prevWorkspace.schedule.enabled || prevWorkspace.schedule.mode === "MANUAL_ONLY") &&
          body.confirmParallelClaudeSchedule !== true
        ) {
          sendJson(res, 409, {
            code: "PARALLEL_CLAUDE_SCHEDULE_CONFIRMATION_REQUIRED",
            requiresSecondConfirmation: true,
            error:
              "CẢNH BÁO CHẠY SONG SONG: Đang dùng nhà cung cấp CLAUDE_CODE — bật lịch của agent cũ sẽ chạy song song với lệnh /vp-chay, gây tốn lượt gói Claude Max và có thể đăng trùng nội dung. Hãy xác nhận lần 2 để tiếp tục."
          });
          return;
        }

        const schedule = await updateAgentSchedule(brandRoot, agentId, {
          enabled: body.enabled !== undefined ? Boolean(body.enabled) : undefined,
          mode:
            body.mode === "DAILY_CLOCK" ||
            body.mode === "INTERVAL_MINUTES" ||
            body.mode === "MANUAL_ONLY"
              ? body.mode
              : undefined,
          dailyTimeHHMM: typeof body.dailyTimeHHMM === "string" ? body.dailyTimeHHMM : undefined,
          intervalMinutes:
            body.intervalMinutes !== undefined ? Number(body.intervalMinutes) : undefined,
          catchUpOnBoot: body.catchUpOnBoot !== undefined ? Boolean(body.catchUpOnBoot) : undefined
        });
        const workspace = await readAgentWorkspaceSnapshot(brandRoot, agentId);
        sendJson(res, 200, { schedule, workspace });
        return;
      }

      if (method === "POST" && pathname === "/api/drafts/review") {
        const body = await readJsonBody(req);
        const activeBrand = await getActiveBrand(rootDir);
        const { brandRoot } = getBrandPaths(rootDir, activeBrand);
        const draftId = String(body.draftId ?? "").trim();
        const decision =
          body.decision === "EDIT_AND_APPROVE" || body.decision === "REJECT"
            ? body.decision
            : "APPROVE";
        const reviewed = await reviewDraftInQueue(brandRoot, {
          draftId,
          decision,
          editedCaption: typeof body.editedCaption === "string" ? body.editedCaption : undefined,
          editedFirstComment:
            typeof body.editedFirstComment === "string" ? body.editedFirstComment : undefined,
          rejectionReason:
            typeof body.rejectionReason === "string" ? body.rejectionReason : undefined
        });
        await reconcileDraftWaitingEscalations(brandRoot).catch(() => 0);
        eventBus.emitEvent("inbox_updated", activeBrand, {
          draftId: reviewed.draft.draftId,
          decision
        });
        const snapshot = await readBrandFullSnapshot(rootDir, activeBrand);
        sendJson(res, 200, { ...reviewed, snapshot });
        return;
      }

      if (method === "POST" && pathname === "/api/inbox/snooze") {
        const body = await readJsonBody(req);
        const activeBrand = await getActiveBrand(rootDir);
        const { brandRoot } = getBrandPaths(rootDir, activeBrand);
        const escalationId = String(body.escalationId ?? "");
        const snoozeHours = Number(body.snoozeHours ?? 24);
        const snoozed = await snoozeOwnerEscalation(brandRoot, escalationId, snoozeHours);
        const snapshot = await readBrandFullSnapshot(rootDir, activeBrand);
        sendJson(res, 200, { snoozed, snapshot });
        return;
      }

      if (method === "POST" && pathname === "/api/voice/samples") {
        const body = await readJsonBody(req);
        const activeBrand = await getActiveBrand(rootDir);
        const { brandRoot } = getBrandPaths(rootDir, activeBrand);
        const content = String(body.content ?? "").trim();
        if (!content) {
          sendJson(res, 400, { error: "Vui lòng nhập mẫu bài viết hoặc tin nhắn thật của chủ doanh nghiệp." });
          return;
        }
        const voiceProfile = await addGoldVoiceSample(brandRoot, {
          title: String(body.title ?? "mau-giong-that"),
          content,
          channel: typeof body.channel === "string" ? body.channel : "FANPAGE"
        });
        const snapshot = await readBrandFullSnapshot(rootDir, activeBrand);
        sendJson(res, 200, { voiceProfile, snapshot });
        return;
      }

      if (method === "GET" && pathname === "/api/autonomy") {
        const activeBrand = await getActiveBrand(rootDir);
        const { brandRoot } = getBrandPaths(rootDir, activeBrand);
        const state = await readBrandAutonomy(brandRoot);
        sendJson(res, 200, { activeBrand, ...state });
        return;
      }

      if (method === "POST" && pathname === "/api/autonomy/update") {
        const body = await readJsonBody(req);
        const activeBrand = await getActiveBrand(rootDir);
        const { brandRoot } = getBrandPaths(rootDir, activeBrand);
        const autonomy = await updateAutonomyByOwner(
          brandRoot,
          "OWNER_UI",
          body,
          typeof body.changeNote === "string" ? body.changeNote : undefined
        );
        const snapshot = await readBrandFullSnapshot(rootDir, activeBrand);
        sendJson(res, 200, { activeBrand, autonomy, snapshot });
        return;
      }

      if (method === "POST" && pathname === "/api/autonomy/emergency-stop") {
        const activeBrand = await getActiveBrand(rootDir);
        const { brandRoot } = getBrandPaths(rootDir, activeBrand);
        const stopped = await executeEmergencyStopForBrand(brandRoot, "OWNER_UI");
        const snapshot = await readBrandFullSnapshot(rootDir, activeBrand);
        sendJson(res, 200, { activeBrand, ...stopped, snapshot });
        return;
      }

      if (method === "POST" && pathname === "/api/system/selftest") {
        const report = await runHandoverSelfTestSuite();
        sendJson(res, 200, report);
        return;
      }

      // 10J. Shared Memory Review Queue, Conflict Resolution & One-Click Undo (Step 4)
      if (method === "GET" && pathname === "/api/memory/queue") {
        const activeBrand = await getActiveBrand(rootDir);
        const queue = await listMemoryReviewQueue({ rootDir, brandSlug: activeBrand });
        sendJson(res, 200, { activeBrand, queue });
        return;
      }

      if (method === "POST" && pathname === "/api/memory/approve") {
        const body = await readJsonBody(req);
        const activeBrand = await getActiveBrand(rootDir);
        const id = String(body.id ?? "").trim();
        const forceLearn = Boolean(body.forceLearn);
        const resolutionNote =
          typeof body.resolutionNote === "string" ? body.resolutionNote : undefined;
        const resolved = await resolveMemoryQueueItem(
          { rootDir, brandSlug: activeBrand },
          {
            id,
            action: forceLearn ? "FORCE_LEARN" : "APPROVE",
            forceLearn,
            resolutionNote
          }
        );
        const [queue, snapshot] = await Promise.all([
          listMemoryReviewQueue({ rootDir, brandSlug: activeBrand }),
          readBrandFullSnapshot(rootDir, activeBrand)
        ]);
        sendJson(res, 200, { ...resolved, queue, snapshot });
        return;
      }

      if (method === "POST" && pathname === "/api/memory/reject") {
        const body = await readJsonBody(req);
        const activeBrand = await getActiveBrand(rootDir);
        const id = String(body.id ?? "").trim();
        const reason = typeof body.reason === "string" ? body.reason : undefined;
        const resolved = await resolveMemoryQueueItem(
          { rootDir, brandSlug: activeBrand },
          { id, action: "REJECT", resolutionNote: reason }
        );
        const [queue, snapshot] = await Promise.all([
          listMemoryReviewQueue({ rootDir, brandSlug: activeBrand }),
          readBrandFullSnapshot(rootDir, activeBrand)
        ]);
        sendJson(res, 200, { ...resolved, queue, snapshot });
        return;
      }

      if (method === "POST" && pathname === "/api/memory/undo") {
        const activeBrand = await getActiveBrand(rootDir);
        const undone = await undoLastLearn({ rootDir, brandSlug: activeBrand });
        const [queue, snapshot] = await Promise.all([
          listMemoryReviewQueue({ rootDir, brandSlug: activeBrand }),
          readBrandFullSnapshot(rootDir, activeBrand)
        ]);
        sendJson(res, 200, { undone, queue, snapshot });
        return;
      }

      // 11. Trigger Live 9Router Autopilot Cycle or Toggle Daemon
      if (method === "POST" && pathname === "/api/autopilot/run-once") {
        const activeBrand = await getActiveBrand(rootDir);
        eventBus.emitEvent("autopilot_cycle", activeBrand, { phase: "STARTED" });
        try {
          const summary = await runAutopilotCycleOnce(rootDir);
          eventBus.emitEvent("autopilot_cycle", activeBrand, { phase: "COMPLETED", summary });
          const snapshot = await readBrandFullSnapshot(rootDir, activeBrand);
          sendJson(res, 200, { summary, snapshot });
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          eventBus.emitEvent("autopilot_cycle", activeBrand, { phase: "ERROR", message });
          sendJson(res, 502, {
            error: `Không kết nối được 9Router hoặc cổng tự hành: ${message}. Bạn có thể bật 9Router (localhost:20128) hoặc dùng nút 'Mô phỏng Chu kỳ 24/7' để trình diễn.`
          });
        }
        return;
      }

      if (method === "POST" && pathname === "/api/autopilot/daemon") {
        const body = await readJsonBody(req);
        const activeBrand = (await resolveActiveBrandOrNull(rootDir)) ?? "uninitialized";
        const enable = Boolean(body.enabled);
        daemonIntervalMinutes = Math.max(
          1,
          Math.floor(Number(body.intervalMinutes ?? daemonIntervalMinutes ?? 60))
        );

        await saveDaemonPersistenceConfig(rootDir, {
          enabled: enable,
          intervalMinutes: daemonIntervalMinutes
        });

        if (enable) {
          armDaemonInterval(daemonIntervalMinutes, activeBrand);
        } else {
          if (daemonTimer) {
            clearInterval(daemonTimer);
            daemonTimer = null;
          }
          daemonRestoredEvent = null;
        }

        eventBus.emitEvent("autopilot_cycle", activeBrand, {
          phase: enable ? "DAEMON_ENABLED" : "DAEMON_STOPPED",
          autopilotDaemonRunning: daemonTimer !== null,
          intervalMinutes: daemonIntervalMinutes
        });

        sendJson(res, 200, {
          autopilotDaemonRunning: daemonTimer !== null,
          autopilotIntervalMinutes: daemonIntervalMinutes,
          activeBrand
        });
        return;
      }

      // 12. One-Click 24/7 Full 4-Tier Sales Demo Choreography
      if (method === "POST" && pathname === "/api/demo/simulate-cycle") {
        const body = await readJsonBody(req);
        const activeBrand = await getActiveBrand(rootDir);
        const delayMs = Math.min(2500, Math.max(5, Number(body.stepDelayMs ?? 1400)));

        const steps = [
          {
            step: 1,
            tier: 0,
            action: "ROUNDTABLE_BRIEFING",
            fromAgent: "cao",
            toAgent: "agent_01_brand_architect",
            message: "Tổng Quản CAO triệu tập họp nhanh tại Bàn Kính Tròn, khóa mục tiêu chiến dịch & trần TCPL từ Tủ SSOT."
          },
          {
            step: 2,
            tier: 1,
            action: "VOC_AND_MATRIX_SYNTHESIS",
            fromAgent: "agent_02_competitor_spy",
            toAgent: "agent_03_content_matrix",
            message: "Tầng 1 (AI Brain): Agent 02 bàn giao góc đánh đối thủ cho Agent 03 biên tập kịch bản 5-Hook sạch văn mẫu AI."
          },
          {
            step: 3,
            tier: 2,
            action: "WORKFLOW_9X16_HANDOFF",
            fromAgent: "agent_03_content_matrix",
            toAgent: "agent_04_workflow_packager",
            message: "Tầng 2 (ALL1 WorkFlow): Agent 03 mang khối kịch bản JSON+CSV sang Studio 9:16 cho Agent 04 xuất 5 video biến thể."
          },
          {
            step: 4,
            tier: 3,
            action: "BROWSER_PUBLISH_AND_ADS_GATE",
            fromAgent: "agent_04_workflow_packager",
            toAgent: "agent_05_browser_publisher",
            message: "Tầng 3 (All1 Browser & Meta Ads): Agent 05 đăng Reels chính chủ kèm bình luận đầu tiên; Agent 06 chấm TCPL & khóa nháp PAUSED."
          },
          {
            step: 5,
            tier: 4,
            action: "CHAT_BOWTIE_CARE",
            fromAgent: "agent_06_ads_performance",
            toAgent: "agent_07_08_chat_bowtie",
            message: "Tầng 4 (ALL1 Chat): Agent 07 & 08 đón khách từ bài thắng, tư vấn chốt đơn đúng giá SSOT và bật lịch nhắc mua lại Hình Nơ."
          },
          {
            step: 6,
            tier: 0,
            action: "SSOT_LEARNING_COMMIT",
            fromAgent: "agent_08_care_bowtie",
            toAgent: "cao",
            message: "Khép vòng tự học: Toàn bộ câu hỏi thật từ ALL1 Chat & mẫu thắng Meta Ads được nạp ngược về Tủ Tri Thức thương hiệu."
          }
        ];

        (async () => {
          for (const st of steps) {
            eventBus.emitEvent("demo_step", activeBrand, st);
            await new Promise((r) => setTimeout(r, delayMs));
          }
          eventBus.emitEvent("demo_completed", activeBrand, { totalSteps: steps.length });
        })().catch(() => undefined);

        sendJson(res, 200, { status: "SIMULATION_STARTED", stepCount: steps.length });
        return;
      }

      if (await handleModelsApiRoute(req, res, { rootDir, pathname, method, readJsonBody, sendJson })) {
        return;
      }

      // 13. Offline Three.js ES Module Vendor Route
      if (method === "GET" && pathname.startsWith("/vendor/three/")) {
        const sub = pathname.slice("/vendor/three/".length);
        await serveSafeStaticFile(res, threeDir, sub);
        return;
      }

      // 14. Static 3D Office UI Assets (Injects per-boot CSRF Session Token into index.html)
      if (method === "GET") {
        const uiSubPath = pathname === "/" ? "index.html" : pathname.slice(1);
        if (uiSubPath === "index.html") {
          const indexHtmlPath = path.join(uiDir, "index.html");
          const rawHtml = await fs.readFile(indexHtmlPath, "utf8");
          const injectedHtml = rawHtml.replace(
            "</head>",
            `  <meta name="vp-session-token" content="${sessionToken}" />\n</head>`
          );
          res.writeHead(200, {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store"
          });
          res.end(injectedHtml);
          return;
        }
        await serveSafeStaticFile(res, uiDir, uiSubPath);
        return;
      }

      sendJson(res, 404, { error: `Route not found: ${method} ${pathname}` });
    } catch (err) {
      if (err instanceof BrandIsolationError) {
        sendJson(res, 400, { error: err.message, code: "BRAND_ISOLATION_ERROR" });
        return;
      }
      const message = err instanceof Error ? err.message : "Unexpected server error";
      sendJson(res, 500, { error: message });
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(requestedPort, host, () => resolve());
  });

  const addr = server.address() as AddressInfo;
  const actualPort = addr.port;
  boundPort = actualPort;
  const baseUrl = `http://${host}:${actualPort}`;

  // Restore persisted Autopilot 24/7 Daemon state on server restart & emit SSE daemon_restored event
  const persistedGlobal = await readGlobalConnections(rootDir);
  daemonIntervalMinutes = Math.max(1, persistedGlobal.daemon.intervalMinutes);
  if (persistedGlobal.daemon.enabled) {
    const restoredBrand = (await resolveActiveBrandOrNull(rootDir)) ?? "uninitialized";
    armDaemonInterval(daemonIntervalMinutes, restoredBrand);
    daemonRestoredEvent = eventBus.emitEvent("daemon_restored", restoredBrand, {
      autopilotDaemonRunning: true,
      intervalMinutes: daemonIntervalMinutes,
      restoredOnBoot: true
    });
  }

  // Boot-time catch-up & 60s per-agent independent scheduler tick (P1-6 & P1-8)
  let serverClosing = false;
  let inFlightSchedulerWork: Promise<unknown> = resolveActiveBrandOrNull(rootDir)
    .then((b) => (!serverClosing && b ? runDueAgentSchedules(rootDir, b, "CATCH_UP_ON_BOOT") : null))
    .catch(() => undefined);

  const agentSchedulerTimer = setInterval(() => {
    if (serverClosing) return;
    inFlightSchedulerWork = inFlightSchedulerWork
      .then(() => resolveActiveBrandOrNull(rootDir))
      .then((b) => (!serverClosing && b ? runDueAgentSchedules(rootDir, b, "SCHEDULER_TICK") : null))
      .catch(() => undefined);
  }, 60_000);
  agentSchedulerTimer.unref?.();

  // Review Fix 4: Lightweight 2-minute Watchdog (polls Owner Telegram /dung, /batdang, /batads & checks Meta Ads caps with ZERO Claude calls)
  const guardIntervalMs = Math.max(250, opts.guardIntervalMs ?? DEFAULT_LIGHTWEIGHT_GUARD_INTERVAL_MS);
  let inFlightGuardWork: Promise<unknown> = Promise.resolve();
  const lightweightGuardTimer = setInterval(() => {
    if (serverClosing) return;
    inFlightGuardWork = runLightweightGuardOnce(rootDir).catch(() => undefined);
  }, guardIntervalMs);
  lightweightGuardTimer.unref?.();

  // Package 6: Tail real `/vp-chay` MCP tool activity (`campaigns/activity.jsonl`) & reconcile settled drafts on boot
  const activityState = await createActivityWatcherState(rootDir);
  const bootBrand = await resolveActiveBrandOrNull(rootDir);
  if (bootBrand) {
    await reconcileDraftWaitingEscalations(getBrandPaths(rootDir, bootBrand).brandRoot).catch(() => 0);
  }
  let activityPollInFlight = false;
  const activityPollIntervalMs = Math.max(200, opts.activityPollIntervalMs ?? 1500);
  const activityTimer = setInterval(() => {
    if (serverClosing || activityPollInFlight) return;
    activityPollInFlight = true;
    pollActivityOnce(rootDir, activityState, eventBus)
      .catch(() => undefined)
      .finally(() => {
        activityPollInFlight = false;
      });
  }, activityPollIntervalMs);
  activityTimer.unref?.();

  return {
    port: actualPort,
    host,
    baseUrl,
    sessionToken,
    sessionTokenFilePath,
    eventBus,
    close: async () => {
      serverClosing = true;
      clearInterval(agentSchedulerTimer);
      clearInterval(lightweightGuardTimer);
      clearInterval(activityTimer);
      if (daemonTimer) {
        clearInterval(daemonTimer);
        daemonTimer = null;
      }
      for (const sseRes of activeSseResponses) {
        sseRes.end();
      }
      activeSseResponses.clear();
      await Promise.all([inFlightSchedulerWork, inFlightGuardWork]);
      await fs.rm(sessionTokenFilePath, { force: true }).catch(() => undefined);
      server.closeIdleConnections?.();
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  };
}

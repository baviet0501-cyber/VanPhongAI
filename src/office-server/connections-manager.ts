import fs from "node:fs/promises";
import path from "node:path";
import { getBrandPaths } from "../brain/vault.js";
import { All1BrowserClient, type All1Profile } from "../bridges/all1-browser-client.js";
import type { TelegramConfig } from "../autopilot/telegram-adapter.js";
import { DEFAULT_NINE_ROUTER_MODEL, NineRouterClient } from "../autopilot/llm-9router-client.js";
import {
  ClaudeCliProvider,
  DEFAULT_MAX_CLAUDE_CALLS_PER_DAY,
  resolveClaudeCliExecutable,
  type LlmProviderKind,
  type StructuredLlmProvider
} from "../llm/claude-cli-provider.js";

export interface TelegramBypassConfirmation {
  accepted: boolean;
  acceptedBy: string;
  acceptedAt: string;
}

export interface GlobalMachineConnections {
  llmProvider: LlmProviderKind;
  maxClaudeCallsPerDay: number;
  claudeCliPath?: string;
  claudeCli: {
    command: string;
    model: string;
  };
  metaMarketingApiVersion: string;
  metaGraphApiVersion: string;
  minCampaignSpendCapVnd?: number;
  competitorExcludedDomains?: string[];
  newsSensitiveKeywords?: string[];
  newsTrustedMedicalDomains?: string[];
  executionMode: "MANUAL_REVIEW" | "AUTOPILOT_24X7";
  daemonContentEnabled: boolean;
  daemon: {
    enabled: boolean;
    intervalMinutes: number;
  };
  nineRouter: {
    baseUrl: string;
    apiKey: string;
    model: string;
  };
  all1Browser: {
    endpointUrl: string;
    apiKey: string;
  };
  telegram: TelegramConfig;
  telegramBypassConfirmation?: TelegramBypassConfirmation | null;
}

export type PublishTargetType = "page" | "profile" | "group";

export function normalizePublishTargetType(v: unknown): PublishTargetType {
  return v === "profile" || v === "group" ? v : "page";
}

export function validateTargetUrlMatchesType(
  rawUrl: string,
  targetType: PublishTargetType
): { valid: boolean; reason?: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, reason: "Chưa cấu hình URL trang đích." };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: `URL trang đích "${trimmed}" không hợp lệ.` };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { valid: false, reason: `Giao thức "${parsed.protocol}" không hợp lệ (cần http/https).` };
  }
  const host = parsed.hostname.toLowerCase();
  const isFbHost =
    host === "facebook.com" ||
    host.endsWith(".facebook.com") ||
    host === "fb.com" ||
    host.endsWith(".fb.com");
  if (!isFbHost) {
    return { valid: false, reason: `Tên miền "${host}" không phải trang Facebook hợp lệ.` };
  }

  const pathname = parsed.pathname.replace(/\/+$/, "") || "/";
  const isGroupPath = /^\/groups\/[^/?#]+/i.test(pathname);
  const isProfilePhp = /^\/profile\.php$/i.test(pathname);
  const hasProfileIdQuery = Boolean(parsed.searchParams.get("id")?.trim());
  const isPeoplePath = /^\/people\/[^/?#]+/i.test(pathname);
  const isPagesPath = /^\/pages\/[^/?#]+/i.test(pathname);
  const isHandleSlug = /^\/[A-Za-z0-9._-]+$/i.test(pathname) && pathname !== "/" && !isProfilePhp;

  if (targetType === "group") {
    if (!isGroupPath) {
      return {
        valid: false,
        reason: `Loại trang đích là "group" nhưng URL "${trimmed}" không có đường dẫn /groups/<nhóm>.`
      };
    }
    return { valid: true };
  }

  if (isGroupPath) {
    return {
      valid: false,
      reason: `URL "${trimmed}" là đường dẫn nhóm (/groups/...) nhưng loại trang đích đang đặt là "${targetType}".`
    };
  }

  if (targetType === "profile") {
    if (isPagesPath) {
      return {
        valid: false,
        reason: `Loại trang đích là "profile" nhưng URL "${trimmed}" là đường dẫn Fanpage (/pages/...).`
      };
    }
    if ((isProfilePhp && hasProfileIdQuery) || isPeoplePath || isHandleSlug) {
      return { valid: true };
    }
    return {
      valid: false,
      reason: `URL trang cá nhân "${trimmed}" cần có dạng profile.php?id=... hoặc facebook.com/<tên-người-dùng>.`
    };
  }

  // targetType === "page"
  if (isPeoplePath) {
    return {
      valid: false,
      reason: `URL "${trimmed}" có dạng trang cá nhân (/people/...) nhưng loại trang đích đang đặt là "page". Hãy đổi loại trang đích sang "profile" nếu đăng lên trang cá nhân.`
    };
  }
  if ((isProfilePhp && hasProfileIdQuery) || isPagesPath || isHandleSlug) {
    return { valid: true };
  }
  return {
    valid: false,
    reason: `URL Fanpage "${trimmed}" thiếu đường dẫn tên trang hoặc id (ví dụ https://www.facebook.com/ten-fanpage hoặc https://www.facebook.com/profile.php?id=...).`
  };
}

export interface PerBrandConnections {
  browserProfileId: string;
  browserProfileName: string;
  targetPageUrl: string;
  targetType?: PublishTargetType;
  pageId?: string;
  metaAdsReadOnly: {
    adAccountId: string;
    accessToken: string;
  };
}

export interface MaskedConnectionsView {
  activeBrand: string;
  global: {
    llmProvider: LlmProviderKind;
    maxClaudeCallsPerDay: number;
    claudeCliPath: string;
    claudeCli: {
      command: string;
      model: string;
    };
    metaMarketingApiVersion: string;
    metaGraphApiVersion: string;
    executionMode: "MANUAL_REVIEW" | "AUTOPILOT_24X7";
    daemonContentEnabled: boolean;
    nineRouter: {
      baseUrl: string;
      model: string;
      hasApiKey: boolean;
      apiKeyMasked: string;
    };
    all1Browser: {
      endpointUrl: string;
      hasApiKey: boolean;
      apiKeyMasked: string;
    };
    telegram: {
      enabled: boolean;
      ownerChatId: string;
      hasBotToken: boolean;
      botTokenMasked: string;
    };
    telegramBypassConfirmation: TelegramBypassConfirmation | null;
  };
  brand: {
    browserProfileId: string;
    browserProfileName: string;
    targetPageUrl: string;
    targetType: PublishTargetType;
    pageId: string;
    metaAdsReadOnly: {
      adAccountId: string;
      hasAccessToken: boolean;
      accessTokenMasked: string;
    };
  };
}

export function maskSecret(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (trimmed.length <= 4) return "••••";
  return `••••••••${trimmed.slice(-4)}`;
}

function shouldKeepExistingSecret(incoming: unknown): boolean {
  if (typeof incoming !== "string") return true;
  const trimmed = incoming.trim();
  return trimmed === "" || trimmed.includes("••••");
}

function globalConfigFilePath(rootDir: string): string {
  return path.join(rootDir, "workspace", "autopilot.config.json");
}

function brandIntegrationsFilePath(brandRoot: string): string {
  return path.join(brandRoot, "campaigns", "integrations.local.json");
}

export async function readGlobalConnections(rootDir: string): Promise<GlobalMachineConnections> {
  const defaults: GlobalMachineConnections = {
    llmProvider: "CLAUDE_CODE",
    maxClaudeCallsPerDay: DEFAULT_MAX_CLAUDE_CALLS_PER_DAY,
    claudeCli: {
      command: process.env.CLAUDE_CLI_PATH ?? "claude",
      model: process.env.CLAUDE_MODEL ?? ""
    },
    metaMarketingApiVersion: process.env.META_MARKETING_API_VERSION ?? "v25.0",
    metaGraphApiVersion: process.env.META_GRAPH_API_VERSION ?? "v21.0",
    executionMode: "MANUAL_REVIEW",
    daemonContentEnabled: false,
    daemon: {
      enabled: false,
      intervalMinutes: 60
    },
    nineRouter: {
      baseUrl: process.env.ALL1_AI_GATEWAY_BASE_URL ?? "http://localhost:20128/v1",
      apiKey: process.env.NINE_ROUTER_API_KEY ?? "",
      model: process.env.NINE_ROUTER_MODEL ?? DEFAULT_NINE_ROUTER_MODEL
    },
    all1Browser: {
      endpointUrl: process.env.ALL1_BROWSER_MCP_URL ?? "http://127.0.0.1:47860/mcp",
      apiKey: process.env.ALL1_BROWSER_API_KEY ?? ""
    },
    telegram: {
      enabled: false,
      botToken: "",
      ownerChatId: ""
    }
  };

  try {
    const raw = JSON.parse(await fs.readFile(globalConfigFilePath(rootDir), "utf8")) as Partial<
      GlobalMachineConnections
    > & { claudeModel?: string };
    const parsedInterval = Number(raw.daemon?.intervalMinutes ?? defaults.daemon.intervalMinutes);
    const parsedCap = Number(raw.maxClaudeCallsPerDay ?? defaults.maxClaudeCallsPerDay);

    // If llmProvider was explicitly persisted, honor it; if legacy config saved nineRouter without llmProvider, preserve NINEROUTER; otherwise default CLAUDE_CODE.
    const resolvedProvider: LlmProviderKind =
      raw.llmProvider === "CLAUDE_CODE" || raw.llmProvider === "NINEROUTER"
        ? raw.llmProvider
        : raw.nineRouter?.baseUrl
          ? "NINEROUTER"
          : "CLAUDE_CODE";

    const resolvedExe = resolveClaudeCliExecutable({
      claudeCliPath: raw.claudeCliPath,
      legacyCommand: raw.claudeCli?.command
    });

    return {
      llmProvider: resolvedProvider,
      maxClaudeCallsPerDay:
        Number.isFinite(parsedCap) && parsedCap >= 1
          ? Math.floor(parsedCap)
          : DEFAULT_MAX_CLAUDE_CALLS_PER_DAY,
      ...(raw.claudeCliPath?.trim() ? { claudeCliPath: raw.claudeCliPath.trim() } : {}),
      claudeCli: {
        command: raw.claudeCli?.command?.trim() || resolvedExe.executablePath,
        model: (raw.claudeCli?.model ?? raw.claudeModel ?? defaults.claudeCli.model).trim()
      },
      metaMarketingApiVersion:
        raw.metaMarketingApiVersion?.trim() || defaults.metaMarketingApiVersion,
      metaGraphApiVersion: raw.metaGraphApiVersion?.trim() || defaults.metaGraphApiVersion,
      ...(typeof raw.minCampaignSpendCapVnd === "number" && raw.minCampaignSpendCapVnd > 0
        ? { minCampaignSpendCapVnd: raw.minCampaignSpendCapVnd }
        : {}),
      ...(Array.isArray(raw.competitorExcludedDomains)
        ? { competitorExcludedDomains: raw.competitorExcludedDomains.map(String) }
        : {}),
      ...(Array.isArray(raw.newsSensitiveKeywords)
        ? { newsSensitiveKeywords: raw.newsSensitiveKeywords.map(String) }
        : {}),
      ...(Array.isArray(raw.newsTrustedMedicalDomains)
        ? { newsTrustedMedicalDomains: raw.newsTrustedMedicalDomains.map(String) }
        : {}),
      executionMode:
        raw.executionMode === "AUTOPILOT_24X7"
          ? "AUTOPILOT_24X7"
          : (raw.executionMode ?? defaults.executionMode),
      daemonContentEnabled: Boolean(raw.daemonContentEnabled),
      daemon: {
        enabled: Boolean(raw.daemon?.enabled),
        intervalMinutes: Number.isFinite(parsedInterval) && parsedInterval >= 1 ? parsedInterval : 60
      },
      nineRouter: {
        baseUrl: raw.nineRouter?.baseUrl ?? defaults.nineRouter.baseUrl,
        apiKey: raw.nineRouter?.apiKey ?? defaults.nineRouter.apiKey,
        model: raw.nineRouter?.model ?? defaults.nineRouter.model
      },
      all1Browser: {
        endpointUrl: raw.all1Browser?.endpointUrl ?? defaults.all1Browser.endpointUrl,
        apiKey: raw.all1Browser?.apiKey ?? defaults.all1Browser.apiKey
      },
      telegram: {
        enabled: Boolean(raw.telegram?.enabled),
        botToken: raw.telegram?.botToken ?? "",
        ownerChatId: raw.telegram?.ownerChatId ?? ""
      },
      telegramBypassConfirmation:
        raw.telegramBypassConfirmation && raw.telegramBypassConfirmation.accepted === true
          ? {
              accepted: true,
              acceptedBy: String(raw.telegramBypassConfirmation.acceptedBy || "OWNER"),
              acceptedAt: String(
                raw.telegramBypassConfirmation.acceptedAt || new Date().toISOString()
              )
            }
          : null
    };
  } catch {
    return defaults;
  }
}

export function buildWorkspaceLlmProvider(
  rootDir: string,
  globalCfg: GlobalMachineConnections,
  opts?: {
    brandRoot?: string;
    maxRetriesForNineRouter?: number;
  }
): StructuredLlmProvider {
  if (globalCfg.llmProvider === "CLAUDE_CODE") {
    return new ClaudeCliProvider({
      rootDir,
      brandRoot: opts?.brandRoot,
      claudeCliPath: globalCfg.claudeCliPath,
      command: globalCfg.claudeCli.command,
      model: globalCfg.claudeCli.model,
      maxClaudeCallsPerDay: globalCfg.maxClaudeCallsPerDay
    });
  }
  return new NineRouterClient({
    baseUrl: globalCfg.nineRouter.baseUrl,
    apiKey: globalCfg.nineRouter.apiKey || "9router-local",
    model: globalCfg.nineRouter.model,
    ...(opts?.maxRetriesForNineRouter !== undefined
      ? { maxRetries: opts.maxRetriesForNineRouter }
      : {})
  });
}

export async function saveDaemonPersistenceConfig(
  rootDir: string,
  daemon: { enabled: boolean; intervalMinutes: number }
): Promise<GlobalMachineConnections> {
  const currentGlobal = await readGlobalConnections(rootDir);
  currentGlobal.daemon = {
    enabled: Boolean(daemon.enabled),
    intervalMinutes: Math.max(1, Math.floor(Number(daemon.intervalMinutes) || 60))
  };
  const gPath = globalConfigFilePath(rootDir);
  await fs.mkdir(path.dirname(gPath), { recursive: true });
  await fs.writeFile(gPath, JSON.stringify(currentGlobal, null, 2) + "\n", "utf8");
  return currentGlobal;
}

export async function readBrandConnections(
  rootDir: string,
  brandSlug: string
): Promise<PerBrandConnections> {
  const { brandRoot } = getBrandPaths(rootDir, brandSlug);
  const defaults: PerBrandConnections = {
    browserProfileId: "",
    browserProfileName: "",
    targetPageUrl: "",
    targetType: "page",
    pageId: "",
    metaAdsReadOnly: {
      adAccountId: "",
      accessToken: ""
    }
  };

  try {
    const raw = JSON.parse(
      await fs.readFile(brandIntegrationsFilePath(brandRoot), "utf8")
    ) as Partial<PerBrandConnections>;
    return {
      browserProfileId: raw.browserProfileId ?? "",
      browserProfileName: raw.browserProfileName ?? "",
      targetPageUrl: raw.targetPageUrl ?? "",
      targetType: normalizePublishTargetType(raw.targetType),
      pageId: raw.pageId ?? "",
      metaAdsReadOnly: {
        adAccountId: raw.metaAdsReadOnly?.adAccountId ?? "",
        accessToken: raw.metaAdsReadOnly?.accessToken ?? ""
      }
    };
  } catch {
    return defaults;
  }
}

export async function saveTwoTierConnections(
  rootDir: string,
  brandSlug: string | null,
  incoming: {
    global?: Record<string, unknown>;
    brand?: Record<string, unknown>;
  }
): Promise<MaskedConnectionsView> {
  const currentGlobal = await readGlobalConnections(rootDir);
  const currentBrand: PerBrandConnections = brandSlug
    ? await readBrandConnections(rootDir, brandSlug)
    : {
        browserProfileId: "",
        browserProfileName: "",
        targetPageUrl: "",
        pageId: "",
        metaAdsReadOnly: { adAccountId: "", accessToken: "" }
      };

  if (incoming.global) {
    const g = incoming.global;
    if (g.llmProvider === "CLAUDE_CODE" || g.llmProvider === "NINEROUTER") {
      currentGlobal.llmProvider = g.llmProvider;
    } else if (g.nineRouter && typeof g.nineRouter === "object") {
      const nrCheck = g.nineRouter as Record<string, unknown>;
      if (typeof nrCheck.baseUrl === "string" && nrCheck.baseUrl.trim()) {
        currentGlobal.llmProvider = "NINEROUTER";
      }
    }

    if (g.maxClaudeCallsPerDay !== undefined && Number(g.maxClaudeCallsPerDay) >= 1) {
      currentGlobal.maxClaudeCallsPerDay = Math.floor(Number(g.maxClaudeCallsPerDay));
    }

    if (typeof g.claudeCliPath === "string") {
      const trimmedCliPath = g.claudeCliPath.trim();
      if (trimmedCliPath) {
        currentGlobal.claudeCliPath = trimmedCliPath;
        currentGlobal.claudeCli.command = trimmedCliPath;
      } else {
        delete currentGlobal.claudeCliPath;
      }
    }
    const cc = g.claudeCli as Record<string, unknown> | undefined;
    if (cc) {
      if (typeof cc.command === "string" && cc.command.trim()) {
        currentGlobal.claudeCli.command = cc.command.trim();
      }
      if (typeof cc.model === "string") {
        currentGlobal.claudeCli.model = cc.model.trim();
      }
    }
    if (typeof g.claudeModel === "string") {
      currentGlobal.claudeCli.model = g.claudeModel.trim();
    }

    if (typeof g.metaMarketingApiVersion === "string" && g.metaMarketingApiVersion.trim()) {
      currentGlobal.metaMarketingApiVersion = g.metaMarketingApiVersion.trim();
    }
    if (typeof g.metaGraphApiVersion === "string" && g.metaGraphApiVersion.trim()) {
      currentGlobal.metaGraphApiVersion = g.metaGraphApiVersion.trim();
    }

    if (g.executionMode === "AUTOPILOT_24X7" || g.executionMode === "MANUAL_REVIEW") {
      currentGlobal.executionMode = g.executionMode;
    }
    if (typeof g.daemonContentEnabled === "boolean") {
      currentGlobal.daemonContentEnabled = g.daemonContentEnabled;
    }
    const nr = g.nineRouter as Record<string, unknown> | undefined;
    if (nr) {
      if (typeof nr.baseUrl === "string" && nr.baseUrl.trim()) {
        currentGlobal.nineRouter.baseUrl = nr.baseUrl.trim().replace(/\/+$/, "");
      }
      if (typeof nr.model === "string" && nr.model.trim()) {
        currentGlobal.nineRouter.model = nr.model.trim();
      }
      if (!shouldKeepExistingSecret(nr.apiKey)) {
        currentGlobal.nineRouter.apiKey = String(nr.apiKey).trim();
      }
    }

    const br = g.all1Browser as Record<string, unknown> | undefined;
    if (br) {
      if (typeof br.endpointUrl === "string" && br.endpointUrl.trim()) {
        currentGlobal.all1Browser.endpointUrl = br.endpointUrl.trim();
      }
      if (!shouldKeepExistingSecret(br.apiKey)) {
        currentGlobal.all1Browser.apiKey = String(br.apiKey).trim();
      }
    }

    const tg = g.telegram as Record<string, unknown> | undefined;
    if (tg) {
      if (typeof tg.enabled === "boolean") {
        currentGlobal.telegram.enabled = tg.enabled;
      }
      if (typeof tg.ownerChatId === "string") {
        currentGlobal.telegram.ownerChatId = tg.ownerChatId.trim();
      }
      if (!shouldKeepExistingSecret(tg.botToken)) {
        currentGlobal.telegram.botToken = String(tg.botToken).trim();
      }
    }

    if (g.telegramBypassConfirmation !== undefined) {
      if (g.telegramBypassConfirmation === null || g.telegramBypassConfirmation === false) {
        currentGlobal.telegramBypassConfirmation = null;
      } else if (g.telegramBypassConfirmation === true) {
        currentGlobal.telegramBypassConfirmation = currentGlobal.telegramBypassConfirmation?.accepted
          ? currentGlobal.telegramBypassConfirmation
          : {
              accepted: true,
              acceptedBy: "OWNER_WEB_UI",
              acceptedAt: new Date().toISOString()
            };
      } else if (typeof g.telegramBypassConfirmation === "object") {
        const rawConfirm = g.telegramBypassConfirmation as Record<string, unknown>;
        if (rawConfirm.accepted === true) {
          currentGlobal.telegramBypassConfirmation = {
            accepted: true,
            acceptedBy:
              typeof rawConfirm.acceptedBy === "string" && rawConfirm.acceptedBy.trim()
                ? rawConfirm.acceptedBy.trim()
                : (currentGlobal.telegramBypassConfirmation?.acceptedBy ?? "OWNER_WEB_UI"),
            acceptedAt:
              typeof rawConfirm.acceptedAt === "string" && rawConfirm.acceptedAt.trim()
                ? rawConfirm.acceptedAt.trim()
                : (currentGlobal.telegramBypassConfirmation?.acceptedAt ?? new Date().toISOString())
          };
        } else {
          currentGlobal.telegramBypassConfirmation = null;
        }
      }
    }

    const gPath = globalConfigFilePath(rootDir);
    await fs.mkdir(path.dirname(gPath), { recursive: true });
    await fs.writeFile(gPath, JSON.stringify(currentGlobal, null, 2) + "\n", "utf8");
  }

  if (incoming.brand && brandSlug) {
    const b = incoming.brand;
    if (typeof b.browserProfileId === "string") {
      currentBrand.browserProfileId = b.browserProfileId.trim();
    }
    if (typeof b.browserProfileName === "string") {
      currentBrand.browserProfileName = b.browserProfileName.trim();
    }
    if (typeof b.targetPageUrl === "string") {
      currentBrand.targetPageUrl = b.targetPageUrl.trim();
    }
    if (typeof b.targetType === "string") {
      currentBrand.targetType = normalizePublishTargetType(b.targetType);
    }
    if (typeof b.pageId === "string") {
      currentBrand.pageId = b.pageId.trim();
    }
    const meta = b.metaAdsReadOnly as Record<string, unknown> | undefined;
    if (meta) {
      if (typeof meta.adAccountId === "string") {
        currentBrand.metaAdsReadOnly.adAccountId = meta.adAccountId.trim();
      }
      if (!shouldKeepExistingSecret(meta.accessToken)) {
        currentBrand.metaAdsReadOnly.accessToken = String(meta.accessToken).trim();
      }
    }

    const { brandRoot } = getBrandPaths(rootDir, brandSlug);
    const bPath = brandIntegrationsFilePath(brandRoot);
    await fs.mkdir(path.dirname(bPath), { recursive: true });
    await fs.writeFile(bPath, JSON.stringify(currentBrand, null, 2) + "\n", "utf8");
  }

  return getMaskedConnectionsView(rootDir, brandSlug);
}

export async function getMaskedConnectionsView(
  rootDir: string,
  brandSlug: string | null
): Promise<MaskedConnectionsView> {
  const emptyBrand: PerBrandConnections = {
    browserProfileId: "",
    browserProfileName: "",
    targetPageUrl: "",
    pageId: "",
    metaAdsReadOnly: { adAccountId: "", accessToken: "" }
  };
  const [g, b] = await Promise.all([
    readGlobalConnections(rootDir),
    brandSlug ? readBrandConnections(rootDir, brandSlug) : Promise.resolve(emptyBrand)
  ]);

  return {
    activeBrand: brandSlug ?? "",
    global: {
      llmProvider: g.llmProvider,
      maxClaudeCallsPerDay: g.maxClaudeCallsPerDay,
      claudeCliPath: g.claudeCliPath ?? "",
      claudeCli: {
        command: g.claudeCli.command,
        model: g.claudeCli.model
      },
      metaMarketingApiVersion: g.metaMarketingApiVersion,
      metaGraphApiVersion: g.metaGraphApiVersion,
      executionMode: g.executionMode,
      daemonContentEnabled: g.daemonContentEnabled,
      nineRouter: {
        baseUrl: g.nineRouter.baseUrl,
        model: g.nineRouter.model,
        hasApiKey: Boolean(g.nineRouter.apiKey),
        apiKeyMasked: maskSecret(g.nineRouter.apiKey)
      },
      all1Browser: {
        endpointUrl: g.all1Browser.endpointUrl,
        hasApiKey: Boolean(g.all1Browser.apiKey),
        apiKeyMasked: maskSecret(g.all1Browser.apiKey)
      },
      telegram: {
        enabled: g.telegram.enabled,
        ownerChatId: g.telegram.ownerChatId,
        hasBotToken: Boolean(g.telegram.botToken),
        botTokenMasked: maskSecret(g.telegram.botToken)
      },
      telegramBypassConfirmation: g.telegramBypassConfirmation ?? null
    },
    brand: {
      browserProfileId: b.browserProfileId,
      browserProfileName: b.browserProfileName,
      targetPageUrl: b.targetPageUrl,
      targetType: normalizePublishTargetType(b.targetType),
      pageId: b.pageId ?? "",
      metaAdsReadOnly: {
        adAccountId: b.metaAdsReadOnly.adAccountId,
        hasAccessToken: Boolean(b.metaAdsReadOnly.accessToken),
        accessTokenMasked: maskSecret(b.metaAdsReadOnly.accessToken)
      }
    }
  };
}

export async function probeNineRouterModels(params: {
  baseUrl: string;
  apiKey?: string;
}): Promise<{ reachable: boolean; models: string[]; error?: string }> {
  const cleanBase = params.baseUrl.trim().replace(/\/+$/, "");
  try {
    const res = await fetch(`${cleanBase}/models`, {
      method: "GET",
      headers: {
        ...(params.apiKey ? { Authorization: `Bearer ${params.apiKey}` } : {})
      },
      signal: AbortSignal.timeout(6000)
    });
    if (!res.ok) {
      return { reachable: false, models: [], error: `HTTP ${res.status}` };
    }
    const json = (await res.json()) as { data?: Array<{ id?: string }> };
    const models = (json.data ?? [])
      .map((m) => m.id ?? "")
      .filter(Boolean);
    return { reachable: true, models };
  } catch (err) {
    return {
      reachable: false,
      models: [],
      error: err instanceof Error ? err.message : String(err)
    };
  }
}

export async function probeAll1BrowserProfiles(params: {
  endpointUrl: string;
  apiKey?: string;
}): Promise<{ reachable: boolean; profiles: All1Profile[]; error?: string }> {
  try {
    const client = new All1BrowserClient({
      endpointUrl: params.endpointUrl.trim(),
      apiKey: params.apiKey ?? ""
    });
    const profiles = await client.listEligiblePageProfiles();
    return { reachable: true, profiles };
  } catch (err) {
    return {
      reachable: false,
      profiles: [],
      error: err instanceof Error ? err.message : String(err)
    };
  }
}

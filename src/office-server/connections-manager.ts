import fs from "node:fs/promises";
import path from "node:path";
import { getBrandPaths } from "../brain/vault.js";
import { All1BrowserClient, type All1Profile } from "../bridges/all1-browser-client.js";
import type { TelegramConfig } from "../autopilot/telegram-adapter.js";
import { DEFAULT_NINE_ROUTER_MODEL } from "../autopilot/llm-9router-client.js";

export interface GlobalMachineConnections {
  executionMode: "MANUAL_REVIEW" | "AUTOPILOT_24X7";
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
}

export interface PerBrandConnections {
  browserProfileId: string;
  browserProfileName: string;
  targetPageUrl: string;
  metaAdsReadOnly: {
    adAccountId: string;
    accessToken: string;
  };
}

export interface MaskedConnectionsView {
  activeBrand: string;
  global: {
    executionMode: "MANUAL_REVIEW" | "AUTOPILOT_24X7";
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
  };
  brand: {
    browserProfileId: string;
    browserProfileName: string;
    targetPageUrl: string;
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
    executionMode: "MANUAL_REVIEW",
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
    >;
    const parsedInterval = Number(raw.daemon?.intervalMinutes ?? defaults.daemon.intervalMinutes);
    return {
      executionMode:
        raw.executionMode === "AUTOPILOT_24X7" ? "AUTOPILOT_24X7" : (raw.executionMode ?? defaults.executionMode),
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
      }
    };
  } catch {
    return defaults;
  }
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
        metaAdsReadOnly: { adAccountId: "", accessToken: "" }
      };

  if (incoming.global) {
    const g = incoming.global;
    if (g.executionMode === "AUTOPILOT_24X7" || g.executionMode === "MANUAL_REVIEW") {
      currentGlobal.executionMode = g.executionMode;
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
    metaAdsReadOnly: { adAccountId: "", accessToken: "" }
  };
  const [g, b] = await Promise.all([
    readGlobalConnections(rootDir),
    brandSlug ? readBrandConnections(rootDir, brandSlug) : Promise.resolve(emptyBrand)
  ]);

  return {
    activeBrand: brandSlug ?? "",
    global: {
      executionMode: g.executionMode,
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
      }
    },
    brand: {
      browserProfileId: b.browserProfileId,
      browserProfileName: b.browserProfileName,
      targetPageUrl: b.targetPageUrl,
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

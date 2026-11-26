import fs from "node:fs/promises";
import path from "node:path";
import type { TelegramConfig } from "../autopilot/telegram-adapter.js";
import { DEFAULT_NINE_ROUTER_MODEL } from "../autopilot/llm-9router-client.js";
import {
  DEFAULT_MAX_CLAUDE_CALLS_PER_DAY,
  resolveClaudeCliExecutable,
  runClaudeCliSelfTest,
  type ClaudeCliSelfTestResult,
  type LlmProviderKind
} from "../llm/claude-cli-provider.js";

export interface AutopilotWorkspaceConfig {
  llmProvider: LlmProviderKind;
  maxClaudeCallsPerDay: number;
  claudeCliPath?: string;
  claudeCli?: {
    command: string;
    model: string;
  };
  metaMarketingApiVersion?: string;
  metaGraphApiVersion?: string;
  executionMode: "AUTOPILOT_24X7" | "MANUAL_REVIEW";
  daemonContentEnabled?: boolean;
  daemon?: {
    enabled: boolean;
    intervalMinutes: number;
  };
  nineRouter: {
    baseUrl: string;
    apiKey: string;
    model: string;
  };
  telegram: TelegramConfig;
}

export interface SetupWizardOptions {
  llmProvider?: LlmProviderKind;
  claudeCliPath?: string;
  claudeModel?: string;
  maxClaudeCallsPerDay?: number;
  runClaudeSelfTest?: boolean;
  enableTelegram?: boolean;
  telegramBotToken?: string;
  telegramOwnerChatId?: string;
  nineRouterBaseUrl?: string;
  nineRouterApiKey?: string;
  nineRouterModel?: string;
}

function autopilotConfigPath(rootDir: string): string {
  return path.join(rootDir, "workspace", "autopilot.config.json");
}

export async function readAutopilotConfig(rootDir: string): Promise<AutopilotWorkspaceConfig> {
  try {
    const raw = JSON.parse(
      await fs.readFile(autopilotConfigPath(rootDir), "utf8")
    ) as AutopilotWorkspaceConfig;
    const llmProvider: LlmProviderKind =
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
      ...raw,
      llmProvider,
      claudeCliPath: raw.claudeCliPath?.trim() || undefined,
      claudeCli: {
        command: raw.claudeCli?.command ?? resolvedExe.executablePath,
        model: raw.claudeCli?.model ?? ""
      },
      maxClaudeCallsPerDay: raw.maxClaudeCallsPerDay ?? DEFAULT_MAX_CLAUDE_CALLS_PER_DAY
    };
  } catch {
    const resolvedExe = resolveClaudeCliExecutable();
    return {
      llmProvider: "CLAUDE_CODE",
      maxClaudeCallsPerDay: DEFAULT_MAX_CLAUDE_CALLS_PER_DAY,
      claudeCli: {
        command: resolvedExe.executablePath,
        model: ""
      },
      metaMarketingApiVersion: "v25.0",
      metaGraphApiVersion: "v21.0",
      executionMode: "AUTOPILOT_24X7",
      nineRouter: {
        baseUrl: process.env.ALL1_AI_GATEWAY_BASE_URL ?? "http://localhost:20128/v1",
        apiKey: process.env.NINE_ROUTER_API_KEY ?? "9router-local",
        model: process.env.NINE_ROUTER_MODEL ?? DEFAULT_NINE_ROUTER_MODEL
      },
      telegram: {
        enabled: false,
        botToken: "",
        ownerChatId: ""
      }
    };
  }
}

export async function runOnSiteSetupWizard(
  rootDir: string,
  opts?: SetupWizardOptions
): Promise<{
  mcpConfigPath: string;
  autopilotConfigPath: string;
  llmProvider: LlmProviderKind;
  telegramEnabled: boolean;
  claudeSelfTest?: ClaudeCliSelfTestResult;
}> {
  const mcpConfigPath = path.join(rootDir, ".mcp.json");
  const mcpConfig = {
    mcpServers: {
      "vanphongai-mcp": {
        command: "npx",
        args: ["tsx", "src/mcp/server.ts"],
        cwd: rootDir
      }
    }
  };

  // Default provider is CLAUDE_CODE (does NOT ask or configure 9Router unless NINEROUTER is explicitly chosen)
  const llmProvider: LlmProviderKind =
    opts?.llmProvider ?? (opts?.nineRouterBaseUrl ? "NINEROUTER" : "CLAUDE_CODE");

  const existingCfg = await readAutopilotConfig(rootDir).catch(() => null);
  const configuredCliPath = opts?.claudeCliPath?.trim() || existingCfg?.claudeCliPath?.trim() || undefined;
  const resolvedExe = resolveClaudeCliExecutable({
    claudeCliPath: configuredCliPath,
    legacyCommand: existingCfg?.claudeCli?.command
  });

  const telegramEnabled = Boolean(opts?.enableTelegram);
  const workspaceCfg: AutopilotWorkspaceConfig = {
    llmProvider,
    maxClaudeCallsPerDay: Math.max(
      1,
      Math.floor(opts?.maxClaudeCallsPerDay ?? existingCfg?.maxClaudeCallsPerDay ?? DEFAULT_MAX_CLAUDE_CALLS_PER_DAY)
    ),
    ...(configuredCliPath ? { claudeCliPath: configuredCliPath } : {}),
    claudeCli: {
      command: configuredCliPath ?? resolvedExe.executablePath,
      model: opts?.claudeModel ?? existingCfg?.claudeCli?.model ?? ""
    },
    metaMarketingApiVersion: existingCfg?.metaMarketingApiVersion ?? "v25.0",
    metaGraphApiVersion: existingCfg?.metaGraphApiVersion ?? "v21.0",
    executionMode: "AUTOPILOT_24X7",
    daemon: existingCfg?.daemon ?? { enabled: false, intervalMinutes: 60 },
    nineRouter: {
      baseUrl: opts?.nineRouterBaseUrl ?? existingCfg?.nineRouter?.baseUrl ?? "http://localhost:20128/v1",
      apiKey: opts?.nineRouterApiKey ?? process.env.NINE_ROUTER_API_KEY ?? "9router-local",
      model: opts?.nineRouterModel ?? DEFAULT_NINE_ROUTER_MODEL
    },
    telegram: {
      enabled: telegramEnabled,
      botToken: telegramEnabled ? (opts?.telegramBotToken ?? "") : "",
      ownerChatId: telegramEnabled ? (opts?.telegramOwnerChatId ?? "") : ""
    }
  };

  const cfgPath = autopilotConfigPath(rootDir);
  await fs.mkdir(path.dirname(cfgPath), { recursive: true });

  await Promise.all([
    fs.writeFile(mcpConfigPath, JSON.stringify(mcpConfig, null, 2) + "\n", "utf8"),
    fs.writeFile(cfgPath, JSON.stringify(workspaceCfg, null, 2) + "\n", "utf8")
  ]);

  let claudeSelfTest: ClaudeCliSelfTestResult | undefined;
  if (llmProvider === "CLAUDE_CODE" && opts?.runClaudeSelfTest !== false) {
    claudeSelfTest = await runClaudeCliSelfTest({
      rootDir,
      claudeCliPath: configuredCliPath,
      model: workspaceCfg.claudeCli?.model,
      timeoutMs: 15_000
    });
  }

  return {
    mcpConfigPath,
    autopilotConfigPath: cfgPath,
    llmProvider,
    telegramEnabled,
    ...(claudeSelfTest ? { claudeSelfTest } : {})
  };
}

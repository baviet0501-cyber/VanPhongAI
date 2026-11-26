import fs from "node:fs/promises";
import path from "node:path";
import type { TelegramConfig } from "../autopilot/telegram-adapter.js";
import { DEFAULT_NINE_ROUTER_MODEL } from "../autopilot/llm-9router-client.js";

export interface AutopilotWorkspaceConfig {
  executionMode: "AUTOPILOT_24X7" | "MANUAL_REVIEW";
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
    const raw = await fs.readFile(autopilotConfigPath(rootDir), "utf8");
    return JSON.parse(raw) as AutopilotWorkspaceConfig;
  } catch {
    return {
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
): Promise<{ mcpConfigPath: string; autopilotConfigPath: string; telegramEnabled: boolean }> {
  const mcpConfigPath = path.join(rootDir, ".mcp.json");
  const mcpConfig = {
    mcpServers: {
      "vanphongai-brain": {
        command: "npx",
        args: ["tsx", "src/mcp/server.ts"],
        cwd: rootDir
      }
    }
  };

  // Telegram is strictly OPT-IN during setup (defaults to false so standalone mode works out-of-the-box)
  const existingCfg = await readAutopilotConfig(rootDir).catch(() => null);
  const telegramEnabled = Boolean(opts?.enableTelegram);
  const workspaceCfg: AutopilotWorkspaceConfig = {
    executionMode: "AUTOPILOT_24X7",
    daemon: existingCfg?.daemon ?? { enabled: false, intervalMinutes: 60 },
    nineRouter: {
      baseUrl: opts?.nineRouterBaseUrl ?? "http://localhost:20128/v1",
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

  return {
    mcpConfigPath,
    autopilotConfigPath: cfgPath,
    telegramEnabled
  };
}

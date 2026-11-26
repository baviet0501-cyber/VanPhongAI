import type http from "node:http";
import { ZodError } from "zod";
import { getBrandPaths } from "../brain/vault.js";
import { listBrandDraftQueue } from "../autopilot/draft-queue-and-trust.js";
import {
  AGENT_ROLE_IDS,
  AGENT_RUNTIME_PRESETS,
  ALLOWED_CLAUDE_PRIMARY_ALIASES,
  ALLOWED_CLAUDE_SUBAGENT_ALIASES,
  ALLOWED_CODEX_MODELS,
  SUBAGENT_ROLE_IDS,
  applyAgentRuntimePreset,
  buildDefaultAgentRuntime,
  readAgentRuntime,
  updateRoleModel,
  writeAgentRuntime
} from "../agents/agent-runtime-config.js";
import { summarizeUsageLast7Days } from "../llm/usage-ledger.js";
import { resolveActiveBrandOrNull } from "./office-state.js";

export interface ModelsRouteContext {
  rootDir: string;
  pathname: string;
  method: string;
  readJsonBody: (req: http.IncomingMessage) => Promise<Record<string, unknown>>;
  sendJson: (res: http.ServerResponse, statusCode: number, data: unknown) => void;
}

function formatValidationError(err: unknown): string {
  if (err instanceof ZodError) {
    return err.issues.map((i) => `${i.path.join(".") || "config"}: ${i.message}`).join(" | ");
  }
  return err instanceof Error ? err.message : String(err);
}

export async function handleModelsApiRoute(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  ctx: ModelsRouteContext
): Promise<boolean> {
  const { rootDir, pathname, method, readJsonBody, sendJson } = ctx;

  if (method === "GET" && pathname === "/api/models/runtime") {
    const activeBrand = await resolveActiveBrandOrNull(rootDir);
    const drafts = activeBrand
      ? await listBrandDraftQueue(getBrandPaths(rootDir, activeBrand).brandRoot, 200).catch(
          () => []
        )
      : [];
    let invalidConfigError: string | null = null;
    const [runtimeState, usageLast7Days] = await Promise.all([
      readAgentRuntime(rootDir).catch((err: unknown) => {
        // Keep the panel usable so the owner can overwrite a corrupt file instead of seeing a 500.
        invalidConfigError = formatValidationError(err);
        return { exists: true, config: buildDefaultAgentRuntime() };
      }),
      summarizeUsageLast7Days(rootDir, { drafts })
    ]);

    sendJson(res, 200, {
      exists: runtimeState.exists,
      invalidConfigError,
      config: runtimeState.config,
      presets: AGENT_RUNTIME_PRESETS,
      roleIds: AGENT_ROLE_IDS,
      subagentRoleIds: SUBAGENT_ROLE_IDS,
      allowedClaudePrimaryModels: ALLOWED_CLAUDE_PRIMARY_ALIASES,
      allowedClaudeSubagentModels: ALLOWED_CLAUDE_SUBAGENT_ALIASES,
      allowedCodexModels: ALLOWED_CODEX_MODELS,
      usageLast7Days
    });
    return true;
  }

  if (method === "POST" && pathname === "/api/models/runtime") {
    const body = await readJsonBody(req);
    try {
      const updated =
        typeof body.roleId === "string"
          ? await updateRoleModel(
              rootDir,
              body.roleId,
              {
                provider: String(body.provider ?? "CLAUDE_CODE") as "CLAUDE_CODE" | "CODEX",
                model: String(body.model ?? ""),
                fallbackModel:
                  body.fallbackModel === null
                    ? null
                    : typeof body.fallbackModel === "string"
                      ? body.fallbackModel
                      : undefined
              },
              "OWNER_UI"
            )
          : await writeAgentRuntime(rootDir, body, "OWNER_UI");

      sendJson(res, 200, { exists: true, config: updated });
    } catch (err) {
      sendJson(res, 400, { error: formatValidationError(err) });
    }
    return true;
  }

  if (method === "POST" && pathname === "/api/models/preset") {
    const body = await readJsonBody(req);
    try {
      const preset = String(body.preset ?? "").trim();
      const updated = await applyAgentRuntimePreset(rootDir, preset, "OWNER_UI");
      sendJson(res, 200, { exists: true, config: updated });
    } catch (err) {
      sendJson(res, 400, { error: formatValidationError(err) });
    }
    return true;
  }

  return false;
}

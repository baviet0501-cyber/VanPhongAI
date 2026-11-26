import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { enqueueOwnerEscalation } from "../autopilot/owner-inbox.js";
import { OptionalTelegramAdapter } from "../autopilot/telegram-adapter.js";
import { getActiveBrand, getBrandPaths } from "../brain/vault.js";
import { resolveClaudeCliExecutable } from "../llm/claude-cli-provider.js";
import { readGlobalConnections } from "../office-server/connections-manager.js";
import {
  EXTRA_SKILL_FILES_WARNING_VI,
  computeSkillSha256,
  detectSkillDirHasExtraFiles,
  parseSkillFrontmatter,
  readSkillCatalog,
  resolveSkillAbsolutePath,
  type SkillCatalogEntry
} from "./skill-catalog.js";

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT_FALLBACK = path.resolve(MODULE_DIR, "..", "..");

export const MAX_SKILLS_PER_ROLE = 8;
export const SKILL_ACTOR_KINDS = ["OWNER_UI", "OWNER_CLI"] as const;
export type SkillActorKind = (typeof SKILL_ACTOR_KINDS)[number];
export const SKILL_HISTORY_ACTIONS = ["ADD", "REMOVE", "CONFIRM"] as const;
export type SkillHistoryAction = (typeof SKILL_HISTORY_ACTIONS)[number];

export const SUBAGENT_ROLE_IDS = [
  "doi-thu",
  "tin-tuc",
  "noi-dung",
  "dang-bai",
  "quang-cao"
] as const;

export const AGENT_ROLE_IDS = [
  "orchestrator",
  ...SUBAGENT_ROLE_IDS,
  "reviewer"
] as const;

export type SubagentRoleId = (typeof SUBAGENT_ROLE_IDS)[number];
export type AgentRoleId = (typeof AGENT_ROLE_IDS)[number];

export const AGENT_PROVIDER_KINDS = ["CLAUDE_CODE", "CODEX"] as const;
export type AgentProviderKind = (typeof AGENT_PROVIDER_KINDS)[number];

export const AGENT_RUNTIME_UPDATED_BY = ["OWNER_UI", "OWNER_CLI", "DEFAULT"] as const;
export type AgentRuntimeUpdatedBy = (typeof AGENT_RUNTIME_UPDATED_BY)[number];

export const ALLOWED_CLAUDE_SUBAGENT_ALIASES = [
  "sonnet",
  "opus",
  "haiku",
  "fable",
  "inherit"
] as const;

export const ALLOWED_CLAUDE_PRIMARY_ALIASES = [
  "sonnet",
  "opus",
  "haiku",
  "fable"
] as const;

export const CLAUDE_FULL_MODEL_REGEX = /^claude-[a-z0-9-]+$/;

/**
 * Models offered for `codex exec --model`. NOT verified against a real Codex CLI yet
 * (chưa kiểm): confirm each name on a logged-in machine before relying on it.
 */
export const ALLOWED_CODEX_MODELS = [
  "gpt-5.4",
  "gpt-5.3-codex",
  "gpt-5.2-codex",
  "gpt-5.1-codex",
  "gpt-5.1-codex-mini",
  "gpt-5.1-codex-max",
  "gpt-5-codex",
  "gpt-6.2-astra",
  "gpt-6.2-sol"
] as const;

export const MIN_CLAUDE_CLI_AGENTS_FILE_VERSION = "2.1.281";

export type AgentPresetName = "tiet-kiem" | "can-bang" | "chat-luong";

export function isSubagentRole(roleId: string): roleId is SubagentRoleId {
  return (SUBAGENT_ROLE_IDS as readonly string[]).includes(roleId);
}

export function isBlockedClaudeModelName(model: string): boolean {
  const lower = model.trim().toLowerCase();
  if (!lower) return false;
  if (lower.includes("[1m]")) return true;
  if (lower === "opusplan" || lower.includes("opusplan")) return true;
  return false;
}

export function isValidClaudeModelForRole(model: string, roleId: AgentRoleId): boolean {
  const trimmed = model.trim();
  if (!trimmed || isBlockedClaudeModelName(trimmed)) return false;
  if (trimmed === "inherit") {
    return isSubagentRole(roleId);
  }
  if ((ALLOWED_CLAUDE_PRIMARY_ALIASES as readonly string[]).includes(trimmed)) {
    return true;
  }
  return CLAUDE_FULL_MODEL_REGEX.test(trimmed);
}

export function isValidCodexModel(model: string): boolean {
  const trimmed = model.trim();
  return (ALLOWED_CODEX_MODELS as readonly string[]).includes(trimmed);
}

/**
 * Relative cost tier for Claude models to ensure `--fallback-model` is never more expensive
 * than the primary model.
 */
function claudeModelCostTier(model: string): number {
  const lower = model.trim().toLowerCase();
  if (lower === "haiku" || lower.startsWith("claude-haiku-")) return 1;
  if (lower === "sonnet" || lower.startsWith("claude-sonnet-")) return 2;
  if (lower === "fable" || lower.startsWith("claude-fable-")) return 3;
  if (lower === "opus" || lower.startsWith("claude-opus-")) return 4;
  return 2;
}

export function validateFallbackModelsForPrimary(
  primaryModel: string,
  fallbackRaw: string
): { valid: boolean; reason?: string; models: string[] } {
  const parts = fallbackRaw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) {
    return { valid: false, reason: "fallbackModel không được rỗng nếu đã khai báo.", models: [] };
  }
  if (primaryModel.trim() === "inherit") {
    return {
      valid: false,
      reason: "Không đặt fallbackModel khi model chính đang là 'inherit'.",
      models: []
    };
  }
  const primaryTier = claudeModelCostTier(primaryModel);
  for (const fb of parts) {
    if (isBlockedClaudeModelName(fb)) {
      return {
        valid: false,
        reason: `Model dự phòng '${fb}' nằm trong danh sách bị chặn ([1m] hoặc opusplan).`,
        models: []
      };
    }
    if (fb === "inherit") {
      return {
        valid: false,
        reason: "Model dự phòng không được là 'inherit'.",
        models: []
      };
    }
    if (!isValidClaudeModelForRole(fb, "orchestrator")) {
      return {
        valid: false,
        reason: `Model dự phòng '${fb}' không nằm trong danh sách Claude hợp lệ.`,
        models: []
      };
    }
    if (claudeModelCostTier(fb) > primaryTier) {
      return {
        valid: false,
        reason: `Model dự phòng '${fb}' đắt hơn model chính '${primaryModel}' (chỉ nhận model rẻ hơn hoặc bằng).`,
        models: []
      };
    }
  }
  return { valid: true, models: parts };
}

export const SkillPinEntrySchema = z
  .object({
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    attachedAt: z.string().min(1),
    attachedBy: z.enum(SKILL_ACTOR_KINDS),
    confirmedAt: z.string().min(1).optional(),
    nguon: z.string().min(1).optional(),
    sourcePath: z.string().min(1).optional()
  })
  .strict();

export type SkillPinEntry = z.infer<typeof SkillPinEntrySchema>;

export const SkillHistoryEntrySchema = z
  .object({
    at: z.string().min(1),
    by: z.enum(SKILL_ACTOR_KINDS),
    action: z.enum(SKILL_HISTORY_ACTIONS),
    roleId: z.enum(SUBAGENT_ROLE_IDS),
    skillId: z.string().min(1),
    sha256: z.string().regex(/^[a-f0-9]{64}$/)
  })
  .strict();

export type SkillHistoryEntry = z.infer<typeof SkillHistoryEntrySchema>;

export const RoleRuntimeEntrySchema = z
  .object({
    provider: z.enum(AGENT_PROVIDER_KINDS),
    model: z.string().min(1),
    fallbackModel: z.string().min(1).optional(),
    skills: z
      .array(z.string().min(1))
      .max(MAX_SKILLS_PER_ROLE, `Mỗi vai chỉ gắn tối đa ${MAX_SKILLS_PER_ROLE} skill.`)
      .optional(),
    skillPins: z.record(z.string().min(1), SkillPinEntrySchema).optional()
  })
  .strict();

export type RoleRuntimeEntry = z.infer<typeof RoleRuntimeEntrySchema>;

function validateRoleEntry(
  roleId: AgentRoleId,
  entry: RoleRuntimeEntry,
  ctx: z.RefinementCtx,
  pathPrefix: Array<string | number>
): void {
  if (entry.provider === "CODEX") {
    if (roleId !== "reviewer") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [...pathPrefix, "provider"],
        message: "Chạy chuỗi bằng Codex: đợt sau (đợt này CODEX chỉ dùng cho vai 'reviewer')."
      });
      return;
    }
    if (!isValidCodexModel(entry.model)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [...pathPrefix, "model"],
        message: `Model Codex '${entry.model}' không hợp lệ. Chỉ nhận: ${ALLOWED_CODEX_MODELS.join(", ")}.`
      });
    }
    if (entry.fallbackModel !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [...pathPrefix, "fallbackModel"],
        message: "fallbackModel chỉ áp dụng cho provider CLAUDE_CODE."
      });
    }
    if (entry.skills && entry.skills.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [...pathPrefix, "skills"],
        message: "skills chỉ dùng cho subagent Claude."
      });
    }
    if (entry.skillPins && Object.keys(entry.skillPins).length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [...pathPrefix, "skillPins"],
        message: "skillPins chỉ dùng cho subagent Claude."
      });
    }
    return;
  }

  // CLAUDE_CODE validation
  if (isBlockedClaudeModelName(entry.model)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [...pathPrefix, "model"],
      message: `Model Claude '${entry.model}' bị chặn (cấm [1m] và opusplan để bảo vệ hạn mức gói Max).`
    });
    return;
  }

  if (!isValidClaudeModelForRole(entry.model, roleId)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [...pathPrefix, "model"],
      message:
        entry.model.trim() === "inherit"
          ? `Model 'inherit' chỉ dùng cho 5 subagent (${SUBAGENT_ROLE_IDS.join(", ")}), không dùng cho '${roleId}'.`
          : `Model Claude '${entry.model}' không nằm trong danh sách cho phép.`
    });
    return;
  }

  if (entry.fallbackModel !== undefined) {
    const fbCheck = validateFallbackModelsForPrimary(entry.model, entry.fallbackModel);
    if (!fbCheck.valid) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [...pathPrefix, "fallbackModel"],
        message: fbCheck.reason ?? "fallbackModel không hợp lệ."
      });
    }
  }

  if (entry.skills && !isSubagentRole(roleId)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [...pathPrefix, "skills"],
      message: `Trường skills chỉ áp dụng cho 5 subagent Claude, không dùng cho '${roleId}'.`
    });
  }

  if (entry.skillPins && !isSubagentRole(roleId)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [...pathPrefix, "skillPins"],
      message: `Trường skillPins chỉ áp dụng cho 5 subagent Claude, không dùng cho '${roleId}'.`
    });
  }
}

export const AgentRuntimeRolesSchema = z
  .object({
    orchestrator: RoleRuntimeEntrySchema,
    "doi-thu": RoleRuntimeEntrySchema,
    "tin-tuc": RoleRuntimeEntrySchema,
    "noi-dung": RoleRuntimeEntrySchema,
    "dang-bai": RoleRuntimeEntrySchema,
    "quang-cao": RoleRuntimeEntrySchema,
    reviewer: RoleRuntimeEntrySchema
  })
  .strict()
  .superRefine((roles, ctx) => {
    for (const roleId of AGENT_ROLE_IDS) {
      validateRoleEntry(roleId, roles[roleId], ctx, [roleId]);
    }
  });

export const AgentRuntimeConfigSchema = z
  .object({
    version: z.literal(1),
    updatedAt: z.string().min(1),
    updatedBy: z.enum(AGENT_RUNTIME_UPDATED_BY),
    roles: AgentRuntimeRolesSchema,
    skillHistory: z.array(SkillHistoryEntrySchema).optional()
  })
  .strict();

export type AgentRuntimeConfig = z.infer<typeof AgentRuntimeConfigSchema>;

export const AGENT_RUNTIME_PRESETS: Record<
  AgentPresetName,
  Record<AgentRoleId, { provider: "CLAUDE_CODE"; model: string }>
> = {
  "tiet-kiem": {
    orchestrator: { provider: "CLAUDE_CODE", model: "sonnet" },
    "doi-thu": { provider: "CLAUDE_CODE", model: "sonnet" },
    "tin-tuc": { provider: "CLAUDE_CODE", model: "haiku" },
    "noi-dung": { provider: "CLAUDE_CODE", model: "sonnet" },
    "dang-bai": { provider: "CLAUDE_CODE", model: "haiku" },
    "quang-cao": { provider: "CLAUDE_CODE", model: "haiku" },
    reviewer: { provider: "CLAUDE_CODE", model: "sonnet" }
  },
  "can-bang": {
    orchestrator: { provider: "CLAUDE_CODE", model: "sonnet" },
    "doi-thu": { provider: "CLAUDE_CODE", model: "sonnet" },
    "tin-tuc": { provider: "CLAUDE_CODE", model: "sonnet" },
    "noi-dung": { provider: "CLAUDE_CODE", model: "opus" },
    "dang-bai": { provider: "CLAUDE_CODE", model: "haiku" },
    "quang-cao": { provider: "CLAUDE_CODE", model: "sonnet" },
    reviewer: { provider: "CLAUDE_CODE", model: "sonnet" }
  },
  "chat-luong": {
    orchestrator: { provider: "CLAUDE_CODE", model: "opus" },
    "doi-thu": { provider: "CLAUDE_CODE", model: "opus" },
    "tin-tuc": { provider: "CLAUDE_CODE", model: "sonnet" },
    "noi-dung": { provider: "CLAUDE_CODE", model: "opus" },
    "dang-bai": { provider: "CLAUDE_CODE", model: "sonnet" },
    "quang-cao": { provider: "CLAUDE_CODE", model: "opus" },
    reviewer: { provider: "CLAUDE_CODE", model: "opus" }
  }
};

export function agentRuntimeFilePath(rootDir: string): string {
  return path.resolve(rootDir, "workspace", "agent-runtime.json");
}

export const PINNED_SKILL_NAME_PREFIX = "vp-pin-";
export const MAX_PINNED_SKILL_NAME_LENGTH = 64;

export function generatedAgentsFilePath(rootDir: string): string {
  return path.resolve(rootDir, "workspace", ".runs", "agents.generated.json");
}

export function vpSkillsPluginDirPath(rootDir: string): string {
  return path.resolve(rootDir, "workspace", ".runtime", "vp-skills");
}

function resolveEffectiveCatalogRoot(rootDir: string, catalogRootOverride?: string): string {
  if (catalogRootOverride) {
    return path.resolve(catalogRootOverride);
  }
  const resolvedRoot = path.resolve(rootDir);
  return fsSync.existsSync(path.join(resolvedRoot, "skills"))
    ? resolvedRoot
    : REPO_ROOT_FALLBACK;
}

export function buildDefaultAgentRuntime(): AgentRuntimeConfig {
  const preset = AGENT_RUNTIME_PRESETS["can-bang"];
  return {
    version: 1,
    updatedAt: new Date(0).toISOString(),
    updatedBy: "DEFAULT",
    roles: {
      orchestrator: { ...preset.orchestrator },
      "doi-thu": { ...preset["doi-thu"] },
      "tin-tuc": { ...preset["tin-tuc"] },
      "noi-dung": { ...preset["noi-dung"] },
      "dang-bai": { ...preset["dang-bai"] },
      "quang-cao": { ...preset["quang-cao"] },
      reviewer: { ...preset.reviewer }
    }
  };
}

const runtimeWriteQueues = new Map<string, Promise<unknown>>();

async function withAgentRuntimeLock<T>(rootDir: string, fn: () => Promise<T>): Promise<T> {
  const key = path.resolve(rootDir);
  const prev = runtimeWriteQueues.get(key) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  runtimeWriteQueues.set(key, prev.then(() => gate, () => gate));
  await prev;

  const lockFile = path.resolve(rootDir, "workspace", ".runs", "agent-runtime.lock");
  await fs.mkdir(path.dirname(lockFile), { recursive: true });

  const startedAt = Date.now();
  let fileLockHeld = false;
  while (Date.now() - startedAt < 5000) {
    try {
      const handle = await fs.open(lockFile, "wx");
      await handle.writeFile(
        JSON.stringify({ pid: process.pid, at: new Date().toISOString() }),
        "utf8"
      );
      await handle.close();
      fileLockHeld = true;
      break;
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code !== "EEXIST") {
        throw err;
      }
      const stat = await fs.stat(lockFile).catch(() => null);
      if (stat && Date.now() - stat.mtimeMs > 30_000) {
        await fs.rm(lockFile, { force: true }).catch(() => undefined);
        continue;
      }
      await new Promise((r) => setTimeout(r, 25));
    }
  }

  if (!fileLockHeld) {
    release();
    throw new Error(
      "AGENT_RUNTIME_LOCK_TIMEOUT: Một tiến trình khác đang ghi workspace/agent-runtime.json; thử lại sau vài giây."
    );
  }

  try {
    return await fn();
  } finally {
    if (fileLockHeld) {
      await fs.rm(lockFile, { force: true }).catch(() => undefined);
    }
    release();
  }
}

async function atomicWriteJsonFile(targetPath: string, payload: unknown): Promise<void> {
  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  const tmpPath = `${targetPath}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(payload, null, 2) + "\n", "utf8");
  await fs.rename(tmpPath, targetPath);
}

export async function readAgentRuntime(rootDir: string): Promise<{
  exists: boolean;
  config: AgentRuntimeConfig;
}> {
  const filePath = agentRuntimeFilePath(rootDir);
  try {
    const raw = await fs.readFile(filePath, "utf8");
    const parsed = AgentRuntimeConfigSchema.parse(JSON.parse(raw));
    return { exists: true, config: parsed };
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === "ENOENT") {
      return { exists: false, config: buildDefaultAgentRuntime() };
    }
    throw err;
  }
}

export async function writeAgentRuntime(
  rootDir: string,
  rawConfig: unknown,
  updatedBy: AgentRuntimeUpdatedBy
): Promise<AgentRuntimeConfig> {
  return withAgentRuntimeLock(rootDir, async () => {
    const candidateObj =
      rawConfig && typeof rawConfig === "object" && !Array.isArray(rawConfig)
        ? (rawConfig as Record<string, unknown>)
        : {};
    // `skills` is owned by updateRoleSkills(): a full-config save (the model panel) must neither
    // overwrite attached skills with a stale client copy nor attach skills that skip its checks.
    // A corrupt file must stay repairable from the panel, so fall back to defaults here.
    const current = await readAgentRuntime(rootDir).catch(() => ({
      exists: false,
      config: buildDefaultAgentRuntime()
    }));
    const candidateRoles =
      candidateObj.roles && typeof candidateObj.roles === "object" && !Array.isArray(candidateObj.roles)
        ? (candidateObj.roles as Record<string, unknown>)
        : null;
    let rolesForParse: unknown = candidateObj.roles;
    if (candidateRoles) {
      const merged: Record<string, unknown> = {};
      for (const [roleId, rawEntry] of Object.entries(candidateRoles)) {
        if (!rawEntry || typeof rawEntry !== "object" || Array.isArray(rawEntry)) {
          merged[roleId] = rawEntry;
          continue;
        }
        const {
          skills: _ignoredClientSkills,
          skillPins: _ignoredClientPins,
          ...rest
        } = rawEntry as Record<string, unknown>;
        const existingRole = (AGENT_ROLE_IDS as readonly string[]).includes(roleId)
          ? current.config.roles[roleId as AgentRoleId]
          : undefined;
        const existingSkills = existingRole?.skills;
        const existingPins = existingRole?.skillPins;
        merged[roleId] =
          existingSkills && existingSkills.length > 0 && rest.provider === "CLAUDE_CODE"
            ? {
                ...rest,
                skills: [...existingSkills],
                ...(existingPins && Object.keys(existingPins).length > 0
                  ? { skillPins: { ...existingPins } }
                  : {})
              }
            : rest;
      }
      rolesForParse = merged;
    }
    const existingHistory = current.config.skillHistory;
    const normalized = AgentRuntimeConfigSchema.parse({
      version: 1,
      updatedAt: new Date().toISOString(),
      updatedBy,
      roles: rolesForParse,
      ...(existingHistory && existingHistory.length > 0
        ? { skillHistory: [...existingHistory] }
        : {})
    });
    await atomicWriteJsonFile(agentRuntimeFilePath(rootDir), normalized);
    return normalized;
  });
}

export async function updateRoleModel(
  rootDir: string,
  roleIdRaw: string,
  patch: {
    provider: AgentProviderKind;
    model: string;
    fallbackModel?: string | null;
  },
  updatedBy: AgentRuntimeUpdatedBy
): Promise<AgentRuntimeConfig> {
  if (!(AGENT_ROLE_IDS as readonly string[]).includes(roleIdRaw)) {
    throw new Error(
      `UNKNOWN_AGENT_ROLE: Mã vai '${roleIdRaw}' không hợp lệ. Chỉ nhận: ${AGENT_ROLE_IDS.join(", ")}.`
    );
  }
  const roleId = roleIdRaw as AgentRoleId;

  return withAgentRuntimeLock(rootDir, async () => {
    const current = await readAgentRuntime(rootDir);
    const prevEntry = current.config.roles[roleId];
    const nextEntry: RoleRuntimeEntry = {
      provider: patch.provider,
      model: patch.model.trim(),
      ...(patch.fallbackModel === null
        ? {}
        : patch.fallbackModel !== undefined && patch.fallbackModel.trim() !== ""
          ? { fallbackModel: patch.fallbackModel.trim() }
          : prevEntry.fallbackModel && patch.provider === "CLAUDE_CODE"
            ? { fallbackModel: prevEntry.fallbackModel }
            : {}),
      ...(prevEntry.skills && prevEntry.skills.length > 0 && patch.provider === "CLAUDE_CODE"
        ? {
            skills: [...prevEntry.skills],
            ...(prevEntry.skillPins && Object.keys(prevEntry.skillPins).length > 0
              ? { skillPins: { ...prevEntry.skillPins } }
              : {})
          }
        : {})
    };

    const existingHistory = current.config.skillHistory;
    const nextConfig = AgentRuntimeConfigSchema.parse({
      version: 1,
      updatedAt: new Date().toISOString(),
      updatedBy,
      roles: {
        ...current.config.roles,
        [roleId]: nextEntry
      },
      ...(existingHistory && existingHistory.length > 0
        ? { skillHistory: [...existingHistory] }
        : {})
    });
    await atomicWriteJsonFile(agentRuntimeFilePath(rootDir), nextConfig);
    return nextConfig;
  });
}

export async function applyAgentRuntimePreset(
  rootDir: string,
  presetNameRaw: string,
  updatedBy: AgentRuntimeUpdatedBy
): Promise<AgentRuntimeConfig> {
  if (!Object.prototype.hasOwnProperty.call(AGENT_RUNTIME_PRESETS, presetNameRaw)) {
    throw new Error(
      `UNKNOWN_PRESET: Bộ cài sẵn '${presetNameRaw}' không hợp lệ. Chỉ nhận: tiet-kiem, can-bang, chat-luong.`
    );
  }
  const presetName = presetNameRaw as AgentPresetName;
  const preset = AGENT_RUNTIME_PRESETS[presetName];

  return withAgentRuntimeLock(rootDir, async () => {
    const current = await readAgentRuntime(rootDir);
    const nextRoles = { ...current.config.roles };
    for (const roleId of AGENT_ROLE_IDS) {
      const existingRole = current.config.roles[roleId];
      const existingSkills = existingRole.skills;
      const existingPins = existingRole.skillPins;
      nextRoles[roleId] = {
        provider: preset[roleId].provider,
        model: preset[roleId].model,
        ...(existingSkills && existingSkills.length > 0 && isSubagentRole(roleId)
          ? {
              skills: [...existingSkills],
              ...(existingPins && Object.keys(existingPins).length > 0
                ? { skillPins: { ...existingPins } }
                : {})
            }
          : {})
      };
    }

    const existingHistory = current.config.skillHistory;
    const nextConfig = AgentRuntimeConfigSchema.parse({
      version: 1,
      updatedAt: new Date().toISOString(),
      updatedBy,
      roles: nextRoles,
      ...(existingHistory && existingHistory.length > 0
        ? { skillHistory: [...existingHistory] }
        : {})
    });
    await atomicWriteJsonFile(agentRuntimeFilePath(rootDir), nextConfig);
    return nextConfig;
  });
}

export interface UpdateRoleSkillsOptions {
  action?: "SET" | "ADD" | "REMOVE" | "CONFIRM";
  targetSkillId?: string;
  catalogRootDir?: string;
  userClaudeDir?: string;
}

/**
 * Contract for Session A2: ONLY entry point allowed to write `skills` (plus `skillPins` & `skillHistory`)
 * on a Claude subagent role without touching models/providers.
 */
export async function updateRoleSkills(
  rootDir: string,
  roleIdRaw: string,
  skills: string[],
  updatedBy: AgentRuntimeUpdatedBy = "OWNER_UI",
  opts?: UpdateRoleSkillsOptions
): Promise<AgentRuntimeConfig> {
  if (!isSubagentRole(roleIdRaw)) {
    throw new Error(
      `INVALID_SKILL_ROLE: Chỉ 5 subagent Claude (${SUBAGENT_ROLE_IDS.join(", ")}) mới gắn được skills (từ chối '${roleIdRaw}').`
    );
  }
  const roleId: SubagentRoleId = roleIdRaw;
  const actor: SkillActorKind = updatedBy === "OWNER_CLI" ? "OWNER_CLI" : "OWNER_UI";
  const action = opts?.action ?? "SET";
  const effectiveCatalogRoot = resolveEffectiveCatalogRoot(rootDir, opts?.catalogRootDir);

  return withAgentRuntimeLock(rootDir, async () => {
    const [current, catalog] = await Promise.all([
      readAgentRuntime(rootDir),
      readSkillCatalog({
        rootDir: effectiveCatalogRoot,
        userClaudeDir: opts?.userClaudeDir,
        skipRuntimeLookup: true
      })
    ]);

    const catalogById = new Map<string, SkillCatalogEntry>(
      catalog.skills.map((item) => [item.id, item])
    );

    const verifySkillEligibleForAttach = async (skillId: string): Promise<{
      entry: SkillCatalogEntry;
      sha256: string;
    }> => {
      const catEntry = catalogById.get(skillId);
      if (!catEntry) {
        throw new Error(
          `SKILL_NOT_IN_CATALOG: Skill '${skillId}' không có trong danh mục skill hợp lệ.`
        );
      }
      const absPath = resolveSkillAbsolutePath(effectiveCatalogRoot, catEntry);
      let rawText: string;
      try {
        rawText = await fs.readFile(absPath, "utf8");
      } catch {
        throw new Error(
          `SKILL_NOT_FOUND_ON_DISK: Không đọc được file SKILL.md của '${skillId}' tại '${absPath}'.`
        );
      }
      const fm = parseSkillFrontmatter(rawText);
      if (catEntry.disableModelInvocation || fm.disableModelInvocation) {
        throw new Error(
          `SKILL_MODEL_INVOCATION_DISABLED: Skill '${skillId}' đặt disable-model-invocation: true nên không thể nạp sẵn cho subagent.`
        );
      }
      const sha256 = computeSkillSha256(rawText);
      return { entry: catEntry, sha256 };
    };

    const nowIso = new Date().toISOString();
    const prevEntry = current.config.roles[roleId];
    const prevSkills = [...(prevEntry.skills ?? [])];
    const nextPins: Record<string, SkillPinEntry> = { ...(prevEntry.skillPins ?? {}) };
    const nextHistory: SkillHistoryEntry[] = [...(current.config.skillHistory ?? [])];
    let nextSkills: string[];

    if (action === "ADD") {
      const targetId = (opts?.targetSkillId ?? skills[0] ?? "").trim();
      if (!targetId) {
        throw new Error("EMPTY_SKILL_ID: Thiếu mã skill cần gắn.");
      }
      const { entry: catEntry, sha256 } = await verifySkillEligibleForAttach(targetId);
      nextSkills = prevSkills.includes(targetId) ? [...prevSkills] : [...prevSkills, targetId];
      if (nextSkills.length > MAX_SKILLS_PER_ROLE) {
        throw new Error(
          `MAX_SKILLS_EXCEEDED: Mỗi vai chỉ được gắn tối đa ${MAX_SKILLS_PER_ROLE} skill (vai '${roleId}' đã đủ ${MAX_SKILLS_PER_ROLE} skill).`
        );
      }
      nextPins[targetId] = {
        sha256,
        attachedAt: nowIso,
        attachedBy: actor,
        nguon: catEntry.nguon,
        sourcePath: catEntry.sourcePath
      };
      nextHistory.push({
        at: nowIso,
        by: actor,
        action: "ADD",
        roleId,
        skillId: targetId,
        sha256
      });
    } else if (action === "REMOVE") {
      const targetId = (opts?.targetSkillId ?? skills[0] ?? "").trim();
      if (!targetId) {
        throw new Error("EMPTY_SKILL_ID: Thiếu mã skill cần gỡ.");
      }
      if (!prevSkills.includes(targetId)) {
        throw new Error(
          `SKILL_NOT_ATTACHED: Skill '${targetId}' hiện không gắn trên vai '${roleId}'.`
        );
      }
      const removedSha =
        nextPins[targetId]?.sha256 ?? catalogById.get(targetId)?.sha256 ?? "0".repeat(64);
      nextSkills = prevSkills.filter((id) => id !== targetId);
      delete nextPins[targetId];
      nextHistory.push({
        at: nowIso,
        by: actor,
        action: "REMOVE",
        roleId,
        skillId: targetId,
        sha256: removedSha
      });
    } else if (action === "CONFIRM") {
      const targetId = (opts?.targetSkillId ?? skills[0] ?? "").trim();
      if (!targetId) {
        throw new Error("EMPTY_SKILL_ID: Thiếu mã skill cần xác nhận lại.");
      }
      if (!prevSkills.includes(targetId)) {
        throw new Error(
          `SKILL_NOT_ATTACHED: Skill '${targetId}' hiện không gắn trên vai '${roleId}' nên không thể xác nhận lại.`
        );
      }
      const { entry: catEntry, sha256 } = await verifySkillEligibleForAttach(targetId);
      nextSkills = [...prevSkills];
      const existingPin = nextPins[targetId];
      nextPins[targetId] = {
        sha256,
        attachedAt: existingPin?.attachedAt ?? nowIso,
        attachedBy: existingPin?.attachedBy ?? actor,
        confirmedAt: nowIso,
        nguon: catEntry.nguon,
        sourcePath: catEntry.sourcePath
      };
      nextHistory.push({
        at: nowIso,
        by: actor,
        action: "CONFIRM",
        roleId,
        skillId: targetId,
        sha256
      });
    } else {
      const cleanSkills = Array.from(new Set(skills.map((s) => s.trim()).filter(Boolean)));
      if (cleanSkills.length > MAX_SKILLS_PER_ROLE) {
        throw new Error(
          `MAX_SKILLS_EXCEEDED: Mỗi vai chỉ được gắn tối đa ${MAX_SKILLS_PER_ROLE} skill (yêu cầu ${cleanSkills.length} skill).`
        );
      }
      const verifiedMap = new Map<string, { entry: SkillCatalogEntry; sha256: string }>();
      for (const skillId of cleanSkills) {
        verifiedMap.set(skillId, await verifySkillEligibleForAttach(skillId));
      }

      const rebuiltPins: Record<string, SkillPinEntry> = {};
      for (const skillId of cleanSkills) {
        const verified = verifiedMap.get(skillId)!;
        const wasAttached = prevSkills.includes(skillId);
        const oldPin = nextPins[skillId];
        if (wasAttached && oldPin) {
          rebuiltPins[skillId] = oldPin;
        } else {
          rebuiltPins[skillId] = {
            sha256: verified.sha256,
            attachedAt: nowIso,
            attachedBy: actor,
            nguon: verified.entry.nguon,
            sourcePath: verified.entry.sourcePath
          };
          nextHistory.push({
            at: nowIso,
            by: actor,
            action: "ADD",
            roleId,
            skillId,
            sha256: verified.sha256
          });
        }
      }

      for (const removedId of prevSkills) {
        if (!cleanSkills.includes(removedId)) {
          const removedSha =
            nextPins[removedId]?.sha256 ?? catalogById.get(removedId)?.sha256 ?? "0".repeat(64);
          nextHistory.push({
            at: nowIso,
            by: actor,
            action: "REMOVE",
            roleId,
            skillId: removedId,
            sha256: removedSha
          });
        }
      }

      nextSkills = cleanSkills;
      for (const k of Object.keys(nextPins)) {
        delete nextPins[k];
      }
      Object.assign(nextPins, rebuiltPins);
    }

    const trimmedHistory = nextHistory.slice(-200);
    const nextEntry: RoleRuntimeEntry = {
      provider: prevEntry.provider,
      model: prevEntry.model,
      ...(prevEntry.fallbackModel ? { fallbackModel: prevEntry.fallbackModel } : {}),
      ...(nextSkills.length > 0
        ? {
            skills: nextSkills,
            skillPins: nextPins
          }
        : {})
    };
    const nextConfig = AgentRuntimeConfigSchema.parse({
      version: 1,
      updatedAt: nowIso,
      updatedBy,
      roles: {
        ...current.config.roles,
        [roleId]: nextEntry
      },
      ...(trimmedHistory.length > 0 ? { skillHistory: trimmedHistory } : {})
    });
    await atomicWriteJsonFile(agentRuntimeFilePath(rootDir), nextConfig);
    return nextConfig;
  });
}

// ============================================================================
// Claude CLI Version Check & `--agents` Generated File Rendering
// ============================================================================

export function parseSemverTuple(raw: string): [number, number, number] | null {
  const m = /(\d+)\.(\d+)\.(\d+)/.exec(raw);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

export function compareSemverTuples(
  a: [number, number, number],
  b: [number, number, number]
): number {
  for (let i = 0; i < 3; i++) {
    if (a[i]! > b[i]!) return 1;
    if (a[i]! < b[i]!) return -1;
  }
  return 0;
}

export function isClaudeVersionSupportingAgentsFile(versionStr: string): boolean {
  const parsed = parseSemverTuple(versionStr);
  const minTuple = parseSemverTuple(MIN_CLAUDE_CLI_AGENTS_FILE_VERSION)!;
  if (!parsed) return false;
  return compareSemverTuples(parsed, minTuple) >= 0;
}

export async function checkClaudeCliAgentsSupport(opts?: {
  claudeCliPath?: string;
  versionStringOverride?: string;
}): Promise<{
  installed: boolean;
  supported: boolean;
  version: string | null;
  executablePath: string;
  reason?: string;
}> {
  if (opts?.versionStringOverride !== undefined) {
    const verTuple = parseSemverTuple(opts.versionStringOverride);
    const ver = verTuple ? verTuple.join(".") : null;
    const supported = verTuple ? isClaudeVersionSupportingAgentsFile(ver!) : false;
    return {
      installed: Boolean(ver),
      supported,
      version: ver,
      executablePath: opts.claudeCliPath ?? "claude",
      ...(!supported
        ? {
            reason: `Phiên bản Claude CLI '${opts.versionStringOverride}' < ${MIN_CLAUDE_CLI_AGENTS_FILE_VERSION}, chưa hỗ trợ --agents <file>.`
          }
        : {})
    };
  }

  const res = resolveClaudeCliExecutable({ claudeCliPath: opts?.claudeCliPath });
  if (!res.found) {
    return {
      installed: false,
      supported: false,
      version: null,
      executablePath: res.executablePath,
      reason: `Không tìm thấy Claude CLI (${res.executablePath}).`
    };
  }

  const isWinCmd = process.platform === "win32" && /\.(cmd|bat)$/i.test(res.executablePath);
  const cmdToRun = isWinCmd ? "cmd.exe" : res.executablePath;
  const cmdArgs = isWinCmd ? ["/d", "/c", res.executablePath, "--version"] : ["--version"];

  return new Promise((resolve) => {
    execFile(
      cmdToRun,
      cmdArgs,
      { windowsHide: true, timeout: 5000 },
      (err, stdout, stderr) => {
        const raw = `${stdout ?? ""}\n${stderr ?? ""}`.trim();
        const verTuple = parseSemverTuple(raw);
        if (err && !verTuple) {
          resolve({
            installed: false,
            supported: false,
            version: null,
            executablePath: res.executablePath,
            reason: `Không chạy được '${res.executablePath} --version': ${err.message}`
          });
          return;
        }
        const ver = verTuple ? verTuple.join(".") : null;
        const supported = ver ? isClaudeVersionSupportingAgentsFile(ver) : false;
        resolve({
          installed: true,
          supported,
          version: ver,
          executablePath: res.executablePath,
          ...(!supported
            ? {
                reason: `Phiên bản Claude CLI '${ver ?? raw}' cũ hơn ${MIN_CLAUDE_CLI_AGENTS_FILE_VERSION}, chưa hỗ trợ --agents <file>.`
              }
            : {})
        });
      }
    );
  });
}

export interface ParsedClaudeAgentMarkdown {
  name: string;
  description: string;
  tools: string[];
  prompt: string;
}

export function parseClaudeAgentMarkdown(rawContent: string, fallbackName: string): ParsedClaudeAgentMarkdown {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(rawContent);
  if (!match) {
    throw new Error(`INVALID_AGENT_MARKDOWN: Không tìm thấy frontmatter YAML cho '${fallbackName}'.`);
  }
  const frontmatter = match[1] ?? "";
  const prompt = (match[2] ?? "").trim();

  let name = fallbackName;
  let description = "";
  let toolsRaw = "";

  for (const line of frontmatter.split(/\r?\n/)) {
    const colonIdx = line.indexOf(":");
    if (colonIdx <= 0) continue;
    const key = line.slice(0, colonIdx).trim();
    const val = line.slice(colonIdx + 1).trim();
    if (key === "name") name = val;
    else if (key === "description") description = val;
    else if (key === "tools") toolsRaw = val;
  }

  const tools = toolsRaw
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

  return { name, description, tools, prompt };
}

export type AttachedSkillVerificationState =
  | "MATCH"
  | "SHA256_MISMATCH"
  | "MISSING_ON_DISK"
  | "UNPINNED"
  | "DISABLED_INVOCATION";

export interface AttachedRoleSkillStatusItem {
  skillId: string;
  ten: string;
  nguon: string;
  pinnedSha256: string | null;
  currentSha256: string | null;
  attachedAt: string | null;
  attachedBy: SkillActorKind | null;
  confirmedAt: string | null;
  state: AttachedSkillVerificationState;
  validForLoad: boolean;
  labelVi: string;
  hasExtraFiles: boolean;
  extraFilesWarning: string | null;
}

export interface InspectAttachedRoleSkillsResult {
  exists: boolean;
  maxSkillsPerRole: number;
  subagentRoleIds: readonly SubagentRoleId[];
  roles: Record<SubagentRoleId, AttachedRoleSkillStatusItem[]>;
  skillHistory: SkillHistoryEntry[];
  warnings: string[];
}

export async function inspectAttachedRoleSkills(
  rootDir: string,
  opts?: {
    catalogRootDir?: string;
    userClaudeDir?: string;
  }
): Promise<InspectAttachedRoleSkillsResult> {
  const effectiveCatalogRoot = resolveEffectiveCatalogRoot(rootDir, opts?.catalogRootDir);
  const [runtimeState, catalog] = await Promise.all([
    readAgentRuntime(rootDir),
    readSkillCatalog({
      rootDir: effectiveCatalogRoot,
      runtimeRootDir: rootDir,
      userClaudeDir: opts?.userClaudeDir,
      skipRuntimeLookup: true
    })
  ]);

  const catalogById = new Map<string, SkillCatalogEntry>(
    catalog.skills.map((item) => [item.id, item])
  );

  const roles = {} as Record<SubagentRoleId, AttachedRoleSkillStatusItem[]>;
  const warnings: string[] = [];

  for (const roleId of SUBAGENT_ROLE_IDS) {
    const roleCfg = runtimeState.config.roles[roleId];
    const items: AttachedRoleSkillStatusItem[] = [];

    for (const skillId of roleCfg.skills ?? []) {
      const pin = roleCfg.skillPins?.[skillId];
      const pinnedSha256 = pin?.sha256 ?? null;
      const catEntry = catalogById.get(skillId);

      if (!catEntry) {
        items.push({
          skillId,
          ten: skillId,
          nguon: pin?.nguon ?? "UNKNOWN",
          pinnedSha256,
          currentSha256: null,
          attachedAt: pin?.attachedAt ?? null,
          attachedBy: pin?.attachedBy ?? null,
          confirmedAt: pin?.confirmedAt ?? null,
          state: "MISSING_ON_DISK",
          validForLoad: false,
          labelVi: "Skill đã thay đổi hoặc mất file — chờ Chủ xác nhận lại",
          hasExtraFiles: false,
          extraFilesWarning: null
        });
        continue;
      }

      const absPath = resolveSkillAbsolutePath(effectiveCatalogRoot, catEntry);
      let currentSha256: string | null = null;
      let disableInvocation = catEntry.disableModelInvocation;
      try {
        const rawMd = await fs.readFile(absPath, "utf8");
        currentSha256 = computeSkillSha256(rawMd);
        disableInvocation = disableInvocation || parseSkillFrontmatter(rawMd).disableModelInvocation;
      } catch {
        currentSha256 = null;
      }

      const hasExtraFiles =
        catEntry.coFilePhu || (await detectSkillDirHasExtraFiles(path.dirname(absPath)));
      const extraFilesWarning = hasExtraFiles ? EXTRA_SKILL_FILES_WARNING_VI : null;
      if (hasExtraFiles) {
        warnings.push(`Vai '${roleId}' — skill '${skillId}': ${EXTRA_SKILL_FILES_WARNING_VI}`);
      }

      let state: AttachedSkillVerificationState;
      let labelVi: string;
      if (currentSha256 === null) {
        state = "MISSING_ON_DISK";
        labelVi = "Skill không tìm thấy trên đĩa — chờ Chủ xác nhận lại";
      } else if (disableInvocation) {
        state = "DISABLED_INVOCATION";
        labelVi = "Skill chặn nạp tự động (disable-model-invocation: true)";
      } else if (!pinnedSha256) {
        state = "UNPINNED";
        labelVi = "Skill đã thay đổi — chờ Chủ xác nhận lại";
      } else if (pinnedSha256 !== currentSha256) {
        state = "SHA256_MISMATCH";
        labelVi = "Skill đã thay đổi — chờ Chủ xác nhận lại";
      } else {
        state = "MATCH";
        labelVi = "Đã gắn — chưa xác minh";
      }

      items.push({
        skillId,
        ten: catEntry.ten,
        nguon: catEntry.nguon,
        pinnedSha256,
        currentSha256,
        attachedAt: pin?.attachedAt ?? null,
        attachedBy: pin?.attachedBy ?? null,
        confirmedAt: pin?.confirmedAt ?? null,
        state,
        validForLoad: state === "MATCH",
        labelVi,
        hasExtraFiles,
        extraFilesWarning
      });
    }

    roles[roleId] = items;
  }

  const historyDesc = [...(runtimeState.config.skillHistory ?? [])].reverse();
  return {
    exists: runtimeState.exists,
    maxSkillsPerRole: MAX_SKILLS_PER_ROLE,
    subagentRoleIds: SUBAGENT_ROLE_IDS,
    roles,
    skillHistory: historyDesc,
    warnings
  };
}

export async function checkClaudeAuthStatus(opts?: {
  claudeCliPath?: string;
}): Promise<{
  installed: boolean;
  loggedIn: boolean;
  authMethod: string | null;
}> {
  const res = resolveClaudeCliExecutable({ claudeCliPath: opts?.claudeCliPath });
  if (!res.found) {
    return { installed: false, loggedIn: false, authMethod: null };
  }
  const isWinCmd = process.platform === "win32" && /\.(cmd|bat)$/i.test(res.executablePath);
  const cmdToRun = isWinCmd ? "cmd.exe" : res.executablePath;
  const cmdArgs = isWinCmd
    ? ["/d", "/c", res.executablePath, "auth", "status"]
    : ["auth", "status"];

  return new Promise((resolve) => {
    execFile(
      cmdToRun,
      cmdArgs,
      { windowsHide: true, timeout: 4000 },
      (_err, stdout, stderr) => {
        const raw = `${stdout ?? ""}\n${stderr ?? ""}`.trim();
        try {
          const parsed = JSON.parse(stdout.trim()) as {
            loggedIn?: boolean;
            authMethod?: string;
          };
          resolve({
            installed: true,
            loggedIn: parsed.loggedIn === true,
            authMethod: typeof parsed.authMethod === "string" ? parsed.authMethod : null
          });
        } catch {
          const loggedIn =
            raw.length > 0 && !/not logged in|"loggedIn"\s*:\s*false/i.test(raw) && /loggedIn"\s*:\s*true/i.test(raw);
          resolve({ installed: true, loggedIn, authMethod: null });
        }
      }
    );
  });
}

export function sanitizePinnedSlugBody(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "skill";
}

export function assignPinnedSkillName(
  entry: Pick<SkillCatalogEntry, "id" | "ten">,
  pinnedBySkillId: Map<string, string>,
  usedPinnedNames: Set<string>
): string {
  const existing = pinnedBySkillId.get(entry.id);
  if (existing) return existing;

  const rawBody = sanitizePinnedSlugBody(entry.ten || path.basename(entry.id));
  const maxBaseBodyLen = MAX_PINNED_SKILL_NAME_LENGTH - PINNED_SKILL_NAME_PREFIX.length;
  const baseBody = rawBody.slice(0, maxBaseBodyLen).replace(/-+$/, "") || "skill";
  let candidate = `${PINNED_SKILL_NAME_PREFIX}${baseBody}`;

  let suffixNum = 2;
  while (usedPinnedNames.has(candidate)) {
    const suffix = `-${suffixNum}`;
    const maxBodyWithSuffix = Math.max(
      1,
      MAX_PINNED_SKILL_NAME_LENGTH - PINNED_SKILL_NAME_PREFIX.length - suffix.length
    );
    const trimmedBody = rawBody.slice(0, maxBodyWithSuffix).replace(/-+$/, "") || "s";
    candidate = `${PINNED_SKILL_NAME_PREFIX}${trimmedBody}${suffix}`;
    suffixNum++;
  }

  pinnedBySkillId.set(entry.id, candidate);
  usedPinnedNames.add(candidate);
  return candidate;
}

/**
 * Rewrites ONLY the frontmatter `name:` line to `pinnedName` (`vp-pin-<slug>`) on a verified copy,
 * inserting frontmatter or `name:` if absent, while preserving every other byte (including body CRLF/LF).
 */
export function rewriteSkillMarkdownPinnedName(
  rawSkillBytes: Buffer,
  pinnedName: string
): Buffer {
  const rawText = rawSkillBytes.toString("utf8");
  const hasUtf8Bom = rawText.startsWith("\uFEFF");
  const bomPrefix = hasUtf8Bom ? "\uFEFF" : "";
  const textNoBom = hasUtf8Bom ? rawText.slice(1) : rawText;

  const fmMatch = /^(---(\r?\n))(?:([\s\S]*?)(\r?\n))?(---(?:\r?\n|$))/.exec(textNoBom);
  if (!fmMatch) {
    const nl = textNoBom.includes("\r\n") ? "\r\n" : "\n";
    const injectedHeader = `${bomPrefix}---${nl}name: ${pinnedName}${nl}---${nl}`;
    const bodyBytes = hasUtf8Bom ? rawSkillBytes.subarray(3) : rawSkillBytes;
    return Buffer.concat([Buffer.from(injectedHeader, "utf8"), bodyBytes]);
  }

  const openFence = fmMatch[1]!;
  const fenceNl = fmMatch[2]!;
  const fmBody = fmMatch[3];
  const preCloseNl = fmMatch[4] ?? "";
  const closeFence = fmMatch[5]!;
  const headerByteLen = Buffer.byteLength(bomPrefix + fmMatch[0], "utf8");
  const restBytes = rawSkillBytes.subarray(headerByteLen);

  if (fmBody === undefined) {
    const rewrittenEmpty = Buffer.from(
      `${bomPrefix}${openFence}name: ${pinnedName}${fenceNl}${closeFence}`,
      "utf8"
    );
    return Buffer.concat([rewrittenEmpty, restBytes]);
  }

  const nameLineMatch = /^name:[ \t]*[^\r\n]*/m.exec(fmBody);
  let nextFmBody: string;
  if (nameLineMatch && nameLineMatch.index !== undefined) {
    nextFmBody =
      fmBody.slice(0, nameLineMatch.index) +
      `name: ${pinnedName}` +
      fmBody.slice(nameLineMatch.index + nameLineMatch[0].length);
  } else {
    nextFmBody =
      fmBody.length > 0
        ? `name: ${pinnedName}${fenceNl}${fmBody}`
        : `name: ${pinnedName}`;
  }

  const rewrittenHeader = Buffer.from(
    `${bomPrefix}${openFence}${nextFmBody}${preCloseNl}${closeFence}`,
    "utf8"
  );
  return Buffer.concat([rewrittenHeader, restBytes]);
}

async function notifyOwnerOnSkillDrift(
  rootDir: string,
  alerts: Array<{ roleId: SubagentRoleId; skillId: string; detail: string }>
): Promise<void> {
  if (alerts.length === 0) return;
  let activeBrand: string | null = null;
  try {
    activeBrand = await getActiveBrand(rootDir);
  } catch {
    activeBrand = null;
  }
  if (!activeBrand) return;

  const { brandRoot } = getBrandPaths(rootDir, activeBrand);
  const globalCfg = await readGlobalConnections(rootDir).catch(() => null);
  const tgAdapter = globalCfg
    ? new OptionalTelegramAdapter(globalCfg.telegram)
    : null;

  for (const item of alerts) {
    const summary = `skill ${item.skillId} đã thay đổi, cần chủ xác nhận lại (vai: ${item.roleId}; chi tiết: ${item.detail}). Hệ thống đã tạm ngắt không nạp skill này vào --agents cho tới khi Chủ xác nhận lại.`;
    try {
      const esc = await enqueueOwnerEscalation(brandRoot, {
        type: "SKILL_CHANGED_NEEDS_CONFIRM",
        title: `Skill ${item.skillId} đã thay đổi — cần Chủ xác nhận lại`,
        summary,
        dedupeKey: `SKILL_DRIFT:${item.roleId}:${item.skillId}:${new Date().toISOString().slice(0, 10)}`
      });
      if (tgAdapter && !esc.wasDeduplicated) {
        await tgAdapter.notifyEscalationIfEnabled(esc).catch(() => undefined);
      }
    } catch {
      // Never block renderClaudeLaunch if Owner Inbox or Telegram write fails
    }
  }
}

export interface GeneratedSubagentDefinition {
  description: string;
  prompt: string;
  tools: string[];
  model: string;
  skills?: string[];
}

export interface RenderClaudeLaunchResult {
  hasRuntimeConfig: boolean;
  skippedDueToVersion: boolean;
  claudeVersion: string | null;
  extraArgs: string[];
  generatedAgentsFilePath: string | null;
  generatedPluginDirPath?: string | null;
  generatedAgents: Record<string, GeneratedSubagentDefinition> | null;
  warnings: string[];
}

/**
 * Generates `workspace/.runs/agents.generated.json` from `.claude/agents/*.md` + `workspace/agent-runtime.json`
 * (NEVER modifying `.claude/agents/*.md`) and returns extra CLI args for `claude -p`.
 *
 * When `workspace/agent-runtime.json` does NOT exist, returns `extraArgs: []` to preserve exact existing behavior.
 */
export async function renderClaudeLaunch(
  rootDir: string,
  opts?: {
    claudeCliPath?: string;
    claudeVersionOverride?: string;
    catalogRootDir?: string;
    userClaudeDir?: string;
  }
): Promise<RenderClaudeLaunchResult> {
  const runtimeState = await readAgentRuntime(rootDir);
  if (!runtimeState.exists) {
    return {
      hasRuntimeConfig: false,
      skippedDueToVersion: false,
      claudeVersion: null,
      extraArgs: [],
      generatedAgentsFilePath: null,
      generatedPluginDirPath: null,
      generatedAgents: null,
      warnings: []
    };
  }

  const versionCheck = await checkClaudeCliAgentsSupport({
    claudeCliPath: opts?.claudeCliPath,
    versionStringOverride: opts?.claudeVersionOverride
  });

  if (!versionCheck.supported) {
    const warn =
      versionCheck.reason ??
      `Claude CLI < ${MIN_CLAUDE_CLI_AGENTS_FILE_VERSION}; bỏ qua cấu hình model theo vai.`;
    return {
      hasRuntimeConfig: true,
      skippedDueToVersion: true,
      claudeVersion: versionCheck.version,
      extraArgs: [],
      generatedAgentsFilePath: null,
      generatedPluginDirPath: null,
      generatedAgents: null,
      warnings: [warn]
    };
  }

  const anyAttachedSkills = SUBAGENT_ROLE_IDS.some(
    (roleId) => (runtimeState.config.roles[roleId].skills?.length ?? 0) > 0
  );
  const effectiveCatalogRoot = resolveEffectiveCatalogRoot(rootDir, opts?.catalogRootDir);
  const catalogById = new Map<string, SkillCatalogEntry>();
  const existingCatalogSkillNames = new Set<string>();

  if (anyAttachedSkills) {
    const catalog = await readSkillCatalog({
      rootDir: effectiveCatalogRoot,
      runtimeRootDir: rootDir,
      userClaudeDir: opts?.userClaudeDir,
      skipRuntimeLookup: true
    });
    for (const sk of catalog.skills) {
      catalogById.set(sk.id, sk);
      const lowerTen = sk.ten.trim().toLowerCase();
      const lowerId = sk.id.trim().toLowerCase();
      const lowerDir = path.basename(path.dirname(sk.sourcePath)).trim().toLowerCase();
      if (lowerTen) existingCatalogSkillNames.add(lowerTen);
      if (lowerId) existingCatalogSkillNames.add(lowerId);
      if (lowerDir) existingCatalogSkillNames.add(lowerDir);
    }
  }

  const warnings: string[] = [];
  const driftAlerts: Array<{ roleId: SubagentRoleId; skillId: string; detail: string }> = [];
  const slugBySkillId = new Map<string, string>();
  const usedSlugs = new Set<string>();
  const stagedPluginSkillBytes = new Map<string, Buffer>();

  const generatedAgents: Record<string, GeneratedSubagentDefinition> = {};
  for (const roleId of SUBAGENT_ROLE_IDS) {
    const mdPath = path.resolve(rootDir, ".claude", "agents", `${roleId}.md`);
    const rawMd = await fs.readFile(mdPath, "utf8");
    const parsed = parseClaudeAgentMarkdown(rawMd, roleId);
    // An agent definition without an explicit tool list inherits every tool of the main session,
    // so refuse to render instead of silently widening a subagent's permissions.
    if (parsed.tools.length === 0) {
      throw new Error(
        `AGENT_TOOLS_EMPTY: Không đọc được danh sách tools của .claude/agents/${roleId}.md; từ chối sinh --agents để không nới quyền subagent.`
      );
    }
    if (parsed.name !== roleId) {
      throw new Error(
        `AGENT_NAME_MISMATCH: .claude/agents/${roleId}.md khai name '${parsed.name}', phải đúng '${roleId}'.`
      );
    }
    const roleCfg = runtimeState.config.roles[roleId];

    const def: GeneratedSubagentDefinition = {
      description: parsed.description,
      prompt: parsed.prompt,
      tools: parsed.tools,
      model: roleCfg.model
    };

    if (roleCfg.skills && roleCfg.skills.length > 0) {
      const verifiedSlugsForRole: string[] = [];
      for (const skillId of roleCfg.skills) {
        const catEntry = catalogById.get(skillId);
        const pinnedSha = roleCfg.skillPins?.[skillId]?.sha256 ?? null;

        if (!catEntry) {
          const msg = `skill ${skillId} đã thay đổi, cần chủ xác nhận lại (không tìm thấy trong danh mục khi nạp cho vai '${roleId}')`;
          warnings.push(msg);
          driftAlerts.push({ roleId, skillId, detail: "không tìm thấy trong danh mục" });
          continue;
        }

        const absSkillMdPath = resolveSkillAbsolutePath(effectiveCatalogRoot, catEntry);
        let rawSkillBytes: Buffer;
        try {
          rawSkillBytes = await fs.readFile(absSkillMdPath);
        } catch {
          const msg = `skill ${skillId} đã thay đổi, cần chủ xác nhận lại (mất file SKILL.md trên đĩa cho vai '${roleId}')`;
          warnings.push(msg);
          driftAlerts.push({ roleId, skillId, detail: "mất file SKILL.md trên đĩa" });
          continue;
        }

        const rawSkillText = rawSkillBytes.toString("utf8");
        const fm = parseSkillFrontmatter(rawSkillText);
        if (catEntry.disableModelInvocation || fm.disableModelInvocation) {
          const msg = `skill ${skillId} đã thay đổi, cần chủ xác nhận lại (disable-model-invocation: true trên vai '${roleId}')`;
          warnings.push(msg);
          driftAlerts.push({ roleId, skillId, detail: "disable-model-invocation: true" });
          continue;
        }

        const currentSha = computeSkillSha256(rawSkillText);
        if (!pinnedSha || currentSha !== pinnedSha) {
          const msg = `skill ${skillId} đã thay đổi, cần chủ xác nhận lại (sha256 hiện tại ${currentSha.slice(0, 12)}... khác bản đã gắn ${pinnedSha ? `${pinnedSha.slice(0, 12)}...` : "chưa chốt"} trên vai '${roleId}')`;
          warnings.push(msg);
          driftAlerts.push({
            roleId,
            skillId,
            detail: `lệch sha256 (${currentSha.slice(0, 12)} != ${pinnedSha ? pinnedSha.slice(0, 12) : "none"})`
          });
          continue;
        }

        const pinnedName = assignPinnedSkillName(catEntry, slugBySkillId, usedSlugs);
        if (existingCatalogSkillNames.has(pinnedName)) {
          const collisionMsg = `Không nạp skill ${skillId} cho vai '${roleId}': tên ghim '${pinnedName}' trùng với một skill có sẵn trong danh mục.`;
          warnings.push(collisionMsg);
          continue;
        }

        const stagedBytes = rewriteSkillMarkdownPinnedName(rawSkillBytes, pinnedName);
        stagedPluginSkillBytes.set(pinnedName, stagedBytes);
        verifiedSlugsForRole.push(pinnedName);
      }

      if (verifiedSlugsForRole.length > 0) {
        def.skills = verifiedSlugsForRole;
      }
    }

    generatedAgents[parsed.name || roleId] = def;
  }

  if (driftAlerts.length > 0) {
    await notifyOwnerOnSkillDrift(rootDir, driftAlerts);
  }

  const pluginDir = vpSkillsPluginDirPath(rootDir);
  const pluginSkillsDir = path.join(pluginDir, "skills");
  let generatedPluginDirPath: string | null = null;

  if (stagedPluginSkillBytes.size > 0) {
    await fs.rm(pluginSkillsDir, { recursive: true, force: true }).catch(() => undefined);
    await fs.mkdir(path.join(pluginDir, ".claude-plugin"), { recursive: true });
    await fs.mkdir(pluginSkillsDir, { recursive: true });

    await atomicWriteJsonFile(path.join(pluginDir, ".claude-plugin", "plugin.json"), {
      name: "vp-skills",
      version: "1.0.0",
      description: "Local sha256-verified skills bundle generated by VanPhongAI"
    });

    for (const [slug, rawBytes] of stagedPluginSkillBytes.entries()) {
      const destDir = path.resolve(pluginSkillsDir, slug);
      const rel = path.relative(pluginSkillsDir, destDir);
      if (rel.startsWith("..") || path.isAbsolute(rel)) {
        throw new Error(`UNSAFE_PLUGIN_SKILL_SLUG: Slug '${slug}' thoát khỏi thư mục plugin.`);
      }
      await fs.mkdir(destDir, { recursive: true });
      await fs.writeFile(path.join(destDir, "SKILL.md"), rawBytes);
    }
    generatedPluginDirPath = pluginDir;
  } else {
    await fs.rm(pluginSkillsDir, { recursive: true, force: true }).catch(() => undefined);
  }

  const outPath = generatedAgentsFilePath(rootDir);
  await atomicWriteJsonFile(outPath, generatedAgents);

  const orchCfg = runtimeState.config.roles.orchestrator;
  const extraArgs: string[] = ["--model", orchCfg.model, "--agents", outPath];
  if (orchCfg.fallbackModel && orchCfg.fallbackModel.trim()) {
    extraArgs.push("--fallback-model", orchCfg.fallbackModel.trim());
  }
  if (generatedPluginDirPath) {
    extraArgs.push("--plugin-dir", generatedPluginDirPath);
  }

  return {
    hasRuntimeConfig: true,
    skippedDueToVersion: false,
    claudeVersion: versionCheck.version,
    extraArgs,
    generatedAgentsFilePath: outPath,
    generatedPluginDirPath,
    generatedAgents,
    warnings
  };
}

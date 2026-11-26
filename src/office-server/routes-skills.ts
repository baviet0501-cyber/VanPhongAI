import fsSync from "node:fs";
import type http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ZodError } from "zod";
import {
  AGENT_ROSTER,
  REAL_ROLE_IDS,
  TRANG_THAI_LABELS
} from "../agents/agent-roster.js";
import {
  inspectAttachedRoleSkills,
  updateRoleSkills
} from "../agents/agent-runtime-config.js";
import { readSkillCatalog } from "../agents/skill-catalog.js";

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT_FALLBACK = path.resolve(MODULE_DIR, "..", "..");

function sendJson(res: http.ServerResponse, statusCode: number, data: unknown): void {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(data));
}

function formatSkillRouteError(err: unknown): string {
  if (err instanceof ZodError) {
    return err.issues.map((i) => `${i.path.join(".") || "config"}: ${i.message}`).join(" | ");
  }
  return err instanceof Error ? err.message : String(err);
}

export interface HandleSkillsRouteParams {
  method: string;
  pathname: string;
  reqUrl: URL;
  rootDir: string;
  req?: http.IncomingMessage;
  res: http.ServerResponse;
  readJsonBody?: (req: http.IncomingMessage) => Promise<Record<string, unknown>>;
  userClaudeDir?: string;
}

export async function handleSkillsAndRosterGetRoute(
  params: HandleSkillsRouteParams
): Promise<boolean> {
  const { method, pathname, reqUrl, rootDir, req, res, readJsonBody, userClaudeDir } = params;
  const effectiveRepoRoot = fsSync.existsSync(path.join(rootDir, "skills"))
    ? rootDir
    : REPO_ROOT_FALLBACK;

  if (method === "GET" && pathname === "/api/agents/roster") {
    sendJson(res, 200, {
      realRoleIds: REAL_ROLE_IDS,
      statusLabels: TRANG_THAI_LABELS,
      roster: AGENT_ROSTER
    });
    return true;
  }

  if (method === "GET" && pathname === "/api/skills/catalog") {
    const catalog = await readSkillCatalog({
      rootDir: effectiveRepoRoot,
      runtimeRootDir: rootDir,
      ...(userClaudeDir ? { userClaudeDir } : {})
    });
    const sourceFilter = reqUrl.searchParams.get("source")?.trim() ?? "";
    const agentFilter = reqUrl.searchParams.get("agent")?.trim() ?? "";
    const loadedFilter = reqUrl.searchParams.get("loaded")?.trim() ?? "";

    let filteredSkills = catalog.skills;
    if (sourceFilter) {
      filteredSkills = filteredSkills.filter((s) => s.nguon === sourceFilter);
    }
    if (agentFilter) {
      filteredSkills = filteredSkills.filter(
        (s) =>
          s.chuSoHuu === agentFilter ||
          s.chuSoHuuRoleId === agentFilter ||
          s.ganVaoCacVai.includes(agentFilter as never)
      );
    }
    if (loadedFilter === "true" || loadedFilter === "false") {
      const wantLoaded = loadedFilter === "true";
      filteredSkills = filteredSkills.filter((s) => s.dangNapVaoAgentThat === wantLoaded);
    }

    sendJson(res, 200, {
      ...catalog,
      skills: filteredSkills,
      filteredCount: filteredSkills.length
    });
    return true;
  }

  if (method === "GET" && pathname === "/api/agents/skills") {
    try {
      const inspection = await inspectAttachedRoleSkills(rootDir, {
        catalogRootDir: effectiveRepoRoot,
        ...(userClaudeDir ? { userClaudeDir } : {})
      });
      sendJson(res, 200, {
        ...inspection,
        permissionNote: "Gắn skill không cấp thêm quyền cho agent",
        verificationNote: "Đã gắn — chưa xác minh"
      });
    } catch (err) {
      sendJson(res, 400, { error: formatSkillRouteError(err) });
    }
    return true;
  }

  if (method === "POST" && pathname === "/api/agents/skills") {
    if (!req || !readJsonBody) {
      sendJson(res, 500, { error: "Missing request body reader on skills route." });
      return true;
    }

    let body: Record<string, unknown>;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, 400, { error: formatSkillRouteError(err) });
      return true;
    }

    const rawAction = String(body.action ?? "").trim().toUpperCase();
    if (rawAction !== "ADD" && rawAction !== "REMOVE" && rawAction !== "CONFIRM") {
      sendJson(res, 400, {
        error: "INVALID_SKILL_ACTION: Trường 'action' chỉ nhận 'add', 'remove' hoặc 'confirm'."
      });
      return true;
    }

    const roleId = String(body.roleId ?? "").trim();
    const skillId = String(body.skillId ?? "").trim();
    if (!roleId || !skillId) {
      sendJson(res, 400, {
        error: "MISSING_SKILL_PARAMS: Bắt buộc truyền đủ 'roleId' và 'skillId'."
      });
      return true;
    }

    try {
      const updatedConfig = await updateRoleSkills(rootDir, roleId, [skillId], "OWNER_UI", {
        action: rawAction,
        targetSkillId: skillId,
        catalogRootDir: effectiveRepoRoot,
        ...(userClaudeDir ? { userClaudeDir } : {})
      });
      const inspection = await inspectAttachedRoleSkills(rootDir, {
        catalogRootDir: effectiveRepoRoot,
        ...(userClaudeDir ? { userClaudeDir } : {})
      });

      sendJson(res, 200, {
        status: "OK",
        action: rawAction,
        roleId,
        skillId,
        permissionNote: "Gắn skill không cấp thêm quyền cho agent",
        config: updatedConfig,
        ...inspection
      });
    } catch (err) {
      sendJson(res, 400, { error: formatSkillRouteError(err) });
    }
    return true;
  }

  return false;
}

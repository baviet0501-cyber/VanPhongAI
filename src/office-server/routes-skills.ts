import type http from "node:http";
import {
  AGENT_ROSTER,
  REAL_ROLE_IDS,
  TRANG_THAI_LABELS
} from "../agents/agent-roster.js";
import { readSkillCatalog } from "../agents/skill-catalog.js";

function sendJson(res: http.ServerResponse, statusCode: number, data: unknown): void {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(data));
}

export interface HandleSkillsRouteParams {
  method: string;
  pathname: string;
  reqUrl: URL;
  rootDir: string;
  res: http.ServerResponse;
}

export async function handleSkillsAndRosterGetRoute(
  params: HandleSkillsRouteParams
): Promise<boolean> {
  const { method, pathname, reqUrl, rootDir, res } = params;

  if (method === "GET" && pathname === "/api/agents/roster") {
    sendJson(res, 200, {
      realRoleIds: REAL_ROLE_IDS,
      statusLabels: TRANG_THAI_LABELS,
      roster: AGENT_ROSTER
    });
    return true;
  }

  if (method === "GET" && pathname === "/api/skills/catalog") {
    const catalog = await readSkillCatalog({ rootDir });
    const sourceFilter = reqUrl.searchParams.get("source")?.trim() ?? "";
    const agentFilter = reqUrl.searchParams.get("agent")?.trim() ?? "";
    const loadedFilter = reqUrl.searchParams.get("loaded")?.trim() ?? "";

    let filteredSkills = catalog.skills;
    if (sourceFilter) {
      filteredSkills = filteredSkills.filter((s) => s.nguon === sourceFilter);
    }
    if (agentFilter) {
      filteredSkills = filteredSkills.filter(
        (s) => s.chuSoHuu === agentFilter || s.chuSoHuuRoleId === agentFilter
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

  return false;
}

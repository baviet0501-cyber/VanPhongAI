// typescript ~5.9 / src/portal-v2/api/portalApi.ts / Typed API client for VanPhongAI Portal v2 (:8080 via :3100)
import type { WorkspaceSummaryItem } from '@v2/components/layout/CompanySwitcher.js';

import {
  answerPendingQuestionApi,
  fetchBackupHubStatus,
  fetchFullRoster,
  fetchOverviewData,
  fetchV4State,
  fetchWikiPageContent,
  fetchWorkflowRetrospective,
  normalizeNfc,
  postJson,
  recallMemoriesApi,
} from '../../crm/crmApi.js';

export {
  answerPendingQuestionApi,
  fetchBackupHubStatus,
  fetchFullRoster,
  fetchOverviewData,
  fetchV4State,
  fetchWikiPageContent,
  fetchWorkflowRetrospective,
  normalizeNfc,
  postJson,
  recallMemoriesApi,
};

export interface SkillCatalogItem {
  slug: string;
  name: string;
  description: string;
  customized: boolean;
  source: 'workspace' | 'engine_template' | string;
}

export interface WorkspacesPayload {
  ok: boolean;
  active_company: string;
  current: {
    company_slug: string;
    display_name: string;
    industry_template: string;
    schema_version?: string;
  };
  workspaces: WorkspaceSummaryItem[];
}

export interface SafetyAuditPayload {
  ok?: boolean;
  passed?: boolean;
  score?: number;
  checks?: Array<{
    name?: string;
    check_id?: string;
    passed: boolean;
    detail?: string;
  }>;
}

export function formatVnd(amount: number | undefined | null): string {
  const safe = typeof amount === 'number' && Number.isFinite(amount) ? Math.round(amount) : 0;
  return `${safe.toLocaleString('vi-VN')}đ`;
}

export function formatRoiPct(val: number | string | undefined | null): string {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return `${val}%`;
  }
  const text = String(val ?? '0').trim();
  if (!text) return '0%';
  return /^\d+(\.\d+)?$/.test(text) ? `${text}%` : text;
}

export function extractSeatUid(vp?: Record<string, unknown>): string | undefined {
  const raw = vp?.['seat_uid'] ?? vp?.['seatUid'];
  return typeof raw === 'string' && raw.trim() ? raw.trim() : undefined;
}

export async function fetchWorkspacesApi(
  fetchImpl: typeof fetch = fetch,
): Promise<WorkspacesPayload | null> {
  try {
    const res = await fetchImpl('/api/v4/workspaces', { method: 'GET' });
    if (!res.ok) return null;
    return (await res.json()) as WorkspacesPayload;
  } catch {
    return null;
  }
}

export async function switchWorkspaceApi(slug: string, fetchImpl: typeof fetch = fetch) {
  return postJson<{ ok?: boolean; active_company?: string }>(
    '/api/v4/workspaces/switch',
    { slug: normalizeNfc(slug) },
    fetchImpl,
  );
}

export async function fetchSkillsCatalogApi(
  fetchImpl: typeof fetch = fetch,
): Promise<SkillCatalogItem[]> {
  try {
    const res = await fetchImpl('/api/v4/skills', { method: 'GET' });
    if (!res.ok) return [];
    const data = (await res.json()) as { ok?: boolean; skills?: SkillCatalogItem[] };
    return Array.isArray(data.skills) ? data.skills : [];
  } catch {
    return [];
  }
}

export async function fetchSafetyAuditApi(
  fetchImpl: typeof fetch = fetch,
): Promise<SafetyAuditPayload | null> {
  try {
    const res = await fetchImpl('/api/v4/audit/safety', { method: 'GET' });
    if (!res.ok) return null;
    return (await res.json()) as SafetyAuditPayload;
  } catch {
    return null;
  }
}

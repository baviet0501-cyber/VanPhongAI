import fs from "node:fs/promises";
import path from "node:path";

export type OwnerEscalationType =
  | "LIVE_AD_BUDGET_OR_LOSS_BREACH"
  | "SSOT_PRICE_OR_POLICY_CHANGE"
  | "BROWSER_SECURITY_CHECKPOINT"
  | "BROWSER_PUBLISH_UNCONFIRMED"
  | "CLAUDE_QUOTA_LIMIT_REACHED"
  | "QUALITY_GATE_FAILED_TWICE"
  | "SKILL_CHANGED_NEEDS_CONFIRM";

export interface OwnerEscalationItem {
  id: string;
  type: OwnerEscalationType;
  title: string;
  summary: string;
  dedupeKey?: string;
  draftId?: string;
  snoozedUntil?: string | null;
  wasDeduplicated?: boolean;
  status: "PENDING" | "APPROVED" | "REJECTED";
  createdAt: string;
  resolvedAt: string | null;
  resolutionNote: string | null;
}

export interface OwnerRemoteCommand {
  id: string;
  source: "CLI" | "TELEGRAM" | "WEB_OFFICE";
  text: string;
  receivedAt: string;
  processed: boolean;
}

export interface OwnerInboxData {
  updatedAt: string;
  lastTelegramUpdateId: number;
  escalations: OwnerEscalationItem[];
  ownerCommands: OwnerRemoteCommand[];
}

function inboxPathFor(brandRoot: string): string {
  return path.join(brandRoot, "campaigns", "owner-inbox.json");
}

export async function readOwnerInbox(brandRoot: string): Promise<OwnerInboxData> {
  const filePath = inboxPathFor(brandRoot);
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw) as OwnerInboxData;
  } catch {
    return {
      updatedAt: new Date().toISOString(),
      lastTelegramUpdateId: 0,
      escalations: [],
      ownerCommands: []
    };
  }
}

export async function saveOwnerInbox(brandRoot: string, data: OwnerInboxData): Promise<void> {
  const filePath = inboxPathFor(brandRoot);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  data.updatedAt = new Date().toISOString();
  await fs.writeFile(filePath, JSON.stringify(data, null, 2) + "\n", "utf8");
}

export async function enqueueOwnerEscalation(
  brandRoot: string,
  input: {
    type: OwnerEscalationType;
    title: string;
    summary: string;
    dedupeKey?: string;
    draftId?: string;
  }
): Promise<OwnerEscalationItem> {
  const inbox = await readOwnerInbox(brandRoot);
  const nowIso = new Date().toISOString();
  const nowMs = Date.now();
  const todayYmd = nowIso.slice(0, 10);
  const dedupeKey = input.dedupeKey ?? `${input.type}:${input.title.trim()}:${todayYmd}`;

  // Alert Deduplication & Snooze Guard (P1-7): never spam duplicate alerts on the same day or while snoozed!
  const existingDup = inbox.escalations.find((e) => {
    if (e.dedupeKey !== dedupeKey) return false;
    if (e.status === "PENDING") return true;
    if (e.snoozedUntil && new Date(e.snoozedUntil).getTime() > nowMs) return true;
    return false;
  });
  if (existingDup) {
    return { ...existingDup, wasDeduplicated: true };
  }

  const item: OwnerEscalationItem = {
    id: `esc-${Date.now()}-${inbox.escalations.length + 1}`,
    type: input.type,
    title: input.title,
    summary: input.summary,
    dedupeKey,
    ...(input.draftId?.trim() ? { draftId: input.draftId.trim() } : {}),
    snoozedUntil: null,
    status: "PENDING",
    createdAt: nowIso,
    resolvedAt: null,
    resolutionNote: null
  };
  inbox.escalations.unshift(item);
  await saveOwnerInbox(brandRoot, inbox);
  return item;
}

export function extractEscalationDraftId(e: OwnerEscalationItem): string | null {
  if (e.draftId?.trim()) {
    return e.draftId.trim();
  }
  if (e.dedupeKey?.startsWith("WAITING_OWNER_PUBLISH:")) {
    return e.dedupeKey.slice("WAITING_OWNER_PUBLISH:".length).trim() || null;
  }
  if (e.dedupeKey?.startsWith("FACT_CHECK_HOLD:")) {
    return e.dedupeKey.slice("FACT_CHECK_HOLD:".length).trim() || null;
  }
  if (e.type === "QUALITY_GATE_FAILED_TWICE") {
    const keyMatch = /^QUALITY_GATE_FAILED_TWICE:(draft-[^:]+):/i.exec(e.dedupeKey ?? "");
    if (keyMatch?.[1]) return keyMatch[1].trim();
    const bracketMatches = Array.from(e.title.matchAll(/\[([^\]]+)\]/g)).map((m) => m[1]!.trim());
    const draftBracket = bracketMatches.find((tok) => tok.startsWith("draft-"));
    if (draftBracket) return draftBracket;
    if (bracketMatches.length === 1 && bracketMatches[0]) {
      return bracketMatches[0];
    }
  }
  return null;
}

export function isDraftWaitingEscalationForId(e: OwnerEscalationItem, draftId: string): boolean {
  const id = draftId.trim();
  if (!id) return false;
  const byKey =
    e.dedupeKey === `WAITING_OWNER_PUBLISH:${id}` ||
    e.dedupeKey === `FACT_CHECK_HOLD:${id}` ||
    Boolean(e.dedupeKey?.startsWith(`QUALITY_GATE_FAILED_TWICE:${id}:`));
  const byDraftField =
    e.draftId?.trim() === id &&
    (e.type === "QUALITY_GATE_FAILED_TWICE" ||
      Boolean(e.dedupeKey?.startsWith("WAITING_OWNER_PUBLISH:")) ||
      Boolean(e.dedupeKey?.startsWith("FACT_CHECK_HOLD:")));
  const byTitle = e.type === "QUALITY_GATE_FAILED_TWICE" && e.title.includes(`[${id}]`);
  return byKey || byDraftField || byTitle;
}

export async function snoozeOwnerEscalation(
  brandRoot: string,
  escalationId: string,
  snoozeHours = 24
): Promise<OwnerEscalationItem> {
  const inbox = await readOwnerInbox(brandRoot);
  const target = inbox.escalations.find((e) => e.id === escalationId);
  if (!target) {
    throw new Error(`Escalation not found in owner-inbox: ${escalationId}`);
  }
  target.snoozedUntil = new Date(Date.now() + snoozeHours * 3600_000).toISOString();
  target.status = "REJECTED";
  target.resolvedAt = new Date().toISOString();
  target.resolutionNote = `Tạm hoãn nhắc lại ${snoozeHours} giờ`;
  await saveOwnerInbox(brandRoot, inbox);
  return target;
}

export async function resolveOwnerEscalation(
  brandRoot: string,
  escalationId: string,
  decision: "APPROVED" | "REJECTED",
  note?: string
): Promise<OwnerEscalationItem> {
  const inbox = await readOwnerInbox(brandRoot);
  const target = inbox.escalations.find((e) => e.id === escalationId);
  if (!target) {
    throw new Error(`Escalation not found in owner-inbox: ${escalationId}`);
  }
  const nowIso = new Date().toISOString();
  target.status = decision;
  target.resolvedAt = nowIso;
  target.resolutionNote = note ?? null;

  // If this escalation belongs to a draft's waiting/gate hold set, close sibling pending alerts of the same draft too
  const linkedDraftId = extractEscalationDraftId(target);
  if (linkedDraftId && isDraftWaitingEscalationForId(target, linkedDraftId)) {
    for (const sibling of inbox.escalations) {
      if (sibling.id === target.id || sibling.status !== "PENDING") continue;
      if (!isDraftWaitingEscalationForId(sibling, linkedDraftId)) continue;
      sibling.status = decision;
      sibling.resolvedAt = nowIso;
      sibling.resolutionNote =
        note ??
        (decision === "APPROVED"
          ? "Tự đóng: Chủ đã duyệt thông báo cùng bản nháp"
          : "Tự đóng: Chủ đã từ chối thông báo cùng bản nháp");
    }
  }

  await saveOwnerInbox(brandRoot, inbox);
  return target;
}

/**
 * Close the "waiting for Owner" alerts (`WAITING_OWNER_PUBLISH`, `FACT_CHECK_HOLD`,
 * `QUALITY_GATE_FAILED_TWICE`) raised for one draft once the Owner has decided on it
 * (approve, edit & approve, or reject) via any channel.
 */
export async function resolveDraftWaitingEscalations(
  brandRoot: string,
  draftId: string,
  decision: "APPROVED" | "REJECTED",
  note: string
): Promise<number> {
  const id = draftId.trim();
  if (!id) return 0;
  const inbox = await readOwnerInbox(brandRoot);
  const nowIso = new Date().toISOString();
  let closed = 0;
  for (const e of inbox.escalations) {
    if (e.status !== "PENDING") continue;
    if (!isDraftWaitingEscalationForId(e, id)) continue;
    e.status = decision;
    e.resolvedAt = nowIso;
    e.resolutionNote = note;
    closed++;
  }
  if (closed > 0) {
    await saveOwnerInbox(brandRoot, inbox);
  }
  return closed;
}

export async function enqueueRemoteOwnerCommand(
  brandRoot: string,
  text: string,
  source: "CLI" | "TELEGRAM" | "WEB_OFFICE"
): Promise<OwnerRemoteCommand> {
  const inbox = await readOwnerInbox(brandRoot);
  const cmd: OwnerRemoteCommand = {
    id: `cmd-${Date.now()}-${inbox.ownerCommands.length + 1}`,
    source,
    text: text.trim(),
    receivedAt: new Date().toISOString(),
    processed: false
  };
  inbox.ownerCommands.push(cmd);
  await saveOwnerInbox(brandRoot, inbox);
  return cmd;
}

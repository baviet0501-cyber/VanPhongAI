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
  target.status = decision;
  target.resolvedAt = new Date().toISOString();
  target.resolutionNote = note ?? null;
  await saveOwnerInbox(brandRoot, inbox);
  return target;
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

import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { redactVpChayLogSecrets } from "../autopilot/vp-chay-run-tracker.js";

export const USAGE_ESTIMATE_DISCLAIMER =
  "Số liệu ước tính phía máy (gói Max không tính tiền theo số này).";

export const ModelUsageDetailSchema = z.object({
  inputTokens: z.number().nonnegative().default(0),
  outputTokens: z.number().nonnegative().default(0),
  cacheReadInputTokens: z.number().nonnegative().default(0),
  cacheCreationInputTokens: z.number().nonnegative().default(0),
  costUSD: z.number().nonnegative().nullable().optional()
});

export type ModelUsageDetail = z.infer<typeof ModelUsageDetailSchema>;

export const UsageLedgerEntrySchema = z.object({
  timestamp: z.string().min(1),
  runType: z.string().min(1), // "vp-chay" | "structured-call:<purpose>"
  role: z.string().min(1),
  provider: z.enum(["CLAUDE_CODE", "CODEX", "NINEROUTER"]),
  model: z.string().min(1),
  inputTokens: z.number().nonnegative().default(0),
  outputTokens: z.number().nonnegative().default(0),
  cacheReadTokens: z.number().nonnegative().default(0),
  cacheCreationTokens: z.number().nonnegative().default(0),
  totalCostUsd: z.number().nonnegative().nullable().default(null),
  modelUsage: z.record(z.string(), ModelUsageDetailSchema).default({}),
  durationMs: z.number().nonnegative().default(0),
  numTurns: z.number().int().nonnegative().nullable().default(null),
  outcome: z.enum(["OK", "ERROR", "EARLY_STOP"]),
  errorCode: z.string().nullable().optional()
});

export type UsageLedgerEntry = z.infer<typeof UsageLedgerEntrySchema>;

export function usageLedgerDir(rootDir: string): string {
  return path.resolve(rootDir, "workspace", ".runs", "usage");
}

export function usageLedgerFilePath(rootDir: string, ymd: string): string {
  return path.join(usageLedgerDir(rootDir), `${ymd}.jsonl`);
}

export function redactUsageSecrets(rawText: string, extraSecrets: Array<string | undefined> = []): string {
  let out = redactVpChayLogSecrets(rawText);
  out = out.replace(/EAA[A-Za-z0-9_-]{10,}/g, "EAA[REDACTED]");
  out = out.replace(/Bearer\s+[A-Za-z0-9._-]{10,}/gi, "Bearer [REDACTED]");
  out = out.replace(/sk-proj-[A-Za-z0-9_-]{10,}/g, "sk-[REDACTED]");
  out = out.replace(/sk-ant-[A-Za-z0-9_-]{10,}/g, "sk-[REDACTED]");
  for (const s of extraSecrets) {
    const clean = (s ?? "").trim();
    if (clean.length >= 6) {
      out = out.split(clean).join("[REDACTED]");
    }
  }
  return out;
}

export function redactStringsInValue<T>(value: T, extraSecrets: Array<string | undefined> = []): T {
  if (typeof value === "string") {
    return redactUsageSecrets(value, extraSecrets) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactStringsInValue(item, extraSecrets)) as unknown as T;
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = redactStringsInValue(v, extraSecrets);
    }
    return out as T;
  }
  return value;
}

export interface ParsedClaudeUsageOutput {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
  totalCostUsd: number | null;
  durationMs: number | null;
  numTurns: number | null;
  modelUsage: Record<string, ModelUsageDetail>;
  isError: boolean;
  isEarlyStop: boolean;
  resultText: string;
}

function tryParseJsonCandidate(rawText: string): unknown | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    // Try fenced JSON
    const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
    if (fenced?.[1]) {
      try {
        return JSON.parse(fenced[1].trim());
      } catch {
        // continue
      }
    }
    // Try last line if mixed log + JSON envelope
    const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    for (let i = lines.length - 1; i >= 0; i--) {
      if (lines[i]!.startsWith("{") && lines[i]!.endsWith("}")) {
        try {
          return JSON.parse(lines[i]!);
        } catch {
          // continue
        }
      }
    }
    return null;
  }
}

function normalizeModelUsageDetail(raw: Record<string, unknown>): ModelUsageDetail {
  const inputTokens = Math.max(0, Number(raw.inputTokens ?? raw.input_tokens ?? 0) || 0);
  const outputTokens = Math.max(0, Number(raw.outputTokens ?? raw.output_tokens ?? 0) || 0);
  const cacheReadInputTokens = Math.max(
    0,
    Number(raw.cacheReadInputTokens ?? raw.cache_read_input_tokens ?? 0) || 0
  );
  const cacheCreationInputTokens = Math.max(
    0,
    Number(raw.cacheCreationInputTokens ?? raw.cache_creation_input_tokens ?? 0) || 0
  );
  const rawCost = raw.costUSD ?? raw.cost_usd;
  const costUSD =
    typeof rawCost === "number" && Number.isFinite(rawCost) && rawCost >= 0 ? rawCost : null;
  return {
    inputTokens,
    outputTokens,
    cacheReadInputTokens,
    cacheCreationInputTokens,
    ...(costUSD !== null ? { costUSD } : {})
  };
}

export function parseClaudeJsonUsage(rawStdout: string): ParsedClaudeUsageOutput {
  const parsed = tryParseJsonCandidate(rawStdout);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheCreationTokens: 0,
      totalCostUsd: null,
      durationMs: null,
      numTurns: null,
      modelUsage: {},
      isError: false,
      isEarlyStop: false,
      resultText: ""
    };
  }

  const rec = parsed as Record<string, unknown>;
  const usage =
    rec.usage && typeof rec.usage === "object" && !Array.isArray(rec.usage)
      ? (rec.usage as Record<string, unknown>)
      : {};

  const inputTokens = Math.max(0, Number(usage.input_tokens ?? usage.inputTokens ?? 0) || 0);
  const outputTokens = Math.max(0, Number(usage.output_tokens ?? usage.outputTokens ?? 0) || 0);
  const cacheReadTokens = Math.max(
    0,
    Number(usage.cache_read_input_tokens ?? usage.cacheReadInputTokens ?? 0) || 0
  );
  const cacheCreationTokens = Math.max(
    0,
    Number(usage.cache_creation_input_tokens ?? usage.cacheCreationInputTokens ?? 0) || 0
  );

  const rawTotalCost = rec.total_cost_usd ?? rec.totalCostUsd;
  const totalCostUsd =
    typeof rawTotalCost === "number" && Number.isFinite(rawTotalCost) && rawTotalCost >= 0
      ? rawTotalCost
      : null;

  const rawDuration = rec.duration_ms ?? rec.durationMs;
  const durationMs =
    typeof rawDuration === "number" && Number.isFinite(rawDuration) && rawDuration >= 0
      ? rawDuration
      : null;

  const rawTurns = rec.num_turns ?? rec.numTurns;
  const numTurns =
    typeof rawTurns === "number" && Number.isFinite(rawTurns) && rawTurns >= 0
      ? Math.floor(rawTurns)
      : null;

  const modelUsage: Record<string, ModelUsageDetail> = {};
  if (rec.modelUsage && typeof rec.modelUsage === "object" && !Array.isArray(rec.modelUsage)) {
    for (const [modelName, detail] of Object.entries(rec.modelUsage as Record<string, unknown>)) {
      if (detail && typeof detail === "object" && !Array.isArray(detail)) {
        modelUsage[modelName] = normalizeModelUsageDetail(detail as Record<string, unknown>);
      }
    }
  }

  const isError = Boolean(rec.is_error === true || rec.subtype === "error" || rec.type === "error");
  const resultText = typeof rec.result === "string" ? rec.result : "";
  const isEarlyStop =
    !isError &&
    /(EARLY_STOP|allUnchanged["']?\s*[:=]\s*true|không có dữ liệu mới|dừng sớm)/i.test(resultText);

  return {
    inputTokens,
    outputTokens,
    cacheReadTokens,
    cacheCreationTokens,
    totalCostUsd,
    durationMs,
    numTurns,
    modelUsage,
    isError,
    isEarlyStop,
    resultText
  };
}

export interface ParsedCodexUsageOutput {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  numTurns: number;
  lastAgentMessage: string | null;
  errorMessages: string[];
}

/**
 * Parses `codex exec --json` JSONL stream events (`thread.started`, `turn.started`,
 * `item.completed`, `turn.completed`, `error`/`turn.failed`).
 */
export function parseCodexJsonlUsage(rawStdout: string): ParsedCodexUsageOutput {
  let inputTokens = 0;
  let outputTokens = 0;
  let cacheReadTokens = 0;
  let numTurns = 0;
  let lastAgentMessage: string | null = null;
  const errorMessages: string[] = [];

  for (const rawLine of rawStdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith("{")) continue;
    let evt: Record<string, unknown>;
    try {
      evt = JSON.parse(line) as Record<string, unknown>;
    } catch {
      continue;
    }

    const evtType = String(evt.type ?? "");
    if (evtType === "turn.completed") {
      numTurns += 1;
      const usage =
        evt.usage && typeof evt.usage === "object" && !Array.isArray(evt.usage)
          ? (evt.usage as Record<string, unknown>)
          : {};
      inputTokens += Math.max(0, Number(usage.input_tokens ?? 0) || 0);
      cacheReadTokens += Math.max(0, Number(usage.cached_input_tokens ?? 0) || 0);
      outputTokens += Math.max(0, Number(usage.output_tokens ?? 0) || 0);
    } else if (evtType === "item.completed") {
      const item =
        evt.item && typeof evt.item === "object" && !Array.isArray(evt.item)
          ? (evt.item as Record<string, unknown>)
          : null;
      if (item && typeof item.text === "string" && item.text.trim()) {
        lastAgentMessage = item.text;
      }
    } else if (evtType === "error" || evtType === "turn.failed") {
      const msg =
        typeof evt.message === "string"
          ? evt.message
          : evt.error && typeof evt.error === "object"
            ? String((evt.error as Record<string, unknown>).message ?? JSON.stringify(evt.error))
            : JSON.stringify(evt);
      errorMessages.push(msg);
    }
  }

  return {
    inputTokens,
    outputTokens,
    cacheReadTokens,
    numTurns,
    lastAgentMessage,
    errorMessages
  };
}

export async function appendUsageLedgerEntry(
  rootDir: string,
  entry: UsageLedgerEntry,
  extraSecrets: Array<string | undefined> = []
): Promise<string> {
  const validated = UsageLedgerEntrySchema.parse(redactStringsInValue(entry, extraSecrets));
  const ymd = validated.timestamp.slice(0, 10);
  const filePath = usageLedgerFilePath(rootDir, ymd);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const safeLine = redactUsageSecrets(JSON.stringify(validated), extraSecrets);
  await fs.appendFile(filePath, safeLine + "\n", "utf8");
  return filePath;
}

export interface ModelUsageSummaryRow {
  model: string;
  provider: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  estimatedCostUsd: number;
  avgReviewerScore: number | null;
}

export interface Usage7DaySummary {
  note: string;
  windowDays: 7;
  fromDate: string;
  toDate: string;
  totalCalls: number;
  totalEstimatedCostUsd: number;
  byModel: ModelUsageSummaryRow[];
}

export async function readUsageEntriesLast7Days(
  rootDir: string,
  now = new Date()
): Promise<UsageLedgerEntry[]> {
  const dir = usageLedgerDir(rootDir);
  let files: string[];
  try {
    files = await fs.readdir(dir);
  } catch {
    return [];
  }

  const cutoffMs = now.getTime() - 7 * 86_400_000;
  const minYmd = new Date(cutoffMs - 86_400_000).toISOString().slice(0, 10);
  const entries: UsageLedgerEntry[] = [];

  for (const file of files.filter((f) => /^\d{4}-\d{2}-\d{2}\.jsonl$/i.test(f)).sort()) {
    const fileYmd = file.slice(0, 10);
    if (fileYmd < minYmd) continue;
    try {
      const raw = await fs.readFile(path.join(dir, file), "utf8");
      for (const line of raw.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = UsageLedgerEntrySchema.parse(JSON.parse(trimmed));
          const ts = Date.parse(parsed.timestamp);
          if (Number.isFinite(ts) && ts >= cutoffMs && ts <= now.getTime() + 60_000) {
            entries.push(parsed);
          }
        } catch {
          // Ignore malformed JSONL line
        }
      }
    } catch {
      // Ignore unreadable file
    }
  }
  return entries;
}

export async function summarizeUsageLast7Days(
  rootDir: string,
  opts?: {
    now?: Date;
    drafts?: Array<{
      dataMode?: "REAL" | "DEMO";
      createdAt?: string;
      updatedAt?: string;
      crossReviewScore?: number | null;
    }>;
    writerModelHint?: string;
  }
): Promise<Usage7DaySummary> {
  const now = opts?.now ?? new Date();
  const cutoffMs = now.getTime() - 7 * 86_400_000;
  const fromDate = new Date(cutoffMs).toISOString().slice(0, 10);
  const toDate = now.toISOString().slice(0, 10);

  const entries = await readUsageEntriesLast7Days(rootDir, now);
  const agg = new Map<
    string,
    {
      model: string;
      provider: string;
      calls: number;
      inputTokens: number;
      outputTokens: number;
      cacheReadTokens: number;
      estimatedCostUsd: number;
    }
  >();

  const bump = (
    model: string,
    provider: string,
    delta: {
      calls: number;
      inputTokens: number;
      outputTokens: number;
      cacheReadTokens: number;
      estimatedCostUsd: number;
    }
  ) => {
    const key = `${provider}::${model}`;
    const existing = agg.get(key) ?? {
      model,
      provider,
      calls: 0,
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      estimatedCostUsd: 0
    };
    existing.calls += delta.calls;
    existing.inputTokens += delta.inputTokens;
    existing.outputTokens += delta.outputTokens;
    existing.cacheReadTokens += delta.cacheReadTokens;
    existing.estimatedCostUsd += delta.estimatedCostUsd;
    agg.set(key, existing);
  };

  for (const e of entries) {
    const modelKeys = Object.keys(e.modelUsage ?? {});
    if (modelKeys.length > 0) {
      for (const mName of modelKeys) {
        const detail = e.modelUsage[mName]!;
        bump(mName, e.provider, {
          calls: 1,
          inputTokens: detail.inputTokens,
          outputTokens: detail.outputTokens,
          cacheReadTokens: detail.cacheReadInputTokens,
          estimatedCostUsd: detail.costUSD ?? 0
        });
      }
    } else {
      bump(e.model, e.provider, {
        calls: 1,
        inputTokens: e.inputTokens,
        outputTokens: e.outputTokens,
        cacheReadTokens: e.cacheReadTokens,
        estimatedCostUsd: e.totalCostUsd ?? 0
      });
    }
  }

  let avgScoreAllDrafts7d: number | null = null;
  if (opts?.drafts && opts.drafts.length > 0) {
    const scored = opts.drafts.filter((d) => {
      if (d.dataMode === "DEMO") return false;
      if (typeof d.crossReviewScore !== "number" || !Number.isFinite(d.crossReviewScore)) return false;
      const ts = Date.parse(d.createdAt ?? d.updatedAt ?? "");
      return Number.isFinite(ts) && ts >= cutoffMs;
    });
    if (scored.length > 0) {
      const sum = scored.reduce((s, d) => s + Number(d.crossReviewScore), 0);
      avgScoreAllDrafts7d = Number((sum / scored.length).toFixed(2));
    }
  }

  let writerHint = opts?.writerModelHint;
  if (!writerHint) {
    try {
      const rawRt = JSON.parse(
        await fs.readFile(path.resolve(rootDir, "workspace", "agent-runtime.json"), "utf8")
      ) as { roles?: Record<string, { model?: string }> };
      writerHint = rawRt.roles?.["noi-dung"]?.model ?? rawRt.roles?.orchestrator?.model;
    } catch {
      writerHint = undefined;
    }
  }

  const byModel: ModelUsageSummaryRow[] = Array.from(agg.values())
    .map((row) => {
      const matchesWriter =
        avgScoreAllDrafts7d !== null &&
        ((writerHint &&
          (row.model === writerHint || row.model.toLowerCase().includes(writerHint.toLowerCase()))) ||
          (!writerHint && agg.size === 1));
      return {
        model: row.model,
        provider: row.provider,
        calls: row.calls,
        inputTokens: row.inputTokens,
        outputTokens: row.outputTokens,
        cacheReadTokens: row.cacheReadTokens,
        estimatedCostUsd: Number(row.estimatedCostUsd.toFixed(6)),
        avgReviewerScore: matchesWriter ? avgScoreAllDrafts7d : null
      };
    })
    .sort((a, b) => b.calls - a.calls || a.model.localeCompare(b.model));

  const totalEstimatedCostUsd = Number(
    byModel.reduce((s, r) => s + r.estimatedCostUsd, 0).toFixed(6)
  );

  return {
    note: USAGE_ESTIMATE_DISCLAIMER,
    windowDays: 7,
    fromDate,
    toDate,
    totalCalls: entries.length,
    totalEstimatedCostUsd,
    byModel
  };
}

export async function recordVpChayUsageRun(
  rootDir: string,
  params: {
    rawStdout: string;
    exitCode: number;
    durationMs: number;
    orchestratorModel?: string;
    timestamp?: string;
  }
): Promise<string> {
  const parsed = parseClaudeJsonUsage(params.rawStdout);
  const outcome: "OK" | "ERROR" | "EARLY_STOP" =
    params.exitCode !== 0 || parsed.isError
      ? "ERROR"
      : parsed.isEarlyStop
        ? "EARLY_STOP"
        : "OK";

  const modelName =
    params.orchestratorModel?.trim() ||
    Object.keys(parsed.modelUsage)[0] ||
    "default";

  return appendUsageLedgerEntry(rootDir, {
    timestamp: params.timestamp ?? new Date().toISOString(),
    runType: "vp-chay",
    role: "orchestrator",
    provider: "CLAUDE_CODE",
    model: modelName,
    inputTokens: parsed.inputTokens,
    outputTokens: parsed.outputTokens,
    cacheReadTokens: parsed.cacheReadTokens,
    cacheCreationTokens: parsed.cacheCreationTokens,
    totalCostUsd: parsed.totalCostUsd,
    modelUsage: parsed.modelUsage,
    durationMs: parsed.durationMs ?? Math.max(0, Math.round(params.durationMs)),
    numTurns: parsed.numTurns,
    outcome,
    errorCode: params.exitCode !== 0 ? `EXIT_${params.exitCode}` : null
  });
}

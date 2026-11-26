import fs from "node:fs/promises";
import path from "node:path";
import {
  VocBankSchema,
  WinningPriorsSchema,
  type PriorDataOriginEnum,
  type VocCategoryEnum,
  type WinningPriors
} from "../schemas/voc-and-priors.schema.js";
import type { AdDecisionAction } from "../engines/ads-math.js";
import { snapshotSsotFile } from "./vault.js";
import type { z } from "zod";

type VocCategory = z.infer<typeof VocCategoryEnum>;
export type PriorDataOrigin = z.infer<typeof PriorDataOriginEnum>;

export interface AdOutcomeSummary {
  adId: string;
  cellId: string;
  action: AdDecisionAction;
  hookSummary: string;
  outboundCtr: number | null;
  cpl: number | null;
  sampleSize: number;
  spendVnd?: number;
}

export interface RecordPriorsOptions {
  dataOrigin?: PriorDataOrigin;
  minSampleSize?: number;
  blockTtlDays?: number;
  maxStoredRules?: number;
  nowIso?: string;
}

export interface ChatFeedbackBatch {
  source: string;
  newCustomerQuotes: Array<{ category: VocCategory; quote: string }>;
  unansweredQuestions: string[];
  lostDealReasons: string[];
}

export async function recordPerformancePriors(
  brandRoot: string,
  outcomes: AdOutcomeSummary[],
  opts?: RecordPriorsOptions
): Promise<WinningPriors> {
  const brandSlug = path.basename(brandRoot);
  const priorsPath = path.join(brandRoot, "memory", "winning-priors.json");
  const now = opts?.nowIso ?? new Date().toISOString();
  const nowMs = new Date(now).getTime();
  const dataOrigin: PriorDataOrigin = opts?.dataOrigin ?? "CSV_IMPORT";
  const minSampleSize = opts?.minSampleSize ?? 3;
  const blockTtlDays = opts?.blockTtlDays ?? 30;
  const maxStoredRules = opts?.maxStoredRules ?? 30;

  let existing: WinningPriors = {
    brandSlug,
    updatedAt: now,
    exploitRatio: 0.7,
    exploreRatio: 0.3,
    blockedAngles: [],
    blockedAngleEntries: [],
    rules: []
  };

  try {
    existing = WinningPriorsSchema.parse(JSON.parse(await fs.readFile(priorsPath, "utf8")));
  } catch {
    // Initialize fresh priors file
  }

  // Anti-Poisoning Rule (P0-1): NEVER contaminate winning-priors from DEMO seed data or ESTIMATED ratios!
  if (dataOrigin === "DEMO" || dataOrigin === "ESTIMATED") {
    return existing;
  }

  // Migrate any legacy plain-string blockedAngles into TTL-tracked entries and prune expired blocks
  const ttlMs = blockTtlDays * 24 * 60 * 60 * 1000;
  const defaultExpiry = new Date(nowMs + ttlMs).toISOString();
  const entryMap = new Map(existing.blockedAngleEntries.map((e) => [e.label, e]));
  for (const legacyLabel of existing.blockedAngles) {
    if (!entryMap.has(legacyLabel)) {
      const cellMatch = /^(MA-H[1-5]-[A-D])/.exec(legacyLabel);
      entryMap.set(legacyLabel, {
        label: legacyLabel,
        cellId: cellMatch?.[1] ?? "MA-H1-A",
        blockedAt: existing.updatedAt || now,
        expiresAt: defaultExpiry,
        sampleSize: minSampleSize
      });
    }
  }
  const activeBlockedEntries = Array.from(entryMap.values()).filter(
    (e) => new Date(e.expiresAt).getTime() > nowMs
  );

  for (const item of outcomes) {
    // Minimum evidence threshold: ignore tiny noise unless statistical spend (>=300k VND) or >= minSampleSize
    const hasEnoughEvidence =
      item.sampleSize >= minSampleSize || (item.spendVnd !== undefined && item.spendVnd >= 300_000);
    if (!hasEnoughEvidence) {
      continue;
    }

    const normalizedHook = item.hookSummary.trim();

    if (item.action === "GRADUATE_TO_SCALING_CBO") {
      const summary = `[WINNER ${item.cellId}] ${normalizedHook} đạt CTR=${
        item.outboundCtr ?? 0
      }, CPL=${item.cpl ?? 0}. Ưu tiên nhân bản 70% ở chu kỳ tới.`;
      const dupIdx = existing.rules.findIndex(
        (r) => r.cellId === item.cellId && r.verdict === "WINNER" && r.ruleSummary.includes(normalizedHook)
      );
      const nextRule = {
        id: dupIdx >= 0 ? existing.rules[dupIdx]!.id : `prior-${Date.now()}-${item.cellId}`,
        recordedAt: now,
        cellId: item.cellId,
        evidenceSource: dataOrigin,
        sampleSize: Math.max(1, item.sampleSize),
        verdict: "WINNER" as const,
        ruleSummary: summary,
        metricSnapshot: {
          outboundCtr: item.outboundCtr,
          cpl: item.cpl
        }
      };
      if (dupIdx >= 0) {
        existing.rules[dupIdx] = nextRule;
      } else {
        existing.rules.push(nextRule);
      }
    } else if (
      item.action === "ABANDON_CONCEPT" ||
      item.action === "QUALITY_KILL_NEW_ANGLE" ||
      item.action === "COST_KILL_NEW_CREATIVE"
    ) {
      const blockedLabel = `${item.cellId}: ${normalizedHook}`;
      const existingBlockIdx = activeBlockedEntries.findIndex((b) => b.label === blockedLabel);
      const blockObj = {
        label: blockedLabel,
        cellId: item.cellId,
        blockedAt: now,
        expiresAt: new Date(nowMs + ttlMs).toISOString(),
        sampleSize: Math.max(1, item.sampleSize)
      };
      if (existingBlockIdx >= 0) {
        activeBlockedEntries[existingBlockIdx] = blockObj;
      } else {
        activeBlockedEntries.push(blockObj);
      }

      const summary = `[LOSER ${item.cellId}] ${normalizedHook} bị loại (${item.action}). Tạm khóa góc này ${blockTtlDays} ngày.`;
      const dupIdx = existing.rules.findIndex(
        (r) => r.cellId === item.cellId && r.verdict === "LOSER" && r.ruleSummary.includes(normalizedHook)
      );
      const nextRule = {
        id: dupIdx >= 0 ? existing.rules[dupIdx]!.id : `prior-${Date.now()}-${item.cellId}`,
        recordedAt: now,
        cellId: item.cellId,
        evidenceSource: dataOrigin,
        sampleSize: Math.max(1, item.sampleSize),
        verdict: "LOSER" as const,
        ruleSummary: summary,
        metricSnapshot: {
          outboundCtr: item.outboundCtr,
          cpl: item.cpl
        }
      };
      if (dupIdx >= 0) {
        existing.rules[dupIdx] = nextRule;
      } else {
        existing.rules.push(nextRule);
      }
    }
  }

  existing.blockedAngleEntries = activeBlockedEntries;
  existing.blockedAngles = activeBlockedEntries.map((e) => e.label);
  existing.rules = existing.rules.slice(-maxStoredRules);
  existing.updatedAt = now;

  const validated = WinningPriorsSchema.parse(existing);
  await fs.mkdir(path.dirname(priorsPath), { recursive: true });
  await fs.writeFile(priorsPath, JSON.stringify(validated, null, 2), "utf8");
  return validated;
}

export async function formatCompactPriorsForPrompt(
  brandRoot: string,
  maxRules = 10
): Promise<string> {
  const priorsPath = path.join(brandRoot, "memory", "winning-priors.json");
  try {
    const parsed = WinningPriorsSchema.parse(JSON.parse(await fs.readFile(priorsPath, "utf8")));
    const nowMs = Date.now();
    const activeBlocked =
      parsed.blockedAngleEntries.length > 0
        ? parsed.blockedAngleEntries
            .filter((b) => new Date(b.expiresAt).getTime() > nowMs)
            .map((b) => b.label)
        : parsed.blockedAngles;
    const recentRules = parsed.rules.slice(-maxRules).map((r) => r.ruleSummary);
    return JSON.stringify({
      exploitRatio: parsed.exploitRatio,
      exploreRatio: parsed.exploreRatio,
      blockedAngles: activeBlocked.slice(-10),
      recentVerifiedRules: recentRules
    });
  } catch {
    return "Chưa có lịch sử thắng/thua đã kiểm chứng.";
  }
}

const PREFIX_BY_CATEGORY: Record<VocCategory, string> = {
  PAIN: "P",
  DESIRE: "D",
  OBJECTION: "O",
  SWITCH_TRIGGER: "S",
  VERBATIM: "V"
};

export async function ingestAll1ChatFeedback(
  brandRoot: string,
  batch: ChatFeedbackBatch
): Promise<{ addedVocIds: string[]; stagedFaqDraftPath: string }> {
  const brandSlug = path.basename(brandRoot);
  const vocPath = path.join(brandRoot, "memory", "voc-bank.json");

  let vocBank = {
    brandSlug,
    updatedAt: new Date().toISOString(),
    entries: [] as z.infer<typeof VocBankSchema>["entries"]
  };

  try {
    vocBank = VocBankSchema.parse(JSON.parse(await fs.readFile(vocPath, "utf8")));
  } catch {
    // Initialize fresh voc-bank
  }

  const addedVocIds: string[] = [];
  const now = new Date().toISOString();

  for (const item of batch.newCustomerQuotes) {
    const existingEntry = vocBank.entries.find(
      (e) => e.quote.toLowerCase() === item.quote.trim().toLowerCase()
    );
    if (existingEntry) {
      existingEntry.frequencyCount += 1;
      continue;
    }

    const prefix = PREFIX_BY_CATEGORY[item.category];
    const seq = String(vocBank.entries.length + 1).padStart(2, "0");
    const newId = `VOC-${prefix}${seq}`;
    vocBank.entries.push({
      id: newId,
      category: item.category,
      quote: item.quote.trim(),
      source: batch.source,
      capturedAt: now,
      frequencyCount: 1
    });
    addedVocIds.push(newId);
  }

  vocBank.updatedAt = now;
  await fs.mkdir(path.dirname(vocPath), { recursive: true });
  await fs.writeFile(vocPath, JSON.stringify(VocBankSchema.parse(vocBank), null, 2), "utf8");

  // Stage unanswered FAQ & lost deal reasons ONLY in pending-approvals (NEVER touch ssot/ directly!)
  const pendingDir = path.join(brandRoot, "campaigns", "pending-approvals");
  await fs.mkdir(pendingDir, { recursive: true });
  const stagedFaqDraftPath = path.join(pendingDir, `faq-proposal-${Date.now()}.md`);
  const draftMd = [
    "# Đề Xuất Bổ Sung FAQ & Lý Do Rớt Đơn Từ ALL1 Chat (CHỜ CHỦ DUYỆT)",
    `> Nguồn: ${batch.source} | Thời điểm: ${now}`,
    "",
    "## Câu hỏi khách hàng chưa có trong SSOT:",
    ...batch.unansweredQuestions.map((q) => `- [ ] **Câu hỏi:** ${q}\n  - *Trả lời đề xuất:* (Chờ Chủ điền/duyệt trước khi đưa vào ssot/05-approved-faq-and-proof.md)`),
    "",
    "## Thống kê lý do rớt đơn trong ngày:",
    ...batch.lostDealReasons.map((r) => `- ${r}`)
  ].join("\n");

  await fs.writeFile(stagedFaqDraftPath, draftMd + "\n", "utf8");

  return { addedVocIds, stagedFaqDraftPath };
}

export async function recordOwnerTasteSample(
  brandRoot: string,
  skillName: string,
  beforeText: string,
  afterOwnerEdit: string,
  ruleTag: string
): Promise<{
  goldSamplePath: string;
  occurrencesCount: number;
  shouldTriggerSkillFactoryAB: boolean;
}> {
  const safeSkill = skillName.replace(/[^a-z0-9-]/gi, "-").toLowerCase();
  const safeRuleTag = ruleTag.replace(/[^a-z0-9-_]/gi, "-").toLowerCase();

  const skillGoldDir = path.join(brandRoot, "memory", "gold-samples", safeSkill);
  await fs.mkdir(skillGoldDir, { recursive: true });

  const goldSamplePath = path.join(skillGoldDir, `sample-${Date.now()}.json`);
  await fs.writeFile(
    goldSamplePath,
    JSON.stringify(
      {
        skillName: safeSkill,
        recordedAt: new Date().toISOString(),
        ruleTag: safeRuleTag,
        beforeText,
        afterOwnerEdit
      },
      null,
      2
    ),
    "utf8"
  );

  const checksPath = path.join(brandRoot, "memory", "lessons-and-checks.md");
  let existingChecks = "";
  try {
    existingChecks = await fs.readFile(checksPath, "utf8");
  } catch {
    existingChecks = "# Sổ Bài Học & Checklist Gu Chủ Doanh Nghiệp\n";
  }

  const lineEntry = `- [${new Date().toISOString().slice(0, 10)}] [RULE:${safeRuleTag}] (${safeSkill}) Ưu tiên phong cách: "${afterOwnerEdit}" thay vì "${beforeText}"\n`;
  const updatedChecks = existingChecks + lineEntry;
  await fs.writeFile(checksPath, updatedChecks, "utf8");

  const tagRegex = new RegExp(`\\[RULE:${safeRuleTag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\]`, "g");
  const occurrencesCount = (updatedChecks.match(tagRegex) ?? []).length;

  return {
    goldSamplePath,
    occurrencesCount,
    shouldTriggerSkillFactoryAB: occurrencesCount >= 3
  };
}

export async function archiveSupersededRule(
  brandRoot: string,
  ssotRelPath: string,
  oldSnippet: string,
  newSnippet: string,
  dateIso: string
): Promise<void> {
  await snapshotSsotFile(brandRoot, ssotRelPath, `superseded-${dateIso}`);
  const targetAbs = path.resolve(brandRoot, ssotRelPath);
  const content = await fs.readFile(targetAbs, "utf8");

  if (!content.includes(oldSnippet)) {
    throw new Error(`Old snippet not found in ${ssotRelPath}: "${oldSnippet}"`);
  }

  const replacement = `${newSnippet} <!-- [ĐÃ THAY THẾ ${dateIso}] Giá trị cũ giữ làm mốc lịch sử: ${oldSnippet} -->`;
  const updated = content.replace(oldSnippet, replacement);
  await fs.writeFile(targetAbs, updated, "utf8");
}

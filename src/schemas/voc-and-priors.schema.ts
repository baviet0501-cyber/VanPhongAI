import { z } from "zod";

export const VocCategoryEnum = z.enum([
  "PAIN",
  "DESIRE",
  "OBJECTION",
  "SWITCH_TRIGGER",
  "VERBATIM"
]);

export const VocEntrySchema = z.object({
  id: z.string().regex(/^VOC-[PDOSV]\d{2,}$/),
  category: VocCategoryEnum,
  quote: z.string().min(1),
  source: z.string().min(1),
  capturedAt: z.string(),
  frequencyCount: z.number().int().positive().default(1)
});

export const VocBankSchema = z.object({
  brandSlug: z.string(),
  updatedAt: z.string(),
  entries: z.array(VocEntrySchema)
});

export const AdMatrixCellSchema = z.object({
  cellId: z.string().regex(/^MA-H[1-5]-[A-D]$/),
  hookTactic: z.string().min(1),
  hookText: z.string().min(1),
  angleType: z.string().min(1),
  format: z.enum(["SHORT_VIDEO_9_16", "STATIC_CARD", "CAROUSEL"]),
  postUrl: z.string().url().nullable().default(null),
  status: z.enum(["DRAFT", "ORGANIC_TESTING", "PAUSED_AD_DRAFT", "SCALING", "KILLED"]).default("DRAFT")
});

export const AdMatrixSchema = z.object({
  brandSlug: z.string(),
  updatedAt: z.string(),
  cells: z.array(AdMatrixCellSchema)
});

export const PriorDataOriginEnum = z.enum([
  "REAL_API",
  "CSV_IMPORT",
  "DEMO",
  "ESTIMATED",
  "META_ADS_REAL_DATA"
]);

export const BlockedAngleEntrySchema = z.object({
  label: z.string().min(1),
  cellId: z.string().regex(/^MA-H[1-5]-[A-D]$/),
  blockedAt: z.string(),
  expiresAt: z.string(),
  sampleSize: z.number().int().positive()
});

export const WinningPriorRuleSchema = z.object({
  id: z.string().min(1),
  recordedAt: z.string(),
  cellId: z.string().regex(/^MA-H[1-5]-[A-D]$/),
  evidenceSource: PriorDataOriginEnum,
  sampleSize: z.number().int().positive(),
  verdict: z.enum(["WINNER", "LOSER"]),
  ruleSummary: z.string().min(1),
  metricSnapshot: z.record(z.string(), z.number().nullable())
});

export const WinningPriorsSchema = z.object({
  brandSlug: z.string(),
  updatedAt: z.string(),
  exploitRatio: z.number().default(0.7),
  exploreRatio: z.number().default(0.3),
  blockedAngles: z.array(z.string()).default([]),
  blockedAngleEntries: z.array(BlockedAngleEntrySchema).default([]),
  rules: z.array(WinningPriorRuleSchema)
});

export const WinningAngleItemSchema = z.object({
  angleId: z.string().min(1),
  competitorWeakness: z.string().min(1),
  sourceEvidenceUrl: z.string().min(1),
  scannedDate: z.string(),
  counterHookProposal: z.string().min(1),
  potentialScore10: z.number().min(0).max(10)
});

export const WinningAnglesSchema = z.object({
  brandSlug: z.string(),
  generatedAt: z.string(),
  angles: z.array(WinningAngleItemSchema).min(1)
});

export type VocEntry = z.infer<typeof VocEntrySchema>;
export type VocBank = z.infer<typeof VocBankSchema>;
export type AdMatrixCell = z.infer<typeof AdMatrixCellSchema>;
export type AdMatrix = z.infer<typeof AdMatrixSchema>;
export type WinningPriorRule = z.infer<typeof WinningPriorRuleSchema>;
export type WinningPriors = z.infer<typeof WinningPriorsSchema>;
export type WinningAngles = z.infer<typeof WinningAnglesSchema>;

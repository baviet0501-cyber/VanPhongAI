import { z } from "zod";
import { PersuasionFrameworkEnum } from "./brand-context.schema.js";

export const VideoSceneSpecSchema = z.object({
  sceneIndex: z.number().int().nonnegative(),
  durationSec: z.number().positive(),
  visualAction: z.string().min(1),
  ttsLine: z.string().min(1),
  onscreenText: z.string().min(1),
  assetHint: z.string().default("")
});

export const HookVariantSchema = z.object({
  variantId: z.string().min(1),
  tactic: z.string().min(1),
  visualOpen: z.string().min(1),
  ttsOpen: z.string().min(1),
  onscreenOpen: z.string().min(1)
});

export const StoryboardItemSchema = z.object({
  scriptId: z.string().min(1),
  cellId: z.string().regex(/^MA-H[1-5]-[A-D]$/),
  funnelStage: z.enum(["TOFU", "MOFU", "BOFU", "SEE", "THINK", "DO", "CARE"]),
  persuasionModel: PersuasionFrameworkEnum,
  totalDurationSec: z.number().positive(),
  hookVariants: z.array(HookVariantSchema).min(5),
  bodyScenes: z.array(VideoSceneSpecSchema).min(1),
  ctaText: z.string().min(1),
  firstCommentFaq: z.string().min(1)
});

export const SafeZone9x16Schema = z.object({
  topPx: z.number().int().nonnegative().default(150),
  bottomPx: z.number().int().nonnegative().default(320),
  rightPx: z.number().int().nonnegative().default(120)
});

export const ProductLockSceneVariationSchema = z.object({
  variantId: z.string().min(1),
  backgroundEnvironment: z.string().min(1),
  lightingSetup: z.string().min(1),
  cameraAngle: z.string().min(1)
});

export const ProductLockSpecSchema = z.object({
  sku: z.string().min(1),
  referenceAssetPath: z.string().min(1),
  keepLabelAndGeometryLocked: z.boolean().default(true),
  sceneVariations: z.array(ProductLockSceneVariationSchema).min(1)
});

export const StoryboardBatchSchema = z.object({
  batchId: z.string().min(1),
  brandSlug: z.string(),
  createdAt: z.string(),
  brandVisualOverlay: z
    .object({
      primaryHex: z.string(),
      accentHex: z.string(),
      ttsVoicePreset: z.string(),
      logoAssetPath: z.string().nullable()
    })
    .optional(),
  safeZone9x16: SafeZone9x16Schema.optional(),
  productLockSpecs: z.array(ProductLockSpecSchema).optional(),
  items: z.array(StoryboardItemSchema).min(1)
});

export const HandoffAndDebounceConfigSchema = z.object({
  debounceMsMin: z.number().int().default(3000),
  debounceMsMax: z.number().int().default(5000),
  autoHidePhoneCommentsOnFanpage: z.boolean().default(true),
  angerRedFlagKeywords: z.array(z.string()).min(1),
  wholesaleMoqEscalationQty: z.number().int().positive(),
  handoffSummaryTemplateLines: z.tuple([z.string(), z.string(), z.string()])
});

export const BowtieTouchpointSchema = z.object({
  stepId: z.string().min(1),
  bowtieStage: z.enum([
    "SILENT_FOLLOWUP_2H",
    "SILENT_FOLLOWUP_20H",
    "ONBOARDING_DAY_0",
    "CHECKIN_DAY_2",
    "ADVOCATE_REVIEW_DAY_7",
    "REPLENISHMENT_REMINDER"
  ]),
  triggerHoursAfterEvent: z.number().nonnegative(),
  allowedChannelsByPlatform: z.object({
    messenger: z.enum(["MESSENGER_FREE_24H", "FALLBACK_ZNS_OR_EMAIL_OR_HUMAN"]),
    zaloOa: z.enum(["ZALO_OA_FREE_48H", "ZALO_ZNS_TEMPLATE_OR_EMAIL"]),
    personalZaloRateLimitPerHour: z.number().int().positive().max(25)
  }),
  messageTemplate: z.string().min(1)
});

export const BowtieCareSequenceSchema = z.object({
  brandSlug: z.string(),
  replenishmentCycleDays: z.number().int().positive().nullable(),
  touchpoints: z.array(BowtieTouchpointSchema).min(4)
});

export const All1ChatKbBundleSchema = z.object({
  brandSlug: z.string(),
  compiledAt: z.string(),
  pricingSkus: z.array(
    z.object({
      sku: z.string(),
      name: z.string(),
      sellingPriceVnd: z.number().nonnegative(),
      moqSummary: z.string()
    })
  ),
  handoffConfig: HandoffAndDebounceConfigSchema,
  bowtieSequence: BowtieCareSequenceSchema
});

export type VideoSceneSpec = z.infer<typeof VideoSceneSpecSchema>;
export type HookVariant = z.infer<typeof HookVariantSchema>;
export type StoryboardItem = z.infer<typeof StoryboardItemSchema>;
export type StoryboardBatch = z.infer<typeof StoryboardBatchSchema>;
export type HandoffAndDebounceConfig = z.infer<typeof HandoffAndDebounceConfigSchema>;
export type BowtieTouchpoint = z.infer<typeof BowtieTouchpointSchema>;
export type BowtieCareSequence = z.infer<typeof BowtieCareSequenceSchema>;
export type All1ChatKbBundle = z.infer<typeof All1ChatKbBundleSchema>;

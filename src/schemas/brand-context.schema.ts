import { z } from "zod";

export const IndustryPackEnum = z.enum([
  "PACK_01_FAST_RETAIL",
  "PACK_02_HIGH_TICKET_SERVICE",
  "PACK_03_REPEAT_ECOM",
  "PACK_04_B2B_WHOLESALE",
  "PACK_05_SAAS_TECH",
  "CUSTOM_HYBRID"
]);

export const PersuasionFrameworkEnum = z.enum([
  "AIDA",
  "AISDALSLove",
  "DAGMAR",
  "ACCA",
  "PAS"
]);

export const ContentAllocationModelEnum = z.enum([
  "TOFU_MOFU_BOFU",
  "SEE_THINK_DO_CARE",
  "RARRA"
]);

export const LifecycleFrameworkEnum = z.enum([
  "KOTLER_5A",
  "KOTLER_5A_AND_FLYWHEEL",
  "BOWTIE",
  "FLYWHEEL",
  "AARRR_HEART"
]);

export const ComplianceLevelEnum = z.enum(["R1_STRICT", "R2_STANDARD"]);

export const BusinessModelEnum = z.enum([
  "PHYSICAL_COD",
  "PHYSICAL_PREPAID",
  "DIGITAL_INSTANT",
  "SERVICE_BOOKING",
  "SUBSCRIPTION",
  "B2B"
]);

export const EconomicMetricOriginEnum = z.enum(["DU_KIEN", "GIA_DINH"]);

export const EconomicMetricOriginsSchema = z.object({
  cogsRatio: EconomicMetricOriginEnum,
  returnOrCancelRate: EconomicMetricOriginEnum,
  replenishmentCycleDays: EconomicMetricOriginEnum
});

export const FunnelBlueprintSchema = z.object({
  industryPack: IndustryPackEnum,
  secondaryPack: IndustryPackEnum.nullable(),
  persuasionFrameworks: z.array(PersuasionFrameworkEnum).min(1),
  contentAllocationModel: ContentAllocationModelEnum,
  stageWeights: z.record(z.string(), z.number().min(0).max(1)),
  lifecycleFramework: LifecycleFrameworkEnum,
  replenishmentCycleDays: z.number().int().positive().nullable(),
  ahaMomentMilestone: z.string().nullable(),
  northStarKpis: z.array(z.string()).min(1)
});

export const MoqTierSchema = z.object({
  minQty: z.number().int().positive(),
  unitPriceVnd: z.number().nonnegative()
});

export const ProductSkuSchema = z.object({
  sku: z.string().min(1),
  name: z.string().min(1),
  sellingPriceVnd: z.number().nonnegative(),
  cogsVnd: z.number().nonnegative(),
  expectedGrossMarginVnd: z.number(),
  codReturnRate: z.number().min(0).max(1).default(0),
  moqTiers: z.array(MoqTierSchema).optional()
});

export const IcpSegmentSchema = z.object({
  name: z.string().min(1),
  corePains: z.array(z.string()).min(1),
  buyingTriggers: z.array(z.string()).default([]),
  topObjections: z.array(z.string()).default([])
});

export const VoiceAndVisualsSchema = z.object({
  pronouns: z.object({
    brand: z.string().min(1),
    customer: z.string().min(1)
  }),
  toneKeywords: z.array(z.string()).min(1),
  bannedWords: z.array(z.string()).default([]),
  approvedLegalExceptions: z.array(z.string()).default([]),
  hexColors: z.object({
    primary: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    accent: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    background: z.string().regex(/^#[0-9A-Fa-f]{6}$/)
  }),
  ttsVoicePreset: z.string().min(1),
  logoAssetPath: z.string().nullable()
});

export const FaqItemSchema = z.object({
  question: z.string().min(1),
  answer: z.string().min(1)
});

export const PagePersonaSchema = z.object({
  pageId: z.string().min(1),
  pageName: z.string().min(1),
  targetUrl: z.url(),
  personaRole: z.string().min(1),
  pronounOverride: z.string().nullable().default(null)
});

export const BrandContextSchema = z.object({
  brandSlug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  brandName: z.string().min(1),
  updatedAt: z.string(),
  uspStatement: z.string().min(1),
  businessModel: BusinessModelEnum.default("PHYSICAL_COD"),
  economicMetricOrigins: EconomicMetricOriginsSchema.optional(),
  complianceLevel: ComplianceLevelEnum,
  funnelBlueprint: FunnelBlueprintSchema,
  products: z.array(ProductSkuSchema).min(1),
  icpSegments: z.array(IcpSegmentSchema).min(1),
  voiceAndVisuals: VoiceAndVisualsSchema,
  approvedProofSnippets: z.array(z.string()).default([]),
  faqItems: z.array(FaqItemSchema).default([]),
  officialPages: z.array(PagePersonaSchema).default([])
});

export const AgentPermissionSchema = z.object({
  allowedSkills: z.array(z.string()),
  allowedTools: z.array(z.string()),
  reviewerAgentId: z.string().min(1)
});

export const BrandManifestSchema = z.object({
  brandSlug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  createdAt: z.string(),
  industryPack: IndustryPackEnum,
  activeAgents: z.array(z.string()).min(1),
  agentPermissions: z.record(z.string(), AgentPermissionSchema)
});

export type IndustryPack = z.infer<typeof IndustryPackEnum>;
export type PersuasionFramework = z.infer<typeof PersuasionFrameworkEnum>;
export type ContentAllocationModel = z.infer<typeof ContentAllocationModelEnum>;
export type LifecycleFramework = z.infer<typeof LifecycleFrameworkEnum>;
export type ComplianceLevel = z.infer<typeof ComplianceLevelEnum>;
export type BusinessModel = z.infer<typeof BusinessModelEnum>;
export type EconomicMetricOrigin = z.infer<typeof EconomicMetricOriginEnum>;
export type EconomicMetricOrigins = z.infer<typeof EconomicMetricOriginsSchema>;
export type FunnelBlueprint = z.infer<typeof FunnelBlueprintSchema>;
export type ProductSku = z.infer<typeof ProductSkuSchema>;
export type BrandContext = z.infer<typeof BrandContextSchema>;
export type BrandManifest = z.infer<typeof BrandManifestSchema>;

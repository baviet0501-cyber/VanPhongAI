import { z } from "zod";

export const SkillToolsJsonSchema = z.object({
  skillName: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  agentOwner: z.string().min(1),
  reviewerAgent: z.string().min(1),
  allowedMcpTools: z.array(z.string()),
  allowedScripts: z.array(z.string()).default([]),
  redLineLocks: z
    .array(
      z.enum([
        "NO_LIVE_AD_SPEND",
        "NO_UNAPPROVED_PUBLISH",
        "NO_SSOT_DIRECT_MUTATION",
        "NO_UNAUTHORIZED_DISCOUNT",
        "NO_FAKE_CROWD_SEEDING"
      ])
    )
    .min(1)
});

export const SkillFrontmatterSchema = z.object({
  name: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  description: z.string().min(20).max(450)
});

export type SkillToolsJson = z.infer<typeof SkillToolsJsonSchema>;
export type SkillFrontmatter = z.infer<typeof SkillFrontmatterSchema>;

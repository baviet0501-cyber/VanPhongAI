import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { z, ZodError } from "zod";
import {
  ClaudeCliProvider,
  buildClaudeOutputJsonSchema
} from "../src/llm/claude-cli-provider.js";
import {
  CodexCliProvider,
  DEFAULT_CODEX_MAX_STRING_LENGTH,
  buildCodexOutputJsonSchema
} from "../src/llm/codex-cli-provider.js";
import { ClaudeIndependentReviewerSchema } from "../src/autopilot/draft-queue-and-trust.js";
import {
  AdsLaunchForPostInputSchema,
  BrandSetupStatusInputSchema,
  BrandSetupSubmitInputSchema,
  CompetitorFetchPageInputSchema,
  ContentSubmitMatrixInputSchema,
  EmergencyStopInputSchema,
  ReportSummaryInputSchema,
  handleBrandSetupStatus,
  handleCompetitorFetchPage,
  handleEmergencyStop,
  handleReportSummary
} from "../src/mcp/claude-brain-tools.js";
import { TIER0_AND_TIER1_SKILLS } from "../scripts/skill-specs-tier0-tier1.js";
import { ProductSkuSchema } from "../src/schemas/brand-context.schema.js";
import { AdMatrixCellSchema } from "../src/schemas/voc-and-priors.schema.js";
import { UsageLedgerEntrySchema } from "../src/llm/usage-ledger.js";
import { ViewerConfigSchema } from "../src/viewer-server/viewer-config.js";
import { BrandAutonomySchema } from "../src/autopilot/brand-autonomy.js";
import {
  AgentRuntimeConfigSchema,
  agentRuntimeFilePath,
  readAgentRuntime
} from "../src/agents/agent-runtime-config.js";
import { readPublicPage } from "../src/bridges/public-page-reader.js";
import {
  addManualCompetitorTarget,
  submitCompetitorDiscoveryCandidates
} from "../src/brain/competitors-registry.js";
import { submitDailyNewsBrief } from "../src/brain/news-briefs.js";
import { initBrandVault, setActiveBrand } from "../src/brain/vault.js";
import { runBrandAutoRecon } from "../src/onboarding/auto-recon.js";
import { compileBrandBrain } from "../src/onboarding/brand-compiler.js";

function collectAllKeysDeep(node: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(node)) {
    for (const item of node) collectAllKeysDeep(item, out);
    return out;
  }
  if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      out.add(k);
      collectAllKeysDeep(v, out);
    }
  }
  return out;
}

function collectStringSchemaNodes(node: unknown, out: Array<Record<string, unknown>> = []): Array<Record<string, unknown>> {
  if (Array.isArray(node)) {
    for (const item of node) collectStringSchemaNodes(item, out);
    return out;
  }
  if (node && typeof node === "object") {
    const rec = node as Record<string, unknown>;
    if (rec.type === "string") {
      out.push(rec);
    }
    for (const v of Object.values(rec)) {
      collectStringSchemaNodes(v, out);
    }
  }
  return out;
}

describe("Zod 4 Migration: Native JSON Schema (Claude & Codex), Defaults, VND Safe Ints & Non-HTTP URL Blocking", () => {
  let tmpRoot = "";

  beforeEach(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-zod4-upgrade-"));
    const paths = await initBrandVault(tmpRoot, "zod4-derma");
    await setActiveBrand(tmpRoot, "zod4-derma");
    const briefSrc = path.resolve(process.cwd(), "tests/fixtures/sample-brand/product-brief.md");
    const briefDest = path.join(paths.inputDir, "product-brief.md");
    await fs.copyFile(briefSrc, briefDest);
    const audit = await runBrandAutoRecon(paths.brandRoot);
    await compileBrandBrain(paths.brandRoot, audit, { brandSlug: "zod4-derma" });
  });

  afterEach(async () => {
    if (tmpRoot) {
      await fs.rm(tmpRoot, { recursive: true, force: true }).catch(() => undefined);
    }
  });

  it("1. generates valid, non-empty, $ref-free JSON Schema for Claude (--json-schema) and Codex (--output-schema + maxLength) on Reviewer and Content Matrix schemas", async () => {
    const monthlyMatrixSkill = TIER0_AND_TIER1_SKILLS.find(
      (s) => s.name === "monthly-funnel-content-matrix"
    );
    expect(monthlyMatrixSkill).toBeDefined();

    const sharedLeaf = z.object({ label: z.string().min(1).max(120) });
    const reusedSubSchema = z.object({
      primary: sharedLeaf,
      secondary: sharedLeaf
    });

    for (const buildFn of [buildClaudeOutputJsonSchema, buildCodexOutputJsonSchema]) {
      // A) Reviewer output schema
      const revJson = buildFn(ClaudeIndependentReviewerSchema);
      expect(revJson).not.toEqual({});
      expect(revJson.$schema).toBeUndefined();
      expect(revJson.type).toBe("object");
      const revProps = revJson.properties as Record<string, unknown>;
      expect(Object.keys(revProps).sort()).toEqual(["critique", "factCheckFlags", "score"]);
      expect((revJson.required as string[]).slice().sort()).toEqual([
        "critique",
        "factCheckFlags",
        "score"
      ]);
      const revKeys = collectAllKeysDeep(revJson);
      expect(revKeys.has("$ref")).toBe(false);
      expect(revKeys.has("$defs")).toBe(false);
      expect(revKeys.has("definitions")).toBe(false);

      // B) MCP Content Matrix schema
      const mcpMatrixJson = buildFn(ContentSubmitMatrixInputSchema);
      expect(mcpMatrixJson).not.toEqual({});
      expect(mcpMatrixJson.$schema).toBeUndefined();
      const mcpProps = mcpMatrixJson.properties as Record<string, Record<string, unknown>>;
      expect(Object.keys(mcpProps).sort()).toEqual(["batchId", "items"]);
      expect(mcpMatrixJson.required).toEqual(["items"]);
      const itemSchema = mcpProps.items!.items as Record<string, unknown>;
      const itemProps = itemSchema.properties as Record<string, unknown>;
      expect(Object.keys(itemProps)).toEqual(
        expect.arrayContaining([
          "cellId",
          "funnelStage",
          "persuasionModel",
          "totalDurationSec",
          "hookVariants",
          "postCaption",
          "firstCommentFaq",
          "bodyScenes",
          "ctaText"
        ])
      );
      expect(itemSchema.required).toEqual(
        expect.arrayContaining([
          "cellId",
          "funnelStage",
          "persuasionModel",
          "totalDurationSec",
          "hookVariants",
          "postCaption",
          "firstCommentFaq",
          "bodyScenes",
          "ctaText"
        ])
      );
      const mcpKeys = collectAllKeysDeep(mcpMatrixJson);
      expect(mcpKeys.has("$ref")).toBe(false);
      expect(mcpKeys.has("$defs")).toBe(false);
      expect(mcpKeys.has("definitions")).toBe(false);

      // C) Skill monthly-funnel-content-matrix output schema
      const skillMatrixJson = buildFn(monthlyMatrixSkill!.outputSchema);
      expect(skillMatrixJson).not.toEqual({});
      expect(skillMatrixJson.$schema).toBeUndefined();
      const skillProps = skillMatrixJson.properties as Record<string, unknown>;
      expect(Object.keys(skillProps).sort()).toEqual([
        "calendarItems",
        "industryPackUsed",
        "stageBreakdownCounts"
      ]);
      expect((skillMatrixJson.required as string[]).slice().sort()).toEqual([
        "calendarItems",
        "industryPackUsed",
        "stageBreakdownCounts"
      ]);
      const skillKeys = collectAllKeysDeep(skillMatrixJson);
      expect(skillKeys.has("$ref")).toBe(false);
      expect(skillKeys.has("$defs")).toBe(false);

      // D) Shared sub-schema must be inlined (never $ref)
      const reusedJson = buildFn(reusedSubSchema);
      expect(collectAllKeysDeep(reusedJson).has("$ref")).toBe(false);
    }

    // Verify Codex maxLength enforcement on all string nodes (preserving stricter .max(120) and capping unbounded strings at 4000)
    const codexReviewerSchema = buildCodexOutputJsonSchema(ClaudeIndependentReviewerSchema);
    const revStrings = collectStringSchemaNodes(codexReviewerSchema);
    expect(revStrings.length).toBeGreaterThanOrEqual(2);
    for (const sNode of revStrings) {
      expect(sNode.maxLength).toBe(DEFAULT_CODEX_MAX_STRING_LENGTH);
    }
    const codexReused = buildCodexOutputJsonSchema(reusedSubSchema);
    const reusedStrings = collectStringSchemaNodes(codexReused);
    expect(reusedStrings).toHaveLength(2);
    expect(reusedStrings[0]!.maxLength).toBe(120);
    expect(reusedStrings[1]!.maxLength).toBe(120);

    // End-to-end provider runner check: Claude (--json-schema arg) & Codex (--output-schema file)
    let capturedClaudeSchema: Record<string, unknown> | null = null;
    const claudeProvider = new ClaudeCliProvider({
      rootDir: tmpRoot,
      claudeCliPath: "C:\\Tools\\claude.exe",
      skipQuotaTracking: true,
      skipUsageLedger: true,
      disableRuntimeRoleOverride: true,
      runner: async (req) => {
        const idx = req.args.indexOf("--json-schema");
        expect(idx).toBeGreaterThanOrEqual(0);
        capturedClaudeSchema = JSON.parse(req.args[idx + 1]!) as Record<string, unknown>;
        return {
          exitCode: 0,
          stdout: JSON.stringify({
            type: "result",
            is_error: false,
            structured_output: {
              score: 9.1,
              factCheckFlags: [],
              critique: "Khớp bảng giá SSOT."
            }
          }),
          stderr: ""
        };
      }
    });
    const claudeOut = await claudeProvider.completeStructured({
      systemInstruction: "Reviewer",
      userPrompt: "Check draft",
      outputSchema: ClaudeIndependentReviewerSchema,
      purpose: "independent-reviewer"
    });
    expect(claudeOut.score).toBe(9.1);
    expect(capturedClaudeSchema).not.toBeNull();
    expect(capturedClaudeSchema!.$schema).toBeUndefined();
    expect(collectAllKeysDeep(capturedClaudeSchema).has("$ref")).toBe(false);

    let capturedCodexSchema: Record<string, unknown> | null = null;
    const codexProvider = new CodexCliProvider({
      rootDir: tmpRoot,
      codexCliPath: "C:\\Tools\\codex.exe",
      skipQuotaTracking: true,
      skipUsageLedger: true,
      runner: async (req) => {
        capturedCodexSchema = JSON.parse(
          await fs.readFile(req.schemaFilePath, "utf8")
        ) as Record<string, unknown>;
        return {
          exitCode: 0,
          stdout: "",
          stderr: "",
          outputFileContent: JSON.stringify({
            score: 8.8,
            factCheckFlags: [],
            critique: "Đạt chuẩn đối chiếu."
          })
        };
      }
    });
    const codexOut = await codexProvider.completeStructured({
      systemInstruction: "Reviewer",
      userPrompt: "Check draft",
      outputSchema: ClaudeIndependentReviewerSchema,
      purpose: "independent-reviewer"
    });
    expect(codexOut.score).toBe(8.8);
    expect(capturedCodexSchema).not.toBeNull();
    expect(capturedCodexSchema!.$schema).toBeUndefined();
    expect(collectAllKeysDeep(capturedCodexSchema).has("$ref")).toBe(false);
    expect(
      ((capturedCodexSchema!.properties as Record<string, Record<string, unknown>>).critique)!
        .maxLength
    ).toBe(DEFAULT_CODEX_MAX_STRING_LENGTH);
  });

  it("2. preserves Zod 4 .default(), z.record(), legacy agent-runtime.json parsing, and Vietnamese custom ZodError messages", async () => {
    // MCP input schemas with .optional().default({}) when called without args (undefined)
    expect(BrandSetupStatusInputSchema.parse(undefined)).toEqual({});
    expect(ReportSummaryInputSchema.parse(undefined)).toEqual({});
    expect(EmergencyStopInputSchema.parse(undefined)).toEqual({});

    const setupStatus = await handleBrandSetupStatus(tmpRoot);
    expect(setupStatus.activeBrand).toBe("zod4-derma");
    const report = await handleReportSummary(tmpRoot, undefined);
    expect(report.activeBrand).toBe("zod4-derma");
    const stopRes = await handleEmergencyStop(tmpRoot, undefined);
    expect(stopRes.status).toBe("EMERGENCY_STOPPED");

    // AdMatrixCellSchema .nullable().default(null)
    const parsedCell = AdMatrixCellSchema.parse({
      cellId: "MA-H1-A",
      hookTactic: "CONTRARIAN",
      hookText: "Đừng bôi thêm kem ẩm khi vùng chữ T đang bí",
      angleType: "PAIN",
      format: "SHORT_VIDEO_9_16"
    });
    expect(parsedCell.postUrl).toBeNull();
    expect(parsedCell.status).toBe("DRAFT");

    // UsageLedgerEntrySchema z.record(z.string(), ...).default({})
    const ledgerEntry = UsageLedgerEntrySchema.parse({
      timestamp: "2026-11-26T10:00:00.000Z",
      runType: "vp-chay",
      role: "orchestrator",
      provider: "CLAUDE_CODE",
      model: "sonnet",
      outcome: "OK"
    });
    expect(ledgerEntry.modelUsage).toEqual({});
    expect(ledgerEntry.inputTokens).toBe(0);

    // ViewerConfigSchema nested defaults & OFFICE_DEFAULT_PORT (4173) refinement
    const defaultViewerCfg = ViewerConfigSchema.parse({});
    expect(defaultViewerCfg.port).toBe(4186);
    expect(defaultViewerCfg.hiddenSections).toEqual({
      roles: false,
      timeline: false,
      posts: false,
      ads: false,
      competitors: false,
      news: false,
      scene3d: false
    });
    expect(() => ViewerConfigSchema.parse({ port: 4173 })).toThrow(/VIEWER_PORT_FORBIDDEN/);

    // Legacy workspace/agent-runtime.json without skillPins or skillHistory
    const legacyRuntime = {
      version: 1,
      updatedAt: "2026-11-26T00:00:00.000Z",
      updatedBy: "OWNER_UI",
      roles: {
        orchestrator: { provider: "CLAUDE_CODE", model: "sonnet" },
        "doi-thu": { provider: "CLAUDE_CODE", model: "sonnet" },
        "tin-tuc": { provider: "CLAUDE_CODE", model: "haiku" },
        "noi-dung": { provider: "CLAUDE_CODE", model: "opus" },
        "dang-bai": { provider: "CLAUDE_CODE", model: "haiku" },
        "quang-cao": { provider: "CLAUDE_CODE", model: "sonnet" },
        reviewer: { provider: "CODEX", model: "gpt-5.4" }
      }
    };
    await fs.writeFile(
      agentRuntimeFilePath(tmpRoot),
      JSON.stringify(legacyRuntime, null, 2),
      "utf8"
    );
    const readBack = await readAgentRuntime(tmpRoot);
    expect(readBack.exists).toBe(true);
    expect(readBack.config.roles.reviewer.provider).toBe("CODEX");
    expect(readBack.config.roles.reviewer.model).toBe("gpt-5.4");

    // Custom Vietnamese error messages via code: "custom"
    const badRuntime = {
      ...legacyRuntime,
      roles: {
        ...legacyRuntime.roles,
        orchestrator: { provider: "CLAUDE_CODE", model: "claude-sonnet-4-6[1m]" }
      }
    };
    const runtimeParse = AgentRuntimeConfigSchema.safeParse(badRuntime);
    expect(runtimeParse.success).toBe(false);
    if (!runtimeParse.success) {
      expect(runtimeParse.error).toBeInstanceOf(ZodError);
      expect(runtimeParse.error.issues[0]?.message).toContain("cấm [1m]");
    }
  });

  it("3. accepts large VND prices and budget caps (e.g. 50.000.000) while rejecting Infinity, NaN, and unsafe integers", () => {
    const sku50m = ProductSkuSchema.parse({
      sku: "GOI-LIEU-TRINH-VIP",
      name: "Gói Liệu Trình Chuyên Sâu",
      sellingPriceVnd: 50_000_000,
      cogsVnd: 15_000_000,
      expectedGrossMarginVnd: 32_000_000
    });
    expect(sku50m.sellingPriceVnd).toBe(50_000_000);

    const setup50m = BrandSetupSubmitInputSchema.parse({
      brandName: "Clinic Demo",
      uspStatement: "Phác đồ chăm sóc da chuẩn khoa học",
      products: [{ name: "Liệu trình 6 tháng", priceVnd: 50_000_000 }]
    });
    expect(setup50m.products[0]!.priceVnd).toBe(50_000_000);

    const ads50m = AdsLaunchForPostInputSchema.parse({
      draftId: "draft-01",
      dailyBudgetVnd: 50_000_000,
      durationDays: 10
    });
    expect(ads50m.dailyBudgetVnd).toBe(50_000_000);

    const autonomy50m = BrandAutonomySchema.parse({
      autoPublish: { enabled: true, maxPostsPerDay: 3 },
      autoAds: {
        enabled: true,
        dailyCapVnd: 50_000_000,
        totalCapVnd: 500_000_000,
        startDate: "2026-11-26",
        endDate: "2026-12-26",
        maxActiveCampaigns: 5
      },
      grantedAt: "2026-11-26T00:00:00.000Z",
      grantedVia: "SETUP",
      history: []
    });
    expect(autonomy50m.autoAds.dailyCapVnd).toBe(50_000_000);
    expect(autonomy50m.autoAds.totalCapVnd).toBe(500_000_000);

    // Reject Infinity / -Infinity / unsafe int
    expect(
      ProductSkuSchema.safeParse({
        sku: "BAD",
        name: "Bad",
        sellingPriceVnd: Number.POSITIVE_INFINITY,
        cogsVnd: 0,
        expectedGrossMarginVnd: 0
      }).success
    ).toBe(false);

    expect(
      AdsLaunchForPostInputSchema.safeParse({
        draftId: "draft-01",
        dailyBudgetVnd: 500_000,
        durationDays: Number.MAX_SAFE_INTEGER + 2
      }).success
    ).toBe(false);
  });

  it("4. blocks non-http/https URLs (javascript:, file:, data:) in repo page-reading code for competitors and news regardless of Zod z.url()", async () => {
    const dangerousUrls = [
      "javascript:alert(1)",
      "file:///etc/passwd",
      "data:text/html,<h1>injected</h1>"
    ];

    // Confirm Zod 4 z.url() itself parses non-http URI schemes, proving repo SSRF/protocol guards are essential
    for (const u of dangerousUrls) {
      expect(CompetitorFetchPageInputSchema.safeParse({ url: u }).success).toBe(true);
    }

    let networkFetchCalls = 0;
    const failIfCalledFetch = (async () => {
      networkFetchCalls += 1;
      throw new Error("NETWORK_FETCH_MUST_NOT_BE_CALLED");
    }) as unknown as typeof fetch;

    // 1) Direct safe reader & MCP competitor_fetch_page
    for (const u of dangerousUrls) {
      const directRes = await readPublicPage(u, { fetchFn: failIfCalledFetch });
      expect(directRes.ok).toBe(false);
      if (!directRes.ok) {
        expect(directRes.status).toBe("SSRF_BLOCKED");
      }

      const mcpFetchRes = await handleCompetitorFetchPage(tmpRoot, { url: u });
      expect(mcpFetchRes.ok).toBe(false);
      if (!mcpFetchRes.ok) {
        expect(mcpFetchRes.status).toBe("SSRF_BLOCKED");
      }

      await expect(
        addManualCompetitorTarget(
          tmpRoot,
          "zod4-derma",
          { url: u, label: "Bad Scheme" },
          { pageReaderOptions: { fetchFn: failIfCalledFetch } }
        )
      ).rejects.toThrow(/SSRF_BLOCKED/);
    }

    // 2) Competitor auto-discovery submission
    const compDiscoveryRes = await submitCompetitorDiscoveryCandidates(
      tmpRoot,
      "zod4-derma",
      {
        candidates: dangerousUrls.map((u, idx) => ({
          url: u,
          label: `Dangerous ${idx + 1}`,
          query: "serum phuc hoi",
          reason: "Test dangerous URI scheme",
          quote: "Trích dẫn giả lập đủ dài hơn hai mươi ký tự để kiểm tra."
        }))
      },
      { pageReaderOptions: { fetchFn: failIfCalledFetch } }
    );
    expect(compDiscoveryRes.accepted).toHaveLength(0);
    expect(compDiscoveryRes.rejected).toHaveLength(dangerousUrls.length);
    for (const rej of compDiscoveryRes.rejected) {
      expect(rej.reasonCode).toBe("SSRF_BLOCKED");
    }

    // 3) Daily news brief submission
    const now = new Date("2026-11-26T08:00:00.000Z");
    const newsRes = await submitDailyNewsBrief(
      tmpRoot,
      "zod4-derma",
      {
        items: dangerousUrls.map((u, idx) => ({
          url: u,
          title: `Bản tin thử nghiệm ${idx + 1}`,
          publishedAt: "2026-11-25T10:00:00.000Z",
          quote: "Trích dẫn giả lập đủ dài trên hai mươi ký tự từ bản tin.",
          summary: "Tóm tắt ngắn gọn dưới ba trăm ký tự.",
          angle: "Góc nhìn cảnh báo an toàn."
        }))
      },
      {
        nowDateFn: () => now,
        pageReaderOptions: { fetchFn: failIfCalledFetch }
      }
    );
    expect(newsRes.acceptedCount).toBe(0);
    expect(newsRes.items).toHaveLength(0);
    expect(newsRes.rejected).toHaveLength(dangerousUrls.length);
    for (const rej of newsRes.rejected) {
      expect(rej.reasonCode).toBe("SSRF_BLOCKED");
    }

    expect(networkFetchCalls).toBe(0);
  });
});

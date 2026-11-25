import path from "node:path";
import fs from "node:fs/promises";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema
} from "@modelcontextprotocol/sdk/types.js";
import {
  getActiveBrand,
  getBrandPaths,
  initBrandVault,
  setActiveBrand
} from "../brain/vault.js";
import { runBrainLint } from "../brain/brain-lint.js";
import { runBrandAutoRecon } from "../onboarding/auto-recon.js";
import { selectFunnelAndDeltaQuiz } from "../onboarding/funnel-selector.js";
import { compileBrandBrain } from "../onboarding/brand-compiler.js";
import { calcOrderUnitEconomics } from "../engines/economics.js";
import { lintMarketingCopy } from "../engines/compliance-gates.js";
import { exportAll1ChatKnowledgeBase } from "../bridges/chat-bridge.js";
import { diagnoseBrandMetaAdsFromCsv } from "../bridges/meta-ads-connector.js";
import { runGatekeeper3Tests } from "../cao/gatekeeper-tests.js";
import { runAutopilotCycleOnce } from "../autopilot/daemon-runner.js";
import {
  enqueueRemoteOwnerCommand,
  readOwnerInbox,
  resolveOwnerEscalation
} from "../autopilot/owner-inbox.js";

export function createVanPhongMcpServer(rootDir = process.cwd()): Server {
  const server = new Server(
    { name: "vanphongai-mcp", version: "1.0.0" },
    { capabilities: { tools: {} } }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: [
      {
        name: "brand_init_and_switch",
        description: "Initialize an isolated brand brain folder in workspace/brands/<slug>/ and set it as activeBrand.",
        inputSchema: {
          type: "object",
          properties: { brandSlug: { type: "string" } },
          required: ["brandSlug"]
        }
      },
      {
        name: "brand_auto_recon",
        description: "Scan workspace/brands/<active>/input/ + optional websiteUrl and select 5-industry funnel pack + Delta Quiz.",
        inputSchema: {
          type: "object",
          properties: { websiteUrl: { type: "string" } }
        }
      },
      {
        name: "brand_compile_context",
        description: "Compile SSOT 01..05, agent manifest, dist/brand_context.json, and dist/all1-chat-kb/ for active brand.",
        inputSchema: {
          type: "object",
          properties: {
            cogsRatio: { type: "number" },
            codReturnRate: { type: "number" },
            replenishmentCycleDays: { type: "number" }
          }
        }
      },
      {
        name: "calc_unit_economics",
        description: "Calculate Vietnam COD / Shopee-TikTok expected gross margin per placed order.",
        inputSchema: {
          type: "object",
          properties: {
            sellingPriceVnd: { type: "number" },
            cogsVnd: { type: "number" },
            platformFeeVnd: { type: "number" },
            taxVnd: { type: "number" },
            packagingCostVnd: { type: "number" },
            codReturnRate: { type: "number" },
            returnShippingFeeVnd: { type: "number" },
            boxDamageCostVnd: { type: "number" }
          },
          required: ["sellingPriceVnd", "cogsVnd", "codReturnRate"]
        }
      },
      {
        name: "lint_copy_gates",
        description: "Run bilingual Anti-AI-Slop + Vietnam Decree 38/2021/ND-CP legal compliance check on marketing copy.",
        inputSchema: {
          type: "object",
          properties: {
            text: { type: "string" },
            complianceLevel: { type: "string", enum: ["R1_STRICT", "R2_STANDARD"] }
          },
          required: ["text"]
        }
      },
      {
        name: "meta_ads_diagnose_csv",
        description: "Diagnose Meta Ads CSV report using TCPL 2-stage Kill/Scale tree and update memory/winning-priors.json.",
        inputSchema: {
          type: "object",
          properties: {
            csvFilePath: { type: "string" },
            tcplOverride: { type: "number" }
          },
          required: ["csvFilePath"]
        }
      },
      {
        name: "cao_gatekeeper_and_lint",
        description: "Run the 3 Gatekeeper Red-Line Tests and Brain SSOT consistency lint on the active brand.",
        inputSchema: { type: "object", properties: {} }
      },
      {
        name: "cao_run_autopilot_cycle",
        description: "Execute one hands-free 24/7 Autopilot cycle (consume Owner commands -> 9Router content -> 3-layer gate -> WorkFlow & Browser publish -> Meta Ads diagnosis).",
        inputSchema: {
          type: "object",
          properties: {
            targetPageUrl: { type: "string" },
            tcplOverrideVnd: { type: "number" }
          }
        }
      },
      {
        name: "owner_inbox_manage",
        description: "List pending Owner escalations, approve/reject an escalation, or queue a new Owner command.",
        inputSchema: {
          type: "object",
          properties: {
            action: { type: "string", enum: ["list", "approve", "reject", "command"] },
            escalationId: { type: "string" },
            text: { type: "string" }
          },
          required: ["action"]
        }
      }
    ]
  }));

  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    const name = req.params.name;
    const args = (req.params.arguments ?? {}) as Record<string, unknown>;

    if (name === "brand_init_and_switch") {
      const slug = String(args.brandSlug ?? "");
      const paths = await initBrandVault(rootDir, slug);
      await setActiveBrand(rootDir, slug);
      return { content: [{ type: "text", text: JSON.stringify(paths, null, 2) }] };
    }

    if (name === "brand_auto_recon") {
      const active = await getActiveBrand(rootDir);
      const { brandRoot } = getBrandPaths(rootDir, active);
      const audit = await runBrandAutoRecon(brandRoot, {
        websiteUrl: typeof args.websiteUrl === "string" ? args.websiteUrl : undefined
      });
      const selection = selectFunnelAndDeltaQuiz(audit);
      return {
        content: [{ type: "text", text: JSON.stringify({ audit, selection }, null, 2) }]
      };
    }

    if (name === "brand_compile_context") {
      const active = await getActiveBrand(rootDir);
      const { brandRoot } = getBrandPaths(rootDir, active);
      const audit = await runBrandAutoRecon(brandRoot);
      const compiled = await compileBrandBrain(brandRoot, audit, {
        brandSlug: active,
        cogsRatio: typeof args.cogsRatio === "number" ? args.cogsRatio : undefined,
        codReturnRate: typeof args.codReturnRate === "number" ? args.codReturnRate : undefined,
        replenishmentCycleDays:
          typeof args.replenishmentCycleDays === "number" ? args.replenishmentCycleDays : undefined
      });
      const chatKb = await exportAll1ChatKnowledgeBase(brandRoot);
      return {
        content: [{ type: "text", text: JSON.stringify({ compiled, chatKb }, null, 2) }]
      };
    }

    if (name === "calc_unit_economics") {
      const res = calcOrderUnitEconomics({
        sellingPriceVnd: Number(args.sellingPriceVnd),
        cogsVnd: Number(args.cogsVnd),
        platformFeeVnd: Number(args.platformFeeVnd ?? 0),
        taxVnd: Number(args.taxVnd ?? 0),
        packagingCostVnd: Number(args.packagingCostVnd ?? 5000),
        codReturnRate: Number(args.codReturnRate ?? 0),
        returnShippingFeeVnd: Number(args.returnShippingFeeVnd ?? 20000),
        boxDamageCostVnd: Number(args.boxDamageCostVnd ?? 5000)
      });
      return { content: [{ type: "text", text: JSON.stringify(res, null, 2) }] };
    }

    if (name === "lint_copy_gates") {
      const res = lintMarketingCopy(String(args.text ?? ""), {
        complianceLevel: args.complianceLevel === "R2_STANDARD" ? "R2_STANDARD" : "R1_STRICT",
        brandBannedWords: [],
        approvedLegalExceptions: [],
        approvedProofSnippets: []
      });
      return { content: [{ type: "text", text: JSON.stringify(res, null, 2) }] };
    }

    if (name === "meta_ads_diagnose_csv") {
      const active = await getActiveBrand(rootDir);
      const { brandRoot } = getBrandPaths(rootDir, active);
      const csvContent = await fs.readFile(path.resolve(String(args.csvFilePath)), "utf8");
      const diag = await diagnoseBrandMetaAdsFromCsv(brandRoot, csvContent, {
        tcplOverride: typeof args.tcplOverride === "number" ? args.tcplOverride : undefined
      });
      return { content: [{ type: "text", text: JSON.stringify(diag, null, 2) }] };
    }

    if (name === "cao_gatekeeper_and_lint") {
      const active = await getActiveBrand(rootDir);
      const { brandRoot } = getBrandPaths(rootDir, active);
      const [gatekeeper, brainLint] = await Promise.all([
        runGatekeeper3Tests(brandRoot),
        runBrainLint(brandRoot)
      ]);
      return {
        content: [{ type: "text", text: JSON.stringify({ gatekeeper, brainLint }, null, 2) }]
      };
    }

    if (name === "cao_run_autopilot_cycle") {
      const summary = await runAutopilotCycleOnce(rootDir, {
        targetPageUrl: typeof args.targetPageUrl === "string" ? args.targetPageUrl : undefined,
        tcplOverrideVnd: typeof args.tcplOverrideVnd === "number" ? args.tcplOverrideVnd : undefined
      });
      return { content: [{ type: "text", text: JSON.stringify(summary, null, 2) }] };
    }

    if (name === "owner_inbox_manage") {
      const active = await getActiveBrand(rootDir);
      const { brandRoot } = getBrandPaths(rootDir, active);
      const action = String(args.action ?? "list");
      if (action === "approve" || action === "reject") {
        const res = await resolveOwnerEscalation(
          brandRoot,
          String(args.escalationId ?? ""),
          action === "approve" ? "APPROVED" : "REJECTED",
          typeof args.text === "string" ? args.text : undefined
        );
        return { content: [{ type: "text", text: JSON.stringify(res, null, 2) }] };
      }
      if (action === "command") {
        const res = await enqueueRemoteOwnerCommand(brandRoot, String(args.text ?? ""), "CLI");
        return { content: [{ type: "text", text: JSON.stringify(res, null, 2) }] };
      }
      const inbox = await readOwnerInbox(brandRoot);
      return { content: [{ type: "text", text: JSON.stringify(inbox, null, 2) }] };
    }

    throw new Error(`Unknown MCP tool: ${name}`);
  });

  return server;
}

export async function startVanPhongMcpServer(rootDir = process.cwd()): Promise<void> {
  const server = createVanPhongMcpServer(rootDir);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]).endsWith(path.join("mcp", "server.ts"));
if (isMainModule) {
  startVanPhongMcpServer().catch((err) => {
    console.error("Failed to start VanPhongAI MCP server:", err);
    process.exit(1);
  });
}

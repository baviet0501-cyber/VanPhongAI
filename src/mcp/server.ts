import path from "node:path";
import fs from "node:fs/promises";
import { ZodError } from "zod";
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
import {
  listMemoryReviewQueue,
  proposeMemoryUpdates,
  recallMemory,
  resolveMemoryQueueItem,
  undoLastLearn,
  type MemoryProposalInput
} from "../brain/memory/index.js";
import {
  AGENT_REGISTRY_SPECS,
  type SpecialistAgentId
} from "../agents/agent-workspace.js";
import { runSpecialistAgentOnce } from "../agents/specialist-runners.js";
import {
  AdsLaunchForPostInputSchema,
  AdsPauseInputSchema,
  AdsStatusInputSchema,
  handleAutonomyGet,
  handleAutonomySetupSubmit,
  handleBrandSetupStatus,
  handleBrandSetupSubmit,
  handleCompetitorFetchPage,
  handleCompetitorSubmitFindings,
  handleCompetitorsAdd,
  handleCompetitorsDiscoveryDue,
  handleCompetitorsDiscoverySubmit,
  handleCompetitorsList,
  handleContentContext,
  handleContentSubmitMatrix,
  handleEmergencyStop,
  handleNewsBriefDue,
  handleNewsSubmitBrief,
  handlePostPublishDraft,
  handlePostSubmitDraft,
  handleReportSummary,
  isDryRunEnabled
} from "./claude-brain-tools.js";
import {
  checkAndEnforceMetaAdsStatus,
  launchMetaAdsForPublishedPost,
  pauseSystemMetaAds
} from "../bridges/meta-ads-writer.js";
import {
  normalizePublishTargetType,
  readBrandConnections
} from "../office-server/connections-manager.js";
import {
  MemoryProposeMcpInputSchema,
  applyZodInputSchemas,
  formatMcpZodErrorVi
} from "./tool-input-schemas.js";
import { withAgentActivity } from "../brain/activity-log.js";

export function createVanPhongMcpServer(rootDir = process.cwd()): Server {
  const server = new Server(
    { name: "vanphongai-mcp", version: "1.0.0" },
    { capabilities: { tools: {} } }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: applyZodInputSchemas([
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
        description: "List pending Owner escalations, reject an escalation, or log a status note/command (MCP cannot approve escalations or drafts).",
        inputSchema: {
          type: "object",
          properties: {
            action: { type: "string", enum: ["list", "reject", "command"] },
            escalationId: { type: "string" },
            text: { type: "string" }
          },
          required: ["action"]
        }
      },
      {
        name: "memory_recall",
        description: "Read MEMORY.md index and up to 12 scoped lessons for the active brand (strictly isolated via active.json).",
        inputSchema: {
          type: "object",
          properties: {
            agentId: { type: "string" }
          }
        }
      },
      {
        name: "memory_propose",
        description: "Submit memory update proposals into proposals/ with origin='MCP' (never auto-curates into facts).",
        inputSchema: {
          type: "object",
          properties: {
            proposals: { type: "array", items: { type: "object" } }
          },
          required: ["proposals"]
        }
      },
      {
        name: "memory_queue_list",
        description: "List pending memory proposals, open questions, conflicts, blocked items, and recent .brain-git learn commits.",
        inputSchema: {
          type: "object",
          properties: {}
        }
      },
      {
        name: "memory_resolve",
        description: "Reject a pending memory proposal / open question / conflict (MCP cannot approve; requires humanApproved: true).",
        inputSchema: {
          type: "object",
          properties: {
            id: { type: "string" },
            action: { type: "string", enum: ["reject"] },
            resolutionNote: { type: "string" },
            humanApproved: { type: "boolean" }
          },
          required: ["id", "action", "humanApproved"]
        }
      },
      {
        name: "memory_undo",
        description: "Revert the latest learn: commit in .brain-git and rebuild MEMORY.md (requires humanApproved: true).",
        inputSchema: {
          type: "object",
          properties: {
            humanApproved: { type: "boolean" }
          },
          required: ["humanApproved"]
        }
      },
      {
        name: "agent_run",
        description: "Execute a specialist AI agent with mandatory explicit dataMode ('REAL' | 'DEMO'). Missing dataMode returns 400.",
        inputSchema: {
          type: "object",
          properties: {
            agentId: { type: "string" },
            dataMode: { type: "string", enum: ["REAL", "DEMO"] },
            promptOrUrl: { type: "string" },
            targetSites: { type: "array", items: { type: "string" } },
            sampleMessages: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  id: { type: "string" },
                  channel: { type: "string" },
                  sender: { type: "string" },
                  text: { type: "string" }
                },
                required: ["sender", "text"]
              }
            }
          },
          required: ["agentId", "dataMode"]
        }
      },
      {
        name: "brand_setup_status",
        description: "Return missing Brand Bible sections, autonomy status, and masked channel bindings for the active brand.",
        inputSchema: { type: "object", properties: {} }
      },
      {
        name: "brand_setup_submit",
        description: "Write ssot/ directly ONLY on first-time setup (when ssot/ has no files yet); if ssot/ already exists, creates a pending approval proposal without overwriting ssot/.",
        inputSchema: {
          type: "object",
          properties: {
            brandName: { type: "string" },
            uspStatement: { type: "string" },
            websiteUrl: { type: "string" },
            primaryHex: { type: "string" },
            products: { type: "array", items: { type: "object" } },
            cogsRatio: { type: "number" },
            codReturnRate: { type: "number" },
            replenishmentCycleDays: { type: ["number", "null"] },
            bannedWords: { type: "array", items: { type: "string" } },
            approvedProofSnippets: { type: "array", items: { type: "string" } },
            rawNotes: { type: "string" }
          },
          required: ["brandName", "uspStatement", "products"]
        }
      },
      {
        name: "autonomy_get",
        description: "Read current autonomy.json permissions (autoPublish, autoAds, caps, history) for the active brand.",
        inputSchema: { type: "object", properties: {} }
      },
      {
        name: "autonomy_setup_submit",
        description: "Write autonomy.json ONLY on first-time setup (when autonomy.json does not exist yet). Once autonomy.json exists, MCP may only disable permissions, never enable.",
        inputSchema: {
          type: "object",
          properties: {
            autoPublish: { type: "object" },
            autoAds: { type: "object" }
          }
        }
      },
      {
        name: "competitors_list",
        description: "Read-only list of tracked competitor targets (<=5), Owner-excluded domains, and lastDiscoveryAt for the active brand.",
        inputSchema: { type: "object", properties: {} }
      },
      {
        name: "competitors_discovery_due",
        description: "Return due=true if competitor auto-discovery has never run, is older than 7 days, or valid targets < 3.",
        inputSchema: { type: "object", properties: {} }
      },
      {
        name: "competitors_discovery_submit",
        description: "Validate auto-discovered competitor candidates (SSRF, readPublicPage, verbatim quote>=20, not own domain, not excluded, not marketplace/social/news, 1/domain, <=5 total) and save with addedVia='AUTO_DISCOVERY'.",
        inputSchema: {
          type: "object",
          properties: {
            candidates: { type: "array", items: { type: "object" } }
          },
          required: ["candidates"]
        }
      },
      {
        name: "competitors_add",
        description: "Manually add a verified competitor URL (used by /vp-doithu <url> --luu) with addedVia='MANUAL_CMD'.",
        inputSchema: {
          type: "object",
          properties: {
            url: { type: "string" },
            label: { type: "string" },
            reason: { type: "string" },
            quote: { type: "string" }
          },
          required: ["url"]
        }
      },
      {
        name: "competitor_fetch_page",
        description: "Read a public competitor web page safely, archive raw snapshot in sources/competitors/, and return sourcePath + sanitized text (<= 30,000 chars).",
        inputSchema: {
          type: "object",
          properties: { url: { type: "string" } },
          required: ["url"]
        }
      },
      {
        name: "competitor_submit_findings",
        description: "Verify verbatim quotes (>=20 chars, >=4 words, exact match in sourcePath), write campaigns/competitor-reports/<YYYY-MM-DD>.md, and propose memory updates with origin='MCP', evidence='INFERRED'.",
        inputSchema: {
          type: "object",
          properties: {
            sourcePath: { type: "string" },
            findings: { type: "array", items: { type: "object" } }
          },
          required: ["sourcePath", "findings"]
        }
      },
      {
        name: "news_brief_due",
        description: "Return due=true if the active brand does not yet have a verified daily industry news brief for today in UTC+07:00.",
        inputSchema: { type: "object", properties: {} }
      },
      {
        name: "news_submit_brief",
        description: "Verify daily industry news items (readPublicPage, verbatim quote 20..300 chars, summary<=300 chars, publishedAt within 7 days, not Owner-excluded, sensitive/medical flags), archive sources/news/<YYYY-MM-DD>.md + campaigns/news-briefs/<YYYY-MM-DD>.json, and send Telegram summary.",
        inputSchema: {
          type: "object",
          properties: {
            items: { type: "array", items: { type: "object" } }
          },
          required: ["items"]
        }
      },
      {
        name: "content_context",
        description: "Return SSOT summary, products + prices, voice profile, recalled memory (with winning-priors, voc-bank, lessons), and latest competitor report.",
        inputSchema: { type: "object", properties: {} }
      },
      {
        name: "content_submit_matrix",
        description: "Lint every matrix item (Decree 38, anti-slop, SSOT price, 3-channel hook overlap). Passed items save matrix and export storyboard_batch; failed items return violation reasons without exporting.",
        inputSchema: {
          type: "object",
          properties: {
            batchId: { type: "string" },
            items: { type: "array", items: { type: "object" } }
          },
          required: ["items"]
        }
      },
      {
        name: "post_submit_draft",
        description: "Lint caption + check SSOT prices + run independent Claude Reviewer -> save REAL draft in queue and return draftId, score, and flags.",
        inputSchema: {
          type: "object",
          properties: {
            cellId: { type: "string" },
            caption: { type: "string" },
            firstCommentFaq: { type: "string" },
            hookVariants: { type: "array", items: { type: "object" } }
          },
          required: ["cellId", "caption", "firstCommentFaq"]
        }
      },
      {
        name: "post_publish_draft",
        description: "Publish a queued draft via All1 Browser ONLY when autonomy.autoPublish.enabled, daily cap not exceeded, and 3-layer gate issues signed receipt (NO humanApproved parameter).",
        inputSchema: {
          type: "object",
          properties: {
            draftId: { type: "string" }
          },
          required: ["draftId"]
        }
      },
      {
        name: "ads_launch_for_post",
        description: "Launch Meta Ads campaign/adset/ad for a PUBLISHED_ON_BROWSER draft subject to autonomy.json caps and spend_cap.",
        inputSchema: {
          type: "object",
          properties: {
            draftId: { type: "string" },
            dailyBudgetVnd: { type: "number" },
            durationDays: { type: "number" },
            objective: { type: "string" }
          },
          required: ["draftId", "dailyBudgetVnd", "durationDays"]
        }
      },
      {
        name: "ads_status",
        description: "Read Meta Ads insights, enforce COST_KILL / budget cap rules, and record real performance into winning-priors.json.",
        inputSchema: {
          type: "object",
          properties: {
            datePreset: { type: "string" },
            tcplOverride: { type: "number" }
          }
        }
      },
      {
        name: "ads_pause",
        description: "Pause a system-created Meta Ads campaign, adset, or ad (always permitted).",
        inputSchema: {
          type: "object",
          properties: {
            targetType: { type: "string", enum: ["campaign", "adset", "ad", "all_system"] },
            targetId: { type: "string" },
            reason: { type: "string" }
          }
        }
      },
      {
        name: "report_summary",
        description: "Read-only operational summary for /vp-baocao: pending drafts/escalations, published posts (today/7d), autonomy status, Meta Ads spend vs caps, daily Claude calls, last guard & /vp-chay runs, memory open questions/conflicts, and active legacy schedules (0 writes, 0 secrets).",
        inputSchema: { type: "object", properties: {} }
      },
      {
        name: "emergency_stop",
        description: "One-way emergency stop for /vp-dung: pauses all system Meta Ads, disables autoPublish and autoAds (via='OWNER_CLAUDE'), and resets Trust Ladder.",
        inputSchema: {
          type: "object",
          properties: {
            reason: { type: "string" }
          }
        }
      }
    ])
  }));

  const resolveActiveBrandRootOrNull = async (): Promise<string | null> => {
    try {
      const active = await getActiveBrand(rootDir);
      return getBrandPaths(rootDir, active).brandRoot;
    } catch {
      return null;
    }
  };

  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    const name = req.params.name;
    const args = (req.params.arguments ?? {}) as Record<string, unknown>;
    return withAgentActivity(resolveActiveBrandRootOrNull, name, async () => {
      try {
        return await dispatchMcpTool(name, args);
      } catch (err) {
        if (err instanceof ZodError) {
          return {
            isError: true,
            content: [{ type: "text", text: formatMcpZodErrorVi(name, err) }]
          };
        }
        throw err;
      }
    });
  });

  async function dispatchMcpTool(name: string, args: Record<string, unknown>) {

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
      const action = String(args.action ?? "list").toLowerCase();
      if (action === "approve") {
        throw new Error(
          "MCP_APPROVE_FORBIDDEN: Công cụ MCP owner_inbox_manage không được phép duyệt (approve). Chủ doanh nghiệp chỉ duyệt trực tiếp trên Giao diện Web Văn Phòng (session token) hoặc Telegram chính chủ."
        );
      }
      if (action === "reject") {
        const res = await resolveOwnerEscalation(
          brandRoot,
          String(args.escalationId ?? ""),
          "REJECTED",
          typeof args.text === "string" ? args.text : undefined
        );
        return { content: [{ type: "text", text: JSON.stringify(res, null, 2) }] };
      }
      if (action === "command") {
        const text = String(args.text ?? "");
        const res = await enqueueRemoteOwnerCommand(brandRoot, text, "CLI");
        if (text.includes("[/vp-chay]")) {
          try {
            const rtPath = path.join(brandRoot, "campaigns", "runtime-status.json");
            let prevRt: Record<string, unknown> = {};
            try {
              prevRt = JSON.parse(await fs.readFile(rtPath, "utf8")) as Record<string, unknown>;
            } catch {
              prevRt = {};
            }
            prevRt.lastVpChayRunAt = new Date().toISOString();
            await fs.mkdir(path.dirname(rtPath), { recursive: true });
            await fs.writeFile(rtPath, JSON.stringify(prevRt, null, 2) + "\n", "utf8");
          } catch {
            // Non-fatal runtime status update
          }
        }
        return { content: [{ type: "text", text: JSON.stringify(res, null, 2) }] };
      }
      const inbox = await readOwnerInbox(brandRoot);
      return { content: [{ type: "text", text: JSON.stringify(inbox, null, 2) }] };
    }

    if (name === "memory_recall") {
      const active = await getActiveBrand(rootDir);
      const agentId =
        typeof args.agentId === "string" && args.agentId.trim()
          ? (args.agentId.trim() as SpecialistAgentId)
          : undefined;
      const recalled = await recallMemory({ rootDir, brandSlug: active }, agentId);
      return { content: [{ type: "text", text: JSON.stringify(recalled, null, 2) }] };
    }

    if (name === "memory_propose") {
      const active = await getActiveBrand(rootDir);
      const parsedPropose = MemoryProposeMcpInputSchema.parse(args);
      const mcpStampedProposals: MemoryProposalInput[] = parsedPropose.proposals.map((p) => ({
        ...(p as unknown as MemoryProposalInput),
        origin: "MCP"
      }));
      const created = await proposeMemoryUpdates(
        { rootDir, brandSlug: active },
        mcpStampedProposals
      );
      return {
        content: [{ type: "text", text: JSON.stringify({ created }, null, 2) }]
      };
    }

    if (name === "memory_queue_list") {
      const active = await getActiveBrand(rootDir);
      const queue = await listMemoryReviewQueue({ rootDir, brandSlug: active });
      return { content: [{ type: "text", text: JSON.stringify(queue, null, 2) }] };
    }

    if (name === "memory_resolve") {
      if (args.humanApproved !== true) {
        throw new Error(
          "WAITING_HUMAN_APPROVAL: memory_resolve bắt buộc phải có humanApproved: true từ Chủ doanh nghiệp."
        );
      }
      const rawAction = String(args.action ?? "").toLowerCase();
      if (rawAction !== "reject") {
        throw new Error(
          "MCP_APPROVE_FORBIDDEN: Công cụ MCP memory_resolve không được phép approve (chỉ Chủ doanh nghiệp duyệt trực tiếp trên Web UI; MCP chỉ được phép reject)."
        );
      }
      const active = await getActiveBrand(rootDir);
      const id = String(args.id ?? "").trim();
      const res = await resolveMemoryQueueItem(
        { rootDir, brandSlug: active },
        {
          id,
          action: "REJECT",
          resolutionNote:
            typeof args.resolutionNote === "string" ? args.resolutionNote : undefined
        }
      );
      return { content: [{ type: "text", text: JSON.stringify(res, null, 2) }] };
    }

    if (name === "memory_undo") {
      if (args.humanApproved !== true) {
        throw new Error(
          "WAITING_HUMAN_APPROVAL: memory_undo bắt buộc phải có humanApproved: true từ Chủ doanh nghiệp."
        );
      }
      const active = await getActiveBrand(rootDir);
      const undone = await undoLastLearn({ rootDir, brandSlug: active });
      return { content: [{ type: "text", text: JSON.stringify(undone, null, 2) }] };
    }

    if (name === "agent_run") {
      const agentId = String(args.agentId ?? "").trim() as SpecialistAgentId;
      if (!AGENT_REGISTRY_SPECS[agentId]) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: JSON.stringify({ status: 400, error: `Unknown agentId: ${agentId}` })
            }
          ]
        };
      }
      if (args.dataMode !== "REAL" && args.dataMode !== "DEMO") {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: JSON.stringify({
                status: 400,
                error: 'MISSING_DATA_MODE: dataMode ("REAL" | "DEMO") is mandatory.'
              })
            }
          ]
        };
      }
      const active = await getActiveBrand(rootDir);
      const result = await runSpecialistAgentOnce(rootDir, active, agentId, {
        dataMode: args.dataMode,
        promptOrUrl: typeof args.promptOrUrl === "string" ? args.promptOrUrl : undefined,
        targetSites: Array.isArray(args.targetSites)
          ? args.targetSites.map((s) => String(s))
          : undefined,
        sampleMessages: Array.isArray(args.sampleMessages)
          ? (args.sampleMessages as Array<{ id?: string; channel?: string; sender: string; text: string }>)
          : undefined,
        trigger: "MANUAL"
      });
      return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
    }

    if (name === "brand_setup_status") {
      const res = await handleBrandSetupStatus(rootDir);
      return { content: [{ type: "text", text: JSON.stringify(res, null, 2) }] };
    }

    if (name === "brand_setup_submit") {
      const res = await handleBrandSetupSubmit(rootDir, args);
      return { content: [{ type: "text", text: JSON.stringify(res, null, 2) }] };
    }

    if (name === "autonomy_get") {
      const res = await handleAutonomyGet(rootDir);
      return { content: [{ type: "text", text: JSON.stringify(res, null, 2) }] };
    }

    if (name === "autonomy_setup_submit") {
      const res = await handleAutonomySetupSubmit(rootDir, args);
      return { content: [{ type: "text", text: JSON.stringify(res, null, 2) }] };
    }

    if (name === "competitors_list") {
      const res = await handleCompetitorsList(rootDir);
      return { content: [{ type: "text", text: JSON.stringify(res, null, 2) }] };
    }

    if (name === "competitors_discovery_due") {
      const res = await handleCompetitorsDiscoveryDue(rootDir);
      return { content: [{ type: "text", text: JSON.stringify(res, null, 2) }] };
    }

    if (name === "competitors_discovery_submit") {
      const res = await handleCompetitorsDiscoverySubmit(rootDir, args);
      return { content: [{ type: "text", text: JSON.stringify(res, null, 2) }] };
    }

    if (name === "competitors_add") {
      const res = await handleCompetitorsAdd(rootDir, args);
      return { content: [{ type: "text", text: JSON.stringify(res, null, 2) }] };
    }

    if (name === "competitor_fetch_page") {
      const res = await handleCompetitorFetchPage(rootDir, args);
      return { content: [{ type: "text", text: JSON.stringify(res, null, 2) }] };
    }

    if (name === "competitor_submit_findings") {
      const res = await handleCompetitorSubmitFindings(rootDir, args);
      return { content: [{ type: "text", text: JSON.stringify(res, null, 2) }] };
    }

    if (name === "news_brief_due") {
      const res = await handleNewsBriefDue(rootDir);
      return { content: [{ type: "text", text: JSON.stringify(res, null, 2) }] };
    }

    if (name === "news_submit_brief") {
      const res = await handleNewsSubmitBrief(rootDir, args);
      return { content: [{ type: "text", text: JSON.stringify(res, null, 2) }] };
    }

    if (name === "content_context") {
      const res = await handleContentContext(rootDir);
      return { content: [{ type: "text", text: JSON.stringify(res, null, 2) }] };
    }

    if (name === "content_submit_matrix") {
      const res = await handleContentSubmitMatrix(rootDir, args);
      return { content: [{ type: "text", text: JSON.stringify(res, null, 2) }] };
    }

    if (name === "post_submit_draft") {
      const res = await handlePostSubmitDraft(rootDir, args);
      return { content: [{ type: "text", text: JSON.stringify(res, null, 2) }] };
    }

    if (name === "post_publish_draft") {
      const res = await handlePostPublishDraft(rootDir, args);
      return { content: [{ type: "text", text: JSON.stringify(res, null, 2) }] };
    }

    if (name === "ads_launch_for_post") {
      const parsed = AdsLaunchForPostInputSchema.parse(args);
      const active = await getActiveBrand(rootDir);
      const brandConn = await readBrandConnections(rootDir, active);
      const targetType = normalizePublishTargetType(brandConn.targetType);
      if (targetType !== "page") {
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  status: "ADS_SKIPPED_NOT_A_PAGE",
                  code: "ADS_SKIPPED_NOT_A_PAGE",
                  skipped: true,
                  targetType,
                  draftId: parsed.draftId,
                  reason: `ADS_SKIPPED_NOT_A_PAGE: Trang đích của thương hiệu đang đặt là "${targetType}" (không phải Fanpage). Meta không hỗ trợ chạy quảng cáo cho bài đăng trang cá nhân / nhóm nên bỏ qua tạo chiến dịch.`
                },
                null,
                2
              )
            }
          ]
        };
      }
      if (isDryRunEnabled()) {
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  status: "DRY_RUN",
                  dryRun: true,
                  activeBrand: active,
                  wouldLaunchAds: parsed
                },
                null,
                2
              )
            }
          ]
        };
      }
      const launched = await launchMetaAdsForPublishedPost(rootDir, active, parsed);
      return { content: [{ type: "text", text: JSON.stringify(launched, null, 2) }] };
    }

    if (name === "ads_status") {
      const parsed = AdsStatusInputSchema.parse(args);
      const active = await getActiveBrand(rootDir);
      if (isDryRunEnabled()) {
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  status: "DRY_RUN",
                  dryRun: true,
                  activeBrand: active,
                  wouldCheckAdsStatus: parsed
                },
                null,
                2
              )
            }
          ]
        };
      }
      const statusRes = await checkAndEnforceMetaAdsStatus(rootDir, active, parsed);
      return { content: [{ type: "text", text: JSON.stringify(statusRes, null, 2) }] };
    }

    if (name === "ads_pause") {
      const parsed = AdsPauseInputSchema.parse(args);
      const active = await getActiveBrand(rootDir);
      if (isDryRunEnabled()) {
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  status: "DRY_RUN",
                  dryRun: true,
                  activeBrand: active,
                  wouldPauseAds: parsed
                },
                null,
                2
              )
            }
          ]
        };
      }
      const paused = await pauseSystemMetaAds(rootDir, active, parsed);
      return { content: [{ type: "text", text: JSON.stringify(paused, null, 2) }] };
    }

    if (name === "report_summary") {
      const summary = await handleReportSummary(rootDir, args);
      return { content: [{ type: "text", text: JSON.stringify(summary, null, 2) }] };
    }

    if (name === "emergency_stop") {
      const stopped = await handleEmergencyStop(rootDir, args);
      return { content: [{ type: "text", text: JSON.stringify(stopped, null, 2) }] };
    }

    throw new Error(`Unknown MCP tool: ${name}`);
  }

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

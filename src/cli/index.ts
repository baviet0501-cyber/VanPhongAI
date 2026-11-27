import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import readline from "node:readline/promises";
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
import { exportAll1ChatKnowledgeBase } from "../bridges/chat-bridge.js";
import { diagnoseBrandMetaAdsFromCsv } from "../bridges/meta-ads-connector.js";
import { lintMarketingCopy } from "../engines/compliance-gates.js";
import { runGatekeeper3Tests } from "../cao/gatekeeper-tests.js";
import { runOnSiteSetupWizard } from "./setup-wizard.js";
import { updateAutonomyByOwner } from "../autopilot/brand-autonomy.js";
import {
  enqueueRemoteOwnerCommand,
  readOwnerInbox,
  resolveOwnerEscalation
} from "../autopilot/owner-inbox.js";
import {
  runAutopilotCycleOnce,
  runLightweightGuardOnce,
  startAutopilotDaemon,
  startLightweightGuardDaemon
} from "../autopilot/daemon-runner.js";
import { startOfficeServer } from "../office-server/server.js";
import {
  runClaudeCliSelfTest,
  runHandoverSelfTestSuite
} from "../onboarding/selftest.js";
import { runVpDoctor } from "../onboarding/vp-doctor.js";
import {
  classifyVpChayRunOutcome,
  notifyVpChayFailureIfTelegramConfigured
} from "../autopilot/vp-chay-run-tracker.js";
import {
  applyAgentRuntimePreset,
  inspectAttachedRoleSkills,
  readAgentRuntime,
  renderClaudeLaunch,
  updateRoleModel,
  updateRoleSkills,
  type AgentProviderKind
} from "../agents/agent-runtime-config.js";
import {
  recordVpChayUsageRun,
  summarizeUsageLast7Days
} from "../llm/usage-ledger.js";
import { compareReviewerModels } from "../llm/reviewer-compare.js";
import { startViewerServer } from "../viewer-server/server.js";
import {
  addViewerUser,
  listViewerUsers,
  promptHiddenTerminalPassword,
  removeViewerUser
} from "../viewer-server/viewer-auth.js";
import { readViewerConfig } from "../viewer-server/viewer-config.js";

function openUrlInDefaultBrowser(url: string): void {
  if (process.platform === "win32") {
    execFile("cmd", ["/c", "start", "", url], () => undefined);
  } else if (process.platform === "darwin") {
    execFile("open", [url], () => undefined);
  } else {
    execFile("xdg-open", [url], () => undefined);
  }
}

function getFlag(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : undefined;
}

export async function runCli(argv: string[], rootDir = process.cwd()): Promise<void> {
  const [cmd, ...rest] = argv;

  switch (cmd) {
    case "init-brand": {
      const slug = rest[0];
      if (!slug) throw new Error("Usage: npm run vp -- init-brand <brand-slug>");
      const paths = await initBrandVault(rootDir, slug);
      await setActiveBrand(rootDir, slug);
      console.log(JSON.stringify({ status: "OK", activeBrand: slug, brandRoot: paths.brandRoot }, null, 2));
      return;
    }

    case "switch": {
      const slug = rest[0];
      if (!slug) throw new Error("Usage: npm run vp -- switch <brand-slug>");
      await setActiveBrand(rootDir, slug);
      console.log(JSON.stringify({ status: "OK", activeBrand: slug }, null, 2));
      return;
    }

    case "recon": {
      const active = await getActiveBrand(rootDir);
      const { brandRoot } = getBrandPaths(rootDir, active);
      const url = getFlag(rest, "--url");
      const audit = await runBrandAutoRecon(brandRoot, { websiteUrl: url });
      const selection = selectFunnelAndDeltaQuiz(audit);
      console.log(JSON.stringify({ activeBrand: active, audit, selection }, null, 2));
      return;
    }

    case "compile": {
      const active = await getActiveBrand(rootDir);
      const { brandRoot } = getBrandPaths(rootDir, active);
      const url = getFlag(rest, "--url");
      const cogsRatio = getFlag(rest, "--cogs") ? Number(getFlag(rest, "--cogs")) : undefined;
      const codReturnRate = getFlag(rest, "--cod-return")
        ? Number(getFlag(rest, "--cod-return"))
        : undefined;
      const replenishDays = getFlag(rest, "--replenish-days")
        ? Number(getFlag(rest, "--replenish-days"))
        : undefined;

      const audit = await runBrandAutoRecon(brandRoot, { websiteUrl: url });
      const compiled = await compileBrandBrain(brandRoot, audit, {
        brandSlug: active,
        cogsRatio,
        codReturnRate,
        replenishmentCycleDays: replenishDays
      });
      const chatPaths = await exportAll1ChatKnowledgeBase(brandRoot);
      console.log(
        JSON.stringify(
          {
            status: "COMPILED",
            activeBrand: active,
            brandContextPath: compiled.brandContextPath,
            activeAgents: compiled.activeAgents,
            all1ChatKbDir: path.dirname(chatPaths.pricingSkusJsonPath)
          },
          null,
          2
        )
      );
      return;
    }

    case "lint-copy": {
      const text = rest.join(" ");
      if (!text) throw new Error("Usage: npm run vp -- lint-copy \"<nội dung cần kiểm tra>\"");
      const res = lintMarketingCopy(text, {
        complianceLevel: "R1_STRICT",
        brandBannedWords: [],
        approvedLegalExceptions: [],
        approvedProofSnippets: []
      });
      console.log(JSON.stringify(res, null, 2));
      if (!res.passed) process.exitCode = 1;
      return;
    }

    case "diagnose-ads": {
      const active = await getActiveBrand(rootDir);
      const { brandRoot } = getBrandPaths(rootDir, active);
      const csvFile = getFlag(rest, "--csv") ?? rest[0];
      if (!csvFile) throw new Error("Usage: npm run vp -- diagnose-ads --csv <path-to-meta-ads.csv>");
      const tcplOverride = getFlag(rest, "--tcpl") ? Number(getFlag(rest, "--tcpl")) : undefined;
      const csvContent = await fs.readFile(path.resolve(csvFile), "utf8");
      const diag = await diagnoseBrandMetaAdsFromCsv(brandRoot, csvContent, { tcplOverride });
      console.log(JSON.stringify(diag, null, 2));
      return;
    }

    case "gatekeeper": {
      const active = await getActiveBrand(rootDir);
      const { brandRoot } = getBrandPaths(rootDir, active);
      const [gatekeeper, brainLint] = await Promise.all([
        runGatekeeper3Tests(brandRoot),
        runBrainLint(brandRoot)
      ]);
      console.log(JSON.stringify({ activeBrand: active, gatekeeper, brainLint }, null, 2));
      if (!gatekeeper.allPassed || !brainLint.clean) process.exitCode = 1;
      return;
    }

    case "selftest": {
      const report = await runHandoverSelfTestSuite({ rootDir });
      console.log(JSON.stringify(report, null, 2));
      if (!report.allPassed) process.exitCode = 1;
      return;
    }

    case "claude-selftest": {
      const cliPathOverride = getFlag(rest, "--claude-cli-path");
      const report = await runClaudeCliSelfTest({
        rootDir,
        ...(cliPathOverride ? { claudeCliPath: cliPathOverride } : {})
      });
      console.log(JSON.stringify(report, null, 2));
      if (!report.ok) process.exitCode = 1;
      return;
    }

    case "doctor": {
      const skipClaude = rest.includes("--skip-claude");
      const report = await runVpDoctor({ rootDir, skipClaude });
      console.log(report.formattedTable);
      if (report.hasErrors) process.exitCode = 1;
      return;
    }

    case "setup": {
      const nonInteractive = rest.includes("--khong-hoi");
      const tgFlag = getFlag(rest, "--telegram");
      let enableTelegram = tgFlag ? tgFlag.toLowerCase() === "true" || tgFlag === "1" : false;
      let telegramBotToken = getFlag(rest, "--bot-token");
      let telegramOwnerChatId = getFlag(rest, "--chat-id");
      const rawProviderFlag = getFlag(rest, "--provider")?.trim().toUpperCase();
      let nineRouterBaseUrl = getFlag(rest, "--9router-url");
      let llmProvider: "CLAUDE_CODE" | "NINEROUTER" =
        rawProviderFlag === "NINEROUTER"
          ? "NINEROUTER"
          : rawProviderFlag === "CLAUDE_CODE"
            ? "CLAUDE_CODE"
            : nineRouterBaseUrl
              ? "NINEROUTER"
              : "CLAUDE_CODE";
      const claudeModel = getFlag(rest, "--claude-model");
      const maxClaudeCallsPerDay = getFlag(rest, "--max-claude-calls")
        ? Number(getFlag(rest, "--max-claude-calls"))
        : undefined;

      if (nonInteractive) {
        const claudeCliPath = getFlag(rest, "--claude-cli-path");
        const out = await runOnSiteSetupWizard(rootDir, {
          llmProvider: "CLAUDE_CODE",
          claudeCliPath,
          claudeModel,
          maxClaudeCallsPerDay,
          runClaudeSelfTest: false,
          preserveExistingConfig: true
        });
        console.log(JSON.stringify({ status: "SETUP_READY", nonInteractive: true, ...out }, null, 2));
        return;
      }

      if (tgFlag === undefined && process.stdin.isTTY) {
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
        try {
          if (!rawProviderFlag && !nineRouterBaseUrl) {
            const provAns = (
              await rl.question(
                "Chọn nhà cung cấp AI: [1] (Khuyến nghị) Claude Code gói Max — trực tiếp không cần 9Router | [2] 9Router cục bộ (1/2 - mặc định 1): "
              )
            ).trim();
            if (provAns === "2") {
              llmProvider = "NINEROUTER";
              const urlAns = (
                await rl.question("Nhập 9Router Base URL (mặc định http://localhost:20128/v1): ")
              ).trim();
              nineRouterBaseUrl = urlAns || "http://localhost:20128/v1";
            }
          }
          const ans = (
            await rl.question(
              "Nhận cảnh báo & điều khiển từ xa qua Telegram Bot? [1] (Khuyến nghị) Chưa bật, dùng Web Office cục bộ | [2] Bật Telegram Bot (1/2 hoặc y/N - mặc định Không): "
            )
          )
            .trim()
            .toLowerCase();
          enableTelegram = ans === "2" || ans === "y" || ans === "yes" || ans === "co";
          if (enableTelegram) {
            telegramBotToken = (await rl.question("Nhập TELEGRAM_BOT_TOKEN: ")).trim();
            telegramOwnerChatId = (await rl.question("Nhập TELEGRAM_OWNER_CHAT_ID: ")).trim();
          }

          // Ask per-brand Autonomy permissions if an active brand already exists
          let activeSlugForSetup: string | null = null;
          try {
            activeSlugForSetup = await getActiveBrand(rootDir);
          } catch {
            activeSlugForSetup = null;
          }

          if (activeSlugForSetup) {
            const { brandRoot } = getBrandPaths(rootDir, activeSlugForSetup);
            console.log(`\n--- Thiết lập Quyền Tự Động cho thương hiệu "${activeSlugForSetup}" ---`);
            const pubChoice = (
              await rl.question(
                "Câu 1 — Quyền Tự đăng bài Fanpage:\n" +
                  "  [1] (Khuyến nghị) Không tự đăng — Bài nằm trong hàng nháp, bạn bấm duyệt 1 chạm mới đăng\n" +
                  "  [2] Cho phép tự đăng — Bài qua đủ cổng máy (lint, giá khớp SSOT, reviewer >= 8/10, 0 cờ) sẽ tự đăng ngay không cần chờ 10 bài\n" +
                  "Chọn (1/2 - mặc định 1): "
              )
            ).trim();
            const autoPublishEnabled = pubChoice === "2";
            let maxPostsPerDay = 3;
            if (autoPublishEnabled) {
              const mp = Number(
                (await rl.question("Số bài tối đa tự đăng mỗi ngày (1–10, mặc định 3): ")).trim() || "3"
              );
              maxPostsPerDay = Math.min(10, Math.max(1, Math.floor(mp || 3)));
            }

            const adsChoice = (
              await rl.question(
                "Câu 2 — Quyền Tự chạy Quảng cáo Meta Ads:\n" +
                  "  [1] (Khuyến nghị) Không tự chạy Ads — Chiến dịch tạo ở trạng thái PAUSED (0đ), bạn tự bật tay\n" +
                  "  [2] Cho phép tự chạy Ads — LƯU Ý THẲNG: agent sẽ bật chiến dịch ACTIVE và tiêu tiền thật tới mức trần bạn nhập bên dưới\n" +
                  "Chọn (1/2 - mặc định 1): "
              )
            ).trim();
            const autoAdsEnabled = adsChoice === "2";
            let dailyCapVnd: number | undefined;
            let totalCapVnd: number | undefined;
            let startDate: string | undefined;
            let endDate: string | undefined;

            if (autoAdsEnabled) {
              dailyCapVnd = Number(
                (await rl.question("BẮT BUỘC — Trần chi tiêu mỗi ngày (VND, VD 300000): "))
                  .replace(/[.,_]/g, "")
                  .trim()
              );
              totalCapVnd = Number(
                (await rl.question("BẮT BUỘC — Trần chi tiêu cả đợt (VND, VD 2100000): "))
                  .replace(/[.,_]/g, "")
                  .trim()
              );
              const todayYmd = new Date().toISOString().slice(0, 10);
              startDate =
                (await rl.question(`Ngày bắt đầu (YYYY-MM-DD, mặc định ${todayYmd}): `)).trim() ||
                todayYmd;
              endDate = (
                await rl.question("BẮT BUỘC — Ngày kết thúc đợt chạy (YYYY-MM-DD): ")
              ).trim();
            }

            await updateAutonomyByOwner(
              brandRoot,
              "SETUP",
              {
                autoPublish: { enabled: autoPublishEnabled, maxPostsPerDay },
                autoAds: {
                  enabled: autoAdsEnabled,
                  ...(autoAdsEnabled ? { dailyCapVnd, totalCapVnd, startDate, endDate } : {})
                }
              },
              "Thiết lập quyền tự động từ CLI Setup Wizard"
            );
          }
        } finally {
          rl.close();
        }
      }

      const claudeCliPath = getFlag(rest, "--claude-cli-path");
      const out = await runOnSiteSetupWizard(rootDir, {
        llmProvider,
        claudeCliPath,
        claudeModel,
        maxClaudeCallsPerDay,
        enableTelegram,
        telegramBotToken,
        telegramOwnerChatId,
        nineRouterBaseUrl: llmProvider === "NINEROUTER" ? nineRouterBaseUrl : undefined
      });
      console.log(JSON.stringify({ status: "SETUP_READY", ...out }, null, 2));
      return;
    }

    case "autopilot": {
      const isDaemon = rest.includes("--daemon");
      const pageUrl = getFlag(rest, "--page-url");
      const intervalMin = Number(getFlag(rest, "--interval-min") ?? "60");
      if (isDaemon) {
        console.log(
          JSON.stringify({
            status: "AUTOPILOT_DAEMON_STARTED",
            intervalMinutes: intervalMin
          })
        );
        await startAutopilotDaemon(rootDir, Math.max(1, intervalMin) * 60_000);
      } else {
        const summary = await runAutopilotCycleOnce(rootDir, { targetPageUrl: pageUrl });
        console.log(JSON.stringify(summary, null, 2));
      }
      return;
    }

    case "guard": {
      const runOnce = rest.includes("--once");
      const intervalSec = Math.max(10, Number(getFlag(rest, "--interval-sec") ?? "120"));
      if (runOnce) {
        const summary = await runLightweightGuardOnce(rootDir);
        console.log(JSON.stringify(summary, null, 2));
        return;
      }
      console.log(
        JSON.stringify(
          {
            status: "LIGHTWEIGHT_GUARD_STARTED",
            intervalSeconds: intervalSec,
            note: "Trực gác Telegram (/dung, /batdang, /batads) & trần Meta Ads mỗi 2 phút — KHÔNG gọi Claude."
          },
          null,
          2
        )
      );
      await startLightweightGuardDaemon(rootDir, intervalSec * 1000);
      return;
    }

    case "notify-vp-chay-error": {
      const targetRoot = getFlag(rest, "--root") ? path.resolve(getFlag(rest, "--root")!) : rootDir;
      const exitCode = Number(getFlag(rest, "--exit-code") ?? "1");
      const logPath = getFlag(rest, "--log-path") ?? "workspace/logs/";
      const retryAfter = getFlag(rest, "--retry-after") ?? null;
      const res = await notifyVpChayFailureIfTelegramConfigured(targetRoot, {
        exitCode,
        logPath,
        retryAfter
      });
      console.log(JSON.stringify(res));
      return;
    }

    case "classify-vp-chay-output": {
      const rawExit = Number(getFlag(rest, "--raw-exit") ?? "1");
      const stdoutFile = getFlag(rest, "--stdout-file");
      const stderrFile = getFlag(rest, "--stderr-file");
      const startedAtFlag = getFlag(rest, "--started-at");
      const stdout = stdoutFile
        ? await fs.readFile(path.resolve(stdoutFile), "utf8").catch(() => "")
        : "";
      const stderr = stderrFile
        ? await fs.readFile(path.resolve(stderrFile), "utf8").catch(() => "")
        : "";
      const refNow =
        startedAtFlag && Number.isFinite(Date.parse(startedAtFlag))
          ? new Date(startedAtFlag)
          : new Date();
      const classified = classifyVpChayRunOutcome({
        rawExitCode: rawExit,
        stdout,
        stderr,
        referenceNow: refNow
      });
      console.log(JSON.stringify(classified));
      return;
    }

    case "inbox": {
      const active = await getActiveBrand(rootDir);
      const { brandRoot } = getBrandPaths(rootDir, active);
      const sub = rest[0] ?? "list";
      if (sub === "approve" || sub === "reject") {
        const escId = rest[1];
        if (!escId) throw new Error("Usage: npm run vp -- inbox approve|reject <escalation-id>");
        const resolved = await resolveOwnerEscalation(
          brandRoot,
          escId,
          sub === "approve" ? "APPROVED" : "REJECTED",
          rest.slice(2).join(" ") || undefined
        );
        console.log(JSON.stringify(resolved, null, 2));
        return;
      }
      if (sub === "command") {
        const cmdText = rest.slice(1).join(" ");
        if (!cmdText) throw new Error("Usage: npm run vp -- inbox command \"<yêu cầu mới>\"");
        const queued = await enqueueRemoteOwnerCommand(brandRoot, cmdText, "CLI");
        console.log(JSON.stringify(queued, null, 2));
        return;
      }
      const inbox = await readOwnerInbox(brandRoot);
      console.log(JSON.stringify({ activeBrand: active, ...inbox }, null, 2));
      return;
    }

    case "office": {
      const port = Number(getFlag(rest, "--port") ?? "4173");
      const shouldOpen = rest.includes("--open");
      const running = await startOfficeServer({ rootDir, port });
      console.log(
        JSON.stringify(
          {
            status: "AI_GLASS_OFFICE_READY",
            url: running.baseUrl,
            note: "Nhấn Ctrl+C để dừng máy chủ Văn Phòng AI 3D."
          },
          null,
          2
        )
      );
      if (shouldOpen) {
        openUrlInDefaultBrowser(running.baseUrl);
      }
      await new Promise<void>(() => {
        // Keep process alive until SIGINT/SIGTERM
      });
      return;
    }

    case "models": {
      const sub = (rest[0] ?? "show").trim().toLowerCase();
      if (sub === "show") {
        const [runtimeState, usageLast7Days] = await Promise.all([
          readAgentRuntime(rootDir),
          summarizeUsageLast7Days(rootDir)
        ]);
        console.log(JSON.stringify({ ...runtimeState, usageLast7Days }, null, 2));
        return;
      }
      if (sub === "set") {
        const roleId = rest[1];
        const spec = rest[2];
        if (!roleId || !spec || !spec.includes(":")) {
          throw new Error(
            "Usage: npm run vp -- models set <role> <CLAUDE_CODE|CODEX>:<model> [--fallback <model|none>]"
          );
        }
        const colonIdx = spec.indexOf(":");
        const rawProv = spec.slice(0, colonIdx).trim().toUpperCase();
        const model = spec.slice(colonIdx + 1).trim();
        const provider: AgentProviderKind =
          rawProv === "CODEX"
            ? "CODEX"
            : rawProv === "CLAUDE_CODE" || rawProv === "CLAUDE"
              ? "CLAUDE_CODE"
              : (rawProv as AgentProviderKind);
        if (provider !== "CLAUDE_CODE" && provider !== "CODEX") {
          throw new Error(`Provider '${rawProv}' không hợp lệ. Chỉ nhận CLAUDE_CODE hoặc CODEX.`);
        }
        const fbFlag = getFlag(rest, "--fallback");
        const fallbackModel =
          fbFlag === undefined ? undefined : fbFlag.toLowerCase() === "none" ? null : fbFlag;
        const updated = await updateRoleModel(
          rootDir,
          roleId,
          { provider, model, fallbackModel },
          "OWNER_CLI"
        );
        console.log(JSON.stringify({ status: "OK", updatedBy: "OWNER_CLI", config: updated }, null, 2));
        return;
      }
      if (sub === "preset") {
        const preset = rest[1];
        if (!preset) {
          throw new Error("Usage: npm run vp -- models preset <tiet-kiem|can-bang|chat-luong>");
        }
        const updated = await applyAgentRuntimePreset(rootDir, preset, "OWNER_CLI");
        console.log(
          JSON.stringify({ status: "OK", preset, updatedBy: "OWNER_CLI", config: updated }, null, 2)
        );
        return;
      }
      if (sub === "compare") {
        const role = getFlag(rest, "--role") ?? "reviewer";
        const sampleCount = Number(getFlag(rest, "--mau") ?? "3");
        const claudeModel = getFlag(rest, "--claude-model");
        const codexModel = getFlag(rest, "--codex-model");
        const report = await compareReviewerModels(rootDir, {
          role,
          sampleCount,
          claudeModel,
          codexModel
        });
        console.log(JSON.stringify(report, null, 2));
        return;
      }
      throw new Error(
        "Usage: npm run vp -- models [show | set <role> <provider>:<model> | preset <tiet-kiem|can-bang|chat-luong> | compare --role reviewer --mau <n>]"
      );
    }

    case "agents": {
      const sub = (rest[0] ?? "render").trim().toLowerCase();
      if (sub === "render") {
        const targetRoot = getFlag(rest, "--root") ? path.resolve(getFlag(rest, "--root")!) : rootDir;
        const claudeCliPath = getFlag(rest, "--claude-cli-path");
        const rendered = await renderClaudeLaunch(targetRoot, { claudeCliPath });
        console.log(JSON.stringify(rendered, null, 2));
        return;
      }
      if (sub === "skills") {
        const targetRoot = getFlag(rest, "--root") ? path.resolve(getFlag(rest, "--root")!) : rootDir;
        const userClaudeDirFlag = getFlag(rest, "--user-claude-dir");
        const userClaudeDir = userClaudeDirFlag ? path.resolve(userClaudeDirFlag) : undefined;
        const skillSub = (rest[1] ?? "list").trim().toLowerCase();
        if (skillSub === "list") {
          const inspection = await inspectAttachedRoleSkills(targetRoot, {
            ...(userClaudeDir ? { userClaudeDir } : {})
          });
          console.log(
            JSON.stringify(
              {
                ...inspection,
                permissionNote: "Gắn skill không cấp thêm quyền cho agent"
              },
              null,
              2
            )
          );
          return;
        }
        if (skillSub === "add" || skillSub === "remove" || skillSub === "confirm") {
          const roleId = rest[2]?.trim();
          const skillId = rest[3]?.trim();
          if (!roleId || !skillId) {
            throw new Error(
              `Usage: npm run vp -- agents skills ${skillSub} <mã vai> <id skill>`
            );
          }
          const actionUpper = skillSub.toUpperCase() as "ADD" | "REMOVE" | "CONFIRM";
          const updated = await updateRoleSkills(targetRoot, roleId, [skillId], "OWNER_CLI", {
            action: actionUpper,
            targetSkillId: skillId,
            ...(userClaudeDir ? { userClaudeDir } : {})
          });
          const isThirdParty = skillId.startsWith("user:") || skillId.startsWith("plugin:");
          console.log(
            JSON.stringify(
              {
                status: "OK",
                action: actionUpper,
                updatedBy: "OWNER_CLI",
                roleId,
                skillId,
                permissionNote: "Gắn skill không cấp thêm quyền cho agent",
                ...(actionUpper === "ADD" && isThirdParty
                  ? { thirdPartyWarning: "Chỉ gắn skill bạn tin (nguồn ngoài kho nội bộ)." }
                  : {}),
                config: updated
              },
              null,
              2
            )
          );
          return;
        }
        throw new Error(
          "Usage: npm run vp -- agents skills [list | add <mã vai> <id skill> | remove <mã vai> <id skill> | confirm <mã vai> <id skill>]"
        );
      }
      throw new Error(
        "Usage: npm run vp -- agents [render [--root <dir>] [--claude-cli-path <exe>] | skills <list|add|remove|confirm>]"
      );
    }

    case "usage": {
      const sub = (rest[0] ?? "").trim().toLowerCase();
      if (sub === "record-vp-chay") {
        const targetRoot = getFlag(rest, "--root") ? path.resolve(getFlag(rest, "--root")!) : rootDir;
        const exitCode = Number(getFlag(rest, "--exit-code") ?? "0");
        const durationMs = Number(getFlag(rest, "--duration-ms") ?? "0");
        const outputFile = getFlag(rest, "--output-file");
        const model = getFlag(rest, "--model");
        const rawStdout = outputFile
          ? await fs.readFile(path.resolve(outputFile), "utf8").catch(() => "")
          : "";
        const ledgerPath = await recordVpChayUsageRun(targetRoot, {
          rawStdout,
          exitCode,
          durationMs,
          orchestratorModel: model
        });
        console.log(JSON.stringify({ status: "OK", ledgerPath }));
        return;
      }
      throw new Error("Usage: npm run vp -- usage record-vp-chay --root <dir> --exit-code <n> --duration-ms <n> --output-file <path>");
    }

    case "viewer": {
      const sub = rest[0] ?? "status";
      if (sub === "start") {
        const portFlag = getFlag(rest.slice(1), "--port");
        const port = portFlag ? Number(portFlag) : undefined;
        const running = await startViewerServer({ rootDir, ...(port ? { port } : {}) });
        console.log(
          JSON.stringify(
            {
              status: "VIEWER_SERVER_READY",
              url: running.baseUrl,
              authMode: running.authMode,
              note: "Nhấn Ctrl+C để dừng máy chủ Trang Xem (Chỉ Đọc)."
            },
            null,
            2
          )
        );
        await new Promise<void>(() => {
          // Keep process alive until SIGINT/SIGTERM
        });
        return;
      }

      if (sub === "add-user") {
        const extraArgs = rest.slice(1);
        const hasPasswordFlag = extraArgs.some(
          (a) => a === "-p" || a === "--password" || a.startsWith("--password=") || a.startsWith("-p=")
        );
        if (hasPasswordFlag || extraArgs.length > 1) {
          throw new Error(
            "PASSWORD_CLI_ARG_FORBIDDEN: Không nhận mật khẩu qua tham số dòng lệnh. Chỉ dùng: npm run vp -- viewer add-user <ten-tai-khoan>"
          );
        }
        const username = extraArgs[0];
        if (!username) {
          throw new Error("Usage: npm run vp -- viewer add-user <ten-tai-khoan>");
        }
        const pw1 = await promptHiddenTerminalPassword(`Nhập mật khẩu cho "${username}": `);
        const pw2 = await promptHiddenTerminalPassword("Nhập lại mật khẩu để xác nhận: ");
        if (pw1 !== pw2) {
          throw new Error("PASSWORD_MISMATCH: Hai lần nhập mật khẩu không khớp.");
        }
        const created = await addViewerUser(rootDir, username, pw1);
        console.log(
          JSON.stringify(
            {
              status: "VIEWER_USER_ADDED",
              username: created.username,
              totalUsers: created.totalUsers
            },
            null,
            2
          )
        );
        return;
      }

      if (sub === "remove-user") {
        const username = rest[1];
        if (!username) {
          throw new Error("Usage: npm run vp -- viewer remove-user <ten-tai-khoan>");
        }
        const removed = await removeViewerUser(rootDir, username);
        console.log(JSON.stringify({ status: "VIEWER_USER_REMOVED", username, ...removed }, null, 2));
        return;
      }

      if (sub === "status") {
        const [{ exists, config }, users] = await Promise.all([
          readViewerConfig(rootDir),
          listViewerUsers(rootDir)
        ]);
        console.log(
          JSON.stringify(
            {
              configExists: exists,
              enabled: config.enabled,
              authMode: config.authMode,
              host: config.host,
              port: config.port,
              tunnelMode: config.tunnelMode,
              cloudflareAccessConfigured: Boolean(
                config.cloudflareAccess?.teamDomain && config.cloudflareAccess?.aud
              ),
              userCount: users.length,
              users
            },
            null,
            2
          )
        );
        return;
      }

      throw new Error(
        "Usage: npm run vp -- viewer [start [--port 4186] | add-user <name> | remove-user <name> | status]"
      );
    }

    default:
      console.log(
        [
          "VanPhongAI CLI (vp) — Commands:",
          "  npm start                               (Mở ngay Văn Phòng Kính AI 3D trên trình duyệt)",
          "  npm run vp -- office [--port 4173] [--open]",
          "  npm run vp -- viewer [start [--port 4186] | add-user <name> | remove-user <name> | status]",
          "  npm run vp -- init-brand <slug>",
          "  npm run vp -- switch <slug>",
          "  npm run vp -- recon [--url https://...]",
          "  npm run vp -- compile [--cogs 0.3] [--cod-return 0.15] [--replenish-days 30]",
          "  npm run vp -- lint-copy \"<text>\"",
          "  npm run vp -- diagnose-ads --csv <meta-ads.csv> [--tcpl 100000]",
          "  npm run vp -- gatekeeper",
          "  npm run vp -- doctor [--skip-claude]",
          "  npm run vp -- claude-selftest [--claude-cli-path <path-to-claude.exe>]",
          "  npm run vp -- guard [--once] [--interval-sec 120]",
          "  npm run vp -- setup [--khong-hoi] [--telegram true|false] [--claude-cli-path <path>] [--9router-url http://localhost:20128/v1]",
          "  npm run vp -- autopilot [--daemon --interval-min 60] [--page-url https://...]",
          "  npm run vp -- inbox [list | approve <id> | reject <id> | command \"<text>\"]",
          "  npm run vp -- models [show | set <role> <provider>:<model> | preset <tiet-kiem|can-bang|chat-luong> | compare --role reviewer --mau <n>]",
          "  npm run vp -- agents render [--root <dir>]",
          "  npm run vp -- agents skills [list | add <vai> <id> | remove <vai> <id> | confirm <vai> <id>]"
        ].join("\n")
      );
  }
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]).endsWith(path.join("cli", "index.ts"));
if (isMain) {
  runCli(process.argv.slice(2)).catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}

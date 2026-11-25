import fs from "node:fs/promises";
import path from "node:path";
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

    case "setup": {
      const out = await runOnSiteSetupWizard(rootDir);
      console.log(JSON.stringify({ status: "SETUP_READY", ...out }, null, 2));
      return;
    }

    default:
      console.log(
        [
          "VanPhongAI CLI (vp) — Commands:",
          "  npm run vp -- init-brand <slug>",
          "  npm run vp -- switch <slug>",
          "  npm run vp -- recon [--url https://...]",
          "  npm run vp -- compile [--cogs 0.3] [--cod-return 0.15] [--replenish-days 30]",
          "  npm run vp -- lint-copy \"<text>\"",
          "  npm run vp -- diagnose-ads --csv <meta-ads.csv> [--tcpl 100000]",
          "  npm run vp -- gatekeeper",
          "  npm run vp -- setup"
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

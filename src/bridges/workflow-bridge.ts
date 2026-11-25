import fs from "node:fs/promises";
import path from "node:path";
import { stringify } from "csv-stringify/sync";
import { BrandContextSchema } from "../schemas/brand-context.schema.js";
import {
  StoryboardBatchSchema,
  type StoryboardBatch
} from "../schemas/workflow-and-chat.schema.js";
import {
  lintMarketingCopy,
  lintVideoSceneNoDuplication
} from "../engines/compliance-gates.js";

export interface WorkflowExportResult {
  jsonPath: string;
  csvPath: string;
  exportedItemCount: number;
  totalHookVideoCombinations: number;
}

export async function exportWorkflowBatch(
  brandRoot: string,
  rawBatch: StoryboardBatch,
  opts?: { mode?: "file" | "api"; apiEndpoint?: string; apiKey?: string }
): Promise<WorkflowExportResult> {
  const contextPath = path.join(brandRoot, "dist", "brand_context.json");
  const brandContext = BrandContextSchema.parse(
    JSON.parse(await fs.readFile(contextPath, "utf8"))
  );

  const batch = StoryboardBatchSchema.parse({
    ...rawBatch,
    brandVisualOverlay: {
      primaryHex: brandContext.voiceAndVisuals.hexColors.primary,
      accentHex: brandContext.voiceAndVisuals.hexColors.accent,
      ttsVoicePreset: brandContext.voiceAndVisuals.ttsVoicePreset,
      logoAssetPath: brandContext.voiceAndVisuals.logoAssetPath
    }
  });

  const lintCtx = {
    complianceLevel: brandContext.complianceLevel,
    brandBannedWords: brandContext.voiceAndVisuals.bannedWords,
    approvedLegalExceptions: brandContext.voiceAndVisuals.approvedLegalExceptions,
    approvedProofSnippets: brandContext.approvedProofSnippets
  };

  for (const item of batch.items) {
    for (const hv of item.hookVariants) {
      const hookSceneCheck = lintVideoSceneNoDuplication({
        sceneIndex: 0,
        durationSec: 3,
        visualAction: hv.visualOpen,
        ttsLine: hv.ttsOpen,
        onscreenText: hv.onscreenOpen,
        assetHint: ""
      });
      if (!hookSceneCheck.passed) {
        throw new Error(
          `[3_CHANNEL_DUPLICATION] Script ${item.scriptId} hook ${hv.variantId} repeats >60% words across visual/TTS/onscreen.`
        );
      }

      const hookLint = lintMarketingCopy(`${hv.ttsOpen}\n${hv.onscreenOpen}`, lintCtx);
      if (!hookLint.passed) {
        const codes = hookLint.floorViolations.map((v) => v.code).join(", ");
        throw new Error(`Script ${item.scriptId} hook ${hv.variantId} blocked by gates: ${codes}`);
      }
    }

    for (const scene of item.bodyScenes) {
      const bodyLint = lintMarketingCopy(`${scene.ttsLine}\n${scene.onscreenText}`, lintCtx);
      if (!bodyLint.passed) {
        const codes = bodyLint.floorViolations.map((v) => v.code).join(", ");
        throw new Error(
          `Script ${item.scriptId} scene ${scene.sceneIndex} blocked by gates: ${codes}`
        );
      }
    }

    const ctaLint = lintMarketingCopy(`${item.ctaText}\n${item.firstCommentFaq}`, lintCtx);
    if (!ctaLint.passed) {
      const codes = ctaLint.floorViolations.map((v) => v.code).join(", ");
      throw new Error(`Script ${item.scriptId} CTA/FAQ blocked by gates: ${codes}`);
    }
  }

  const outDir = path.join(brandRoot, "dist", "workflow-batches");
  await fs.mkdir(outDir, { recursive: true });

  const safeBatchId = batch.batchId.replace(/[^a-zA-Z0-9_-]/g, "-");
  const jsonPath = path.join(outDir, `${safeBatchId}.json`);
  const csvPath = path.join(outDir, `${safeBatchId}.csv`);

  await fs.writeFile(jsonPath, JSON.stringify(batch, null, 2), "utf8");

  const csvRows: Array<Record<string, string | number>> = [];
  for (const item of batch.items) {
    const bodyTtsJoined = item.bodyScenes.map((s) => s.ttsLine).join(" | ");
    const bodyVisualJoined = item.bodyScenes.map((s) => s.visualAction).join(" | ");
    const bodySubJoined = item.bodyScenes.map((s) => s.onscreenText).join(" | ");

    for (const hv of item.hookVariants) {
      csvRows.push({
        batch_id: batch.batchId,
        script_id: item.scriptId,
        ad_matrix_cell: item.cellId,
        funnel_stage: item.funnelStage,
        persuasion_model: item.persuasionModel,
        hook_variant_id: hv.variantId,
        hook_tactic: hv.tactic,
        hook_0_3s_visual: hv.visualOpen,
        hook_0_3s_tts: hv.ttsOpen,
        hook_0_3s_sub: hv.onscreenOpen,
        body_visual_scenes: bodyVisualJoined,
        body_tts_script: bodyTtsJoined,
        body_onscreen_sub: bodySubJoined,
        cta_closing: item.ctaText,
        first_comment_faq: item.firstCommentFaq,
        brand_primary_hex: batch.brandVisualOverlay?.primaryHex ?? "",
        tts_voice_preset: batch.brandVisualOverlay?.ttsVoicePreset ?? ""
      });
    }
  }

  const csvBody = stringify(csvRows, { header: true });
  // Prepend UTF-8 BOM (\uFEFF) so Microsoft Excel renders Vietnamese accents properly
  await fs.writeFile(csvPath, `\uFEFF${csvBody}`, "utf8");

  if (opts?.mode === "api" && opts.apiEndpoint) {
    const res = await fetch(opts.apiEndpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(opts.apiKey ? { Authorization: `Bearer ${opts.apiKey}` } : {})
      },
      body: JSON.stringify(batch)
    });
    if (!res.ok) {
      throw new Error(`ALL1 WorkFlow API push failed with HTTP ${res.status}`);
    }
  }

  return {
    jsonPath,
    csvPath,
    exportedItemCount: batch.items.length,
    totalHookVideoCombinations: csvRows.length
  };
}

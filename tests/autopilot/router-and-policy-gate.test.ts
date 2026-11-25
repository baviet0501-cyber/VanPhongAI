import { describe, it, expect, beforeEach, afterEach } from "vitest";
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { z } from "zod";
import { initBrandVault } from "../../src/brain/vault.js";
import { runBrandAutoRecon } from "../../src/onboarding/auto-recon.js";
import { compileBrandBrain } from "../../src/onboarding/brand-compiler.js";
import { NineRouterClient } from "../../src/autopilot/llm-9router-client.js";
import { evaluateAutopilotPublishGate } from "../../src/autopilot/autopilot-gate.js";
import { readOwnerInbox } from "../../src/autopilot/owner-inbox.js";

describe("9Router OpenAI-Compatible Client & 3-Layer Autopilot Policy Gate", () => {
  let tempRoot: string;
  let brandRoot: string;
  let routerServer: http.Server;
  let routerBaseUrl: string;
  let routerCallCount = 0;

  beforeEach(async () => {
    routerCallCount = 0;
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-p2-router-"));
    const paths = await initBrandVault(tempRoot, "serum-acne");
    brandRoot = paths.brandRoot;

    await fs.writeFile(
      path.join(paths.inputDir, "brief.md"),
      "# Thương hiệu: DermaCalm\nNgành: Mỹ phẩm serum dầu mụn\n- SKU: SRM-30 | Tên: Serum 30ml | Giá bán: 290000\n",
      "utf8"
    );
    const audit = await runBrandAutoRecon(brandRoot);
    await compileBrandBrain(brandRoot, audit, { brandSlug: "serum-acne" });

    routerServer = http.createServer(async (req, res) => {
      for await (const _ of req) {
        // drain body
      }
      routerCallCount++;
      res.setHeader("Content-Type", "application/json");

      if (routerCallCount === 1) {
        // First response wraps JSON in markdown fence AND omits required score10 field -> triggers self-repair!
        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: '```json\n{"headline": "Tối giản chu trình 14 đêm"}\n```'
                }
              }
            ]
          })
        );
        return;
      }

      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                content: '```json\n{"headline": "Tối giản chu trình 14 đêm", "score10": 8.6}\n```'
              }
            }
          ]
        })
      );
    });

    await new Promise<void>((resolve) => routerServer.listen(0, "127.0.0.1", () => resolve()));
    const addr = routerServer.address();
    const port = typeof addr === "object" && addr ? addr.port : 20128;
    routerBaseUrl = `http://127.0.0.1:${port}/v1`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => routerServer.close(() => resolve()));
    await fs.rm(tempRoot, { recursive: true, force: true });
  });

  it("extracts fenced JSON and self-repairs schema validation failures via 9Router", async () => {
    const client = new NineRouterClient({
      baseUrl: routerBaseUrl,
      apiKey: "9r-key",
      model: "claude-sonnet-4-5"
    });

    const OutputSchema = z.object({
      headline: z.string(),
      score10: z.number().min(0).max(10)
    });

    const out = await client.completeStructured({
      systemInstruction: "Bạn là Tổng Biên Tập Content.",
      userPrompt: "Viết tiêu đề cho serum da dầu.",
      outputSchema: OutputSchema
    });

    expect(routerCallCount).toBe(2);
    expect(out.headline).toBe("Tối giản chu trình 14 đêm");
    expect(out.score10).toBe(8.6);
  });

  it("auto-approves clean >=8/10 posts hands-free, and escalates failed gates or SSOT mismatches to Owner Inbox", async () => {
    // 1. Clean post + Brain Lint clean + score 8.5 -> autoApproved = true (0 human friction!)
    const okVerdict = await evaluateAutopilotPublishGate(brandRoot, {
      cellId: "MA-H1-A",
      content: "Tối giản 2 bước buổi tối giúp dịu vùng chữ T sau 14 ngày.",
      firstCommentFaq: "1. Không cồn khô. 2. Đổi trả trong 7 ngày.",
      crossReviewScore: 8.5
    });
    expect(okVerdict.autoApproved).toBe(true);
    expect(okVerdict.receipt).not.toBeNull();

    // 2. Low review score (7.1 < 8.0) -> blocked & escalated to owner-inbox
    const lowScoreVerdict = await evaluateAutopilotPublishGate(brandRoot, {
      cellId: "MA-H2-B",
      content: "Bài viết điểm thấp cần chủ xem lại.",
      firstCommentFaq: "FAQ chuẩn",
      crossReviewScore: 7.1
    });
    expect(lowScoreVerdict.autoApproved).toBe(false);

    // 3. Corrupt SSOT price -> Brain Lint fails -> escalates SSOT_PRICE_OR_POLICY_CHANGE!
    await fs.writeFile(
      path.join(brandRoot, "ssot", "02-products-pricing-margins.md"),
      "# Bảng giá\n- SKU: `SRM-30` | Giá bán: `999000` VND\n",
      "utf8"
    );
    const ssotMismatchVerdict = await evaluateAutopilotPublishGate(brandRoot, {
      cellId: "MA-H3-A",
      content: "Nội dung sạch nhưng SSOT đang lệch giá.",
      firstCommentFaq: "FAQ chuẩn",
      crossReviewScore: 9.0
    });
    expect(ssotMismatchVerdict.autoApproved).toBe(false);

    const inbox = await readOwnerInbox(brandRoot);
    expect(inbox.escalations.some((e) => e.type === "QUALITY_GATE_FAILED_TWICE")).toBe(true);
    expect(inbox.escalations.some((e) => e.type === "SSOT_PRICE_OR_POLICY_CHANGE")).toBe(true);
  });
});

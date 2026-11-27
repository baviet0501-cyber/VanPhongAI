import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createVanPhongMcpServer } from "../src/mcp/server.js";
import {
  ZOD_TOOL_INPUT_SCHEMAS,
  formatMcpZodErrorVi,
  zodToToolInputSchema
} from "../src/mcp/tool-input-schemas.js";
import { initBrandVault, setActiveBrand } from "../src/brain/vault.js";
import { runBrandAutoRecon } from "../src/onboarding/auto-recon.js";
import { compileBrandBrain } from "../src/onboarding/brand-compiler.js";

function findBareObjectArrayItems(node: unknown, pathTrace = "$"): string[] {
  const bare: string[] = [];
  if (!node || typeof node !== "object") return bare;
  const rec = node as Record<string, unknown>;
  if (rec.type === "array" && rec.items && typeof rec.items === "object" && !Array.isArray(rec.items)) {
    const itemsObj = rec.items as Record<string, unknown>;
    if (
      itemsObj.type === "object" &&
      (!itemsObj.properties || Object.keys(itemsObj.properties as object).length === 0)
    ) {
      bare.push(pathTrace);
    }
  }
  for (const [k, v] of Object.entries(rec)) {
    if (v && typeof v === "object") {
      bare.push(...findBareObjectArrayItems(v, `${pathTrace}.${k}`));
    }
  }
  return bare;
}

describe("Package 1 — MCP Tool inputSchema Generated from Zod & Concise Vietnamese Validation Errors", () => {
  let tmpRoot = "";

  beforeEach(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-pkg1-mcp-"));
    const paths = await initBrandVault(tmpRoot, "pkg1-brand");
    await setActiveBrand(tmpRoot, "pkg1-brand");
    await fs.writeFile(
      path.join(paths.inputDir, "brief.md"),
      "# Brand Pkg1\n- USP: Rõ ràng minh bạch\n- SKU: SP-01 | Tên: Gói Cơ Bản | Giá bán: 199000\n",
      "utf8"
    );
    const audit = await runBrandAutoRecon(paths.brandRoot);
    await compileBrandBrain(paths.brandRoot, audit, { brandSlug: "pkg1-brand" });
  });

  afterEach(async () => {
    if (tmpRoot) {
      await fs.rm(tmpRoot, { recursive: true, force: true }).catch(() => undefined);
    }
  });

  it("1. verifies every Zod-backed and *_submit tool in ListTools matches zodToToolInputSchema with exact non-default required fields and zero bare items:{type:'object'}", async () => {
    const mcpServer = createVanPhongMcpServer(tmpRoot);
    const client = new Client({ name: "pkg1-list-test", version: "1.0.0" });
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await Promise.all([mcpServer.connect(st), client.connect(ct)]);

    try {
      const { tools } = await client.listTools();
      const toolsByName = new Map(tools.map((t) => [t.name, t]));

      // Every *_submit / *submit* tool in the server MUST be registered in ZOD_TOOL_INPUT_SCHEMAS
      const submitTools = tools.filter((t) => t.name.includes("submit"));
      expect(submitTools.length).toBeGreaterThanOrEqual(7);
      for (const stTool of submitTools) {
        expect(ZOD_TOOL_INPUT_SCHEMAS[stTool.name]).toBeDefined();
      }

      // Every mapped Zod tool MUST expose the exact generated draft-07 input schema without $schema
      for (const [toolName, zodSchema] of Object.entries(ZOD_TOOL_INPUT_SCHEMAS)) {
        const listed = toolsByName.get(toolName);
        expect(listed, `Tool ${toolName} must exist in ListTools`).toBeDefined();
        const expectedSchema = zodToToolInputSchema(zodSchema);
        expect((expectedSchema as Record<string, unknown>).$schema).toBeUndefined();
        expect(listed!.inputSchema).toEqual(expectedSchema);
      }

      // Zero tools anywhere in ListTools may advertise an opaque `items: { type: "object" }` without properties
      for (const tool of tools) {
        expect(findBareObjectArrayItems(tool.inputSchema, tool.name)).toEqual([]);
      }

      // Spot-check required vs defaulted fields on brand_setup_submit & content_submit_matrix
      const brandSetupSchema = toolsByName.get("brand_setup_submit")!
        .inputSchema as Record<string, any>;
      expect(brandSetupSchema.required).toEqual(
        expect.arrayContaining(["brandName", "uspStatement", "products"])
      );
      expect(brandSetupSchema.required).not.toContain("cogsRatio");
      expect(brandSetupSchema.required).not.toContain("codReturnRate");
      expect(brandSetupSchema.properties.products.items.required).toEqual(
        expect.arrayContaining(["name", "priceVnd"])
      );
      expect(brandSetupSchema.properties.products.items.required).not.toContain("sku");

      const matrixSchema = toolsByName.get("content_submit_matrix")!
        .inputSchema as Record<string, any>;
      expect(matrixSchema.required).toEqual(["items"]);
      const matrixItem = matrixSchema.properties.items.items;
      expect(matrixItem.required).toEqual(
        expect.arrayContaining([
          "cellId",
          "funnelStage",
          "persuasionModel",
          "hookVariants",
          "postCaption",
          "firstCommentFaq",
          "bodyScenes",
          "ctaText"
        ])
      );
      expect(matrixItem.required).not.toContain("totalDurationSec");
      expect(matrixItem.properties.hookVariants.minItems).toBe(5);

      const adsPauseSchema = toolsByName.get("ads_pause")!.inputSchema as Record<string, any>;
      expect(adsPauseSchema.required ?? []).not.toContain("targetType");
    } finally {
      await Promise.all([client.close(), mcpServer.close()]);
    }
  });

  it("2. returns concise Vietnamese field-path errors when Zod rejects MCP inputs instead of raw multi-line ZodError JSON", async () => {
    const mcpServer = createVanPhongMcpServer(tmpRoot);
    const client = new Client({ name: "pkg1-err-test", version: "1.0.0" });
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await Promise.all([mcpServer.connect(st), client.connect(ct)]);

    try {
      // A) content_submit_matrix with <5 hookVariants and invalid cellId
      const badMatrixRes = await client.callTool({
        name: "content_submit_matrix",
        arguments: {
          items: [
            {
              cellId: "WRONG-ID",
              funnelStage: "TOFU",
              persuasionModel: "PAS",
              hookVariants: [],
              postCaption: "Bài đăng thử nghiệm đủ dài hơn mười ký tự.",
              firstCommentFaq: "FAQ chuẩn.",
              bodyScenes: [],
              ctaText: "Nhắn ngay"
            }
          ]
        }
      });
      expect(badMatrixRes.isError).toBe(true);
      const matrixErrText = (badMatrixRes.content as Array<{ text: string }>)[0]!.text;
      expect(matrixErrText).toContain("INVALID_TOOL_INPUT (content_submit_matrix)");
      expect(matrixErrText).toContain("items[0].cellId");
      expect(matrixErrText).toContain("items[0].hookVariants: cần ít nhất 5 phần tử");
      expect(matrixErrText).toContain("items[0].bodyScenes: cần ít nhất 1 phần tử");
      // Must NOT dump raw multi-line JSON array of Zod issues
      expect(matrixErrText.trim().startsWith("[")).toBe(false);
      expect(matrixErrText).not.toContain('"code":');

      // B) brand_setup_submit missing priceVnd inside products[0]
      const badSetupRes = await client.callTool({
        name: "brand_setup_submit",
        arguments: {
          brandName: "Sim Demo",
          uspStatement: "Kết nối tức thì trong 1 phút",
          products: [{ sku: "JP-5GB-30D", name: "eSIM Nhật Bản 5GB 30 ngày" }]
        }
      });
      expect(badSetupRes.isError).toBe(true);
      const setupErrText = (badSetupRes.content as Array<{ text: string }>)[0]!.text;
      expect(setupErrText).toContain("products[0].priceVnd");
      expect(setupErrText).toContain("thiếu trường bắt buộc");
      expect(setupErrText).not.toContain('"code":');

      // Direct unit check on formatMcpZodErrorVi
      const parsed = ZOD_TOOL_INPUT_SCHEMAS.brand_setup_submit!.safeParse({});
      expect(parsed.success).toBe(false);
      if (!parsed.success) {
        const formatted = formatMcpZodErrorVi("brand_setup_submit", parsed.error);
        expect(formatted).toContain("brandName");
        expect(formatted).toContain("uspStatement");
        expect(formatted).toContain("products");
      }
    } finally {
      await Promise.all([client.close(), mcpServer.close()]);
    }
  });
});

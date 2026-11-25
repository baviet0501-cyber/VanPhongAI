import fs from "node:fs/promises";
import path from "node:path";
import { BrandContextSchema } from "../schemas/brand-context.schema.js";
import {
  All1ChatKbBundleSchema,
  type BowtieTouchpoint
} from "../schemas/workflow-and-chat.schema.js";

export interface All1ChatExportPaths {
  pricingSkusJsonPath: string;
  pricingTableMdPath: string;
  objectionPlaybookMdPath: string;
  handoffConfigPath: string;
  bowtieSequencePath: string;
}

export async function exportAll1ChatKnowledgeBase(
  brandRoot: string,
  opts?: { mode?: "file" | "api"; apiEndpoint?: string; apiKey?: string }
): Promise<All1ChatExportPaths> {
  const contextPath = path.join(brandRoot, "dist", "brand_context.json");
  const brandContext = BrandContextSchema.parse(
    JSON.parse(await fs.readFile(contextPath, "utf8"))
  );

  const kbDir = path.join(brandRoot, "dist", "all1-chat-kb");
  await fs.mkdir(kbDir, { recursive: true });

  const pricingSkus = brandContext.products.map((p) => ({
    sku: p.sku,
    name: p.name,
    sellingPriceVnd: p.sellingPriceVnd,
    moqSummary:
      p.moqTiers && p.moqTiers.length > 0
        ? p.moqTiers.map((t) => `>=${t.minQty}: ${t.unitPriceVnd} VND`).join("; ")
        : "Bán lẻ từ 1 sản phẩm"
  }));

  const handoffConfig = {
    debounceMsMin: 3000,
    debounceMsMax: 5000,
    autoHidePhoneCommentsOnFanpage: true,
    angerRedFlagKeywords: [
      "lừa đảo",
      "bóc phốt",
      "khiếu nại",
      "báo công an",
      "quá tệ",
      "đòi lại tiền",
      "chuyển khoản rồi mà chưa thấy"
    ],
    wholesaleMoqEscalationQty: 50,
    handoffSummaryTemplateLines: [
      "1. Khách hàng & Kênh: {{customer_name}} ({{channel}} - SĐT: {{phone_or_unknown}})",
      "2. Nhu cầu & Mã SP: Quan tâm {{sku_list}} - Số lượng/Giá trị: {{qty_or_budget}}",
      "3. Lý do chuyển Sale/Quản lý: {{escalation_reason_and_sentiment}}"
    ] as [string, string, string]
  };

  const replenishDays = brandContext.funnelBlueprint.replenishmentCycleDays;
  const touchpoints: BowtieTouchpoint[] = [
    {
      stepId: "tp-silent-2h",
      bowtieStage: "SILENT_FOLLOWUP_2H",
      triggerHoursAfterEvent: 2,
      allowedChannelsByPlatform: {
        messenger: "MESSENGER_FREE_24H",
        zaloOa: "ZALO_OA_FREE_48H",
        personalZaloRateLimitPerHour: 20
      },
      messageTemplate:
        "Dạ {{customer_pronoun}} ơi, lúc nãy mình đang xem dở mã {{product_name}}, {{customer_pronoun}} còn băn khoăn điểm nào để {{brand_pronoun}} giải đáp rõ hơn ạ?"
    },
    {
      stepId: "tp-silent-20h",
      bowtieStage: "SILENT_FOLLOWUP_20H",
      triggerHoursAfterEvent: 20,
      allowedChannelsByPlatform: {
        messenger: "MESSENGER_FREE_24H",
        zaloOa: "ZALO_OA_FREE_48H",
        personalZaloRateLimitPerHour: 20
      },
      messageTemplate:
        "Dạ {{brand_pronoun}} nhắn nhẹ 1 tin cuối để không làm phiền ạ: nếu {{customer_pronoun}} cần giữ ưu đãi/kiểm tra tồn kho mã {{product_name}} thì nhắn {{brand_pronoun}} nhé!"
    },
    {
      stepId: "tp-post-day0",
      bowtieStage: "ONBOARDING_DAY_0",
      triggerHoursAfterEvent: 0.25,
      allowedChannelsByPlatform: {
        messenger: "MESSENGER_FREE_24H",
        zaloOa: "ZALO_OA_FREE_48H",
        personalZaloRateLimitPerHour: 20
      },
      messageTemplate:
        "Cảm ơn {{customer_pronoun}} đã đặt {{product_name}}! Đây là hướng dẫn 1 bước đầu tiên để dùng đạt hiệu quả cao nhất ngay khi nhận hàng ạ."
    },
    {
      stepId: "tp-post-day2-42h",
      bowtieStage: "CHECKIN_DAY_2",
      triggerHoursAfterEvent: 42,
      allowedChannelsByPlatform: {
        // 42h exceeds Meta Messenger 24h free window -> MUST fallback; fits inside Zalo OA 48h free window!
        messenger: "FALLBACK_ZNS_OR_EMAIL_OR_HUMAN",
        zaloOa: "ZALO_OA_FREE_48H",
        personalZaloRateLimitPerHour: 15
      },
      messageTemplate:
        "Dạ {{customer_pronoun}} bắt đầu dùng {{product_name}} có gặp vướng mắc gì không ạ? Cần điều chỉnh liều lượng/cách dùng cứ nhắn {{brand_pronoun}} hỗ trợ ngay nhé!"
    },
    {
      stepId: "tp-post-day7-advocate",
      bowtieStage: "ADVOCATE_REVIEW_DAY_7",
      triggerHoursAfterEvent: 168,
      allowedChannelsByPlatform: {
        messenger: "FALLBACK_ZNS_OR_EMAIL_OR_HUMAN",
        zaloOa: "ZALO_ZNS_TEMPLATE_OR_EMAIL",
        personalZaloRateLimitPerHour: 15
      },
      messageTemplate:
        "Sau 1 tuần trải nghiệm {{product_name}}, {{customer_pronoun}} thấy hài lòng chứ ạ? Nếu có điểm nào ưng ý (hoặc cần góp ý), cho {{brand_pronoun}} xin vài chữ phản hồi thật nhé!"
    }
  ];

  if (replenishDays && replenishDays > 7) {
    const reminderDay = Math.max(8, replenishDays - 5);
    touchpoints.push({
      stepId: "tp-replenishment",
      bowtieStage: "REPLENISHMENT_REMINDER",
      triggerHoursAfterEvent: reminderDay * 24,
      allowedChannelsByPlatform: {
        messenger: "FALLBACK_ZNS_OR_EMAIL_OR_HUMAN",
        zaloOa: "ZALO_ZNS_TEMPLATE_OR_EMAIL",
        personalZaloRateLimitPerHour: 15
      },
      messageTemplate: `Theo chu kỳ ${replenishDays} ngày thì {{product_name}} của {{customer_pronoun}} sắp dùng hết trong khoảng 5 ngày tới. {{customer_pronoun}} có muốn {{brand_pronoun}} chuẩn bị sẵn đơn mới để không bị ngắt quãng lộ trình không ạ?`
    });
  }

  const bundle = All1ChatKbBundleSchema.parse({
    brandSlug: brandContext.brandSlug,
    compiledAt: new Date().toISOString(),
    pricingSkus,
    handoffConfig,
    bowtieSequence: {
      brandSlug: brandContext.brandSlug,
      replenishmentCycleDays: replenishDays,
      touchpoints
    }
  });

  const pricingSkusJsonPath = path.join(kbDir, "pricing-skus.json");
  const pricingTableMdPath = path.join(kbDir, "pricing-table.md");
  const objectionPlaybookMdPath = path.join(kbDir, "objection-and-faq-playbook.md");
  const handoffConfigPath = path.join(kbDir, "handoff-and-debounce-config.json");
  const bowtieSequencePath = path.join(kbDir, "bowtie-care-sequences.json");

  const pricingMd = [
    `# Bảng Giá Chính Thức — ${brandContext.brandName} (CẤM AI TỰ BỊA GIÁ NGOÀI BẢNG NÀY)`,
    "",
    "| Mã SKU | Tên Sản Phẩm | Giá Niêm Yết (VND) | Chính sách Sỉ / MOQ |",
    "| :--- | :--- | ---: | :--- |",
    ...pricingSkus.map(
      (s) => `| \`${s.sku}\` | ${s.name} | ${s.sellingPriceVnd.toLocaleString("en-US")} | ${s.moqSummary} |`
    )
  ].join("\n");

  const objectionMd = [
    `# Cẩm Nang FAQ & 8 Kịch Bản Gỡ Từ Chối (Chuẩn Gong.io) — ${brandContext.brandName}`,
    `- Cách xưng hô chuẩn: Thương hiệu xưng **${brandContext.voiceAndVisuals.pronouns.brand}** — Gọi khách **${brandContext.voiceAndVisuals.pronouns.customer}**`,
    `- Luật sắt: Mỗi tin nhắn tối đa 3 câu ngắn, chỉ hỏi đúng 1 câu; thông tin không có trong tài liệu này bắt buộc báo chuyển Quản lý.`,
    "",
    "## 1. FAQ Đã Duyệt Từ SSOT",
    ...brandContext.faqItems.map((f) => `- **Hỏi:** ${f.question}\n  - **Đáp:** ${f.answer}`),
    "",
    "## 2. Khung Cô Lập 8 Lời Từ Chối Kinh Điển",
    "1. **Chê đắt / So giá hàng trôi nổi:** Đồng cảm -> Hỏi cô lập xem ngoài chi phí còn băn khoăn chất lượng không -> Bóc tách chi phí chia theo ngày sử dụng & bảo hành.",
    "2. **Xin suy nghĩ thêm / Để hỏi người nhà:** Đồng cảm -> Hỏi nhẹ điểm duy nhất còn lăn tăn để gửi đúng thông tin tóm tắt.",
    "3. **Sợ không hợp / Sợ kích ứng / Sợ khó dùng:** Nêu cơ chế an toàn & hướng dẫn bước thử nhỏ đầu tiên + chính sách đổi trả.",
    "4. **Sợ bận không có thời gian:** Nhấn mạnh quy trình tối giản chỉ mất 2-5 phút/ngày.",
    "5. **Từng mua chỗ khác không hiệu quả:** Chỉ rõ điểm khác biệt ở cơ chế cốt lõi (USP) mà không nói xấu đối thủ.",
    "6. **Đòi cam kết chắc chắn 100% kết quả tuyệt đối:** Giữ chữ tín, giải thích phạm vi hiệu quả thực tế + chính sách hoàn/đổi minh bạch.",
    "7. **Hỏi chính sách hoàn tiền / bảo hành:** Trích nguyên văn điều khoản trong SSOT.",
    "8. **Ngại chuyển khoản trước:** Cung cấp lựa chọn kiểm tra hàng hoặc VietQR chính danh công ty."
  ].join("\n");

  await Promise.all([
    fs.writeFile(pricingSkusJsonPath, JSON.stringify(bundle.pricingSkus, null, 2), "utf8"),
    fs.writeFile(pricingTableMdPath, pricingMd + "\n", "utf8"),
    fs.writeFile(objectionPlaybookMdPath, objectionMd + "\n", "utf8"),
    fs.writeFile(handoffConfigPath, JSON.stringify(bundle.handoffConfig, null, 2), "utf8"),
    fs.writeFile(bowtieSequencePath, JSON.stringify(bundle.bowtieSequence, null, 2), "utf8")
  ]);

  if (opts?.mode === "api" && opts.apiEndpoint) {
    const res = await fetch(opts.apiEndpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(opts.apiKey ? { Authorization: `Bearer ${opts.apiKey}` } : {})
      },
      body: JSON.stringify(bundle)
    });
    if (!res.ok) {
      throw new Error(`ALL1 Chat API sync failed with HTTP ${res.status}`);
    }
  }

  return {
    pricingSkusJsonPath,
    pricingTableMdPath,
    objectionPlaybookMdPath,
    handoffConfigPath,
    bowtieSequencePath
  };
}

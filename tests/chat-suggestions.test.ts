import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

interface SuggestionsModule {
  parseSuggestionLine: (line: string) => string[] | null;
  parseMessageSuggestions: (rawText: string) => {
    segments: Array<
      | { kind: "text"; text: string }
      | { kind: "suggestions"; groupIndex: number; options: string[] }
    >;
    suggestionGroupCount: number;
  };
  mergeSelectedSuggestions: (selected: Map<number, string> | Record<string, string>) => string;
}

const moduleUrl = pathToFileURL(
  path.resolve(process.cwd(), "office3d", "ui", "chat-suggestions.js")
).href;

describe("[H3] office3d/ui/chat-suggestions.js", () => {
  it("splits valid GỢI Ý lines with 2 or 3 options directly beneath each question and hides the raw prefix", async () => {
    const { parseMessageSuggestions, mergeSelectedSuggestions } =
      (await import(moduleUrl)) as SuggestionsModule;

    const botReply = [
      "1. Sản phẩm chính của mình là gì và giá bán bao nhiêu?",
      "GỢI Ý: Hộp thực phẩm chịu nhiệt 299k | Bình giữ nhiệt 199k | Bộ đồ bếp 499k",
      "",
      "2. Kênh bán hàng chính hiện tại của mình là gì?",
      "GỢI Ý: TikTok và Facebook Page | Chủ yếu bán qua Zalo OA"
    ].join("\n");

    const parsed = parseMessageSuggestions(botReply);
    expect(parsed.suggestionGroupCount).toBe(2);
    expect(parsed.segments).toEqual([
      { kind: "text", text: "1. Sản phẩm chính của mình là gì và giá bán bao nhiêu?" },
      {
        kind: "suggestions",
        groupIndex: 0,
        options: ["Hộp thực phẩm chịu nhiệt 299k", "Bình giữ nhiệt 199k", "Bộ đồ bếp 499k"]
      },
      { kind: "text", text: "\n2. Kênh bán hàng chính hiện tại của mình là gì?" },
      {
        kind: "suggestions",
        groupIndex: 1,
        options: ["TikTok và Facebook Page", "Chủ yếu bán qua Zalo OA"]
      }
    ]);

    // Raw "GỢI Ý:" does not appear in any text segment
    for (const seg of parsed.segments) {
      if (seg.kind === "text") {
        expect(seg.text).not.toContain("GỢI Ý:");
      }
    }

    // Merge helper formats selected answers cleanly for one-shot send
    const chosen = new Map<number, string>([
      [1, "TikTok và Facebook Page"],
      [0, "Hộp thực phẩm chịu nhiệt 299k"]
    ]);
    expect(mergeSelectedSuggestions(chosen)).toBe(
      "1. Hộp thực phẩm chịu nhiệt 299k\n2. TikTok và Facebook Page"
    );
    expect(mergeSelectedSuggestions(new Map([[0, "Bình giữ nhiệt 199k"]]))).toBe(
      "Bình giữ nhiệt 199k"
    );
  });

  it("keeps malformed GỢI Ý lines (empty, single option, empty pipe, or inside code block) as plain text", async () => {
    const { parseSuggestionLine, parseMessageSuggestions } =
      (await import(moduleUrl)) as SuggestionsModule;

    expect(parseSuggestionLine("GỢI Ý:")).toBeNull();
    expect(parseSuggestionLine("GỢI Ý: chỉ có một lựa chọn không có gạch đứng")).toBeNull();
    expect(parseSuggestionLine("GỢI Ý: Lựa chọn 1 | ")).toBeNull();
    expect(parseSuggestionLine("GỢI Ý: | Lựa chọn 2")).toBeNull();
    expect(parseSuggestionLine("GỢI Ý: A | B")).toEqual(["A", "B"]);
    expect(parseSuggestionLine("GỢI Ý: A | B | C")).toEqual(["A", "B", "C"]);

    const messy = [
      "Câu hỏi 1?",
      "GỢI Ý: thiếu dấu gạch đứng",
      "GỢI Ý: A | ",
      "```",
      "GỢI Ý: trong code | không tách nút",
      "```"
    ].join("\n");

    const parsed = parseMessageSuggestions(messy);
    expect(parsed.suggestionGroupCount).toBe(0);
    expect(parsed.segments).toHaveLength(1);
    expect(parsed.segments[0]!.kind).toBe("text");
    if (parsed.segments[0]!.kind === "text") {
      expect(parsed.segments[0]!.text).toContain("GỢI Ý: thiếu dấu gạch đứng");
      expect(parsed.segments[0]!.text).toContain("GỢI Ý: A | ");
      expect(parsed.segments[0]!.text).toContain("GỢI Ý: trong code | không tách nút");
    }
  });

  it("maps Brain file paths to concise Vietnamese chip labels via friendlyFileLabel", async () => {
    const mdModUrl = pathToFileURL(
      path.resolve(process.cwd(), "office3d", "ui", "chat-markdown.js")
    ).href;
    const { friendlyFileLabel } = (await import(mdModUrl)) as {
      friendlyFileLabel: (p: string) => string;
    };

    expect(friendlyFileLabel("3-Kien-thuc/Docs-Wiki/Ho-so-doanh-nghiep.md")).toBe(
      "Hồ sơ doanh nghiệp"
    );
    expect(friendlyFileLabel("D:\\VanPhongAI-Data\\3-Kien-thuc\\Quyet-dinh.md")).toBe("Quyết định");
    expect(friendlyFileLabel("1-Du-an/Tasks/viec-moi.md")).toBe("viec-moi.md");
  });
});

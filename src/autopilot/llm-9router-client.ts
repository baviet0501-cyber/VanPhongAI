import type { z } from "zod";

export const DEFAULT_NINE_ROUTER_MODEL = "claude-sonnet-4-5";

export interface NineRouterClientOptions {
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  maxRetries?: number;
}

function extractJsonString(rawText: string): string {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(rawText);
  if (fenced && fenced[1]) {
    return fenced[1].trim();
  }
  const firstBrace = rawText.indexOf("{");
  const lastBrace = rawText.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return rawText.slice(firstBrace, lastBrace + 1).trim();
  }
  return rawText.trim();
}

export class NineRouterClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly model: string;
  private readonly maxRetries: number;

  constructor(opts?: NineRouterClientOptions) {
    this.baseUrl = (
      opts?.baseUrl ??
      process.env.ALL1_AI_GATEWAY_BASE_URL ??
      "http://localhost:20128/v1"
    ).replace(/\/+$/, "");
    this.apiKey = opts?.apiKey ?? process.env.NINE_ROUTER_API_KEY ?? "9router-local";
    this.model = opts?.model ?? process.env.NINE_ROUTER_MODEL ?? DEFAULT_NINE_ROUTER_MODEL;
    this.maxRetries = opts?.maxRetries ?? 2;
  }

  async completeStructured<T>(params: {
    systemInstruction: string;
    userPrompt: string;
    outputSchema: z.ZodType<T>;
  }): Promise<T> {
    const messages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
      {
        role: "system",
        content: `${params.systemInstruction}\nChỉ trả về một đối tượng JSON hợp lệ duy nhất, không thêm lời bình.`
      },
      { role: "user", content: params.userPrompt }
    ];

    let lastError = "Unknown 9Router error";

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      const res = await fetch(`${this.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`
        },
        body: JSON.stringify({
          model: this.model,
          temperature: 0.3,
          messages
        })
      });

      if (!res.ok) {
        throw new Error(`9Router HTTP ${res.status}: ${await res.text()}`);
      }

      const payload = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const rawContent = payload.choices?.[0]?.message?.content ?? "";

      try {
        const jsonCandidate = JSON.parse(extractJsonString(rawContent));
        const parsed = params.outputSchema.safeParse(jsonCandidate);
        if (parsed.success) {
          return parsed.data;
        }
        lastError = parsed.error.issues
          .map((iss) => `${iss.path.join(".") || "root"}: ${iss.message}`)
          .join("; ");
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
      }

      messages.push({ role: "assistant", content: rawContent });
      messages.push({
        role: "user",
        content: `JSON vừa trả về chưa khớp Schema (${lastError}). Hãy sửa và trả về lại đúng JSON hợp lệ.`
      });
    }

    throw new Error(
      `9Router failed to produce schema-valid JSON after ${this.maxRetries + 1} attempts: ${lastError}`
    );
  }
}

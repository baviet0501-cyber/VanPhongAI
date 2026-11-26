import crypto from "node:crypto";
import {
  InboundMessageSchema,
  type InboundMessage,
  type MessageSource
} from "./types.js";

export interface OwnerPasteItemInput {
  externalId?: string;
  id?: string;
  channel?: string;
  sender?: string;
  text: string;
  receivedAt?: string;
}

/**
 * Part C.2 — `OwnerPasteSource`
 * Normalizes real customer messages pasted manually by the business owner via UI or API,
 * recording `channel: "owner_paste"` by default.
 */
export class OwnerPasteSource implements MessageSource {
  public readonly id = "owner_paste";
  public readonly kind = "OWNER_PASTE";

  constructor(private readonly items: OwnerPasteItemInput[]) {}

  async fetchNewMessages(
    sinceCursor?: string | null
  ): Promise<{ messages: InboundMessage[]; nextCursor: string | null }> {
    if (!this.items || this.items.length === 0) {
      return { messages: [], nextCursor: sinceCursor ?? null };
    }

    const nowIso = new Date().toISOString();
    const validated: InboundMessage[] = [];

    for (const raw of this.items) {
      const text = String(raw.text ?? "").trim();
      if (!text) continue;
      const sender = String(raw.sender ?? "").trim() || "Khách Hàng (Chủ dán tay)";
      const channel = String(raw.channel ?? "").trim() || "owner_paste";
      const explicitId = String(raw.externalId ?? raw.id ?? "").trim();
      const externalId =
        explicitId ||
        `paste-${crypto.createHash("sha256").update(`${sender}:${text}`, "utf8").digest("hex").slice(0, 16)}`;

      validated.push(
        InboundMessageSchema.parse({
          externalId,
          channel,
          sender,
          text,
          receivedAt: raw.receivedAt?.trim() || nowIso
        })
      );
    }

    return {
      messages: validated,
      nextCursor: validated.length > 0 ? nowIso : (sinceCursor ?? null)
    };
  }
}

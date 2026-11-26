import { z } from "zod";

export const InboundMessageSchema = z.object({
  externalId: z.string().trim().min(1, "externalId không được để trống"),
  channel: z.string().trim().min(1, "channel không được để trống"),
  sender: z.string().trim().min(1, "sender không được để trống"),
  text: z.string().trim().min(1, "text không được để trống"),
  receivedAt: z.string().trim().min(1, "receivedAt không được để trống")
});

export type InboundMessage = z.infer<typeof InboundMessageSchema>;

/**
 * Part C.1 — Read-only / Draft-only Message Source Plugin Interface.
 * Strictly NO send/reply/delete/archive methods exist on this interface.
 */
export interface MessageSource {
  id: string;
  kind: string;
  fetchNewMessages(
    sinceCursor?: string | null
  ): Promise<{ messages: InboundMessage[]; nextCursor: string | null }>;
}

import type { InboundMessage, MessageSource } from "./types.js";

/**
 * Part C.3 — Unconfigured Placeholder Sources
 * Channel integration has not been finalized by leadership; do NOT auto-connect.
 */
export class FanpageInboxSource implements MessageSource {
  public readonly id = "fanpage_inbox";
  public readonly kind = "FANPAGE_INBOX";

  async fetchNewMessages(
    _sinceCursor?: string | null
  ): Promise<{ messages: InboundMessage[]; nextCursor: string | null }> {
    throw new Error("NOT_CONFIGURED: FanpageInboxSource chưa được kích hoạt hoặc cấu hình kết nối.");
  }
}

export class ZaloOaSource implements MessageSource {
  public readonly id = "zalo_oa";
  public readonly kind = "ZALO_OA";

  async fetchNewMessages(
    _sinceCursor?: string | null
  ): Promise<{ messages: InboundMessage[]; nextCursor: string | null }> {
    throw new Error("NOT_CONFIGURED: ZaloOaSource chưa được kích hoạt hoặc cấu hình kết nối.");
  }
}

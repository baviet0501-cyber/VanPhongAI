export interface SePayWebhookPayload {
  id: number;
  transferType: "in" | "out";
  transferAmount: number;
  content: string;
  referenceCode?: string;
}

export interface ExpectedOrder {
  orderCode: string;
  expectedAmountVnd: number;
}

export type SePayRejectReason =
  | "DUPLICATE_WEBHOOK_ID"
  | "OUTGOING_TRANSFER_IGNORED"
  | "NO_ORDER_CODE_MATCH"
  | "UNKNOWN_ORDER_CODE"
  | "UNDERPAID_AMOUNT";

export interface SePayVerificationResult {
  accepted: boolean;
  matchedOrderCode: string | null;
  reason: "VERIFIED_PAID" | SePayRejectReason;
  sanitizedOrderCodeOnly: string | null;
}

const ORDER_CODE_REGEX = /\b(DH\d{3,12})\b/i;

/**
 * Deterministic bank-transfer verifier protecting against LLM Prompt Injection
 * inside bank transfer descriptions (e.g. transferring 2,000 VND with fake confirmation text).
 */
export function verifyAndSanitizeSePayWebhook(
  payload: SePayWebhookPayload,
  expectedOrders: Map<string, ExpectedOrder>,
  processedIds: Set<number>
): SePayVerificationResult {
  if (processedIds.has(payload.id)) {
    return {
      accepted: false,
      matchedOrderCode: null,
      reason: "DUPLICATE_WEBHOOK_ID",
      sanitizedOrderCodeOnly: null
    };
  }

  if (payload.transferType !== "in") {
    return {
      accepted: false,
      matchedOrderCode: null,
      reason: "OUTGOING_TRANSFER_IGNORED",
      sanitizedOrderCodeOnly: null
    };
  }

  // Strictly extract ONLY alphanumeric order code; discard all freeform untrusted text
  const match = ORDER_CODE_REGEX.exec(payload.content ?? "");
  if (!match || !match[1]) {
    return {
      accepted: false,
      matchedOrderCode: null,
      reason: "NO_ORDER_CODE_MATCH",
      sanitizedOrderCodeOnly: null
    };
  }

  const normalizedCode = match[1].toUpperCase();
  const order = expectedOrders.get(normalizedCode);
  if (!order) {
    return {
      accepted: false,
      matchedOrderCode: null,
      reason: "UNKNOWN_ORDER_CODE",
      sanitizedOrderCodeOnly: normalizedCode
    };
  }

  if (payload.transferAmount < order.expectedAmountVnd) {
    return {
      accepted: false,
      matchedOrderCode: normalizedCode,
      reason: "UNDERPAID_AMOUNT",
      sanitizedOrderCodeOnly: normalizedCode
    };
  }

  processedIds.add(payload.id);
  return {
    accepted: true,
    matchedOrderCode: normalizedCode,
    reason: "VERIFIED_PAID",
    sanitizedOrderCodeOnly: normalizedCode
  };
}

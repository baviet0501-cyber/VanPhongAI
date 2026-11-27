import { listBrandDraftQueue, type DraftStatus } from "./draft-queue-and-trust.js";
import { readOwnerInbox, resolveDraftWaitingEscalations } from "./owner-inbox.js";

const APPROVED_LIKE_STATUSES: ReadonlySet<DraftStatus> = new Set([
  "APPROVED",
  "PUBLISHING",
  "PUBLISHING_UNCONFIRMED",
  "PUBLISHED_UNCONFIRMED",
  "PUBLISHED_ON_BROWSER"
]);

/**
 * Reconciles Owner Inbox alerts (`WAITING_OWNER_PUBLISH`, `FACT_CHECK_HOLD`, `QUALITY_GATE_FAILED_TWICE`)
 * whose linked draft has already been decided via any channel (Web UI, Telegram, CLI).
 * Idempotent and safe to run repeatedly in the periodic guard.
 */
export async function reconcileDraftWaitingEscalations(brandRoot: string): Promise<number> {
  const inbox = await readOwnerInbox(brandRoot);
  if (!inbox.escalations.some((e) => e.status === "PENDING")) {
    return 0;
  }
  const drafts = await listBrandDraftQueue(brandRoot, 200);
  let closed = 0;
  for (const d of drafts) {
    if (APPROVED_LIKE_STATUSES.has(d.status)) {
      closed += await resolveDraftWaitingEscalations(
        brandRoot,
        d.draftId,
        "APPROVED",
        "Tự đóng đối soát: Bản nháp đã được Chủ duyệt / đăng"
      );
    } else if (d.status === "REJECTED") {
      closed += await resolveDraftWaitingEscalations(
        brandRoot,
        d.draftId,
        "REJECTED",
        "Tự đóng đối soát: Bản nháp đã bị Chủ từ chối"
      );
    }
  }
  return closed;
}

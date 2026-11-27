import http from "node:http";
import type { AddressInfo } from "node:net";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { initBrandVault, setActiveBrand } from "../src/brain/vault.js";
import { runBrandAutoRecon } from "../src/onboarding/auto-recon.js";
import { compileBrandBrain } from "../src/onboarding/brand-compiler.js";
import {
  enqueueOwnerEscalation,
  extractEscalationDraftId,
  readOwnerInbox,
  resolveOwnerEscalation
} from "../src/autopilot/owner-inbox.js";
import {
  computeDraftContentHash,
  reviewDraftInQueue,
  saveDraftToQueue
} from "../src/autopilot/draft-queue-and-trust.js";
import { reconcileDraftWaitingEscalations } from "../src/autopilot/draft-escalation-sync.js";
import { OptionalTelegramAdapter } from "../src/autopilot/telegram-adapter.js";
import { runLightweightGuardOnce } from "../src/autopilot/daemon-runner.js";
import { runCli } from "../src/cli/index.js";
import { startOfficeServer, type RunningOfficeServer } from "../src/office-server/server.js";

describe("Package 5 — Auto-Close Settled Draft Escalations Across All Channels & Idempotent Guard Reconcile", () => {
  let tmpRoot = "";
  let brandRoot = "";
  let officeServer: RunningOfficeServer | null = null;
  let mockTgServer: http.Server | null = null;

  beforeEach(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-pkg5-inbox-sync-"));
    const paths = await initBrandVault(tmpRoot, "inbox-sync-brand");
    await setActiveBrand(tmpRoot, "inbox-sync-brand");
    brandRoot = paths.brandRoot;

    await fs.writeFile(
      path.join(paths.inputDir, "brief.md"),
      "# Thương hiệu Đồng Bộ Hộp Thư\n- SKU: SP-01 | Tên: Gói Chăm Sóc Chuẩn | Giá bán: 250000\n",
      "utf8"
    );
    const audit = await runBrandAutoRecon(brandRoot);
    await compileBrandBrain(brandRoot, audit, { brandSlug: "inbox-sync-brand" });
  });

  afterEach(async () => {
    if (officeServer) {
      await officeServer.close();
      officeServer = null;
    }
    if (mockTgServer) {
      await new Promise<void>((resolve) => mockTgServer!.close(() => resolve()));
      mockTgServer = null;
    }
    if (tmpRoot) {
      await fs.rm(tmpRoot, { recursive: true, force: true }).catch(() => undefined);
    }
  });

  async function seedDraftAndThreeAlerts(draftId: string, cellId = "MA-H1-A") {
    const caption = `[${draftId}] Gói Chăm Sóc Chuẩn niêm yết 250.000 đồng rõ ràng minh bạch.`;
    const faq = "Hỗ trợ đổi lịch trước 24 giờ.";
    await saveDraftToQueue(brandRoot, {
      draftId,
      brandSlug: "inbox-sync-brand",
      agentId: "agent_03_content_matrix",
      dataMode: "REAL",
      directive: "Test",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      publishMethod: "ALL1_BROWSER_NATIVE_UI_ONLY",
      status: "READY_FOR_BROWSER_PUBLISH",
      cellId,
      originalCaption: caption,
      postCaption: caption,
      firstCommentFaq: faq,
      factCheckFlags: ["Cờ mẫu"],
      contentHash: computeDraftContentHash(caption, faq),
      approvedContentHash: null,
      crossReviewScore: 7.5,
      reviewerCritique: "Cần Chủ xem",
      gatePassed: false,
      gateFailureReasons: ["Điểm 7.5 < 8.0"],
      workflowBatchId: null,
      hookVariants: [],
      postUrl: null,
      rejectionReason: null,
      boundBrowserProfileName: "Chrome Live",
      boundTargetPageUrl: "https://www.facebook.com/demo"
    });

    const escWaiting = await enqueueOwnerEscalation(brandRoot, {
      type: "QUALITY_GATE_FAILED_TWICE",
      title: `Nháp [${draftId}] chờ Chủ duyệt đăng trên Web Office / Telegram`,
      summary: "autoPublish đang tắt",
      dedupeKey: `WAITING_OWNER_PUBLISH:${draftId}`,
      draftId
    });
    const escFact = await enqueueOwnerEscalation(brandRoot, {
      type: "QUALITY_GATE_FAILED_TWICE",
      title: `Nháp [${draftId}] có cờ cần kiểm chứng số liệu`,
      summary: "Cờ mẫu",
      dedupeKey: `FACT_CHECK_HOLD:${draftId}`,
      draftId
    });
    const escGate = await enqueueOwnerEscalation(brandRoot, {
      type: "QUALITY_GATE_FAILED_TWICE",
      title: `Bài [${cellId}] [${draftId}] chưa qua Cổng Tự Quyết 3 Lớp`,
      summary: "Điểm 7.5 < 8.0",
      dedupeKey: `QUALITY_GATE_FAILED_TWICE:${draftId}:2026-11-27`,
      draftId
    });
    return { escWaiting, escFact, escGate };
  }

  it("1. closes WAITING_OWNER_PUBLISH, FACT_CHECK_HOLD, and QUALITY_GATE_FAILED_TWICE via Web UI (APPROVE, EDIT_AND_APPROVE, REJECT) without touching other drafts", async () => {
    await seedDraftAndThreeAlerts("draft-web-approve", "MA-H1-A");
    await seedDraftAndThreeAlerts("draft-web-edit", "MA-H2-A");
    await seedDraftAndThreeAlerts("draft-web-reject", "MA-H3-A");
    await seedDraftAndThreeAlerts("draft-untouched", "MA-H4-A");

    officeServer = await startOfficeServer({ rootDir: tmpRoot, port: 0, guardIntervalMs: 60_000 });
    const headers = {
      "Content-Type": "application/json",
      "X-VP-Session-Token": officeServer.sessionToken
    };

    // A) APPROVE on Web UI
    const res1 = await fetch(`${officeServer.baseUrl}/api/drafts/review`, {
      method: "POST",
      headers,
      body: JSON.stringify({ draftId: "draft-web-approve", decision: "APPROVE" })
    });
    expect(res1.status).toBe(200);

    // B) EDIT_AND_APPROVE on Web UI
    const res2 = await fetch(`${officeServer.baseUrl}/api/drafts/review`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        draftId: "draft-web-edit",
        decision: "EDIT_AND_APPROVE",
        editedCaption: "Bản đã chỉnh sửa tay bởi Chủ doanh nghiệp 250.000 đồng."
      })
    });
    expect(res2.status).toBe(200);

    // C) REJECT on Web UI
    const res3 = await fetch(`${officeServer.baseUrl}/api/drafts/review`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        draftId: "draft-web-reject",
        decision: "REJECT",
        rejectionReason: "Chưa đúng trọng tâm chiến dịch"
      })
    });
    expect(res3.status).toBe(200);

    const inbox = await readOwnerInbox(brandRoot);
    const forDraft = (id: string) => inbox.escalations.filter((e) => e.draftId === id);

    expect(forDraft("draft-web-approve").every((e) => e.status === "APPROVED")).toBe(true);
    expect(forDraft("draft-web-edit").every((e) => e.status === "APPROVED")).toBe(true);
    expect(forDraft("draft-web-reject").every((e) => e.status === "REJECTED")).toBe(true);
    expect(forDraft("draft-untouched").every((e) => e.status === "PENDING")).toBe(true);
  });

  it("2. closes all 3 draft escalations when decided via Telegram inline button and via CLI (inbox approve/reject & reviewDraftInQueue)", async () => {
    const tgAlerts = await seedDraftAndThreeAlerts("draft-tg-1", "MA-TG-1");
    const cliAlerts = await seedDraftAndThreeAlerts("draft-cli-1", "MA-CLI-1");
    await seedDraftAndThreeAlerts("draft-cli-2", "MA-CLI-2");

    // Telegram inline callback `approve:<escWaiting.id>` closes all 3 sibling alerts for `draft-tg-1`
    mockTgServer = http.createServer((req, res) => {
      res.setHeader("Content-Type", "application/json");
      if (req.url?.includes("/getUpdates")) {
        res.end(
          JSON.stringify({
            ok: true,
            result: [
              {
                update_id: 501,
                callback_query: {
                  id: "cb-501",
                  from: { id: 999888 },
                  data: `approve:${tgAlerts.escWaiting.id}`
                }
              }
            ]
          })
        );
        return;
      }
      res.end(JSON.stringify({ ok: true }));
    });
    await new Promise<void>((resolve) => mockTgServer!.listen(0, "127.0.0.1", () => resolve()));
    const tgPort = (mockTgServer.address() as AddressInfo).port;

    const tgAdapter = new OptionalTelegramAdapter(
      { enabled: true, botToken: "123456:TEST_BOT_TOKEN_LOCAL", ownerChatId: "999888" },
      { apiBaseUrl: `http://127.0.0.1:${tgPort}` }
    );
    await tgAdapter.pollTelegramUpdatesOnce(brandRoot);

    // CLI `vp inbox reject <escFact.id>` closes all 3 sibling alerts for `draft-cli-1`
    await runCli(["inbox", "reject", cliAlerts.escFact.id, "Từ chối từ CLI"], tmpRoot);

    // Programmatic / CLI draft queue approval closes all 3 alerts for `draft-cli-2`
    await reviewDraftInQueue(brandRoot, {
      draftId: "draft-cli-2",
      decision: "APPROVE"
    });

    const inbox = await readOwnerInbox(brandRoot);
    expect(inbox.escalations.filter((e) => e.draftId === "draft-tg-1").every((e) => e.status === "APPROVED")).toBe(
      true
    );
    expect(inbox.escalations.filter((e) => e.draftId === "draft-cli-1").every((e) => e.status === "REJECTED")).toBe(
      true
    );
    expect(inbox.escalations.filter((e) => e.draftId === "draft-cli-2").every((e) => e.status === "APPROVED")).toBe(
      true
    );
  });

  it("3. reconciles pre-existing settled drafts via periodic guard and remains idempotent across repeated runs", async () => {
    // Seed a draft whose status on disk was already APPROVED and another already REJECTED before inbox alerts were synced
    await seedDraftAndThreeAlerts("draft-pre-approved", "MA-PRE-1");
    await seedDraftAndThreeAlerts("draft-pre-rejected", "MA-PRE-2");

    // Mutate draft statuses directly on disk to simulate pre-existing settled drafts with stale PENDING inbox alerts
    const draftsDir = path.join(brandRoot, "campaigns", "drafts");
    for (const [id, status] of [
      ["draft-pre-approved", "PUBLISHED_ON_BROWSER"],
      ["draft-pre-rejected", "REJECTED"]
    ] as const) {
      const p = path.join(draftsDir, `${id}.json`);
      const raw = JSON.parse(await fs.readFile(p, "utf8")) as Record<string, unknown>;
      raw.status = status;
      await fs.writeFile(p, JSON.stringify(raw, null, 2) + "\n", "utf8");
    }

    // Run lightweight guard once -> reconciles all 6 stale alerts!
    await runLightweightGuardOnce(tmpRoot);

    const afterFirst = await readOwnerInbox(brandRoot);
    expect(
      afterFirst.escalations.filter((e) => e.draftId === "draft-pre-approved").every((e) => e.status === "APPROVED")
    ).toBe(true);
    expect(
      afterFirst.escalations.filter((e) => e.draftId === "draft-pre-rejected").every((e) => e.status === "REJECTED")
    ).toBe(true);
    const resolvedTimestamps = afterFirst.escalations.map((e) => e.resolvedAt);

    // Run reconcile repeatedly -> returns 0 closed and does NOT overwrite resolvedAt or corrupt inbox
    const secondClosed = await reconcileDraftWaitingEscalations(brandRoot);
    const thirdClosed = await reconcileDraftWaitingEscalations(brandRoot);
    expect(secondClosed).toBe(0);
    expect(thirdClosed).toBe(0);

    const afterRepeat = await readOwnerInbox(brandRoot);
    expect(afterRepeat.escalations.map((e) => e.resolvedAt)).toEqual(resolvedTimestamps);
  });

  it("4. [N2] only accepts draft-* tokens in extractEscalationDraftId so resolving one legacy [MA-H1-A] alert leaves another day's [MA-H1-A] alert PENDING", async () => {
    const legacyDay1 = await enqueueOwnerEscalation(brandRoot, {
      type: "QUALITY_GATE_FAILED_TWICE",
      title: "Bài [MA-H1-A] chưa qua Cổng Tự Quyết 3 Lớp",
      summary: "Lượt ngày 26/11 không đạt điểm Reviewer",
      dedupeKey: "QUALITY_GATE_FAILED_TWICE:MA-H1-A:2026-11-26"
    });
    const legacyDay2 = await enqueueOwnerEscalation(brandRoot, {
      type: "QUALITY_GATE_FAILED_TWICE",
      title: "Bài [MA-H1-A] chưa qua Cổng Tự Quyết 3 Lớp",
      summary: "Lượt ngày 27/11 không đạt điểm Reviewer",
      dedupeKey: "QUALITY_GATE_FAILED_TWICE:MA-H1-A:2026-11-27"
    });

    expect(extractEscalationDraftId(legacyDay1)).toBeNull();
    expect(extractEscalationDraftId(legacyDay2)).toBeNull();

    await resolveOwnerEscalation(brandRoot, legacyDay1.id, "APPROVED", "Đã kiểm tra lượt ngày 26/11");

    const inbox = await readOwnerInbox(brandRoot);
    const updatedDay1 = inbox.escalations.find((e) => e.id === legacyDay1.id);
    const updatedDay2 = inbox.escalations.find((e) => e.id === legacyDay2.id);
    expect(updatedDay1?.status).toBe("APPROVED");
    expect(updatedDay2?.status).toBe("PENDING");
  });
});

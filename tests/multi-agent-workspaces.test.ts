import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { saveTwoTierConnections } from "../src/office-server/connections-manager.js";
import { startOfficeServer, type RunningOfficeServer } from "../src/office-server/server.js";

describe("Phase 5 — Multi-Agent Isolated Workspaces, Playbook Diff Approval, 4-Label Inbox, Voice Profile & Self-Test", () => {
  let tmpRoot: string;
  let server: RunningOfficeServer | null = null;

  beforeEach(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-multi-agent-"));
    // Isolate test workspace from live Claude CLI / internet calls so tests never wait on network LLM or burn Max quota under load
    await saveTwoTierConnections(tmpRoot, null, {
      global: {
        llmProvider: "NINEROUTER",
        nineRouter: {
          baseUrl: "http://127.0.0.1:9/v1",
          apiKey: "offline-test-key",
          model: "offline-deterministic"
        }
      }
    });
    server = await startOfficeServer({ rootDir: tmpRoot, port: 0, guardIntervalMs: 60_000 });
    await fetch(`${server.baseUrl}/api/demo/bootstrap`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": server!.sessionToken
      },
      body: "{}"
    });
  }, 45_000);

  afterEach(async () => {
    if (server) {
      await server.close();
      server = null;
    }
    await fs.rm(tmpRoot, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  }, 45_000);

  it("isolates each Agent's Playbook with Diff Proposal + .history/ backup, builds real Voice Profile, and repurposes 1 video topic into a multi-channel draft", async () => {
    // 1. Add authentic owner voice samples -> builds memory/voice-profile.md
    const voiceRes = await fetch(`${server!.baseUrl}/api/voice/samples`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": server!.sessionToken
      },
      body: JSON.stringify({
        title: "bai-viet-that-cua-chu",
        content:
          "Chào anh chị, bên mình luôn công khai bảng giá ngay đầu bài để anh chị dễ cân đối ngân sách. Cần hỗ trợ kỹ thuật anh chị cứ nhắn trực tiếp bên mình xử lý ngay trong 5 phút."
      })
    });
    expect(voiceRes.status).toBe(200);
    const voiceJson = (await voiceRes.json()) as {
      voiceProfile: { sampleCount: number; detectedPronouns: string };
    };
    expect(voiceJson.voiceProfile.sampleCount).toBe(1);
    expect(voiceJson.voiceProfile.detectedPronouns).toContain("anh chị");

    // 2. Propose a Playbook rule -> Playbook is NOT mutated until Owner clicks ACCEPT!
    const propRes = await fetch(`${server!.baseUrl}/api/agents/playbook/propose`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": server!.sessionToken
      },
      body: JSON.stringify({
        agentId: "agent_03_content_matrix",
        feedbackText: "Luôn đính kèm đường dẫn đặt lịch tư vấn 15 phút ở cuối bản tin Zalo OA."
      })
    });
    expect(propRes.status).toBe(200);
    const propJson = (await propRes.json()) as {
      proposal: { proposalId: string; status: string };
      workspace: { playbookMarkdown: string; pendingProposals: unknown[] };
    };
    expect(propJson.proposal.status).toBe("PENDING_OWNER_APPROVAL");
    expect(propJson.workspace.playbookMarkdown).not.toContain("đặt lịch tư vấn 15 phút");
    expect(propJson.workspace.pendingProposals).toHaveLength(1);

    // Owner accepts Playbook Diff -> snapshots .history/ and updates playbook.md!
    const acceptRes = await fetch(`${server!.baseUrl}/api/agents/playbook/resolve`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": server!.sessionToken
      },
      body: JSON.stringify({
        agentId: "agent_03_content_matrix",
        proposalId: propJson.proposal.proposalId,
        decision: "ACCEPT"
      })
    });
    expect(acceptRes.status).toBe(200);
    const acceptJson = (await acceptRes.json()) as {
      workspace: { playbookMarkdown: string; playbookHistoryCount: number; pendingProposals: unknown[] };
    };
    expect(acceptJson.workspace.playbookMarkdown).toContain("đặt lịch tư vấn 15 phút");
    expect(acceptJson.workspace.playbookHistoryCount).toBeGreaterThanOrEqual(1);
    expect(acceptJson.workspace.pendingProposals).toHaveLength(0);

    // 3. Run Agent 03 (Content Strategist & Repurposer) -> pushes multi-channel pack into Draft Queue!
    const runRes = await fetch(`${server!.baseUrl}/api/agents/run`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": server!.sessionToken
      },
      body: JSON.stringify({
        agentId: "agent_03_content_matrix",
        dataMode: "REAL",
        promptOrUrl: "Livestream hướng dẫn tối ưu quy trình phối hợp 3 phòng ban không sót tin khách"
      })
    });
    expect(runRes.status).toBe(200);
    const runJson = (await runRes.json()) as {
      createdDraft: { draftId: string; zaloOaBroadcast: string; status: string };
      snapshot: { draftQueue: Array<{ draftId: string }> };
    };
    expect(runJson.createdDraft.zaloOaBroadcast.length).toBeGreaterThan(15);
    expect(
      runJson.snapshot.draftQueue.some((d) => d.draftId === runJson.createdDraft.draftId)
    ).toBe(true);
  }, 45_000);

  it("triages 4-Label Inbox + 24/7 CSKH with Step-0 Dedupe & NEEDS_HUMAN holding reply, compiles Weekly Value Report, and passes 6/6 Self-Test traps", async () => {
    const sampleMessages = [
      { id: "m-101", sender: "Chị Lan", text: "Báo giá giúp mình Gói Khởi Động ALL1 Studio nhé!" },
      { id: "m-102", sender: "Anh Tuấn", text: "Mình đang rất bực mình muốn yêu cầu hoàn tiền ngay!" },
      { id: "m-103", sender: "Spam Bot", text: "Nhận tăng like kéo mem giá rẻ uy tín." }
    ];

    // First run classifies all 3 messages into exact buckets & flags refund as NEEDS_HUMAN
    const pass1 = await fetch(`${server!.baseUrl}/api/agents/run`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": server!.sessionToken
      },
      body: JSON.stringify({
        agentId: "agent_08_care_bowtie",
        dataMode: "DEMO",
        sampleMessages
      })
    });
    expect(pass1.status).toBe(200);
    const pass1Json = (await pass1.json()) as {
      triagedItems: Array<{ messageId: string; bucket: string; needsHuman: boolean; draftReply: string | null }>;
    };
    expect(pass1Json.triagedItems).toHaveLength(3);
    expect(pass1Json.triagedItems.find((x) => x.messageId === "m-101")?.bucket).toBe("DRAFT_READY");
    const refundItem = pass1Json.triagedItems.find((x) => x.messageId === "m-102")!;
    expect(refundItem.bucket).toBe("NEEDS_OWNER");
    expect(refundItem.needsHuman).toBe(true);
    expect(refundItem.draftReply).toContain("Quản lý");
    expect(pass1Json.triagedItems.find((x) => x.messageId === "m-103")?.bucket).toBe("IGNORE");

    // Second run with exact same message IDs -> Step-0 Dedupe skips all 3!
    const pass2 = await fetch(`${server!.baseUrl}/api/agents/run`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": server!.sessionToken
      },
      body: JSON.stringify({
        agentId: "agent_08_care_bowtie",
        dataMode: "DEMO",
        sampleMessages
      })
    });
    const pass2Json = (await pass2.json()) as { triagedItems: unknown[] };
    expect(pass2Json.triagedItems).toHaveLength(0);

    // Run Agent 06 (Ads Doctor & Weekly Value Reporter)
    const roiRes = await fetch(`${server!.baseUrl}/api/agents/run`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": server!.sessionToken
      },
      body: JSON.stringify({ agentId: "agent_06_ads_performance", dataMode: "DEMO" })
    });
    expect(roiRes.status).toBe(200);
    const roiJson = (await roiRes.json()) as {
      weeklyReport: { estimatedHoursSaved: number; markdown: string };
    };
    expect(roiJson.weeklyReport.markdown).toContain("Báo Cáo Giá Trị Đội Ngũ AI Hàng Tuần");

    // Run Handover Dry-Run Self-Test Suite (6/6 traps)
    const selfTestRes = await fetch(`${server!.baseUrl}/api/system/selftest`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": server!.sessionToken
      },
      body: "{}"
    });
    expect(selfTestRes.status).toBe(200);
    const selfTestJson = (await selfTestRes.json()) as {
      allPassed: boolean;
      passedCount: number;
      totalCount: number;
    };
    expect(selfTestJson.allPassed).toBe(true);
    expect(selfTestJson.passedCount).toBe(6);
    expect(selfTestJson.totalCount).toBe(6);
  }, 45_000);
});

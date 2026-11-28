import { afterEach, describe, expect, it, vi } from "vitest";
import type { MausBotServerFrame } from "../office3d/server/mausbot-bridge.js";
import {
  createTranslatorState,
  createWaitingOwnerDebouncer,
  DEFAULT_WAITING_OWNER_DELAY_MS,
  stripMcpPrefix,
  translateFrame,
  truncateLabel,
  type TranslateContext,
  type TranslatedEvent
} from "../office3d/server/translate.js";

function makeContext(): TranslateContext {
  const threadMap: Record<string, string> = {
    "t-chief": "bot-chief",
    "t-content": "bot-content",
    "t-ads": "bot-ads"
  };
  const robotMap: Record<string, string> = {
    "bot-chief": "cao",
    "bot-content": "agent_03_content_matrix",
    "bot-ads": "agent_06_ads_performance"
  };
  return {
    getBotIdForThread: (tid) => threadMap[tid],
    getRobotIdForBot: (bid) => robotMap[bid] ?? null
  };
}

describe("[K4] office3d/server/translate.ts — section 2.2 table & privacy", () => {
  it("Row 1: turn.started -> Đang nhận việc… (FOCUS)", () => {
    const s0 = createTranslatorState();
    const res = translateFrame(
      s0,
      { kind: "runtime", event: { type: "turn.started", threadId: "t-content" } },
      makeContext(),
      1000
    );
    expect(res.events).toEqual([
      {
        type: "agent_activity",
        payload: {
          source: "mausbot",
          robotId: "agent_03_content_matrix",
          phase: "turn.started",
          label: "Đang nhận việc…",
          ok: true,
          mood: "FOCUS"
        }
      }
    ]);
    // Pure: input state is not mutated
    expect(s0.lastBotActivity.size).toBe(0);
  });

  it("Row 2: item.started reasoning -> Đang suy nghĩ… (FOCUS)", () => {
    const res = translateFrame(
      createTranslatorState(),
      {
        kind: "runtime",
        event: { type: "item.started", itemType: "reasoning", threadId: "t-chief" }
      },
      makeContext(),
      1000
    );
    expect(res.events).toEqual([
      {
        type: "agent_activity",
        payload: {
          source: "mausbot",
          robotId: "cao",
          phase: "reasoning",
          label: "Đang suy nghĩ…",
          ok: true,
          mood: "FOCUS"
        }
      }
    ]);
  });

  it("Row 3: item.started tool strips Run + mcp__<server>__ and mcp_<server>_ prefixes and formats Đang dùng: <tool>", () => {
    expect(stripMcpPrefix("mcp__vanphongai-mcp__lint_copy")).toBe("lint_copy");
    expect(stripMcpPrefix("mcp__notion_docs__search_pages")).toBe("search_pages");
    expect(stripMcpPrefix("Run mcp_agents_coordinate_bots")).toBe("coordinate_bots");
    expect(stripMcpPrefix("mcp_agents_coordinate_bots")).toBe("coordinate_bots");
    expect(stripMcpPrefix("Run mcp__vanphongai-mcp__lint_copy")).toBe("lint_copy");
    expect(stripMcpPrefix("WebSearch")).toBe("WebSearch");

    const res = translateFrame(
      createTranslatorState(),
      {
        kind: "runtime",
        event: {
          type: "item.started",
          itemType: "tool",
          threadId: "t-content",
          title: "Run mcp_agents_coordinate_bots"
        }
      },
      makeContext(),
      1000
    );
    expect(res.events).toEqual([
      {
        type: "agent_activity",
        payload: {
          source: "mausbot",
          robotId: "agent_03_content_matrix",
          phase: "tool",
          label: "Đang dùng: coordinate_bots",
          ok: true,
          mood: "FOCUS"
        }
      }
    ]);
  });

  it("Row 4: content.delta -> Đang trả lời… throttled to max 1/sec per bot", () => {
    const ctx = makeContext();
    const s0 = createTranslatorState();

    const r1 = translateFrame(
      s0,
      {
        kind: "runtime",
        event: { type: "content.delta", threadId: "t-content", delta: "xin chao" }
      },
      ctx,
      1000
    );
    expect(r1.events).toHaveLength(1);
    expect(r1.events[0]).toEqual({
      type: "agent_activity",
      payload: {
        source: "mausbot",
        robotId: "agent_03_content_matrix",
        phase: "responding",
        label: "Đang trả lời…",
        ok: true,
        mood: "FOCUS"
      }
    });

    // Within 1 second for same bot -> suppressed
    const r2 = translateFrame(
      r1.state,
      {
        kind: "runtime",
        event: { type: "content.delta", threadId: "t-content", delta: " tiep theo" }
      },
      ctx,
      1500
    );
    expect(r2.events).toHaveLength(0);

    // Different bot at same timestamp -> allowed
    const rOther = translateFrame(
      r2.state,
      {
        kind: "runtime",
        event: { type: "content.delta", threadId: "t-ads", delta: "ok" }
      },
      ctx,
      1500
    );
    expect(rOther.events).toHaveLength(1);

    // After 1000ms for original bot -> emitted again
    const r3 = translateFrame(
      rOther.state,
      {
        kind: "runtime",
        event: { type: "content.delta", threadId: "t-content", delta: "xong" }
      },
      ctx,
      2000
    );
    expect(r3.events).toHaveLength(1);
  });

  it("Row 5: task openedBy different bot -> 1 mausbot_handoff deduplicated by threadId", () => {
    const ctx = makeContext();
    const frame: MausBotServerFrame = {
      kind: "bot",
      bot: {
        id: "bot-content",
        name: "Nội dung",
        threadId: "t-content",
        tasks: [
          {
            threadId: "t-delegated-1",
            title: "Viết 5 hook cho bài ra mắt sản phẩm",
            openedBy: { botId: "bot-chief", name: "MausBot", at: 1000 }
          },
          {
            threadId: "t-self",
            title: "Tự mở",
            openedBy: { botId: "bot-content", name: "Nội dung", at: 1001 }
          }
        ]
      }
    };

    const r1 = translateFrame(createTranslatorState(), frame, ctx, 1000);
    expect(r1.events).toEqual([
      {
        type: "mausbot_handoff",
        payload: {
          fromRobotId: "cao",
          toRobotId: "agent_03_content_matrix",
          label: "Viết 5 hook cho bài ra mắt sản phẩm"
        }
      }
    ]);

    // Repeat frame with same threadId -> deduplicated (0 events)
    const r2 = translateFrame(r1.state, frame, ctx, 2000);
    expect(r2.events).toEqual([]);
  });

  it("Row 6: request.opened and bot waiting-on-you -> Chờ Chủ duyệt with waitingOwner: true", () => {
    const ctx = makeContext();

    const rReq = translateFrame(
      createTranslatorState(),
      {
        kind: "runtime",
        event: {
          type: "request.opened",
          threadId: "t-ads",
          requestType: "permission",
          tool: "publish"
        }
      },
      ctx,
      1000
    );
    expect(rReq.events).toEqual([
      {
        type: "agent_activity",
        payload: {
          source: "mausbot",
          robotId: "agent_06_ads_performance",
          phase: "waiting_owner",
          label: "Chờ Chủ duyệt",
          ok: true,
          mood: "ALERT",
          waitingOwner: true
        }
      }
    ]);

    const rBot = translateFrame(
      createTranslatorState(),
      {
        kind: "bot",
        bot: {
          id: "bot-chief",
          name: "MausBot",
          threadId: "t-chief",
          activity: "waiting-on-you"
        }
      },
      ctx,
      1000
    );
    expect(rBot.events).toEqual([
      {
        type: "agent_activity",
        payload: {
          source: "mausbot",
          robotId: "cao",
          phase: "waiting_owner",
          label: "Chờ Chủ duyệt",
          ok: true,
          mood: "ALERT",
          waitingOwner: true
        }
      }
    ]);
  });

  it("Row 7: turn.completed ok -> Xong (HAPPY)", () => {
    const res = translateFrame(
      createTranslatorState(),
      {
        kind: "runtime",
        event: { type: "turn.completed", threadId: "t-content", ok: true }
      },
      makeContext(),
      1000
    );
    expect(res.events).toEqual([
      {
        type: "agent_activity",
        payload: {
          source: "mausbot",
          robotId: "agent_03_content_matrix",
          phase: "turn.completed",
          label: "Xong",
          ok: true,
          mood: "HAPPY"
        }
      }
    ]);
  });

  it("Row 8: turn.completed error and runtime.error -> Lỗi / Hết hạn mức <engine> (ALERT)", () => {
    const ctx = makeContext();

    const rFail = translateFrame(
      createTranslatorState(),
      {
        kind: "runtime",
        event: { type: "turn.completed", threadId: "t-ads", ok: false, provider: "claude" }
      },
      ctx,
      1000
    );
    expect(rFail.events).toEqual([
      {
        type: "agent_activity",
        payload: {
          source: "mausbot",
          robotId: "agent_06_ads_performance",
          phase: "error",
          label: "Lỗi: Lượt xử lý thất bại",
          ok: false,
          mood: "ALERT"
        }
      }
    ]);

    const rLimit = translateFrame(
      createTranslatorState(),
      {
        kind: "runtime",
        event: {
          type: "runtime.error",
          threadId: "t-ads",
          provider: "claude",
          limit: "engine",
          message: "Rate limit hit"
        }
      },
      ctx,
      1000
    );
    expect(rLimit.events).toEqual([
      {
        type: "agent_activity",
        payload: {
          source: "mausbot",
          robotId: "agent_06_ads_performance",
          phase: "error",
          label: "Hết hạn mức claude",
          ok: false,
          mood: "ALERT"
        }
      }
    ]);
  });

  it("Row 9: group with >= 2 running/queued bots -> 1 mausbot_meeting until room goes quiet", () => {
    const ctx = makeContext();
    const activeRoom: MausBotServerFrame = {
      kind: "group",
      group: {
        id: "grp-1",
        name: "Phòng chiến dịch Q4",
        working: true,
        queue: [
          { botId: "bot-chief", threadId: "g-t1", state: "running" },
          { botId: "bot-content", threadId: "g-t1", state: "queued" }
        ]
      }
    };

    const r1 = translateFrame(createTranslatorState(), activeRoom, ctx, 1000);
    expect(r1.events).toEqual([
      {
        type: "mausbot_meeting",
        payload: {
          robotIds: ["cao", "agent_03_content_matrix"],
          topic: "Phòng chiến dịch Q4"
        }
      }
    ]);

    // Still busy -> no duplicate meeting
    const r2 = translateFrame(r1.state, activeRoom, ctx, 2000);
    expect(r2.events).toEqual([]);

    // Room goes quiet
    const quietRoom: MausBotServerFrame = {
      kind: "group",
      group: {
        id: "grp-1",
        name: "Phòng chiến dịch Q4",
        working: false,
        queue: []
      }
    };
    const rQuiet = translateFrame(r2.state, quietRoom, ctx, 3000);
    expect(rQuiet.events).toEqual([]);

    // Active again -> triggers new meeting
    const r3 = translateFrame(rQuiet.state, activeRoom, ctx, 4000);
    expect(r3.events).toHaveLength(1);
    expect(r3.events[0]?.type).toBe("mausbot_meeting");
  });

  it("Row 10: bot idle -> STANDBY", () => {
    const res = translateFrame(
      createTranslatorState(),
      {
        kind: "bot",
        bot: {
          id: "bot-content",
          name: "Nội dung",
          threadId: "t-content",
          activity: "idle"
        }
      },
      makeContext(),
      1000
    );
    expect(res.events).toEqual([
      {
        type: "agent_activity",
        payload: {
          source: "mausbot",
          robotId: "agent_03_content_matrix",
          phase: "idle",
          label: "Đang chờ việc",
          ok: true,
          mood: "STANDBY"
        }
      }
    ]);
  });

  it("Privacy: never leaks message text, tool input/summary/output, delta text, or error details; truncates labels to <= 60 chars", () => {
    const ctx = makeContext();
    const secrets = [
      "SECRET_MSG_BODY_9911",
      "SECRET_TOOL_INPUT_SK_LIVE",
      "SECRET_SHELL_SUMMARY_TOKEN",
      "SECRET_TOOL_OUTPUT_CUSTOMER_PHONE",
      "SECRET_DELTA_STREAM_CONTENT",
      "SECRET_ERROR_STACK_API_KEY",
      "SECRET_REQ_COMMAND_PASSWORD"
    ];

    const frames: MausBotServerFrame[] = [
      {
        kind: "message",
        threadId: "t-content",
        message: { text: secrets[0] }
      },
      {
        kind: "runtime",
        event: {
          type: "item.started",
          itemType: "tool",
          threadId: "t-content",
          title: "mcp__srv__" + "a".repeat(80),
          input: secrets[1],
          summary: secrets[2]
        }
      },
      {
        kind: "runtime",
        event: {
          type: "item.completed",
          itemType: "tool",
          threadId: "t-content",
          ok: true,
          output: secrets[3]
        }
      },
      {
        kind: "runtime",
        event: {
          type: "content.delta",
          threadId: "t-content",
          delta: secrets[4]
        }
      },
      {
        kind: "runtime",
        event: {
          type: "runtime.error",
          threadId: "t-content",
          provider: "claude",
          message: secrets[5]
        }
      },
      {
        kind: "runtime",
        event: {
          type: "request.opened",
          threadId: "t-content",
          tool: "bash",
          summary: secrets[6],
          commandLine: secrets[6]
        }
      },
      {
        kind: "bot",
        bot: {
          id: "bot-content",
          name: "Nội dung",
          threadId: "t-content",
          tasks: [
            {
              threadId: "t-long",
              title: "Tiêu đề công việc rất dài vượt quá sáu mươi ký tự để kiểm tra cắt gọn đúng giới hạn quy định",
              openedBy: { botId: "bot-chief" }
            }
          ]
        }
      }
    ];

    let state = createTranslatorState();
    const allEvents = [];
    for (const f of frames) {
      const r = translateFrame(state, f, ctx, 5000);
      state = r.state;
      allEvents.push(...r.events);
    }

    const serialized = JSON.stringify(allEvents);
    for (const secret of secrets) {
      expect(serialized).not.toContain(secret);
    }

    expect(truncateLabel("x".repeat(90)).length).toBe(60);
    for (const evt of allEvents) {
      if ("label" in evt.payload) {
        expect(evt.payload.label.length).toBeLessThanOrEqual(60);
      }
      if ("topic" in evt.payload) {
        expect(evt.payload.topic.length).toBeLessThanOrEqual(60);
      }
    }
  });
});

describe("[B5] createWaitingOwnerDebouncer (3s delay with fake timers)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("cancels waitingOwner if the same robot receives another event within 3s, and emits after 3s otherwise", () => {
    vi.useFakeTimers();
    const emitted: TranslatedEvent[] = [];
    const debouncer = createWaitingOwnerDebouncer({
      delayMs: DEFAULT_WAITING_OWNER_DELAY_MS,
      onEmit: (evt) => emitted.push(evt)
    });

    const waitingCao: TranslatedEvent = {
      type: "agent_activity",
      payload: {
        source: "mausbot",
        robotId: "cao",
        phase: "waiting_owner",
        label: "Chờ Chủ duyệt",
        ok: true,
        mood: "ALERT",
        waitingOwner: true
      }
    };

    // Case 1: waitingOwner arrives, then 1s later cao gets another event -> waitingOwner is cancelled
    debouncer.handle(waitingCao);
    expect(emitted).toHaveLength(0);

    vi.advanceTimersByTime(1_000);
    expect(emitted).toHaveLength(0);

    debouncer.handle({
      type: "agent_activity",
      payload: {
        source: "mausbot",
        robotId: "cao",
        phase: "tool",
        label: "Đang dùng: coordinate_bots",
        ok: true,
        mood: "FOCUS"
      }
    });
    expect(emitted).toHaveLength(1);
    expect(emitted[0]?.payload).toMatchObject({ phase: "tool" });

    vi.advanceTimersByTime(5_000);
    expect(emitted).toHaveLength(1);

    // Case 2: waitingOwner arrives and an unrelated robot gets an event -> cao's timer still fires at 3000ms
    debouncer.handle(waitingCao);
    vi.advanceTimersByTime(1_500);
    debouncer.handle({
      type: "agent_activity",
      payload: {
        source: "mausbot",
        robotId: "agent_03_content_matrix",
        phase: "turn.started",
        label: "Đang nhận việc…",
        ok: true,
        mood: "FOCUS"
      }
    });
    expect(emitted).toHaveLength(2);

    vi.advanceTimersByTime(1_499);
    expect(emitted).toHaveLength(2);

    vi.advanceTimersByTime(1);
    expect(emitted).toHaveLength(3);
    expect(emitted[2]).toEqual(waitingCao);

    debouncer.cancelAll();
  });
});

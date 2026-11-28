import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

interface FakeClassList {
  contains: (cls: string) => boolean;
  add: (...cls: string[]) => void;
  remove: (...cls: string[]) => void;
  toggle: (cls: string, force?: boolean) => boolean;
}

interface FakeElement {
  id: string;
  tagName: string;
  className: string;
  classList: FakeClassList;
  textContent: string;
  value: string;
  title: string;
  type: string;
  disabled: boolean;
  dataset: Record<string, string>;
  style: Record<string, string> & {
    setProperty: (k: string, v: string) => void;
    removeProperty: (k: string) => void;
  };
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
  children: FakeElement[];
  firstChild: FakeElement | null;
  appendChild: (child: FakeElement) => FakeElement;
  removeChild: (child: FakeElement) => FakeElement;
  addEventListener: (event: string, fn: (ev?: Record<string, unknown>) => void) => void;
  dispatch: (event: string, ev?: Record<string, unknown>) => void;
  setAttribute: (k: string, v: string) => void;
  getAttribute: (k: string) => string | null;
  focus: () => void;
}

export function createFakeChatDom(viewportWidth = 1280) {
  const byId = new Map<string, FakeElement>();

  function makeElement(tagName: string, id = "", initialClasses = ""): FakeElement {
    const listeners = new Map<string, Array<(ev?: Record<string, unknown>) => void>>();
    const attrs = new Map<string, string>();
    const styleProps: Record<string, string> = {};
    const style = Object.assign(styleProps, {
      setProperty: (k: string, v: string) => {
        styleProps[k] = v;
      },
      removeProperty: (k: string) => {
        delete styleProps[k];
      }
    });

    const el: FakeElement = {
      id,
      tagName: tagName.toUpperCase(),
      className: initialClasses,
      classList: {
        contains: (cls) => el.className.split(/\s+/).filter(Boolean).includes(cls),
        add: (...clsList) => {
          const set = new Set(el.className.split(/\s+/).filter(Boolean));
          for (const c of clsList) if (c) set.add(c);
          el.className = Array.from(set).join(" ");
        },
        remove: (...clsList) => {
          const rm = new Set(clsList);
          el.className = el.className
            .split(/\s+/)
            .filter((c) => c && !rm.has(c))
            .join(" ");
        },
        toggle: (cls, force) => {
          const has = el.classList.contains(cls);
          const next = force === undefined ? !has : Boolean(force);
          if (next) el.classList.add(cls);
          else el.classList.remove(cls);
          return next;
        }
      },
      textContent: "",
      value: "",
      title: "",
      type: "",
      disabled: false,
      dataset: {},
      style,
      scrollTop: 0,
      scrollHeight: 0,
      clientHeight: 400,
      children: [],
      get firstChild() {
        return el.children[0] ?? null;
      },
      appendChild: (child) => {
        if (child.tagName === "#FRAGMENT") {
          for (const sub of [...child.children]) {
            el.children.push(sub);
          }
          child.children = [];
        } else {
          el.children.push(child);
        }
        if (el.id === "chat-messages") {
          // Simulate message heights (~120px per item) when items are appended
          el.scrollHeight = Math.max(el.clientHeight, el.children.length * 120);
        }
        return child;
      },
      removeChild: (child) => {
        const idx = el.children.indexOf(child);
        if (idx !== -1) el.children.splice(idx, 1);
        if (el.id === "chat-messages" && el.children.length === 0) {
          // Real browser resets scrollTop to 0 when container is emptied
          el.scrollHeight = 0;
          el.scrollTop = 0;
        }
        return child;
      },
      addEventListener: (event, fn) => {
        const arr = listeners.get(event) ?? [];
        arr.push(fn);
        listeners.set(event, arr);
      },
      dispatch: (event, ev = {}) => {
        for (const fn of listeners.get(event) ?? []) {
          fn(ev);
        }
      },
      setAttribute: (k, v) => attrs.set(k, v),
      getAttribute: (k) => attrs.get(k) ?? null,
      focus: () => undefined
    };

    if (id) byId.set(id, el);
    return el;
  }

  makeElement("aside", "chat-drawer", "chat-drawer");
  makeElement("button", "btn-toggle-chat", "btn btn-outline active-toggle");
  makeElement("button", "btn-close-chat", "btn-icon");
  makeElement("nav", "chat-bot-list", "chat-bot-list");
  makeElement("strong", "chat-active-bot-name");
  makeElement("span", "chat-active-activity", "chat-activity-pill hidden");
  makeElement("div", "chat-messages", "chat-messages");
  makeElement("button", "chat-new-msg-btn", "chat-new-msg-btn hidden");
  makeElement("p", "chat-error", "chat-error hidden");
  makeElement("textarea", "chat-input", "chat-input");
  makeElement("span", "chat-char-count", "muted-text");
  makeElement("button", "chat-send-btn", "btn btn-primary");
  makeElement("button", "btn-chat-refresh", "btn-icon");

  const doc = {
    hidden: false,
    getElementById: (id: string) => byId.get(id) ?? null,
    createElement: (tag: string) => makeElement(tag),
    createTextNode: (txt: string) => {
      const n = makeElement("#text");
      n.textContent = txt;
      return n;
    },
    createDocumentFragment: () => makeElement("#FRAGMENT"),
    addEventListener: () => undefined,
    removeEventListener: () => undefined
  };

  const win = {
    innerWidth: viewportWidth
  };

  return { doc, win, byId };
}

describe("[U1] Chat scroll preservation & floating 'Tin mới ↓' button", () => {
  const controllers: Array<{ destroy: () => void }> = [];

  afterEach(() => {
    while (controllers.length > 0) {
      controllers.pop()?.destroy();
    }
  });

  it("validates pure scroll decision helpers (dangOGanCuoi, nenCuonXuongCuoi, tinhScrollTopGiuCho)", async () => {
    const modUrl = pathToFileURL(path.resolve(process.cwd(), "office3d", "ui", "chat-panel.js")).href;
    const { dangOGanCuoi, nenCuonXuongCuoi, tinhScrollTopGiuCho } = (await import(modUrl)) as {
      dangOGanCuoi: (m: { scrollTop: number; scrollHeight: number; clientHeight: number }) => boolean;
      nenCuonXuongCuoi: (p: { ganCuoi: boolean; lyDo: string }) => boolean;
      tinhScrollTopGiuCho: (p: {
        prevScrollTop: number;
        prevScrollHeight: number;
        nextScrollHeight: number;
        nextClientHeight: number;
        matTinDau?: boolean;
      }) => number;
    };

    expect(dangOGanCuoi({ scrollTop: 520, scrollHeight: 1000, clientHeight: 400 })).toBe(true); // 80px from bottom
    expect(dangOGanCuoi({ scrollTop: 519, scrollHeight: 1000, clientHeight: 400 })).toBe(false); // 81px from bottom

    expect(nenCuonXuongCuoi({ ganCuoi: true, lyDo: "cap-nhat" })).toBe(true);
    expect(nenCuonXuongCuoi({ ganCuoi: false, lyDo: "cap-nhat" })).toBe(false);
    expect(nenCuonXuongCuoi({ ganCuoi: false, lyDo: "gui-tin" })).toBe(true);
    expect(nenCuonXuongCuoi({ ganCuoi: false, lyDo: "doi-bot" })).toBe(true);

    // Appending at end keeps exact top offset so reading position does not jump
    expect(
      tinhScrollTopGiuCho({
        prevScrollTop: 240,
        prevScrollHeight: 1200,
        nextScrollHeight: 1440,
        nextClientHeight: 400
      })
    ).toBe(240);

    // Sliding window dropping oldest message preserves distance from bottom
    expect(
      tinhScrollTopGiuCho({
        prevScrollTop: 240,
        prevScrollHeight: 1200,
        nextScrollHeight: 1320,
        nextClientHeight: 400,
        matTinDau: true
      })
    ).toBe(360);
  });

  it("keeps reading position & shows 'Tin mới ↓' when scrolled up, and auto-scrolls when near bottom, on Send, or on bot switch", async () => {
    const modUrl = pathToFileURL(path.resolve(process.cwd(), "office3d", "ui", "chat-panel.js")).href;
    const { createChatPanelController } = (await import(modUrl)) as {
      createChatPanelController: (opts: Record<string, unknown>) => {
        updateBots: (bots: unknown[], connected: boolean) => void;
        selectBot: (botId: string, opts?: Record<string, unknown>) => Promise<void>;
        handleChatMessageEvent: (payload: Record<string, unknown>) => void;
        destroy: () => void;
      };
    };

    const { doc, win, byId } = createFakeChatDom();
    const initialMsgsB1 = Array.from({ length: 10 }, (_, idx) => ({
      id: `m-${idx + 1}`,
      role: idx % 2 === 0 ? "user" : "bot",
      kind: "text",
      text: `Tin số ${idx + 1}`,
      at: 1_700_000_000_000 + idx * 1000
    }));
    const initialMsgsB2 = Array.from({ length: 8 }, (_, idx) => ({
      id: `b2-${idx + 1}`,
      role: "bot",
      kind: "text",
      text: `Tin bot 2 #${idx + 1}`,
      at: 1_700_000_000_000 + idx * 1000
    }));

    const fetchImpl = async (url: string, init?: RequestInit) => {
      if (url.startsWith("/api/chat/bot?botId=b-1")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ ok: true, threadId: "t-1", bot: { id: "b-1", name: "Trợ lý điều hành" }, messages: initialMsgsB1 })
        };
      }
      if (url.startsWith("/api/chat/bot?botId=b-2")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ ok: true, threadId: "t-2", bot: { id: "b-2", name: "Chốt sale" }, messages: initialMsgsB2 })
        };
      }
      if (url === "/api/chat/gui" && init?.method === "POST") {
        return {
          ok: true,
          status: 200,
          json: async () => ({ ok: true, botId: "b-1", sendId: "send-1", kyTu: 5 })
        };
      }
      return { ok: true, status: 200, json: async () => ({ ok: true, total: 0, byBot: {} }) };
    };

    const ctrl = createChatPanelController({ token: "tok", doc, win, fetchImpl });
    controllers.push(ctrl);

    ctrl.updateBots(
      [
        { id: "b-1", name: "Trợ lý điều hành", chiefOfStaff: true },
        { id: "b-2", name: "Chốt sale" }
      ],
      true
    );
    await ctrl.selectBot("b-1", { force: true });

    const messagesEl = byId.get("chat-messages")!;
    const newMsgBtn = byId.get("chat-new-msg-btn")!;
    const inputEl = byId.get("chat-input")!;
    const sendBtn = byId.get("chat-send-btn")!;

    // Initial load scrolled to bottom (10 items * 120 = 1200)
    expect(messagesEl.scrollHeight).toBe(1200);
    expect(messagesEl.scrollTop).toBe(1200);
    expect(newMsgBtn.classList.contains("hidden")).toBe(true);

    // 1. Owner scrolls up to middle (scrollTop = 240; gap to bottom = 1200 - 240 - 400 = 560 > 80)
    messagesEl.scrollTop = 240;
    ctrl.handleChatMessageEvent({
      botId: "b-1",
      threadId: "t-1",
      message: { id: "m-11", role: "bot", kind: "text", text: "Tin mới khi đang đọc giữa", at: Date.now() }
    });
    expect(messagesEl.scrollHeight).toBe(1320);
    expect(messagesEl.scrollTop).toBe(240); // Did NOT jump!
    expect(newMsgBtn.classList.contains("hidden")).toBe(false); // "Tin mới ↓" shown!

    // Clicking "Tin mới ↓" jumps to bottom and hides the button
    newMsgBtn.dispatch("click");
    expect(messagesEl.scrollTop).toBe(1320);
    expect(newMsgBtn.classList.contains("hidden")).toBe(true);

    // 2. Owner is near bottom (gap = 50px <= 80px) -> new message auto-scrolls to bottom
    messagesEl.scrollTop = 1320 - 400 - 50; // 870
    ctrl.handleChatMessageEvent({
      botId: "b-1",
      threadId: "t-1",
      message: { id: "m-12", role: "bot", kind: "text", text: "Tin mới khi ở gần cuối", at: Date.now() }
    });
    expect(messagesEl.scrollHeight).toBe(1440);
    expect(messagesEl.scrollTop).toBe(1440);
    expect(newMsgBtn.classList.contains("hidden")).toBe(true);

    // 3. Owner scrolls up again, then clicks Gửi -> scrolls to bottom & hides "Tin mới ↓"
    messagesEl.scrollTop = 180;
    ctrl.handleChatMessageEvent({
      botId: "b-1",
      threadId: "t-1",
      message: { id: "m-13", role: "bot", kind: "text", text: "Tin khác", at: Date.now() }
    });
    expect(newMsgBtn.classList.contains("hidden")).toBe(false);

    inputEl.value = "Câu trả lời của Chủ";
    inputEl.dispatch("input");
    sendBtn.dispatch("click");
    await new Promise((r) => setTimeout(r, 10));
    expect(messagesEl.scrollTop).toBe(messagesEl.scrollHeight);
    expect(newMsgBtn.classList.contains("hidden")).toBe(true);

    // 4. Owner scrolls up on b-1, then switches to bot b-2 -> scrolls to bottom of b-2
    messagesEl.scrollTop = 100;
    await ctrl.selectBot("b-2", { force: true });
    expect(messagesEl.scrollHeight).toBe(8 * 120);
    expect(messagesEl.scrollTop).toBe(messagesEl.scrollHeight);
    expect(newMsgBtn.classList.contains("hidden")).toBe(true);
  });
});

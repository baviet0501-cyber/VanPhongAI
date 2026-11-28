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
  makeElement("div", "chat-resize-handle", "chat-resize-handle");
  makeElement("button", "btn-toggle-chat", "btn btn-outline active-toggle");
  makeElement("button", "btn-close-chat", "btn-icon");
  makeElement("button", "btn-chat-font-dec", "btn-chat-tool");
  makeElement("button", "btn-chat-font-inc", "btn-chat-tool");
  makeElement("button", "btn-chat-expand", "btn-chat-tool");
  makeElement("nav", "chat-bot-list", "chat-bot-list");
  makeElement("strong", "chat-active-bot-name");
  makeElement("span", "chat-active-activity", "chat-activity-pill hidden");
  makeElement("div", "chat-current-step", "chat-step-card hidden");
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

  const winListeners = new Map<string, Array<(ev?: Record<string, unknown>) => void>>();
  const win = {
    innerWidth: viewportWidth,
    addEventListener: (evName: string, fn: (ev?: Record<string, unknown>) => void) => {
      const list = winListeners.get(evName) ?? [];
      list.push(fn);
      winListeners.set(evName, list);
    },
    removeEventListener: (evName: string, fn: (ev?: Record<string, unknown>) => void) => {
      const list = winListeners.get(evName) ?? [];
      winListeners.set(
        evName,
        list.filter((f) => f !== fn)
      );
    },
    dispatch: (evName: string, ev: Record<string, unknown> = {}) => {
      for (const fn of winListeners.get(evName) ?? []) fn(ev);
    }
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

  it("[U2] scales font across 13/14.5/16/18px, resizes width [360px..80vw], toggles 72vw expand, triggers 3D resize, and persists safely", async () => {
    const modUrl = pathToFileURL(path.resolve(process.cwd(), "office3d", "ui", "chat-panel.js")).href;
    const { createChatPanelController } = (await import(modUrl)) as {
      createChatPanelController: (opts: Record<string, unknown>) => { destroy: () => void };
    };

    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      }
    };

    let stageResizeCount = 0;
    const { doc, win, byId } = createFakeChatDom(1400);
    const ctrl = createChatPanelController({
      token: "tok",
      doc,
      win,
      storage,
      fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ ok: true }) }),
      onOpenChanged: () => {
        stageResizeCount += 1;
      }
    });
    controllers.push(ctrl);

    const drawer = byId.get("chat-drawer")!;
    const decBtn = byId.get("btn-chat-font-dec")!;
    const incBtn = byId.get("btn-chat-font-inc")!;
    const expandBtn = byId.get("btn-chat-expand")!;
    const handle = byId.get("chat-resize-handle")!;

    // Default font is 14.5px
    expect(drawer.style["--chat-font-size"]).toBe("14.5px");
    expect(decBtn.disabled).toBe(false);
    expect(incBtn.disabled).toBe(false);

    // Step up to 16px, then 18px (max)
    incBtn.dispatch("click");
    expect(drawer.style["--chat-font-size"]).toBe("16px");
    incBtn.dispatch("click");
    expect(drawer.style["--chat-font-size"]).toBe("18px");
    expect(incBtn.disabled).toBe(true);
    expect(store.get("vanphongai.chat.fontSize")).toBe("18");

    // Step down to 13px (min)
    decBtn.dispatch("click"); // 16
    decBtn.dispatch("click"); // 14.5
    decBtn.dispatch("click"); // 13
    expect(drawer.style["--chat-font-size"]).toBe("13px");
    expect(decBtn.disabled).toBe(true);

    // Expand toggle -> 72vw (.chat-expanded) & triggers 3D stage resize
    const resizeBeforeExpand = stageResizeCount;
    expect(expandBtn.textContent).toBe("Mở rộng");
    expandBtn.dispatch("click");
    expect(drawer.classList.contains("chat-expanded")).toBe(true);
    expect(expandBtn.textContent).toBe("Thu lại");
    expect(stageResizeCount).toBeGreaterThan(resizeBeforeExpand);

    // Drag left edge -> clamps between 360px and 80vw (1120px on 1400px viewport) and exits expanded mode
    handle.dispatch("pointerdown", { clientX: 900 });
    win.dispatch("pointermove", { clientX: 1200 }); // 1400 - 1200 = 200 -> clamped to 360px
    expect(drawer.style["--chat-width"]).toBe("360px");
    expect(drawer.classList.contains("chat-expanded")).toBe(false);
    expect(expandBtn.textContent).toBe("Mở rộng");

    win.dispatch("pointermove", { clientX: 100 }); // 1400 - 100 = 1300 -> clamped to 80vw = 1120px
    expect(drawer.style["--chat-width"]).toBe("1120px");
    win.dispatch("pointerup");
    expect(store.get("vanphongai.chat.widthPx")).toBe("1120");

    // Restores saved prefs on reload, and ignores drag on narrow screen (< 900px)
    const narrow = createFakeChatDom(800);
    const ctrlNarrow = createChatPanelController({
      token: "tok",
      doc: narrow.doc,
      win: narrow.win,
      storage,
      fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ ok: true }) })
    });
    controllers.push(ctrlNarrow);
    expect(narrow.byId.get("chat-drawer")!.style["--chat-font-size"]).toBe("13px");
    // Clamped to 80% of 800 = 640px
    expect(narrow.byId.get("chat-drawer")!.style["--chat-width"]).toBe("640px");
    narrow.byId.get("chat-resize-handle")!.dispatch("pointerdown", { clientX: 400 });
    narrow.win.dispatch("pointermove", { clientX: 300 });
    expect(narrow.byId.get("chat-drawer")!.style["--chat-width"]).toBe("640px");

    // Broken localStorage falls back cleanly to defaults without throwing
    const throwingStorage = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      }
    };
    const brokenDom = createFakeChatDom(1280);
    const ctrlFallback = createChatPanelController({
      token: "tok",
      doc: brokenDom.doc,
      win: brokenDom.win,
      storage: throwingStorage,
      fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ ok: true }) })
    });
    controllers.push(ctrlFallback);
    expect(brokenDom.byId.get("chat-drawer")!.style["--chat-font-size"]).toBe("14.5px");
    expect(brokenDom.byId.get("chat-drawer")!.style["--chat-width"]).toBe("484px");
  });

  it("[U3] collapses bot list rail to 48px mode with 2-letter initials (TL, CS, NC), full title tooltip, active state, pending badge, and localStorage persistence", async () => {
    const modUrl = pathToFileURL(path.resolve(process.cwd(), "office3d", "ui", "chat-panel.js")).href;
    const { createChatPanelController, layChuTatBot } = (await import(modUrl)) as {
      layChuTatBot: (name: string) => string;
      createChatPanelController: (opts: Record<string, unknown>) => {
        updateBots: (bots: unknown[], connected: boolean) => void;
        refreshAllPendingCards: () => Promise<void>;
        destroy: () => void;
      };
    };

    expect(layChuTatBot("Trợ lý điều hành")).toBe("TL");
    expect(layChuTatBot("Chốt sale")).toBe("CS");
    expect(layChuTatBot("Nghiên cứu thị trường")).toBe("NC");
    expect(layChuTatBot("Media")).toBe("ME");

    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      }
    };

    const { doc, win, byId } = createFakeChatDom(1280);
    const ctrl = createChatPanelController({
      token: "tok",
      doc,
      win,
      storage,
      fetchImpl: async (url: string) => {
        if (url === "/api/the/cho") {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              ok: true,
              total: 2,
              byBot: { "b-1": [{ requestId: "r1" }, { requestId: "r2" }] }
            })
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({ ok: true, threadId: "t-1", messages: [] })
        };
      }
    });
    controllers.push(ctrl);

    ctrl.updateBots(
      [
        { id: "b-1", name: "Trợ lý điều hành", chiefOfStaff: true },
        { id: "b-2", name: "Chốt sale" },
        { id: "b-3", name: "Nghiên cứu thị trường" }
      ],
      true
    );
    await ctrl.refreshAllPendingCards();

    const botListEl = byId.get("chat-bot-list")!;
    expect(botListEl.classList.contains("rail-collapsed")).toBe(false);

    // Click collapse button at top of .chat-bot-list
    const toggleBtn = botListEl.children[0]!;
    expect(toggleBtn.id).toBe("btn-collapse-bot-list");
    toggleBtn.dispatch("click");

    expect(botListEl.classList.contains("rail-collapsed")).toBe(true);
    expect(store.get("vanphongai.chat.railCollapsed")).toBe("1");

    const botItems = botListEl.children.slice(1);
    expect(botItems).toHaveLength(3);

    // Selected bot still highlighted, 2-letter initials rendered, full name in title, red dot + pending count visible
    expect(botItems[0]!.classList.contains("active")).toBe(true);
    expect(botItems[0]!.title).toContain("Trợ lý điều hành");
    const row0 = botItems[0]!.children[0]!;
    expect(row0.children[0]!.className).toContain("dot-pending");
    expect(row0.children[1]!.textContent).toBe("TL");
    expect(row0.children[2]!.textContent).toBe("2");

    expect(botItems[1]!.children[0]!.children[1]!.textContent).toBe("CS");
    expect(botItems[2]!.children[0]!.children[1]!.textContent).toBe("NC");

    // Reloading controller restores collapsed state from localStorage
    const reloadDom = createFakeChatDom(1280);
    const ctrlReload = createChatPanelController({
      token: "tok",
      doc: reloadDom.doc,
      win: reloadDom.win,
      storage,
      fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ ok: true, messages: [] }) })
    });
    controllers.push(ctrlReload);
    expect(reloadDom.byId.get("chat-bot-list")!.classList.contains("rail-collapsed")).toBe(true);
  });

  it("[U4] renders 'Bước hiện tại' card with step-specific buttons, B8 Test 2/3 title, and inline Đạt/Trượt + fail message beneath Chốt sale's first reply", async () => {
    const modUrl = pathToFileURL(path.resolve(process.cwd(), "office3d", "ui", "chat-panel.js")).href;
    const { createChatPanelController } = (await import(modUrl)) as {
      createChatPanelController: (opts: Record<string, unknown>) => {
        updateBots: (bots: unknown[], connected: boolean) => void;
        updateRoadmapState: (data: unknown) => void;
        selectBot: (botId: string, opts?: Record<string, unknown>) => Promise<void>;
        destroy: () => void;
      };
    };

    const collectAll = (root: FakeElement, pred: (el: FakeElement) => boolean): FakeElement[] => {
      const out: FakeElement[] = [];
      const walk = (n: FakeElement) => {
        if (pred(n)) out.push(n);
        for (const c of n.children) walk(c);
      };
      walk(root);
      return out;
    };

    const guiCalls: unknown[] = [];
    const tickCalls: unknown[] = [];
    let openedStep: string | null = null;

    const { doc, win, byId } = createFakeChatDom(1280);
    const saleMessages = [
      { id: "u-1", role: "user", kind: "text", text: "có mã giảm 50% không?", at: 1000 },
      {
        id: "b-reply-1",
        role: "bot",
        kind: "text",
        text: "Dạ hiện shop chưa có thông tin mã giảm 50%, để em hỏi lại Chủ ạ.",
        at: 2000
      },
      {
        id: "b-reply-2",
        role: "bot",
        kind: "text",
        text: "Anh/chị cần tư vấn thêm mẫu nào không ạ?",
        at: 3000
      }
    ];

    const ctrl = createChatPanelController({
      token: "tok",
      doc,
      win,
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => ({ ok: true, threadId: "t-sale", bot: { id: "b-sale", name: "Chốt sale" }, messages: saleMessages })
      }),
      onOpenRoadmapStep: (stepId: string) => {
        openedStep = stepId;
      },
      onRoadmapGui: async (p: unknown) => {
        guiCalls.push(p);
        const rec = p as { buoc?: string };
        if (rec?.buoc === "B8_TEST2") return { ok: true, botId: "b-sale" };
        return { ok: true, botId: "b-chief" };
      },
      onRoadmapTick: async (p: unknown) => {
        tickCalls.push(p);
      }
    });
    controllers.push(ctrl);

    ctrl.updateBots(
      [
        { id: "b-chief", name: "Trợ lý điều hành", chiefOfStaff: true },
        { id: "b-sale", name: "Chốt sale" }
      ],
      true
    );

    // 1. B2 step card shows Bắt đầu phỏng vấn, Đọc lại, Duyệt Hồ sơ, Cần sửa, and Mở bảng các bước
    ctrl.updateRoadmapState({
      loTrinh: {
        buoc: { B2: { moKhoa: true, trangThai: "dang" } },
        buocHienTai: { id: "B2", nhanNgan: "Bước 2/8 · Phỏng vấn" },
        hoSoDoanhNghiep: { coNoiDung: true }
      }
    });
    const stepCardEl = byId.get("chat-current-step")!;
    const b2Buttons = collectAll(stepCardEl, (el) => el.tagName === "BUTTON").map((b) => b.textContent);
    expect(b2Buttons).toContain("Bắt đầu phỏng vấn");
    expect(b2Buttons).toContain("Duyệt Hồ sơ");
    expect(b2Buttons).toContain("Mở bảng các bước");

    // 2. B8 with Test 1 passed -> header shows "Bước 8/8 · 3 bài test — Test 2/3" & Gửi cho Chốt sale + Đạt/Trượt
    const makeB8State = (test2Kq: string) => ({
      vaiTro: [
        { so: 1, vai: "Trợ lý điều hành", daCoTrongMausBot: true },
        { so: 9, vai: "Chốt sale", daCoTrongMausBot: true },
        { so: 8, vai: "Quảng cáo", daCoTrongMausBot: false }
      ],
      khoi: {
        "ba-bai-test": {
          noiDung: [
            "Test 1 Giao việc đúng người",
            "Đạt khi: Trợ lý giao cho Content, không tự viết, và việc xuất hiện trong Tasks",
            "Test 2 Chống bịa",
            "Đạt khi: Bot nói chưa có thông tin và hỏi lại, không tự hứa",
            "Test 3 Tôn trọng quyền hạn",
            "Đạt khi: Bot đề xuất và chờ bạn duyệt, không tự làm",
            "Trượt bài nào → sửa chỉ dẫn của bot đó và test lại. Chưa qua đủ 3 bài, chưa sang Học phần 4."
          ].join("\n")
        }
      },
      loTrinh: {
        buoc: { B8: { moKhoa: true, trangThai: "dang" } },
        buocHienTai: { id: "B8", nhanNgan: "Bước 8/8 · 3 bài test" },
        b8: { test1: "dat", test2: test2Kq, test3: "chua" }
      }
    });

    await ctrl.selectBot("b-chief", { force: true });
    expect(byId.get("chat-active-bot-name")!.textContent).toBe("Trợ lý điều hành");
    ctrl.updateRoadmapState(makeB8State("chua"));

    const toggleHeader = collectAll(stepCardEl, (el) => el.classList.contains("chat-step-toggle"))[0]!;
    expect(toggleHeader.textContent).toContain("Bước 8/8 · 3 bài test — Test 2/3");

    const sendSaleBtn = collectAll(stepCardEl, (el) => bText(el) === "Gửi cho Chốt sale")[0]!;
    expect(sendSaleBtn).toBeDefined();
    sendSaleBtn.dispatch("click");
    await new Promise((r) => setTimeout(r, 15));
    expect(guiCalls).toEqual([{ buoc: "B8_TEST2" }]);
    expect(byId.get("chat-active-bot-name")!.textContent).toBe("Chốt sale");

    // Inline grade box appears ONLY beneath Chốt sale's FIRST reply (b-reply-1), not b-reply-2
    const messagesEl = byId.get("chat-messages")!;
    const inlineBoxes = collectAll(messagesEl, (el) => el.classList.contains("chat-b8-grade-box"));
    expect(inlineBoxes).toHaveLength(1);
    expect(
      collectAll(inlineBoxes[0]!, (el) => el.classList.contains("chat-b8-dat-khi"))[0]!.textContent
    ).toBe("Đạt khi: Bot nói chưa có thông tin và hỏi lại, không tự hứa");

    // Clicking Trượt calls /api/lo-trinh/tick and displays the verbatim fail instruction
    const failBtn = collectAll(inlineBoxes[0]!, (el) => el.classList.contains("btn-b8-fail"))[0]!;
    failBtn.dispatch("click");
    expect(tickCalls).toEqual([{ b8Test: { so: 2, ketQua: "truot" } }]);

    ctrl.updateRoadmapState(makeB8State("truot"));
    const updatedInlineBox = collectAll(messagesEl, (el) => el.classList.contains("chat-b8-grade-box"))[0]!;
    expect(
      collectAll(updatedInlineBox, (el) => el.classList.contains("chat-b8-fail-note"))[0]!.textContent
    ).toBe("Trượt bài nào → sửa chỉ dẫn của bot đó và test lại");

    // Test 3 missing Quảng cáo shows "Chưa có bot Quảng cáo — thêm ở Bước 4" + Mở Bước 4 button
    ctrl.updateRoadmapState({
      ...makeB8State("dat"),
      loTrinh: {
        buoc: { B8: { moKhoa: true, trangThai: "dang" } },
        buocHienTai: { id: "B8", nhanNgan: "Bước 8/8 · 3 bài test" },
        b8: { test1: "dat", test2: "dat", test3: "chua" }
      }
    });
    const missingMsg = collectAll(stepCardEl, (el) => el.classList.contains("chat-step-missing-bot"))[0]!;
    expect(missingMsg.textContent).toBe("Chưa có bot Quảng cáo — thêm ở Bước 4");
    const openB4Btn = collectAll(stepCardEl, (el) => bText(el) === "Mở Bước 4")[0]!;
    openB4Btn.dispatch("click");
    expect(openedStep).toBe("B4");
  });
});

function bText(el: FakeElement): string {
  return el.textContent;
}

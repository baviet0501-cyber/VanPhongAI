import { renderBasicMarkdown } from './chat-markdown.js';
import {
  chonBaiTestDangLam,
  findFirstBotReplyForB8Test,
  parseKhoi18Tests,
  renderCurrentStepCard,
  renderInlineB8GradeBox
} from './chat-step-card.js';
import {
  mergeSelectedSuggestions,
  parseMessageSuggestions
} from './chat-suggestions.js';

const MAX_CHAT_CHARS = 8000;
const CHAR_COUNT_WARN_THRESHOLD = 7000;
const MIN_GET_INTERVAL_MS = 2000;
const FALLBACK_POLL_INTERVAL_MS = 3500;
export const GAN_CUOI_NGUONG_PX = 80;
export const DEFAULT_CHAT_FONT_SIZE = 14.5;
export const DEFAULT_CHAT_WIDTH_PX = 484;
export const MIN_CHAT_WIDTH_PX = 360;
const PREF_WIDTH_KEY = 'vanphongai.chat.widthPx';
const PREF_EXPANDED_KEY = 'vanphongai.chat.expanded';
const PREF_RAIL_COLLAPSED_KEY = 'vanphongai.chat.railCollapsed';
const PREF_STEP_CARD_COLLAPSED_KEY = 'vanphongai.chat.stepCardCollapsed';

export function layChuTatBot(rawName) {
  const clean = String(rawName ?? '').trim();
  if (!clean) return '??';
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0] || ''}${words[1][0] || ''}`.toLocaleUpperCase('vi');
  }
  return Array.from(words[0]).slice(0, 2).join('').toLocaleUpperCase('vi');
}

export function clampChatWidth(rawWidth, viewportWidth = 1280) {
  const vw = Math.max(MIN_CHAT_WIDTH_PX, Number(viewportWidth) || 1280);
  const maxWidth = Math.max(MIN_CHAT_WIDTH_PX, Math.floor(vw * 0.8));
  const num = Math.round(Number(rawWidth) || DEFAULT_CHAT_WIDTH_PX);
  return Math.min(Math.max(MIN_CHAT_WIDTH_PX, num), maxWidth);
}

export function dangOGanCuoi(metrics, nguongPx = GAN_CUOI_NGUONG_PX) {
  const scrollHeight = Number(metrics?.scrollHeight) || 0;
  const clientHeight = Number(metrics?.clientHeight) || 0;
  const scrollTop = Number(metrics?.scrollTop) || 0;
  if (scrollHeight <= clientHeight) return true;
  return scrollHeight - scrollTop - clientHeight <= nguongPx;
}

export function nenCuonXuongCuoi({ ganCuoi, lyDo } = {}) {
  if (lyDo === 'gui-tin' || lyDo === 'doi-bot' || lyDo === 'bam-tin-moi') {
    return true;
  }
  return Boolean(ganCuoi);
}

/**
 * Giữ nguyên chỗ Chủ đang đọc khi dựng lại danh sách tin:
 * - Bình thường tin mới nối vào cuối (matTinDau = false) nên toạ độ từ đỉnh của các tin đang đọc không đổi -> giữ prevScrollTop.
 * - Khi cửa sổ giới hạn tin làm rơi tin đầu (matTinDau = true) -> giữ khoảng cách tới đáy cũ.
 */
export function tinhScrollTopGiuCho({
  prevScrollTop = 0,
  prevScrollHeight = 0,
  nextScrollHeight = 0,
  nextClientHeight = 0,
  matTinDau = false
} = {}) {
  const maxScroll = Math.max(0, Number(nextScrollHeight) - Number(nextClientHeight));
  const rawTarget = matTinDau
    ? Number(nextScrollHeight) - (Number(prevScrollHeight) - Number(prevScrollTop))
    : Number(prevScrollTop);
  return Math.min(Math.max(0, rawTarget), maxScroll);
}

function isCardPendingClient(card) {
  return Boolean(
    card &&
      typeof card.requestId === 'string' &&
      card.requestId.trim().length > 0 &&
      !card.answered &&
      !card.dismissed &&
      !card.expired &&
      !card.stopped &&
      !card.autoApplied
  );
}

function formatActivityText(msg) {
  if (msg.tool?.label) return msg.tool.label;
  if (msg.tool?.title) return `Đang dùng: ${msg.tool.title}`;
  if (msg.tool?.name) return `Đang dùng: ${msg.tool.name}`;
  if (typeof msg.text === 'string' && msg.text.trim()) {
    const first = msg.text.trim().split('\n')[0];
    return first.length > 72 ? `${first.slice(0, 71)}…` : first;
  }
  return 'Đang xử lý…';
}

function formatMessageTime(at) {
  if (!Number.isFinite(Number(at))) return '';
  try {
    const d = new Date(Number(at));
    return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function computeMessagesSignature(list) {
  if (!Array.isArray(list) || list.length === 0) {
    return { count: 0, firstId: '', lastId: '' };
  }
  return {
    count: list.length,
    firstId: String(list[0]?.id || ''),
    lastId: String(list[list.length - 1]?.id || '')
  };
}

export function renderCardNode(msg, opts = {}) {
  const doc = opts.doc || document;
  const botId = opts.botId || '';
  const threadId = opts.threadId || '';
  const busy = Boolean(opts.busy);
  const onSubmit = opts.onSubmit || (() => undefined);

  const card = msg.card || {};
  const isPending = isCardPendingClient(card);
  const box = doc.createElement('div');
  box.className = `chat-card${isPending ? ' pending' : ' settled'}`;

  const head = doc.createElement('div');
  head.className = 'chat-card-head';
  const title = doc.createElement('strong');
  title.textContent = card.title || (card.requestType === 'question' ? 'Câu hỏi' : 'Cần duyệt');
  const badge = doc.createElement('span');
  badge.className = `chat-card-badge${isPending ? ' pending' : ''}`;
  badge.textContent = isPending
    ? 'Chờ bạn'
    : card.answeredText || card.answered || (card.dismissed ? 'Đã bỏ qua' : 'Đã xử lý');
  head.appendChild(title);
  head.appendChild(badge);
  box.appendChild(head);

  if (card.subtitle) {
    const sub = doc.createElement('p');
    sub.className = 'chat-card-sub';
    sub.textContent = card.subtitle;
    box.appendChild(sub);
  }

  if (card.tool && !card.loaiDeXuat) {
    const toolEl = doc.createElement('div');
    toolEl.className = 'chat-card-tool';
    toolEl.textContent = `Công cụ: ${card.tool}`;
    box.appendChild(toolEl);
  }

  if (isPending) {
    if (card.loaiDeXuat) {
      const noteEl = doc.createElement('p');
      noteEl.className = 'chat-card-mausbot-note';
      noteEl.textContent = 'Đề xuất này cần mở OpenMausBot để xem đủ và duyệt';
      box.appendChild(noteEl);

      const actions = doc.createElement('div');
      actions.className = 'chat-card-actions';
      const denyBtn = doc.createElement('button');
      denyBtn.type = 'button';
      denyBtn.className = 'btn-card-deny';
      denyBtn.textContent = 'Từ chối';
      denyBtn.disabled = busy;
      denyBtn.addEventListener('click', () => {
        void onSubmit({
          botId,
          threadId,
          requestId: card.requestId,
          behavior: 'deny'
        });
      });
      actions.appendChild(denyBtn);
      box.appendChild(actions);
    } else if (card.requestType === 'question') {
      const hasOptions = Array.isArray(card.options) && card.options.length > 0;
      if (hasOptions) {
        const optsRow = doc.createElement('div');
        optsRow.className = 'chat-card-options';
        for (const opt of card.options) {
          const optBtn = doc.createElement('button');
          optBtn.type = 'button';
          optBtn.className = 'chat-card-opt-btn';
          optBtn.disabled = busy;
          optBtn.textContent = opt;
          optBtn.addEventListener('click', () => {
            void onSubmit({
              botId,
              threadId,
              requestId: card.requestId,
              behavior: 'answer',
              message: opt
            });
          });
          optsRow.appendChild(optBtn);
        }
        box.appendChild(optsRow);
      }

      if (!card.fixedOptions) {
        const ansRow = doc.createElement('div');
        ansRow.className = 'chat-card-answer-row';
        const ansInput = doc.createElement('input');
        ansInput.type = 'text';
        ansInput.className = 'chat-card-answer-input';
        ansInput.placeholder = 'Hoặc tự gõ câu trả lời…';
        ansInput.disabled = busy;
        const ansBtn = doc.createElement('button');
        ansBtn.type = 'button';
        ansBtn.className = 'btn btn-primary btn-xs';
        ansBtn.textContent = 'Trả lời';
        ansBtn.disabled = busy;
        const sendAns = () => {
          const val = ansInput.value.trim();
          if (!val) return;
          void onSubmit({
            botId,
            threadId,
            requestId: card.requestId,
            behavior: 'answer',
            message: val
          });
        };
        ansBtn.addEventListener('click', sendAns);
        ansInput.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter') {
            ev.preventDefault();
            sendAns();
          }
        });
        ansRow.appendChild(ansInput);
        ansRow.appendChild(ansBtn);
        box.appendChild(ansRow);
      }

      const actions = doc.createElement('div');
      actions.className = 'chat-card-actions';
      const denyBtn = doc.createElement('button');
      denyBtn.type = 'button';
      denyBtn.className = 'btn-card-deny';
      denyBtn.textContent = 'Từ chối';
      denyBtn.disabled = busy;
      denyBtn.addEventListener('click', () => {
        void onSubmit({
          botId,
          threadId,
          requestId: card.requestId,
          behavior: 'deny'
        });
      });
      actions.appendChild(denyBtn);
      box.appendChild(actions);
    } else {
      const actions = doc.createElement('div');
      actions.className = 'chat-card-actions';

      const allowBtn = doc.createElement('button');
      allowBtn.type = 'button';
      allowBtn.className = 'btn-card-allow';
      allowBtn.textContent = 'Duyệt';
      allowBtn.disabled = busy;
      allowBtn.addEventListener('click', () => {
        void onSubmit({
          botId,
          threadId,
          requestId: card.requestId,
          behavior: 'allow'
        });
      });

      const denyBtn = doc.createElement('button');
      denyBtn.type = 'button';
      denyBtn.className = 'btn-card-deny';
      denyBtn.textContent = 'Từ chối';
      denyBtn.disabled = busy;
      denyBtn.addEventListener('click', () => {
        void onSubmit({
          botId,
          threadId,
          requestId: card.requestId,
          behavior: 'deny'
        });
      });

      actions.appendChild(allowBtn);
      actions.appendChild(denyBtn);
      box.appendChild(actions);
    }
  }

  return box;
}

export function createChatPanelController(options) {
  const doc = options?.doc || document;
  const win = options?.win || window;
  const fetchFn = options?.fetchImpl || fetch;
  const getStorage = () => {
    if (options && 'storage' in options) return options.storage;
    try {
      return win?.localStorage || null;
    } catch {
      return null;
    }
  };
  const readPref = (key) => {
    try {
      const st = getStorage();
      return st ? st.getItem(key) : null;
    } catch {
      return null;
    }
  };
  const writePref = (key, val) => {
    try {
      const st = getStorage();
      if (st) st.setItem(key, String(val));
    } catch {
      // Ignore storage quota or security errors
    }
  };

  const token = options?.token || '';
  const onBanner = options?.onBanner || (() => undefined);
  const onOpenChanged = options?.onOpenChanged || (() => undefined);
  const onPendingChanged = options?.onPendingChanged || (() => undefined);
  const onAnswerCard = options?.onAnswerCard || null;
  const onOpenRoadmapStep = options?.onOpenRoadmapStep || (() => undefined);
  const onRoadmapGui = options?.onRoadmapGui || null;
  const onRoadmapTick = options?.onRoadmapTick || null;
  const onRoadmapHp6 = options?.onRoadmapHp6 || null;
  const onRoadmapReload = options?.onRoadmapReload || null;

  const drawerEl = doc.getElementById('chat-drawer');
  const resizeHandleEl = doc.getElementById('chat-resize-handle');
  const toggleBtn = doc.getElementById('btn-toggle-chat');
  const closeBtn = doc.getElementById('btn-close-chat');
  const expandBtn = doc.getElementById('btn-chat-expand');
  const botListEl = doc.getElementById('chat-bot-list');
  const activeBotNameEl = doc.getElementById('chat-active-bot-name');
  const activeActivityEl = doc.getElementById('chat-active-activity');
  const currentStepEl = doc.getElementById('chat-current-step');
  const messagesEl = doc.getElementById('chat-messages');
  const newMsgBtn = doc.getElementById('chat-new-msg-btn');
  const errorEl = doc.getElementById('chat-error');
  const inputEl = doc.getElementById('chat-input');
  const charCountEl = doc.getElementById('chat-char-count');
  const sendBtn = doc.getElementById('chat-send-btn');
  const refreshBtn = doc.getElementById('btn-chat-refresh');

  let isOpen = (win?.innerWidth ?? 1280) >= 960;
  let bots = [];
  let selectedBotId = null;
  let isConnected = false;
  let sending = false;
  let pendingSwitchScrollBotId = null;
  let hasUnreadBelow = false;

  let chatWidthPx = clampChatWidth(
    readPref(PREF_WIDTH_KEY) ?? DEFAULT_CHAT_WIDTH_PX,
    win?.innerWidth ?? 1280
  );
  let isExpanded = readPref(PREF_EXPANDED_KEY) === '1';
  let isRailCollapsed = readPref(PREF_RAIL_COLLAPSED_KEY) === '1';
  let isStepCardCollapsed = readPref(PREF_STEP_CARD_COLLAPSED_KEY) === '1';
  let isDraggingWidth = false;
  let roadmapStateData = null;
  let b8SelectedTestSo = null;
  let lastB8AutoSo = null;
  let stepActionBusy = false;

  function applyRailCollapsed(persist = false) {
    botListEl?.classList.toggle('rail-collapsed', isRailCollapsed);
    if (persist) {
      writePref(PREF_RAIL_COLLAPSED_KEY, isRailCollapsed ? '1' : '0');
    }
  }

  function applyBaseFontSize() {
    drawerEl?.style?.setProperty?.('--chat-font-size', `${DEFAULT_CHAT_FONT_SIZE}px`);
  }

  function applyWidthPreference(persist = false) {
    chatWidthPx = clampChatWidth(chatWidthPx, win?.innerWidth ?? 1280);
    drawerEl?.style?.setProperty?.('--chat-width', `${chatWidthPx}px`);
    drawerEl?.classList.toggle('chat-expanded', isExpanded);
    if (expandBtn) {
      expandBtn.textContent = isExpanded ? 'Thu lại' : 'Mở rộng';
    }
    if (persist) {
      writePref(PREF_WIDTH_KEY, chatWidthPx);
      writePref(PREF_EXPANDED_KEY, isExpanded ? '1' : '0');
    }
    onOpenChanged(isOpen);
  }

  const messagesByBot = new Map();
  const renderedSigByBot = new Map();
  const threadIdByBot = new Map();
  const activityByBot = new Map();
  const lastFetchAtByBot = new Map();
  const lastSseAtByBot = new Map();
  const pendingCountByBot = new Map();
  const selectedSuggestionsByMsg = new Map();
  const answeringRequests = new Set();

  function syncNewMsgBtn() {
    if (!newMsgBtn) return;
    newMsgBtn.classList.toggle('hidden', !hasUnreadBelow);
  }

  function setUnreadBelow(nextVal) {
    hasUnreadBelow = Boolean(nextVal);
    syncNewMsgBtn();
  }

  function notifyPendingCounts() {
    let total = 0;
    const byBotCounts = {};
    for (const [bid, cnt] of pendingCountByBot.entries()) {
      if (cnt > 0) {
        byBotCounts[bid] = cnt;
        total += cnt;
      }
    }
    onPendingChanged({ total, byBotCounts });
  }

  async function submitCardResponse(reqPayload) {
    if (!reqPayload?.botId || !reqPayload?.requestId || !reqPayload?.behavior) return;
    if (answeringRequests.has(reqPayload.requestId)) return;

    if (typeof onAnswerCard === 'function') {
      await onAnswerCard(reqPayload);
      return;
    }

    answeringRequests.add(reqPayload.requestId);
    showChatError('');
    renderMessages({ lyDo: 'cap-nhat' });
    try {
      const res = await fetchFn('/api/the/tra-loi', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-vanphongai-token': token,
          'X-VanPhongAI': '1'
        },
        body: JSON.stringify(reqPayload)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        showChatError(data.error || `Không trả lời được thẻ (${res.status}).`);
        return;
      }
      const label =
        reqPayload.behavior === 'allow'
          ? 'Đã duyệt thẻ.'
          : reqPayload.behavior === 'deny'
            ? 'Đã từ chối thẻ.'
            : 'Đã gửi câu trả lời thẻ.';
      onBanner(label, 3000);
      await fetchBotMessages(reqPayload.botId, { force: true });
      await refreshAllPendingCards();
    } catch {
      showChatError('Lỗi kết nối tới máy chủ VanPhongAI khi trả lời thẻ.');
    } finally {
      answeringRequests.delete(reqPayload.requestId);
      renderMessages({ lyDo: 'cap-nhat' });
    }
  }

  async function refreshAllPendingCards() {
    try {
      const res = await fetchFn('/api/the/cho');
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) return;
      pendingCountByBot.clear();
      const byBot = data.byBot && typeof data.byBot === 'object' ? data.byBot : {};
      for (const [bid, cards] of Object.entries(byBot)) {
        if (Array.isArray(cards) && cards.length > 0) {
          pendingCountByBot.set(bid, cards.length);
        }
      }
      renderBotList();
      notifyPendingCounts();
    } catch {
      // Wait for next SSE update
    }
  }

  let pollTimer = null;

  function setDrawerOpen(nextOpen) {
    isOpen = Boolean(nextOpen);
    if (drawerEl) {
      drawerEl.classList.toggle('collapsed', !isOpen);
    }
    if (toggleBtn) {
      toggleBtn.classList.toggle('active-toggle', isOpen);
    }
    onOpenChanged(isOpen);
  }

  function showChatError(msg) {
    if (!errorEl) return;
    if (!msg) {
      errorEl.textContent = '';
      errorEl.classList.add('hidden');
      return;
    }
    errorEl.textContent = msg;
    errorEl.classList.remove('hidden');
  }

  function sortedBots() {
    return [...bots].sort((a, b) => {
      if (Boolean(a.chiefOfStaff) !== Boolean(b.chiefOfStaff)) {
        return a.chiefOfStaff ? -1 : 1;
      }
      return String(a.name || '').localeCompare(String(b.name || ''), 'vi');
    });
  }

  function recomputePendingForBot(botId) {
    const list = messagesByBot.get(botId) || [];
    let count = 0;
    for (const m of list) {
      if (isCardPendingClient(m.card)) count += 1;
    }
    pendingCountByBot.set(botId, count);
    return count;
  }

  function renderBotList() {
    if (!botListEl) return;
    applyRailCollapsed(false);
    while (botListEl.firstChild) botListEl.removeChild(botListEl.firstChild);

    const railToggleBtn = doc.createElement('button');
    railToggleBtn.type = 'button';
    railToggleBtn.id = 'btn-collapse-bot-list';
    railToggleBtn.className = 'chat-rail-toggle';
    const toggleLabel = isRailCollapsed
      ? 'Mở rộng cột danh sách bot'
      : 'Thu gọn cột danh sách bot';
    railToggleBtn.setAttribute('aria-expanded', isRailCollapsed ? 'false' : 'true');
    railToggleBtn.setAttribute('aria-label', toggleLabel);
    railToggleBtn.title = toggleLabel;

    const createSvgEl = (tag) =>
      typeof doc.createElementNS === 'function'
        ? doc.createElementNS('http://www.w3.org/2000/svg', tag)
        : doc.createElement(tag);
    const iconSvg = createSvgEl('svg');
    iconSvg.setAttribute('width', '14');
    iconSvg.setAttribute('height', '14');
    iconSvg.setAttribute('viewBox', '0 0 24 24');
    iconSvg.setAttribute('fill', 'none');
    iconSvg.setAttribute('stroke', 'currentColor');
    iconSvg.setAttribute('stroke-width', '2');
    iconSvg.setAttribute('stroke-linecap', 'round');
    iconSvg.setAttribute('stroke-linejoin', 'round');
    iconSvg.setAttribute('aria-hidden', 'true');
    const iconRect = createSvgEl('rect');
    iconRect.setAttribute('x', '3');
    iconRect.setAttribute('y', '3');
    iconRect.setAttribute('width', '18');
    iconRect.setAttribute('height', '18');
    iconRect.setAttribute('rx', '2');
    const iconDivider = createSvgEl('line');
    iconDivider.setAttribute('x1', '9');
    iconDivider.setAttribute('y1', '3');
    iconDivider.setAttribute('x2', '9');
    iconDivider.setAttribute('y2', '21');
    iconSvg.appendChild(iconRect);
    iconSvg.appendChild(iconDivider);
    railToggleBtn.appendChild(iconSvg);

    if (!isRailCollapsed) {
      const labelSpan = doc.createElement('span');
      labelSpan.textContent = 'Thu gọn';
      railToggleBtn.appendChild(labelSpan);
    }

    railToggleBtn.addEventListener('click', () => {
      isRailCollapsed = !isRailCollapsed;
      applyRailCollapsed(true);
      renderBotList();
    });
    botListEl.appendChild(railToggleBtn);

    const list = sortedBots();
    if (list.length === 0) {
      const empty = doc.createElement('div');
      empty.className = 'chat-empty-rail';
      empty.textContent = isRailCollapsed ? '—' : isConnected ? 'Chưa có bot' : 'Chưa mở';
      botListEl.appendChild(empty);
      return;
    }

    for (const bot of list) {
      const item = doc.createElement('button');
      item.type = 'button';
      item.className = `chat-bot-item${bot.id === selectedBotId ? ' active' : ''}`;
      item.dataset.botId = bot.id;

      const pending = pendingCountByBot.get(bot.id) || 0;
      const act = activityByBot.get(bot.id);
      const isWaiting = pending > 0 || bot.activity === 'waiting-on-you';
      const isWorking = Boolean(act?.busy) || bot.activity === 'working';

      let dotClass = 'dot-ready';
      let statusHint = bot.chiefOfStaff ? 'Cửa chính · Sẵn sàng' : 'Sẵn sàng';
      if (isWaiting) {
        dotClass = 'dot-pending';
        statusHint = pending > 0 ? `${pending} thẻ chờ bạn trả lời` : 'Chờ bạn duyệt';
      } else if (isWorking) {
        dotClass = 'dot-working';
        statusHint = act?.label || 'Đang làm việc…';
      } else if (bot.chiefOfStaff) {
        dotClass = 'dot-chief';
      }

      const fullName = bot.name || bot.id;
      item.title = `${fullName} — ${statusHint}`;

      const row = doc.createElement('div');
      row.className = 'chat-bot-item-row';

      const stateDot = doc.createElement('span');
      stateDot.className = `chat-state-dot ${dotClass}`;
      row.appendChild(stateDot);

      const nameSpan = doc.createElement('span');
      nameSpan.className = 'chat-bot-item-name';
      nameSpan.textContent = isRailCollapsed ? layChuTatBot(fullName) : fullName;
      row.appendChild(nameSpan);

      if (pending > 0) {
        const badge = doc.createElement('span');
        badge.className = 'chat-pending-count';
        badge.textContent = String(pending);
        row.appendChild(badge);
      }

      item.appendChild(row);
      item.addEventListener('click', () => {
        void selectBot(bot.id);
      });
      botListEl.appendChild(item);
    }
  }

  function renderStepBar() {
    if (!currentStepEl) return;
    while (currentStepEl.firstChild) currentStepEl.removeChild(currentStepEl.firstChild);
    const lt = roadmapStateData?.loTrinh;
    if (!lt) {
      currentStepEl.classList.add('hidden');
      return;
    }
    const allDone =
      lt.buoc?.['HP6-LICH']?.trangThai === 'xong' &&
      lt.buocHienTai?.daXong >= lt.buocHienTai?.tongBuocChinh;
    if (allDone) {
      currentStepEl.classList.add('hidden');
      return;
    }
    currentStepEl.classList.remove('hidden');

    const runStepAction = async (fn) => {
      if (stepActionBusy || typeof fn !== 'function') return;
      stepActionBusy = true;
      showChatError('');
      renderStepBar();
      try {
        await fn();
      } catch (err) {
        showChatError(err instanceof Error ? err.message : 'Thao tác Lộ trình gặp lỗi.');
      } finally {
        stepActionBusy = false;
        renderStepBar();
      }
    };

    currentStepEl.appendChild(
      renderCurrentStepCard({
        doc,
        stateData: roadmapStateData,
        collapsed: isStepCardCollapsed,
        b8SelectedSo: b8SelectedTestSo,
        busy: stepActionBusy,
        onToggleCollapse: (nextCollapsed) => {
          isStepCardCollapsed = Boolean(nextCollapsed);
          writePref(PREF_STEP_CARD_COLLAPSED_KEY, isStepCardCollapsed ? '1' : '0');
          renderStepBar();
        },
        onSelectB8Test: (so) => {
          b8SelectedTestSo = so;
          renderStepBar();
        },
        onOpenModal: (stepId) => {
          onOpenRoadmapStep(stepId);
        },
        onGui: (payload) =>
          runStepAction(async () => {
            if (onRoadmapGui) {
              const res = await onRoadmapGui(payload);
              if (res?.botId) {
                await selectBot(res.botId, { openDrawer: true, focusInput: true, force: true });
              }
            }
          }),
        onTick: (payload) =>
          runStepAction(async () => {
            if (onRoadmapTick) {
              await onRoadmapTick(payload);
            }
          }),
        onCreateHp6Schedules: () =>
          runStepAction(async () => {
            if (onRoadmapHp6) {
              await onRoadmapHp6();
            } else {
              onOpenRoadmapStep('HP6-LICH');
            }
          }),
        onReload: () =>
          runStepAction(async () => {
            if (onRoadmapReload) await onRoadmapReload();
          })
      })
    );
  }

  function updateRoadmapState(nextData) {
    roadmapStateData = nextData || null;
    const b8 = roadmapStateData?.loTrinh?.b8;
    const autoSo = chonBaiTestDangLam(b8);
    if (!b8SelectedTestSo || autoSo !== lastB8AutoSo) {
      b8SelectedTestSo = autoSo;
    }
    lastB8AutoSo = autoSo;
    renderStepBar();
    if (selectedBotId) {
      renderMessages({ lyDo: 'cap-nhat' });
    }
  }

  function renderActiveHeader() {
    const bot = bots.find((b) => b.id === selectedBotId);
    if (activeBotNameEl) {
      activeBotNameEl.textContent = bot ? bot.name : 'Chọn nhân sự';
    }
    if (activeActivityEl) {
      const act = selectedBotId ? activityByBot.get(selectedBotId) : null;
      const label =
        act?.label ||
        (bot?.activity === 'waiting-on-you'
          ? 'Chờ bạn'
          : bot?.activity === 'working'
            ? 'Đang làm…'
            : '');
      if (label) {
        activeActivityEl.textContent = label;
        activeActivityEl.classList.remove('hidden');
      } else {
        activeActivityEl.textContent = '';
        activeActivityEl.classList.add('hidden');
      }
    }
  }

  function renderPendingCardNode(msg) {
    const card = msg.card;
    const busy = Boolean(card?.requestId && answeringRequests.has(card.requestId));
    const threadId = threadIdByBot.get(selectedBotId) || '';
    return renderCardNode(msg, {
      doc,
      botId: selectedBotId,
      threadId,
      busy,
      onSubmit: (reqPayload) => submitCardResponse(reqPayload)
    });
  }

  function renderBotMessageWithSuggestions(bubble, msg) {
    const parsed = parseMessageSuggestions(msg.text || '');
    if (parsed.suggestionGroupCount === 0) {
      bubble.appendChild(renderBasicMarkdown(msg.text || '', doc));
      return;
    }

    const msgKey = `${selectedBotId || ''}::${msg.id || ''}`;
    let selMap = selectedSuggestionsByMsg.get(msgKey);
    if (!selMap) {
      selMap = new Map();
      selectedSuggestionsByMsg.set(msgKey, selMap);
    }

    let mergeBtn = null;
    const syncMergeButton = () => {
      if (!mergeBtn) return;
      const count = selMap.size;
      mergeBtn.disabled = count === 0;
      mergeBtn.textContent =
        count > 0 ? `Gộp ${count} câu đã chọn` : 'Gộp các câu đã chọn';
    };

    for (const seg of parsed.segments) {
      if (seg.kind === 'text') {
        bubble.appendChild(renderBasicMarkdown(seg.text, doc));
      } else if (seg.kind === 'suggestions') {
        const groupBox = doc.createElement('div');
        groupBox.className = 'chat-suggest-group';
        groupBox.dataset.groupIndex = String(seg.groupIndex);

        const btnRow = doc.createElement('div');
        btnRow.className = 'chat-suggest-row';

        const groupBtns = [];
        for (const opt of seg.options) {
          const btn = doc.createElement('button');
          btn.type = 'button';
          btn.className = `chat-suggest-btn${selMap.get(seg.groupIndex) === opt ? ' selected' : ''}`;
          btn.textContent = opt;
          btn.addEventListener('click', () => {
            selMap.set(seg.groupIndex, opt);
            for (const b of groupBtns) {
              b.classList.toggle('selected', b === btn);
            }
            syncMergeButton();
            setInputText(opt);
          });
          groupBtns.push(btn);
          btnRow.appendChild(btn);
        }

        groupBox.appendChild(btnRow);
        bubble.appendChild(groupBox);
      }
    }

    if (parsed.suggestionGroupCount >= 2) {
      mergeBtn = doc.createElement('button');
      mergeBtn.type = 'button';
      mergeBtn.className = 'chat-merge-btn';
      mergeBtn.addEventListener('click', () => {
        const combined = mergeSelectedSuggestions(selMap);
        if (combined) {
          setInputText(combined);
        }
      });
      syncMergeButton();
      bubble.appendChild(mergeBtn);
    }
  }

  function renderMessages(opts = {}) {
    if (!messagesEl) return;
    const lyDo =
      typeof opts === 'object' && opts !== null
        ? opts.lyDo || 'cap-nhat'
        : opts === true
          ? 'doi-bot'
          : 'cap-nhat';
    const coTinMoi = typeof opts === 'object' && opts !== null ? Boolean(opts.coTinMoi) : false;

    const prevScrollTop = messagesEl.scrollTop;
    const prevScrollHeight = messagesEl.scrollHeight;
    const prevClientHeight = messagesEl.clientHeight;
    const ganCuoi = dangOGanCuoi({
      scrollTop: prevScrollTop,
      scrollHeight: prevScrollHeight,
      clientHeight: prevClientHeight
    });

    while (messagesEl.firstChild) messagesEl.removeChild(messagesEl.firstChild);

    if (!selectedBotId) {
      setUnreadBelow(false);
      const empty = doc.createElement('div');
      empty.className = 'chat-empty-state';
      empty.textContent = 'Chọn nhân sự bên trái hoặc bấm robot trên sàn 3D.';
      messagesEl.appendChild(empty);
      return;
    }

    const list = messagesByBot.get(selectedBotId) || [];
    const prevSig = renderedSigByBot.get(selectedBotId);
    const nextSig = computeMessagesSignature(list);
    renderedSigByBot.set(selectedBotId, nextSig);

    const matTinDau = Boolean(
      prevSig &&
        prevSig.count > 0 &&
        nextSig.count > 0 &&
        prevSig.firstId &&
        nextSig.firstId &&
        prevSig.firstId !== nextSig.firstId
    );

    if (list.length === 0) {
      setUnreadBelow(false);
      const empty = doc.createElement('div');
      empty.className = 'chat-empty-state';
      empty.textContent = 'Chưa có tin nhắn. Hãy gõ bên dưới để bắt đầu.';
      messagesEl.appendChild(empty);
      return;
    }

    const activeBotObj = bots.find((b) => b.id === selectedBotId) || null;
    const b8Open = Boolean(roadmapStateData?.loTrinh?.buoc?.B8?.moKhoa);
    const b8ReplyTarget = b8Open ? findFirstBotReplyForB8Test(list, activeBotObj) : null;
    const khoi18Parsed = b8ReplyTarget
      ? parseKhoi18Tests(roadmapStateData?.khoi?.['ba-bai-test']?.noiDung || '')
      : null;

    for (let idx = 0; idx < list.length; idx += 1) {
      const msg = list[idx];
      if (msg.kind === 'activity' || (msg.tool && !msg.text && !msg.card)) {
        const details = doc.createElement('details');
        details.className = 'chat-activity-row';
        const summary = doc.createElement('summary');
        summary.textContent = formatActivityText(msg);
        details.appendChild(summary);
        if (msg.text || msg.tool?.summary) {
          const body = doc.createElement('div');
          body.className = 'chat-activity-detail';
          body.textContent = msg.tool?.summary || msg.text || '';
          details.appendChild(body);
        }
        messagesEl.appendChild(details);
        continue;
      }

      if (msg.card && (msg.kind === 'options' || msg.card.requestId)) {
        messagesEl.appendChild(renderPendingCardNode(msg));
        continue;
      }

      const isUser = msg.role === 'user';
      const wrap = doc.createElement('div');
      wrap.className = `chat-msg ${isUser ? 'chat-msg-user' : 'chat-msg-bot'}`;

      const meta = doc.createElement('div');
      meta.className = 'chat-msg-meta';
      const who = doc.createElement('span');
      who.textContent = isUser ? 'Chủ' : msg.senderName || activeBotObj?.name || 'Bot';
      const time = doc.createElement('span');
      time.textContent = formatMessageTime(msg.at);
      meta.appendChild(who);
      if (time.textContent) meta.appendChild(time);
      wrap.appendChild(meta);

      const bubble = doc.createElement('div');
      bubble.className = 'chat-msg-body';
      if (isUser) {
        bubble.textContent = msg.text || '';
      } else {
        renderBotMessageWithSuggestions(bubble, msg);
      }
      wrap.appendChild(bubble);

      if (!isUser && b8ReplyTarget && b8ReplyTarget.index === idx && khoi18Parsed) {
        const so = b8ReplyTarget.so;
        const b8 = roadmapStateData?.loTrinh?.b8 || {};
        const kq = so === 1 ? b8.test1 : so === 2 ? b8.test2 : b8.test3;
        const ghiChu = so === 1 ? b8.test1GhiChu : so === 2 ? b8.test2GhiChu : b8.test3GhiChu;
        wrap.appendChild(
          renderInlineB8GradeBox({
            doc,
            so,
            ketQua: kq,
            ghiChu: ghiChu || '',
            datKhiLine: khoi18Parsed.datKhi[so],
            dongKhiTruot: khoi18Parsed.dongKhiTruot,
            busy: stepActionBusy,
            onGrade: async (testSo, nextKq) => {
              if (!onRoadmapTick || stepActionBusy) return;
              stepActionBusy = true;
              showChatError('');
              renderStepBar();
              renderMessages({ lyDo: 'cap-nhat' });
              try {
                await onRoadmapTick({ b8Test: { so: testSo, ketQua: nextKq } });
              } catch (err) {
                showChatError(err instanceof Error ? err.message : 'Không lưu được kết quả test.');
              } finally {
                stepActionBusy = false;
                renderStepBar();
                renderMessages({ lyDo: 'cap-nhat' });
              }
            }
          })
        );
      }

      messagesEl.appendChild(wrap);
    }

    const effectiveLyDo =
      pendingSwitchScrollBotId && pendingSwitchScrollBotId === selectedBotId ? 'doi-bot' : lyDo;
    if (effectiveLyDo === 'doi-bot' && list.length > 0) {
      pendingSwitchScrollBotId = null;
    }

    if (nenCuonXuongCuoi({ ganCuoi, lyDo: effectiveLyDo })) {
      messagesEl.scrollTop = messagesEl.scrollHeight;
      setUnreadBelow(false);
    } else {
      messagesEl.scrollTop = tinhScrollTopGiuCho({
        prevScrollTop,
        prevScrollHeight,
        nextScrollHeight: messagesEl.scrollHeight,
        nextClientHeight: messagesEl.clientHeight,
        matTinDau
      });
      if (coTinMoi) {
        setUnreadBelow(true);
      }
    }
  }

  function updateComposerState() {
    const val = inputEl ? inputEl.value : '';
    if (charCountEl) {
      charCountEl.textContent =
        val.length >= CHAR_COUNT_WARN_THRESHOLD ? `${val.length}/${MAX_CHAT_CHARS}` : '';
      charCountEl.classList.toggle('over-limit', val.length > MAX_CHAT_CHARS);
    }
    const disabled = !selectedBotId || sending || !isConnected;
    if (inputEl) inputEl.disabled = !selectedBotId || sending;
    if (sendBtn) {
      sendBtn.disabled = disabled || val.trim().length === 0 || val.length > MAX_CHAT_CHARS;
    }
  }

  async function fetchBotMessages(botId, opts = {}) {
    if (!botId) return;
    const now = Date.now();
    const last = lastFetchAtByBot.get(botId) || 0;
    if (!opts.force && now - last < MIN_GET_INTERVAL_MS) {
      return;
    }
    lastFetchAtByBot.set(botId, now);

    try {
      const res = await fetchFn(`/api/chat/bot?botId=${encodeURIComponent(botId)}&limit=80`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        if (botId === selectedBotId && data.error) {
          showChatError(data.error);
        }
        return;
      }
      if (botId === selectedBotId) showChatError('');
      const prevSig = computeMessagesSignature(messagesByBot.get(botId) || []);
      const nextMessages = Array.isArray(data.messages) ? data.messages : [];
      const nextSig = computeMessagesSignature(nextMessages);
      const hasNewTail =
        prevSig.count > 0 &&
        nextSig.count > 0 &&
        nextSig.lastId !== prevSig.lastId &&
        !String(prevSig.lastId).startsWith('local-');

      threadIdByBot.set(botId, data.threadId || '');
      messagesByBot.set(botId, nextMessages);
      recomputePendingForBot(botId);
      renderBotList();
      notifyPendingCounts();
      if (botId === selectedBotId) {
        renderActiveHeader();
        renderMessages({
          lyDo: opts.lyDo || 'cap-nhat',
          coTinMoi: hasNewTail
        });
      }
    } catch {
      // Wait for next SSE update or fallback poll
    }
  }

  async function selectBot(botId, opts = {}) {
    if (!botId) return;
    selectedBotId = botId;
    pendingSwitchScrollBotId = botId;
    setUnreadBelow(false);
    if (opts.openDrawer) {
      setDrawerOpen(true);
    }
    showChatError('');
    renderBotList();
    renderActiveHeader();
    renderMessages({ lyDo: 'doi-bot' });
    updateComposerState();
    await fetchBotMessages(botId, { force: opts.force === true, lyDo: 'doi-bot' });
    if (opts.focusInput && inputEl && !inputEl.disabled) {
      inputEl.focus();
    }
  }

  async function submitCurrentMessage() {
    if (!selectedBotId || !inputEl || sending) return;
    const text = inputEl.value;
    if (text.trim().length === 0) return;
    if (text.length > MAX_CHAT_CHARS) {
      showChatError(`Tin nhắn tối đa ${MAX_CHAT_CHARS} ký tự.`);
      return;
    }

    sending = true;
    showChatError('');
    updateComposerState();

    try {
      const res = await fetchFn('/api/chat/gui', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-vanphongai-token': token,
          'X-VanPhongAI': '1'
        },
        body: JSON.stringify({ botId: selectedBotId, text })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        showChatError(data.error || `Không gửi được tin nhắn (${res.status}).`);
        return;
      }
      inputEl.value = '';
      // Optimistically append user message until SSE or GET syncs canonical copy
      const prev = messagesByBot.get(selectedBotId) || [];
      messagesByBot.set(selectedBotId, [
        ...prev,
        {
          id: `local-${data.sendId}`,
          role: 'user',
          kind: 'text',
          text,
          at: Date.now()
        }
      ]);
      renderMessages({ lyDo: 'gui-tin' });
      const targetId = selectedBotId;
      setTimeout(() => {
        if (targetId === selectedBotId) {
          void fetchBotMessages(targetId);
        }
      }, MIN_GET_INTERVAL_MS);
    } catch {
      showChatError('Lỗi kết nối tới máy chủ VanPhongAI khi gửi tin.');
    } finally {
      sending = false;
      updateComposerState();
    }
  }

  function handleChatMessageEvent(payload) {
    if (!payload || !payload.message) return;
    let botId = payload.botId;
    if (!botId && payload.threadId) {
      for (const [bid, tid] of threadIdByBot.entries()) {
        if (tid === payload.threadId) {
          botId = bid;
          break;
        }
      }
    }
    if (!botId) return;

    const currentThread = threadIdByBot.get(botId);
    if (currentThread && payload.threadId && payload.threadId !== currentThread) {
      return;
    }

    lastSseAtByBot.set(botId, Date.now());
    const msg = payload.message;
    const list = [...(messagesByBot.get(botId) || [])];

    // Replace optimistic local user bubble if a real user message arrives with same text
    let replacedOptimistic = false;
    if (msg.role === 'user' && msg.kind === 'text') {
      const localIdx = list.findIndex(
        (m) => String(m.id || '').startsWith('local-') && m.role === 'user' && m.text === msg.text
      );
      if (localIdx !== -1) {
        list.splice(localIdx, 1);
        replacedOptimistic = true;
      }
    }

    const existingIdx = msg.id ? list.findIndex((m) => m.id === msg.id) : -1;
    const isBrandNewMessage = existingIdx === -1 && !replacedOptimistic;
    if (existingIdx !== -1) {
      list[existingIdx] = msg;
    } else {
      list.push(msg);
    }
    messagesByBot.set(botId, list);
    recomputePendingForBot(botId);
    renderBotList();
    notifyPendingCounts();
    if (botId === selectedBotId) {
      renderMessages({
        lyDo: 'cap-nhat',
        coTinMoi: isBrandNewMessage && msg.kind !== 'activity'
      });
    }
  }

  function handleChatActivityEvent(payload) {
    if (!payload || !payload.botId) return;
    lastSseAtByBot.set(payload.botId, Date.now());
    activityByBot.set(payload.botId, {
      label: payload.label || '',
      busy: Boolean(payload.busy),
      phase: payload.phase || ''
    });
    renderBotList();
    if (payload.botId === selectedBotId) {
      renderActiveHeader();
    }
  }

  function updateBots(nextBots, connected) {
    bots = Array.isArray(nextBots) ? nextBots : [];
    if (typeof connected === 'boolean') {
      isConnected = connected;
    }
    if (selectedBotId && !bots.some((b) => b.id === selectedBotId)) {
      selectedBotId = null;
    }
    if (!selectedBotId && bots.length > 0) {
      const first = sortedBots()[0];
      if (first) {
        selectedBotId = first.id;
        pendingSwitchScrollBotId = first.id;
        if (isOpen) {
          void fetchBotMessages(selectedBotId, { lyDo: 'doi-bot' });
        }
      }
    }
    renderBotList();
    renderActiveHeader();
    updateComposerState();
  }

  function setConnected(connected) {
    isConnected = Boolean(connected);
    renderBotList();
    updateComposerState();
  }

  function setInputText(text) {
    if (!inputEl) return;
    inputEl.value = String(text ?? '');
    updateComposerState();
    inputEl.focus();
  }

  // Fallback GET polling for the currently open bot (strictly >= 2s between requests)
  pollTimer = setInterval(() => {
    if (!isOpen || !isConnected || !selectedBotId || doc.hidden) return;
    const lastSse = lastSseAtByBot.get(selectedBotId) || 0;
    const lastFetch = lastFetchAtByBot.get(selectedBotId) || 0;
    const now = Date.now();
    if (now - lastSse >= MIN_GET_INTERVAL_MS && now - lastFetch >= MIN_GET_INTERVAL_MS) {
      void fetchBotMessages(selectedBotId);
    }
  }, FALLBACK_POLL_INTERVAL_MS);

  messagesEl?.addEventListener('scroll', () => {
    if (hasUnreadBelow && dangOGanCuoi(messagesEl)) {
      setUnreadBelow(false);
    }
  });

  newMsgBtn?.addEventListener('click', () => {
    if (!messagesEl) return;
    messagesEl.scrollTop = messagesEl.scrollHeight;
    setUnreadBelow(false);
  });

  expandBtn?.addEventListener('click', () => {
    isExpanded = !isExpanded;
    applyWidthPreference(true);
  });

  const handlePointerMove = (ev) => {
    if (!isDraggingWidth) return;
    const vw = win?.innerWidth ?? 1280;
    if (vw < 900) return;
    const clientX = Number(ev?.clientX);
    if (!Number.isFinite(clientX)) return;
    isExpanded = false;
    chatWidthPx = clampChatWidth(vw - clientX, vw);
    applyWidthPreference(false);
  };

  const handlePointerUp = () => {
    if (!isDraggingWidth) return;
    isDraggingWidth = false;
    resizeHandleEl?.classList.remove('dragging');
    writePref(PREF_WIDTH_KEY, chatWidthPx);
    writePref(PREF_EXPANDED_KEY, isExpanded ? '1' : '0');
    onOpenChanged(isOpen);
  };

  const handleViewportResize = () => {
    if ((win?.innerWidth ?? 1280) >= 900) {
      chatWidthPx = clampChatWidth(chatWidthPx, win?.innerWidth ?? 1280);
      drawerEl?.style?.setProperty?.('--chat-width', `${chatWidthPx}px`);
    }
    onOpenChanged(isOpen);
  };

  resizeHandleEl?.addEventListener('pointerdown', (ev) => {
    if ((win?.innerWidth ?? 1280) < 900) return;
    ev?.preventDefault?.();
    isDraggingWidth = true;
    resizeHandleEl.classList.add('dragging');
  });

  win?.addEventListener?.('pointermove', handlePointerMove);
  win?.addEventListener?.('pointerup', handlePointerUp);
  win?.addEventListener?.('pointercancel', handlePointerUp);
  win?.addEventListener?.('resize', handleViewportResize);

  toggleBtn?.addEventListener('click', () => {
    setDrawerOpen(!isOpen);
    if (isOpen && selectedBotId) {
      void fetchBotMessages(selectedBotId);
    }
  });
  closeBtn?.addEventListener('click', () => setDrawerOpen(false));
  refreshBtn?.addEventListener('click', () => {
    if (selectedBotId) {
      void fetchBotMessages(selectedBotId, { force: true });
      onBanner('Đã đọc lại tin nhắn.', 2000);
    }
  });
  inputEl?.addEventListener('input', updateComposerState);
  inputEl?.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !ev.shiftKey) {
      ev.preventDefault();
      void submitCurrentMessage();
    }
  });
  sendBtn?.addEventListener('click', () => {
    void submitCurrentMessage();
  });

  applyBaseFontSize();
  applyWidthPreference(false);
  setDrawerOpen(isOpen);
  renderBotList();
  renderActiveHeader();
  renderMessages({ lyDo: 'doi-bot' });
  updateComposerState();

  function openFirstPendingBot() {
    for (const [bid, cnt] of pendingCountByBot.entries()) {
      if (cnt > 0) {
        void selectBot(bid, { openDrawer: true, force: true });
        return true;
      }
    }
    return false;
  }

  return {
    updateBots,
    updateRoadmapState,
    setConnected,
    selectBot,
    setInputText,
    setDrawerOpen,
    handleChatMessageEvent,
    handleChatActivityEvent,
    refreshAllPendingCards,
    openFirstPendingBot,
    getSelectedBotId: () => selectedBotId,
    destroy: () => {
      if (pollTimer) clearInterval(pollTimer);
      win?.removeEventListener?.('pointermove', handlePointerMove);
      win?.removeEventListener?.('pointerup', handlePointerUp);
      win?.removeEventListener?.('pointercancel', handlePointerUp);
      win?.removeEventListener?.('resize', handleViewportResize);
    }
  };
}

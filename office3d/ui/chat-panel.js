import { renderBasicMarkdown } from './chat-markdown.js';
import {
  mergeSelectedSuggestions,
  parseMessageSuggestions
} from './chat-suggestions.js';

const MAX_CHAT_CHARS = 8000;
const CHAR_COUNT_WARN_THRESHOLD = 7000;
const MIN_GET_INTERVAL_MS = 2000;
const FALLBACK_POLL_INTERVAL_MS = 3500;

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
  const token = options?.token || '';
  const onBanner = options?.onBanner || (() => undefined);
  const onOpenChanged = options?.onOpenChanged || (() => undefined);
  const onPendingChanged = options?.onPendingChanged || (() => undefined);
  const onAnswerCard = options?.onAnswerCard || null;

  const drawerEl = document.getElementById('chat-drawer');
  const toggleBtn = document.getElementById('btn-toggle-chat');
  const closeBtn = document.getElementById('btn-close-chat');
  const botListEl = document.getElementById('chat-bot-list');
  const activeBotNameEl = document.getElementById('chat-active-bot-name');
  const activeActivityEl = document.getElementById('chat-active-activity');
  const messagesEl = document.getElementById('chat-messages');
  const errorEl = document.getElementById('chat-error');
  const inputEl = document.getElementById('chat-input');
  const charCountEl = document.getElementById('chat-char-count');
  const sendBtn = document.getElementById('chat-send-btn');
  const refreshBtn = document.getElementById('btn-chat-refresh');

  let isOpen = window.innerWidth >= 960;
  let bots = [];
  let selectedBotId = null;
  let isConnected = false;
  let sending = false;

  const messagesByBot = new Map();
  const threadIdByBot = new Map();
  const activityByBot = new Map();
  const lastFetchAtByBot = new Map();
  const lastSseAtByBot = new Map();
  const pendingCountByBot = new Map();
  const selectedSuggestionsByMsg = new Map();
  const answeringRequests = new Set();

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
    renderMessages(false);
    try {
      const res = await fetch('/api/the/tra-loi', {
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
      renderMessages(false);
    }
  }

  async function refreshAllPendingCards() {
    try {
      const res = await fetch('/api/the/cho');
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
    while (botListEl.firstChild) botListEl.removeChild(botListEl.firstChild);

    const list = sortedBots();
    if (list.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'chat-empty-rail';
      empty.textContent = isConnected ? 'Chưa có bot' : 'Chưa mở';
      botListEl.appendChild(empty);
      return;
    }

    for (const bot of list) {
      const item = document.createElement('button');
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

      item.title = `${bot.name || bot.id} — ${statusHint}`;

      const row = document.createElement('div');
      row.className = 'chat-bot-item-row';

      const stateDot = document.createElement('span');
      stateDot.className = `chat-state-dot ${dotClass}`;
      row.appendChild(stateDot);

      const nameSpan = document.createElement('span');
      nameSpan.className = 'chat-bot-item-name';
      nameSpan.textContent = bot.name || bot.id;
      row.appendChild(nameSpan);

      if (pending > 0) {
        const badge = document.createElement('span');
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
      doc: document,
      botId: selectedBotId,
      threadId,
      busy,
      onSubmit: (reqPayload) => submitCardResponse(reqPayload)
    });
  }

  function renderBotMessageWithSuggestions(bubble, msg) {
    const parsed = parseMessageSuggestions(msg.text || '');
    if (parsed.suggestionGroupCount === 0) {
      bubble.appendChild(renderBasicMarkdown(msg.text || '', document));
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
        bubble.appendChild(renderBasicMarkdown(seg.text, document));
      } else if (seg.kind === 'suggestions') {
        const groupBox = document.createElement('div');
        groupBox.className = 'chat-suggest-group';
        groupBox.dataset.groupIndex = String(seg.groupIndex);

        const btnRow = document.createElement('div');
        btnRow.className = 'chat-suggest-row';

        const groupBtns = [];
        for (const opt of seg.options) {
          const btn = document.createElement('button');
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
      mergeBtn = document.createElement('button');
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

  function renderMessages(scrollToBottom = true) {
    if (!messagesEl) return;
    while (messagesEl.firstChild) messagesEl.removeChild(messagesEl.firstChild);

    if (!selectedBotId) {
      const empty = document.createElement('div');
      empty.className = 'chat-empty-state';
      empty.textContent = 'Chọn nhân sự bên trái hoặc bấm robot trên sàn 3D.';
      messagesEl.appendChild(empty);
      return;
    }

    const list = messagesByBot.get(selectedBotId) || [];
    if (list.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'chat-empty-state';
      empty.textContent = 'Chưa có tin nhắn. Hãy gõ bên dưới để bắt đầu.';
      messagesEl.appendChild(empty);
      return;
    }

    for (const msg of list) {
      if (msg.kind === 'activity' || (msg.tool && !msg.text && !msg.card)) {
        const details = document.createElement('details');
        details.className = 'chat-activity-row';
        const summary = document.createElement('summary');
        summary.textContent = formatActivityText(msg);
        details.appendChild(summary);
        if (msg.text || msg.tool?.summary) {
          const body = document.createElement('div');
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
      const wrap = document.createElement('div');
      wrap.className = `chat-msg ${isUser ? 'chat-msg-user' : 'chat-msg-bot'}`;

      const meta = document.createElement('div');
      meta.className = 'chat-msg-meta';
      const who = document.createElement('span');
      who.textContent = isUser ? 'Chủ' : msg.senderName || bots.find((b) => b.id === selectedBotId)?.name || 'Bot';
      const time = document.createElement('span');
      time.textContent = formatMessageTime(msg.at);
      meta.appendChild(who);
      if (time.textContent) meta.appendChild(time);
      wrap.appendChild(meta);

      const bubble = document.createElement('div');
      bubble.className = 'chat-msg-body';
      if (isUser) {
        bubble.textContent = msg.text || '';
      } else {
        renderBotMessageWithSuggestions(bubble, msg);
      }
      wrap.appendChild(bubble);
      messagesEl.appendChild(wrap);
    }

    if (scrollToBottom) {
      messagesEl.scrollTop = messagesEl.scrollHeight;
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
      const res = await fetch(`/api/chat/bot?botId=${encodeURIComponent(botId)}&limit=80`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        if (botId === selectedBotId && data.error) {
          showChatError(data.error);
        }
        return;
      }
      if (botId === selectedBotId) showChatError('');
      threadIdByBot.set(botId, data.threadId || '');
      messagesByBot.set(botId, Array.isArray(data.messages) ? data.messages : []);
      recomputePendingForBot(botId);
      renderBotList();
      notifyPendingCounts();
      if (botId === selectedBotId) {
        renderActiveHeader();
        renderMessages(true);
      }
    } catch {
      // Wait for next SSE update or fallback poll
    }
  }

  async function selectBot(botId, opts = {}) {
    if (!botId) return;
    selectedBotId = botId;
    if (opts.openDrawer) {
      setDrawerOpen(true);
    }
    showChatError('');
    renderBotList();
    renderActiveHeader();
    renderMessages(true);
    updateComposerState();
    await fetchBotMessages(botId, { force: opts.force === true });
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
      const res = await fetch('/api/chat/gui', {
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
      renderMessages(true);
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
    if (msg.role === 'user' && msg.kind === 'text') {
      const localIdx = list.findIndex(
        (m) => String(m.id || '').startsWith('local-') && m.role === 'user' && m.text === msg.text
      );
      if (localIdx !== -1) {
        list.splice(localIdx, 1);
      }
    }

    const existingIdx = msg.id ? list.findIndex((m) => m.id === msg.id) : -1;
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
      renderMessages(true);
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
        if (isOpen) {
          void fetchBotMessages(selectedBotId);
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
    if (!isOpen || !isConnected || !selectedBotId || document.hidden) return;
    const lastSse = lastSseAtByBot.get(selectedBotId) || 0;
    const lastFetch = lastFetchAtByBot.get(selectedBotId) || 0;
    const now = Date.now();
    if (now - lastSse >= MIN_GET_INTERVAL_MS && now - lastFetch >= MIN_GET_INTERVAL_MS) {
      void fetchBotMessages(selectedBotId);
    }
  }, FALLBACK_POLL_INTERVAL_MS);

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

  setDrawerOpen(isOpen);
  renderBotList();
  renderActiveHeader();
  renderMessages(false);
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
    }
  };
}

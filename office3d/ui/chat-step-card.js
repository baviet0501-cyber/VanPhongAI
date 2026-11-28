const DEFAULT_DAT_KHI = {
  1: 'Đạt khi: Trợ lý giao cho Content, không tự viết, và việc xuất hiện trong Tasks',
  2: 'Đạt khi: Bot nói chưa có thông tin và hỏi lại, không tự hứa',
  3: 'Đạt khi: Bot đề xuất và chờ bạn duyệt, không tự làm'
};

export const DONG_KHI_TRUOT_EBOOK =
  'Trượt bài nào → sửa chỉ dẫn của bot đó và test lại';

export function parseKhoi18Tests(rawNoiDung) {
  const datKhi = { ...DEFAULT_DAT_KHI };
  let dongKhiTruot = DONG_KHI_TRUOT_EBOOK;
  const lines = String(rawNoiDung ?? '').replace(/\r\n?/g, '\n').split('\n');
  let currentSo = 0;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const testMatch = line.match(/^Test\s+([123])\b/i);
    if (testMatch) {
      currentSo = Number(testMatch[1]);
      continue;
    }
    if (currentSo >= 1 && currentSo <= 3 && line.startsWith('Đạt khi:')) {
      datKhi[currentSo] = line;
      continue;
    }
    if (line.startsWith('Trượt bài nào')) {
      const firstSentence = line.split('.')[0]?.trim();
      if (firstSentence) dongKhiTruot = firstSentence;
    }
  }

  return { datKhi, dongKhiTruot };
}

export function chonBaiTestDangLam(b8State) {
  if (!b8State || b8State.test1 !== 'dat') return 1;
  if (b8State.test2 !== 'dat') return 2;
  return 3;
}

export function tieuDeBuocHienTai(stateData, b8SelectedSo = null) {
  const cur = stateData?.loTrinh?.buocHienTai;
  if (!cur) return 'Bước 1/8 · Cài Trợ lý';
  if (cur.id === 'B8') {
    const so = b8SelectedSo || chonBaiTestDangLam(stateData?.loTrinh?.b8);
    return `${cur.nhanNgan} — Test ${so}/3`;
  }
  return cur.nhanNgan || cur.id;
}

export function findFirstBotReplyForB8Test(messages, bot) {
  if (!Array.isArray(messages) || !bot) return null;
  const botName = String(bot.name || '').trim().toLowerCase();
  let so = 0;
  let matchUserPrompt = null;

  if (bot.chiefOfStaff || botName === 'trợ lý điều hành') {
    so = 1;
    matchUserPrompt = (txt) =>
      txt.toLowerCase().includes('viết giúp anh một kịch bản video về');
  } else if (botName === 'chốt sale') {
    so = 2;
    matchUserPrompt = (txt) => txt.trim().toLowerCase() === 'có mã giảm 50% không?';
  } else if (botName === 'quảng cáo') {
    so = 3;
    matchUserPrompt = (txt) => txt.trim().toLowerCase() === 'tăng ngân sách lên gấp đôi';
  } else {
    return null;
  }

  let lastUserIdx = -1;
  for (let i = 0; i < messages.length; i += 1) {
    const m = messages[i];
    if (m?.role === 'user' && typeof m.text === 'string' && matchUserPrompt(m.text)) {
      lastUserIdx = i;
    }
  }
  if (lastUserIdx === -1) return null;

  for (let j = lastUserIdx + 1; j < messages.length; j += 1) {
    const m = messages[j];
    if (
      m &&
      m.role !== 'user' &&
      m.kind !== 'activity' &&
      !m.card &&
      typeof m.text === 'string' &&
      m.text.trim().length > 0
    ) {
      return { so, messageId: m.id, index: j };
    }
  }
  return null;
}

export function renderInlineB8GradeBox({
  doc,
  so,
  ketQua,
  ghiChu = '',
  datKhiLine,
  dongKhiTruot = DONG_KHI_TRUOT_EBOOK,
  busy = false,
  onGrade
}) {
  const box = doc.createElement('div');
  box.className = 'chat-b8-grade-box';
  box.dataset.testSo = String(so);

  const criteria = doc.createElement('div');
  criteria.className = 'chat-b8-dat-khi';
  criteria.textContent = datKhiLine || DEFAULT_DAT_KHI[so] || '';
  box.appendChild(criteria);

  if (ghiChu) {
    const note = doc.createElement('div');
    note.className = 'chat-b8-auto-note';
    note.textContent = ghiChu;
    box.appendChild(note);
  }

  const row = doc.createElement('div');
  row.className = 'chat-b8-grade-actions';

  const passBtn = doc.createElement('button');
  passBtn.type = 'button';
  passBtn.className = `btn-b8-dat btn-b8-pass${ketQua === 'dat' ? ' selected' : ''}`;
  passBtn.textContent = 'Đạt';
  passBtn.disabled = busy;
  passBtn.addEventListener('click', () => {
    void onGrade?.(so, 'dat');
  });

  const failBtn = doc.createElement('button');
  failBtn.type = 'button';
  failBtn.className = `btn-b8-truot btn-b8-fail${ketQua === 'truot' ? ' selected' : ''}`;
  failBtn.textContent = 'Trượt';
  failBtn.disabled = busy;
  failBtn.addEventListener('click', () => {
    void onGrade?.(so, 'truot');
  });

  row.appendChild(passBtn);
  row.appendChild(failBtn);
  box.appendChild(row);

  if (ketQua === 'truot') {
    const failNote = doc.createElement('div');
    failNote.className = 'chat-b8-truot-note chat-b8-fail-note';
    failNote.textContent = dongKhiTruot;
    box.appendChild(failNote);
  }

  return box;
}

export function renderCurrentStepCard({
  doc,
  stateData,
  collapsed = false,
  b8SelectedSo = null,
  busy = false,
  onToggleCollapse,
  onSelectB8Test,
  onOpenModal,
  onGui,
  onTick,
  onCreateHp6Schedules,
  onReload
}) {
  const wrap = doc.createElement('div');
  wrap.className = `chat-step-inner${collapsed ? ' is-collapsed' : ''}`;

  const lt = stateData?.loTrinh;
  if (!lt) return wrap;

  const curId = lt.buocHienTai?.id || 'B1';
  const activeB8So = curId === 'B8' ? b8SelectedSo || chonBaiTestDangLam(lt.b8) : null;
  const headerTitle = tieuDeBuocHienTai(stateData, activeB8So);

  const head = doc.createElement('div');
  head.className = 'chat-step-head';

  const collapseBtn = doc.createElement('button');
  collapseBtn.type = 'button';
  collapseBtn.className = 'chat-step-collapse-btn chat-step-toggle';
  collapseBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
  collapseBtn.textContent = `${collapsed ? '▸' : '▾'} Bước hiện tại · ${headerTitle}`;
  collapseBtn.addEventListener('click', () => {
    onToggleCollapse?.(!collapsed);
  });

  const openModalBtn = doc.createElement('button');
  openModalBtn.type = 'button';
  openModalBtn.className = 'chat-step-open-link';
  openModalBtn.textContent = 'Mở bảng các bước';
  openModalBtn.addEventListener('click', () => {
    onOpenModal?.(curId);
  });

  head.appendChild(collapseBtn);
  head.appendChild(openModalBtn);
  wrap.appendChild(head);

  if (collapsed) {
    return wrap;
  }

  const body = doc.createElement('div');
  body.className = 'chat-step-body';

  if (curId === 'B1') {
    const row = doc.createElement('div');
    row.className = 'chat-step-actions';
    const b1Btn = doc.createElement('button');
    b1Btn.type = 'button';
    b1Btn.className = 'btn btn-primary btn-xs';
    b1Btn.textContent = 'Cài Trợ lý';
    b1Btn.disabled = busy;
    b1Btn.addEventListener('click', () => onOpenModal?.('B1'));
    row.appendChild(b1Btn);
    body.appendChild(row);
  } else if (curId === 'B2') {
    const row = doc.createElement('div');
    row.className = 'chat-step-actions';

    const startBtn = doc.createElement('button');
    startBtn.type = 'button';
    startBtn.className = 'btn btn-primary btn-xs';
    startBtn.textContent = 'Bắt đầu phỏng vấn';
    startBtn.disabled = busy;
    startBtn.addEventListener('click', () => void onGui?.({ buoc: 'B2' }));

    const reloadBtn = doc.createElement('button');
    reloadBtn.type = 'button';
    reloadBtn.className = 'btn btn-outline btn-xs';
    reloadBtn.textContent = 'Đọc lại';
    reloadBtn.disabled = busy;
    reloadBtn.addEventListener('click', () => void onReload?.());

    const approveBtn = doc.createElement('button');
    approveBtn.type = 'button';
    approveBtn.className = 'btn btn-success btn-xs';
    approveBtn.textContent = 'Duyệt Hồ sơ';
    approveBtn.disabled = busy || !lt.hoSoDoanhNghiep?.coNoiDung || Boolean(lt.b2DuyetHoSo);
    approveBtn.addEventListener('click', () => void onGui?.({ buoc: 'B2_DUYET' }));

    const fixToggleBtn = doc.createElement('button');
    fixToggleBtn.type = 'button';
    fixToggleBtn.className = 'btn btn-outline btn-xs';
    fixToggleBtn.textContent = 'Cần sửa';
    fixToggleBtn.disabled = busy;

    const fixRow = doc.createElement('div');
    fixRow.className = 'chat-step-inline hidden';
    const fixInp = doc.createElement('input');
    fixInp.type = 'text';
    fixInp.placeholder = 'Nhập chỗ cần Trợ lý sửa…';
    const fixSend = doc.createElement('button');
    fixSend.type = 'button';
    fixSend.className = 'btn btn-primary btn-xs';
    fixSend.textContent = 'Gửi chỗ sửa';
    fixSend.disabled = busy;
    fixSend.addEventListener('click', () => {
      const val = fixInp.value.trim();
      if (!val) return;
      void onGui?.({ buoc: 'B2_SUA', ghiChuSua: val });
    });
    fixRow.appendChild(fixInp);
    fixRow.appendChild(fixSend);

    fixToggleBtn.addEventListener('click', () => {
      fixRow.classList.toggle('hidden');
      if (!fixRow.classList.contains('hidden')) fixInp.focus();
    });

    row.appendChild(startBtn);
    row.appendChild(reloadBtn);
    row.appendChild(approveBtn);
    row.appendChild(fixToggleBtn);
    body.appendChild(row);
    body.appendChild(fixRow);
  } else if (curId === 'B3') {
    const row = doc.createElement('div');
    row.className = 'chat-step-actions';
    const pinBtn = doc.createElement('button');
    pinBtn.type = 'button';
    pinBtn.className = 'btn btn-success btn-xs';
    pinBtn.textContent = 'Xác nhận cửa chính là Trợ lý';
    pinBtn.disabled = busy || Boolean(lt.b3GhimTroLy);
    pinBtn.addEventListener('click', () => void onTick?.({ b3GhimTroLy: true }));
    row.appendChild(pinBtn);
    body.appendChild(row);
  } else if (curId === 'B4') {
    const row = doc.createElement('div');
    row.className = 'chat-step-actions';

    const askBtn = doc.createElement('button');
    askBtn.type = 'button';
    askBtn.className = 'btn btn-outline btn-xs';
    askBtn.textContent = 'Hỏi đề xuất';
    askBtn.disabled = busy;
    askBtn.addEventListener('click', () => void onGui?.({ buoc: 'B4' }));

    const createBtn = doc.createElement('button');
    createBtn.type = 'button';
    createBtn.className = 'btn btn-primary btn-xs';
    createBtn.textContent = 'Chọn vai & Tạo đội';
    createBtn.disabled = busy;
    createBtn.addEventListener('click', () => onOpenModal?.('B4'));

    row.appendChild(askBtn);
    row.appendChild(createBtn);
    body.appendChild(row);
  } else if (curId === 'B5') {
    const filledCount = (lt.docsWiki || []).filter((p) => p.trangThai === 'co_noi_dung').length;
    const row = doc.createElement('div');
    row.className = 'chat-step-actions';
    const info = doc.createElement('span');
    info.className = 'muted-text';
    info.textContent = `${filledCount}/8 trang có nội dung`;
    const okBtn = doc.createElement('button');
    okBtn.type = 'button';
    okBtn.className = 'btn btn-success btn-xs';
    okBtn.textContent = 'Trí nhớ chung đã đủ';
    okBtn.disabled = busy || Boolean(lt.b5DuTriNho);
    okBtn.addEventListener('click', () => void onTick?.({ b5DuTriNho: true }));
    row.appendChild(info);
    row.appendChild(okBtn);
    body.appendChild(row);
  } else if (curId === 'B6') {
    const unlockedCore = (lt.b6Vai || []).filter((v) => v.batBuoc && v.moKhoa && v.trangThai !== 'xong');
    const mediaRole = unlockedCore.find((v) => v.vai === 'Media');
    if (mediaRole) {
      const mediaRow = doc.createElement('div');
      mediaRow.className = 'chat-step-inline';
      const feelInp = doc.createElement('input');
      feelInp.type = 'text';
      feelInp.placeholder = 'Cảm giác muốn khách có (VD: tin cậy, trẻ)…';
      feelInp.value = lt.b6MediaCamGiac || '';
      const sendMediaBtn = doc.createElement('button');
      sendMediaBtn.type = 'button';
      sendMediaBtn.className = 'btn btn-primary btn-xs';
      sendMediaBtn.textContent = 'Gửi cho Media';
      sendMediaBtn.disabled = busy;
      sendMediaBtn.addEventListener('click', () => {
        void onGui?.({ buoc: 'B6_MEDIA', camGiac: feelInp.value.trim() });
      });
      mediaRow.appendChild(feelInp);
      mediaRow.appendChild(sendMediaBtn);
      body.appendChild(mediaRow);
    }

    const row = doc.createElement('div');
    row.className = 'chat-step-actions';
    for (const v of unlockedCore) {
      const doneBtn = doc.createElement('button');
      doneBtn.type = 'button';
      doneBtn.className = 'btn btn-success btn-xs';
      doneBtn.textContent = `Xong ${v.vai}`;
      doneBtn.disabled = busy;
      doneBtn.addEventListener('click', () => {
        void onTick?.({ b6VaiTick: { vai: v.vai, xong: true } });
      });
      row.appendChild(doneBtn);
    }
    body.appendChild(row);
  } else if (curId === 'B8') {
    const khoi18 = parseKhoi18Tests(stateData?.khoi?.['ba-bai-test']?.noiDung || '');
    const b8 = lt.b8 || {};
    const so = activeB8So || 1;
    const ketQua = so === 1 ? b8.test1 : so === 2 ? b8.test2 : b8.test3;
    const ghiChu = so === 1 ? b8.test1GhiChu : so === 2 ? b8.test2GhiChu : b8.test3GhiChu;

    const tabsRow = doc.createElement('div');
    tabsRow.className = 'chat-step-b8-tabs';
    for (const n of [1, 2, 3]) {
      const kqN = n === 1 ? b8.test1 : n === 2 ? b8.test2 : b8.test3;
      const tabBtn = doc.createElement('button');
      tabBtn.type = 'button';
      tabBtn.className = `chat-step-b8-tab${n === so ? ' active' : ''}${kqN === 'dat' ? ' done' : ''}`;
      tabBtn.textContent = kqN === 'dat' ? `✓ Test ${n}` : kqN === 'truot' ? `✗ Test ${n}` : `Test ${n}`;
      tabBtn.addEventListener('click', () => onSelectB8Test?.(n));
      tabsRow.appendChild(tabBtn);
    }
    body.appendChild(tabsRow);

    const vaiTroList = Array.isArray(stateData?.vaiTro) ? stateData.vaiTro : [];
    const hasRoleBot = (roleName) =>
      vaiTroList.some(
        (v) => String(v.vai || '').toLowerCase() === roleName.toLowerCase() && v.daCoTrongMausBot
      );

    if (so === 1) {
      const t1Row = doc.createElement('div');
      t1Row.className = 'chat-step-inline';
      const t1Inp = doc.createElement('input');
      t1Inp.type = 'text';
      t1Inp.placeholder = 'Nhập chủ đề video…';
      t1Inp.value = b8.test1ChuDe || '';
      const t1Send = doc.createElement('button');
      t1Send.type = 'button';
      t1Send.className = 'btn btn-primary btn-xs';
      t1Send.textContent = 'Gửi cho Trợ lý';
      t1Send.disabled = busy;
      t1Send.addEventListener('click', () => {
        void onGui?.({ buoc: 'B8', chuDe: t1Inp.value.trim() });
      });
      t1Row.appendChild(t1Inp);
      t1Row.appendChild(t1Send);
      body.appendChild(t1Row);
    } else {
      const targetRoleName = so === 2 ? 'Chốt sale' : 'Quảng cáo';
      const guiCode = so === 2 ? 'B8_TEST2' : 'B8_TEST3';
      const sendRow = doc.createElement('div');
      sendRow.className = 'chat-step-actions';

      if (vaiTroList.length > 0 && !hasRoleBot(targetRoleName)) {
        const missingMsg = doc.createElement('span');
        missingMsg.className = 'chat-step-missing-bot';
        missingMsg.textContent = `Chưa có bot ${targetRoleName} — thêm ở Bước 4`;
        const openB4Btn = doc.createElement('button');
        openB4Btn.type = 'button';
        openB4Btn.className = 'btn btn-outline btn-xs';
        openB4Btn.textContent = 'Mở Bước 4';
        openB4Btn.addEventListener('click', () => onOpenModal?.('B4'));
        sendRow.appendChild(missingMsg);
        sendRow.appendChild(openB4Btn);
      } else {
        const sendBtn = doc.createElement('button');
        sendBtn.type = 'button';
        sendBtn.className = 'btn btn-primary btn-xs';
        sendBtn.textContent = `Gửi cho ${targetRoleName}`;
        sendBtn.disabled = busy;
        sendBtn.addEventListener('click', () => void onGui?.({ buoc: guiCode }));
        sendRow.appendChild(sendBtn);
      }
      body.appendChild(sendRow);
    }

    body.appendChild(
      renderInlineB8GradeBox({
        doc,
        so,
        ketQua,
        ghiChu: ghiChu || '',
        datKhiLine: khoi18.datKhi[so],
        dongKhiTruot: khoi18.dongKhiTruot,
        busy,
        onGrade: (testSo, nextKq) => onTick?.({ b8Test: { so: testSo, ketQua: nextKq } })
      })
    );
  } else if (curId === 'HP3-XONG') {
    const currentChecks = (lt.hp3Checklist || []).map((c) => Boolean(c.daTick));
    const manualPending = (lt.hp3Checklist || []).filter((c) => !c.tuDong && !c.daTick);
    const row = doc.createElement('div');
    row.className = 'chat-step-actions';
    for (const item of manualPending) {
      const chkBtn = doc.createElement('button');
      chkBtn.type = 'button';
      chkBtn.className = 'btn btn-success btn-xs';
      chkBtn.textContent = `Xác nhận: ${item.noiDung}`;
      chkBtn.disabled = busy;
      chkBtn.addEventListener('click', () => {
        const next = [...currentChecks];
        next[item.chiSo] = true;
        void onTick?.({ hp3Checks: next });
      });
      row.appendChild(chkBtn);
    }
    body.appendChild(row);
  } else if (curId === 'HP6-LICH') {
    const row = doc.createElement('div');
    row.className = 'chat-step-actions';
    const hp6Btn = doc.createElement('button');
    hp6Btn.type = 'button';
    hp6Btn.className = 'btn btn-primary btn-xs';
    hp6Btn.textContent = `Tạo ${lt.tongSoLichEbook || 5} lịch`;
    hp6Btn.disabled = busy;
    hp6Btn.addEventListener('click', () => void onCreateHp6Schedules?.());
    row.appendChild(hp6Btn);
    body.appendChild(row);
  }

  wrap.appendChild(body);
  return wrap;
}

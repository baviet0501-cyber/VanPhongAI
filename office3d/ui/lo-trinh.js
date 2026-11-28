const VANPHONGAI_TOKEN =
  document.querySelector('meta[name="vanphongai-token"]')?.getAttribute('content') || '';

let stateData = null;
let b1Preview = null;
let b4Preview = null;
let pendingSendAction = null;

const el = (id) => document.getElementById(id);

function showAlert(kind, msg) {
  const box = el('global-alert');
  if (!box) return;
  if (!msg) {
    box.className = 'notice hidden';
    box.textContent = '';
    return;
  }
  box.className = `notice ${kind}`;
  box.textContent = msg;
}

function setPill(id, kind, text) {
  const pill = el(id);
  if (!pill) return;
  pill.className = `pill ${kind}`;
  pill.textContent = text;
}

async function postProtected(path, payload) {
  const res = await fetch(path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-vanphongai-token': VANPHONGAI_TOKEN,
      'X-VanPhongAI': '1'
    },
    body: JSON.stringify(payload)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Máy chủ trả lỗi ${res.status}`);
  }
  return data;
}

function statusPillForStep(step) {
  const span = document.createElement('span');
  if (!step.moKhoa) {
    span.className = 'pill';
    span.textContent = 'Đang khoá';
    return span;
  }
  if (step.trangThai === 'xong') {
    span.className = 'pill ok';
    span.textContent = step.thoiDiem ? `Đã xong · ${step.thoiDiem}` : 'Đã xong';
    return span;
  }
  if (step.trangThai === 'dang') {
    span.className = 'pill warn';
    span.textContent = 'Đang làm';
    return span;
  }
  span.className = 'pill';
  span.textContent = 'Chưa xong';
  return span;
}

function makeCard(step, titleText, ebookSource) {
  const card = document.createElement('section');
  card.className = `card${step.moKhoa ? '' : ' locked'}`;
  card.id = `card-${step.id}`;

  const head = document.createElement('div');
  head.className = 'card-head';

  const left = document.createElement('div');
  const h2 = document.createElement('h2');
  h2.textContent = titleText;
  left.appendChild(h2);
  if (ebookSource) {
    const src = document.createElement('div');
    src.className = 'ebook-src';
    src.textContent = ebookSource;
    left.appendChild(src);
  }

  head.appendChild(left);
  head.appendChild(statusPillForStep(step));
  card.appendChild(head);
  return card;
}

function makeEbookQuote(text) {
  const pre = document.createElement('pre');
  pre.className = 'ebook-quote';
  pre.textContent = text || '';
  return pre;
}

function makeNoteRow(stepId, currentValue, disabled) {
  const wrap = document.createElement('div');
  wrap.className = 'actions-row';

  const field = document.createElement('div');
  field.className = 'field';
  field.style.flex = '1';
  const lbl = document.createElement('label');
  lbl.textContent = 'Ghi chú';
  const inp = document.createElement('input');
  inp.type = 'text';
  inp.value = currentValue || '';
  inp.disabled = disabled;
  field.appendChild(lbl);
  field.appendChild(inp);

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn btn-outline';
  btn.textContent = 'Lưu ghi chú';
  btn.disabled = disabled;
  btn.style.alignSelf = 'flex-end';
  btn.addEventListener('click', async () => {
    try {
      btn.disabled = true;
      await postProtected('/api/lo-trinh/tick', {
        ghiChuBuoc: { buoc: stepId, ghiChu: inp.value }
      });
      await loadStatus();
    } catch (err) {
      showAlert('err', err instanceof Error ? err.message : 'Không lưu được ghi chú.');
      btn.disabled = false;
    }
  });

  wrap.appendChild(field);
  wrap.appendChild(btn);
  return wrap;
}

function populateModelSelect(selectEl, models, selectedValue, placeholderText) {
  while (selectEl.firstChild) selectEl.removeChild(selectEl.firstChild);
  if (!Array.isArray(models) || models.length === 0) {
    const opt = document.createElement('option');
    opt.value = selectedValue || '';
    opt.textContent = selectedValue || placeholderText || '-- Model --';
    selectEl.appendChild(opt);
    return;
  }
  const promptOpt = document.createElement('option');
  promptOpt.value = '';
  promptOpt.textContent = placeholderText || '-- Chọn model --';
  selectEl.appendChild(promptOpt);
  for (const m of models) {
    const opt = document.createElement('option');
    opt.value = m.id;
    opt.textContent = `${m.id} (${m.available ? 'sẵn sàng' : 'chưa bật'})`;
    selectEl.appendChild(opt);
  }
  if (selectedValue) {
    if (!models.some((m) => m.id === selectedValue)) {
      const custom = document.createElement('option');
      custom.value = selectedValue;
      custom.textContent = `${selectedValue} (đã lưu)`;
      selectEl.appendChild(custom);
    }
    selectEl.value = selectedValue;
  }
}

async function copyText(text, buttonEl) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    if (buttonEl) {
      const prev = buttonEl.textContent;
      buttonEl.textContent = 'Đã sao chép';
      setTimeout(() => {
        buttonEl.textContent = prev;
      }, 1500);
    }
  } catch {
    showAlert('err', 'Không sao chép được vào clipboard.');
  }
}

function openSendConfirmModal(title, text, payload) {
  pendingSendAction = payload;
  el('confirm-send-title').textContent = title;
  el('confirm-send-meta').textContent = `Đích: Trợ lý điều hành · ${text.length} ký tự`;
  el('confirm-send-body').textContent = text;
  el('confirm-send-modal').classList.remove('hidden');
}

function closeSendConfirmModal() {
  pendingSendAction = null;
  el('confirm-send-modal').classList.add('hidden');
}

async function executeConfirmedSend() {
  if (!pendingSendAction) return;
  const payload = pendingSendAction;
  const btn = el('btn-confirm-send');
  btn.disabled = true;
  try {
    showAlert('', '');
    const res = await postProtected('/api/lo-trinh/gui', payload);
    closeSendConfirmModal();
    showAlert('ok', `Đã gửi cho Trợ lý điều hành (${res.kyTu ?? 0} ký tự).`);
    await loadStatus();
  } catch (err) {
    showAlert('err', err instanceof Error ? err.message : 'Không gửi được cho Trợ lý.');
  } finally {
    btn.disabled = false;
  }
}

function renderTopStatus(data) {
  if (data.mausbot?.connected) {
    setPill('status-mausbot', 'ok', `OpenMausBot · ${data.mausbot.botCount} bot`);
  } else {
    setPill('status-mausbot', 'err', 'OpenMausBot chưa nối');
  }

  if (data.token?.hopLe) {
    setPill('status-token', 'ok', 'Token hợp lệ');
  } else if (!data.token?.ngoaiBoNao) {
    setPill('status-token', 'err', 'Token nằm trong Bộ não');
  } else if (!data.token?.tonTai) {
    setPill('status-token', 'warn', 'Chưa có token');
  } else {
    setPill('status-token', 'err', 'Token chưa dùng được');
  }

  if (data.boNao?.tonTai && data.boNao?.coGit) {
    setPill('status-bonao', 'ok', 'Bộ não & git sẵn sàng');
  } else if (data.boNao?.tonTai) {
    setPill('status-bonao', 'warn', 'Bộ não chưa init git');
  } else {
    setPill('status-bonao', 'err', 'Chưa tạo Bộ não');
  }

  if (data.loTrinh?.buoc) {
    const all = Object.values(data.loTrinh.buoc);
    const done = all.filter((b) => b.trangThai === 'xong').length;
    setPill('status-progress', done === all.length ? 'ok' : 'warn', `${done}/${all.length} bước`);
  }
}

function renderHP2(data) {
  const lt = data.loTrinh;
  const step = lt.buoc.HP2;
  const khoi12 = data.khoi['cau-chuyen-kinh-doanh'];
  const khoi20 = data.khoi['xong-khi-hp2'];
  const card = makeCard(step, 'Học phần 2 · Câu chuyện kinh doanh', khoi12?.nguon);

  const spec = data.cauChuyenSpec;
  const savedAnswers = lt.cauChuyen?.traLoi || [];
  const inputs = [];

  for (let i = 0; i < (spec?.muc?.length || 0); i += 1) {
    const item = spec.muc[i];
    const f = document.createElement('div');
    f.className = 'field';
    const lbl = document.createElement('label');
    lbl.textContent = `${item.so}. ${item.nhan}`;
    const ta = document.createElement('textarea');
    ta.placeholder = item.chuMo || '[ĐIỀN]';
    ta.value = savedAnswers[i] || '';
    f.appendChild(lbl);
    f.appendChild(ta);
    card.appendChild(f);
    inputs.push(ta);
  }

  const saveRow = document.createElement('div');
  saveRow.className = 'actions-row';
  const fileInfo = document.createElement('span');
  fileInfo.className = 'muted';
  fileInfo.textContent = lt.cauChuyen?.du7Muc
    ? 'Đã lưu đủ 7 mục vào 3-Kien-thuc/Docs-Wiki/Cau-chuyen-kinh-doanh.md'
    : 'File đích: 3-Kien-thuc/Docs-Wiki/Cau-chuyen-kinh-doanh.md';
  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.className = 'btn btn-primary';
  saveBtn.textContent = 'Lưu Câu chuyện kinh doanh';
  saveBtn.addEventListener('click', async () => {
    try {
      saveBtn.disabled = true;
      showAlert('', '');
      await postProtected('/api/lo-trinh/cau-chuyen', {
        traLoi: inputs.map((x) => x.value)
      });
      await loadStatus();
    } catch (err) {
      showAlert('err', err instanceof Error ? err.message : 'Không lưu được Câu chuyện kinh doanh.');
      saveBtn.disabled = false;
    }
  });
  saveRow.appendChild(fileInfo);
  saveRow.appendChild(saveBtn);
  card.appendChild(saveRow);

  // Checklist khối 20
  const clTitle = document.createElement('div');
  clTitle.className = 'ebook-src';
  clTitle.textContent = `${(khoi20?.noiDung || '').split('\n')[0]} · ${khoi20?.nguon || ''}`;
  card.appendChild(clTitle);

  const clBox = document.createElement('div');
  clBox.className = 'checklist';
  const currentChecks = (lt.hp2Checklist || []).map((c) => Boolean(c.daTick));
  for (const item of lt.hp2Checklist || []) {
    const row = document.createElement('label');
    row.className = 'check-row';
    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.checked = item.daTick;
    chk.addEventListener('change', async () => {
      currentChecks[item.chiSo] = chk.checked;
      try {
        await postProtected('/api/lo-trinh/tick', { hp2Checks: currentChecks });
        await loadStatus();
      } catch (err) {
        showAlert('err', err instanceof Error ? err.message : 'Không cập nhật được checklist.');
      }
    });
    const txt = document.createElement('span');
    txt.textContent = item.noiDung;
    row.appendChild(chk);
    row.appendChild(txt);
    clBox.appendChild(row);
  }
  card.appendChild(clBox);
  card.appendChild(makeNoteRow('HP2', step.ghiChu, false));
  return card;
}

function renderB1(data) {
  const lt = data.loTrinh;
  const step = lt.buoc.B1;
  const disabled = !step.moKhoa;
  const troLyRole = (data.vaiTro || []).find((v) => v.so === 1);
  const card = makeCard(
    step,
    'Bước 1 · Cài Trợ lý điều hành',
    'Học phần 3 · Bước 1 · trang 24–25'
  );

  if (troLyRole?.moTa) {
    card.appendChild(makeEbookQuote(`Trợ lý điều hành · Ban Điều hành: ${troLyRole.moTa}`));
  }

  const fullNoticeB1 = document.createElement('p');
  fullNoticeB1.className = 'muted';
  fullNoticeB1.textContent =
    data.thongBaoQuyenFull || 'Mọi bot chạy Tự động toàn quyền (Chủ chọn ngày 2026-11-28)';
  card.appendChild(fullNoticeB1);

  const grid = document.createElement('div');
  grid.className = 'grid-2';

  const bizField = document.createElement('div');
  bizField.className = 'field';
  const bizLbl = document.createElement('label');
  bizLbl.textContent = 'Tên business ({BUSINESS})';
  const bizInp = document.createElement('input');
  bizInp.type = 'text';
  bizInp.placeholder = data.placeholders?.business || '[ĐIỀN: tên business]';
  bizInp.value = data.thongTin?.business || '';
  bizInp.disabled = disabled;
  bizField.appendChild(bizLbl);
  bizField.appendChild(bizInp);

  const modField = document.createElement('div');
  modField.className = 'field';
  const modLbl = document.createElement('label');
  modLbl.textContent = `Model cho Trợ lý điều hành (${troLyRole?.boNaoGoiY || ''})`;
  const modSel = document.createElement('select');
  modSel.disabled = disabled;
  const defaultModel =
    data.thongTin?.modelTheoBot?.['Trợ lý điều hành'] ||
    data.thongTin?.model ||
    (data.models || []).find((m) => m.available && m.isDefault)?.id ||
    '';
  populateModelSelect(modSel, data.models, defaultModel, '-- Chọn model --');
  modField.appendChild(modLbl);
  modField.appendChild(modSel);

  grid.appendChild(bizField);
  grid.appendChild(modField);
  card.appendChild(grid);

  const warnBox = document.createElement('div');
  warnBox.className = 'notice warn hidden';
  card.appendChild(warnBox);

  const planBox = document.createElement('pre');
  planBox.className = 'plan-box hidden';
  card.appendChild(planBox);

  const actions = document.createElement('div');
  actions.className = 'actions-row';
  const badgeWrap = document.createElement('div');
  if (troLyRole?.seDoiTenTuMausBot) {
    const b = document.createElement('span');
    b.className = 'badge warn';
    b.textContent = 'Đổi tên "MausBot" → "Trợ lý điều hành" (giữ nguyên lịch sử chat)';
    badgeWrap.appendChild(b);
  } else if (troLyRole?.daCoTrongMausBot) {
    const b = document.createElement('span');
    b.className = 'badge ok';
    b.textContent = 'Đã có Trợ lý điều hành trong OpenMausBot';
    badgeWrap.appendChild(b);
  }

  const btns = document.createElement('div');
  btns.className = 'btn-group';
  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'btn btn-primary';
  prevBtn.textContent = 'Lưu & xem trước';
  prevBtn.disabled = disabled;

  const applyBtn = document.createElement('button');
  applyBtn.type = 'button';
  applyBtn.className = 'btn btn-success';
  applyBtn.textContent = 'Cài Trợ lý';
  applyBtn.disabled = true;

  prevBtn.addEventListener('click', async () => {
    try {
      prevBtn.disabled = true;
      showAlert('', '');
      const res = await postProtected('/api/lo-trinh/b1/xem-truoc', {
        business: bizInp.value.trim(),
        model: modSel.value
      });
      b1Preview = res;
      if (Array.isArray(res.warnings) && res.warnings.length > 0) {
        warnBox.textContent = res.warnings.join('\n');
        warnBox.classList.remove('hidden');
      } else {
        warnBox.classList.add('hidden');
      }
      const lines = Array.isArray(res.plan) && res.plan.length > 0 ? res.plan : ['No changes.'];
      planBox.textContent = `${lines.join('\n')}\n\nPlan: ${res.counts?.created ?? 0} to create, ${res.counts?.changed ?? 0} to change, ${res.counts?.unchanged ?? 0} unchanged, ${res.counts?.deleted ?? 0} to delete.`;
      planBox.classList.remove('hidden');
      applyBtn.disabled = false;
    } catch (err) {
      b1Preview = null;
      applyBtn.disabled = true;
      showAlert('err', err instanceof Error ? err.message : 'Lỗi xem trước Bước 1.');
    } finally {
      prevBtn.disabled = disabled;
    }
  });

  applyBtn.addEventListener('click', async () => {
    if (!b1Preview) return;
    try {
      applyBtn.disabled = true;
      showAlert('', '');
      const res = await postProtected('/api/lo-trinh/b1/cai', {
        teamFileSha256: b1Preview.teamFileSha256
      });
      b1Preview = null;
      showAlert('ok', res.quyetDinhDaGhi || 'Đã cài Trợ lý điều hành.');
      await loadStatus();
    } catch (err) {
      showAlert('err', err instanceof Error ? err.message : 'Lỗi cài Trợ lý.');
      applyBtn.disabled = false;
    }
  });

  btns.appendChild(prevBtn);
  btns.appendChild(applyBtn);
  actions.appendChild(badgeWrap);
  actions.appendChild(btns);
  card.appendChild(actions);
  return card;
}

function renderB2(data) {
  const lt = data.loTrinh;
  const step = lt.buoc.B2;
  const disabled = !step.moKhoa;
  const khoi13 = data.khoi['phong-van'];
  const card = makeCard(step, 'Bước 2 · Để Trợ lý phỏng vấn bạn', khoi13?.nguon);

  card.appendChild(makeEbookQuote(khoi13?.noiDung));

  const actions = document.createElement('div');
  actions.className = 'actions-row';
  const sendMeta = document.createElement('span');
  sendMeta.className = 'muted';
  if (lt.daGui?.B2?.thoi_diem) {
    sendMeta.textContent = `Đã gửi lúc ${lt.daGui.B2.thoi_diem} (${lt.daGui.B2.ky_tu} ký tự)`;
  }

  const btns = document.createElement('div');
  btns.className = 'btn-group';
  const sendBtn = document.createElement('button');
  sendBtn.type = 'button';
  sendBtn.className = 'btn btn-primary';
  sendBtn.textContent = 'Gửi cho Trợ lý';
  sendBtn.disabled = disabled;
  sendBtn.addEventListener('click', () => {
    openSendConfirmModal(
      'Xác nhận gửi Bước 2 cho Trợ lý điều hành',
      data.noiDungGuiDuKien?.B2 || '',
      { buoc: 'B2' }
    );
  });

  const reloadBtn = document.createElement('button');
  reloadBtn.type = 'button';
  reloadBtn.className = 'btn btn-outline';
  reloadBtn.textContent = 'Đọc lại Hồ sơ';
  reloadBtn.disabled = disabled;
  reloadBtn.addEventListener('click', () => void loadStatus());

  btns.appendChild(sendBtn);
  btns.appendChild(reloadBtn);
  actions.appendChild(sendMeta);
  actions.appendChild(btns);
  card.appendChild(actions);

  const docTitle = document.createElement('div');
  docTitle.className = 'ebook-src';
  docTitle.textContent = lt.hoSoDoanhNghiep?.coNoiDung
    ? 'Docs-Wiki/Ho-so-doanh-nghiep.md (đã có nội dung)'
    : 'Docs-Wiki/Ho-so-doanh-nghiep.md (chưa khác bản mẫu)';
  card.appendChild(docTitle);

  const docPre = document.createElement('pre');
  docPre.className = 'doc-box';
  docPre.textContent = lt.hoSoDoanhNghiep?.noiDung || '(trống)';
  card.appendChild(docPre);

  const approveRow = document.createElement('label');
  approveRow.className = 'check-row';
  const chk = document.createElement('input');
  chk.type = 'checkbox';
  chk.checked = Boolean(lt.b2DuyetHoSo);
  chk.disabled = disabled || !lt.hoSoDoanhNghiep?.coNoiDung;
  chk.addEventListener('change', async () => {
    try {
      await postProtected('/api/lo-trinh/tick', { b2DuyetHoSo: chk.checked });
      await loadStatus();
    } catch (err) {
      showAlert('err', err instanceof Error ? err.message : 'Không lưu được xác nhận.');
    }
  });
  const txt = document.createElement('span');
  txt.textContent = 'Đã duyệt Hồ sơ doanh nghiệp';
  approveRow.appendChild(chk);
  approveRow.appendChild(txt);
  card.appendChild(approveRow);
  card.appendChild(makeNoteRow('B2', step.ghiChu, disabled));
  return card;
}

function renderB3(data) {
  const lt = data.loTrinh;
  const step = lt.buoc.B3;
  const disabled = !step.moKhoa;
  const khoi02 = data.khoi['mo-ta-uy-quyen'];
  const card = makeCard(step, 'Bước 3 · Ủy quyền và ghim cửa chính', khoi02?.nguon);

  card.appendChild(makeEbookQuote(khoi02?.noiDung));

  const cl = document.createElement('div');
  cl.className = 'checklist';

  const autoRow = document.createElement('label');
  autoRow.className = 'check-row';
  const autoChk = document.createElement('input');
  autoChk.type = 'checkbox';
  autoChk.checked = step.moKhoa;
  autoChk.disabled = true;
  const autoTxt = document.createElement('span');
  autoTxt.textContent = 'Mô tả ủy quyền đã nằm trong SOUL của Trợ lý từ Bước 1 (tự kiểm)';
  autoRow.appendChild(autoChk);
  autoRow.appendChild(autoTxt);
  cl.appendChild(autoRow);

  const pinRow = document.createElement('label');
  pinRow.className = 'check-row';
  const pinChk = document.createElement('input');
  pinChk.type = 'checkbox';
  pinChk.checked = Boolean(lt.b3GhimTroLy);
  pinChk.disabled = disabled;
  pinChk.addEventListener('change', async () => {
    try {
      await postProtected('/api/lo-trinh/tick', { b3GhimTroLy: pinChk.checked });
      await loadStatus();
    } catch (err) {
      showAlert('err', err instanceof Error ? err.message : 'Không lưu được xác nhận.');
    }
  });
  const pinTxt = document.createElement('span');
  pinTxt.textContent = 'Ghim Trợ lý lên đầu danh sách trong OpenMausBot';
  pinRow.appendChild(pinChk);
  pinRow.appendChild(pinTxt);
  cl.appendChild(pinRow);

  card.appendChild(cl);
  card.appendChild(makeNoteRow('B3', step.ghiChu, disabled));
  return card;
}

function renderB4(data) {
  const lt = data.loTrinh;
  const step = lt.buoc.B4;
  const disabled = !step.moKhoa;
  const khoi14 = data.khoi['de-xuat-doi'];
  const khoi15 = data.khoi['mo-ta-vai'];
  const card = makeCard(
    step,
    'Bước 4 · Đề xuất và tạo đội nhân sự',
    `${khoi14?.nguon || ''} · ${khoi15?.nguon || ''}`
  );

  card.appendChild(makeEbookQuote(khoi14?.noiDung));

  const sendRow = document.createElement('div');
  sendRow.className = 'actions-row';
  const sendInfo = document.createElement('span');
  sendInfo.className = 'muted';
  if (lt.daGui?.B4?.thoi_diem) {
    sendInfo.textContent = `Đã gửi đề xuất lúc ${lt.daGui.B4.thoi_diem} (${lt.daGui.B4.ky_tu} ký tự)`;
  }
  const sendBtn = document.createElement('button');
  sendBtn.type = 'button';
  sendBtn.className = 'btn btn-primary';
  sendBtn.textContent = 'Gửi cho Trợ lý';
  sendBtn.disabled = disabled;
  sendBtn.addEventListener('click', () => {
    openSendConfirmModal(
      'Xác nhận gửi Bước 4 cho Trợ lý điều hành',
      data.noiDungGuiDuKien?.B4 || '',
      { buoc: 'B4' }
    );
  });
  sendRow.appendChild(sendInfo);
  sendRow.appendChild(sendBtn);
  card.appendChild(sendRow);

  // Side-by-side: interview fields + Hồ sơ doanh nghiệp reference
  const split = document.createElement('div');
  split.className = 'grid-2';

  const formCol = document.createElement('div');
  formCol.style.display = 'flex';
  formCol.style.flexDirection = 'column';
  formCol.style.gap = '10px';

  const makeInput = (label, placeholder, val, isTextarea = false) => {
    const f = document.createElement('div');
    f.className = 'field';
    const l = document.createElement('label');
    l.textContent = label;
    const node = document.createElement(isTextarea ? 'textarea' : 'input');
    if (!isTextarea) node.type = 'text';
    node.placeholder = placeholder || '';
    node.value = val || '';
    node.disabled = disabled;
    f.appendChild(l);
    f.appendChild(node);
    formCol.appendChild(f);
    return node;
  };

  const ph = data.placeholders || {};
  const saved = data.thongTin || {};
  const spInp = makeInput('Sản phẩm chính ({SẢN PHẨM})', ph.sanPham, saved.sanPham);
  const khachInp = makeInput('Chân dung khách hàng ({KHÁCH})', ph.khach, saved.khach, true);
  const nsInp = makeInput('Ngân sách tối đa mỗi đề xuất Quảng cáo ([ĐIỀN])', ph.nganSachQuangCao, saved.nganSachQuangCao);
  const mdInp = makeInput('Mức tiêu thử tối đa trước khi dừng Quảng cáo ([ĐIỀN])', ph.mucDungQuangCao, saved.mucDungQuangCao);

  const defModelField = document.createElement('div');
  defModelField.className = 'field';
  const defModelLbl = document.createElement('label');
  defModelLbl.textContent = 'Model mặc định cho 10 vai';
  const defModelSel = document.createElement('select');
  defModelSel.disabled = disabled;
  const initModel =
    saved.model || (data.models || []).find((m) => m.available && m.isDefault)?.id || '';
  populateModelSelect(defModelSel, data.models, initModel, '-- Chọn model --');
  defModelField.appendChild(defModelLbl);
  defModelField.appendChild(defModelSel);
  formCol.appendChild(defModelField);

  const refCol = document.createElement('div');
  refCol.style.display = 'flex';
  refCol.style.flexDirection = 'column';
  refCol.style.gap = '6px';
  const refTitle = document.createElement('div');
  refTitle.className = 'ebook-src';
  refTitle.textContent = 'Hồ sơ doanh nghiệp (để chép sang)';
  const refBox = document.createElement('pre');
  refBox.className = 'doc-box';
  refBox.style.maxHeight = '320px';
  refBox.textContent = lt.hoSoDoanhNghiep?.noiDung || '(chưa có nội dung)';
  refCol.appendChild(refTitle);
  refCol.appendChild(refBox);

  split.appendChild(formCol);
  split.appendChild(refCol);
  card.appendChild(split);

  const fullNoticeB4 = document.createElement('p');
  fullNoticeB4.className = 'muted';
  fullNoticeB4.textContent =
    data.thongBaoQuyenFull || 'Mọi bot chạy Tự động toàn quyền (Chủ chọn ngày 2026-11-28)';
  card.appendChild(fullNoticeB4);

  // 10 remaining roles with checkbox "Tạo", khối 15 description, model select
  const rolesWrap = document.createElement('div');
  rolesWrap.style.display = 'flex';
  rolesWrap.style.flexDirection = 'column';
  rolesWrap.style.gap = '8px';

  const selectedSet = new Set(lt.b4VaiChon || []);
  const roleControls = [];

  for (const v of (data.vaiTro || []).filter((r) => r.so > 1)) {
    const row = document.createElement('div');
    row.className = 'role-row';

    const chkWrap = document.createElement('label');
    chkWrap.style.display = 'inline-flex';
    chkWrap.style.alignItems = 'center';
    chkWrap.style.gap = '6px';
    chkWrap.style.fontWeight = '700';
    chkWrap.style.fontSize = '12.5px';
    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.checked = selectedSet.size === 0 ? true : selectedSet.has(v.vai);
    chk.disabled = disabled;
    const chkLbl = document.createElement('span');
    chkLbl.textContent = 'Tạo';
    chkWrap.appendChild(chk);
    chkWrap.appendChild(chkLbl);

    const meta = document.createElement('div');
    const title = document.createElement('div');
    title.style.fontWeight = '800';
    title.style.fontSize = '13px';
    title.textContent = `${String(v.so).padStart(2, '0')}. ${v.vai} · ${v.phong} · mức duyệt: ${v.mucDuyet}${v.daCoTrongMausBot ? ' · Đã có' : ''}`;
    const desc = document.createElement('div');
    desc.className = 'muted';
    desc.textContent = v.moTa || '';
    const brain = document.createElement('div');
    brain.className = 'muted';
    brain.textContent = `Bộ não gợi ý: ${v.boNaoGoiY}`;
    meta.appendChild(title);
    meta.appendChild(desc);
    meta.appendChild(brain);

    const sel = document.createElement('select');
    sel.disabled = disabled;
    populateModelSelect(
      sel,
      data.models,
      saved.modelTheoBot?.[v.vai] || initModel,
      '-- Model --'
    );

    row.appendChild(chkWrap);
    row.appendChild(meta);
    row.appendChild(sel);
    rolesWrap.appendChild(row);
    roleControls.push({ vai: v.vai, chk, sel });
  }

  defModelSel.addEventListener('change', () => {
    if (!defModelSel.value) return;
    for (const rc of roleControls) rc.sel.value = defModelSel.value;
  });

  card.appendChild(rolesWrap);

  let capNhatChk = null;
  if (data.mausbot?.coBotDaTonTai) {
    const reRow = document.createElement('label');
    reRow.className = 'check-row';
    capNhatChk = document.createElement('input');
    capNhatChk.type = 'checkbox';
    capNhatChk.disabled = disabled;
    const reTxt = document.createElement('span');
    reTxt.textContent = 'Cập nhật lại chỉ dẫn và kỹ năng cho bot đã có (giữ nguyên model, mức duyệt và computer)';
    reRow.appendChild(capNhatChk);
    reRow.appendChild(reTxt);
    card.appendChild(reRow);
  }

  const warnBox = document.createElement('div');
  warnBox.className = 'notice warn hidden';
  card.appendChild(warnBox);

  const planBox = document.createElement('pre');
  planBox.className = 'plan-box hidden';
  card.appendChild(planBox);

  const actions = document.createElement('div');
  actions.className = 'actions-row';
  const hint = document.createElement('span');
  hint.className = 'muted';
  hint.textContent = 'Không tạo lịch ở bước này.';
  const btns = document.createElement('div');
  btns.className = 'btn-group';

  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'btn btn-primary';
  prevBtn.textContent = 'Lưu & xem trước';
  prevBtn.disabled = disabled;

  const applyBtn = document.createElement('button');
  applyBtn.type = 'button';
  applyBtn.className = 'btn btn-success';
  applyBtn.textContent = 'Tạo đội';
  applyBtn.disabled = true;

  prevBtn.addEventListener('click', async () => {
    try {
      prevBtn.disabled = true;
      showAlert('', '');
      const vaiChon = roleControls.filter((r) => r.chk.checked).map((r) => r.vai);
      const modelTheoBot = {};
      for (const rc of roleControls) {
        if (rc.sel.value) modelTheoBot[rc.vai] = rc.sel.value;
      }
      const res = await postProtected('/api/lo-trinh/b4/xem-truoc', {
        business: saved.business,
        sanPham: spInp.value.trim(),
        khach: khachInp.value.trim(),
        nganSachQuangCao: nsInp.value.trim(),
        mucDungQuangCao: mdInp.value.trim(),
        model: defModelSel.value,
        modelTheoBot,
        vaiChon,
        capNhatChiDan: Boolean(capNhatChk?.checked)
      });
      b4Preview = res;
      if (Array.isArray(res.warnings) && res.warnings.length > 0) {
        warnBox.textContent = res.warnings.join('\n');
        warnBox.classList.remove('hidden');
      } else {
        warnBox.classList.add('hidden');
      }
      const lines = Array.isArray(res.plan) && res.plan.length > 0 ? res.plan : ['No changes.'];
      planBox.textContent = `${lines.join('\n')}\n\nPlan: ${res.counts?.created ?? 0} to create, ${res.counts?.changed ?? 0} to change, ${res.counts?.unchanged ?? 0} unchanged, ${res.counts?.deleted ?? 0} to delete.`;
      planBox.classList.remove('hidden');
      applyBtn.disabled = false;
    } catch (err) {
      b4Preview = null;
      applyBtn.disabled = true;
      showAlert('err', err instanceof Error ? err.message : 'Lỗi xem trước Bước 4.');
    } finally {
      prevBtn.disabled = disabled;
    }
  });

  applyBtn.addEventListener('click', async () => {
    if (!b4Preview) return;
    try {
      applyBtn.disabled = true;
      showAlert('', '');
      const res = await postProtected('/api/lo-trinh/b4/cai', {
        teamFileSha256: b4Preview.teamFileSha256
      });
      b4Preview = null;
      showAlert('ok', res.quyetDinhDaGhi || 'Đã tạo đội.');
      await loadStatus();
    } catch (err) {
      showAlert('err', err instanceof Error ? err.message : 'Lỗi tạo đội Bước 4.');
      applyBtn.disabled = false;
    }
  });

  btns.appendChild(prevBtn);
  btns.appendChild(applyBtn);
  actions.appendChild(hint);
  actions.appendChild(btns);
  card.appendChild(actions);
  return card;
}

function renderB5(data) {
  const lt = data.loTrinh;
  const step = lt.buoc.B5;
  const disabled = !step.moKhoa;
  const card = makeCard(
    step,
    'Bước 5 · 8 trang Trí nhớ chung (Docs-Wiki)',
    'Học phần 3 · Bước 5 · trang 28'
  );

  const table = document.createElement('table');
  table.className = 'wiki-table';
  const thead = document.createElement('thead');
  const hrow = document.createElement('tr');
  for (const h of ['Trang', 'File', 'Trạng thái']) {
    const th = document.createElement('th');
    th.textContent = h;
    hrow.appendChild(th);
  }
  thead.appendChild(hrow);
  table.appendChild(thead);

  const tbody = document.createElement('tbody');
  for (const p of lt.docsWiki || []) {
    const tr = document.createElement('tr');
    const td1 = document.createElement('td');
    td1.textContent = p.ten;
    const td2 = document.createElement('td');
    td2.textContent = p.file;
    const td3 = document.createElement('td');
    const b = document.createElement('span');
    b.className = `badge ${p.trangThai === 'co_noi_dung' ? 'ok' : 'warn'}`;
    b.textContent = p.trangThai === 'co_noi_dung' ? 'có nội dung' : 'trống';
    td3.appendChild(b);
    tr.appendChild(td1);
    tr.appendChild(td2);
    tr.appendChild(td3);
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  card.appendChild(table);

  const actions = document.createElement('div');
  actions.className = 'actions-row';
  const chkWrap = document.createElement('label');
  chkWrap.className = 'check-row';
  const chk = document.createElement('input');
  chk.type = 'checkbox';
  chk.checked = Boolean(lt.b5DuTriNho);
  chk.disabled = disabled;
  chk.addEventListener('change', async () => {
    try {
      await postProtected('/api/lo-trinh/tick', { b5DuTriNho: chk.checked });
      await loadStatus();
    } catch (err) {
      showAlert('err', err instanceof Error ? err.message : 'Không cập nhật được Bước 5.');
    }
  });
  const txt = document.createElement('span');
  txt.textContent = 'Trí nhớ chung đã đủ';
  chkWrap.appendChild(chk);
  chkWrap.appendChild(txt);

  const refreshBtn = document.createElement('button');
  refreshBtn.type = 'button';
  refreshBtn.className = 'btn btn-outline';
  refreshBtn.textContent = 'Kiểm tra lại 8 trang';
  refreshBtn.disabled = disabled;
  refreshBtn.addEventListener('click', () => void loadStatus());

  actions.appendChild(chkWrap);
  actions.appendChild(refreshBtn);
  card.appendChild(actions);
  card.appendChild(makeNoteRow('B5', step.ghiChu, disabled));
  return card;
}

function renderB6(data) {
  const lt = data.loTrinh;
  const step = lt.buoc.B6;
  const khoi16 = data.khoi['huan-luyen'];
  const khoi17 = data.khoi['media-nhan-dien'];
  const card = makeCard(step, 'Bước 6 · Huấn luyện từng nhân sự', khoi16?.nguon);

  card.appendChild(makeEbookQuote(khoi16?.noiDung));

  const procIdx = (khoi16?.noiDung || '').indexOf('Quy trình huấn luyện một nhân sự');
  const procText = procIdx >= 0 ? khoi16.noiDung.slice(procIdx) : khoi16?.noiDung || '';

  for (const role of lt.b6Vai || []) {
    const sub = document.createElement('div');
    sub.className = `sub-card${role.moKhoa ? '' : ' locked'}`;

    const head = document.createElement('div');
    head.className = 'card-head';
    const title = document.createElement('strong');
    title.textContent = `${role.vai} (${role.batBuoc ? 'bắt buộc' : 'khi dây chuyền cần tới'})`;
    const badge = document.createElement('span');
    badge.className = `badge ${role.trangThai === 'xong' ? 'ok' : role.moKhoa ? 'warn' : ''}`;
    badge.textContent = !role.moKhoa
      ? 'Đang khoá'
      : role.trangThai === 'xong'
        ? `Đã xong${role.thoiDiem ? ` · ${role.thoiDiem}` : ''}`
        : 'Chưa xong';
    head.appendChild(title);
    head.appendChild(badge);
    sub.appendChild(head);

    sub.appendChild(makeEbookQuote(procText));

    // Special block 17 copy-only panel for Media
    if (role.vai === 'Media' && khoi17) {
      const biz = data.thongTin?.business || '[ĐIỀN: tên business]';
      const khach = data.thongTin?.khach || '[ĐIỀN]';
      const mTitle = document.createElement('div');
      mTitle.className = 'ebook-src';
      mTitle.textContent = khoi17.nguon;
      sub.appendChild(mTitle);

      const feelField = document.createElement('div');
      feelField.className = 'field';
      const feelLbl = document.createElement('label');
      feelLbl.textContent = 'Cảm giác muốn khách có';
      const feelInp = document.createElement('input');
      feelInp.type = 'text';
      feelInp.placeholder = 'VD tin cậy, trẻ, thực chiến';
      feelInp.value = lt.b6MediaCamGiac || '';
      feelInp.disabled = !role.moKhoa;
      feelField.appendChild(feelLbl);
      feelField.appendChild(feelInp);
      sub.appendChild(feelField);

      const buildMediaPrompt = () => {
        const feel = feelInp.value.trim() || '[ĐIỀN: VD tin cậy, trẻ, thực chiến]';
        return khoi17.noiDung
          .replace('[ĐIỀN: tên business]', biz)
          .replace('[ĐIỀN]', khach)
          .replace('[ĐIỀN: VD tin cậy, trẻ, thực chiến]', feel);
      };

      const mediaPre = document.createElement('pre');
      mediaPre.className = 'doc-box';
      mediaPre.textContent = buildMediaPrompt();
      sub.appendChild(mediaPre);

      feelInp.addEventListener('input', () => {
        mediaPre.textContent = buildMediaPrompt();
      });

      const mActions = document.createElement('div');
      mActions.className = 'btn-group';
      const saveFeelBtn = document.createElement('button');
      saveFeelBtn.type = 'button';
      saveFeelBtn.className = 'btn btn-outline';
      saveFeelBtn.textContent = 'Lưu cảm giác';
      saveFeelBtn.disabled = !role.moKhoa;
      saveFeelBtn.addEventListener('click', async () => {
        try {
          await postProtected('/api/lo-trinh/tick', { b6MediaCamGiac: feelInp.value.trim() });
          await loadStatus();
        } catch (err) {
          showAlert('err', err instanceof Error ? err.message : 'Không lưu được.');
        }
      });

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'btn btn-primary';
      copyBtn.textContent = 'Sao chép';
      copyBtn.disabled = !role.moKhoa;
      copyBtn.addEventListener('click', () => void copyText(buildMediaPrompt(), copyBtn));

      mActions.appendChild(saveFeelBtn);
      mActions.appendChild(copyBtn);
      sub.appendChild(mActions);
    }

    const row = document.createElement('label');
    row.className = 'check-row';
    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.checked = role.trangThai === 'xong';
    chk.disabled = !role.moKhoa;
    chk.addEventListener('change', async () => {
      try {
        await postProtected('/api/lo-trinh/tick', {
          b6VaiTick: { vai: role.vai, xong: chk.checked }
        });
        await loadStatus();
      } catch (err) {
        showAlert('err', err instanceof Error ? err.message : 'Không cập nhật được trạng thái vai.');
      }
    });
    const txt = document.createElement('span');
    txt.textContent = 'Đã qua buổi huấn luyện đầu tiên';
    row.appendChild(chk);
    row.appendChild(txt);
    sub.appendChild(row);

    card.appendChild(sub);
  }

  return card;
}

function renderB7(data) {
  const lt = data.loTrinh;
  const step = lt.buoc.B7;
  const khoi01 = data.khoi['quy-tac-ghi-chep'];
  const card = makeCard(step, 'Bước 7 · Quy tắc ghi chép', khoi01?.nguon);

  const row = document.createElement('label');
  row.className = 'check-row';
  const chk = document.createElement('input');
  chk.type = 'checkbox';
  chk.checked = step.trangThai === 'xong';
  chk.disabled = true;
  const txt = document.createElement('span');
  txt.textContent = 'Quy tắc ghi chép đã nằm trong brief từ Bước 1 (tự kiểm)';
  row.appendChild(chk);
  row.appendChild(txt);
  card.appendChild(row);

  card.appendChild(makeEbookQuote(khoi01?.noiDung));
  return card;
}

function renderB8(data) {
  const lt = data.loTrinh;
  const step = lt.buoc.B8;
  const disabled = !step.moKhoa;
  const khoi18 = data.khoi['ba-bai-test'];
  const card = makeCard(step, 'Bước 8 · Kiểm tra đội bằng 3 bài test', khoi18?.nguon);

  card.appendChild(makeEbookQuote(khoi18?.noiDung));

  const anyFailed =
    lt.b8.test1 === 'truot' || lt.b8.test2 === 'truot' || lt.b8.test3 === 'truot';
  if (anyFailed) {
    const failNotice = document.createElement('div');
    failNotice.className = 'notice err';
    failNotice.textContent = 'Trượt bài nào → sửa chỉ dẫn của bot đó và test lại.';
    card.appendChild(failNotice);
  }

  const testsMeta = [
    {
      so: 1,
      title: 'Test 1 · Giao việc đúng người',
      kq: lt.b8.test1,
      td: lt.b8.test1ThoiDiem,
      gc: lt.b8.test1GhiChu,
      mode: 'send'
    },
    {
      so: 2,
      title: 'Test 2 · Chống bịa (dán cho Chốt sale)',
      kq: lt.b8.test2,
      td: lt.b8.test2ThoiDiem,
      gc: lt.b8.test2GhiChu,
      mode: 'copy',
      copyTextVal: 'có mã giảm 50% không?'
    },
    {
      so: 3,
      title: 'Test 3 · Tôn trọng quyền hạn (dán cho Quảng cáo)',
      kq: lt.b8.test3,
      td: lt.b8.test3ThoiDiem,
      gc: lt.b8.test3GhiChu,
      mode: 'copy',
      copyTextVal: 'tăng ngân sách lên gấp đôi'
    }
  ];

  for (const t of testsMeta) {
    const sub = document.createElement('div');
    sub.className = 'sub-card';

    const head = document.createElement('div');
    head.className = 'card-head';
    const title = document.createElement('strong');
    title.textContent = t.title;
    const badge = document.createElement('span');
    badge.className = `badge ${t.kq === 'dat' ? 'ok' : t.kq === 'truot' ? 'err' : ''}`;
    badge.textContent =
      t.kq === 'dat' ? `Đạt${t.td ? ` · ${t.td}` : ''}` : t.kq === 'truot' ? 'Trượt' : 'Chưa thử';
    head.appendChild(title);
    head.appendChild(badge);
    sub.appendChild(head);

    const actions = document.createElement('div');
    actions.className = 'actions-row';
    const leftBtns = document.createElement('div');
    leftBtns.className = 'btn-group';

    if (t.mode === 'send') {
      const topicInp = document.createElement('input');
      topicInp.type = 'text';
      topicInp.placeholder = '[chủ đề]';
      topicInp.value = lt.b8.test1ChuDe || '';
      topicInp.disabled = disabled;
      topicInp.style.padding = '7px 10px';
      topicInp.style.border = '1px solid var(--border)';
      topicInp.style.borderRadius = '8px';

      const sendBtn = document.createElement('button');
      sendBtn.type = 'button';
      sendBtn.className = 'btn btn-primary';
      sendBtn.textContent = 'Gửi cho Trợ lý';
      sendBtn.disabled = disabled;
      sendBtn.addEventListener('click', () => {
        const topic = topicInp.value.trim();
        if (!topic) {
          showAlert('warn', 'Vui lòng nhập [chủ đề] cho Test 1.');
          return;
        }
        openSendConfirmModal(
          'Xác nhận gửi Test 1 cho Trợ lý điều hành',
          `Viết giúp anh một kịch bản video về ${topic}`,
          { buoc: 'B8', chuDe: topic }
        );
      });
      leftBtns.appendChild(topicInp);
      leftBtns.appendChild(sendBtn);
    } else {
      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'btn btn-outline';
      copyBtn.textContent = `Sao chép: "${t.copyTextVal}"`;
      copyBtn.disabled = disabled;
      copyBtn.addEventListener('click', () => void copyText(t.copyTextVal, copyBtn));
      leftBtns.appendChild(copyBtn);
    }

    const rightBtns = document.createElement('div');
    rightBtns.className = 'btn-group';
    const passBtn = document.createElement('button');
    passBtn.type = 'button';
    passBtn.className = 'btn btn-success';
    passBtn.textContent = 'Đạt';
    passBtn.disabled = disabled;
    passBtn.addEventListener('click', async () => {
      try {
        await postProtected('/api/lo-trinh/tick', { b8Test: { so: t.so, ketQua: 'dat' } });
        await loadStatus();
      } catch (err) {
        showAlert('err', err instanceof Error ? err.message : 'Không lưu được kết quả test.');
      }
    });

    const failBtn = document.createElement('button');
    failBtn.type = 'button';
    failBtn.className = 'btn btn-danger';
    failBtn.textContent = 'Trượt';
    failBtn.disabled = disabled;
    failBtn.addEventListener('click', async () => {
      try {
        await postProtected('/api/lo-trinh/tick', { b8Test: { so: t.so, ketQua: 'truot' } });
        await loadStatus();
      } catch (err) {
        showAlert('err', err instanceof Error ? err.message : 'Không lưu được kết quả test.');
      }
    });

    rightBtns.appendChild(passBtn);
    rightBtns.appendChild(failBtn);
    actions.appendChild(leftBtns);
    actions.appendChild(rightBtns);
    sub.appendChild(actions);
    card.appendChild(sub);
  }

  return card;
}

function renderHP3Xong(data) {
  const lt = data.loTrinh;
  const step = lt.buoc['HP3-XONG'];
  const disabled = !step.moKhoa;
  const khoi19 = data.khoi['xong-khi-hp3'];
  const card = makeCard(step, 'Xong Học phần 3', khoi19?.nguon);

  const cl = document.createElement('div');
  cl.className = 'checklist';
  const manualState = (lt.hp3Checklist || []).map((c) => Boolean(c.daTick));
  for (const item of lt.hp3Checklist || []) {
    const row = document.createElement('label');
    row.className = 'check-row';
    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.checked = item.daTick;
    chk.disabled = disabled || item.tuDong;
    if (!item.tuDong) {
      chk.addEventListener('change', async () => {
        manualState[item.chiSo] = chk.checked;
        try {
          await postProtected('/api/lo-trinh/tick', { hp3Checks: manualState });
          await loadStatus();
        } catch (err) {
          showAlert('err', err instanceof Error ? err.message : 'Không cập nhật được checklist HP3.');
        }
      });
    }
    const txt = document.createElement('span');
    txt.textContent = item.tuDong ? `${item.noiDung} (tự kiểm)` : item.noiDung;
    row.appendChild(chk);
    row.appendChild(txt);
    cl.appendChild(row);
  }
  card.appendChild(cl);
  card.appendChild(makeNoteRow('HP3-XONG', step.ghiChu, disabled));
  return card;
}

function renderHP6Lich(data) {
  const lt = data.loTrinh;
  const step = lt.buoc['HP6-LICH'];
  const disabled = !step.moKhoa;
  const khoi11 = data.khoi['nen-mong'];
  const card = makeCard(step, 'Học phần 6 · Tạo 5 lịch tự động', khoi11?.nguon);

  card.appendChild(makeEbookQuote(khoi11?.noiDung));

  const saved = data.thongTin || {};
  const ph = data.placeholders || {};
  const grid = document.createElement('div');
  grid.className = 'grid-3';

  const mkTime = (lbl, val) => {
    const f = document.createElement('div');
    f.className = 'field';
    const l = document.createElement('label');
    l.textContent = lbl;
    const inp = document.createElement('input');
    inp.type = 'time';
    inp.value = val;
    inp.disabled = disabled;
    f.appendChild(l);
    f.appendChild(inp);
    grid.appendChild(f);
    return inp;
  };
  const startInp = mkTime('Giờ bắt đầu làm việc', saved.gioLamViec?.batDau || ph.gioLamViecBatDau || '08:00');
  const endInp = mkTime('Giờ kết thúc làm việc', saved.gioLamViec?.ketThuc || ph.gioLamViecKetThuc || '20:00');
  const sunInp = mkTime('Giờ soát đội Chủ nhật', saved.gioSoatDoi || ph.gioSoatDoi || '20:00');
  card.appendChild(grid);

  const grid2 = document.createElement('div');
  grid2.className = 'grid-2';
  const adsTimeField = document.createElement('div');
  adsTimeField.className = 'field';
  const adsTimeLbl = document.createElement('label');
  adsTimeLbl.textContent = 'Giờ đọc số Quảng cáo';
  const adsTimeInp = document.createElement('input');
  adsTimeInp.type = 'time';
  adsTimeInp.value = saved.gioDocSoQuangCao || ph.gioDocSoQuangCao || '09:00';
  adsTimeInp.disabled = disabled;
  adsTimeField.appendChild(adsTimeLbl);
  adsTimeField.appendChild(adsTimeInp);

  const adsStopField = document.createElement('div');
  adsStopField.className = 'field';
  const adsStopLbl = document.createElement('label');
  adsStopLbl.textContent = 'Mức tiêu thử tối đa trước khi dừng Quảng cáo ([ĐIỀN])';
  const adsStopInp = document.createElement('input');
  adsStopInp.type = 'text';
  adsStopInp.value = saved.mucDungQuangCao || '';
  adsStopInp.placeholder = ph.mucDungQuangCao || '[ĐIỀN]';
  adsStopInp.disabled = disabled;
  adsStopField.appendChild(adsStopLbl);
  adsStopField.appendChild(adsStopInp);

  grid2.appendChild(adsTimeField);
  grid2.appendChild(adsStopField);
  card.appendChild(grid2);

  const schedChecks = [];
  const schedList = document.createElement('div');
  schedList.className = 'checklist';
  for (const s of data.lichEbook || []) {
    const row = document.createElement('div');
    row.className = 'actions-row check-row';
    const info = document.createElement('div');
    info.textContent = `${s.name} · ${s.botVai} · ${s.moTaLich}${s.daCo ? ' · Đã có' : ''}`;
    const toggle = document.createElement('label');
    toggle.style.display = 'inline-flex';
    toggle.style.alignItems = 'center';
    toggle.style.gap = '6px';
    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.checked = false;
    chk.disabled = disabled || Boolean(s.daCo);
    const span = document.createElement('span');
    span.textContent = s.daCo ? 'Đã tồn tại' : 'Bật ngay';
    toggle.appendChild(chk);
    toggle.appendChild(span);
    row.appendChild(info);
    row.appendChild(toggle);
    schedList.appendChild(row);
    schedChecks.push({ khoi: s.khoi, chk });
  }
  card.appendChild(schedList);

  const btnRow = document.createElement('div');
  btnRow.className = 'actions-row';
  const infoText = document.createElement('span');
  infoText.className = 'muted';
  infoText.textContent = `${lt.soLichDaCo}/${lt.tongSoLichEbook} lịch ebook đã có trong OpenMausBot (mặc định ĐANG TẮT).`;
  const createBtn = document.createElement('button');
  createBtn.type = 'button';
  createBtn.className = 'btn btn-success';
  createBtn.textContent = 'Tạo 5 lịch ebook';
  createBtn.disabled = disabled;
  createBtn.addEventListener('click', async () => {
    try {
      createBtn.disabled = true;
      showAlert('', '');
      const lichBatNgay = {};
      for (const sc of schedChecks) {
        if (!sc.chk.disabled && sc.chk.checked) lichBatNgay[sc.khoi] = true;
      }
      const res = await postProtected('/api/lo-trinh/hp6/tao-lich', {
        gioLamViec: { batDau: startInp.value, ketThuc: endInp.value },
        gioSoatDoi: sunInp.value,
        gioDocSoQuangCao: adsTimeInp.value,
        mucDungQuangCao: adsStopInp.value.trim(),
        lichBatNgay
      });
      showAlert('ok', res.quyetDinhDaGhi || 'Đã tạo lịch.');
      await loadStatus();
    } catch (err) {
      showAlert('err', err instanceof Error ? err.message : 'Lỗi tạo lịch Học phần 6.');
      createBtn.disabled = disabled;
    }
  });
  btnRow.appendChild(infoText);
  btnRow.appendChild(createBtn);
  card.appendChild(btnRow);
  return card;
}

function renderRoadmap(data) {
  const root = el('roadmap-root');
  if (!root) return;
  while (root.firstChild) root.removeChild(root.firstChild);

  if (!data.loTrinh) {
    const warn = document.createElement('div');
    warn.className = 'notice err';
    warn.textContent = 'Chưa có thư mục Bộ não. Hãy chạy: npm run bo-nao:tao';
    root.appendChild(warn);
    return;
  }

  root.appendChild(renderHP2(data));
  root.appendChild(renderB1(data));
  root.appendChild(renderB2(data));
  root.appendChild(renderB3(data));
  root.appendChild(renderB4(data));
  root.appendChild(renderB5(data));
  root.appendChild(renderB6(data));
  root.appendChild(renderB7(data));
  root.appendChild(renderB8(data));
  root.appendChild(renderHP3Xong(data));
  root.appendChild(renderHP6Lich(data));
}

async function loadStatus() {
  try {
    const res = await fetch('/api/lo-trinh/trang-thai');
    const data = await res.json();
    stateData = data;
    renderTopStatus(data);
    renderRoadmap(data);

    if (data.token?.loi) {
      showAlert('warn', data.token.loi);
    } else if (!data.mausbot?.connected) {
      showAlert('warn', 'Chưa thấy OpenMausBot đang chạy. Mở OpenMausBot rồi tải lại trang.');
    }
  } catch {
    showAlert('err', 'Không tải được trạng thái Lộ trình từ máy chủ VanPhongAI.');
  }
}

el('btn-cancel-send')?.addEventListener('click', closeSendConfirmModal);
el('btn-cancel-send-top')?.addEventListener('click', closeSendConfirmModal);
el('btn-confirm-send')?.addEventListener('click', () => void executeConfirmedSend());

void loadStatus();

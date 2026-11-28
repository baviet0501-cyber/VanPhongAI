const VANPHONGAI_TOKEN =
  document.querySelector('meta[name="vanphongai-token"]')?.getAttribute('content') || '';

let stateData = null;
let currentPreview = null;
let formDirtySincePreview = false;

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

function invalidatePreview(reason) {
  formDirtySincePreview = true;
  currentPreview = null;
  const btn = el('btn-cai-doi');
  const hint = el('install-ready-hint');
  const previewText = el('preview-status-text');
  if (btn) btn.disabled = true;
  if (reason && hint) hint.textContent = reason;
  if (reason && previewText) previewText.textContent = reason;
}

function renderStatusPills(data) {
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
}

function buildModelOptions(selectEl, models, selectedValue, placeholderText) {
  while (selectEl.firstChild) selectEl.removeChild(selectEl.firstChild);

  if (!Array.isArray(models) || models.length === 0) {
    const opt = document.createElement('option');
    opt.value = selectedValue || '';
    opt.textContent = selectedValue || placeholderText || 'Chưa đọc được danh sách model từ OpenMausBot';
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
      const customOpt = document.createElement('option');
      customOpt.value = selectedValue;
      customOpt.textContent = `${selectedValue} (đã lưu)`;
      selectEl.appendChild(customOpt);
    }
    selectEl.value = selectedValue;
  }
}

function renderInterviewForm(data) {
  const ph = data.placeholders || {};
  const saved = data.thongTin || null;

  const setField = (id, val, placeholder) => {
    const node = el(id);
    if (!node) return;
    if (placeholder) node.placeholder = placeholder;
    node.value = val || '';
  };

  setField('input-business', saved?.business, ph.business);
  setField('input-san-pham', saved?.sanPham, ph.sanPham);
  setField('input-khach', saved?.khach, ph.khach);
  setField('input-ngan-sach-qc', saved?.nganSachQuangCao, ph.nganSachQuangCao);
  setField('input-muc-dung-qc', saved?.mucDungQuangCao, ph.mucDungQuangCao);

  const batDau = el('input-gio-bat-dau');
  const ketThuc = el('input-gio-ket-thuc');
  const soatDoi = el('input-gio-soat-doi');
  const docSo = el('input-gio-doc-so-qc');

  if (batDau) batDau.value = saved?.gioLamViec?.batDau || ph.gioLamViecBatDau || '08:00';
  if (ketThuc) ketThuc.value = saved?.gioLamViec?.ketThuc || ph.gioLamViecKetThuc || '20:00';
  if (soatDoi) soatDoi.value = saved?.gioSoatDoi || ph.gioSoatDoi || '20:00';
  if (docSo) docSo.value = saved?.gioDocSoQuangCao || ph.gioDocSoQuangCao || '09:00';

  const models = Array.isArray(data.models) ? data.models : [];
  const defaultSel = el('select-model-chung');
  if (defaultSel) {
    buildModelOptions(
      defaultSel,
      models,
      saved?.model || (models.find((m) => m.available && m.isDefault)?.id ?? ''),
      '-- Chọn model mặc định --'
    );
  }

  const botsListEl = el('bots-model-list');
  if (botsListEl) {
    while (botsListEl.firstChild) botsListEl.removeChild(botsListEl.firstChild);

    for (const v of data.vaiTro || []) {
      const row = document.createElement('div');
      row.className = 'bot-row';

      const meta = document.createElement('div');
      meta.className = 'bot-meta';

      const titleLine = document.createElement('div');
      titleLine.className = 'bot-title-line';
      const titleSpan = document.createElement('span');
      titleSpan.textContent = `${String(v.so).padStart(2, '0')}. ${v.vai}`;
      titleLine.appendChild(titleSpan);

      const teamBadge = document.createElement('span');
      teamBadge.className = 'badge';
      teamBadge.textContent = v.phong;
      titleLine.appendChild(teamBadge);

      const approvalBadge = document.createElement('span');
      approvalBadge.className = `badge approval-${v.mucDuyet}`;
      approvalBadge.textContent = `Mức duyệt: ${v.mucDuyet}`;
      titleLine.appendChild(approvalBadge);

      if (v.daCoTrongMausBot) {
        const existsBadge = document.createElement('span');
        existsBadge.className = 'badge exists';
        existsBadge.textContent = 'Đã có trong OpenMausBot (giữ model & mức duyệt)';
        titleLine.appendChild(existsBadge);
      } else if (v.seDoiTenTuMausBot) {
        const renameBadge = document.createElement('span');
        renameBadge.className = 'badge exists';
        renameBadge.textContent = 'Đổi tên từ "MausBot" (giữ lịch sử chat)';
        titleLine.appendChild(renameBadge);
      }

      const brainLine = document.createElement('div');
      brainLine.className = 'muted';
      brainLine.textContent = `Bộ não gợi ý: ${v.boNaoGoiY}`;

      const levelLine = document.createElement('div');
      levelLine.className = 'muted';
      levelLine.textContent = `Nấc khởi điểm: ${v.dongNacKhoiDiem}`;

      meta.appendChild(titleLine);
      meta.appendChild(brainLine);
      meta.appendChild(levelLine);

      const right = document.createElement('div');
      right.className = 'field';
      const sel = document.createElement('select');
      sel.className = 'bot-model-select';
      sel.dataset.vai = v.vai;
      const savedBotModel = saved?.modelTheoBot?.[v.vai] || saved?.model || defaultSel?.value || '';
      buildModelOptions(sel, models, savedBotModel, '-- Dùng model mặc định --');
      sel.addEventListener('change', () => {
        invalidatePreview('Bạn vừa đổi model — hãy bấm "Lưu & xem trước" lại.');
      });
      right.appendChild(sel);

      row.appendChild(meta);
      row.appendChild(right);
      botsListEl.appendChild(row);
    }
  }

  const reinstallBox = el('reinstall-box');
  if (reinstallBox) {
    if (data.mausbot?.coBotDaTonTai) {
      reinstallBox.classList.remove('hidden');
    } else {
      reinstallBox.classList.add('hidden');
    }
  }
}

function renderNenMong(nenMong) {
  const nguonEl = el('nen-mong-nguon');
  const textEl = el('nen-mong-text');
  if (!nenMong) return;
  if (nguonEl) nguonEl.textContent = nenMong.nguon || '';
  if (textEl) textEl.textContent = nenMong.noiDung || '';
}

function renderSchedules(lichEbook, lichChoChu) {
  const listEl = el('lich-ebook-list');
  if (listEl) {
    while (listEl.firstChild) listEl.removeChild(listEl.firstChild);
    for (const item of lichEbook || []) {
      const row = document.createElement('div');
      row.className = 'schedule-row';

      const info = document.createElement('div');
      const head = document.createElement('div');
      head.className = 'bot-title-line';
      const nameEl = document.createElement('span');
      nameEl.textContent = item.name;
      head.appendChild(nameEl);

      const botBadge = document.createElement('span');
      botBadge.className = 'badge';
      botBadge.textContent = item.botVai;
      head.appendChild(botBadge);

      const statusBadge = document.createElement('span');
      statusBadge.className = `badge ${item.daCo ? 'exists' : ''}`;
      statusBadge.textContent = item.daCo ? 'Đã có (không sửa)' : 'Sẽ tạo mới';
      head.appendChild(statusBadge);

      const desc = document.createElement('div');
      desc.className = 'muted';
      desc.textContent = `${item.moTaLich} · ${item.nguon}`;

      info.appendChild(head);
      info.appendChild(desc);

      const toggleLabel = document.createElement('label');
      toggleLabel.className = 'toggle-wrap';
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.className = 'lich-bat-ngay-chk';
      chk.dataset.khoi = item.khoi;
      chk.checked = false; // Mặc định luôn không tích
      chk.disabled = Boolean(item.daCo);
      const span = document.createElement('span');
      span.textContent = item.daCo ? 'Đã tồn tại' : 'Bật ngay';
      toggleLabel.appendChild(chk);
      toggleLabel.appendChild(span);

      row.appendChild(info);
      row.appendChild(toggleLabel);
      listEl.appendChild(row);
    }
  }

  const pendingEl = el('lich-cho-chu-list');
  if (pendingEl) {
    while (pendingEl.firstChild) pendingEl.removeChild(pendingEl.firstChild);
    for (const item of lichChoChu || []) {
      const row = document.createElement('div');
      row.className = 'schedule-row';

      const info = document.createElement('div');
      const head = document.createElement('div');
      head.className = 'bot-title-line';
      const nameEl = document.createElement('span');
      nameEl.textContent = `${item.vai} — ${item.tenLich}`;
      head.appendChild(nameEl);

      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = item.trangThai;
      head.appendChild(badge);

      const desc = document.createElement('div');
      desc.className = 'muted';
      desc.textContent = item.thoiDiem;

      info.appendChild(head);
      info.appendChild(desc);
      row.appendChild(info);
      pendingEl.appendChild(row);
    }
  }
}

function collectInterviewPayload() {
  const modelTheoBot = {};
  for (const sel of document.querySelectorAll('.bot-model-select')) {
    const vai = sel.dataset.vai;
    if (vai && sel.value) {
      modelTheoBot[vai] = sel.value;
    }
  }

  return {
    business: el('input-business')?.value?.trim() || '',
    sanPham: el('input-san-pham')?.value?.trim() || '',
    khach: el('input-khach')?.value?.trim() || '',
    nganSachQuangCao: el('input-ngan-sach-qc')?.value?.trim() || '',
    mucDungQuangCao: el('input-muc-dung-qc')?.value?.trim() || '',
    gioLamViec: {
      batDau: el('input-gio-bat-dau')?.value || '08:00',
      ketThuc: el('input-gio-ket-thuc')?.value || '20:00'
    },
    gioSoatDoi: el('input-gio-soat-doi')?.value || '20:00',
    gioDocSoQuangCao: el('input-gio-doc-so-qc')?.value || '09:00',
    model: el('select-model-chung')?.value || '',
    modelTheoBot,
    capNhatChiDan: Boolean(el('chk-cap-nhat-chi-dan')?.checked),
    lichBatNgay: collectLichBatNgay()
  };
}

function collectLichBatNgay() {
  const out = {};
  for (const chk of document.querySelectorAll('.lich-bat-ngay-chk')) {
    const khoi = chk.dataset.khoi;
    if (khoi && !chk.disabled && chk.checked) {
      out[khoi] = true;
    }
  }
  return out;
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

async function handlePreviewClick() {
  showAlert('', '');
  el('install-result')?.classList.add('hidden');
  const warnBox = el('preview-warnings');
  if (warnBox) {
    warnBox.classList.add('hidden');
    warnBox.textContent = '';
  }
  const btn = el('btn-xem-truoc');
  if (btn) btn.disabled = true;

  try {
    const payload = collectInterviewPayload();
    const res = await postProtected('/api/cai-doi/xem-truoc', payload);
    currentPreview = res;
    formDirtySincePreview = false;

    if (warnBox && Array.isArray(res.warnings) && res.warnings.length > 0) {
      warnBox.textContent = res.warnings.join('\n');
      warnBox.style.whiteSpace = 'pre-wrap';
      warnBox.classList.remove('hidden');
    }

    const planEl = el('preview-plan');
    if (planEl) {
      const lines = Array.isArray(res.plan) && res.plan.length > 0 ? res.plan : ['No changes.'];
      planEl.textContent = `${lines.join('\n')}\n\nPlan: ${res.counts?.created ?? 0} to create, ${res.counts?.changed ?? 0} to change, ${res.counts?.unchanged ?? 0} unchanged, ${res.counts?.deleted ?? 0} to delete.`;
    }

    const mergedSchedules = [
      ...(res.lichSeTao || []).map((s) => ({ ...s, daCo: false })),
      ...(res.lichDaCo || []).map((s) => ({ ...s, daCo: true }))
    ];
    renderSchedules(mergedSchedules, res.lichChoChuViet);
    if (res.nenMong) renderNenMong(res.nenMong);

    const hintEl = el('install-ready-hint');
    if (hintEl) {
      hintEl.textContent = `Bản xem trước hợp lệ (còn hạn 10 phút). Sẵn sàng cài ${res.lichSeTao?.length ?? 0} lịch mới.`;
    }
    const prevStatus = el('preview-status-text');
    if (prevStatus) {
      prevStatus.textContent = 'Đã xem trước thành công.';
    }

    const installBtn = el('btn-cai-doi');
    if (installBtn) installBtn.disabled = false;
  } catch (err) {
    invalidatePreview('Xem trước chưa thành công.');
    showAlert('err', err instanceof Error ? err.message : 'Lỗi khi xem trước.');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function handleInstallClick() {
  if (!currentPreview || formDirtySincePreview) {
    showAlert('warn', 'Vui lòng bấm "Lưu & xem trước" trước khi cài đội.');
    return;
  }
  showAlert('', '');
  const installBtn = el('btn-cai-doi');
  const previewBtn = el('btn-xem-truoc');
  if (installBtn) installBtn.disabled = true;
  if (previewBtn) previewBtn.disabled = true;

  try {
    const res = await postProtected('/api/cai-doi/cai', {
      teamFileSha256: currentPreview.teamFileSha256,
      lichBatNgay: collectLichBatNgay()
    });

    const box = el('install-result');
    if (box) {
      box.textContent = `Hoàn tất: ${res.quyetDinhDaGhi} (tạo mới ${res.created} bot, cập nhật ${res.changed} bot, bỏ qua ${res.soLichBoQua} lịch đã có).`;
      box.classList.remove('hidden');
    }
    currentPreview = null;
    await loadStatus();
  } catch (err) {
    showAlert('err', err instanceof Error ? err.message : 'Lỗi khi cài đội.');
    if (installBtn) installBtn.disabled = false;
  } finally {
    if (previewBtn) previewBtn.disabled = false;
  }
}

async function loadStatus() {
  try {
    const res = await fetch('/api/cai-doi/trang-thai');
    const data = await res.json();
    stateData = data;
    renderStatusPills(data);
    renderInterviewForm(data);
    renderNenMong(data.nenMong);
    renderSchedules(data.lichEbook, data.lichChoChuViet);

    if (data.token?.loi) {
      showAlert('warn', `${data.token.loi} Chạy 2 lệnh trong README để tạo token rồi tải lại trang.`);
    } else if (!data.mausbot?.connected) {
      showAlert('warn', 'Chưa thấy OpenMausBot đang chạy. Mở OpenMausBot rồi tải lại trang.');
    }
  } catch {
    showAlert('err', 'Không tải được trạng thái từ máy chủ VanPhongAI.');
  }
}

function wireFormDirtyListeners() {
  for (const id of [
    'input-business',
    'input-san-pham',
    'input-khach',
    'input-ngan-sach-qc',
    'input-muc-dung-qc',
    'input-gio-bat-dau',
    'input-gio-ket-thuc',
    'input-gio-soat-doi',
    'input-gio-doc-so-qc',
    'chk-cap-nhat-chi-dan'
  ]) {
    el(id)?.addEventListener('input', () => {
      if (currentPreview) invalidatePreview('Thông tin vừa sửa — hãy bấm "Lưu & xem trước" lại.');
    });
    el(id)?.addEventListener('change', () => {
      if (currentPreview) invalidatePreview('Thông tin vừa sửa — hãy bấm "Lưu & xem trước" lại.');
    });
  }

  el('select-model-chung')?.addEventListener('change', (ev) => {
    const val = ev.target.value;
    if (val) {
      for (const sel of document.querySelectorAll('.bot-model-select')) {
        sel.value = val;
      }
    }
    if (currentPreview) invalidatePreview('Model vừa đổi — hãy bấm "Lưu & xem trước" lại.');
  });

  el('btn-xem-truoc')?.addEventListener('click', () => {
    void handlePreviewClick();
  });
  el('btn-cai-doi')?.addEventListener('click', () => {
    void handleInstallClick();
  });
}

wireFormDirtyListeners();
void loadStatus();

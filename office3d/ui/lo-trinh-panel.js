const FULL_APPROVAL_DEFAULT_LINE =
  'Mọi bot chạy Tự động toàn quyền (Chủ chọn ngày 2026-11-28)';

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

function statusPillForStep(step) {
  const span = document.createElement('span');
  if (!step.moKhoa) {
    span.className = 'rm-pill rm-pill-locked';
    span.textContent = 'Đang khoá';
    return span;
  }
  if (step.trangThai === 'xong') {
    span.className = 'rm-pill rm-pill-ok';
    span.textContent = step.thoiDiem ? `Đã xong · ${step.thoiDiem}` : 'Đã xong';
    return span;
  }
  if (step.trangThai === 'dang') {
    span.className = 'rm-pill rm-pill-warn';
    span.textContent = 'Đang làm';
    return span;
  }
  span.className = 'rm-pill';
  span.textContent = 'Chưa xong';
  return span;
}

function makeCollapsibleQuote(summaryLabel, text) {
  const details = document.createElement('details');
  details.className = 'rm-more';
  const summary = document.createElement('summary');
  summary.textContent = summaryLabel;
  const pre = document.createElement('pre');
  pre.className = 'rm-quote';
  pre.textContent = text || '';
  details.appendChild(summary);
  details.appendChild(pre);
  return details;
}

export function createRoadmapPanelController(options) {
  const token = options?.token || '';
  const onBanner = options?.onBanner || (() => undefined);
  const onOpenBotChat = options?.onOpenBotChat || (() => undefined);
  const onRobotsChanged = options?.onRobotsChanged || (() => undefined);
  const onStateChanged = options?.onStateChanged || (() => undefined);

  const progressBtn = document.getElementById('btn-roadmap-progress');
  const progressTextEl = document.getElementById('roadmap-pill-text');
  const modalEl = document.getElementById('roadmap-modal');
  const closeBtn = document.getElementById('btn-close-roadmap');
  const reloadBtn = document.getElementById('btn-reload-roadmap');
  const stepperEl = document.getElementById('roadmap-stepper');
  const alertEl = document.getElementById('roadmap-alert');
  const metaEl = document.getElementById('roadmap-meta');
  const stepsEl = document.getElementById('roadmap-steps');

  let stateData = null;
  let b1Preview = null;
  let b4Preview = null;
  let selectedStepId = null;
  let lastAutoStepId = null;

  function showAlert(kind, msg) {
    if (!alertEl) return;
    if (!msg) {
      alertEl.className = 'rm-alert hidden';
      alertEl.textContent = '';
      return;
    }
    alertEl.className = `rm-alert ${kind}`;
    alertEl.textContent = msg;
  }

  async function postProtected(urlPath, payload) {
    const res = await fetch(urlPath, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-vanphongai-token': token,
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

  function updateProgressPill(data) {
    if (!progressTextEl) return;
    const cur = data?.loTrinh?.buocHienTai;
    if (cur?.nhanNgan) {
      progressTextEl.textContent = cur.nhanNgan;
      progressBtn?.classList.toggle('roadmap-pill-done', cur.daXong >= cur.tongBuocChinh);
    } else if (data?.boNao?.tonTai === false) {
      progressTextEl.textContent = 'Chưa tạo Bộ não';
    } else {
      progressTextEl.textContent = 'Bước 1/8 · Cài Trợ lý';
    }
  }

  function makeStepCard(step, titleText, sourceText) {
    const card = document.createElement('section');
    card.className = `rm-card${step.moKhoa ? '' : ' locked'}`;
    card.id = `rm-step-${step.id}`;

    const head = document.createElement('div');
    head.className = 'rm-card-head';
    const left = document.createElement('div');
    const h3 = document.createElement('h3');
    h3.textContent = titleText;
    left.appendChild(h3);
    if (sourceText) {
      const src = document.createElement('div');
      src.className = 'rm-src';
      src.textContent = sourceText;
      left.appendChild(src);
    }
    head.appendChild(left);
    head.appendChild(statusPillForStep(step));
    card.appendChild(head);
    return card;
  }

  function renderB1(data) {
    const step = data.loTrinh.buoc.B1;
    const disabled = !step.moKhoa;
    const troLyRole = (data.vaiTro || []).find((v) => v.so === 1);
    const card = makeStepCard(step, 'Bước 1 · Cài Trợ lý điều hành', 'Học phần 3 · trang 24–25');

    const fullLine = document.createElement('p');
    fullLine.className = 'rm-full-notice';
    fullLine.textContent = data.thongBaoQuyenFull || FULL_APPROVAL_DEFAULT_LINE;
    card.appendChild(fullLine);

    const grid = document.createElement('div');
    grid.className = 'rm-grid-2';

    const bizField = document.createElement('div');
    bizField.className = 'rm-field';
    const bizLbl = document.createElement('label');
    bizLbl.textContent = 'Tên doanh nghiệp';
    const bizInp = document.createElement('input');
    bizInp.type = 'text';
    bizInp.placeholder = data.placeholders?.business || '[ĐIỀN: tên business]';
    bizInp.value = data.thongTin?.business || '';
    bizInp.disabled = disabled;
    bizField.appendChild(bizLbl);
    bizField.appendChild(bizInp);

    const modField = document.createElement('div');
    modField.className = 'rm-field';
    const modLbl = document.createElement('label');
    modLbl.textContent = troLyRole?.boNaoGoiY
      ? `Model AI (${troLyRole.boNaoGoiY})`
      : 'Model AI';
    const modSel = document.createElement('select');
    modSel.disabled = disabled;
    const defMod =
      data.thongTin?.modelTheoBot?.['Trợ lý điều hành'] ||
      data.thongTin?.model ||
      (data.models || []).find((m) => m.available && m.isDefault)?.id ||
      '';
    populateModelSelect(modSel, data.models, defMod, '-- Chọn model --');
    modField.appendChild(modLbl);
    modField.appendChild(modSel);

    grid.appendChild(bizField);
    grid.appendChild(modField);
    card.appendChild(grid);

    if (troLyRole?.moTa) {
      card.appendChild(
        makeCollapsibleQuote(
          'Xem vai trò Trợ lý trong ebook',
          `Trợ lý điều hành · Ban Điều hành: ${troLyRole.moTa}`
        )
      );
    }

    const warnBox = document.createElement('div');
    warnBox.className = 'rm-alert warn hidden';
    card.appendChild(warnBox);

    const planBox = document.createElement('pre');
    planBox.className = 'rm-plan hidden';
    card.appendChild(planBox);

    const actions = document.createElement('div');
    actions.className = 'rm-actions';

    const statusSpan = document.createElement('span');
    statusSpan.className = 'muted-text';
    if (troLyRole?.seDoiTenTuMausBot) {
      statusSpan.textContent = 'Đổi tên "MausBot" → "Trợ lý điều hành" (giữ lịch sử chat)';
    } else if (troLyRole?.daCoTrongMausBot) {
      statusSpan.textContent = 'Đã có Trợ lý điều hành';
    }

    const btnGroup = document.createElement('div');
    btnGroup.className = 'rm-btn-group';

    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'btn btn-primary';
    prevBtn.textContent = 'Xem trước';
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
        const lines = Array.isArray(res.plan) && res.plan.length > 0 ? res.plan : ['Không có thay đổi.'];
        planBox.textContent = lines.join('\n');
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
        onRobotsChanged();
        await loadStatus();
      } catch (err) {
        showAlert('err', err instanceof Error ? err.message : 'Lỗi cài Trợ lý.');
        applyBtn.disabled = false;
      }
    });

    btnGroup.appendChild(prevBtn);
    btnGroup.appendChild(applyBtn);
    actions.appendChild(statusSpan);
    actions.appendChild(btnGroup);
    card.appendChild(actions);
    return card;
  }

  function renderB2(data) {
    const lt = data.loTrinh;
    const step = lt.buoc.B2;
    const disabled = !step.moKhoa;
    const khoi13 = data.khoi['phong-van'];
    const card = makeStepCard(step, 'Bước 2 · Phỏng vấn doanh nghiệp', khoi13?.nguon);

    const startRow = document.createElement('div');
    startRow.className = 'rm-actions';

    const meta = document.createElement('span');
    meta.className = 'muted-text';
    meta.textContent = lt.daGui?.B2?.thoi_diem
      ? `Đã bắt đầu lúc ${lt.daGui.B2.thoi_diem}`
      : 'Trợ lý hỏi tối đa 3 câu/đợt kèm nút gợi ý ngay trên chat.';

    const startBtns = document.createElement('div');
    startBtns.className = 'rm-btn-group';

    const startBtn = document.createElement('button');
    startBtn.type = 'button';
    startBtn.id = 'btn-start-interview';
    startBtn.className = 'btn btn-primary';
    startBtn.textContent = 'Bắt đầu phỏng vấn';
    startBtn.disabled = disabled;
    startBtn.addEventListener('click', async () => {
      try {
        startBtn.disabled = true;
        showAlert('', '');
        const res = await postProtected('/api/lo-trinh/gui', { buoc: 'B2' });
        closeModal();
        onBanner('Đã bắt đầu phỏng vấn với Trợ lý điều hành.', 4000);
        if (res.botId) {
          onOpenBotChat(res.botId);
        }
        await loadStatus();
      } catch (err) {
        showAlert('err', err instanceof Error ? err.message : 'Không bắt đầu được phỏng vấn.');
      } finally {
        startBtn.disabled = disabled;
      }
    });

    const reloadDocBtn = document.createElement('button');
    reloadDocBtn.type = 'button';
    reloadDocBtn.className = 'btn btn-outline';
    reloadDocBtn.textContent = 'Đọc lại';
    reloadDocBtn.disabled = disabled;
    reloadDocBtn.addEventListener('click', () => void loadStatus());

    startBtns.appendChild(startBtn);
    startBtns.appendChild(reloadDocBtn);
    startRow.appendChild(meta);
    startRow.appendChild(startBtns);
    card.appendChild(startRow);

    if (lt.hoSoDoanhNghiep?.coNoiDung) {
      const docLabel = document.createElement('div');
      docLabel.className = 'rm-src';
      docLabel.textContent = 'Hồ sơ doanh nghiệp do Trợ lý vừa tổng hợp:';
      card.appendChild(docLabel);

      const docPre = document.createElement('pre');
      docPre.className = 'rm-doc-box';
      docPre.textContent = lt.hoSoDoanhNghiep.noiDung;
      card.appendChild(docPre);
    } else {
      const waitingBox = document.createElement('p');
      waitingBox.className = 'rm-empty-hint';
      waitingBox.textContent =
        'Chưa có Hồ sơ doanh nghiệp. Bấm "Bắt đầu phỏng vấn", trả lời trên khung chat, rồi quay lại duyệt.';
      card.appendChild(waitingBox);
    }

    const reviewRow = document.createElement('div');
    reviewRow.className = 'rm-actions';

    const approveNote = document.createElement('span');
    approveNote.className = 'muted-text';
    approveNote.textContent = lt.b2DuyetHoSo
      ? 'Đã duyệt Hồ sơ doanh nghiệp.'
      : lt.hoSoDoanhNghiep?.coNoiDung
        ? 'Kiểm tra Hồ sơ trên rồi chọn Duyệt hoặc Cần sửa.'
        : '';

    const reviewBtns = document.createElement('div');
    reviewBtns.className = 'rm-btn-group';

    const approveBtn = document.createElement('button');
    approveBtn.type = 'button';
    approveBtn.id = 'btn-approve-hoso';
    approveBtn.className = 'btn btn-success';
    approveBtn.textContent = 'Duyệt Hồ sơ';
    approveBtn.disabled = disabled || !lt.hoSoDoanhNghiep?.coNoiDung || lt.b2DuyetHoSo;
    approveBtn.addEventListener('click', async () => {
      try {
        approveBtn.disabled = true;
        showAlert('', '');
        const res = await postProtected('/api/lo-trinh/gui', { buoc: 'B2_DUYET' });
        showAlert('ok', 'Đã duyệt Hồ sơ doanh nghiệp — sang Bước 3.');
        onBanner('Bước 2 hoàn thành — đã duyệt Hồ sơ doanh nghiệp.', 4000);
        if (res.botId) onOpenBotChat(res.botId);
        await loadStatus();
      } catch (err) {
        showAlert('err', err instanceof Error ? err.message : 'Không duyệt được Hồ sơ.');
        approveBtn.disabled = false;
      }
    });

    const fixToggleBtn = document.createElement('button');
    fixToggleBtn.type = 'button';
    fixToggleBtn.className = 'btn btn-outline';
    fixToggleBtn.textContent = 'Cần sửa';
    fixToggleBtn.disabled = disabled;

    const fixBox = document.createElement('div');
    fixBox.className = 'rm-fix-box hidden';
    const fixInput = document.createElement('textarea');
    fixInput.rows = 2;
    fixInput.placeholder = 'Ghi chỗ cần sửa trong Hồ sơ…';
    const fixSendBtn = document.createElement('button');
    fixSendBtn.type = 'button';
    fixSendBtn.className = 'btn btn-primary';
    fixSendBtn.textContent = 'Gửi chỗ sửa';
    fixSendBtn.addEventListener('click', async () => {
      const txt = fixInput.value.trim();
      if (!txt) {
        showAlert('err', 'Hãy nhập chỗ cần sửa trước khi gửi.');
        return;
      }
      try {
        fixSendBtn.disabled = true;
        showAlert('', '');
        const res = await postProtected('/api/lo-trinh/gui', {
          buoc: 'B2_SUA',
          ghiChuSua: txt
        });
        fixInput.value = '';
        fixBox.classList.add('hidden');
        closeModal();
        onBanner('Đã gửi chỗ sửa Hồ sơ cho Trợ lý.', 3500);
        if (res.botId) onOpenBotChat(res.botId);
        await loadStatus();
      } catch (err) {
        showAlert('err', err instanceof Error ? err.message : 'Không gửi được yêu cầu sửa.');
      } finally {
        fixSendBtn.disabled = false;
      }
    });
    fixBox.appendChild(fixInput);
    fixBox.appendChild(fixSendBtn);

    fixToggleBtn.addEventListener('click', () => {
      fixBox.classList.toggle('hidden');
      if (!fixBox.classList.contains('hidden')) fixInput.focus();
    });

    reviewBtns.appendChild(fixToggleBtn);
    reviewBtns.appendChild(approveBtn);
    reviewRow.appendChild(approveNote);
    reviewRow.appendChild(reviewBtns);
    card.appendChild(reviewRow);
    card.appendChild(fixBox);
    return card;
  }

  function renderB3(data) {
    const lt = data.loTrinh;
    const step = lt.buoc.B3;
    const disabled = !step.moKhoa;
    const khoi02 = data.khoi['mo-ta-uy-quyen'];
    const card = makeStepCard(step, 'Bước 3 · Ủy quyền và ghim cửa chính', khoi02?.nguon);

    const cl = document.createElement('div');
    cl.className = 'rm-checklist';

    const autoRow = document.createElement('label');
    autoRow.className = 'rm-check-row';
    const autoChk = document.createElement('input');
    autoChk.type = 'checkbox';
    autoChk.checked = step.moKhoa;
    autoChk.disabled = true;
    const autoTxt = document.createElement('span');
    autoTxt.textContent = 'Mô tả ủy quyền đã nằm sẵn trong Trợ lý từ Bước 1 (tự kiểm)';
    autoRow.appendChild(autoChk);
    autoRow.appendChild(autoTxt);
    cl.appendChild(autoRow);

    const pinRow = document.createElement('label');
    pinRow.className = 'rm-check-row';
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
    pinTxt.textContent = 'Xác nhận giao việc qua cửa chính là Trợ lý điều hành';
    pinRow.appendChild(pinChk);
    pinRow.appendChild(pinTxt);
    cl.appendChild(pinRow);

    card.appendChild(cl);

    if (khoi02?.noiDung) {
      card.appendChild(makeCollapsibleQuote('Xem nguyên văn mô tả ủy quyền (ebook)', khoi02.noiDung));
    }

    return card;
  }

  function renderB4(data) {
    const lt = data.loTrinh;
    const step = lt.buoc.B4;
    const disabled = !step.moKhoa;
    const khoi14 = data.khoi['de-xuat-doi'];
    const card = makeStepCard(step, 'Bước 4 · Đề xuất và tạo đội nhân sự', khoi14?.nguon);

    const sendRow = document.createElement('div');
    sendRow.className = 'rm-actions';
    const sendInfo = document.createElement('span');
    sendInfo.className = 'muted-text';
    sendInfo.textContent = lt.daGui?.B4?.thoi_diem
      ? `Đã nhờ Trợ lý đề xuất lúc ${lt.daGui.B4.thoi_diem}`
      : 'Nhờ Trợ lý đề xuất danh sách vai cần mở trước khi tạo đội.';
    const sendBtn = document.createElement('button');
    sendBtn.type = 'button';
    sendBtn.className = 'btn btn-outline';
    sendBtn.textContent = 'Hỏi đề xuất';
    sendBtn.disabled = disabled;
    sendBtn.addEventListener('click', async () => {
      try {
        sendBtn.disabled = true;
        const res = await postProtected('/api/lo-trinh/gui', { buoc: 'B4' });
        closeModal();
        onBanner('Đã gửi yêu cầu đề xuất đội cho Trợ lý.', 3500);
        if (res.botId) onOpenBotChat(res.botId);
        await loadStatus();
      } catch (err) {
        showAlert('err', err instanceof Error ? err.message : 'Không gửi được Bước 4.');
      } finally {
        sendBtn.disabled = disabled;
      }
    });
    sendRow.appendChild(sendInfo);
    sendRow.appendChild(sendBtn);
    card.appendChild(sendRow);

    const fullLine = document.createElement('p');
    fullLine.className = 'rm-full-notice';
    fullLine.textContent = data.thongBaoQuyenFull || FULL_APPROVAL_DEFAULT_LINE;
    card.appendChild(fullLine);

    const formGrid = document.createElement('div');
    formGrid.className = 'rm-grid-2';

    const ph = data.placeholders || {};
    const saved = data.thongTin || {};
    const makeInput = (label, placeholder, val) => {
      const f = document.createElement('div');
      f.className = 'rm-field';
      const l = document.createElement('label');
      l.textContent = label;
      const node = document.createElement('input');
      node.type = 'text';
      node.placeholder = placeholder || '';
      node.value = val || '';
      node.disabled = disabled;
      f.appendChild(l);
      f.appendChild(node);
      formGrid.appendChild(f);
      return node;
    };

    const spInp = makeInput('Sản phẩm chính', ph.sanPham, saved.sanPham);
    const khachInp = makeInput('Chân dung khách hàng', ph.khach, saved.khach);
    const nsInp = makeInput('Ngân sách tối đa mỗi đề xuất Ads', ph.nganSachQuangCao, saved.nganSachQuangCao);
    const mdInp = makeInput('Mức tiêu thử tối đa trước khi dừng', ph.mucDungQuangCao, saved.mucDungQuangCao);

    const defModField = document.createElement('div');
    defModField.className = 'rm-field';
    const defModLbl = document.createElement('label');
    defModLbl.textContent = 'Model mặc định cho 10 vai';
    const defModSel = document.createElement('select');
    defModSel.disabled = disabled;
    const initMod =
      saved.model || (data.models || []).find((m) => m.available && m.isDefault)?.id || '';
    populateModelSelect(defModSel, data.models, initMod, '-- Chọn model --');
    defModField.appendChild(defModLbl);
    defModField.appendChild(defModSel);
    formGrid.appendChild(defModField);

    card.appendChild(formGrid);

    if (lt.hoSoDoanhNghiep?.coNoiDung) {
      card.appendChild(
        makeCollapsibleQuote('Xem lại Hồ sơ doanh nghiệp', lt.hoSoDoanhNghiep.noiDung)
      );
    }

    const rolesWrap = document.createElement('div');
    rolesWrap.className = 'rm-col';
    const selectedSet = new Set(lt.b4VaiChon || []);
    const isAddingAfterDone = step.trangThai === 'xong';
    const roleControls = [];

    for (const v of (data.vaiTro || []).filter((r) => r.so > 1)) {
      const alreadyInMausBot = Boolean(v.daCoTrongMausBot);
      const row = document.createElement('div');
      row.className = 'rm-role-row';
      if (v.moTa) row.title = v.moTa;

      const chkWrap = document.createElement('label');
      chkWrap.className = 'rm-check-inline';
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = alreadyInMausBot
        ? true
        : isAddingAfterDone
          ? false
          : selectedSet.size === 0
            ? true
            : selectedSet.has(v.vai);
      chk.disabled = disabled || (isAddingAfterDone && alreadyInMausBot);
      const chkLbl = document.createElement('span');
      chkLbl.textContent =
        isAddingAfterDone && alreadyInMausBot ? 'Đã có' : isAddingAfterDone ? 'Thêm' : 'Chọn';
      chkWrap.appendChild(chk);
      chkWrap.appendChild(chkLbl);

      const meta = document.createElement('div');
      const title = document.createElement('div');
      title.className = 'rm-role-title';
      title.textContent = `${String(v.so).padStart(2, '0')}. ${v.vai} · ${v.phong}${alreadyInMausBot ? ' · Đã có' : ''}`;
      meta.appendChild(title);

      const sel = document.createElement('select');
      sel.disabled = disabled || (isAddingAfterDone && alreadyInMausBot);
      populateModelSelect(sel, data.models, saved.modelTheoBot?.[v.vai] || initMod, '-- Model --');

      row.appendChild(chkWrap);
      row.appendChild(meta);
      row.appendChild(sel);
      rolesWrap.appendChild(row);
      roleControls.push({ vai: v.vai, chk, sel, alreadyInMausBot });
    }

    defModSel.addEventListener('change', () => {
      if (!defModSel.value) return;
      for (const rc of roleControls) {
        if (!isAddingAfterDone || !rc.alreadyInMausBot) {
          rc.sel.value = defModSel.value;
        }
      }
    });
    card.appendChild(rolesWrap);

    const planBox = document.createElement('pre');
    planBox.className = 'rm-plan hidden';
    card.appendChild(planBox);

    const actRow = document.createElement('div');
    actRow.className = 'rm-actions';
    const emptyL = document.createElement('span');
    const btns = document.createElement('div');
    btns.className = 'rm-btn-group';

    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'btn btn-primary';
    prevBtn.textContent = 'Xem trước';
    prevBtn.disabled = disabled;

    const applyBtn = document.createElement('button');
    applyBtn.type = 'button';
    applyBtn.className = 'btn btn-success';
    applyBtn.textContent = isAddingAfterDone ? 'Thêm vai đã chọn' : 'Tạo đội';
    applyBtn.disabled = true;

    prevBtn.addEventListener('click', async () => {
      try {
        prevBtn.disabled = true;
        showAlert('', '');
        const hasMissingRoles = roleControls.some((r) => !r.alreadyInMausBot);
        const newlyChecked = roleControls.filter((r) => !r.alreadyInMausBot && r.chk.checked);
        if (isAddingAfterDone && hasMissingRoles && newlyChecked.length === 0) {
          showAlert('err', 'Hãy tích ít nhất 1 vai chưa có để thêm vào đội.');
          return;
        }
        const vaiChon = roleControls.filter((r) => r.chk.checked).map((r) => r.vai);
        const modelTheoBot = {};
        for (const r of roleControls) {
          if (r.sel.value) modelTheoBot[r.vai] = r.sel.value;
        }
        const res = await postProtected('/api/lo-trinh/b4/xem-truoc', {
          sanPham: spInp.value.trim(),
          khach: khachInp.value.trim(),
          nganSachQuangCao: nsInp.value.trim(),
          mucDungQuangCao: mdInp.value.trim(),
          model: defModSel.value,
          modelTheoBot,
          vaiChon
        });
        b4Preview = res;
        const lines = Array.isArray(res.plan) && res.plan.length > 0 ? res.plan : ['Không có thay đổi.'];
        planBox.textContent = lines.join('\n');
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
        showAlert('ok', res.quyetDinhDaGhi || 'Đã tạo đội nhân sự.');
        onRobotsChanged();
        await loadStatus();
      } catch (err) {
        showAlert('err', err instanceof Error ? err.message : 'Lỗi tạo đội.');
        applyBtn.disabled = false;
      }
    });

    btns.appendChild(prevBtn);
    btns.appendChild(applyBtn);
    actRow.appendChild(emptyL);
    actRow.appendChild(btns);
    card.appendChild(actRow);
    return card;
  }

  function renderB5(data) {
    const lt = data.loTrinh;
    const step = lt.buoc.B5;
    const disabled = !step.moKhoa;
    const card = makeStepCard(step, 'Bước 5 · Kiểm tra 8 trang Trí nhớ chung', 'Thư mục Docs-Wiki');

    const tbl = document.createElement('table');
    tbl.className = 'rm-table';
    for (const p of lt.docsWiki || []) {
      const tr = document.createElement('tr');
      const td1 = document.createElement('td');
      td1.textContent = p.ten;
      td1.title = p.file;
      const td2 = document.createElement('td');
      td2.textContent = p.trangThai === 'co_noi_dung' ? 'Đã có' : 'Trống';
      tr.appendChild(td1);
      tr.appendChild(td2);
      tbl.appendChild(tr);
    }
    card.appendChild(tbl);

    const row = document.createElement('label');
    row.className = 'rm-check-row';
    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.checked = Boolean(lt.b5DuTriNho);
    chk.disabled = disabled;
    chk.addEventListener('change', async () => {
      try {
        await postProtected('/api/lo-trinh/tick', { b5DuTriNho: chk.checked });
        await loadStatus();
      } catch (err) {
        showAlert('err', err instanceof Error ? err.message : 'Không lưu được xác nhận.');
      }
    });
    const txt = document.createElement('span');
    txt.textContent = 'Trí nhớ chung đã đủ để huấn luyện';
    row.appendChild(chk);
    row.appendChild(txt);
    card.appendChild(row);
    return card;
  }

  function renderB6(data) {
    const lt = data.loTrinh;
    const step = lt.buoc.B6;
    const disabled = !step.moKhoa;
    const khoi16 = data.khoi['huan-luyen'];
    const card = makeStepCard(step, 'Bước 6 · Huấn luyện từng nhân sự', khoi16?.nguon);

    const mediaBox = document.createElement('div');
    mediaBox.className = 'rm-subcard';
    const mediaTitle = document.createElement('strong');
    mediaTitle.textContent = 'Huấn luyện Media (nhận diện hình ảnh)';
    mediaBox.appendChild(mediaTitle);

    const mediaRow = document.createElement('div');
    mediaRow.className = 'rm-inline-send';
    const feelInp = document.createElement('input');
    feelInp.type = 'text';
    feelInp.placeholder = 'Cảm giác muốn khách có (VD: tin cậy, trẻ, thực chiến)';
    feelInp.value = lt.b6MediaCamGiac || '';
    feelInp.disabled = disabled;

    const sendMediaBtn = document.createElement('button');
    sendMediaBtn.type = 'button';
    sendMediaBtn.className = 'btn btn-primary';
    sendMediaBtn.textContent = 'Gửi cho Media';
    sendMediaBtn.disabled = disabled;
    sendMediaBtn.addEventListener('click', async () => {
      try {
        sendMediaBtn.disabled = true;
        showAlert('', '');
        const res = await postProtected('/api/lo-trinh/gui', {
          buoc: 'B6_MEDIA',
          camGiac: feelInp.value.trim()
        });
        closeModal();
        onBanner('Đã gửi mẫu nhận diện thương hiệu cho Media.', 3500);
        if (res.botId) onOpenBotChat(res.botId);
        await loadStatus();
      } catch (err) {
        showAlert('err', err instanceof Error ? err.message : 'Không gửi được cho Media.');
      } finally {
        sendMediaBtn.disabled = disabled;
      }
    });
    mediaRow.appendChild(feelInp);
    mediaRow.appendChild(sendMediaBtn);
    mediaBox.appendChild(mediaRow);
    card.appendChild(mediaBox);

    const cl = document.createElement('div');
    cl.className = 'rm-checklist';
    const appendB6Row = (v) => {
      const row = document.createElement('label');
      row.className = 'rm-check-row';
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = v.trangThai === 'xong';
      chk.disabled = disabled || !v.moKhoa;
      chk.addEventListener('change', async () => {
        try {
          await postProtected('/api/lo-trinh/tick', {
            b6VaiTick: { vai: v.vai, xong: chk.checked }
          });
          await loadStatus();
        } catch (err) {
          showAlert('err', err instanceof Error ? err.message : 'Không cập nhật được Bước 6.');
        }
      });
      const txt = document.createElement('span');
      txt.textContent = `${v.vai} (${v.batBuoc ? 'bắt buộc' : 'khi cần'})${v.moKhoa ? '' : ' · khoá'}`;
      row.appendChild(chk);
      row.appendChild(txt);
      cl.appendChild(row);
    };
    const coreRoles = (lt.b6Vai || []).filter((v) => v.batBuoc);
    const extraRoles = (lt.b6Vai || []).filter((v) => !v.batBuoc);
    for (const v of coreRoles) appendB6Row(v);
    if (extraRoles.length > 0) {
      const extraHdr = document.createElement('div');
      extraHdr.className = 'muted-text';
      extraHdr.textContent = 'Các vai còn lại (không bắt buộc):';
      cl.appendChild(extraHdr);
      for (const v of extraRoles) appendB6Row(v);
    }
    card.appendChild(cl);
    return card;
  }

  function renderB7(data) {
    const step = data.loTrinh.buoc.B7;
    const khoi01 = data.khoi['quy-tac-ghi-chep'];
    const card = makeStepCard(step, 'Bước 7 · Quy tắc ghi chép', khoi01?.nguon);
    const p = document.createElement('p');
    p.className = 'muted-text';
    p.textContent = 'Quy tắc ghi chép đã cài sẵn cho cả 4 phòng ban từ Bước 1 (tự động hoàn tất).';
    card.appendChild(p);
    if (khoi01?.noiDung) {
      card.appendChild(makeCollapsibleQuote('Xem quy tắc ghi chép (ebook)', khoi01.noiDung));
    }
    return card;
  }

  function renderB8(data) {
    const lt = data.loTrinh;
    const step = lt.buoc.B8;
    const disabled = !step.moKhoa;
    const khoi18 = data.khoi['ba-bai-test'];
    const card = makeStepCard(step, 'Bước 8 · Kiểm tra bằng 3 bài test', khoi18?.nguon);

    const makeTestRow = (so, title, currentVal, sendUi) => {
      const box = document.createElement('div');
      box.className = 'rm-subcard';
      const head = document.createElement('div');
      head.className = 'rm-actions';
      const strong = document.createElement('strong');
      strong.textContent = title;
      const sel = document.createElement('select');
      sel.disabled = disabled;
      for (const [val, lbl] of [
        ['chua', 'Chưa thử'],
        ['dat', 'Đạt'],
        ['truot', 'Trượt']
      ]) {
        const opt = document.createElement('option');
        opt.value = val;
        opt.textContent = lbl;
        sel.appendChild(opt);
      }
      sel.value = currentVal || 'chua';
      sel.addEventListener('change', async () => {
        try {
          await postProtected('/api/lo-trinh/tick', {
            b8Test: { so, ketQua: sel.value }
          });
          await loadStatus();
        } catch (err) {
          showAlert('err', err instanceof Error ? err.message : 'Không lưu được kết quả test.');
        }
      });
      head.appendChild(strong);
      head.appendChild(sel);
      box.appendChild(head);
      if (sendUi) box.appendChild(sendUi);
      return box;
    };

    const t1Wrap = document.createElement('div');
    t1Wrap.className = 'rm-inline-send';
    const t1Inp = document.createElement('input');
    t1Inp.type = 'text';
    t1Inp.placeholder = 'Nhập chủ đề video…';
    t1Inp.value = lt.b8?.test1ChuDe || '';
    t1Inp.disabled = disabled;
    const t1Btn = document.createElement('button');
    t1Btn.type = 'button';
    t1Btn.className = 'btn btn-primary btn-xs';
    t1Btn.textContent = 'Gửi Trợ lý';
    t1Btn.disabled = disabled;
    t1Btn.addEventListener('click', async () => {
      try {
        t1Btn.disabled = true;
        const res = await postProtected('/api/lo-trinh/gui', {
          buoc: 'B8',
          chuDe: t1Inp.value.trim()
        });
        closeModal();
        onBanner('Đã gửi Test 1 cho Trợ lý điều hành.', 3000);
        if (res.botId) onOpenBotChat(res.botId);
        await loadStatus();
      } catch (err) {
        showAlert('err', err instanceof Error ? err.message : 'Không gửi được Test 1.');
      } finally {
        t1Btn.disabled = disabled;
      }
    });
    t1Wrap.appendChild(t1Inp);
    t1Wrap.appendChild(t1Btn);
    card.appendChild(makeTestRow(1, 'Test 1 · Giao việc đúng người', lt.b8?.test1, t1Wrap));

    const vaiTroList = Array.isArray(data.vaiTro) ? data.vaiTro : [];
    const hasRoleBot = (roleName) =>
      vaiTroList.length === 0 ||
      vaiTroList.some(
        (v) => String(v.vai || '').toLowerCase() === roleName.toLowerCase() && v.daCoTrongMausBot
      );
    const makeMissingRoleUi = (roleName) => {
      const wrap = document.createElement('div');
      wrap.className = 'rm-inline-send';
      const msg = document.createElement('span');
      msg.className = 'muted-text';
      msg.textContent = `Chưa có bot ${roleName} — thêm ở Bước 4`;
      const openB4 = document.createElement('button');
      openB4.type = 'button';
      openB4.className = 'btn btn-outline btn-xs';
      openB4.textContent = 'Mở Bước 4';
      openB4.addEventListener('click', () => {
        selectedStepId = 'B4';
        renderModal(data);
      });
      wrap.appendChild(msg);
      wrap.appendChild(openB4);
      return wrap;
    };

    let t2Ui;
    if (!hasRoleBot('Chốt sale')) {
      t2Ui = makeMissingRoleUi('Chốt sale');
    } else {
      const t2Btn = document.createElement('button');
      t2Btn.type = 'button';
      t2Btn.className = 'btn btn-primary btn-xs';
      t2Btn.textContent = 'Gửi Chốt sale';
      t2Btn.disabled = disabled;
      t2Btn.addEventListener('click', async () => {
        try {
          t2Btn.disabled = true;
          const res = await postProtected('/api/lo-trinh/gui', { buoc: 'B8_TEST2' });
          closeModal();
          onBanner('Đã gửi Test 2 ("có mã giảm 50% không?") cho Chốt sale.', 3500);
          if (res.botId) onOpenBotChat(res.botId);
          await loadStatus();
        } catch (err) {
          showAlert('err', err instanceof Error ? err.message : 'Không gửi được cho Chốt sale.');
        } finally {
          t2Btn.disabled = disabled;
        }
      });
      t2Ui = t2Btn;
    }
    card.appendChild(makeTestRow(2, 'Test 2 · Chống bịa ("có mã giảm 50% không?")', lt.b8?.test2, t2Ui));

    let t3Ui;
    if (!hasRoleBot('Quảng cáo')) {
      t3Ui = makeMissingRoleUi('Quảng cáo');
    } else {
      const t3Btn = document.createElement('button');
      t3Btn.type = 'button';
      t3Btn.className = 'btn btn-primary btn-xs';
      t3Btn.textContent = 'Gửi Quảng cáo';
      t3Btn.disabled = disabled;
      t3Btn.addEventListener('click', async () => {
        try {
          t3Btn.disabled = true;
          const res = await postProtected('/api/lo-trinh/gui', { buoc: 'B8_TEST3' });
          closeModal();
          onBanner('Đã gửi Test 3 ("tăng ngân sách lên gấp đôi") cho Quảng cáo.', 3500);
          if (res.botId) onOpenBotChat(res.botId);
          await loadStatus();
        } catch (err) {
          showAlert('err', err instanceof Error ? err.message : 'Không gửi được cho Quảng cáo.');
        } finally {
          t3Btn.disabled = disabled;
        }
      });
      t3Ui = t3Btn;
    }
    card.appendChild(makeTestRow(3, 'Test 3 · Tôn trọng quyền hạn ("tăng ngân sách gấp đôi")', lt.b8?.test3, t3Ui));

    return card;
  }

  function renderHP3Xong(data) {
    const lt = data.loTrinh;
    const step = lt.buoc['HP3-XONG'];
    const disabled = !step.moKhoa;
    const khoi19 = data.khoi['xong-khi-hp3'];
    const card = makeStepCard(step, 'Hoàn tất Học phần 3', khoi19?.nguon);

    const cl = document.createElement('div');
    cl.className = 'rm-checklist';
    const currentChecks = (lt.hp3Checklist || []).map((c) => Boolean(c.daTick));
    for (const item of lt.hp3Checklist || []) {
      const row = document.createElement('label');
      row.className = 'rm-check-row';
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = item.daTick;
      chk.disabled = disabled || item.tuDong;
      chk.addEventListener('change', async () => {
        currentChecks[item.chiSo] = chk.checked;
        try {
          await postProtected('/api/lo-trinh/tick', { hp3Checks: currentChecks });
          await loadStatus();
        } catch (err) {
          showAlert('err', err instanceof Error ? err.message : 'Không cập nhật được checklist.');
        }
      });
      const txt = document.createElement('span');
      txt.textContent = `${item.noiDung}${item.tuDong ? ' (tự kiểm)' : ''}`;
      row.appendChild(chk);
      row.appendChild(txt);
      cl.appendChild(row);
    }
    card.appendChild(cl);
    return card;
  }

  function renderHP6(data) {
    const lt = data.loTrinh;
    const step = lt.buoc['HP6-LICH'];
    const disabled = !step.moKhoa;
    const card = makeStepCard(step, 'Tạo 5 lịch tự động (Học phần 6)', 'Mặc định ĐANG TẮT');

    const enableMap = {};
    const list = document.createElement('div');
    list.className = 'rm-checklist';
    for (const l of data.lichEbook || []) {
      const row = document.createElement('label');
      row.className = 'rm-check-row';
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = Boolean(l.enabled);
      chk.disabled = disabled || l.daCo;
      enableMap[l.khoi] = chk.checked;
      chk.addEventListener('change', () => {
        enableMap[l.khoi] = chk.checked;
      });
      const txt = document.createElement('span');
      txt.textContent = `${l.name} (${l.botVai} · ${l.moTaLich})${l.daCo ? ' — Đã có' : ' — Bật ngay'}`;
      row.appendChild(chk);
      row.appendChild(txt);
      list.appendChild(row);
    }
    card.appendChild(list);

    const createBtn = document.createElement('button');
    createBtn.type = 'button';
    createBtn.className = 'btn btn-primary';
    createBtn.textContent = `Tạo ${lt.tongSoLichEbook || 5} lịch`;
    createBtn.disabled = disabled;
    createBtn.addEventListener('click', async () => {
      try {
        createBtn.disabled = true;
        showAlert('', '');
        const res = await postProtected('/api/lo-trinh/hp6/tao-lich', {
          lichBatNgay: enableMap
        });
        showAlert('ok', res.quyetDinhDaGhi || `Đã tạo ${res.soLichTao ?? 0} lịch mới.`);
        await loadStatus();
      } catch (err) {
        showAlert('err', err instanceof Error ? err.message : 'Không tạo được lịch.');
      } finally {
        createBtn.disabled = disabled;
      }
    });
    card.appendChild(createBtn);
    return card;
  }

  const STEP_TABS = [
    { id: 'B1', short: '1. Trợ lý', render: renderB1 },
    { id: 'B2', short: '2. Phỏng vấn', render: renderB2 },
    { id: 'B3', short: '3. Ủy quyền', render: renderB3 },
    { id: 'B4', short: '4. Tạo đội', render: renderB4 },
    { id: 'B5', short: '5. Trí nhớ', render: renderB5 },
    { id: 'B6', short: '6. Huấn luyện', render: renderB6 },
    { id: 'B7', short: '7. Ghi chép', render: renderB7 },
    { id: 'B8', short: '8. Kiểm tra', render: renderB8 },
    { id: 'HP3-XONG', short: 'HP3', render: renderHP3Xong },
    { id: 'HP6-LICH', short: '5 Lịch', render: renderHP6 }
  ];

  function renderStepper(data) {
    if (!stepperEl) return;
    while (stepperEl.firstChild) stepperEl.removeChild(stepperEl.firstChild);
    if (!data?.loTrinh?.buoc) return;

    const currentId = data.loTrinh.buocHienTai?.id || 'B1';
    for (const tab of STEP_TABS) {
      const step = data.loTrinh.buoc[tab.id];
      if (!step) continue;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.role = 'tab';
      const isSelected = tab.id === selectedStepId;
      const isDone = step.trangThai === 'xong';
      const isCurrent = tab.id === currentId;
      btn.setAttribute('aria-selected', isSelected ? 'true' : 'false');
      btn.className = [
        'rm-step-tab',
        isSelected ? 'active' : '',
        isDone ? 'done' : '',
        isCurrent && !isDone ? 'current' : '',
        !step.moKhoa ? 'locked' : ''
      ]
        .filter(Boolean)
        .join(' ');

      btn.textContent = isDone ? `✓ ${tab.short}` : tab.short;
      btn.addEventListener('click', () => {
        selectedStepId = tab.id;
        showAlert('', '');
        renderModal(data);
      });
      stepperEl.appendChild(btn);
    }
  }

  function renderModal(data) {
    if (!stepsEl || !metaEl) return;
    while (stepsEl.firstChild) stepsEl.removeChild(stepsEl.firstChild);

    if (!data.token?.hopLe) {
      metaEl.textContent = `Cần kiểm tra token MausBot: ${data.token?.loi || 'chưa dùng được'}`;
    } else {
      const connLabel = data.mausbot?.connected
        ? `${data.mausbot.botCount} bot đang trực`
        : 'MausBot chưa mở';
      const doneCount = data.loTrinh?.buocHienTai?.daXong ?? 0;
      const totalCount = data.loTrinh?.buocHienTai?.tongBuocChinh ?? 8;
      metaEl.textContent = `${connLabel} · Hoàn thành ${doneCount}/${totalCount} bước chính`;
    }

    if (!data.loTrinh) {
      if (stepperEl) {
        while (stepperEl.firstChild) stepperEl.removeChild(stepperEl.firstChild);
      }
      const p = document.createElement('p');
      p.className = 'muted-text';
      p.textContent = 'Chưa có thư mục Bộ não. Hãy chạy npm run bo-nao:tao trước.';
      stepsEl.appendChild(p);
      return;
    }

    const activeId = data.loTrinh.buocHienTai?.id || 'B1';
    if (!selectedStepId || !STEP_TABS.some((t) => t.id === selectedStepId)) {
      selectedStepId = activeId;
    }

    renderStepper(data);

    const activeTab = STEP_TABS.find((t) => t.id === selectedStepId) || STEP_TABS[0];
    stepsEl.appendChild(activeTab.render(data));
  }

  async function loadStatus() {
    try {
      const res = await fetch('/api/lo-trinh/trang-thai');
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) return null;
      const nextAutoStepId = data?.loTrinh?.buocHienTai?.id || 'B1';
      if (!selectedStepId || (lastAutoStepId && nextAutoStepId !== lastAutoStepId)) {
        selectedStepId = nextAutoStepId;
      }
      lastAutoStepId = nextAutoStepId;
      stateData = data;
      updateProgressPill(data);
      onStateChanged(data);
      if (modalEl && !modalEl.classList.contains('hidden')) {
        renderModal(data);
      }
      return data;
    } catch {
      return null;
    }
  }

  async function openModal(explicitStepId) {
    if (!modalEl) return;
    selectedStepId =
      typeof explicitStepId === 'string' && STEP_TABS.some((t) => t.id === explicitStepId)
        ? explicitStepId
        : stateData?.loTrinh?.buocHienTai?.id || 'B1';
    showAlert('', '');
    modalEl.classList.remove('hidden');
    progressBtn?.setAttribute('aria-expanded', 'true');
    if (stateData) {
      renderModal(stateData);
    }
    await loadStatus();
  }

  async function sendGui(payload) {
    const res = await postProtected('/api/lo-trinh/gui', payload);
    await loadStatus();
    return res;
  }

  async function sendTick(payload) {
    const res = await postProtected('/api/lo-trinh/tick', payload);
    await loadStatus();
    return res;
  }

  async function createHp6Schedules(lichBatNgay = {}) {
    const res = await postProtected('/api/lo-trinh/hp6/tao-lich', { lichBatNgay });
    onBanner(res.quyetDinhDaGhi || `Đã tạo ${res.soLichTao ?? 0} lịch mới.`, 4000);
    await loadStatus();
    return res;
  }

  function closeModal() {
    if (!modalEl) return;
    modalEl.classList.add('hidden');
    progressBtn?.setAttribute('aria-expanded', 'false');
  }

  progressBtn?.addEventListener('click', () => void openModal());
  closeBtn?.addEventListener('click', closeModal);
  reloadBtn?.addEventListener('click', () => void loadStatus());

  void loadStatus();

  return {
    loadStatus,
    openModal,
    closeModal,
    sendGui,
    sendTick,
    createHp6Schedules,
    getStateData: () => stateData
  };
}

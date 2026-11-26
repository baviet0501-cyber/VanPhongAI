const SESSION_TOKEN =
  document.querySelector('meta[name="vp-session-token"]')?.getAttribute('content') || '';

const ROLE_LABELS = {
  orchestrator: 'orchestrator — Phiên chính /vp-chay',
  'doi-thu': 'doi-thu — Tìm & đọc đối thủ',
  'tin-tuc': 'tin-tuc — Bản tin ngành hằng ngày',
  'noi-dung': 'noi-dung — Ma trận content & kịch bản',
  'dang-bai': 'dang-bai — Đăng bài All1 Browser',
  'quang-cao': 'quang-cao — Quản trị Meta Ads',
  reviewer: 'reviewer — Chấm điểm độc lập (0 tool)'
};

function escapeHtml(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function modelsApiFetch(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(SESSION_TOKEN ? { 'X-VP-Session-Token': SESSION_TOKEN } : {}),
      ...(options.headers || {})
    }
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

function ensureModelsModalElement() {
  let modal = document.getElementById('models-modal');
  if (modal) return modal;

  modal = document.createElement('div');
  modal.id = 'models-modal';
  modal.className = 'modal-backdrop hidden';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.innerHTML = `
    <div class="glass-card modal-card" style="width: 860px; max-width: 95vw; max-height: 92vh; overflow-y: auto">
      <div class="section-head">
        <h2>🧠 Chọn AI &amp; Model Theo Vai + Lượt Dùng 7 Ngày</h2>
        <button id="btn-close-models" type="button" class="btn btn-ghost btn-xs">✕ Đóng</button>
      </div>

      <div id="models-status-banner" class="helper-note" style="margin-bottom: 8px"></div>

      <div class="subtle-box" style="margin-bottom: 10px">
        <div class="section-head" style="margin-bottom: 6px">
          <strong>Bộ Cài Nhanh (Preset Gợi Ý)</strong>
          <span id="models-config-badge" class="tag-pill">DEFAULT</span>
        </div>
        <div class="inline-row" style="flex-wrap: wrap; gap: 6px">
          <button type="button" class="btn btn-outline btn-xs" data-model-preset="tiet-kiem">💚 Tiết kiệm (ưu tiên Sonnet/Haiku)</button>
          <button type="button" class="btn btn-outline btn-xs" data-model-preset="can-bang">⚖️ Cân bằng (Opus cho viết bài)</button>
          <button type="button" class="btn btn-outline btn-xs" data-model-preset="chat-luong">💎 Chất lượng (ưu tiên Opus)</button>
        </div>
      </div>

      <div class="subtle-box" style="margin-bottom: 10px; overflow-x: auto">
        <div class="section-head" style="margin-bottom: 6px">
          <strong>Cấu Hình 7 Vai Chạy Thật (<code>workspace/agent-runtime.json</code>)</strong>
          <span class="helper-note">Chặn [1m] &amp; opusplan · Codex chỉ dùng cho vai reviewer</span>
        </div>
        <table style="width: 100%; border-collapse: collapse; font-size: 12px">
          <thead>
            <tr style="text-align: left; border-bottom: 1px solid rgba(148,163,184,0.35)">
              <th style="padding: 6px 4px">Vai chạy thật</th>
              <th style="padding: 6px 4px">AI Provider</th>
              <th style="padding: 6px 4px">Model chính</th>
              <th style="padding: 6px 4px">Dự phòng (--fallback-model)</th>
            </tr>
          </thead>
          <tbody id="models-roles-tbody"></tbody>
        </table>
        <div class="modal-actions" style="margin-top: 8px">
          <button id="btn-save-models" type="button" class="btn btn-primary btn-xs">✓ Lưu Cấu Hình Model</button>
        </div>
      </div>

      <div class="subtle-box" style="overflow-x: auto">
        <div class="section-head" style="margin-bottom: 4px">
          <strong>Lượt Dùng 7 Ngày Qua (<code>workspace/.runs/usage/</code>)</strong>
          <button id="btn-refresh-models" type="button" class="btn btn-outline btn-xs">🔄 Tải lại</button>
        </div>
        <div id="models-usage-disclaimer" class="helper-note" style="margin-bottom: 6px"></div>
        <table style="width: 100%; border-collapse: collapse; font-size: 12px">
          <thead>
            <tr style="text-align: left; border-bottom: 1px solid rgba(148,163,184,0.35)">
              <th style="padding: 5px 4px">Model</th>
              <th style="padding: 5px 4px">Provider</th>
              <th style="padding: 5px 4px">Số lượt</th>
              <th style="padding: 5px 4px">Token vào / ra / cache</th>
              <th style="padding: 5px 4px">Chi phí ước tính</th>
              <th style="padding: 5px 4px">Điểm Reviewer TB</th>
            </tr>
          </thead>
          <tbody id="models-usage-tbody"></tbody>
        </table>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  return modal;
}

let latestRuntimePayload = null;

function getAllowedModelsFor(roleId, provider, currentModel) {
  if (!latestRuntimePayload) return [];
  let list = [];
  if (provider === 'CODEX') {
    list = [...(latestRuntimePayload.allowedCodexModels || [])];
  } else if (roleId === 'orchestrator' || roleId === 'reviewer') {
    list = [...(latestRuntimePayload.allowedClaudePrimaryModels || [])];
  } else {
    list = [...(latestRuntimePayload.allowedClaudeSubagentModels || [])];
  }
  if (currentModel && !list.includes(currentModel)) {
    list.push(currentModel);
  }
  return list;
}

function renderRoleModelSelectOptions(roleId, provider, selectedModel) {
  const list = getAllowedModelsFor(roleId, provider, selectedModel);
  return list
    .map(
      (m) =>
        `<option value="${escapeHtml(m)}" ${m === selectedModel ? 'selected' : ''}>${escapeHtml(m)}</option>`
    )
    .join('');
}

function renderFallbackOptions(provider, selectedFallback) {
  if (provider !== 'CLAUDE_CODE') {
    return `<option value="">(Không áp dụng)</option>`;
  }
  const choices = ['', 'sonnet', 'haiku', 'sonnet,haiku', 'fable'];
  if (selectedFallback && !choices.includes(selectedFallback)) {
    choices.push(selectedFallback);
  }
  return choices
    .map(
      (c) =>
        `<option value="${escapeHtml(c)}" ${c === (selectedFallback || '') ? 'selected' : ''}>${c ? escapeHtml(c) : '(Tắt)'}</option>`
    )
    .join('');
}

function renderModelsPanelData(data) {
  latestRuntimePayload = data;
  const badge = document.getElementById('models-config-badge');
  const statusBanner = document.getElementById('models-status-banner');
  if (badge) {
    badge.textContent = data.exists ? `ĐÃ LƯU (${data.config.updatedBy})` : 'MẶC ĐỊNH HỆ THỐNG';
  }
  if (statusBanner && data.invalidConfigError) {
    statusBanner.textContent = `File workspace/agent-runtime.json đang lỗi (${data.invalidConfigError}). Bảng đang hiện cấu hình mặc định; bấm Lưu để ghi đè file lỗi.`;
  } else if (statusBanner) {
    statusBanner.textContent = data.exists
      ? `Cập nhật lúc ${new Date(data.config.updatedAt).toLocaleString('vi-VN')} bởi ${data.config.updatedBy}.`
      : 'Chưa có workspace/agent-runtime.json — hệ thống đang chạy theo tham số mặc định cũ cho tới khi bạn bấm Lưu.';
  }

  const tbody = document.getElementById('models-roles-tbody');
  if (tbody) {
    tbody.innerHTML = (data.roleIds || [])
      .map((roleId) => {
        const entry = data.config.roles[roleId] || { provider: 'CLAUDE_CODE', model: 'sonnet' };
        const canUseCodex = roleId === 'reviewer';
        return `
          <tr data-role-row="${escapeHtml(roleId)}" style="border-bottom: 1px solid rgba(148,163,184,0.2)">
            <td style="padding: 6px 4px">
              <strong>${escapeHtml(roleId)}</strong><br/>
              <span class="helper-note">${escapeHtml(ROLE_LABELS[roleId] || roleId)}</span>
            </td>
            <td style="padding: 6px 4px">
              <select class="full-input model-provider-sel" data-role="${escapeHtml(roleId)}">
                <option value="CLAUDE_CODE" ${entry.provider === 'CLAUDE_CODE' ? 'selected' : ''}>CLAUDE_CODE</option>
                ${
                  canUseCodex
                    ? `<option value="CODEX" ${entry.provider === 'CODEX' ? 'selected' : ''}>CODEX (chỉ reviewer)</option>`
                    : `<option value="CODEX" disabled>CODEX (đợt sau)</option>`
                }
              </select>
            </td>
            <td style="padding: 6px 4px">
              <select class="full-input model-name-sel" data-role="${escapeHtml(roleId)}">
                ${renderRoleModelSelectOptions(roleId, entry.provider, entry.model)}
              </select>
            </td>
            <td style="padding: 6px 4px">
              <select class="full-input model-fallback-sel" data-role="${escapeHtml(roleId)}" ${entry.provider !== 'CLAUDE_CODE' ? 'disabled' : ''}>
                ${renderFallbackOptions(entry.provider, entry.fallbackModel || '')}
              </select>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  const usage = data.usageLast7Days || {};
  const disclaimerEl = document.getElementById('models-usage-disclaimer');
  if (disclaimerEl) {
    disclaimerEl.textContent = `${usage.note || 'Số liệu ước tính, gói Max không tính tiền theo số này.'} (${usage.fromDate || ''} → ${usage.toDate || ''}, tổng ${usage.totalCalls ?? 0} lượt)`;
  }

  const usageTbody = document.getElementById('models-usage-tbody');
  if (usageTbody) {
    const rows = usage.byModel || [];
    if (rows.length === 0) {
      usageTbody.innerHTML = `<tr><td colspan="6" class="helper-note" style="padding: 8px 4px">Chưa có dữ liệu lượt dùng trong 7 ngày gần đây.</td></tr>`;
    } else {
      usageTbody.innerHTML = rows
        .map(
          (r) => `
          <tr style="border-bottom: 1px solid rgba(148,163,184,0.2)">
            <td style="padding: 5px 4px"><code>${escapeHtml(r.model)}</code></td>
            <td style="padding: 5px 4px">${escapeHtml(r.provider)}</td>
            <td style="padding: 5px 4px">${escapeHtml(r.calls)}</td>
            <td style="padding: 5px 4px">${Number(r.inputTokens || 0).toLocaleString('vi-VN')} / ${Number(r.outputTokens || 0).toLocaleString('vi-VN')} / ${Number(r.cacheReadTokens || 0).toLocaleString('vi-VN')}</td>
            <td style="padding: 5px 4px">$${Number(r.estimatedCostUsd || 0).toFixed(4)}</td>
            <td style="padding: 5px 4px">${r.avgReviewerScore !== null && r.avgReviewerScore !== undefined ? `${r.avgReviewerScore}/10` : '—'}</td>
          </tr>
        `
        )
        .join('');
    }
  }
}

async function loadAndRenderModelsPanel() {
  const statusBanner = document.getElementById('models-status-banner');
  try {
    const data = await modelsApiFetch('/api/models/runtime');
    renderModelsPanelData(data);
  } catch (err) {
    if (statusBanner) {
      statusBanner.textContent = `Lỗi tải cấu hình model: ${err.message}`;
    }
  }
}

function collectRolesFromPanel() {
  const roles = {};
  for (const roleId of latestRuntimePayload?.roleIds || []) {
    const provEl = document.querySelector(`.model-provider-sel[data-role="${roleId}"]`);
    const modelEl = document.querySelector(`.model-name-sel[data-role="${roleId}"]`);
    const fbEl = document.querySelector(`.model-fallback-sel[data-role="${roleId}"]`);
    const prevSkills = latestRuntimePayload?.config?.roles?.[roleId]?.skills;
    const provider = provEl?.value || 'CLAUDE_CODE';
    const model = modelEl?.value || 'sonnet';
    const fallbackModel = fbEl && !fbEl.disabled ? fbEl.value.trim() : '';

    roles[roleId] = {
      provider,
      model,
      ...(fallbackModel ? { fallbackModel } : {}),
      ...(Array.isArray(prevSkills) && prevSkills.length > 0 && provider === 'CLAUDE_CODE'
        ? { skills: prevSkills }
        : {})
    };
  }
  return roles;
}

function initModelsPanel() {
  const openBtn = document.getElementById('btn-open-models');
  if (!openBtn) return;

  const modal = ensureModelsModalElement();
  const closeBtn = document.getElementById('btn-close-models');
  const saveBtn = document.getElementById('btn-save-models');
  const refreshBtn = document.getElementById('btn-refresh-models');

  openBtn.addEventListener('click', () => {
    modal.classList.remove('hidden');
    loadAndRenderModelsPanel();
  });

  closeBtn?.addEventListener('click', () => {
    modal.classList.add('hidden');
  });

  modal.addEventListener('click', (ev) => {
    if (ev.target === modal) {
      modal.classList.add('hidden');
    }
  });

  refreshBtn?.addEventListener('click', () => {
    loadAndRenderModelsPanel();
  });

  modal.addEventListener('change', (ev) => {
    const target = ev.target;
    if (!(target instanceof HTMLSelectElement)) return;
    if (target.classList.contains('model-provider-sel')) {
      const roleId = target.dataset.role;
      const provider = target.value;
      const modelSel = document.querySelector(`.model-name-sel[data-role="${roleId}"]`);
      const fbSel = document.querySelector(`.model-fallback-sel[data-role="${roleId}"]`);
      const allowed = getAllowedModelsFor(roleId, provider, '');
      const defaultModel = allowed[0] || (provider === 'CODEX' ? 'gpt-5.4' : 'sonnet');
      if (modelSel) {
        modelSel.innerHTML = renderRoleModelSelectOptions(roleId, provider, defaultModel);
      }
      if (fbSel) {
        fbSel.disabled = provider !== 'CLAUDE_CODE';
        fbSel.innerHTML = renderFallbackOptions(provider, '');
      }
    }
  });

  modal.addEventListener('click', async (ev) => {
    const btn = ev.target instanceof Element ? ev.target.closest('[data-model-preset]') : null;
    if (!btn) return;
    const preset = btn.getAttribute('data-model-preset');
    const statusBanner = document.getElementById('models-status-banner');
    try {
      await modelsApiFetch('/api/models/preset', {
        method: 'POST',
        body: JSON.stringify({ preset })
      });
      await loadAndRenderModelsPanel();
      if (statusBanner) {
        statusBanner.textContent = `Đã áp dụng bộ "${preset}" và lưu vào workspace/agent-runtime.json.`;
      }
    } catch (err) {
      if (statusBanner) {
        statusBanner.textContent = `Không áp dụng được bộ "${preset}": ${err.message}`;
      }
    }
  });

  saveBtn?.addEventListener('click', async () => {
    const statusBanner = document.getElementById('models-status-banner');
    try {
      const roles = collectRolesFromPanel();
      await modelsApiFetch('/api/models/runtime', {
        method: 'POST',
        body: JSON.stringify({ roles })
      });
      await loadAndRenderModelsPanel();
      if (statusBanner) {
        statusBanner.textContent = 'Đã lưu cấu hình model 7 vai vào workspace/agent-runtime.json.';
      }
    } catch (err) {
      if (statusBanner) {
        statusBanner.textContent = `Lỗi lưu cấu hình: ${err.message}`;
      }
    }
  });
}

initModelsPanel();

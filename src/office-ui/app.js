import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildDaylightGlassOffice } from './scene-architecture.js';
import { OFFICE_ROSTER, createOfficeRobotsController } from './robots-and-motion.js';

// ============================================================================
// 1. THREE.JS PBR DAYLIGHT STUDIO SCENE & CAMERA PRESETS (CRISP DIRECT MSAA)
// ============================================================================
const canvasWrap = document.getElementById('canvas-wrap');
const labelsLayer = document.getElementById('labels-layer');

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
canvasWrap.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.2, 220);
camera.position.set(0, 22.5, 26.8);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.maxPolarAngle = Math.PI / 2.08;
controls.minDistance = 7;
controls.maxDistance = 54;
controls.target.set(0, 1.0, 0.5);

const CAMERA_PRESETS = {
  overview: { pos: new THREE.Vector3(0, 23.5, 27.5), target: new THREE.Vector3(0, 1.0, 0.5) },
  atrium: { pos: new THREE.Vector3(0, 9.5, 11.5), target: new THREE.Vector3(0, 1.4, -5.5) },
  tier1: { pos: new THREE.Vector3(-12.6, 9.2, 3.8), target: new THREE.Vector3(-12.8, 1.2, -8.2) },
  tier2: { pos: new THREE.Vector3(12.6, 9.2, 3.8), target: new THREE.Vector3(12.8, 1.4, -8.8) },
  tier3: { pos: new THREE.Vector3(4.2, 9.5, 16.8), target: new THREE.Vector3(12.8, 1.2, 7.6) },
  tier4: { pos: new THREE.Vector3(-4.2, 9.5, 16.8), target: new THREE.Vector3(-12.8, 1.2, 7.6) }
};

let camTween = null;
function flyCameraTo(presetKey) {
  const preset = CAMERA_PRESETS[presetKey];
  if (!preset) return;
  camTween = {
    startPos: camera.position.clone(),
    endPos: preset.pos.clone(),
    startTarget: controls.target.clone(),
    endTarget: preset.target.clone(),
    progress: 0
  };
  const camSel = document.getElementById('cam-select');
  if (camSel && camSel.value !== presetKey) {
    camSel.value = presetKey;
  }
}

const officeArch = buildDaylightGlassOffice(scene, renderer);
const robotsCtrl = createOfficeRobotsController(scene, officeArch.interactables);

// ============================================================================
// 2. FLOATING 3D PROJECTED LABELS (RANK-STYLED + ANTI-EDGE CLIPPING)
// ============================================================================
const zoneDomItems = officeArch.zoneLabels3D.map((z) => {
  const el = document.createElement('div');
  el.className = 'zone-label-3d';
  el.textContent = z.title;
  labelsLayer.appendChild(el);
  return { el, pos: z.pos };
});

const robotDomItems = [];
for (const spec of OFFICE_ROSTER) {
  const el = document.createElement('div');
  const rankClass =
    spec.rank === 'CHIEF' ? 'rank-chief' : spec.rank === 'LEAD' ? 'rank-lead' : 'rank-specialist';
  const pipSymbol = spec.rank === 'CHIEF' ? '★' : spec.rank === 'LEAD' ? '◆' : '●';
  el.className = `robot-tag-3d ${rankClass}`;
  el.innerHTML = `<span class="rank-pip" style="color:${spec.rank === 'CHIEF' ? '#fbbf24' : spec.accentHex}">${pipSymbol}</span><span class="r-text">${spec.shortName}</span>`;
  el.addEventListener('click', (ev) => {
    ev.stopPropagation();
    selectRobotAndOpenTab(spec.id);
  });
  labelsLayer.appendChild(el);
  robotDomItems.push({ id: spec.id, el });
}

const projVec = new THREE.Vector3();
function updateProjectedLabels() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const drawerEl = document.getElementById('control-drawer');
  const drawerOpen = drawerEl && !drawerEl.classList.contains('collapsed') && w > 900;
  const maxSafeX = drawerOpen ? w - 455 : w - 85;
  const minSafeX = 85;
  const minSafeY = 78;
  const maxSafeY = h - 62;

  const placedBoxes = [];

  function placeWithoutOverlap(el, rawX, rawY, halfW, halfH) {
    let y = rawY;
    for (let pass = 0; pass < 4; pass++) {
      let collided = false;
      for (const b of placedBoxes) {
        if (Math.abs(rawX - b.x) < halfW + b.hw && Math.abs(y - b.y) < halfH + b.hh) {
          y = b.y - (halfH + b.hh + 3);
          collided = true;
        }
      }
      if (!collided) break;
    }
    if (y < minSafeY || y > maxSafeY) {
      el.style.display = 'none';
      return;
    }
    placedBoxes.push({ x: rawX, y, hw: halfW, hh: halfH });
    el.style.left = `${rawX}px`;
    el.style.top = `${y}px`;
  }

  // 1. Place Robot Nameplates first (Chief -> Leads -> Specialists)
  for (const item of robotDomItems) {
    const bot = robotsCtrl.robots.get(item.id);
    if (!bot) continue;
    projVec.copy(bot.rig.root.position);
    const heightScale = bot.spec.scale || 1;
    projVec.y +=
      (bot.state === 'DESK_TYPING' || bot.state === 'STANDBY' ? 1.72 : 1.98) * heightScale;
    projVec.project(camera);
    const sx = (projVec.x * 0.5 + 0.5) * w;
    const sy = (-projVec.y * 0.5 + 0.5) * h;
    if (projVec.z > 1 || sx < minSafeX || sx > maxSafeX || sy < minSafeY || sy > maxSafeY) {
      item.el.style.display = 'none';
      continue;
    }
    item.el.style.display = 'inline-flex';
    item.el.style.opacity = bot.activeInBrand ? '1' : '0.52';
    placeWithoutOverlap(item.el, sx, sy, 78, 14);
  }

  // 2. Place Zone Headers above any nearby robot pills
  for (const z of zoneDomItems) {
    projVec.copy(z.pos).project(camera);
    const sx = (projVec.x * 0.5 + 0.5) * w;
    const sy = (-projVec.y * 0.5 + 0.5) * h;
    if (projVec.z > 1 || sx < minSafeX || sx > maxSafeX || sy < minSafeY || sy > maxSafeY) {
      z.el.style.display = 'none';
      continue;
    }
    z.el.style.display = 'block';
    placeWithoutOverlap(z.el, sx, sy, 98, 13);
  }
}

// Raycast Picking on 3D Objects
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let pointerDownPos = { x: 0, y: 0 };

renderer.domElement.addEventListener('pointerdown', (e) => {
  pointerDownPos = { x: e.clientX, y: e.clientY };
});

renderer.domElement.addEventListener('pointerup', (e) => {
  if (Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y) > 6) return;
  pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(officeArch.interactables, false);
  if (hits.length > 0) {
    const info = hits[0].object.userData.clickable;
    if (info?.kind === 'robot') {
      selectRobotAndOpenTab(info.agentId);
    } else if (info?.kind === 'tab') {
      openDrawerTab(info.tab);
      setBanner(`Đang mở bảng điều khiển: ${info.label}`);
    }
  }
});

// ============================================================================
// 3. STATE MANAGEMENT, UI RENDERING & REST + SSE WIRING
// ============================================================================
let appState = null;
let selectedRobotId = 'cao';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

let toastTimer = null;
function setBanner(text, durationMs = 4500) {
  const banner = document.getElementById('live-banner');
  const txt = document.getElementById('live-banner-text');
  txt.textContent = text;
  banner.classList.remove('hidden');
  if (toastTimer) clearTimeout(toastTimer);
  if (durationMs > 0) {
    toastTimer = setTimeout(() => {
      banner.classList.add('hidden');
    }, durationMs);
  }
}

function setDrawerOpen(open) {
  const drawer = document.getElementById('control-drawer');
  const toggleBtn = document.getElementById('btn-toggle-drawer');
  drawer.classList.toggle('collapsed', !open);
  toggleBtn.classList.toggle('drawer-open', open);
}

function openDrawerTab(tabName) {
  setDrawerOpen(true);
  document.querySelectorAll('.tab-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tabName);
  });
  document.querySelectorAll('.tab-pane').forEach((p) => {
    p.classList.toggle('active', p.id === `tab-${tabName}`);
  });
}

function selectRobotAndOpenTab(agentId) {
  selectedRobotId = agentId;
  document.getElementById('robot-picker').value = agentId;
  renderRobotInspector();
  openDrawerTab('robot');
  const bot = robotsCtrl.robots.get(agentId);
  if (bot) {
    setBanner(`Đang kiểm tra ${bot.spec.fullName} — ${bot.statusBubble}`);
  }
}

async function apiFetch(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

function renderAllFromState() {
  if (!appState?.snapshot) return;
  const { activeBrand, brands, snapshot } = appState;
  const ctx = snapshot.brandContext;
  const primaryHex = ctx.voiceAndVisuals?.hexColors?.primary || '#2563EB';

  // Apply dynamic brand color across CSS & 3D Glass Office
  document.documentElement.style.setProperty('--brand-primary', primaryHex);
  document.getElementById('brand-swatch').style.background = primaryHex;
  document.getElementById('pack-badge').textContent = ctx.funnelBlueprint.industryPack;
  document.getElementById('chk-daemon').checked = Boolean(appState.autopilotDaemonRunning);

  // Brand Dropdown
  const brandSelect = document.getElementById('brand-select');
  brandSelect.innerHTML = brands
    .map(
      (b) =>
        `<option value="${escapeHtml(b.brandSlug)}" ${b.brandSlug === activeBrand ? 'selected' : ''}>${escapeHtml(b.brandName)} (${b.skuCount} SKU)</option>`
    )
    .join('');

  // Update 3D Architecture Canvas Boards & Active Robot Roster
  officeArch.applyBrandThemeToOffice(snapshot);
  robotsCtrl.syncActiveBrandRoster(snapshot.manifest);

  // Owner Inbox Escalations
  const escalations = snapshot.ownerInbox?.escalations || [];
  const pendingCount = escalations.filter((e) => e.status === 'PENDING').length;
  const badgeEl = document.getElementById('inbox-badge');
  badgeEl.textContent = String(pendingCount);
  badgeEl.classList.toggle('has-pending', pendingCount > 0);
  document.getElementById('inbox-status-tag').textContent =
    pendingCount > 0 ? `${pendingCount} mục chờ duyệt` : 'Sạch 100%';

  const escList = document.getElementById('escalations-list');
  if (escalations.length === 0) {
    escList.innerHTML = `<div class="subtle-box">Không có cảnh báo nào chờ duyệt. Đội Robot đang vận hành trong ngưỡng an toàn.</div>`;
  } else {
    escList.innerHTML = escalations
      .map((esc) => {
        const isPending = esc.status === 'PENDING';
        return `
          <div class="item-card ${isPending ? 'pending' : 'approved'}">
            <div class="section-head">
              <strong>${escapeHtml(esc.title)}</strong>
              <span class="tag-pill">${escapeHtml(esc.status)}</span>
            </div>
            <p>${escapeHtml(esc.summary)}</p>
            ${
              isPending
                ? `<div class="inline-row">
                    <button class="btn btn-approve btn-sm" data-esc-action="APPROVED" data-esc-id="${escapeHtml(esc.id)}">✓ Duyệt thực thi</button>
                    <button class="btn btn-reject btn-sm" data-esc-action="REJECTED" data-esc-id="${escapeHtml(esc.id)}">✕ Từ chối</button>
                  </div>`
                : `<small class="helper-note">Đã xử lý lúc ${escapeHtml(esc.resolvedAt || '')}</small>`
            }
          </div>
        `;
      })
      .join('');
  }

  // Routed Goal Plan
  const routedBox = document.getElementById('routed-tasks-box');
  const tasks = snapshot.routedGoalPlan?.tasks || [];
  if (tasks.length === 0) {
    routedBox.innerHTML = `<span class="helper-note">Chưa có lệnh mới. Nhập mục tiêu ở trên để CAO chia việc cho Tầng 1–3.</span>`;
  } else {
    routedBox.innerHTML =
      `<strong>Kế hoạch đang giao (${tasks.length} đầu việc):</strong><br/>` +
      tasks
        .map(
          (t) =>
            `• <code>${escapeHtml(t.assigneeAgentId)}</code>: ${escapeHtml(t.title)} <em>(Chấm chéo: ${escapeHtml(t.reviewerAgentId)})</em>`
        )
        .join('<br/>');
  }

  // SSOT Files
  const ssotFiles = snapshot.ssotFiles || [];
  document.getElementById('history-count').textContent = String(snapshot.historySnapshotCount || 0);
  const lintBadge = document.getElementById('brain-lint-badge');
  lintBadge.textContent = snapshot.brainLint?.clean ? 'SSOT Sạch 100%' : 'Cảnh báo lệch giá';

  const ssotSelect = document.getElementById('ssot-file-select');
  const prevFile = ssotSelect.value;
  ssotSelect.innerHTML = ssotFiles
    .map((f) => `<option value="${escapeHtml(f.fileName)}">${escapeHtml(f.fileName)}</option>`)
    .join('');
  if (ssotFiles.some((f) => f.fileName === prevFile)) {
    ssotSelect.value = prevFile;
  }
  const activeFileObj = ssotFiles.find((f) => f.fileName === ssotSelect.value) || ssotFiles[0];
  document.getElementById('ssot-editor').value = activeFileObj ? activeFileObj.content : '';

  // WorkFlow 5-Hook Batch
  const wfBatch = snapshot.latestWorkflowBatch;
  const wfMeta = document.getElementById('workflow-meta');
  const wfList = document.getElementById('workflow-hooks-list');
  if (!wfBatch || !wfBatch.items?.[0]) {
    wfMeta.textContent = 'Chưa xuất lô kịch bản video nào.';
    wfList.innerHTML = '';
  } else {
    const item = wfBatch.items[0];
    wfMeta.innerHTML = `<strong>Mã lô:</strong> <code>${escapeHtml(wfBatch.batchId)}</code> · <strong>Ô ma trận:</strong> <code>${escapeHtml(item.cellId)}</code> (${escapeHtml(item.persuasionModel)})<br/><strong>CTA:</strong> ${escapeHtml(item.ctaText)}<br/><strong>Bình luận đầu:</strong> ${escapeHtml(item.firstCommentFaq)}`;
    wfList.innerHTML = item.hookVariants
      .map(
        (hv) => `
        <div class="item-card">
          <div class="section-head">
            <strong>Biến thể 9:16 [${escapeHtml(hv.variantId)}] — ${escapeHtml(hv.tactic)}</strong>
            <span class="tag-pill">${escapeHtml(hv.onscreenOpen)}</span>
          </div>
          <div><strong>Hình ảnh 0–3s:</strong> ${escapeHtml(hv.visualOpen)}</div>
          <div><strong>Lời thoại TTS:</strong> "${escapeHtml(hv.ttsOpen)}"</div>
        </div>
      `
      )
      .join('');
  }

  // Meta Ads Diagnostics
  const diag = snapshot.latestAdsDiagnostics;
  const adsSummary = document.getElementById('ads-summary-box');
  const adsList = document.getElementById('ads-decisions-list');
  if (!diag) {
    adsSummary.textContent = 'Chưa có dữ liệu báo cáo Meta Ads. Hãy tải file CSV hoặc bấm Thử Nhanh CSV Mẫu.';
    adsList.innerHTML = '';
  } else {
    const decisions = Array.isArray(diag.decisions) ? diag.decisions : [];
    adsSummary.innerHTML = `<strong>Trần cắt lỗ TCPL đang khóa:</strong> <code>${Number(diag.tcplUsed || 0).toLocaleString('vi-VN')} VND</code> · <strong>Nháp chiến dịch PAUSED:</strong> ${snapshot.pausedDrafts?.length || 0} bản`;
    adsList.innerHTML = decisions
      .map(
        (d) => `
        <div class="item-card ${String(d.action).includes('KILL') || String(d.action).includes('ABANDON') ? 'pending' : 'approved'}">
          <div class="section-head">
            <strong>${escapeHtml(d.cellId || d.adId)}</strong>
            <span class="tag-pill">${escapeHtml(d.action)}</span>
          </div>
          <div>${escapeHtml(d.rationale)}</div>
          <small class="helper-note">Bác Sĩ Ads [${escapeHtml(d.doctor?.pattern || 'HEALTHY')}]: ${escapeHtml(d.doctor?.recommendation || '')} (CTR ngoài: ${((d.doctor?.outboundCtr || 0) * 100).toFixed(2)}%)</small>
        </div>
      `
      )
      .join('');
  }

  renderRobotInspector();
}

function renderRobotInspector() {
  const picker = document.getElementById('robot-picker');
  if (!picker.options.length) {
    picker.innerHTML = OFFICE_ROSTER.map(
      (r) => `<option value="${r.id}">${escapeHtml(r.fullName)}</option>`
    ).join('');
    picker.value = selectedRobotId;
  }

  const bot = robotsCtrl.robots.get(selectedRobotId);
  const perms = appState?.snapshot?.manifest?.agentPermissions?.[bot?.spec.manifestId || 'cao'];
  const card = document.getElementById('robot-detail-card');
  if (!bot) return;

  card.innerHTML = `
    <div style="margin-bottom:6px">
      <div class="section-head">
        <strong style="font-size:13.5px">${escapeHtml(bot.spec.fullName)}</strong>
        <span class="tag-pill">${escapeHtml(bot.spec.rankBadge || bot.spec.rank)}</span>
      </div>
      <div class="helper-note">${escapeHtml(bot.spec.tierLabel)} · Tỉ lệ bậc: <code>${bot.spec.scale}x</code> · Trạng thái: <strong>${escapeHtml(bot.statusBubble)}</strong></div>
    </div>
    <p style="margin-bottom:6px">${escapeHtml(bot.spec.roleDesc)}</p>
    <div><strong>Người chấm chéo:</strong> <code>${escapeHtml(perms?.reviewerAgentId || 'cao')}</code></div>
    <div style="margin-top:4px"><strong>Kỹ năng được cấp quyền:</strong><br/>${
      (perms?.allowedSkills || ['Theo gói ALL1 Chat Bowtie'])
        .map((s) => `<code>${escapeHtml(s)}</code>`)
        .join(', ')
    }</div>
  `;
}

function appendEventLog(evt) {
  const log = document.getElementById('live-events-log');
  const card = document.createElement('div');
  card.className = 'item-card';
  const msg =
    evt.payload?.message ||
    evt.payload?.commandText ||
    evt.payload?.brandName ||
    JSON.stringify(evt.payload || {});
  card.innerHTML = `<div class="section-head"><strong>${escapeHtml(evt.type)}</strong><small>${new Date(evt.timestamp).toLocaleTimeString('vi-VN')}</small></div><div>${escapeHtml(msg)}</div>`;
  log.prepend(card);
  while (log.children.length > 20) {
    log.removeChild(log.lastChild);
  }
}

async function refreshFullState() {
  appState = await apiFetch('/api/state');
  renderAllFromState();
}

// ============================================================================
// 4. EVENT LISTENERS & LIVE SSE CHOREOGRAPHY
// ============================================================================
document.getElementById('cam-select').addEventListener('change', (e) => {
  flyCameraTo(e.target.value);
});

document.getElementById('btn-toggle-labels').addEventListener('click', (e) => {
  const hidden = labelsLayer.classList.toggle('labels-hidden');
  e.currentTarget.classList.toggle('active-toggle', !hidden);
});

document.getElementById('btn-close-toast').addEventListener('click', () => {
  document.getElementById('live-banner').classList.add('hidden');
});

document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => openDrawerTab(btn.dataset.tab));
});

document.getElementById('btn-toggle-drawer').addEventListener('click', () => {
  const drawer = document.getElementById('control-drawer');
  setDrawerOpen(drawer.classList.contains('collapsed'));
});

document.getElementById('btn-close-drawer').addEventListener('click', () => {
  setDrawerOpen(false);
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    document.getElementById('onboard-modal').classList.add('hidden');
    setDrawerOpen(false);
  }
});

document.getElementById('robot-picker').addEventListener('change', (e) => {
  selectedRobotId = e.target.value;
  renderRobotInspector();
});

document.getElementById('ssot-file-select').addEventListener('change', (e) => {
  const f = (appState?.snapshot?.ssotFiles || []).find((x) => x.fileName === e.target.value);
  if (f) document.getElementById('ssot-editor').value = f.content;
});

// Brand Switcher
document.getElementById('brand-select').addEventListener('change', async (e) => {
  const slug = e.target.value;
  setBanner(`Đang chuyển sang Bộ Não Thương Hiệu: ${slug}...`);
  const res = await apiFetch('/api/brands/switch', {
    method: 'POST',
    body: JSON.stringify({ brandSlug: slug })
  });
  appState.activeBrand = res.activeBrand;
  appState.brands = res.brands;
  appState.snapshot = res.snapshot;
  renderAllFromState();
  robotsCtrl.callRoundtableMeeting(['cao', 'agent_01_brand_architect', 'agent_03_content_matrix'], `Đồng bộ Bộ Não ${res.snapshot.brandContext.brandName}`);
  setTimeout(() => robotsCtrl.returnAllToDesks(), 3200);
  setBanner(`Đã chuyển sang thương hiệu "${res.snapshot.brandContext.brandName}" — Toàn văn phòng đã đổi nhận diện!`);
});

// Approve / Reject Escalations
document.getElementById('escalations-list').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-esc-action]');
  if (!btn) return;
  const escalationId = btn.dataset.escId;
  const decision = btn.dataset.escAction;
  const res = await apiFetch('/api/inbox/resolve', {
    method: 'POST',
    body: JSON.stringify({ escalationId, decision })
  });
  appState.snapshot = res.snapshot;
  renderAllFromState();
  robotsCtrl.walkToApprovalPillar('cao', `Đã xác nhận ${decision} trên Cột Owner Inbox`);
  setBanner(`Đã ghi nhận quyết định ${decision} cho mục ${escalationId}.`);
});

// Send CAO Command
document.getElementById('btn-send-command').addEventListener('click', async () => {
  const inputEl = document.getElementById('cao-command-input');
  const text = inputEl.value.trim();
  if (!text) return;
  const budgetVnd = Number(document.getElementById('cao-budget-input').value || 5000000);
  const res = await apiFetch('/api/inbox/command', {
    method: 'POST',
    body: JSON.stringify({ text, budgetVnd })
  });
  inputEl.value = '';
  appState.snapshot = res.snapshot;
  renderAllFromState();
  robotsCtrl.handoffDataBriefcase('cao', 'agent_02_competitor_spy', `Giao mục tiêu mới: ${text.slice(0, 42)}`);
  setTimeout(() => {
    robotsCtrl.handoffDataBriefcase('agent_02_competitor_spy', 'agent_03_content_matrix', 'Chuyển nỗi đau VoC sang Ma trận 5-Hook');
  }, 2400);
  setBanner(`CAO đã khóa Hợp đồng Mục tiêu và điều động đội Robot thực thi!`);
});

// Save SSOT File
document.getElementById('btn-save-ssot').addEventListener('click', async () => {
  const fileName = document.getElementById('ssot-file-select').value;
  const content = document.getElementById('ssot-editor').value;
  const res = await apiFetch('/api/ssot/update', {
    method: 'POST',
    body: JSON.stringify({ fileName, content })
  });
  appState.snapshot = res.snapshot;
  renderAllFromState();
  robotsCtrl.walkToSsotVault('agent_01_brand_architect', `Lưu & kiểm định ${fileName}`);
  setBanner(`Đã sao lưu .history và cập nhật ${fileName} (${res.brainLint.clean ? 'SSOT Sạch 100%' : 'Có cảnh báo lệch giá'}).`);
});

// Diagnose Meta Ads CSV
async function submitCsvForDiagnosis(csvContent) {
  const tcplVal = Number(document.getElementById('ads-tcpl-override').value || 0);
  const res = await apiFetch('/api/ads/diagnose-csv', {
    method: 'POST',
    body: JSON.stringify({
      csvContent,
      tcplOverride: tcplVal > 0 ? tcplVal : undefined
    })
  });
  appState.snapshot = res.snapshot;
  renderAllFromState();
  robotsCtrl.handoffDataBriefcase('agent_06_ads_performance', 'cao', 'Báo cáo kết quả khám Ads & đề xuất cắt lỗ TCPL');
  setBanner(
    `Bác Sĩ Meta Ads đã khám ${res.decisions.length} mẫu quảng cáo (${res.escalationsTriggered} cảnh báo đẩy vào Owner Inbox).`
  );
}

document.getElementById('btn-run-ads-csv').addEventListener('click', async () => {
  const fileInput = document.getElementById('ads-csv-file');
  const file = fileInput.files?.[0];
  if (!file) {
    setBanner('Vui lòng chọn một file .csv xuất từ Meta Ads Manager (hoặc bấm Thử Nhanh CSV Mẫu).');
    return;
  }
  const text = await file.text();
  await submitCsvForDiagnosis(text);
});

document.getElementById('btn-load-demo-csv').addEventListener('click', async () => {
  const demoCsv = [
    'Tên quảng cáo,Số tiền đã chi tiêu (VND),Lượt hiển thị,Nhấp liên kết ra bên ngoài,Phát video trong tối thiểu 3 giây,Kết quả,Tần suất,Số ngày chạy',
    'Video MA-H1-A Phản Biện Phí Ẩn,980000,29500,680,11900,9,1.28,7',
    'Video MA-H3-B Mở Hộp Thực Tế,760000,19200,360,6800,4,1.55,7',
    'Video MA-H5-D Thử Nghiệm Sai Tệp,1820000,12400,64,1900,1,3.10,8'
  ].join('\n');
  await submitCsvForDiagnosis(demoCsv);
});

document.getElementById('btn-propose-carousel').addEventListener('click', async () => {
  const res = await apiFetch('/api/studio/carousel-propose', {
    method: 'POST',
    body: JSON.stringify({ awarenessStage: 'PROBLEM_AWARE' })
  });
  const box = document.getElementById('carousel-proposal-box');
  box.classList.remove('hidden');
  box.innerHTML =
    `<strong>Đã chọn khuôn mới (Look Ledger):</strong> <code>${escapeHtml(res.selectedDirection.paradigmId)}</code> — ${escapeHtml(res.selectedDirection.titleVi)}<br/>` +
    `<small class="helper-note">3 ứng viên đã xét: ${res.threeCandidates.map((c) => escapeHtml(c.paradigmId)).join(' · ')}</small><br/>` +
    res.selectedCarouselSlides
      .slice(0, 3)
      .map((s) => `• Trang ${s.slideNumber} (${s.dimensionsPx}): <strong>${escapeHtml(s.headline)}</strong>`)
      .join('<br/>');
  robotsCtrl.handoffDataBriefcase('agent_03_content_matrix', 'agent_05_browser_publisher', 'Bàn giao bộ ảnh cuộn 3:4 mới không trùng Look Ledger');
  setBanner(`Đã thiết kế bộ ảnh cuộn 3:4 theo khuôn ${res.selectedDirection.paradigmId}!`);
});

document.getElementById('btn-audit-tiktok').addEventListener('click', async () => {
  const report = await apiFetch('/api/ads/audit-4state', {
    method: 'POST',
    body: JSON.stringify({ platform: 'TIKTOK' })
  });
  const adsSummary = document.getElementById('ads-summary-box');
  adsSummary.innerHTML =
    `<strong>Kiểm toán 4 Trạng Thái (${escapeHtml(report.platform)}):</strong> Độ phủ bằng chứng <code>${report.evidenceCoveragePct}%</code> (<strong>${escapeHtml(report.coverageGrade)}</strong>)<br/>` +
    report.checks
      .filter((c) => c.status !== 'NOT_APPLICABLE')
      .map((c) => `• [${escapeHtml(c.status)}] <strong>${escapeHtml(c.checkId)}</strong>: ${escapeHtml(c.evidence)}`)
      .join('<br/>');
  setBanner(`Hoàn tất kiểm toán bằng chứng ${report.platform}: độ phủ ${report.evidenceCoveragePct}% (${report.coverageGrade}).`);
});

// Quick Floor Controls & Sales Demo Simulation
document.getElementById('btn-call-meeting').addEventListener('click', () => {
  robotsCtrl.callRoundtableMeeting(null, 'Họp giao ban toàn công ty tại Bàn Kính Tròn');
  flyCameraTo('atrium');
  setBanner('Tổng Quản CAO triệu tập toàn bộ nhân sự AI họp giao ban tại Bàn Kính Tròn!');
});

document.getElementById('btn-return-desks').addEventListener('click', () => {
  robotsCtrl.returnAllToDesks();
  flyCameraTo('overview');
  setBanner('Toàn bộ nhân sự Robot quay về trạm màn hình cong tiếp tục làm việc.');
});

document.getElementById('btn-sim-cycle').addEventListener('click', async () => {
  flyCameraTo('overview');
  setBanner('Đang trình diễn Chu kỳ Tự hành Khép kín 4 Tầng Hệ sinh thái ALL1...');
  await apiFetch('/api/demo/simulate-cycle', {
    method: 'POST',
    body: JSON.stringify({ stepDelayMs: 2200 })
  });
});

document.getElementById('btn-autopilot-once').addEventListener('click', async () => {
  setBanner('Đang gọi 9Router chạy 1 chu kỳ tự hành thật...');
  try {
    const res = await apiFetch('/api/autopilot/run-once', { method: 'POST', body: '{}' });
    appState.snapshot = res.snapshot;
    renderAllFromState();
    setBanner(`Hoàn tất chu kỳ tự hành thật cho ${res.summary.activeBrand}!`);
  } catch (err) {
    setBanner(err.message);
  }
});

document.getElementById('chk-daemon').addEventListener('change', async (e) => {
  const enabled = e.target.checked;
  await apiFetch('/api/autopilot/daemon', {
    method: 'POST',
    body: JSON.stringify({ enabled, intervalMinutes: 60 })
  });
  setBanner(enabled ? 'Đã bật chế độ Trực Ngầm 24/7 (60 phút/chu kỳ).' : 'Đã tạm dừng chế độ Trực Ngầm 24/7.');
});

// 2-Step Web Brand Onboarding Modal
const modal = document.getElementById('onboard-modal');
const step1 = document.getElementById('onboard-step-1');
const step2 = document.getElementById('onboard-step-2');

function slugifyVi(str) {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

document.getElementById('ob-brand-name').addEventListener('input', (e) => {
  const slugEl = document.getElementById('ob-brand-slug');
  if (!slugEl.dataset.manual) {
    slugEl.value = slugifyVi(e.target.value);
  }
});
document.getElementById('ob-brand-slug').addEventListener('input', (e) => {
  e.target.dataset.manual = e.target.value ? '1' : '';
});

document.getElementById('btn-new-brand').addEventListener('click', () => {
  step1.classList.remove('hidden');
  step2.classList.add('hidden');
  modal.classList.remove('hidden');
});

document.getElementById('btn-close-modal').addEventListener('click', () => {
  modal.classList.add('hidden');
});

document.getElementById('btn-ob-back').addEventListener('click', () => {
  step2.classList.add('hidden');
  step1.classList.remove('hidden');
});

document.getElementById('btn-ob-recon').addEventListener('click', async () => {
  const brandName = document.getElementById('ob-brand-name').value.trim();
  const brandSlug = document.getElementById('ob-brand-slug').value.trim() || slugifyVi(brandName);
  const websiteUrl = document.getElementById('ob-website').value.trim();
  const rawProductNotes = document.getElementById('ob-raw-notes').value.trim();

  if (!brandSlug) {
    setBanner('Vui lòng nhập Tên Thương Hiệu và Mã slug hợp lệ.');
    return;
  }

  try {
    const res = await apiFetch('/api/brands/recon-preview', {
      method: 'POST',
      body: JSON.stringify({ brandSlug, websiteUrl: websiteUrl || undefined, rawProductNotes })
    });
    document.getElementById('ob-brand-slug').value = brandSlug;
    document.getElementById('ob-recon-result').innerHTML = `
      <strong>Kết quả CAO Auto-Recon cho <code>${escapeHtml(brandSlug)}</code>:</strong><br/>
      • Gói Phễu 5 Ngành đề xuất: <strong>${escapeHtml(res.funnelBlueprint.industryPack)}</strong> (${escapeHtml(res.funnelBlueprint.persuasionFrameworks.join(' + '))})<br/>
      • Số SKU quét được: <strong>${res.audit.scannedSkus.length}</strong> · Mức pháp lý: <code>${escapeHtml(res.audit.complianceLevel)}</code>
    `;
    step1.classList.add('hidden');
    step2.classList.remove('hidden');
  } catch (err) {
    setBanner(`Lỗi quét thông tin: ${err.message}`);
  }
});

document.getElementById('btn-ob-compile').addEventListener('click', async () => {
  const brandNameOverride = document.getElementById('ob-brand-name').value.trim();
  const brandSlug = document.getElementById('ob-brand-slug').value.trim();
  const primaryHex = document.getElementById('ob-primary-hex').value;
  const websiteUrl = document.getElementById('ob-website').value.trim();
  const cogsRatio = Number(document.getElementById('ob-cogs').value || 0.3);
  const codReturnRate = Number(document.getElementById('ob-cod-return').value || 0.08);
  const replenishmentCycleDays = Number(document.getElementById('ob-replenish').value || 30);
  const teamReviewerMode = document.getElementById('ob-team-mode').value;
  const bannedWords = document
    .getElementById('ob-banned')
    .value.split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  try {
    const res = await apiFetch('/api/brands/compile', {
      method: 'POST',
      body: JSON.stringify({
        brandSlug,
        brandNameOverride: brandNameOverride || undefined,
        primaryHex,
        websiteUrl: websiteUrl || undefined,
        cogsRatio,
        codReturnRate,
        replenishmentCycleDays,
        teamReviewerMode,
        bannedWords
      })
    });
    modal.classList.add('hidden');
    appState.activeBrand = res.activeBrand;
    appState.brands = res.brands;
    appState.snapshot = res.snapshot;
    renderAllFromState();
    flyCameraTo('overview');
    robotsCtrl.callRoundtableMeeting(null, `Ra mắt Bộ Não mới: ${res.snapshot.brandContext.brandName}`);
    setTimeout(() => robotsCtrl.returnAllToDesks(), 3500);
    setBanner(`Đã khởi tạo thành công Bộ Não "${res.snapshot.brandContext.brandName}" và nhuộm màu toàn văn phòng!`);
  } catch (err) {
    setBanner(`Lỗi biên dịch Brand: ${err.message}`);
  }
});

// Connect Real-Time SSE Stream
function connectLiveEvents() {
  const es = new EventSource('/api/events');
  es.onmessage = (msg) => {
    try {
      const evt = JSON.parse(msg.data);
      if (evt.type === 'connected') {
        (evt.payload?.recentEvents || []).reverse().forEach(appendEventLog);
        return;
      }
      appendEventLog(evt);

      if (evt.type === 'demo_step') {
        const p = evt.payload;
        setBanner(`[Bước ${p.step}/6] ${p.message}`);
        if (p.action === 'ROUNDTABLE_BRIEFING') {
          robotsCtrl.callRoundtableMeeting(
            ['cao', 'agent_01_brand_architect', 'agent_02_competitor_spy', 'agent_03_content_matrix'],
            p.message
          );
        } else if (p.action === 'SSOT_LEARNING_COMMIT') {
          robotsCtrl.walkToSsotVault('agent_08_care_bowtie', 'Nạp bài học thực chiến vào Tủ SSOT');
        } else if (p.fromAgent && p.toAgent) {
          const targetId =
            p.toAgent === 'agent_07_08_chat_bowtie' ? 'agent_07_chat_closer' : p.toAgent;
          robotsCtrl.handoffDataBriefcase(p.fromAgent, targetId, p.message);
        }
      } else if (evt.type === 'demo_completed') {
        robotsCtrl.returnAllToDesks();
        setBanner('Hoàn tất mô phỏng Chu kỳ Khép kín 4 Tầng ALL1 — Toàn đội Robot tiếp tục trực 24/7!');
      } else if (evt.type === 'brand_switched' || evt.type === 'brand_created') {
        refreshFullState().catch(() => undefined);
      }
    } catch {
      // Ignore malformed frame
    }
  };
}

// ============================================================================
// 5. RENDER LOOP & RESIZE HANDLER
// ============================================================================
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  if (camTween) {
    camTween.progress = Math.min(1, camTween.progress + delta * 2.4);
    const t = 1 - Math.pow(1 - camTween.progress, 3);
    camera.position.lerpVectors(camTween.startPos, camTween.endPos, t);
    controls.target.lerpVectors(camTween.startTarget, camTween.endTarget, t);
    if (camTween.progress >= 1) camTween = null;
  }

  controls.update();
  officeArch.animateArchitecture(elapsed);
  robotsCtrl.updateRobots(delta, elapsed);
  updateProjectedLabels();
  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

refreshFullState()
  .then(() => {
    setBanner(
      `Văn Phòng Kính AI 3D sẵn sàng — Đang mở thương hiệu "${appState.snapshot.brandContext.brandName}".`
    );
    connectLiveEvents();
  })
  .catch((err) => {
    setBanner(`Lỗi tải trạng thái: ${err.message}`);
  });

animate();

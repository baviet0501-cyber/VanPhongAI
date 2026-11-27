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

const SESSION_TOKEN =
  document.querySelector('meta[name="vp-session-token"]')?.getAttribute('content') || '';

async function apiFetch(url, options = {}) {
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

function renderAllFromState() {
  if (!appState?.snapshot || appState?.needsFirstTimeSetup) {
    document.getElementById('brand-select').innerHTML =
      `<option value="">-- Chưa cài đặt doanh nghiệp --</option>`;
    document.getElementById('pack-badge').textContent = 'CHƯA CÀI ĐẶT';
    document.getElementById('inbox-badge').textContent = '0';
    document.getElementById('inbox-badge').classList.remove('has-pending');
    openOnboardingWizard(1);
    return;
  }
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

  // Update 2D Approval Queue Badge on Top HUD
  const pendingDraftsCount = (snapshot.draftQueue || []).filter(
    (d) => d.status === 'READY_FOR_BROWSER_PUBLISH' || d.status === 'APPROVED'
  ).length;
  const dqBadge = document.getElementById('draft-queue-badge');
  if (dqBadge) {
    dqBadge.textContent = String(pendingDraftsCount);
    dqBadge.classList.toggle('has-pending', pendingDraftsCount > 0);
  }

  // Owner Inbox Escalations & Autonomy Status
  const aut = snapshot.autonomy;
  const autPill = document.getElementById('autonomy-status-pill');
  const autBox = document.getElementById('autonomy-summary-box');
  if (aut && autPill && autBox) {
    const bothOff = !aut.autoPublish?.enabled && !aut.autoAds?.enabled;
    autPill.textContent = bothOff ? 'Khóa tay an toàn' : 'Tự động có trần';
    autBox.innerHTML =
      `• Tự đăng Fanpage: <strong>${aut.autoPublish?.enabled ? `BẬT (tối đa ${aut.autoPublish.maxPostsPerDay} bài/ngày)` : 'TẮT (chờ Chủ bấm duyệt)'}</strong><br/>` +
      `• Tự chạy Ads: <strong>${
        aut.autoAds?.enabled
          ? `ACTIVE — Trần ngày ${Number(aut.autoAds.dailyCapVnd || 0).toLocaleString('vi-VN')}đ / Trần tổng ${Number(aut.autoAds.totalCapVnd || 0).toLocaleString('vi-VN')}đ (tới ${escapeHtml(aut.autoAds.endDate || '')})`
          : 'PAUSED (0đ tự chi)'
      }</strong>`;
  }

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
                    <button class="btn btn-ghost btn-sm" data-esc-snooze="${escapeHtml(esc.id)}">💤 Hoãn 24h</button>
                  </div>`
                : `<small class="helper-note">Đã xử lý lúc ${escapeHtml(esc.resolvedAt || '')} ${esc.resolutionNote ? `(${escapeHtml(esc.resolutionNote)})` : ''}</small>`
            }
          </div>
        `;
      })
      .join('');
  }

  // Live Web Campaign Draft (9Router + 100% All1 Browser UI Publish)
  const draftBox = document.getElementById('live-draft-box');
  const draft = snapshot.latestWebDraft;
  if (!draft) {
    draftBox.classList.add('hidden');
    draftBox.innerHTML = '';
  } else {
    draftBox.classList.remove('hidden');
    const connBrand = snapshot.connectionsSummary?.brand;
    const boundLabel = connBrand?.targetPageUrl
      ? `${connBrand.browserProfileName || connBrand.browserProfileId} → ${connBrand.targetPageUrl}`
      : 'Chưa gắn Profile Chrome & Link Fanpage (bấm 🔌 Kết Nối trên thanh đỉnh)';

    draftBox.innerHTML = `
      <div class="section-head" style="margin-bottom:6px">
        <strong>Bản Nháp Thực Chiến [${escapeHtml(draft.cellId)}]</strong>
        <span class="tag-pill ${draft.gatePassed ? 'tag-safe' : ''}">${escapeHtml(draft.status)} · ${draft.crossReviewScore}/10</span>
      </div>
      <div class="helper-note" style="margin-bottom:5px">Kênh thao tác trình duyệt: <strong>${escapeHtml(boundLabel)}</strong></div>
      <label class="field-label">Nội dung bài đăng Fanpage</label>
      <textarea id="draft-caption-edit" rows="3">${escapeHtml(draft.postCaption)}</textarea>
      <label class="field-label" style="margin-top:5px">Bình luận đầu tiên (First-Comment gõ tự động)</label>
      <input id="draft-comment-edit" type="text" class="full-input" value="${escapeHtml(draft.firstCommentFaq)}" />
      <label class="field-label" style="margin-top:5px">Đính kèm Ảnh (<=10MB) hoặc Video Reels MP4 (<=150MB)</label>
      <input id="draft-media-files" type="file" accept="image/*,video/mp4" multiple />
      ${
        draft.postUrl
          ? `<div style="margin-top:6px">✅ <strong>Đã đăng trên cửa sổ trình duyệt:</strong> <a href="${escapeHtml(draft.postUrl)}" target="_blank">${escapeHtml(draft.postUrl)}</a></div>`
          : ''
      }
      <button id="btn-publish-browser-now" data-draft-id="${escapeHtml(draft.draftId)}" data-content-hash="${escapeHtml(draft.contentHash || '')}" class="btn btn-approve full-btn" style="margin-top:8px">
        🚀 Mở Trình Duyệt Đăng Ngay (All1 Browser — Không Dùng API)
      </button>
    `;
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
  renderApprovalDeskFromState();
  loadCompetitorsPanel().catch(() => undefined);
  loadNewsSourcesPanel().catch(() => undefined);
}

async function loadNewsSourcesPanel() {
  const noteEl = document.getElementById('news-excluded-note');
  if (!noteEl || !appState?.activeBrand) return;
  try {
    const res = await apiFetch('/api/news');
    const excluded = Array.isArray(res.excluded) ? res.excluded : [];
    const briefCount = res.latestBrief?.items?.length || 0;
    noteEl.innerHTML =
      `Bản tin ngành hôm nay (${escapeHtml(res.dateYmd || '')}): <strong>${res.due ? 'Chưa có (sẽ tìm ở lượt chạy tới)' : `Đã có (${briefCount} tin an toàn)`}</strong>` +
      (excluded.length > 0
        ? ` · Nguồn tin đã gạch: <code>${excluded.map((e) => escapeHtml(e.domain)).join(', ')}</code>`
        : '');
  } catch {
    // Ignore transient load error
  }
}

document.getElementById('btn-exclude-news')?.addEventListener('click', async () => {
  const inp = document.getElementById('news-exclude-input');
  const domain = inp?.value?.trim() || '';
  if (!domain) {
    setBanner('Vui lòng nhập tên miền nguồn tin cần gạch bỏ.');
    return;
  }
  try {
    await apiFetch('/api/news/exclude', {
      method: 'POST',
      body: JSON.stringify({ domain })
    });
    if (inp) inp.value = '';
    await loadNewsSourcesPanel();
    setBanner(`Đã gạch nguồn tin "${domain}" — subagent tin-tuc sẽ không lấy tin từ nguồn này nữa.`);
  } catch (err) {
    setBanner(`Lỗi gạch nguồn tin: ${err.message}`);
  }
});

async function loadCompetitorsPanel() {
  const box = document.getElementById('competitors-list-box');
  const pill = document.getElementById('competitors-count-pill');
  if (!box || !pill || !appState?.activeBrand) return;
  try {
    const res = await apiFetch('/api/competitors');
    const targets = Array.isArray(res.targets) ? res.targets : [];
    const excluded = Array.isArray(res.excluded) ? res.excluded : [];
    pill.textContent = `${targets.length}/5`;
    if (targets.length === 0) {
      box.innerHTML = `<div class="helper-note">Chưa có đối thủ nào. Agent <code>doi-thu</code> sẽ tự tìm 3–5 website cùng ngành ở lượt chạy tới.${
        excluded.length > 0
          ? `<br/>Đã gạch (${excluded.length}): <code>${excluded.map((e) => escapeHtml(e.domain)).join(', ')}</code>`
          : ''
      }</div>`;
      return;
    }
    box.innerHTML =
      targets
        .map(
          (t) => `
          <div class="item-card" style="padding:6px 8px">
            <div class="section-head">
              <strong>${escapeHtml(t.label)} (<code>${escapeHtml(t.domain)}</code>)</strong>
              <button type="button" class="btn btn-reject btn-xs" data-comp-exclude="${escapeHtml(t.domain)}">✕ Gạch</button>
            </div>
            <small class="helper-note"><a href="${escapeHtml(t.url)}" target="_blank">${escapeHtml(t.url)}</a> · ${escapeHtml(t.addedVia)}</small>
          </div>`
        )
        .join('') +
      (excluded.length > 0
        ? `<div class="helper-note">Đã gạch (${excluded.length}): <code>${excluded.map((e) => escapeHtml(e.domain)).join(', ')}</code></div>`
        : '');
  } catch {
    // Ignore transient load error
  }
}

document.getElementById('competitors-list-box')?.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-comp-exclude]');
  if (!btn) return;
  const domain = btn.getAttribute('data-comp-exclude');
  if (!domain) return;
  try {
    await apiFetch('/api/competitors/exclude', {
      method: 'POST',
      body: JSON.stringify({ domain })
    });
    await loadCompetitorsPanel();
    setBanner(`Đã gạch bỏ đối thủ "${domain}" — agent doi-thu sẽ không bao giờ tự thêm lại.`);
  } catch (err) {
    setBanner(`Lỗi gạch đối thủ: ${err.message}`);
  }
});

document.getElementById('btn-exclude-competitor')?.addEventListener('click', async () => {
  const inp = document.getElementById('competitor-exclude-input');
  const domain = inp?.value?.trim() || '';
  if (!domain) {
    setBanner('Vui lòng nhập tên miền đối thủ cần gạch bỏ.');
    return;
  }
  try {
    await apiFetch('/api/competitors/exclude', {
      method: 'POST',
      body: JSON.stringify({ domain })
    });
    if (inp) inp.value = '';
    await loadCompetitorsPanel();
    setBanner(`Đã gạch bỏ đối thủ "${domain}" khỏi danh sách theo dõi.`);
  } catch (err) {
    setBanner(`Lỗi gạch đối thủ: ${err.message}`);
  }
});

let currentAgentWorkspace = null;
let agentRosterData = null;
let skillCatalogData = null;

function formatSkillSourceLabel(nguon) {
  if (nguon === 'REPO') return 'Kho nội bộ dự án';
  if (nguon === 'USER') return 'Skill cá nhân (~/.claude/skills)';
  if (typeof nguon === 'string' && nguon.startsWith('PLUGIN:')) {
    return `Plugin: ${nguon.slice('PLUGIN:'.length)}`;
  }
  return String(nguon || 'Không rõ');
}

let attachedSkillsData = null;
let pendingThirdPartyAttach = null;
const ATTACHABLE_SUBAGENT_ROLES = ['doi-thu', 'tin-tuc', 'noi-dung', 'dang-bai', 'quang-cao'];

function isAttachableSubagentRole(roleId) {
  return Boolean(roleId && ATTACHABLE_SUBAGENT_ROLES.includes(roleId));
}

function getRosterEntryForRobot(robotId) {
  const list = agentRosterData?.roster || [];
  return list.find((r) => r.robotId === robotId) || null;
}

function getAttachedItemForRole(roleId, skillId) {
  if (!roleId || !attachedSkillsData?.roles?.[roleId]) return null;
  const arr = attachedSkillsData.roles[roleId];
  return arr.find((it) => it.skillId === skillId) || null;
}

function formatOwnerVietnamese(skill) {
  if (skill.chuSoHuuRoleId || skill.chuSoHuu) {
    const match = (agentRosterData?.roster || []).find(
      (r) =>
        (skill.chuSoHuuRoleId && r.roleId === skill.chuSoHuuRoleId) ||
        r.robotId === skill.chuSoHuu ||
        r.legacyAgentId === skill.chuSoHuu
    );
    if (match) return match.tenHienThi;
  }
  return 'Chưa gắn vào nhân sự nào';
}

function formatHistoryActorVi(by) {
  if (by === 'OWNER_UI') return 'Chủ (Giao diện Web)';
  if (by === 'OWNER_CLI') return 'Chủ (CLI trên máy)';
  return String(by || 'Chủ');
}

function formatHistoryActionVi(action) {
  if (action === 'ADD') return 'Gắn skill';
  if (action === 'REMOVE') return 'Gỡ skill';
  if (action === 'CONFIRM') return 'Xác nhận lại mã băm';
  return String(action || '');
}

/**
 * Pure DOM skill card builder: uses strictly textContent (NEVER innerHTML)
 * because SKILL.md / description content is untrusted input.
 */
function createSkillCardElement(skill, cardOpts = {}) {
  const targetRoleId = cardOpts.roleId || null;
  const attachedItem =
    cardOpts.attachedItem || (targetRoleId ? getAttachedItemForRole(targetRoleId, skill.id) : null);
  const hasDriftGlobal =
    Boolean(attachedItem && attachedItem.state !== 'MATCH') ||
    (!attachedItem && Array.isArray(skill.vaiCanXacNhanLai) && skill.vaiCanXacNhanLai.length > 0);
  const isAttachedValid =
    Boolean(attachedItem && attachedItem.state === 'MATCH') ||
    (!attachedItem && Boolean(skill.dangNapVaoAgentThat));

  const card = document.createElement('div');
  card.className = `skill-card ${
    hasDriftGlobal ? 'is-drift' : isAttachedValid ? 'is-loaded' : 'is-doc-only'
  }`;

  const head = document.createElement('div');
  head.className = 'skill-card-head';

  const titleEl = document.createElement('strong');
  titleEl.className = 'skill-card-title';
  titleEl.textContent = skill.ten || skill.id || 'Kỹ năng chưa đặt tên';
  head.appendChild(titleEl);

  const badgeRow = document.createElement('div');
  badgeRow.className = 'skill-badge-row';

  const statusBadge = document.createElement('span');
  if (hasDriftGlobal) {
    statusBadge.className = 'skill-badge-drift';
    statusBadge.textContent = 'Skill đã thay đổi — chờ Chủ xác nhận lại';
  } else if (isAttachedValid) {
    statusBadge.className = 'skill-badge-unverified';
    statusBadge.textContent = 'Đã gắn — chưa xác minh';
  } else {
    statusBadge.className = 'skill-badge-doc';
    statusBadge.textContent = 'Chỉ là tài liệu — agent chưa nạp';
  }
  badgeRow.appendChild(statusBadge);

  if (skill.moTaCoTheDaCu) {
    const staleBadge = document.createElement('span');
    staleBadge.className = 'skill-badge-stale';
    staleBadge.textContent = 'Mô tả có thể đã cũ';
    badgeRow.appendChild(staleBadge);
  }

  if (skill.coFilePhu || attachedItem?.hasExtraFiles) {
    const extraBadge = document.createElement('span');
    extraBadge.className = 'skill-badge-extra';
    extraBadge.textContent = 'Skill có file phụ — chỉ nạp SKILL.md';
    badgeRow.appendChild(extraBadge);
  }

  const sourceBadge = document.createElement('span');
  sourceBadge.className = 'skill-badge-source';
  sourceBadge.textContent = formatSkillSourceLabel(skill.nguon);
  badgeRow.appendChild(sourceBadge);

  head.appendChild(badgeRow);
  card.appendChild(head);

  const addTextRow = (labelText, valueText, valueClass = '') => {
    const line = document.createElement('div');
    line.className = 'skill-field-line';
    const lbl = document.createElement('span');
    lbl.className = 'skill-field-label';
    lbl.textContent = `${labelText}: `;
    const val = document.createElement('span');
    if (valueClass) val.className = valueClass;
    val.textContent = valueText;
    line.appendChild(lbl);
    line.appendChild(val);
    card.appendChild(line);
  };

  addTextRow('Làm được gì', skill.lamDuocGi || skill.moTaGoc || '(Chưa có mô tả)');
  addTextRow('Khi nào dùng', skill.khiNaoDung || 'Theo quy trình công việc tương ứng.');
  addTextRow('Nhân sự phụ trách', formatOwnerVietnamese(skill));
  addTextRow('Nguồn', formatSkillSourceLabel(skill.nguon));

  if (attachedItem?.pinnedSha256) {
    addTextRow('Mã băm sha256 đã chốt', attachedItem.pinnedSha256, 'skill-sha-mono');
  }
  if (attachedItem && attachedItem.state !== 'MATCH') {
    addTextRow(
      'Mã băm hiện tại trên đĩa',
      attachedItem.currentSha256 || '(Không tìm thấy file SKILL.md)',
      'skill-sha-mono'
    );
  }

  const toolsLine = document.createElement('div');
  toolsLine.className = 'skill-field-line';
  const toolsLbl = document.createElement('span');
  toolsLbl.className = 'skill-field-label';
  toolsLbl.textContent = 'Công cụ được phép: ';
  toolsLine.appendChild(toolsLbl);

  const toolsArr = Array.isArray(skill.toolDung) ? skill.toolDung : [];
  if (toolsArr.length === 0) {
    const noneSpan = document.createElement('span');
    noneSpan.textContent = 'Không khai báo công cụ riêng';
    toolsLine.appendChild(noneSpan);
  } else {
    const chips = document.createElement('div');
    chips.className = 'skill-chips-row';
    for (const toolName of toolsArr) {
      const pill = document.createElement('span');
      pill.className = 'skill-tool-pill';
      pill.textContent = String(toolName);
      chips.appendChild(pill);
    }
    toolsLine.appendChild(chips);
  }
  card.appendChild(toolsLine);

  const locksLine = document.createElement('div');
  locksLine.className = 'skill-field-line';
  const locksLbl = document.createElement('span');
  locksLbl.className = 'skill-field-label';
  locksLbl.textContent = 'Khóa đỏ an toàn: ';
  locksLine.appendChild(locksLbl);

  const locksArr = Array.isArray(skill.khoaDo) ? skill.khoaDo : [];
  if (locksArr.length === 0) {
    const noneSpan = document.createElement('span');
    noneSpan.textContent = 'Không có khóa đỏ riêng';
    locksLine.appendChild(noneSpan);
  } else {
    const chips = document.createElement('div');
    chips.className = 'skill-chips-row';
    for (const lockName of locksArr) {
      const pill = document.createElement('span');
      pill.className = 'skill-lock-pill';
      pill.textContent = String(lockName);
      chips.appendChild(pill);
    }
    locksLine.appendChild(chips);
  }
  card.appendChild(locksLine);

  if (isAttachableSubagentRole(targetRoleId)) {
    const actionsRow = document.createElement('div');
    actionsRow.className = 'skill-actions-row';

    if (attachedItem) {
      if (attachedItem.state !== 'MATCH' && attachedItem.currentSha256 && !skill.disableModelInvocation) {
        const confirmBtn = document.createElement('button');
        confirmBtn.type = 'button';
        confirmBtn.className = 'btn btn-approve btn-xs';
        confirmBtn.textContent = '✓ Xác nhận lại mã băm';
        if (typeof confirmBtn.addEventListener === 'function') {
          confirmBtn.addEventListener('click', () => {
            requestSkillMutation('confirm', targetRoleId, skill);
          });
        }
        actionsRow.appendChild(confirmBtn);
      }

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'btn btn-reject btn-xs';
      removeBtn.textContent = '✕ Gỡ';
      if (typeof removeBtn.addEventListener === 'function') {
        removeBtn.addEventListener('click', () => {
          requestSkillMutation('remove', targetRoleId, skill);
        });
      }
      actionsRow.appendChild(removeBtn);
    } else if (skill.disableModelInvocation) {
      const disabledNote = document.createElement('span');
      disabledNote.className = 'helper-note';
      disabledNote.textContent = 'Chặn nạp tự động (disable-model-invocation: true)';
      actionsRow.appendChild(disabledNote);
    } else {
      const maxPerRole = attachedSkillsData?.maxSkillsPerRole || 8;
      const currentCount = (attachedSkillsData?.roles?.[targetRoleId] || []).length;
      const attachBtn = document.createElement('button');
      attachBtn.type = 'button';
      attachBtn.className = 'btn btn-primary btn-xs';
      if (currentCount >= maxPerRole) {
        attachBtn.disabled = true;
        attachBtn.textContent = `Đã đủ ${maxPerRole}/${maxPerRole} skill`;
      } else {
        attachBtn.textContent =
          skill.nguon === 'REPO' ? '+ Gắn skill' : '+ Gắn skill (bên thứ ba)';
        if (typeof attachBtn.addEventListener === 'function') {
          attachBtn.addEventListener('click', () => {
            requestSkillMutation('add', targetRoleId, skill);
          });
        }
      }
      actionsRow.appendChild(attachBtn);
    }

    card.appendChild(actionsRow);
  }

  return card;
}

function getSkillsForRobot(robotId) {
  const allSkills = skillCatalogData?.skills || [];
  const rosterEntry = getRosterEntryForRobot(robotId);
  const roleId = rosterEntry?.roleId || null;
  const attachedIds = new Set(
    isAttachableSubagentRole(roleId)
      ? (attachedSkillsData?.roles?.[roleId] || []).map((it) => it.skillId)
      : []
  );

  const matched = allSkills.filter((s) => {
    if (attachedIds.has(s.id)) return true;
    if (rosterEntry) {
      if (rosterEntry.roleId && s.chuSoHuuRoleId === rosterEntry.roleId) return true;
      if (rosterEntry.legacyAgentId && s.chuSoHuu === rosterEntry.legacyAgentId) return true;
      if (s.chuSoHuu === rosterEntry.robotId) return true;
    }
    return s.chuSoHuu === robotId;
  });

  // Also include attached items whose SKILL.md was deleted from disk so Owner can still see warning & remove them
  if (isAttachableSubagentRole(roleId)) {
    for (const item of attachedSkillsData?.roles?.[roleId] || []) {
      if (!matched.some((s) => s.id === item.skillId)) {
        matched.unshift({
          id: item.skillId,
          nguon: item.nguon || 'REPO',
          ten: item.ten || item.skillId,
          moTaGoc: '',
          lamDuocGi: 'Không tìm thấy file SKILL.md trên đĩa — đã tạm ngắt không nạp.',
          khiNaoDung: 'Cần khôi phục file hoặc bấm Gỡ.',
          chuSoHuu: null,
          chuSoHuuRoleId: roleId,
          toolDung: [],
          khoaDo: [],
          dangNapVaoAgentThat: false,
          vaiCanXacNhanLai: [roleId],
          moTaCoTheDaCu: false,
          disableModelInvocation: false
        });
      }
    }
  }

  return matched;
}

function renderRobotSkillHistorySection(roleId) {
  const countEl = document.getElementById('robot-skills-history-count');
  const listEl = document.getElementById('robot-skills-history-list');
  if (!countEl || !listEl) return;

  const allHistory = attachedSkillsData?.skillHistory || [];
  const filtered = isAttachableSubagentRole(roleId)
    ? allHistory.filter((h) => h.roleId === roleId)
    : allHistory;

  countEl.textContent = String(filtered.length);
  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'helper-note';
    empty.textContent = 'Chưa có thao tác gắn hoặc gỡ skill nào được ghi nhận.';
    listEl.replaceChildren(empty);
    return;
  }

  const frag = document.createDocumentFragment();
  for (const h of filtered.slice(0, 20)) {
    const row = document.createElement('div');
    row.className = 'skill-history-row';

    const topLine = document.createElement('div');
    const actionStrong = document.createElement('strong');
    actionStrong.textContent = `${formatHistoryActionVi(h.action)} · ${h.skillId}`;
    topLine.appendChild(actionStrong);

    const metaSpan = document.createElement('div');
    metaSpan.className = 'helper-note';
    const timeStr = h.at ? new Date(h.at).toLocaleString('vi-VN') : '';
    metaSpan.textContent = `Vai: ${h.roleId} · Thực hiện bởi: ${formatHistoryActorVi(h.by)} · Lúc: ${timeStr}`;

    const shaDiv = document.createElement('div');
    shaDiv.className = 'skill-sha-mono';
    shaDiv.textContent = `sha256: ${h.sha256}`;

    row.appendChild(topLine);
    row.appendChild(metaSpan);
    row.appendChild(shaDiv);
    frag.appendChild(row);
  }
  listEl.replaceChildren(frag);
}

function renderRobotSkillsSection(robotId) {
  const bannerEl = document.getElementById('robot-skills-load-banner');
  const listEl = document.getElementById('robot-skills-list');
  const attachBtn = document.getElementById('btn-attach-skill-for-robot');
  if (!bannerEl || !listEl) return;

  const rosterEntry = getRosterEntryForRobot(robotId);
  const roleId = rosterEntry?.roleId || null;
  const canAttach = isAttachableSubagentRole(roleId);

  if (attachBtn) {
    attachBtn.classList.toggle('hidden', !canAttach);
  }

  renderRobotSkillHistorySection(roleId);

  if (!skillCatalogData) {
    bannerEl.textContent = 'Đang tải danh sách kỹ năng...';
    listEl.replaceChildren();
    return;
  }

  const matched = getSkillsForRobot(robotId);
  const attachedItems = canAttach ? attachedSkillsData?.roles?.[roleId] || [] : [];
  const maxPerRole = attachedSkillsData?.maxSkillsPerRole || 8;

  if (matched.length === 0) {
    bannerEl.textContent =
      roleId === 'reviewer'
        ? 'Giám khảo độc lập chạy trực tiếp trong code (không có tool) — không gắn skill cho vai này.'
        : canAttach
          ? `Đang gắn 0/${maxPerRole} skill. Bấm "+ Gắn skill" để chọn từ danh mục.`
          : 'Nhân sự này chưa có skill riêng trong kho nội bộ.';
    const emptyBox = document.createElement('div');
    emptyBox.className = 'subtle-box';
    emptyBox.textContent = canAttach
      ? 'Chưa gắn skill nào cho chuyên viên này.'
      : 'Chưa có skill gắn với nhân sự này.';
    listEl.replaceChildren(emptyBox);
    return;
  }

  if (canAttach) {
    const driftCount = attachedItems.filter((it) => it.state !== 'MATCH').length;
    bannerEl.textContent =
      attachedItems.length > 0
        ? `Đã gắn ${attachedItems.length}/${maxPerRole} skill cho vai ${roleId}${
            driftCount > 0 ? ` (${driftCount} skill đổi nội dung chờ Chủ xác nhận lại)` : ' (trạng thái: Đã gắn — chưa xác minh)'
          }.`
        : `Đang gắn 0/${maxPerRole} skill (bên dưới là ${matched.length} skill tài liệu thiết kế của vị trí này — bấm "+ Gắn skill" nếu muốn gắn).`;
  } else {
    bannerEl.textContent =
      roleId === 'orchestrator'
        ? `Tổng Quản CAO điều phối chính — không gắn skill subagent (${matched.length} skill tài liệu thiết kế bên dưới).`
        : `Tìm thấy ${matched.length} skill trong tài liệu thiết kế (chỉ 5 subagent chạy /vp-chay mới gắn được skill).`;
  }

  // Sort attached skills to top so Owner sees active/drift items immediately
  const attachedSet = new Set(attachedItems.map((it) => it.skillId));
  const sorted = [...matched].sort((a, b) => {
    const aAtt = attachedSet.has(a.id) ? 0 : 1;
    const bAtt = attachedSet.has(b.id) ? 0 : 1;
    return aAtt - bAtt;
  });

  const frag = document.createDocumentFragment();
  for (const sk of sorted) {
    frag.appendChild(createSkillCardElement(sk, { roleId: canAttach ? roleId : null }));
  }
  listEl.replaceChildren(frag);
}

function hideThirdPartyConfirmBox() {
  pendingThirdPartyAttach = null;
  document.getElementById('skill-thirdparty-confirm-box')?.classList.add('hidden');
}

async function executeSkillMutationApi(action, roleId, skillId) {
  try {
    await apiFetch('/api/agents/skills', {
      method: 'POST',
      body: JSON.stringify({ action, roleId, skillId })
    });
    hideThirdPartyConfirmBox();
    await refreshRosterAndSkills();
    const verb =
      action === 'add' ? 'Đã gắn' : action === 'remove' ? 'Đã gỡ' : 'Đã xác nhận lại mã băm cho';
    setBanner(`${verb} skill "${skillId}" trên vai "${roleId}" (Gắn skill không cấp thêm quyền cho agent).`);
  } catch (err) {
    setBanner(`Không thể thực hiện thao tác skill: ${err.message}`, 6500);
  }
}

function requestSkillMutation(action, roleId, skill) {
  if (!roleId || !skill?.id) return;
  if (action === 'add' && skill.nguon !== 'REPO') {
    pendingThirdPartyAttach = { roleId, skillId: skill.id };
    const modalEl = document.getElementById('skill-catalog-modal');
    if (modalEl && modalEl.classList.contains('hidden')) {
      modalEl.classList.remove('hidden');
      const roleSel = document.getElementById('skill-attach-role-select');
      if (roleSel) roleSel.value = roleId;
      renderSkillCatalogModal();
    }
    const box = document.getElementById('skill-thirdparty-confirm-box');
    const titleEl = document.getElementById('skill-thirdparty-title');
    const descEl = document.getElementById('skill-thirdparty-desc');
    if (titleEl) {
      titleEl.textContent = '⚠ Cảnh báo nguồn bên thứ ba: Chỉ gắn skill bạn tin';
    }
    if (descEl) {
      descEl.textContent =
        `Bạn sắp gắn skill "${skill.ten || skill.id}" từ nguồn ngoài kho nội bộ (${formatSkillSourceLabel(skill.nguon)}) vào vai "${roleId}". ` +
        'Chỉ gắn skill bạn tin. Gắn skill không cấp thêm quyền cho agent, nhưng nội dung hướng dẫn của skill sẽ nạp vào ngữ cảnh của agent.';
    }
    box?.classList.remove('hidden');
    return;
  }
  executeSkillMutationApi(action, roleId, skill.id);
}

function populateSkillCatalogFilters() {
  const sourceSel = document.getElementById('skill-filter-source');
  const agentSel = document.getElementById('skill-filter-agent');
  if (!sourceSel || !agentSel || !skillCatalogData) return;

  const prevSource = sourceSel.value;
  const uniqueSources = Array.from(new Set((skillCatalogData.skills || []).map((s) => s.nguon)));
  const sourceOpts = [new Option('Tất cả nguồn', '')];
  for (const src of uniqueSources) {
    sourceOpts.push(new Option(formatSkillSourceLabel(src), src));
  }
  sourceSel.replaceChildren(...sourceOpts);
  if (uniqueSources.includes(prevSource)) sourceSel.value = prevSource;

  const prevAgent = agentSel.value;
  const agentOpts = [new Option('Tất cả nhân sự', '')];
  for (const r of agentRosterData?.roster || []) {
    agentOpts.push(new Option(r.tenHienThi, r.robotId));
  }
  agentSel.replaceChildren(...agentOpts);
  if ((agentRosterData?.roster || []).some((r) => r.robotId === prevAgent)) {
    agentSel.value = prevAgent;
  }
}

function renderSkillCatalogModal() {
  const summaryEl = document.getElementById('skill-catalog-summary');
  const countEl = document.getElementById('skill-catalog-count');
  const listEl = document.getElementById('skill-catalog-list');
  const quotaEl = document.getElementById('skill-attach-role-quota');
  if (!summaryEl || !countEl || !listEl) return;

  if (!skillCatalogData) {
    summaryEl.textContent = 'Đang tải danh mục kỹ năng...';
    countEl.textContent = '';
    listEl.replaceChildren();
    return;
  }

  const targetRoleId = document.getElementById('skill-attach-role-select')?.value || '';
  const maxPerRole = attachedSkillsData?.maxSkillsPerRole || 8;
  if (quotaEl) {
    if (isAttachableSubagentRole(targetRoleId)) {
      const used = (attachedSkillsData?.roles?.[targetRoleId] || []).length;
      quotaEl.textContent = `Đang gắn: ${used}/${maxPerRole} skill.`;
    } else {
      quotaEl.textContent = 'Chọn 1 subagent ở trên để hiện nút Gắn / Gỡ trên từng thẻ.';
    }
  }

  const disc = skillCatalogData.pluginDiscovery || {};
  const pluginNote = disc.note || 'Chưa thấy plugin nào đã cài trên máy.';
  summaryEl.textContent =
    `Kho nội bộ: ${skillCatalogData.repoCount} skill · Skill cá nhân: ${skillCatalogData.userCount} skill · ` +
    `Plugin: ${skillCatalogData.pluginCount} skill (${pluginNote}) · ` +
    `Đã gắn hợp lệ (chưa xác minh): ${skillCatalogData.loadedIntoRealAgentCount}/${skillCatalogData.totalCount}.`;

  const sourceVal = document.getElementById('skill-filter-source')?.value || '';
  const agentVal = document.getElementById('skill-filter-agent')?.value || '';
  const loadedVal = document.getElementById('skill-filter-loaded')?.value || '';
  const searchVal = (document.getElementById('skill-filter-search')?.value || '').trim().toLowerCase();

  const rosterEntry = agentVal ? getRosterEntryForRobot(agentVal) : null;

  const filtered = (skillCatalogData.skills || []).filter((s) => {
    if (sourceVal && s.nguon !== sourceVal) return false;
    if (agentVal) {
      const matchesRole =
        rosterEntry?.roleId &&
        (s.chuSoHuuRoleId === rosterEntry.roleId ||
          (Array.isArray(s.ganVaoCacVai) && s.ganVaoCacVai.includes(rosterEntry.roleId)));
      const matchesLegacy = rosterEntry?.legacyAgentId && s.chuSoHuu === rosterEntry.legacyAgentId;
      const matchesId = s.chuSoHuu === agentVal;
      if (!matchesRole && !matchesLegacy && !matchesId) return false;
    }
    if (loadedVal === 'true' && !s.dangNapVaoAgentThat) return false;
    if (loadedVal === 'false' && s.dangNapVaoAgentThat) return false;
    if (searchVal) {
      const haystack = `${s.ten} ${s.lamDuocGi} ${s.moTaGoc} ${s.khiNaoDung}`.toLowerCase();
      if (!haystack.includes(searchVal)) return false;
    }
    return true;
  });

  countEl.textContent = `Đang hiển thị ${filtered.length}/${skillCatalogData.totalCount} skill.`;

  if (filtered.length === 0) {
    const emptyBox = document.createElement('div');
    emptyBox.className = 'subtle-box';
    emptyBox.textContent = 'Không có skill nào khớp bộ lọc hiện tại.';
    listEl.replaceChildren(emptyBox);
    return;
  }

  const frag = document.createDocumentFragment();
  for (const sk of filtered) {
    frag.appendChild(
      createSkillCardElement(sk, {
        roleId: isAttachableSubagentRole(targetRoleId) ? targetRoleId : null
      })
    );
  }
  listEl.replaceChildren(frag);
}

async function openSkillCatalogModal(preselectRobotId = '', attachRoleId = '') {
  const modalEl = document.getElementById('skill-catalog-modal');
  if (!modalEl) return;
  hideThirdPartyConfirmBox();
  modalEl.classList.remove('hidden');
  if (!agentRosterData || !skillCatalogData || !attachedSkillsData) {
    await refreshRosterAndSkills();
  }
  populateSkillCatalogFilters();
  const agentSel = document.getElementById('skill-filter-agent');
  if (agentSel) {
    agentSel.value = preselectRobotId || '';
  }
  const roleSel = document.getElementById('skill-attach-role-select');
  if (roleSel) {
    if (isAttachableSubagentRole(attachRoleId)) {
      roleSel.value = attachRoleId;
    } else if (preselectRobotId) {
      const rEntry = getRosterEntryForRobot(preselectRobotId);
      roleSel.value = isAttachableSubagentRole(rEntry?.roleId) ? rEntry.roleId : '';
    }
  }
  renderSkillCatalogModal();
}

async function refreshRosterAndSkills() {
  const [rosterRes, catalogRes, attachedRes] = await Promise.all([
    apiFetch('/api/agents/roster'),
    apiFetch('/api/skills/catalog'),
    apiFetch('/api/agents/skills')
  ]);
  agentRosterData = rosterRes;
  skillCatalogData = catalogRes;
  attachedSkillsData = attachedRes;
  populateSkillCatalogFilters();
  renderRobotSkillsSection(selectedRobotId);
  if (!document.getElementById('skill-catalog-modal')?.classList.contains('hidden')) {
    renderSkillCatalogModal();
  }
}

async function loadSelectedAgentWorkspace() {
  const rosterEntry = getRosterEntryForRobot(selectedRobotId);
  const noteEl = document.getElementById('robot-legacy-workspace-note');
  const hasLegacy = rosterEntry
    ? rosterEntry.hasLegacyWorkspace
    : selectedRobotId !== 'agent_tin_tuc' && selectedRobotId !== 'reviewer';

  if (!hasLegacy) {
    currentAgentWorkspace = null;
    if (noteEl) {
      noteEl.textContent =
        'Nhân sự này chạy trực tiếp trong chuỗi /vp-chay qua Claude Code, không dùng bảng giao việc 9Router cũ.';
      noteEl.classList.remove('hidden');
    }
    const runsList = document.getElementById('agent-runs-list');
    if (runsList) {
      const box = document.createElement('div');
      box.className = 'helper-note';
      box.textContent = 'Nhân sự này chạy theo phiên /vp-chay.';
      runsList.replaceChildren(box);
    }
    return;
  }

  if (noteEl) noteEl.classList.add('hidden');
  if (!appState?.activeBrand) return;
  try {
    const res = await apiFetch(
      `/api/agents/workspace?agentId=${encodeURIComponent(selectedRobotId)}`
    );
    currentAgentWorkspace = res.workspace;
    renderAgentWorkspacePanels();
  } catch {
    // Ignore if brand switching
  }
}

function renderAgentWorkspacePanels() {
  const ws = currentAgentWorkspace;
  if (!ws) return;

  // Sub-panel 1: Run history
  const runsList = document.getElementById('agent-runs-list');
  if (!ws.recentRuns || ws.recentRuns.length === 0) {
    runsList.innerHTML = `<div class="helper-note">Chưa có phiên chạy nào cho Agent này.</div>`;
  } else {
    runsList.innerHTML = ws.recentRuns
      .slice(0, 5)
      .map((r) => {
        const modeBadge =
          r.dataMode === 'DEMO'
            ? `<span class="badge-demo-warning">DỮ LIỆU MẪU</span>`
            : `<span class="badge-real-mode">REAL</span>`;
        return `
        <div class="item-card ${r.status === 'SUCCESS' ? 'approved' : 'pending'}">
          <div class="section-head">
            <strong>${escapeHtml(r.trigger)} · ${escapeHtml(r.status)} ${modeBadge}</strong>
            <small>${new Date(r.finishedAt).toLocaleTimeString('vi-VN')}</small>
          </div>
          <div>${escapeHtml(r.summary)}</div>
          <small class="helper-note">${(r.stepsCompleted || []).map(escapeHtml).join(' → ')}</small>
        </div>
      `;
      })
      .join('');
  }

  // Sub-panel 2: Pending Playbook Diff Proposals + Intake Quiz + Playbook Viewer
  document.getElementById('agent-pb-hist-count').textContent = String(
    ws.playbookHistoryCount || 0
  );
  document.getElementById('agent-playbook-viewer').value = ws.playbookMarkdown || '';

  const propBox = document.getElementById('agent-proposals-box');
  if (!ws.pendingProposals || ws.pendingProposals.length === 0) {
    propBox.innerHTML = '';
  } else {
    propBox.innerHTML = ws.pendingProposals
      .map(
        (p) => `
        <div class="item-card pending" style="margin-bottom:6px">
          <div class="section-head">
            <strong>Đề xuất bổ sung quy tắc vào Playbook</strong>
            <span class="tag-pill">Chờ Chủ duyệt</span>
          </div>
          <div><code>+ ${escapeHtml(p.proposedRuleLine)}</code></div>
          <div class="inline-row">
            <button type="button" class="btn btn-approve btn-xs" data-pb-resolve="ACCEPT" data-pb-id="${escapeHtml(p.proposalId)}">✓ Chấp nhận &amp; Sao lưu .history</button>
            <button type="button" class="btn btn-reject btn-xs" data-pb-resolve="REJECT" data-pb-id="${escapeHtml(p.proposalId)}">✕ Bỏ qua</button>
          </div>
        </div>
      `
      )
      .join('');
  }

  const intakeBox = document.getElementById('agent-intake-box');
  const qs = ws.spec?.intakeQuestions || [];
  if (qs.length === 0) {
    intakeBox.innerHTML = '';
  } else {
    intakeBox.innerHTML =
      `<strong>Câu hỏi định hình ban đầu cho Agent:</strong>` +
      qs
        .map(
          (q) => `
          <div style="margin-top:5px">
            <label class="field-label">${escapeHtml(q.question)}</label>
            <select class="full-input agent-intake-sel" data-qid="${escapeHtml(q.id)}">
              ${q.options
                .map(
                  (opt) =>
                    `<option value="${escapeHtml(opt)}" ${(ws.intakeAnswers?.[q.id] || q.defaultAnswer) === opt ? 'selected' : ''}>${escapeHtml(opt)}</option>`
                )
                .join('')}
            </select>
          </div>
        `
        )
        .join('') +
      `<button id="btn-save-agent-intake" type="button" class="btn btn-outline btn-xs full-btn" style="margin-top:6px">✓ Cập nhật thiết lập vào Playbook</button>`;
  }

  // Sub-panel 3: Outputs & Step-0 Dedupe Tracker
  const outText = ws.latestOutputMarkdown || '';
  document.getElementById('agent-output-viewer').value = outText;
  const demoBadgeEl = document.getElementById('agent-output-demo-badge');
  if (demoBadgeEl) {
    const isDemoOut =
      ws.latestOutputDataMode === 'DEMO' || outText.includes('DỮ LIỆU MẪU');
    demoBadgeEl.classList.toggle('hidden', !isDemoOut);
  }
  const trackerList = document.getElementById('agent-tracker-list');
  if (!ws.dedupeTrackerRows || ws.dedupeTrackerRows.length === 0) {
    trackerList.innerHTML = `<div class="helper-note">Bảng tracker.csv đang trống (0 mục đã xử lý).</div>`;
  } else {
    trackerList.innerHTML = ws.dedupeTrackerRows
      .slice(0, 8)
      .map(
        (row) => `
        <div class="item-card">
          <div class="section-head">
            <strong>${escapeHtml(row.key)}</strong>
            <span class="tag-pill">${escapeHtml(row.category)}</span>
          </div>
          <div>${escapeHtml(row.findingSummary)}</div>
          <small class="helper-note">${escapeHtml(row.recordedAt)} · ${escapeHtml(row.draftStatus)}</small>
        </div>
      `
      )
      .join('');
  }

  // Sub-panel 4: Connected Account & Schedule
  document.getElementById('agent-conn-kind').innerHTML =
    `<strong>Tài khoản &amp; Công cụ kết nối riêng:</strong><br/><code>${escapeHtml(ws.spec?.connectedAccountKind || '')}</code>`;
  document.getElementById('agent-sched-enabled').checked = Boolean(ws.schedule?.enabled);
  document.getElementById('agent-sched-mode').value = ws.schedule?.mode || 'MANUAL_ONLY';
  document.getElementById('agent-sched-time').value = ws.schedule?.dailyTimeHHMM || '08:00';
  document.getElementById('agent-sched-interval').value = String(ws.schedule?.intervalMinutes || 60);
  document.getElementById('agent-sched-catchup').checked = Boolean(ws.schedule?.catchUpOnBoot);
  const confirmParEl = document.getElementById('agent-sched-confirm-parallel');
  if (confirmParEl) confirmParEl.checked = false;
  syncAgentScheduleParallelWarning();
  document.getElementById('agent-sched-meta').textContent =
    `Lần chạy gần nhất: ${ws.schedule?.lastRunAt ? new Date(ws.schedule.lastRunAt).toLocaleString('vi-VN') : 'Chưa chạy'} · Lần tới: ${ws.schedule?.nextRunAt ? new Date(ws.schedule.nextRunAt).toLocaleString('vi-VN') : 'Chạy tay'}`;
}

function syncAgentScheduleParallelWarning() {
  const warnBox = document.getElementById('agent-sched-claude-warning');
  if (!warnBox) return;
  const isClaudeMode = (appState?.llmProvider || 'CLAUDE_CODE') === 'CLAUDE_CODE';
  const enabledChecked = Boolean(document.getElementById('agent-sched-enabled')?.checked);
  const modeVal = document.getElementById('agent-sched-mode')?.value || 'MANUAL_ONLY';
  warnBox.classList.toggle('hidden', !(isClaudeMode && enabledChecked && modeVal !== 'MANUAL_ONLY'));
}
document.getElementById('agent-sched-enabled')?.addEventListener('change', syncAgentScheduleParallelWarning);
document.getElementById('agent-sched-mode')?.addEventListener('change', syncAgentScheduleParallelWarning);

function renderRobotInspector() {
  const picker = document.getElementById('robot-picker');
  if (!picker.options.length) {
    const opts = OFFICE_ROSTER.map((r) => {
      const rosterEntry = getRosterEntryForRobot(r.id);
      return new Option(rosterEntry?.tenHienThi || r.shortName || r.fullName, r.id);
    });
    picker.replaceChildren(...opts);
  }
  picker.value = selectedRobotId;

  const bot = robotsCtrl.robots.get(selectedRobotId);
  const card = document.getElementById('robot-detail-card');
  if (!bot || !card) return;

  const rosterEntry = getRosterEntryForRobot(selectedRobotId);
  const displayName = rosterEntry?.tenHienThi || bot.spec.shortName || bot.spec.fullName;
  const statusLabel = rosterEntry?.trangThaiLabel || bot.spec.tierLabel;
  const jobDesc = rosterEntry?.moTaViec || bot.spec.roleDesc;

  const head = document.createElement('div');
  head.className = 'section-head';
  head.style.marginBottom = '4px';

  const titleStrong = document.createElement('strong');
  titleStrong.style.fontSize = '13px';
  titleStrong.textContent = displayName;
  head.appendChild(titleStrong);

  const badgeSpan = document.createElement('span');
  badgeSpan.className = 'tag-pill';
  badgeSpan.textContent = statusLabel;
  head.appendChild(badgeSpan);

  const metaLine = document.createElement('div');
  metaLine.className = 'helper-note';
  metaLine.style.marginBottom = '4px';
  metaLine.textContent = `${bot.spec.tierLabel} · Trạng thái hiện tại: ${bot.statusBubble}`;

  const descDiv = document.createElement('div');
  descDiv.textContent = jobDesc;

  card.replaceChildren(head, metaLine, descDiv);

  renderRobotSkillsSection(selectedRobotId);
  loadSelectedAgentWorkspace();
}

function renderApprovalDeskFromState() {
  const snap = appState?.snapshot;
  if (!snap) return;

  const ladder = snap.trustLadder || {
    consecutiveCleanApprovals: 0,
    trustThreshold: 10,
    autoPublishUnlocked: false,
    totalApprovedClean: 0,
    totalEdited: 0,
    totalRejected: 0
  };
  const roi = snap.weeklyValueReport;
  document.getElementById('trust-ladder-banner').innerHTML =
    `<strong>Thang Tin Cậy (Trust Ladder):</strong> <code>${ladder.consecutiveCleanApprovals}/${ladder.trustThreshold}</code> bài duyệt thẳng không sửa · ` +
    `<span class="tag-pill ${ladder.autoPublishUnlocked ? 'tag-safe' : ''}">${ladder.autoPublishUnlocked ? 'Đã mở khóa Auto-Publish' : 'Đang khóa an toàn Draft-First'}</span>` +
    (roi
      ? `<br/><small class="helper-note">Giá trị tuần: Tiết kiệm ~<strong>${roi.estimatedHoursSaved}h</strong> · Duyệt thẳng <strong>${roi.cleanZeroEditApprovalRatePct}%</strong> · Chặn <strong>${roi.losingAdsStoppedCount}</strong> mẫu Ads lỗ</small>`
      : '');

  const queueList = document.getElementById('draft-queue-list');
  const drafts = snap.draftQueue || [];
  if (drafts.length === 0) {
    queueList.innerHTML = `<div class="subtle-box">Hàng chờ bản nháp đang trống. Bấm vào Agent 03 (Content Strategist) hoặc ô Giao Việc CAO để tạo bản nháp mới.</div>`;
  } else {
    queueList.innerHTML = drafts
      .slice(0, 12)
      .map((d) => {
        const wasEdited = d.originalCaption && d.originalCaption !== d.postCaption;
        const flagsHtml =
          Array.isArray(d.factCheckFlags) && d.factCheckFlags.length > 0
            ? `<div class="helper-note" style="color:#dc2626">⚠ <strong>Fact-Check:</strong> ${d.factCheckFlags.map(escapeHtml).join(' | ')}</div>`
            : '';
        return `
          <div class="item-card ${d.status === 'PUBLISHED_ON_BROWSER' || d.status === 'APPROVED' ? 'approved' : 'pending'}">
            <div class="section-head">
              <strong>[${escapeHtml(d.cellId)}] <code>${escapeHtml(d.draftId)}</code> (${escapeHtml(d.agentId || 'agent_03')})</strong>
              <span class="tag-pill">${escapeHtml(d.status)} · ${d.crossReviewScore}/10</span>
            </div>
            ${flagsHtml}
            ${
              wasEdited
                ? `<div class="helper-note"><strong>Bản gốc trước khi sửa:</strong> ${escapeHtml(d.originalCaption)}</div>`
                : ''
            }
            <textarea class="dq-caption-edit" data-draft-id="${escapeHtml(d.draftId)}" rows="2">${escapeHtml(d.postCaption)}</textarea>
            <input type="text" class="full-input dq-comment-edit" data-draft-id="${escapeHtml(d.draftId)}" value="${escapeHtml(d.firstCommentFaq)}" />
            ${
              d.zaloOaBroadcast
                ? `<div class="helper-note"><strong>Tin Zalo OA đi kèm:</strong> ${escapeHtml(d.zaloOaBroadcast)}</div>`
                : ''
            }
            ${
              d.postUrl
                ? `<div>✅ Đã đăng trình duyệt: <a href="${escapeHtml(d.postUrl)}" target="_blank">${escapeHtml(d.postUrl)}</a></div>`
                : d.status === 'PUBLISHING_UNCONFIRMED' || d.status === 'PUBLISHED_UNCONFIRMED'
                  ? `<div class="helper-note" style="color:#d97706;margin-top:4px">⚠ Trạng thái <code>${escapeHtml(d.status)}</code> (runId: <code>${escapeHtml(d.lastPublishRunId || 'n/a')}</code>) — Đã khóa chống đăng trùng. Hãy kiểm tra Fanpage rồi chọn:</div>
                     <div class="inline-row" style="flex-wrap:wrap;margin-top:4px">
                       ${d.lastPublishRunId ? `<button type="button" class="btn btn-primary btn-xs" data-dq-recheck="${escapeHtml(d.draftId)}">🔄 Kiểm tra lại</button>` : ''}
                       <button type="button" class="btn btn-outline btn-xs" data-dq-mark-unpub="${escapeHtml(d.draftId)}">🔓 Đánh dấu chưa đăng</button>
                     </div>`
                  : `<div class="inline-row" style="flex-wrap:wrap;margin-top:4px">
                      <button type="button" class="btn btn-approve btn-xs" data-dq-action="APPROVE" data-draft-id="${escapeHtml(d.draftId)}">✓ Duyệt Thẳng (+1 Trust)</button>
                      <button type="button" class="btn btn-outline btn-xs" data-dq-action="EDIT_AND_APPROVE" data-draft-id="${escapeHtml(d.draftId)}">✎ Lưu Sửa &amp; Duyệt</button>
                      <button type="button" class="btn btn-reject btn-xs" data-dq-action="REJECT" data-draft-id="${escapeHtml(d.draftId)}">✕ Từ Chối + Lý Do</button>
                      <button type="button" class="btn btn-primary btn-xs" data-dq-publish="${escapeHtml(d.draftId)}" data-content-hash="${escapeHtml(d.contentHash || '')}">🚀 Mở Chrome Đăng</button>
                    </div>`
            }
          </div>
        `;
      })
      .join('');
  }

  const triageList = document.getElementById('triage-4labels-list');
  const triaged = snap.triagedInboxItems || [];
  if (triaged.length === 0) {
    triageList.innerHTML = `<div class="subtle-box">Chưa có tin nhắn phân loại 4 nhãn. Mở Agent 07 (Hộp Thư 4 Nhãn) hoặc Agent 08 (CSKH 24/7) bấm Chạy để thử nghiệm.</div>`;
  } else {
    triageList.innerHTML = triaged
      .slice(0, 10)
      .map(
        (t) => `
        <div class="item-card ${t.needsHuman ? 'pending' : 'approved'}">
          <div class="section-head">
            <strong>${escapeHtml(t.sender)}</strong>
            <span class="tag-pill">${escapeHtml(t.bucket)}${t.needsHuman ? ' · 🚩 NEEDS_HUMAN' : ''}</span>
          </div>
          <div>"${escapeHtml(t.originalText)}"</div>
          ${t.draftReply ? `<div class="subtle-box"><strong>Nháp phản hồi:</strong> ${escapeHtml(t.draftReply)}</div>` : ''}
          <small class="helper-note">${escapeHtml(t.reason)}</small>
        </div>
      `
      )
      .join('');
  }

  // 3. Shared Memory Review Queue (Proposals, Open Questions, Conflicts & Blocked with "Vẫn học")
  const memListEl = document.getElementById('memory-review-queue-list');
  if (memListEl) {
    const mq = snap.memoryQueue || {
      pendingProposals: [],
      openQuestions: [],
      conflicts: [],
      blocked: [],
      recentLearnCommits: []
    };
    const items = [
      ...(mq.conflicts || []).map((x) => ({ ...x, _badge: 'MÂU THUẪN · CHỜ PHIẾU CHỐT', _isBlocked: false })),
      ...(mq.openQuestions || []).map((x) => ({ ...x, _badge: 'CÂU HỎI MỞ (INFERRED)', _isBlocked: false })),
      ...(mq.pendingProposals || []).map((x) => ({ ...x, _badge: 'CHỜ CHỦ DUYỆT', _isBlocked: false })),
      ...(mq.blocked || []).map((x) => ({ ...x, _badge: 'ĐÃ CHẶN (BLOCKED)', _isBlocked: true }))
    ];
    if (items.length === 0) {
      const lastCommit = mq.recentLearnCommits?.[0];
      memListEl.innerHTML = `<div class="subtle-box">Bộ nhớ chờ duyệt đang sạch.${
        lastCommit
          ? ` Lần học gần nhất: <code>${escapeHtml(lastCommit.subject)}</code> (${escapeHtml(lastCommit.hash.slice(0, 7))}).`
          : ''
      }</div>`;
    } else {
      memListEl.innerHTML = items
        .slice(0, 15)
        .map((item) => {
          const itemId = item.conflictId || item.questionId || item.proposalId;
          const conflictDetail = item.conflictingFact
            ? `<div class="helper-note"><strong>Bản đang có (${escapeHtml(item.conflictingFact.source)}):</strong> ${escapeHtml(item.conflictingFact.body)}<br/><strong>Bản đề xuất (${escapeHtml(item.source)}${item.effectiveFrom ? `, hiệu lực ${escapeHtml(item.effectiveFrom)}` : ''}):</strong> ${escapeHtml(item.body)}</div>`
            : item._isBlocked
              ? `<div>${escapeHtml(item.body)}</div><div class="helper-note" style="color:#b45309">⚠ ${escapeHtml(item.blockReason || 'Bị chặn bởi bộ lọc bộ nhớ')}</div>`
              : `<div>${escapeHtml(item.body)}</div>`;
          const primaryBtn = item._isBlocked
            ? `<button type="button" class="btn btn-outline btn-xs" data-mem-action="force-learn" data-mem-id="${escapeHtml(itemId)}">✓ Vẫn học</button>`
            : `<button type="button" class="btn btn-approve btn-xs" data-mem-action="approve" data-mem-id="${escapeHtml(itemId)}">✓ Duyệt</button>`;
          return `
            <div class="item-card pending">
              <div class="section-head">
                <strong>${escapeHtml(item.title)}</strong>
                <span class="tag-pill">${escapeHtml(item._badge)}</span>
              </div>
              ${conflictDetail}
              <div class="inline-row" style="margin-top:4px">
                ${primaryBtn}
                <button type="button" class="btn btn-reject btn-xs" data-mem-action="reject" data-mem-id="${escapeHtml(itemId)}">✕ Bác (Chặn học lại)</button>
              </div>
            </div>
          `;
        })
        .join('');
    }
  }
}

function appendEventLog(evt) {
  const log = document.getElementById('live-events-log');
  const card = document.createElement('div');
  card.className = 'item-card';
  const msg =
    evt.payload?.message ||
    (evt.type === 'agent_activity' && evt.payload?.label
      ? `${evt.payload.phase === 'start' ? '▶' : evt.payload.ok === false ? '✖' : '✔'} [${evt.payload.roleId || evt.payload.agentId || 'cao'}] ${evt.payload.label}`
      : '') ||
    (evt.type === 'vp_chay_run'
      ? `/vp-chay ${evt.payload?.phase ?? ''}${evt.payload?.exitCode !== undefined ? ` · mã thoát ${evt.payload.exitCode}` : ''}`
      : '') ||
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
    document.getElementById('connections-modal').classList.add('hidden');
    document.getElementById('approval-desk-modal').classList.add('hidden');
    document.getElementById('skill-catalog-modal')?.classList.add('hidden');
    setDrawerOpen(false);
  }
});

// A1 + A2: Skill Catalog & Subagent Skill Attachment Modal listeners
document.getElementById('btn-open-skill-catalog')?.addEventListener('click', () => {
  openSkillCatalogModal('', '').catch((err) => setBanner(`Lỗi tải danh mục skill: ${err.message}`));
});
document.getElementById('btn-open-skill-catalog-from-robot')?.addEventListener('click', () => {
  const rEntry = getRosterEntryForRobot(selectedRobotId);
  openSkillCatalogModal(selectedRobotId, rEntry?.roleId || '').catch((err) =>
    setBanner(`Lỗi tải danh mục skill: ${err.message}`)
  );
});
document.getElementById('btn-attach-skill-for-robot')?.addEventListener('click', () => {
  const rEntry = getRosterEntryForRobot(selectedRobotId);
  // Open catalog with target subagent role selected and source filter open to all skills (including USER/PLUGIN)
  openSkillCatalogModal('', rEntry?.roleId || '').catch((err) =>
    setBanner(`Lỗi tải danh mục skill: ${err.message}`)
  );
});
document.getElementById('btn-close-skill-catalog')?.addEventListener('click', () => {
  hideThirdPartyConfirmBox();
  document.getElementById('skill-catalog-modal')?.classList.add('hidden');
});
document.getElementById('skill-attach-role-select')?.addEventListener('change', () => {
  hideThirdPartyConfirmBox();
  renderSkillCatalogModal();
});
document.getElementById('btn-confirm-thirdparty-attach')?.addEventListener('click', () => {
  if (!pendingThirdPartyAttach) return;
  const { roleId, skillId } = pendingThirdPartyAttach;
  executeSkillMutationApi('add', roleId, skillId);
});
document.getElementById('btn-cancel-thirdparty-attach')?.addEventListener('click', () => {
  hideThirdPartyConfirmBox();
});
['skill-filter-source', 'skill-filter-agent', 'skill-filter-loaded'].forEach((id) => {
  document.getElementById(id)?.addEventListener('change', renderSkillCatalogModal);
});
document.getElementById('skill-filter-search')?.addEventListener('input', renderSkillCatalogModal);

// 4-Panel Per-Agent Subtabs & Controls
document.querySelectorAll('.agent-sub-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const key = btn.dataset.asub;
    document.querySelectorAll('.agent-sub-btn').forEach((b) =>
      b.classList.toggle('active', b.dataset.asub === key)
    );
    ['run', 'playbook', 'output', 'schedule'].forEach((paneKey) => {
      document
        .getElementById(`agent-sub-${paneKey}`)
        .classList.toggle('hidden', paneKey !== key);
    });
  });
});

document.getElementById('btn-run-specialist').addEventListener('click', async () => {
  const promptOrUrl = document.getElementById('agent-task-input').value.trim();
  const dataMode = document.getElementById('agent-data-mode')?.value === 'DEMO' ? 'DEMO' : 'REAL';
  setBanner(`Đang chạy tác vụ chuyên trách của ${selectedRobotId} (chế độ ${dataMode})...`, 10000);
  robotsCtrl.handoffDataBriefcase('cao', selectedRobotId, promptOrUrl || `Thực thi nhiệm vụ (${dataMode})`);
  try {
    const res = await apiFetch('/api/agents/run', {
      method: 'POST',
      body: JSON.stringify({ agentId: selectedRobotId, dataMode, promptOrUrl })
    });
    document.getElementById('agent-task-input').value = '';
    appState.snapshot = res.snapshot;
    currentAgentWorkspace = res.workspace;
    renderAllFromState();
    renderAgentWorkspacePanels();
    if (res.runEntry.status === 'NO_INPUT') {
      document.querySelector('.agent-sub-btn[data-asub="output"]')?.click();
      setBanner(`⚠ ${res.runEntry.summary} (Xem hướng dẫn ở ngăn 3. Đầu Ra)`, 7000);
    } else {
      setBanner(`${dataMode === 'DEMO' ? '🟡 [DỮ LIỆU MẪU]' : '✅'} ${res.runEntry.summary}`);
    }
  } catch (err) {
    setBanner(`Lỗi chạy Agent: ${err.message}`, 7000);
  }
});

document.getElementById('btn-propose-playbook').addEventListener('click', async () => {
  const fbInput = document.getElementById('agent-feedback-input');
  const feedbackText = fbInput.value.trim();
  if (!feedbackText) return;
  const res = await apiFetch('/api/agents/playbook/propose', {
    method: 'POST',
    body: JSON.stringify({ agentId: selectedRobotId, feedbackText })
  });
  fbInput.value = '';
  currentAgentWorkspace = res.workspace;
  renderAgentWorkspacePanels();
  document.querySelector('.agent-sub-btn[data-asub="playbook"]').click();
  setBanner('Đã tạo bản đề xuất sửa Playbook! Hãy kiểm tra và bấm ✓ Chấp nhận ở ngăn 2. Playbook.');
});

document.getElementById('agent-proposals-box').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-pb-resolve]');
  if (!btn) return;
  const res = await apiFetch('/api/agents/playbook/resolve', {
    method: 'POST',
    body: JSON.stringify({
      agentId: selectedRobotId,
      proposalId: btn.dataset.pbId,
      decision: btn.dataset.pbResolve
    })
  });
  currentAgentWorkspace = res.workspace;
  renderAgentWorkspacePanels();
  setBanner(
    btn.dataset.pbResolve === 'ACCEPT'
      ? 'Đã sao lưu bản cũ vào .history/ và cập nhật Playbook mới cho Agent!'
      : 'Đã bỏ qua đề xuất sửa Playbook.'
  );
});

document.getElementById('agent-intake-box').addEventListener('click', async (e) => {
  const btn = e.target.closest('#btn-save-agent-intake');
  if (!btn) return;
  const answers = {};
  document.querySelectorAll('.agent-intake-sel').forEach((sel) => {
    answers[sel.dataset.qid] = sel.value;
  });
  const res = await apiFetch('/api/agents/intake', {
    method: 'POST',
    body: JSON.stringify({ agentId: selectedRobotId, answers })
  });
  currentAgentWorkspace = res.workspace;
  renderAgentWorkspacePanels();
  setBanner('Đã cập nhật câu trả lời định hình vào Playbook của Agent!');
});

document.getElementById('btn-save-agent-schedule').addEventListener('click', async () => {
  const enabled = document.getElementById('agent-sched-enabled').checked;
  const mode = document.getElementById('agent-sched-mode').value;
  const isClaudeMode = (appState?.llmProvider || 'CLAUDE_CODE') === 'CLAUDE_CODE';
  const wasPreviouslyInactive =
    !currentAgentWorkspace?.schedule?.enabled ||
    currentAgentWorkspace?.schedule?.mode === 'MANUAL_ONLY';

  let confirmParallelClaudeSchedule = false;
  if (isClaudeMode && enabled && mode !== 'MANUAL_ONLY' && wasPreviouslyInactive) {
    syncAgentScheduleParallelWarning();
    const confirmCheckbox = document.getElementById('agent-sched-confirm-parallel');
    if (!confirmCheckbox?.checked) {
      setBanner(
        '⚠ Đang dùng Claude Code: Vui lòng tích ô "Xác nhận lần 2" trong khung cảnh báo đỏ trước khi bật lịch agent cũ chạy song song với /vp-chay!'
      );
      return;
    }
    confirmParallelClaudeSchedule = true;
  }

  const res = await apiFetch('/api/agents/schedule', {
    method: 'POST',
    body: JSON.stringify({
      agentId: selectedRobotId,
      enabled,
      mode,
      dailyTimeHHMM: document.getElementById('agent-sched-time').value.trim(),
      intervalMinutes: Number(document.getElementById('agent-sched-interval').value || 60),
      catchUpOnBoot: document.getElementById('agent-sched-catchup').checked,
      confirmParallelClaudeSchedule
    })
  });
  currentAgentWorkspace = res.workspace;
  renderAgentWorkspacePanels();
  setBanner(`Đã lưu lịch chạy độc lập cho ${selectedRobotId}!`);
});

// 2D Daily Approval Desk Modal Handlers
const approvalModal = document.getElementById('approval-desk-modal');
document.getElementById('btn-open-approval-desk').addEventListener('click', () => {
  renderApprovalDeskFromState();
  approvalModal.classList.remove('hidden');
});
document.getElementById('btn-close-approval-desk').addEventListener('click', () => {
  approvalModal.classList.add('hidden');
});
document.getElementById('btn-toggle-voice-form').addEventListener('click', () => {
  document.getElementById('voice-sample-form').classList.toggle('hidden');
});
document.getElementById('btn-save-voice-sample').addEventListener('click', async () => {
  const content = document.getElementById('voice-sample-content').value.trim();
  if (!content) return;
  const res = await apiFetch('/api/voice/samples', {
    method: 'POST',
    body: JSON.stringify({ title: 'mau-bai-chu-shop', content })
  });
  document.getElementById('voice-sample-content').value = '';
  document.getElementById('voice-sample-form').classList.add('hidden');
  appState.snapshot = res.snapshot;
  renderAllFromState();
  setBanner(
    `Đã đúc Hồ sơ Giọng văn thật từ ${res.voiceProfile.sampleCount} mẫu (Xưng hô: ${res.voiceProfile.detectedPronouns})!`
  );
});

document.getElementById('btn-run-selftest').addEventListener('click', async () => {
  const box = document.getElementById('selftest-result-box');
  box.classList.remove('hidden');
  box.innerHTML = 'Đang chạy thử 6 bẫy kiểm định an toàn trong hộp cát cô lập (0 bài đăng thật, 0đ chi tiêu)...';
  const report = await apiFetch('/api/system/selftest', { method: 'POST', body: '{}' });
  box.innerHTML =
    `<strong>Kết quả Kiểm định Bàn giao (Self-Test): ${report.passedCount}/${report.totalCount} bài đạt chuẩn (${report.allPassed ? '✅ AN TOÀN 100%' : '⚠ CẦN KIỂM TRA'})</strong><br/>` +
    report.checks
      .map(
        (c) =>
          `• ${c.passed ? '✅' : '❌'} <strong>${escapeHtml(c.title)}:</strong> ${escapeHtml(c.evidence)}`
      )
      .join('<br/>');
});

document.getElementById('draft-queue-list').addEventListener('click', async (e) => {
  const actBtn = e.target.closest('[data-dq-action]');
  if (actBtn) {
    const draftId = actBtn.dataset.draftId;
    const decision = actBtn.dataset.dqAction;
    const editedCaption = document.querySelector(`.dq-caption-edit[data-draft-id="${draftId}"]`)?.value;
    const editedFirstComment = document.querySelector(`.dq-comment-edit[data-draft-id="${draftId}"]`)?.value;
    let rejectionReason = '';
    if (decision === 'REJECT') {
      rejectionReason = window.prompt('Nhập lý do từ chối để AI rút kinh nghiệm (Owner Taste-Loop):', 'Câu mở đầu còn dài') || '';
    }
    const res = await apiFetch('/api/drafts/review', {
      method: 'POST',
      body: JSON.stringify({ draftId, decision, editedCaption, editedFirstComment, rejectionReason })
    });
    appState.snapshot = res.snapshot;
    renderAllFromState();
    setBanner(`Đã cập nhật trạng thái "${decision}" cho ${draftId} (Trust Ladder: ${res.trustLadder.consecutiveCleanApprovals}/${res.trustLadder.trustThreshold}).`);
    return;
  }

  const recheckBtn = e.target.closest('[data-dq-recheck]');
  if (recheckBtn) {
    const draftId = recheckBtn.dataset.dqRecheck;
    try {
      setBanner(`Đang gọi all1_get_run kiểm tra lại bản nháp ${draftId}...`);
      const res = await apiFetch('/api/browser/recheck-draft-run', {
        method: 'POST',
        body: JSON.stringify({ draftId })
      });
      appState.snapshot = res.snapshot;
      renderAllFromState();
      setBanner(
        res.runFailedError
          ? `Lượt chạy cũ đã báo lỗi (${res.runFailedError}) — Đã mở khóa lại bản nháp ${draftId}!`
          : `Kết quả kiểm tra lại ${draftId}: ${res.draft.status} ${res.draft.postUrl || ''}`
      );
    } catch (err) {
      setBanner(`Lỗi kiểm tra lại: ${err.message}`, 7000);
    }
    return;
  }

  const unpubBtn = e.target.closest('[data-dq-mark-unpub]');
  if (unpubBtn) {
    const draftId = unpubBtn.dataset.dqMarkUnpub;
    try {
      const res = await apiFetch('/api/browser/mark-unpublished', {
        method: 'POST',
        body: JSON.stringify({ draftId })
      });
      appState.snapshot = res.snapshot;
      renderAllFromState();
      setBanner(`🔓 Đã đánh dấu chưa đăng và mở khóa lại bản nháp ${draftId}.`);
    } catch (err) {
      setBanner(`Không thể mở khóa: ${err.message}`, 7000);
    }
    return;
  }

  const pubBtn = e.target.closest('[data-dq-publish]');
  if (pubBtn) {
    const draftId = pubBtn.dataset.dqPublish;
    const expectedContentHash = pubBtn.dataset.contentHash;
    const captionOverride = document.querySelector(`.dq-caption-edit[data-draft-id="${draftId}"]`)?.value;
    const firstCommentOverride = document.querySelector(`.dq-comment-edit[data-draft-id="${draftId}"]`)?.value;
    try {
      setBanner(`Đang mở All1 Browser đăng bản nháp ${draftId}...`, 12000);
      const res = await apiFetch('/api/browser/publish-draft', {
        method: 'POST',
        body: JSON.stringify({ draftId, expectedContentHash, captionOverride, firstCommentOverride })
      });
      appState.snapshot = res.snapshot;
      renderAllFromState();
      if (res.publishResult.status === 'PUBLISHED') {
        setBanner(`✅ Đã đăng ${draftId} trên trình duyệt thật: ${res.publishResult.postUrl}`);
      } else {
        setBanner(`⚠ Trạng thái ${res.publishResult.status} (runId: ${res.publishResult.runId || 'n/a'}) — kiểm tra tại Bàn Duyệt.`);
      }
    } catch (err) {
      setBanner(`Chặn an toàn / Lỗi đăng: ${err.message}`, 7000);
    }
  }
});

document.getElementById('robot-picker').addEventListener('change', (e) => {
  selectedRobotId = e.target.value;
  renderRobotInspector();
});

document.getElementById('btn-memory-undo')?.addEventListener('click', async () => {
  try {
    const res = await apiFetch('/api/memory/undo', { method: 'POST', body: '{}' });
    appState.snapshot = res.snapshot;
    renderAllFromState();
    setBanner(`↶ Đã hoàn tác lượt học "${res.undone.undoneSubject}" thành công!`);
  } catch (err) {
    setBanner(`Không thể hoàn tác: ${err.message}`, 6000);
  }
});

document.getElementById('memory-review-queue-list')?.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-mem-action]');
  if (!btn) return;
  const id = btn.dataset.memId;
  const action = btn.dataset.memAction;
  try {
    if (action === 'approve' || action === 'force-learn') {
      const res = await apiFetch('/api/memory/approve', {
        method: 'POST',
        body: JSON.stringify({ id, forceLearn: action === 'force-learn' })
      });
      appState.snapshot = res.snapshot;
      renderAllFromState();
      setBanner(
        action === 'force-learn'
          ? `✓ Đã xác nhận "Vẫn học" cho mục ${id}!`
          : res.resolutionFilePath
            ? `✓ Đã duyệt mâu thuẫn & tạo Phiếu chốt tại ${res.resolutionFilePath}!`
            : `✓ Đã duyệt mục bộ nhớ ${id}!`
      );
    } else {
      const reason =
        window.prompt('Lý do bác bỏ (sẽ đặt revoked: true để chặn AI học lại):', 'Thông tin không áp dụng') || '';
      const res = await apiFetch('/api/memory/reject', {
        method: 'POST',
        body: JSON.stringify({ id, reason })
      });
      appState.snapshot = res.snapshot;
      renderAllFromState();
      setBanner(`✕ Đã bác bỏ ${id} và khóa chống học lại (revoked: true).`);
    }
  } catch (err) {
    setBanner(`Lỗi xử lý bộ nhớ: ${err.message}`, 6000);
  }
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

// Approve / Reject / Snooze Escalations
document.getElementById('escalations-list').addEventListener('click', async (e) => {
  const snoozeBtn = e.target.closest('[data-esc-snooze]');
  if (snoozeBtn) {
    const escalationId = snoozeBtn.dataset.escSnooze;
    const res = await apiFetch('/api/inbox/snooze', {
      method: 'POST',
      body: JSON.stringify({ escalationId, snoozeHours: 24 })
    });
    appState.snapshot = res.snapshot;
    renderAllFromState();
    setBanner(`Đã tạm hoãn nhắc lại 24 giờ cho mục ${escalationId}.`);
    return;
  }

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

// Compose Real AI Post + 5-Hook Batch via 9Router & Browser-Native Publish
document.getElementById('btn-compose-live').addEventListener('click', async () => {
  const inputEl = document.getElementById('cao-command-input');
  const directive = inputEl.value.trim();
  if (!directive) {
    setBanner('Vui lòng nhập chủ đề hoặc mục tiêu bài viết cho CAO.');
    return;
  }
  const autoPublishIfPassed = document.getElementById('chk-auto-browser-pub').checked;
  setBanner('CAO đang gọi 9Router biên soạn bài đăng thật + 5-Hook & kiểm duyệt Nghị định 38...', 12000);
  robotsCtrl.handoffDataBriefcase('cao', 'agent_03_content_matrix', `Soạn bài thật: ${directive.slice(0, 38)}`);
  try {
    const res = await apiFetch('/api/cao/compose-live', {
      method: 'POST',
      body: JSON.stringify({ directive, autoPublishIfPassed })
    });
    inputEl.value = '';
    appState.snapshot = res.snapshot;
    renderAllFromState();
    if (res.autoPublishedResult?.status === 'PUBLISHED') {
      robotsCtrl.handoffDataBriefcase('agent_03_content_matrix', 'agent_05_browser_publisher', 'Tự động mở All1 Browser đăng bài');
      setBanner(`Đã soạn & mở trình duyệt đăng thành công: ${res.autoPublishedResult.postUrl || ''}`);
    } else {
      robotsCtrl.handoffDataBriefcase('agent_03_content_matrix', 'agent_04_workflow_packager', 'Xuất kèm 5-Hook sang Studio 9:16');
      setBanner('Đã sinh xong Bản nháp thật + Lô 5-Hook! Kiểm tra bên dưới rồi bấm Mở Trình Duyệt Đăng Ngay.');
    }
  } catch (err) {
    setBanner(`Lỗi gọi 9Router: ${err.message} (Kiểm tra mục 🔌 Kết Nối trên thanh đỉnh).`, 7000);
  }
});

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Không đọc được file ${file.name}`));
    reader.readAsDataURL(file);
  });
}

document.getElementById('live-draft-box').addEventListener('click', async (e) => {
  const btn = e.target.closest('#btn-publish-browser-now');
  if (!btn) return;
  const captionOverride = document.getElementById('draft-caption-edit')?.value || '';
  const firstCommentOverride = document.getElementById('draft-comment-edit')?.value || '';
  const filesInput = document.getElementById('draft-media-files');
  const selectedFiles = Array.from(filesInput?.files || []);

  setBanner('Đang điều khiển cửa sổ Chrome thật trên All1 Browser gõ bài & đăng trực tiếp...', 15000);
  robotsCtrl.handoffDataBriefcase('agent_05_browser_publisher', 'cao', 'Đang thao tác đăng trực tiếp trên cửa sổ All1 Browser');

  try {
    const mediaFiles = await Promise.all(
      selectedFiles.map(async (f) => ({
        fileName: f.name,
        dataBase64: await readFileAsBase64(f)
      }))
    );
    const res = await apiFetch('/api/browser/publish-draft', {
      method: 'POST',
      body: JSON.stringify({
        draftId: btn.dataset.draftId || undefined,
        expectedContentHash: btn.dataset.contentHash || undefined,
        captionOverride,
        firstCommentOverride,
        mediaFiles
      })
    });
    appState.snapshot = res.snapshot;
    renderAllFromState();
    if (res.publishResult.status === 'HALTED_SECURITY_CHECKPOINT') {
      setBanner(`Dừng an toàn: ${res.publishResult.haltReason}`, 8000);
    } else {
      setBanner(`Đã thao tác đăng thành công trên trình duyệt thật! Link: ${res.publishResult.postUrl || 'Hoàn tất'}`);
    }
  } catch (err) {
    setBanner(`Lỗi mở trình duyệt All1 Browser: ${err.message}`, 7000);
  }
});

// Send CAO Mechanical Goal Plan
document.getElementById('btn-send-command').addEventListener('click', async () => {
  const inputEl = document.getElementById('cao-command-input');
  const text = inputEl.value.trim();
  if (!text) return;
  const res = await apiFetch('/api/inbox/command', {
    method: 'POST',
    body: JSON.stringify({ text, budgetVnd: 5_000_000 })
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

document.getElementById('btn-pull-meta-api').addEventListener('click', async () => {
  const tcplVal = Number(document.getElementById('ads-tcpl-override').value || 0);
  try {
    setBanner('Đang đọc bảng số liệu thống kê (Read-Only) từ tài khoản Meta Ads của Brand...');
    const res = await apiFetch('/api/ads/pull-readonly', {
      method: 'POST',
      body: JSON.stringify({ tcplOverride: tcplVal > 0 ? tcplVal : undefined })
    });
    appState.snapshot = res.snapshot;
    renderAllFromState();
    robotsCtrl.handoffDataBriefcase('agent_06_ads_performance', 'cao', 'Báo cáo số liệu đọc từ tài khoản Meta Ads');
    setBanner(`Đã đọc & khám xong ${res.decisions.length} mẫu quảng cáo từ tài khoản Ads!`);
  } catch (err) {
    setBanner(err.message, 6500);
  }
});

// 2-Tier Live Connections Modal Handlers
const connModal = document.getElementById('connections-modal');
const connProbeStatus = document.getElementById('conn-probe-status');

function syncTelegramFieldsVisibility() {
  const tgOn = document.getElementById('conn-tg-enabled').checked;
  document.getElementById('conn-tg-fields').classList.toggle('hidden', !tgOn);
}
document.getElementById('conn-tg-enabled').addEventListener('change', syncTelegramFieldsVisibility);

document.getElementById('btn-open-connections').addEventListener('click', async () => {
  await openConnectionsModal();
});

function syncLlmProviderVisibility() {
  const provider = document.getElementById('conn-llm-provider')?.value || 'CLAUDE_CODE';
  const isNineRouter = provider === 'NINEROUTER';
  document.getElementById('conn-9router-fields-wrap')?.classList.toggle('hidden', !isNineRouter);
  document.getElementById('btn-probe-9router')?.classList.toggle('hidden', !isNineRouter);
}
document.getElementById('conn-llm-provider')?.addEventListener('change', syncLlmProviderVisibility);

async function openConnectionsModal() {
  const view = await apiFetch('/api/connections');
  document.getElementById('conn-active-brand-slug').textContent =
    view.activeBrand || '(Chưa tạo Brand — Chỉ lưu Tầng 1 Toàn Máy)';
  document.getElementById('btn-delete-brand').disabled = !view.activeBrand;
  if (document.getElementById('conn-llm-provider')) {
    document.getElementById('conn-llm-provider').value = view.global.llmProvider || 'CLAUDE_CODE';
  }
  if (document.getElementById('conn-claude-max-calls')) {
    document.getElementById('conn-claude-max-calls').value = String(
      view.global.maxClaudeCallsPerDay || 60
    );
  }
  if (document.getElementById('conn-claude-model')) {
    document.getElementById('conn-claude-model').value = view.global.claudeCli?.model || '';
  }
  document.getElementById('conn-9r-url').value = view.global.nineRouter.baseUrl;
  syncLlmProviderVisibility();
  document.getElementById('conn-9r-model').value = view.global.nineRouter.model;
  document.getElementById('conn-9r-key').value = '';
  document.getElementById('conn-9r-key').placeholder =
    view.global.nineRouter.apiKeyMasked || '9router-local';
  document.getElementById('conn-exec-mode').value = view.global.executionMode;

  document.getElementById('conn-br-url').value = view.global.all1Browser.endpointUrl;
  document.getElementById('conn-br-key').value = '';
  document.getElementById('conn-br-key').placeholder =
    view.global.all1Browser.apiKeyMasked || 'Nhập Bearer Key của All1 Browser';

  document.getElementById('conn-tg-enabled').checked = Boolean(view.global.telegram.enabled);
  document.getElementById('conn-tg-chat').value = view.global.telegram.ownerChatId || '';
  document.getElementById('conn-tg-token').value = '';
  document.getElementById('conn-tg-token').placeholder =
    view.global.telegram.botTokenMasked || 'Bot Token';
  const tgBypassChk = document.getElementById('conn-tg-bypass-confirm');
  const tgBypassMeta = document.getElementById('conn-tg-bypass-meta');
  const bypassInfo = view.global.telegramBypassConfirmation;
  if (tgBypassChk) tgBypassChk.checked = Boolean(bypassInfo?.accepted);
  if (tgBypassMeta) {
    if (bypassInfo?.accepted) {
      tgBypassMeta.textContent = `Đã xác nhận bởi ${bypassInfo.acceptedBy} lúc ${bypassInfo.acceptedAt}`;
      tgBypassMeta.classList.remove('hidden');
    } else {
      tgBypassMeta.textContent = '';
      tgBypassMeta.classList.add('hidden');
    }
  }
  syncTelegramFieldsVisibility();

  const profSelect = document.getElementById('conn-brand-profile');
  if (view.brand.browserProfileId) {
    profSelect.innerHTML = `<option value="${escapeHtml(view.brand.browserProfileId)}" data-name="${escapeHtml(view.brand.browserProfileName)}" selected>${escapeHtml(view.brand.browserProfileName || view.brand.browserProfileId)}</option>`;
  } else {
    profSelect.innerHTML = `<option value="">-- Bấm 'Tải Profile Chrome Đang Mở' --</option>`;
  }
  document.getElementById('conn-brand-page').value = view.brand.targetPageUrl || '';
  const targetTypeEl = document.getElementById('conn-brand-target-type');
  if (targetTypeEl) targetTypeEl.value = view.brand.targetType || 'page';
  syncPublishTargetTypeWarning();
  document.getElementById('conn-meta-acct').value = view.brand.metaAdsReadOnly.adAccountId || '';
  document.getElementById('conn-meta-token').value = '';
  document.getElementById('conn-meta-token').placeholder =
    view.brand.metaAdsReadOnly.accessTokenMasked || 'Để trống nếu dùng file CSV';

  connProbeStatus.textContent = '';
  connModal.classList.remove('hidden');
}

function syncPublishTargetTypeWarning() {
  const sel = document.getElementById('conn-brand-target-type');
  const warn = document.getElementById('conn-target-profile-warning');
  if (!sel || !warn) return;
  warn.classList.toggle('hidden', (sel.value || 'page') === 'page');
}

document.getElementById('conn-brand-target-type')?.addEventListener('change', syncPublishTargetTypeWarning);

document.getElementById('btn-close-connections').addEventListener('click', () => {
  connModal.classList.add('hidden');
});

document.getElementById('btn-probe-9router').addEventListener('click', async () => {
  connProbeStatus.textContent = 'Đang quét danh sách model sống từ 9Router...';
  const res = await apiFetch('/api/connections/probe-9router', {
    method: 'POST',
    body: JSON.stringify({
      baseUrl: document.getElementById('conn-9r-url').value,
      apiKey: document.getElementById('conn-9r-key').value
    })
  });
  if (!res.reachable) {
    connProbeStatus.textContent = `❌ Không kết nối được 9Router: ${res.error || 'Kiểm tra cổng 20128'}`;
    return;
  }
  const datalist = document.getElementById('nine-router-models-list');
  datalist.innerHTML = res.models.map((m) => `<option value="${escapeHtml(m)}"></option>`).join('');
  if (res.models[0] && !document.getElementById('conn-9r-model').value) {
    document.getElementById('conn-9r-model').value = res.models[0];
  }
  connProbeStatus.textContent = `✅ Đã kết nối 9Router! Tìm thấy ${res.models.length} model (${res.models.slice(0, 5).join(', ')}).`;
});

document.getElementById('btn-probe-browser').addEventListener('click', async () => {
  connProbeStatus.textContent = 'Đang dò danh sách Profile Chrome đang mở trên All1 Browser...';
  const res = await apiFetch('/api/connections/probe-browser', {
    method: 'POST',
    body: JSON.stringify({
      endpointUrl: document.getElementById('conn-br-url').value,
      apiKey: document.getElementById('conn-br-key').value
    })
  });
  if (!res.reachable) {
    connProbeStatus.textContent = `❌ Chưa thấy All1 Browser mở cổng MCP: ${res.error || ''}`;
    return;
  }
  const profSelect = document.getElementById('conn-brand-profile');
  if (res.profiles.length === 0) {
    connProbeStatus.textContent =
      '⚠ Đã thông cổng All1 Browser nhưng chưa có Profile nhân Chrome nào đang mở (health = live). Hãy mở Profile Fanpage trên All1 Browser trước!';
    return;
  }
  profSelect.innerHTML = res.profiles
    .map(
      (p) =>
        `<option value="${escapeHtml(p.id)}" data-name="${escapeHtml(p.name)}">${escapeHtml(p.name)} (${escapeHtml(p.id)})</option>`
    )
    .join('');
  connProbeStatus.textContent = `✅ Tìm thấy ${res.profiles.length} cửa sổ Chrome đang mở sẵn sàng thao tác!`;
});

document.getElementById('btn-save-connections').addEventListener('click', async () => {
  const profSelect = document.getElementById('conn-brand-profile');
  const selectedOpt = profSelect.options[profSelect.selectedIndex];
  const browserProfileId = profSelect.value;
  const browserProfileName =
    selectedOpt?.dataset?.name || (browserProfileId ? selectedOpt.textContent : '');

  const llmProvider = document.getElementById('conn-llm-provider')?.value || 'CLAUDE_CODE';
  const maxClaudeCallsPerDay = Number(document.getElementById('conn-claude-max-calls')?.value || 60);
  const claudeModel = document.getElementById('conn-claude-model')?.value || '';

  const res = await apiFetch('/api/connections/save', {
    method: 'POST',
    body: JSON.stringify({
      global: {
        llmProvider,
        maxClaudeCallsPerDay,
        claudeCli: {
          model: claudeModel
        },
        executionMode: document.getElementById('conn-exec-mode').value,
        ...(llmProvider === 'NINEROUTER'
          ? {
              nineRouter: {
                baseUrl: document.getElementById('conn-9r-url').value,
                model: document.getElementById('conn-9r-model').value,
                apiKey: document.getElementById('conn-9r-key').value
              }
            }
          : {}),
        all1Browser: {
          endpointUrl: document.getElementById('conn-br-url').value,
          apiKey: document.getElementById('conn-br-key').value
        },
        telegram: {
          enabled: document.getElementById('conn-tg-enabled').checked,
          ownerChatId: document.getElementById('conn-tg-chat').value,
          botToken: document.getElementById('conn-tg-token').value
        },
        telegramBypassConfirmation: Boolean(document.getElementById('conn-tg-bypass-confirm')?.checked)
      },
      brand: {
        browserProfileId,
        browserProfileName,
        targetPageUrl: document.getElementById('conn-brand-page').value,
        targetType: document.getElementById('conn-brand-target-type')?.value || 'page',
        metaAdsReadOnly: {
          adAccountId: document.getElementById('conn-meta-acct').value,
          accessToken: document.getElementById('conn-meta-token').value
        }
      }
    })
  });
  if (res.snapshot) {
    appState.snapshot = res.snapshot;
    renderAllFromState();
  }
  connModal.classList.add('hidden');
  loadPreflightStatus().catch(() => undefined);
  setBanner(
    res.connections.activeBrand
      ? `Đã lưu kết nối 2 tầng (Toàn máy + khóa riêng Fanpage cho ${res.connections.activeBrand})!`
      : 'Đã lưu kết nối Tầng 1 Toàn Máy (9Router & All1 Browser)!'
  );
});

document.getElementById('btn-delete-brand').addEventListener('click', async () => {
  const slug = appState?.activeBrand;
  if (!slug) return;
  if (!window.confirm(`Xác nhận xóa toàn bộ thư mục Bộ Não của thương hiệu "${slug}" khỏi máy này?`)) {
    return;
  }
  const res = await apiFetch('/api/brands/delete', {
    method: 'POST',
    body: JSON.stringify({ brandSlug: slug })
  });
  connModal.classList.add('hidden');
  appState = { ...appState, ...res };
  renderAllFromState();
  setBanner(`Đã xóa thương hiệu "${slug}".`);
});

document.getElementById('btn-reset-workspace').addEventListener('click', async () => {
  if (
    !window.confirm(
      'Xác nhận xóa sạch mọi Brand nháp/Demo trên máy để quay về Màn Hình Cài Đặt Lần Đầu cho doanh nghiệp mới?'
    )
  ) {
    return;
  }
  const res = await apiFetch('/api/workspace/reset-clean', {
    method: 'POST',
    body: '{}'
  });
  connModal.classList.add('hidden');
  appState = { ...appState, ...res };
  renderAllFromState();
  setBanner('Đã Reset sạch 100%! Sẵn sàng định hình doanh nghiệp mới từ Bước 1.');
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

document.getElementById('btn-emergency-stop')?.addEventListener('click', async () => {
  if (!window.confirm('Xác nhận DỪNG KHẨN CẤP (/dung): Tắt toàn bộ quảng cáo hệ thống và tắt cả 2 quyền tự động?')) {
    return;
  }
  try {
    const res = await apiFetch('/api/autonomy/emergency-stop', { method: 'POST', body: '{}' });
    appState.snapshot = res.snapshot;
    renderAllFromState();
    setBanner(`🛑 Đã dừng khẩn cấp: tắt ${res.pausedCount} chiến dịch Ads và khóa toàn bộ quyền tự động!`);
  } catch (err) {
    setBanner(`Lỗi dừng khẩn cấp: ${err.message}`, 7000);
  }
});

document.getElementById('ob-auto-ads')?.addEventListener('change', (e) => {
  const on = e.target.value === 'true';
  document.getElementById('ob-auto-ads-caps-wrap')?.classList.toggle('hidden', !on);
  const startInput = document.getElementById('ob-ads-start-date');
  if (on && startInput && !startInput.value) {
    startInput.value = new Date().toISOString().slice(0, 10);
  }
});

// 4-Step Guided On-Site Client Setup & Brand Onboarding Wizard
const modal = document.getElementById('onboard-modal');
const wizardSteps = [
  document.getElementById('onboard-step-1'),
  document.getElementById('onboard-step-2'),
  document.getElementById('onboard-step-3'),
  document.getElementById('onboard-step-4')
];
const wizardPills = [
  document.getElementById('wiz-pill-1'),
  document.getElementById('wiz-pill-2'),
  document.getElementById('wiz-pill-3'),
  document.getElementById('wiz-pill-4')
];

function showWizardStep(stepNumber) {
  wizardSteps.forEach((el, idx) => {
    el.classList.toggle('hidden', idx + 1 !== stepNumber);
  });
  wizardPills.forEach((pill, idx) => {
    pill.classList.toggle('active', idx + 1 === stepNumber);
    pill.classList.toggle('done', idx + 1 < stepNumber);
  });
}

function addSkuRow(nameVal = '', priceVal = '') {
  const container = document.getElementById('ob-sku-rows');
  const row = document.createElement('div');
  row.className = 'sku-row';
  row.innerHTML = `
    <input type="text" class="full-input ob-sku-name" placeholder="Tên sản phẩm / gói dịch vụ (VD: Serum Phục Hồi B5)" value="${escapeHtml(nameVal)}" />
    <input type="number" class="full-input ob-sku-price" placeholder="Giá bán VND (VD: 420000)" step="1000" value="${escapeHtml(priceVal)}" />
    <button type="button" class="btn btn-ghost btn-xs btn-remove-sku" title="Xóa dòng">✕</button>
  `;
  row.querySelector('.btn-remove-sku').addEventListener('click', () => {
    if (container.children.length > 1) {
      row.remove();
    } else {
      row.querySelector('.ob-sku-name').value = '';
      row.querySelector('.ob-sku-price').value = '';
    }
  });
  container.appendChild(row);
}

function ensureInitialSkuRows() {
  const container = document.getElementById('ob-sku-rows');
  if (container.children.length === 0) {
    addSkuRow('', '');
    addSkuRow('', '');
  }
}

async function loadPreflightStatus() {
  const box = document.getElementById('ob-preflight-box');
  box.innerHTML = `<div class="subtle-box">Đang dò sức khỏe máy, 9Router và các cửa sổ Chrome trên All1 Browser...</div>`;
  try {
    const pf = await apiFetch('/api/system/preflight');
    const isClaudeMode = pf.llmProvider !== 'NINEROUTER';
    const nrOk = isClaudeMode ? true : pf.nineRouter.reachable;
    const brOk = pf.all1Browser.reachable;
    const liveCount = pf.all1Browser.liveChromeProfiles?.length || 0;

    box.innerHTML = `
      <div class="preflight-card ${pf.nodeOk ? 'ok' : 'warn'}">
        <div>
          <strong>1. Nền tảng máy chủ &amp; Kho dữ liệu cô lập</strong>
          <div class="helper-note">Node.js <code>${escapeHtml(pf.nodeVersion)}</code> · Quyền ghi <code>workspace/brands/</code> sẵn sàng</div>
        </div>
        <span class="tag-pill tag-safe">Sẵn sàng</span>
      </div>
      <div class="preflight-card ${nrOk ? 'ok' : 'warn'}">
        <div>
          <strong>2. Bộ não ngôn ngữ (${isClaudeMode ? 'Claude Code CLI — Gói Max' : '9Router AI Gateway'})</strong>
          <div class="helper-note">${
            isClaudeMode
              ? `Đang dùng trực tiếp <strong>Claude Code (Gói Max)</strong> — Không cần cài hay bật 9Router (Trần an toàn: <code>${pf.maxClaudeCallsPerDay || 60}</code> lượt/ngày).`
              : nrOk
                ? `Đã thông cổng <code>${escapeHtml(pf.nineRouter.baseUrl)}</code> (${pf.nineRouter.models.length} model sẵn sàng)`
                : `Chưa thấy 9Router tại <code>${escapeHtml(pf.nineRouter.baseUrl)}</code> — Vẫn tạo Bộ Não SSOT bình thường, bật 9Router khi cần viết bài AI tự động.`
          }</div>
        </div>
        <span class="tag-pill ${nrOk ? 'tag-safe' : ''}">${isClaudeMode ? 'Claude Code' : nrOk ? 'Đã kết nối' : 'Chưa bật'}</span>
      </div>
      <div class="preflight-card ${brOk && liveCount > 0 ? 'ok' : 'warn'}">
        <div>
          <strong>3. Trình duyệt All1 Browser (Đăng bài trực tiếp 0% API)</strong>
          <div class="helper-note">${
            brOk
              ? `Đã thông MCP · Đang mở <strong>${liveCount}</strong> cửa sổ Chrome thật. (Nhờ chủ doanh nghiệp tự đăng nhập sẵn Facebook quản trị Fanpage trên Chrome).`
              : `Chưa mở All1 Browser tại <code>${escapeHtml(pf.all1Browser.endpointUrl)}</code> — Có thể định hình Bộ Não trước, mở All1 Browser gắn Fanpage sau.`
          }</div>
        </div>
        <span class="tag-pill ${brOk && liveCount > 0 ? 'tag-safe' : ''}">${brOk ? `${liveCount} Chrome mở` : 'Gắn sau'}</span>
      </div>
    `;

    // Also populate Step 4 browser profile dropdown if live profiles exist
    if (liveCount > 0) {
      const sel = document.getElementById('ob-browser-profile');
      sel.innerHTML =
        `<option value="">-- Chọn cửa sổ Chrome của Fanpage --</option>` +
        pf.all1Browser.liveChromeProfiles
          .map(
            (p) =>
              `<option value="${escapeHtml(p.id)}" data-name="${escapeHtml(p.name)}">${escapeHtml(p.name)} (${escapeHtml(p.id)})</option>`
          )
          .join('');
    }
  } catch (err) {
    box.innerHTML = `<div class="subtle-box">Không kiểm tra được trạng thái máy: ${escapeHtml(err.message)}</div>`;
  }
}

function openOnboardingWizard(startStep = 1) {
  ensureInitialSkuRows();
  showWizardStep(startStep);
  modal.classList.remove('hidden');
  if (startStep === 1) {
    loadPreflightStatus().catch(() => undefined);
  }
}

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

document.getElementById('btn-add-sku-row').addEventListener('click', () => addSkuRow('', ''));
document.getElementById('btn-refresh-preflight').addEventListener('click', () => loadPreflightStatus());
document.getElementById('btn-wiz-open-conn').addEventListener('click', () => openConnectionsModal());

document.getElementById('btn-demo-bootstrap').addEventListener('click', async () => {
  setBanner('Đang khởi tạo Bản Demo Mẫu ALL1 Flagship Studio để trình diễn...');
  const res = await apiFetch('/api/demo/bootstrap', { method: 'POST', body: '{}' });
  modal.classList.add('hidden');
  appState = { ...appState, ...res };
  renderAllFromState();
  flyCameraTo('overview');
  setBanner('Đã mở Bản Demo Mẫu! Khi cài thật cho khách, vào 🔌 Kết Nối → ♻ Reset Sạch Máy.');
});

document.getElementById('btn-new-brand').addEventListener('click', () => {
  openOnboardingWizard(appState?.needsFirstTimeSetup ? 1 : 2);
});

document.getElementById('btn-close-modal').addEventListener('click', () => {
  modal.classList.add('hidden');
});

document.getElementById('btn-ob-to-step2').addEventListener('click', () => showWizardStep(2));
document.getElementById('btn-ob-back-1').addEventListener('click', () => showWizardStep(1));
document.getElementById('btn-ob-back-2').addEventListener('click', () => showWizardStep(2));
document.getElementById('btn-ob-to-step4').addEventListener('click', () => showWizardStep(4));
document.getElementById('btn-ob-back-3').addEventListener('click', () => showWizardStep(3));

document.getElementById('btn-ob-probe-profiles').addEventListener('click', async () => {
  const statusEl = document.getElementById('ob-step4-status');
  statusEl.textContent = 'Đang quét cửa sổ Chrome đang mở trên All1 Browser...';
  const res = await apiFetch('/api/connections/probe-browser', { method: 'POST', body: '{}' });
  if (!res.reachable) {
    statusEl.textContent = `⚠ Chưa kết nối được All1 Browser (${res.error || 'kiểm tra 🔌 Kết Nối'}). Bạn vẫn có thể bấm Hoàn Tất trước rồi gắn Chrome sau.`;
    return;
  }
  const sel = document.getElementById('ob-browser-profile');
  if (res.profiles.length === 0) {
    statusEl.textContent = '⚠ Chưa có cửa sổ Chrome nào đang mở (health = live) trên All1 Browser.';
    return;
  }
  sel.innerHTML = res.profiles
    .map(
      (p) =>
        `<option value="${escapeHtml(p.id)}" data-name="${escapeHtml(p.name)}">${escapeHtml(p.name)} (${escapeHtml(p.id)})</option>`
    )
    .join('');
  statusEl.textContent = `✅ Đã tìm thấy ${res.profiles.length} cửa sổ Chrome thật sẵn sàng thao tác!`;
});

document.getElementById('btn-ob-recon').addEventListener('click', async () => {
  const brandName = document.getElementById('ob-brand-name').value.trim();
  const brandSlug = document.getElementById('ob-brand-slug').value.trim() || slugifyVi(brandName);
  const websiteUrl = document.getElementById('ob-website').value.trim();
  const uspText = document.getElementById('ob-usp').value.trim();
  const rawProductNotes = document.getElementById('ob-raw-notes').value.trim();

  const structuredSkus = Array.from(document.querySelectorAll('#ob-sku-rows .sku-row'))
    .map((row) => ({
      name: row.querySelector('.ob-sku-name')?.value.trim() || '',
      priceVnd: Number(row.querySelector('.ob-sku-price')?.value || 0)
    }))
    .filter((s) => s.name && s.priceVnd > 0);

  if (!brandName || !brandSlug) {
    setBanner('Vui lòng nhập Tên Thương Hiệu và Mã thư mục (slug) ở Bước 2.');
    return;
  }
  if (!uspText && structuredSkus.length === 0 && !websiteUrl) {
    setBanner('Vui lòng nhập ít nhất Điểm mạnh USP và 1 Sản phẩm kèm giá bán VND.');
    return;
  }

  try {
    const fileInput = document.getElementById('ob-upload-files');
    const files = Array.from(fileInput?.files || []);
    const uploadedFiles = await Promise.all(
      files.slice(0, 10).map(async (f) => ({
        fileName: f.name,
        content: await f.text()
      }))
    );

    setBanner('CAO đang phân tích sản phẩm, pháp lý ngành & chọn Gói Phễu 5 Ngành...');
    const res = await apiFetch('/api/brands/recon-preview', {
      method: 'POST',
      body: JSON.stringify({
        brandSlug,
        websiteUrl: websiteUrl || undefined,
        uspText,
        structuredSkus,
        uploadedFiles,
        rawProductNotes
      })
    });
    document.getElementById('ob-brand-slug').value = brandSlug;
    document.getElementById('ob-recon-result').innerHTML = `
      <strong>Kết quả CAO Định Hình cho <code>${escapeHtml(brandName)}</code> (<code>${escapeHtml(brandSlug)}</code>):</strong><br/>
      • Gói Phễu 5 Ngành tự động khớp: <strong>${escapeHtml(res.funnelBlueprint.industryPack)}</strong> (${escapeHtml(res.funnelBlueprint.persuasionFrameworks.join(' + '))})<br/>
      • Số sản phẩm/SKU đã nạp: <strong>${res.audit.scannedSkus.length}</strong> · Chế độ kiểm duyệt pháp lý: <code>${escapeHtml(res.audit.complianceLevel)}</code>
    `;
    showWizardStep(3);
  } catch (err) {
    setBanner(`Lỗi quét thông tin: ${err.message}`);
  }
});

document.getElementById('btn-ob-compile').addEventListener('click', async () => {
  const brandNameOverride = document.getElementById('ob-brand-name').value.trim();
  const brandSlug = document.getElementById('ob-brand-slug').value.trim();
  const primaryHex = document.getElementById('ob-primary-hex').value;
  const websiteUrl = document.getElementById('ob-website').value.trim();
  const uspOverride = document.getElementById('ob-usp').value.trim();
  const cogsRatio = Number(document.getElementById('ob-cogs').value || 0.3);
  const codReturnRate = Number(document.getElementById('ob-cod-return').value || 0.08);
  const replenishmentCycleDays = Number(document.getElementById('ob-replenish').value || 30);
  const teamReviewerMode = document.getElementById('ob-team-mode').value;
  const bannedWords = document
    .getElementById('ob-banned')
    .value.split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const profSelect = document.getElementById('ob-browser-profile');
  const selectedOpt = profSelect.options[profSelect.selectedIndex];
  const browserProfileId = profSelect.value || '';
  const browserProfileName =
    selectedOpt?.dataset?.name || (browserProfileId ? selectedOpt.textContent : '');
  const targetPageUrl = document.getElementById('ob-target-page').value.trim();

  try {
    setBanner('Đang biên dịch 5 file SSOT, Phễu Hình Nơ ALL1 Chat & nhuộm màu Văn Phòng 3D...');
    const res = await apiFetch('/api/brands/compile', {
      method: 'POST',
      body: JSON.stringify({
        brandSlug,
        brandNameOverride: brandNameOverride || undefined,
        uspOverride: uspOverride || undefined,
        primaryHex,
        websiteUrl: websiteUrl || undefined,
        cogsRatio,
        codReturnRate,
        replenishmentCycleDays,
        teamReviewerMode,
        bannedWords,
        browserProfileId: browserProfileId || undefined,
        browserProfileName: browserProfileName || undefined,
        targetPageUrl: targetPageUrl || undefined,
        autonomySetup: {
          autoPublish: {
            enabled: document.getElementById('ob-auto-publish')?.value === 'true',
            maxPostsPerDay: 3
          },
          autoAds:
            document.getElementById('ob-auto-ads')?.value === 'true'
              ? {
                  enabled: true,
                  dailyCapVnd: Number(document.getElementById('ob-ads-daily-cap')?.value || 0),
                  totalCapVnd: Number(document.getElementById('ob-ads-total-cap')?.value || 0),
                  startDate:
                    document.getElementById('ob-ads-start-date')?.value ||
                    new Date().toISOString().slice(0, 10),
                  endDate: document.getElementById('ob-ads-end-date')?.value || ''
                }
              : { enabled: false }
        }
      })
    });
    modal.classList.add('hidden');
    appState.needsFirstTimeSetup = false;
    appState.activeBrand = res.activeBrand;
    appState.brands = res.brands;
    appState.snapshot = res.snapshot;
    renderAllFromState();
    flyCameraTo('overview');
    robotsCtrl.callRoundtableMeeting(null, `Khai trương Bộ Não: ${res.snapshot.brandContext.brandName}`);
    setTimeout(() => robotsCtrl.returnAllToDesks(), 3500);
    setBanner(`Khai trương thành công Bộ Não "${res.snapshot.brandContext.brandName}"! Mở ⚙ Điều Hành để ra lệnh đầu tiên.`);
  } catch (err) {
    setBanner(`Lỗi biên dịch Brand: ${err.message}`);
  }
});

// Package 6: Live /vp-chay choreography — robots move and panels refresh from real MCP activity.jsonl
let liveLastAgentId = null;
let liveRefreshTimer = null;
const LIVE_REFRESH_TOOLS = new Set([
  'competitors_discovery_submit',
  'competitors_add',
  'competitor_submit_findings',
  'news_submit_brief',
  'content_submit_matrix',
  'post_submit_draft',
  'post_publish_draft',
  'ads_launch_for_post',
  'ads_pause',
  'owner_inbox_manage',
  'emergency_stop'
]);

function scheduleLiveRefresh() {
  if (liveRefreshTimer) clearTimeout(liveRefreshTimer);
  liveRefreshTimer = setTimeout(() => {
    liveRefreshTimer = null;
    refreshFullState().catch(() => undefined);
    loadCompetitorsPanel().catch(() => undefined);
  }, 1200);
}

function handleAgentActivity(p) {
  const agentId = p.robotId || p.agentId;
  const label = p.label || p.tool || '';
  if (!agentId) return;
  if (p.phase === 'start') {
    if (liveLastAgentId && liveLastAgentId !== agentId && agentId !== 'cao') {
      robotsCtrl.handoffDataBriefcase(liveLastAgentId, agentId, `Bàn giao: ${label}`);
    }
    robotsCtrl.setAgentWorking(
      agentId,
      `Đang ${label.charAt(0).toLowerCase()}${label.slice(1)}…`,
      'FOCUS'
    );
    if (agentId !== 'cao') liveLastAgentId = agentId;
    setBanner(`/vp-chay đang chạy · ${label}`, 0);
    return;
  }
  if (p.ok === false) {
    robotsCtrl.setAgentWorking(
      agentId,
      `Lỗi: ${label}${p.errorCode ? ` (${p.errorCode})` : ''}`,
      'ALERT'
    );
  } else {
    robotsCtrl.setAgentWorking(agentId, `Xong: ${label}`, 'HAPPY');
  }
  if (LIVE_REFRESH_TOOLS.has(p.tool)) {
    scheduleLiveRefresh();
  }
}

function handleVpChayRun(p) {
  if (p.phase === 'STARTED') {
    liveLastAgentId = null;
    robotsCtrl.setAgentWorking('cao', 'Điều phối lượt /vp-chay', 'HAPPY');
    setBanner('▶ Bắt đầu lượt /vp-chay — theo dõi robot theo từng bước', 0);
    return;
  }
  if (p.phase === 'FINISHED') {
    liveLastAgentId = null;
    robotsCtrl.returnAllToDesks();
    const ok = p.exitCode === 0;
    setBanner(
      ok
        ? '✅ Lượt /vp-chay đã xong'
        : `⚠ Lượt /vp-chay kết thúc với mã thoát ${p.exitCode ?? '?'} — xem nhật ký trong workspace/logs/`,
      15000
    );
    refreshFullState().catch(() => undefined);
    loadCompetitorsPanel().catch(() => undefined);
  }
}

// Connect Real-Time SSE Stream
function connectLiveEvents() {
  const es = new EventSource('/api/events');
  es.onmessage = (msg) => {
    try {
      const evt = JSON.parse(msg.data);
      if (evt.type === 'connected') {
        const recent = evt.payload?.recentEvents || [];
        for (const r of recent) {
          if (r.type === 'vp_chay_run') break;
          const rid = r.payload?.robotId || r.payload?.agentId;
          if (r.type === 'agent_activity' && rid && rid !== 'cao') {
            liveLastAgentId = rid;
            break;
          }
        }
        recent.slice().reverse().forEach(appendEventLog);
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
      } else if (evt.type === 'agent_activity') {
        handleAgentActivity(evt.payload || {});
      } else if (evt.type === 'vp_chay_run') {
        handleVpChayRun(evt.payload || {});
      } else if (evt.type === 'inbox_updated' || evt.type === 'brand_switched' || evt.type === 'brand_created') {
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

refreshRosterAndSkills()
  .then(() => {
    renderRobotInspector();
  })
  .catch(() => undefined);

refreshFullState()
  .then(() => {
    if (appState?.snapshot) {
      setBanner(
        `Văn Phòng Kính AI 3D sẵn sàng — Đang mở thương hiệu "${appState.snapshot.brandContext.brandName}".`
      );
    } else {
      setBanner(
        'Chế độ Cài Đặt Máy Mới Sạch 100% — Thực hiện 4 bước định hình doanh nghiệp trên màn hình!',
        8000
      );
    }
    connectLiveEvents();
  })
  .catch((err) => {
    setBanner(`Lỗi tải trạng thái: ${err.message}`);
  });

animate();

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildDaylightGlassOffice } from './scene-architecture.js';
import { OFFICE_ROSTER, createOfficeRobotsController } from './robots-and-motion.js';
import { createChatPanelController } from './chat-panel.js';
import { createRoadmapPanelController } from './lo-trinh-panel.js';

const TOKEN =
  document.querySelector('meta[name="vanphongai-token"]')?.getAttribute('content') || '';

const CAMERA_PRESETS = {
  overview: { pos: new THREE.Vector3(0, 23.5, 27.5), target: new THREE.Vector3(0, 1.0, 0.5) },
  atrium: { pos: new THREE.Vector3(0, 9.5, 11.5), target: new THREE.Vector3(0, 1.4, -5.5) },
  tier1: { pos: new THREE.Vector3(-12.6, 9.2, 3.8), target: new THREE.Vector3(-12.8, 1.2, -8.2) },
  tier2: { pos: new THREE.Vector3(12.6, 9.2, 3.8), target: new THREE.Vector3(12.8, 1.4, -8.8) },
  tier3: { pos: new THREE.Vector3(4.2, 9.5, 16.8), target: new THREE.Vector3(12.8, 1.2, 7.6) },
  tier4: { pos: new THREE.Vector3(-4.2, 9.5, 16.8), target: new THREE.Vector3(-12.8, 1.2, 7.6) }
};

const canvasWrap = document.getElementById('canvas-wrap');
const labelsLayer = document.getElementById('labels-layer');
const fallbackEl = document.getElementById('scene-fallback');
const fallbackText = document.getElementById('scene-fallback-text');

let renderer = null;
let scene = null;
let camera = null;
let controls = null;
let officeArch = null;
let robotsCtrl = null;
let camTween = null;

const zoneDomItems = [];
const robotDomItems = [];
const robotDomById = new Map();

let currentBots = [];
let currentMap = {};
let currentRobotsMeta = OFFICE_ROSTER.map((r) => ({ id: r.id, shortName: r.shortName }));
let isConnectedToMausBot = false;
let chatCtrl = null;
let roadmapCtrl = null;
let pendingByBotCounts = {};
let lastRoadmapAutoSyncAt = 0;

function scheduleRoadmapAutoSync() {
  const now = Date.now();
  if (now - lastRoadmapAutoSyncAt < 2000) return;
  lastRoadmapAutoSyncAt = now;
  setTimeout(() => {
    void roadmapCtrl?.loadStatus();
  }, 300);
}

function updatePendingIndicators() {
  const counterBtn = document.getElementById('pending-counter-btn');
  const counterText = document.getElementById('pending-counter-text');
  let total = 0;
  for (const cnt of Object.values(pendingByBotCounts)) {
    total += Number(cnt) || 0;
  }
  if (counterBtn && counterText) {
    if (total > 0) {
      counterText.textContent = `${total} việc chờ bạn`;
      counterBtn.classList.remove('hidden');
    } else {
      counterBtn.classList.add('hidden');
    }
  }

  for (const item of robotDomItems) {
    const botId = findBotIdForRobot(item.id);
    const hasPending = Boolean(botId && (Number(pendingByBotCounts[botId]) || 0) > 0);
    item.el.classList.toggle('has-pending', hasPending);
    if (item.pendingDotEl) {
      item.pendingDotEl.classList.toggle('hidden', !hasPending);
    }
  }
}

function findBotIdForRobot(robotId) {
  for (const bot of currentBots) {
    if (currentMap[bot.id] === robotId) {
      return bot.id;
    }
  }
  return null;
}

function handleRobotClicked(robotId, fallbackLabel) {
  const botId = findBotIdForRobot(robotId);
  if (botId && chatCtrl) {
    void chatCtrl.selectBot(botId, { openDrawer: true, focusInput: true });
    return;
  }
  const bot = robotsCtrl?.robots.get(robotId);
  if (bot) {
    setBanner(`${fallbackLabel || bot.spec.shortName} — ${bot.statusBubble}`);
  }
}

function resize3DStage() {
  if (!renderer || !camera) return;
  const size = getStageSize();
  camera.aspect = size.w / size.h;
  camera.updateProjectionMatrix();
  renderer.setSize(size.w, size.h);
}

let toastTimer = null;
function setBanner(text, durationMs = 4500) {
  const banner = document.getElementById('live-banner');
  const txt = document.getElementById('live-banner-text');
  if (!banner || !txt) return;
  txt.textContent = text;
  banner.classList.remove('hidden');
  if (toastTimer) clearTimeout(toastTimer);
  if (durationMs > 0) {
    toastTimer = setTimeout(() => {
      banner.classList.add('hidden');
    }, durationMs);
  }
}

function flyCameraTo(presetKey) {
  const preset = CAMERA_PRESETS[presetKey];
  if (!preset || !camera || !controls) return;
  camTween = {
    startPos: camera.position.clone(),
    endPos: preset.pos.clone(),
    startTarget: controls.target.clone(),
    endTarget: preset.target.clone(),
    progress: 0
  };
}

function getStageSize() {
  const w = Math.max(300, canvasWrap?.clientWidth || window.innerWidth);
  const h = Math.max(240, canvasWrap?.clientHeight || window.innerHeight - 54);
  return { w, h };
}

function init3DScene() {
  if (!canvasWrap) return;
  try {
    const { w, h } = getStageSize();
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;
    canvasWrap.appendChild(renderer.domElement);

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(42, w / h, 0.2, 220);
    camera.position.copy(CAMERA_PRESETS.overview.pos);

    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI / 2.08;
    controls.minDistance = 7;
    controls.maxDistance = 54;
    controls.target.copy(CAMERA_PRESETS.overview.target);

    officeArch = buildDaylightGlassOffice(scene, renderer);
    robotsCtrl = createOfficeRobotsController(scene, officeArch.interactables);

    if (labelsLayer) {
      for (const z of officeArch.zoneLabels3D) {
        const el = document.createElement('div');
        el.className = 'zone-label-3d';
        el.textContent = z.title;
        labelsLayer.appendChild(el);
        zoneDomItems.push({ el, pos: z.pos });
      }

      for (const spec of OFFICE_ROSTER) {
        const el = document.createElement('div');
        const rankClass =
          spec.rank === 'CHIEF'
            ? 'rank-chief'
            : spec.rank === 'LEAD'
              ? 'rank-lead'
              : 'rank-specialist';
        const pipSymbol = spec.rank === 'CHIEF' ? '★' : spec.rank === 'LEAD' ? '◆' : '●';
        el.className = `robot-tag-3d ${rankClass}`;

        const namePill = document.createElement('div');
        namePill.className = 'robot-name-pill';

        const pipEl = document.createElement('span');
        pipEl.className = 'rank-pip';
        pipEl.style.color = spec.rank === 'CHIEF' ? '#fbbf24' : spec.accentHex;
        pipEl.textContent = pipSymbol;

        const nameTextEl = document.createElement('span');
        nameTextEl.className = 'r-text';
        nameTextEl.textContent = spec.shortName;

        const pendingDotEl = document.createElement('span');
        pendingDotEl.className = 'robot-pending-dot hidden';
        pendingDotEl.title = 'Có thẻ đang chờ bạn trả lời';

        namePill.appendChild(pipEl);
        namePill.appendChild(nameTextEl);
        namePill.appendChild(pendingDotEl);

        const bubbleEl = document.createElement('div');
        bubbleEl.className = 'robot-bubble-pill hidden';

        el.appendChild(namePill);
        el.appendChild(bubbleEl);

        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          handleRobotClicked(spec.id, nameTextEl.textContent);
        });

        labelsLayer.appendChild(el);
        const item = { id: spec.id, spec, el, nameTextEl, pendingDotEl, bubbleEl, mapped: false };
        robotDomItems.push(item);
        robotDomById.set(spec.id, item);
      }
    }

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downPos = { x: 0, y: 0 };

    renderer.domElement.addEventListener('pointerdown', (e) => {
      downPos = { x: e.clientX, y: e.clientY };
    });

    renderer.domElement.addEventListener('pointerup', (e) => {
      if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(officeArch.interactables, false);
      if (hits.length > 0) {
        const info = hits[0].object.userData.clickable;
        if (info?.kind === 'robot') {
          const item = robotDomById.get(info.agentId);
          handleRobotClicked(info.agentId, item?.nameTextEl.textContent);
        }
      }
    });

    window.addEventListener('resize', resize3DStage);
    if (typeof ResizeObserver !== 'undefined' && canvasWrap) {
      const stageResizeObserver = new ResizeObserver(() => resize3DStage());
      stageResizeObserver.observe(canvasWrap);
    }

    const projVec = new THREE.Vector3();
    function updateProjectedLabels() {
      if (!camera || !robotsCtrl) return;
      const { w, h } = getStageSize();
      const minSafeX = 72;
      const maxSafeX = w - 72;
      const minSafeY = 26;
      const maxSafeY = h - 36;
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
        item.el.style.display = 'flex';
        if (item.mapped && bot.statusBubble) {
          item.bubbleEl.textContent = bot.statusBubble;
          item.bubbleEl.classList.remove('hidden');
        } else {
          item.bubbleEl.classList.add('hidden');
        }
        placeWithoutOverlap(item.el, sx, sy, 80, item.mapped ? 20 : 14);
      }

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

    const clock = new THREE.Clock();
    function animate() {
      requestAnimationFrame(animate);
      if (document.hidden) return;
      const delta = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;

      if (camTween && camera && controls) {
        camTween.progress = Math.min(1, camTween.progress + delta * 2.2);
        const t = 1 - Math.pow(1 - camTween.progress, 3);
        camera.position.lerpVectors(camTween.startPos, camTween.endPos, t);
        controls.target.lerpVectors(camTween.startTarget, camTween.endTarget, t);
        if (camTween.progress >= 1) camTween = null;
      }

      controls.update();
      officeArch.animateArchitecture(elapsed);
      robotsCtrl.updateRobots(delta, elapsed);
      renderer.render(scene, camera);
      updateProjectedLabels();
    }
    animate();
  } catch {
    if (fallbackEl && fallbackText) {
      fallbackText.textContent = 'Trình duyệt không hỗ trợ WebGL 3D.';
      fallbackEl.classList.remove('hidden');
    }
  }
}

function applyRobotMappingsToScene() {
  const robotToBotName = new Map();
  const activeRobotIds = [];

  for (const bot of currentBots) {
    const rid = currentMap[bot.id];
    if (typeof rid === 'string' && rid.length > 0) {
      robotToBotName.set(rid, bot.name);
      activeRobotIds.push(rid);
    }
  }

  for (const item of robotDomItems) {
    const mappedName = robotToBotName.get(item.id);
    if (mappedName) {
      item.mapped = true;
      item.nameTextEl.textContent = mappedName;
      item.el.classList.remove('unmapped');
    } else {
      item.mapped = false;
      item.nameTextEl.textContent = item.spec.shortName;
      item.el.classList.add('unmapped');
    }
  }

  if (robotsCtrl) {
    robotsCtrl.setActiveRobots(activeRobotIds);
  }
  updatePendingIndicators();
}

async function refreshRobotsState() {
  try {
    const res = await fetch('/api/robots');
    if (!res.ok) return;
    const data = await res.json();
    currentBots = Array.isArray(data.bots) ? data.bots : [];
    currentMap = data.map && typeof data.map === 'object' ? data.map : {};
    if (Array.isArray(data.robots) && data.robots.length > 0) {
      currentRobotsMeta = data.robots;
    }
    applyRobotMappingsToScene();
    chatCtrl?.updateBots(currentBots, isConnectedToMausBot || currentBots.length > 0);
    if (isConnectedToMausBot || currentBots.length > 0) {
      void chatCtrl?.refreshAllPendingCards();
    }
  } catch {
    // Wait for next SSE update
  }
}

function updateMausBotStatusBar(payload) {
  const pill = document.getElementById('mausbot-status');
  const txt = document.getElementById('mausbot-status-text');
  if (!pill || !txt) return;

  pill.classList.remove('status-connected', 'status-idle', 'status-disconnected');

  if (payload?.status === 'connected') {
    isConnectedToMausBot = true;
    const count = Number.isFinite(Number(payload.botCount)) ? Number(payload.botCount) : 0;
    pill.classList.add('status-connected');
    pill.title = `Đã nối OpenMausBot · ${count} bot đang trực`;
    txt.textContent = `${count} bot`;
    officeArch?.drawDefaultSignage?.(`Đã nối OpenMausBot · ${count} bot đang trực`);
    chatCtrl?.setConnected(true);
    void refreshRobotsState();
  } else if (payload?.status === 'disconnected') {
    isConnectedToMausBot = false;
    pill.classList.add('status-disconnected');
    pill.title = 'Mất kết nối OpenMausBot · Đang thử nối lại…';
    txt.textContent = 'Mất nối';
    officeArch?.drawDefaultSignage?.('Mất kết nối OpenMausBot · Đang thử nối lại…');
    chatCtrl?.setConnected(false);
  } else {
    isConnectedToMausBot = false;
    pill.classList.add('status-idle');
    pill.title = 'OpenMausBot chưa mở trên máy này';
    txt.textContent = 'Chưa mở';
    officeArch?.drawDefaultSignage?.('MausBot chưa mở · Hãy mở OpenMausBot trên máy này');
    chatCtrl?.setConnected(false);
  }
}

function handleServerEvent(evt) {
  const { type, payload } = evt || {};
  if (!type) return;

  switch (type) {
    case 'mausbot_status': {
      updateMausBotStatusBar(payload);
      break;
    }

    case 'robots_map_updated': {
      void refreshRobotsState();
      break;
    }

    case 'agent_activity': {
      if (!robotsCtrl || !payload?.robotId) break;
      robotsCtrl.setAgentWorking(payload.robotId, payload.label, payload.mood);
      if (payload.waitingOwner) {
        robotsCtrl.walkToApprovalPillar(payload.robotId, payload.label || 'Chờ Chủ duyệt');
        const item = robotDomById.get(payload.robotId);
        const name = item?.nameTextEl.textContent || payload.robotId;
        setBanner(`${name}: ${payload.label || 'Chờ Chủ duyệt'}`, 6000);
      }
      break;
    }

    case 'mausbot_handoff': {
      if (!robotsCtrl || !payload?.fromRobotId || !payload?.toRobotId) break;
      robotsCtrl.handoffDataBriefcase(payload.fromRobotId, payload.toRobotId, payload.label);
      const fromName = robotDomById.get(payload.fromRobotId)?.nameTextEl.textContent || payload.fromRobotId;
      const toName = robotDomById.get(payload.toRobotId)?.nameTextEl.textContent || payload.toRobotId;
      setBanner(`${fromName} bàn giao sang ${toName}: ${payload.label || ''}`, 5000);
      break;
    }

    case 'mausbot_meeting': {
      if (!robotsCtrl || !Array.isArray(payload?.robotIds)) break;
      robotsCtrl.callRoundtableMeeting(payload.robotIds, payload.topic || 'Họp nhóm');
      setBanner(`Họp bàn tròn: ${payload.topic || 'Phòng nhóm'}`, 5000);
      break;
    }

    case 'cai_doi': {
      void refreshRobotsState();
      void roadmapCtrl?.loadStatus();
      const soBot = Number.isFinite(Number(payload?.soBot)) ? Number(payload.soBot) : 11;
      const soLich = Number.isFinite(Number(payload?.soLichTao)) ? Number(payload.soLichTao) : 0;
      setBanner(`Đã cài đội: ${soBot} bot, ${soLich} lịch mới.`, 6000);
      break;
    }

    case 'chat_message': {
      chatCtrl?.handleChatMessageEvent(payload);
      if (payload?.message?.role && payload.message.role !== 'user') {
        scheduleRoadmapAutoSync();
      }
      break;
    }

    case 'chat_activity': {
      chatCtrl?.handleChatActivityEvent(payload);
      if (payload?.phase === 'request.opened') {
        void chatCtrl?.refreshAllPendingCards();
      } else if (payload?.phase === 'turn.completed') {
        scheduleRoadmapAutoSync();
      }
      break;
    }

    case 'the_da_tra_loi': {
      void chatCtrl?.refreshAllPendingCards();
      break;
    }

    default:
      break;
  }
}

function connectEventStream() {
  const es = new EventSource('/api/events');
  es.onmessage = (msg) => {
    try {
      const parsed = JSON.parse(msg.data);
      handleServerEvent(parsed);
    } catch {
      // Ignore malformed SSE frame
    }
  };
}

// ============================================================================
// ROBOT MAPPING MODAL ("Ghép robot")
// ============================================================================
function renderRobotMapModal() {
  const listEl = document.getElementById('robot-map-list');
  const errEl = document.getElementById('robot-map-error');
  if (!listEl) return;

  while (listEl.firstChild) listEl.removeChild(listEl.firstChild);
  if (errEl) {
    errEl.textContent = '';
    errEl.classList.add('hidden');
  }

  if (currentBots.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'muted-text';
    empty.textContent = isConnectedToMausBot
      ? 'Chưa có bot nào trong OpenMausBot.'
      : 'MausBot chưa mở nên chưa đọc được danh sách bot.';
    listEl.appendChild(empty);
    return;
  }

  for (const bot of currentBots) {
    const row = document.createElement('div');
    row.className = 'map-row';

    const info = document.createElement('div');
    info.className = 'map-bot-info';

    const nameEl = document.createElement('span');
    nameEl.className = 'map-bot-name';
    nameEl.textContent = bot.name;
    info.appendChild(nameEl);

    if (bot.title) {
      const titleEl = document.createElement('span');
      titleEl.className = 'map-bot-title';
      titleEl.textContent = bot.title;
      info.appendChild(titleEl);
    }

    const select = document.createElement('select');
    select.className = 'map-select';
    select.dataset.botId = bot.id;

    const emptyOpt = document.createElement('option');
    emptyOpt.value = '';
    emptyOpt.textContent = 'Không gắn robot';
    select.appendChild(emptyOpt);

    for (const r of currentRobotsMeta) {
      const opt = document.createElement('option');
      opt.value = r.id;
      opt.textContent = r.shortName;
      select.appendChild(opt);
    }

    select.value = currentMap[bot.id] || '';
    row.appendChild(info);
    row.appendChild(select);
    listEl.appendChild(row);
  }
}

async function openRobotMapModal() {
  await refreshRobotsState();
  renderRobotMapModal();
  document.getElementById('robot-map-modal')?.classList.remove('hidden');
}

function closeRobotMapModal() {
  document.getElementById('robot-map-modal')?.classList.add('hidden');
}

const SERVER_ERROR_MESSAGES_VI = {
  FORBIDDEN: 'Máy chủ VanPhongAI vừa khởi động lại. Hãy tải lại trang (F5) rồi lưu lại.',
  INVALID_PATH: 'Đường dẫn yêu cầu không hợp lệ.',
  NOT_FOUND: 'Không tìm thấy đường dẫn lưu bảng ghép trên máy chủ.',
  METHOD_NOT_ALLOWED: 'Phương thức gửi yêu cầu không được máy chủ hỗ trợ.',
  BODY_TOO_LARGE: 'Dữ liệu bảng ghép quá lớn.',
  INTERNAL_ERROR: 'Máy chủ VanPhongAI gặp lỗi nội bộ khi lưu bảng ghép.'
};

function formatSaveRobotMapError(status, rawError) {
  if (status === 403) {
    return 'Máy chủ VanPhongAI vừa khởi động lại. Hãy tải lại trang (F5) rồi lưu lại.';
  }
  const code = typeof rawError === 'string' ? rawError.trim() : '';
  if (code && Object.prototype.hasOwnProperty.call(SERVER_ERROR_MESSAGES_VI, code)) {
    return SERVER_ERROR_MESSAGES_VI[code];
  }
  if (code && !/^[A-Z0-9_]+$/.test(code)) {
    return code;
  }
  return 'Không lưu được cấu hình ghép robot.';
}

async function saveRobotMapFromModal() {
  const errEl = document.getElementById('robot-map-error');
  const saveBtn = document.getElementById('btn-save-map');
  if (errEl) {
    errEl.textContent = '';
    errEl.classList.add('hidden');
  }

  const selects = document.querySelectorAll('#robot-map-list select.map-select');
  const nextMap = {};
  const chosen = new Set();

  for (const sel of selects) {
    const botId = sel.dataset.botId;
    if (!botId) continue;
    const val = sel.value || null;
    if (val) {
      if (chosen.has(val)) {
        if (errEl) {
          errEl.textContent = 'Mỗi robot chỉ được ghép cho một bot. Hãy chọn robot khác.';
          errEl.classList.remove('hidden');
        }
        return;
      }
      chosen.add(val);
    }
    nextMap[botId] = val;
  }

  if (saveBtn) saveBtn.disabled = true;
  try {
    const res = await fetch('/api/robots/save', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-vanphongai-token': TOKEN
      },
      body: JSON.stringify({ map: nextMap })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (errEl) {
        errEl.textContent = formatSaveRobotMapError(res.status, data.error);
        errEl.classList.remove('hidden');
      }
      return;
    }
    currentMap = data.map || nextMap;
    applyRobotMappingsToScene();
    closeRobotMapModal();
    setBanner('Đã lưu bảng ghép robot.');
  } catch {
    if (errEl) {
      errEl.textContent = 'Lỗi kết nối tới máy chủ VanPhongAI.';
      errEl.classList.remove('hidden');
    }
  } finally {
    if (saveBtn) saveBtn.disabled = false;
  }
}

const sceneToolsWrap = document.getElementById('scene-tools');
const sceneToolsBtn = document.getElementById('btn-scene-tools');
const sceneToolsMenu = document.getElementById('scene-tools-menu');

function setSceneToolsOpen(nextOpen) {
  if (!sceneToolsMenu || !sceneToolsBtn) return;
  const open = Boolean(nextOpen);
  sceneToolsMenu.classList.toggle('hidden', !open);
  sceneToolsBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  sceneToolsBtn.classList.toggle('active-toggle', open);
}

sceneToolsBtn?.addEventListener('click', (ev) => {
  ev.stopPropagation();
  const isHidden = sceneToolsMenu?.classList.contains('hidden');
  setSceneToolsOpen(Boolean(isHidden));
});

document.addEventListener('click', (ev) => {
  if (!sceneToolsWrap || sceneToolsMenu?.classList.contains('hidden')) return;
  if (!sceneToolsWrap.contains(ev.target)) {
    setSceneToolsOpen(false);
  }
});

document.getElementById('cam-select')?.addEventListener('change', (ev) => {
  flyCameraTo(ev.target.value);
});

document.getElementById('btn-toggle-labels')?.addEventListener('click', (ev) => {
  const btn = ev.currentTarget;
  const isHidden = labelsLayer?.classList.toggle('labels-hidden');
  btn.classList.toggle('active-toggle', !isHidden);
});

document.getElementById('btn-map-robots')?.addEventListener('click', () => {
  setSceneToolsOpen(false);
  void openRobotMapModal();
});

document.getElementById('btn-close-map-modal')?.addEventListener('click', closeRobotMapModal);
document.getElementById('btn-cancel-map')?.addEventListener('click', closeRobotMapModal);
document.getElementById('btn-save-map')?.addEventListener('click', () => {
  void saveRobotMapFromModal();
});

document.getElementById('btn-close-toast')?.addEventListener('click', () => {
  document.getElementById('live-banner')?.classList.add('hidden');
});

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') {
    setSceneToolsOpen(false);
    closeRobotMapModal();
    roadmapCtrl?.closeModal();
  }
});

document.getElementById('pending-counter-btn')?.addEventListener('click', () => {
  chatCtrl?.openFirstPendingBot();
});

chatCtrl = createChatPanelController({
  token: TOKEN,
  onBanner: (msg, ms) => setBanner(msg, ms),
  onOpenChanged: () => requestAnimationFrame(resize3DStage),
  onPendingChanged: ({ byBotCounts }) => {
    pendingByBotCounts = byBotCounts || {};
    updatePendingIndicators();
  },
  onOpenRoadmapStep: (stepId) => {
    void roadmapCtrl?.openModal(stepId);
  },
  onRoadmapGui: (payload) => roadmapCtrl?.sendGui(payload),
  onRoadmapTick: (payload) => roadmapCtrl?.sendTick(payload),
  onRoadmapHp6: () => roadmapCtrl?.createHp6Schedules(),
  onRoadmapReload: () => roadmapCtrl?.loadStatus()
});
roadmapCtrl = createRoadmapPanelController({
  token: TOKEN,
  onBanner: (msg, ms) => setBanner(msg, ms),
  onOpenBotChat: (botId) => {
    void chatCtrl?.selectBot(botId, { openDrawer: true, focusInput: true, force: true });
  },
  onRobotsChanged: () => {
    void refreshRobotsState();
  },
  onStateChanged: (data) => {
    chatCtrl?.updateRoadmapState(data);
  }
});
init3DScene();
void refreshRobotsState();
connectEventStream();

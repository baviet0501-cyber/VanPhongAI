import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildDaylightGlassOffice } from '/office-ui/scene-architecture.js';
import { createOfficeRobotsController } from '/office-ui/robots-and-motion.js';

const POLL_INTERVAL_MS = 5000;

const ROLE_LABELS_VI = {
  IDLE: 'Đang chờ',
  RUNNING: 'Đang chạy',
  COMPLETED: 'Hoàn tất',
  ERROR: 'Có lỗi'
};

const CAMERA_PRESETS = {
  overview: { pos: new THREE.Vector3(0, 23.5, 27.5), target: new THREE.Vector3(0, 1.0, 0.5) },
  atrium: { pos: new THREE.Vector3(0, 9.5, 11.5), target: new THREE.Vector3(0, 1.4, -5.5) },
  tier1: { pos: new THREE.Vector3(-12.6, 9.2, 3.8), target: new THREE.Vector3(-12.8, 1.2, -8.2) },
  tier2: { pos: new THREE.Vector3(12.6, 9.2, 3.8), target: new THREE.Vector3(12.8, 1.4, -8.8) },
  tier3: { pos: new THREE.Vector3(4.2, 9.5, 16.8), target: new THREE.Vector3(12.8, 1.2, 7.6) },
  tier4: { pos: new THREE.Vector3(-4.2, 9.5, 16.8), target: new THREE.Vector3(-12.8, 1.2, 7.6) }
};

let sceneReady = false;
let sceneInitAttempted = false;
let officeArch = null;
let robotsCtrl = null;
let camera = null;
let controls = null;
let renderer = null;
let camTween = null;

function init3DScene() {
  const canvasWrap = document.getElementById('canvas-wrap');
  const fallbackEl = document.getElementById('scene-fallback');
  const fallbackText = document.getElementById('scene-fallback-text');
  if (!canvasWrap) return;

  try {
    const width = Math.max(300, canvasWrap.clientWidth || window.innerWidth);
    const height = Math.max(260, canvasWrap.clientHeight || 420);

    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'default' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;
    canvasWrap.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(42, width / height, 0.2, 220);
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

    const resizeScene = () => {
      if (!renderer || !camera || !canvasWrap) return;
      const w = Math.max(300, canvasWrap.clientWidth);
      const h = Math.max(260, canvasWrap.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', resizeScene);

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
    }
    animate();
    sceneReady = true;
  } catch (err) {
    if (fallbackEl && fallbackText) {
      fallbackText.textContent =
        'Trình duyệt không hỗ trợ WebGL 3D — đang hiển thị chế độ bảng tổng hợp chỉ đọc.';
      fallbackEl.classList.remove('hidden');
    }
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

function formatVnd(amount) {
  if (amount === null || amount === undefined || !Number.isFinite(Number(amount))) {
    return 'Chưa đặt';
  }
  return `${Number(amount).toLocaleString('vi-VN')} đ`;
}

function formatTime(iso) {
  if (!iso) return 'Chưa có';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('vi-VN');
}

function isSafeHttpUrl(raw) {
  if (typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function clearElement(el) {
  while (el.firstChild) {
    el.removeChild(el.firstChild);
  }
}

function addEmptyNote(container, message) {
  const note = document.createElement('p');
  note.className = 'muted-text';
  note.textContent = message;
  container.appendChild(note);
}

function renderSnapshot(snapshot) {
  const brand = snapshot.activeBrand;
  const brandNameEl = document.getElementById('brand-name');
  const brandSubEl = document.getElementById('brand-sub');
  const brandDotEl = document.getElementById('brand-dot');
  const syncEl = document.getElementById('last-sync-text');

  if (brand) {
    brandNameEl.textContent = brand.name;
    brandSubEl.textContent = `Phễu: ${brand.industryPack} · ${brand.skuCount} SKU · Chỉ đọc`;
    const safeHex = /^#[0-9A-Fa-f]{6}$/.test(brand.primaryHex || '') ? brand.primaryHex : '#2563EB';
    document.documentElement.style.setProperty('--brand-primary', safeHex);
    if (brandDotEl) brandDotEl.style.background = safeHex;
  } else {
    brandNameEl.textContent = 'VanPhongAI · Chưa mở thương hiệu';
    brandSubEl.textContent = 'Chế độ chỉ đọc (Cập nhật mỗi 5 giây)';
  }

  if (syncEl) {
    syncEl.textContent = `Đồng bộ lúc: ${formatTime(snapshot.generatedAt)}`;
  }

  // Lazy-initialize 3D scene only after authenticated snapshot arrives (avoids GPU/CPU work behind login modal)
  const sceneSection = document.getElementById('scene-section');
  const hideScene = Boolean(snapshot.hiddenSections?.scene3d);
  if (sceneSection) {
    sceneSection.classList.toggle('hidden', hideScene);
  }
  if (!hideScene && !sceneReady && !sceneInitAttempted) {
    sceneInitAttempted = true;
    init3DScene();
  }
  if (!hideScene && sceneReady && officeArch && brand) {
    officeArch.applyBrandThemeToOffice({
      brandContext: {
        brandSlug: brand.slug,
        brandName: brand.name,
        complianceLevel: brand.complianceLevel,
        products: Array.from({ length: brand.skuCount || 0 }),
        voiceAndVisuals: { hexColors: { primary: brand.primaryHex } },
        funnelBlueprint: { industryPack: brand.industryPack, persuasionFrameworks: ['PAS'] }
      },
      ownerInbox: { escalations: [] },
      brainLint: { clean: true },
      historySnapshotCount: 0,
      latestAdsDiagnostics: null,
      pausedDrafts: Array.from({ length: snapshot.posts?.pendingDraftsCount || 0 }),
      chatKbSummary: null
    });
  }

  // 1. Roles
  const cardRoles = document.getElementById('card-roles');
  const rolesListEl = document.getElementById('roles-list');
  const rolesPill = document.getElementById('roles-summary-pill');
  if (!snapshot.roles) {
    cardRoles.classList.add('hidden');
  } else {
    cardRoles.classList.remove('hidden');
    clearElement(rolesListEl);
    const activeCount = snapshot.roles.filter((r) => r.status === 'RUNNING' || r.status === 'COMPLETED').length;
    rolesPill.textContent = `${activeCount}/${snapshot.roles.length}`;

    for (const role of snapshot.roles) {
      const row = document.createElement('div');
      row.className = 'role-row';

      const top = document.createElement('div');
      top.className = 'role-row-top';

      const nameEl = document.createElement('span');
      nameEl.className = 'role-name';
      nameEl.textContent = `${role.label} (${role.roleId})`;

      const statusEl = document.createElement('span');
      const statusCode = ROLE_LABELS_VI[role.status] ? role.status : 'IDLE';
      statusEl.className = `status-pill status-${statusCode}`;
      statusEl.textContent = ROLE_LABELS_VI[statusCode];

      top.appendChild(nameEl);
      top.appendChild(statusEl);

      const stepEl = document.createElement('div');
      stepEl.className = 'role-step';
      stepEl.textContent = role.currentStep || 'Đang chờ';

      const timeEl = document.createElement('div');
      timeEl.className = 'role-time';
      timeEl.textContent = role.lastRunAt ? `Chạy gần nhất: ${formatTime(role.lastRunAt)}` : 'Chưa chạy';

      row.appendChild(top);
      row.appendChild(stepEl);
      row.appendChild(timeEl);
      rolesListEl.appendChild(row);
    }
  }

  // 2. Ads summary
  const cardAds = document.getElementById('card-ads');
  if (!snapshot.ads) {
    cardAds.classList.add('hidden');
  } else {
    cardAds.classList.remove('hidden');
    document.getElementById('ads-active-pill').textContent = `${snapshot.ads.activeCampaignsCount} đang chạy`;
    document.getElementById('ads-active-count').textContent = String(snapshot.ads.activeCampaignsCount);
    document.getElementById('ads-spend-total').textContent = formatVnd(snapshot.ads.totalSpendVnd);
    document.getElementById('ads-daily-cap').textContent = formatVnd(snapshot.ads.dailyCapVnd);
    document.getElementById('ads-total-cap').textContent = formatVnd(snapshot.ads.totalCapVnd);
  }

  // 3. Posts
  const cardPosts = document.getElementById('card-posts');
  const postsListEl = document.getElementById('posts-list');
  if (!snapshot.posts) {
    cardPosts.classList.add('hidden');
  } else {
    cardPosts.classList.remove('hidden');
    clearElement(postsListEl);
    document.getElementById('drafts-pending-pill').textContent = `${snapshot.posts.pendingDraftsCount} nháp chờ`;

    if (snapshot.posts.published.length === 0) {
      addEmptyNote(postsListEl, 'Chưa có bài viết nào được đăng.');
    } else {
      for (const post of snapshot.posts.published) {
        const item = document.createElement('div');
        item.className = 'list-item';

        const titleEl = document.createElement('strong');
        titleEl.textContent = post.title;

        const timeEl = document.createElement('span');
        timeEl.className = 'muted-text';
        timeEl.textContent = formatTime(post.publishedAt);

        item.appendChild(titleEl);
        item.appendChild(timeEl);

        if (isSafeHttpUrl(post.postUrl)) {
          const link = document.createElement('a');
          link.href = post.postUrl;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.textContent = post.postUrl;
          item.appendChild(link);
        }
        postsListEl.appendChild(item);
      }
    }
  }

  // 4. Timeline
  const cardTimeline = document.getElementById('card-timeline');
  const timelineListEl = document.getElementById('timeline-list');
  if (!snapshot.timeline) {
    cardTimeline.classList.add('hidden');
  } else {
    cardTimeline.classList.remove('hidden');
    clearElement(timelineListEl);
    document.getElementById('timeline-count-pill').textContent = String(snapshot.timeline.length);

    if (snapshot.timeline.length === 0) {
      addEmptyNote(timelineListEl, 'Chưa có sự kiện nào.');
    } else {
      for (const evt of snapshot.timeline) {
        const item = document.createElement('div');
        item.className = 'list-item';

        const titleEl = document.createElement('span');
        titleEl.textContent = evt.title;

        const tsEl = document.createElement('span');
        tsEl.className = 'muted-text';
        tsEl.textContent = formatTime(evt.timestamp);

        item.appendChild(titleEl);
        item.appendChild(tsEl);
        timelineListEl.appendChild(item);
      }
    }
  }

  // 5. Competitors
  const cardCompetitors = document.getElementById('card-competitors');
  const compListEl = document.getElementById('competitors-list');
  if (!snapshot.competitors) {
    cardCompetitors.classList.add('hidden');
  } else {
    cardCompetitors.classList.remove('hidden');
    clearElement(compListEl);
    document.getElementById('competitors-count-pill').textContent = String(snapshot.competitors.length);

    if (snapshot.competitors.length === 0) {
      addEmptyNote(compListEl, 'Chưa có đối thủ theo dõi.');
    } else {
      for (const domain of snapshot.competitors) {
        const chip = document.createElement('span');
        chip.className = 'domain-chip';
        chip.textContent = domain;
        compListEl.appendChild(chip);
      }
    }
  }

  // 6. News
  const cardNews = document.getElementById('card-news');
  const newsListEl = document.getElementById('news-list');
  if (!snapshot.news) {
    cardNews.classList.add('hidden');
  } else {
    cardNews.classList.remove('hidden');
    clearElement(newsListEl);
    document.getElementById('news-date-pill').textContent = snapshot.news.dateUtc7 || '--';

    if (snapshot.news.items.length === 0) {
      addEmptyNote(newsListEl, 'Chưa có bản tin hôm nay.');
    } else {
      for (const newsItem of snapshot.news.items) {
        const row = document.createElement('div');
        row.className = 'list-item';

        const titleEl = document.createElement('strong');
        titleEl.textContent = newsItem.title;
        row.appendChild(titleEl);

        if (isSafeHttpUrl(newsItem.url)) {
          const link = document.createElement('a');
          link.href = newsItem.url;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.textContent = newsItem.url;
          row.appendChild(link);
        }
        newsListEl.appendChild(row);
      }
    }
  }
}

let pollTimer = null;
let isPollingEnabled = false;

function showLoginOverlay(show) {
  const overlay = document.getElementById('login-overlay');
  const btnLogout = document.getElementById('btn-logout');
  if (overlay) overlay.classList.toggle('hidden', !show);
  if (btnLogout) btnLogout.classList.toggle('hidden', show);
}

function showForbiddenOverlay(message) {
  const overlay = document.getElementById('forbidden-overlay');
  const msgEl = document.getElementById('forbidden-message');
  if (msgEl) msgEl.textContent = message;
  if (overlay) overlay.classList.remove('hidden');
}

async function fetchSnapshotOnce() {
  if (document.hidden) return;
  try {
    const res = await fetch('/viewer/api/snapshot', {
      method: 'GET',
      credentials: 'same-origin'
    });
    if (res.status === 401) {
      stopPolling();
      showLoginOverlay(true);
      return;
    }
    if (res.status === 403) {
      stopPolling();
      showForbiddenOverlay('Truy cập bị từ chối (403). Cần xác thực qua Cloudflare Access.');
      return;
    }
    if (!res.ok) return;
    const data = await res.json();
    showLoginOverlay(false);
    renderSnapshot(data);
  } catch {
    // Transient network error; next 5s poll will retry
  }
}

function startPolling() {
  if (pollTimer) clearInterval(pollTimer);
  isPollingEnabled = true;
  pollTimer = setInterval(() => {
    if (!document.hidden && isPollingEnabled) {
      void fetchSnapshotOnce();
    }
  }, POLL_INTERVAL_MS);
}

function stopPolling() {
  isPollingEnabled = false;
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && isPollingEnabled) {
    void fetchSnapshotOnce();
  }
});

document.getElementById('cam-select')?.addEventListener('change', (ev) => {
  flyCameraTo(ev.target.value);
});

document.getElementById('login-form')?.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const userInput = document.getElementById('login-username');
  const passInput = document.getElementById('login-password');
  const errEl = document.getElementById('login-error');
  const submitBtn = document.getElementById('btn-login-submit');

  if (errEl) {
    errEl.textContent = '';
    errEl.classList.add('hidden');
  }
  if (submitBtn) submitBtn.disabled = true;

  try {
    const res = await fetch('/viewer/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: userInput?.value || '',
        password: passInput?.value || ''
      })
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (errEl) {
        errEl.textContent = body.message || 'Đăng nhập thất bại.';
        errEl.classList.remove('hidden');
      }
      return;
    }
    if (passInput) passInput.value = '';
    showLoginOverlay(false);
    startPolling();
    await fetchSnapshotOnce();
  } catch {
    if (errEl) {
      errEl.textContent = 'Không thể kết nối máy chủ trang xem.';
      errEl.classList.remove('hidden');
    }
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
});

document.getElementById('btn-logout')?.addEventListener('click', async () => {
  stopPolling();
  await fetch('/viewer/logout', {
    method: 'POST',
    credentials: 'same-origin'
  }).catch(() => undefined);
  showLoginOverlay(true);
});

startPolling();
void fetchSnapshotOnce();

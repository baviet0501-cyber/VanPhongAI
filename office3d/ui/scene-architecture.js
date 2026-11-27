import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

let cachedContactShadowTex = null;

/**
 * Shared soft radial-gradient contact shadow texture (zero shadow-map cost, grounds furniture & robots).
 */
export function getSharedContactShadowTexture() {
  if (cachedContactShadowTex) return cachedContactShadowTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.36)');
  grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.14)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  cachedContactShadowTex = new THREE.CanvasTexture(canvas);
  return cachedContactShadowTex;
}

function createLightOakTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // Rich warm honey-oak wood tones so Pearl-White Robots & Glass pop with crisp contrast!
  ctx.fillStyle = '#cfa97e';
  ctx.fillRect(0, 0, 512, 512);

  const plankCount = 10;
  const plankH = 512 / plankCount;
  const tones = ['#d4b087', '#c8a175', '#d8b790', '#c29a6d'];

  for (let r = 0; r < plankCount; r++) {
    const y = r * plankH;
    ctx.fillStyle = tones[r % tones.length];
    ctx.fillRect(0, y, 512, plankH - 2);

    ctx.fillStyle = 'rgba(92, 60, 30, 0.10)';
    for (let g = 0; g < 5; g++) {
      ctx.fillRect(0, y + g * 9 + 4, 512, 1.4);
    }

    ctx.fillStyle = 'rgba(78, 50, 24, 0.24)';
    ctx.fillRect(0, y + plankH - 2, 512, 2);
    const jointX = ((r * 197) % 410) + 48;
    ctx.fillRect(jointX, y, 2, plankH);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createLimestoneTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // Cool architectural honed slate-stone for corridors (no white glare)
  ctx.fillStyle = '#d5dde7';
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = 'rgba(71, 85, 105, 0.24)';
  ctx.lineWidth = 2;
  const step = 128;
  for (let i = 0; i <= 512; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a realistic high-tech dark UI dashboard texture for curved workstation monitors.
 */
function createMonitorDashboardTexture(accentHex = '#2563eb') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const g = canvas.getContext('2d');

  g.fillStyle = '#0b1120';
  g.fillRect(0, 0, 512, 256);

  // Top Header Bar
  g.fillStyle = accentHex;
  g.fillRect(0, 0, 512, 10);

  // Left Sidebar UI Cards
  g.fillStyle = '#1e293b';
  g.beginPath();
  g.roundRect(16, 26, 130, 210, 10);
  g.fill();

  g.fillStyle = '#475569';
  for (let i = 0; i < 6; i++) {
    g.fillRect(30, 46 + i * 28, i % 2 === 0 ? 96 : 72, 10);
  }

  // Main Analytics Chart Card
  g.fillStyle = '#131c31';
  g.beginPath();
  g.roundRect(162, 26, 334, 122, 10);
  g.fill();

  // Bar/Wave Chart in Accent Color
  g.fillStyle = accentHex;
  const heights = [42, 64, 52, 84, 76, 94, 68, 98, 88, 102];
  heights.forEach((bh, idx) => {
    g.beginPath();
    g.roundRect(182 + idx * 30, 134 - bh * 0.85, 18, bh * 0.85, 4);
    g.fill();
  });

  // Bottom Dual KPI Widgets
  g.fillStyle = '#1e293b';
  g.beginPath();
  g.roundRect(162, 162, 160, 74, 10);
  g.roundRect(336, 162, 160, 74, 10);
  g.fill();

  g.fillStyle = '#38bdf8';
  g.fillRect(180, 182, 90, 12);
  g.fillStyle = '#34d399';
  g.fillRect(354, 182, 104, 12);

  g.fillStyle = '#94a3b8';
  g.fillRect(180, 206, 120, 8);
  g.fillRect(354, 206, 112, 8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createDynamicBoardMesh(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = Math.round(1024 * (height / width));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;

  const group = new THREE.Group();
  const bezel = new THREE.Mesh(
    new RoundedBoxGeometry(width + 0.18, height + 0.18, 0.1, 3, 0.03),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.25, metalness: 0.82 })
  );
  bezel.castShadow = true;
  group.add(bezel);

  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ map: texture })
  );
  screen.position.z = 0.054;
  group.add(screen);

  return { group, canvas, texture, screen };
}

/**
 * Apple-Park style Anodized Silver-Champagne Framed Refractive Glass Partition.
 */
function createFramedGlassWall(length, height = 3.4) {
  const group = new THREE.Group();

  const silverFrameMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.28,
    metalness: 0.72
  });
  const oakTopMat = new THREE.MeshStandardMaterial({
    color: 0x8b5e34,
    roughness: 0.45,
    metalness: 0.08
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xbae6fd,
    metalness: 0.05,
    roughness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    transparent: true,
    opacity: 0.28,
    depthWrite: false
  });

  // Top Warm-Oak & Silver Cornice Rail
  const topOak = new THREE.Mesh(new RoundedBoxGeometry(length, 0.075, 0.11, 2, 0.015), oakTopMat);
  topOak.position.y = height - 0.038;
  topOak.castShadow = true;
  group.add(topOak);

  const topSilver = new THREE.Mesh(new THREE.BoxGeometry(length, 0.035, 0.095), silverFrameMat);
  topSilver.position.y = height - 0.09;
  group.add(topSilver);

  // Bottom Brushed Silver Baseboard Rail
  const railBot = new THREE.Mesh(new RoundedBoxGeometry(length, 0.075, 0.1, 2, 0.015), silverFrameMat);
  railBot.position.y = 0.038;
  railBot.castShadow = true;
  group.add(railBot);

  const glassPane = new THREE.Mesh(
    new THREE.BoxGeometry(Math.max(0.1, length - 0.05), height - 0.18, 0.024),
    glassMat
  );
  glassPane.position.y = height / 2;
  group.add(glassPane);

  // Subtle Architectural Etched Privacy Stripes at waist height
  for (const py of [1.08, 1.24]) {
    const etched = new THREE.Mesh(
      new THREE.BoxGeometry(Math.max(0.1, length - 0.06), 0.07, 0.03),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.48, depthWrite: false })
    );
    etched.position.y = py;
    group.add(etched);
  }

  const mullionStep = 2.6;
  const count = Math.max(1, Math.round(length / mullionStep));
  for (let i = 0; i <= count; i++) {
    const x = -length / 2 + (i * length) / count;
    const post = new THREE.Mesh(new RoundedBoxGeometry(0.055, height, 0.095, 2, 0.012), silverFrameMat);
    post.position.set(x, height / 2, 0);
    post.castShadow = true;
    group.add(post);
  }

  return group;
}

/**
 * Beveled Curved Executive/Specialist Workstation with Live Dashboard Monitors & Contact Shadow.
 */
export function createCurvedWorkstation({
  accentHex = '#2563eb',
  tripleMonitor = false,
  isExecutive = false
} = {}) {
  const group = new THREE.Group();
  const shadowTex = getSharedContactShadowTexture();

  const deskW = isExecutive ? 2.65 : 2.15;
  const deskD = isExecutive ? 1.08 : 0.94;

  const topMat = new THREE.MeshPhysicalMaterial({
    color: isExecutive ? 0xfefce8 : 0xf8fafc,
    roughness: 0.22,
    metalness: 0.04,
    clearcoat: 0.65,
    clearcoatRoughness: 0.18
  });
  const legMat = new THREE.MeshStandardMaterial({
    color: isExecutive ? 0xd97706 : 0xcbd5e1,
    roughness: 0.24,
    metalness: 0.85
  });
  const uiTex = createMonitorDashboardTexture(accentHex);
  const screenFrontMat = new THREE.MeshStandardMaterial({
    map: uiTex,
    emissive: new THREE.Color(accentHex),
    emissiveMap: uiTex,
    emissiveIntensity: 0.42,
    roughness: 0.16,
    metalness: 0.2
  });
  const monitorChassisMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.26,
    metalness: 0.8
  });

  // Grounding Contact Shadow under Desk + Chair
  const deskShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(deskW + 0.7, deskD + 1.3),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
  );
  deskShadow.rotation.x = -Math.PI / 2;
  deskShadow.position.set(0, 0.008, 0.34);
  group.add(deskShadow);

  // Beveled Desktop
  const deskTop = new THREE.Mesh(new RoundedBoxGeometry(deskW, 0.068, deskD, 3, 0.024), topMat);
  deskTop.position.set(0, 0.76, 0.68);
  deskTop.castShadow = true;
  deskTop.receiveShadow = true;
  group.add(deskTop);

  // Glowing Front Rim Strip
  const accentEdge = new THREE.Mesh(
    new RoundedBoxGeometry(deskW - 0.06, 0.022, 0.028, 2, 0.008),
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(accentHex),
      emissive: new THREE.Color(accentHex),
      emissiveIntensity: 1.35
    })
  );
  accentEdge.position.set(0, 0.76, 0.68 + deskD / 2 + 0.006);
  group.add(accentEdge);

  for (const lx of [-deskW * 0.42, deskW * 0.42]) {
    const leg = new THREE.Mesh(new RoundedBoxGeometry(0.065, 0.74, deskD * 0.78, 2, 0.018), legMat);
    leg.position.set(lx, 0.37, 0.68);
    leg.castShadow = true;
    group.add(leg);
  }

  // Center Ultrawide Monitor with Beveled Chassis + Live UI Screen
  const monitorArm = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.055, 0.36, 16), legMat);
  monitorArm.position.set(0, 0.96, 0.94);
  group.add(monitorArm);

  function buildMonitorPanel(w, h) {
    const mGroup = new THREE.Group();
    const back = new THREE.Mesh(new RoundedBoxGeometry(w + 0.04, h + 0.04, 0.032, 2, 0.01), monitorChassisMat);
    back.castShadow = true;
    mGroup.add(back);
    // Screen faces -Z toward the seated robot at local Z=0!
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), screenFrontMat);
    face.position.z = -0.018;
    face.rotation.y = Math.PI;
    mGroup.add(face);
    // Subtle brand logo LED on the back of monitor (visible to visitors looking through glass!)
    const backGlow = new THREE.Mesh(
      new THREE.CircleGeometry(0.045, 20),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(accentHex),
        emissive: new THREE.Color(accentHex),
        emissiveIntensity: 1.4
      })
    );
    backGlow.position.z = 0.018;
    mGroup.add(backGlow);
    return mGroup;
  }

  const centerMon = buildMonitorPanel(isExecutive ? 1.08 : 0.92, isExecutive ? 0.52 : 0.46);
  centerMon.position.set(0, 1.18, 0.91);
  group.add(centerMon);

  const sideOffsets = tripleMonitor ? [-0.88, 0.88] : [-0.76];
  for (const sx of sideOffsets) {
    const sideMon = buildMonitorPanel(0.64, 0.44);
    sideMon.position.set(sx * (isExecutive ? 1.12 : 1.0), 1.17, 0.81);
    sideMon.rotation.y = sx < 0 ? -0.34 : 0.34;
    group.add(sideMon);
  }

  // Sleek Magic Keyboard & Mousepad
  const deskPad = new THREE.Mesh(
    new RoundedBoxGeometry(0.76, 0.008, 0.3, 2, 0.003),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 })
  );
  deskPad.position.set(0, 0.798, 0.48);
  group.add(deskPad);

  const kb = new THREE.Mesh(
    new RoundedBoxGeometry(0.42, 0.014, 0.14, 2, 0.004),
    new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.25, metalness: 0.5 })
  );
  kb.position.set(-0.06, 0.806, 0.48);
  group.add(kb);

  // Sculpted Herman-Miller / Apple Studio Ergonomic Task Chair
  const chairStar = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.035, 24), legMat);
  chairStar.position.set(0, 0.02, -0.1);
  group.add(chairStar);

  const chairPiston = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.42, 14), legMat);
  chairPiston.position.set(0, 0.23, -0.1);
  group.add(chairPiston);

  const chairMat = new THREE.MeshPhysicalMaterial({
    color: isExecutive ? 0xfef3c7 : 0xf8fafc,
    roughness: 0.32,
    clearcoat: 0.4
  });
  const seat = new THREE.Mesh(new RoundedBoxGeometry(0.56, 0.065, 0.52, 3, 0.025), chairMat);
  seat.position.set(0, 0.45, -0.08);
  seat.castShadow = true;
  group.add(seat);

  const backrest = new THREE.Mesh(
    new RoundedBoxGeometry(0.52, isExecutive ? 0.74 : 0.58, 0.065, 3, 0.025),
    chairMat
  );
  backrest.position.set(0, isExecutive ? 0.85 : 0.77, -0.33);
  backrest.rotation.x = -0.08;
  backrest.castShadow = true;
  group.add(backrest);

  return { group, accentEdge, screenMat: screenFrontMat };
}

/**
 * Designer Botanical Ficus/Monstera Planter (replaces primitive green sphere tree).
 */
function createDesignerBotanicalPlanter(x, z, scale = 1) {
  const group = new THREE.Group();
  const shadowTex = getSharedContactShadowTexture();

  const blob = new THREE.Mesh(
    new THREE.PlaneGeometry(1.3 * scale, 1.3 * scale),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.008;
  group.add(blob);

  const potMat = new THREE.MeshPhysicalMaterial({
    color: 0xf8fafc,
    roughness: 0.28,
    clearcoat: 0.55
  });
  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42 * scale, 0.33 * scale, 0.58 * scale, 28),
    potMat
  );
  pot.position.y = 0.29 * scale;
  pot.castShadow = true;
  pot.receiveShadow = true;
  group.add(pot);

  const brassRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.42 * scale, 0.018 * scale, 12, 32),
    new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.85, roughness: 0.22 })
  );
  brassRim.rotation.x = Math.PI / 2;
  brassRim.position.y = 0.58 * scale;
  group.add(brassRim);

  const pebbles = new THREE.Mesh(
    new THREE.CylinderGeometry(0.39 * scale, 0.39 * scale, 0.04, 20),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85 })
  );
  pebbles.position.y = 0.56 * scale;
  group.add(pebbles);

  // Multi-stem sculptural branches + layered flat botanical leaves
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x6b4f3a, roughness: 0.8 });
  const leafDark = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.42 });
  const leafLight = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.38 });

  const mainStem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032 * scale, 0.052 * scale, 1.15 * scale, 12),
    stemMat
  );
  mainStem.position.y = 1.05 * scale;
  mainStem.castShadow = true;
  group.add(mainStem);

  const leafCount = 14;
  for (let i = 0; i < leafCount; i++) {
    const goldenAngle = i * 2.39996;
    const tierY = (0.82 + (i / leafCount) * 0.95) * scale;
    const spread = (0.16 + Math.sin((i / leafCount) * Math.PI) * 0.28) * scale;

    const leaf = new THREE.Mesh(
      new THREE.SphereGeometry(0.22 * scale, 14, 10),
      i % 2 === 0 ? leafDark : leafLight
    );
    // Flatten into realistic ficus/olive leaf blade!
    leaf.scale.set(0.68, 0.16, 1.35);
    leaf.position.set(Math.cos(goldenAngle) * spread, tierY, Math.sin(goldenAngle) * spread);
    leaf.rotation.y = -goldenAngle + Math.PI / 2;
    leaf.rotation.x = 0.32 - (i / leafCount) * 0.22;
    leaf.castShadow = true;
    group.add(leaf);
  }

  group.position.set(x, 0, z);
  return group;
}

/**
 * Sleek Beveled 3D Bowtie Ribbon Sculpture mounted on a Walnut Slat Feature Panel (replaces primitive cones).
 */
function createArchitecturalBowtieEmblem() {
  const group = new THREE.Group();

  // Walnut Acoustic Slat Backing Plaque
  const plaque = new THREE.Mesh(
    new RoundedBoxGeometry(2.35, 0.96, 0.06, 3, 0.025),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.5 })
  );
  plaque.castShadow = true;
  group.add(plaque);

  for (let s = -9; s <= 9; s++) {
    const slat = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.84, 0.025),
      new THREE.MeshStandardMaterial({ color: 0x9a6b44, roughness: 0.48 })
    );
    slat.position.set(s * 0.115, 0, 0.035);
    group.add(slat);
  }

  // Smooth Beveled Extruded Bowtie Wings
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0.06, 0);
  wingShape.quadraticCurveTo(0.45, 0.34, 0.82, 0.28);
  wingShape.quadraticCurveTo(0.92, 0, 0.82, -0.28);
  wingShape.quadraticCurveTo(0.45, -0.34, 0.06, 0);

  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    steps: 1,
    depth: 0.06,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.025,
    bevelSegments: 4
  });

  const wingMat = new THREE.MeshPhysicalMaterial({
    color: 0x06b6d4,
    emissive: 0x0891b2,
    emissiveIntensity: 0.55,
    roughness: 0.15,
    metalness: 0.45,
    clearcoat: 1.0
  });

  const rightWing = new THREE.Mesh(wingGeo, wingMat);
  rightWing.position.set(0, 0, 0.055);
  group.add(rightWing);

  const leftWing = new THREE.Mesh(wingGeo, wingMat);
  leftWing.rotation.z = Math.PI;
  leftWing.position.set(0, 0, 0.055);
  group.add(leftWing);

  // Champagne-Gold Central Knot Ring
  const knotRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.13, 0.042, 18, 36),
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.85,
      metalness: 0.9,
      roughness: 0.16
    })
  );
  knotRing.position.set(0, 0, 0.095);
  group.add(knotRing);

  return { group, knotRing };
}

/**
 * Builds the upgraded PBR Apple-Park Daylight Glass Office with IBL reflections, Skylights & CAO Executive Dais.
 */
export function buildDaylightGlassOffice(scene, renderer) {
  const root = new THREE.Group();
  scene.add(root);

  const interactables = [];
  const brandStripMaterials = [];
  const shadowTex = getSharedContactShadowTexture();

  // 1. Calibrated Studio IBL & Sunlight (Zero fog washout, zero floor overexposure!)
  if (renderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.36;
    pmrem.dispose();
  }

  // Pleasant architectural cool-slate sky backdrop so the warm oak & glass building pops at ALL zoom levels!
  scene.background = new THREE.Color(0xcbd5e1);
  scene.fog = null;

  const hemiLight = new THREE.HemisphereLight(0xf8fafc, 0x94a3b8, 0.42);
  hemiLight.position.set(0, 28, 0);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff7ed, 1.18);
  sunLight.position.set(18, 29, 17);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 4;
  sunLight.shadow.camera.far = 76;
  sunLight.shadow.camera.left = -25;
  sunLight.shadow.camera.right = 25;
  sunLight.shadow.camera.top = 21;
  sunLight.shadow.camera.bottom = -21;
  sunLight.shadow.normalBias = 0.02;
  sunLight.shadow.bias = -0.0001;
  sunLight.shadow.intensity = 0.72;
  scene.add(sunLight);

  // 2. Courtyard & Beveled Architectural Basalt-Framed Podium
  const outerGround = new THREE.Mesh(
    new THREE.PlaneGeometry(220, 220),
    new THREE.MeshStandardMaterial({ color: 0xbac6d4, roughness: 0.94 })
  );
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.24;
  outerGround.receiveShadow = true;
  root.add(outerGround);

  // Dark Architectural Slate Plinth Framing the Office Perimeter (sharp silhouette contrast!)
  const basaltPlinth = new THREE.Mesh(
    new RoundedBoxGeometry(41.2, 0.22, 31.2, 3, 0.06),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.65, metalness: 0.15 })
  );
  basaltPlinth.position.y = -0.21;
  basaltPlinth.receiveShadow = true;
  root.add(basaltPlinth);

  const limestoneTex = createLimestoneTexture();
  const oakTex = createLightOakTexture();

  const podiumBase = new THREE.Mesh(
    new RoundedBoxGeometry(39.8, 0.28, 29.8, 3, 0.06),
    new THREE.MeshStandardMaterial({ map: limestoneTex, roughness: 0.58, metalness: 0.04 })
  );
  podiumBase.position.y = -0.14;
  podiumBase.receiveShadow = true;
  root.add(podiumBase);

  const brandEdgeMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    emissive: 0x2563eb,
    emissiveIntensity: 1.25,
    roughness: 0.2
  });
  brandStripMaterials.push(brandEdgeMat);

  const podiumTrimFront = new THREE.Mesh(new THREE.BoxGeometry(39.6, 0.05, 0.07), brandEdgeMat);
  podiumTrimFront.position.set(0, -0.01, 14.91);
  root.add(podiumTrimFront);

  // Warm Light-Oak Parquet Inlays
  const oakMat = new THREE.MeshPhysicalMaterial({
    map: oakTex,
    roughness: 0.36,
    metalness: 0.02,
    clearcoat: 0.28,
    clearcoatRoughness: 0.35
  });
  const oakZones = [
    { x: 0, z: 0, w: 12.8, d: 26.4 },
    { x: -12.6, z: -7.2, w: 11.1, d: 11.9 },
    { x: 12.6, z: -7.2, w: 11.1, d: 11.9 },
    { x: 12.6, z: 7.2, w: 11.1, d: 11.9 },
    { x: -12.6, z: 7.2, w: 11.1, d: 11.9 }
  ];
  for (const oz of oakZones) {
    const patch = new THREE.Mesh(new THREE.PlaneGeometry(oz.w, oz.d), oakMat);
    patch.rotation.x = -Math.PI / 2;
    patch.position.set(oz.x, 0.006, oz.z);
    patch.receiveShadow = true;
    root.add(patch);
  }

  // Subtle Glowing Floor Guide Strips Linking Atrium <-> 4 ALL1 Suites
  const floorGuideCoords = [
    { x: -5.2, z: -6.8, w: 3.6, d: 0.08 },
    { x: 5.2, z: -6.8, w: 3.6, d: 0.08 },
    { x: 5.2, z: 6.8, w: 3.6, d: 0.08 },
    { x: -5.2, z: 6.8, w: 3.6, d: 0.08 }
  ];
  for (const fg of floorGuideCoords) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(fg.w, fg.d), brandEdgeMat);
    line.rotation.x = -Math.PI / 2;
    line.position.set(fg.x, 0.011, fg.z);
    root.add(line);
  }

  // 3. CAO Sovereign Raised Marble & 24K Gold Dais at (0, 0, -9.2)
  const caoDaisGroup = new THREE.Group();
  caoDaisGroup.position.set(0, 0, -9.2);
  root.add(caoDaisGroup);

  const daisStep1 = new THREE.Mesh(
    new THREE.CylinderGeometry(3.15, 3.25, 0.11, 48),
    new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.18, clearcoat: 0.7 })
  );
  daisStep1.position.y = 0.055;
  daisStep1.receiveShadow = true;
  caoDaisGroup.add(daisStep1);

  const daisGoldRim1 = new THREE.Mesh(
    new THREE.TorusGeometry(3.2, 0.026, 12, 64),
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.35,
      metalness: 0.88,
      roughness: 0.18
    })
  );
  daisGoldRim1.rotation.x = Math.PI / 2;
  daisGoldRim1.position.y = 0.105;
  caoDaisGroup.add(daisGoldRim1);

  const daisStep2 = new THREE.Mesh(
    new THREE.CylinderGeometry(2.55, 2.65, 0.11, 48),
    new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.15, clearcoat: 0.85 })
  );
  daisStep2.position.y = 0.165;
  daisStep2.receiveShadow = true;
  caoDaisGroup.add(daisStep2);

  // 4. Anodized Silver-Champagne Framed Glass Walls & Corner Columns
  function addGlassSegment(x1, z1, x2, z2) {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const seg = createFramedGlassWall(len, 3.4);
    seg.position.set((x1 + x2) / 2, 0, (z1 + z2) / 2);
    seg.rotation.y = -Math.atan2(dz, dx);
    root.add(seg);
  }

  addGlassSegment(-18.4, -13.4, 18.4, -13.4);
  addGlassSegment(-18.4, 13.4, -3.4, 13.4);
  addGlassSegment(3.4, 13.4, 18.4, 13.4);
  addGlassSegment(-18.4, -13.4, -18.4, 13.4);
  addGlassSegment(18.4, -13.4, 18.4, 13.4);

  addGlassSegment(-18.4, -1.2, -6.8, -1.2);
  addGlassSegment(-6.8, -13.4, -6.8, -8.4);
  addGlassSegment(-6.8, -5.2, -6.8, -1.2);

  addGlassSegment(6.8, -1.2, 18.4, -1.2);
  addGlassSegment(6.8, -13.4, 6.8, -8.4);
  addGlassSegment(6.8, -5.2, 6.8, -1.2);

  addGlassSegment(6.8, 1.2, 18.4, 1.2);
  addGlassSegment(6.8, 1.2, 6.8, 5.2);
  addGlassSegment(6.8, 8.4, 6.8, 13.4);

  addGlassSegment(-18.4, 1.2, -6.8, 1.2);
  addGlassSegment(-6.8, 1.2, -6.8, 5.2);
  addGlassSegment(-6.8, 8.4, -6.8, 13.4);

  // Brushed Silver Architectural Corner Columns
  const colMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.78, roughness: 0.22 });
  const colCoords = [
    [-18.4, -13.4], [18.4, -13.4], [-18.4, 13.4], [18.4, 13.4],
    [-6.8, -13.4], [6.8, -13.4], [-6.8, -1.2], [6.8, -1.2],
    [-6.8, 1.2], [6.8, 1.2], [-6.8, 13.4], [6.8, 13.4]
  ];
  for (const [cx, cz] of colCoords) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 3.46, 20), colMat);
    col.position.set(cx, 1.73, cz);
    col.castShadow = true;
    root.add(col);
  }

  // Suite Doorway Portals with Brand Accent Strips
  const portalPositions = [
    { x: -6.8, z: -6.8, rotY: Math.PI / 2 },
    { x: 6.8, z: -6.8, rotY: -Math.PI / 2 },
    { x: 6.8, z: 6.8, rotY: -Math.PI / 2 },
    { x: -6.8, z: 6.8, rotY: Math.PI / 2 }
  ];
  for (const pp of portalPositions) {
    const beam = new THREE.Mesh(
      new RoundedBoxGeometry(3.26, 0.14, 0.15, 2, 0.025),
      new THREE.MeshStandardMaterial({ color: 0xc89d6c, roughness: 0.4 })
    );
    beam.position.set(pp.x, 3.33, pp.z);
    beam.rotation.y = pp.rotY;
    root.add(beam);

    const strip = new THREE.Mesh(new THREE.BoxGeometry(3.15, 0.04, 0.16), brandEdgeMat);
    strip.position.set(pp.x, 3.24, pp.z);
    strip.rotation.y = pp.rotY;
    root.add(strip);
  }

  // 5. Center Atrium: Brand Signboard, Round Glass Table, SSOT Vault, Owner Approval Pillar
  const lobbyBoard = createDynamicBoardMesh(8.6, 1.6);
  lobbyBoard.group.position.set(0, 3.65, -13.15);
  root.add(lobbyBoard.group);

  // Round Glass Conference Table at (0, 0, 1.4)
  const meetingGroup = new THREE.Group();
  meetingGroup.position.set(0, 0, 1.4);
  root.add(meetingGroup);

  const rug = new THREE.Mesh(
    new THREE.CircleGeometry(4.0, 64),
    new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.85 })
  );
  rug.rotation.x = -Math.PI / 2;
  rug.position.y = 0.01;
  rug.receiveShadow = true;
  meetingGroup.add(rug);

  const tableShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(5.2, 5.2),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
  );
  tableShadow.rotation.x = -Math.PI / 2;
  tableShadow.position.y = 0.014;
  meetingGroup.add(tableShadow);

  const tablePedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.78, 0.72, 36),
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.22, metalness: 0.85 })
  );
  tablePedestal.position.y = 0.36;
  tablePedestal.castShadow = true;
  meetingGroup.add(tablePedestal);

  const glassTableTop = new THREE.Mesh(
    new THREE.CylinderGeometry(2.4, 2.4, 0.06, 64),
    new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      metalness: 0,
      roughness: 0.04,
      transmission: 0.88,
      ior: 1.52,
      thickness: 0.14,
      clearcoat: 1.0,
      transparent: true
    })
  );
  glassTableTop.position.y = 0.75;
  glassTableTop.castShadow = true;
  meetingGroup.add(glassTableTop);

  // Floating Holographic Funnel Centerpiece over the Round Glass Table
  const holoCenterpiece = new THREE.Group();
  holoCenterpiece.position.y = 1.08;
  const holoOuterRing = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.022, 16, 48), brandEdgeMat);
  holoOuterRing.rotation.x = Math.PI / 2;
  holoCenterpiece.add(holoOuterRing);
  const holoCoreGem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.22, 0),
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.45,
      metalness: 0.4,
      roughness: 0.1
    })
  );
  holoCenterpiece.add(holoCoreGem);
  meetingGroup.add(holoCenterpiece);

  for (let i = 0; i < 11; i++) {
    const angle = (i / 11) * Math.PI * 2;
    const chair = new THREE.Group();
    const isCaoSeat = i === 0;
    const cMat = new THREE.MeshPhysicalMaterial({
      color: isCaoSeat ? 0xfef3c7 : 0xffffff,
      roughness: 0.28,
      clearcoat: 0.45
    });
    const cSeat = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.06, 0.48, 3, 0.02), cMat);
    cSeat.position.y = 0.44;
    chair.add(cSeat);

    const cBack = new THREE.Mesh(
      new RoundedBoxGeometry(0.48, isCaoSeat ? 0.62 : 0.48, 0.06, 3, 0.02),
      cMat
    );
    cBack.position.set(0, isCaoSeat ? 0.76 : 0.7, 0.22);
    chair.add(cBack);

    const cLeg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.22, 0.44, 16),
      new THREE.MeshStandardMaterial({
        color: isCaoSeat ? 0xd97706 : 0xcbd5e1,
        metalness: 0.85,
        roughness: 0.22
      })
    );
    cLeg.position.y = 0.22;
    chair.add(cLeg);

    chair.position.set(Math.sin(angle) * 2.98, 0, Math.cos(angle) * 2.98);
    chair.rotation.y = angle;
    meetingGroup.add(chair);
  }

  // SSOT Illuminated Glass Knowledge Vault at (-4.8, 0, -10.8)
  const ssotVault = new THREE.Group();
  ssotVault.position.set(-4.8, 0, -10.8);
  root.add(ssotVault);

  const vaultBody = new THREE.Mesh(
    new RoundedBoxGeometry(2.35, 2.6, 0.72, 3, 0.04),
    new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.22, metalness: 0.15, clearcoat: 0.6 })
  );
  vaultBody.position.y = 1.3;
  vaultBody.castShadow = true;
  vaultBody.userData.clickable = { kind: 'tab', tab: 'ssot', label: 'Tủ Tri Thức 5 File SSOT' };
  ssotVault.add(vaultBody);
  interactables.push(vaultBody);

  for (let b = 0; b < 5; b++) {
    const spine = new THREE.Mesh(
      new RoundedBoxGeometry(0.32, 1.88, 0.1, 2, 0.02),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 1.15,
        roughness: 0.18
      })
    );
    spine.position.set(-0.8 + b * 0.4, 1.34, 0.35);
    spine.userData.clickable = { kind: 'tab', tab: 'ssot', label: `SSOT File #0${b + 1}` };
    ssotVault.add(spine);
    interactables.push(spine);
  }

  // Interactive Owner Inbox Approval Pillar at (+4.8, 0, -10.8)
  const inboxPillarGroup = new THREE.Group();
  inboxPillarGroup.position.set(4.8, 0, -10.8);
  root.add(inboxPillarGroup);

  const pillarPedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.56, 0.68, 1.15, 32),
    new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.2, metalness: 0.2, clearcoat: 0.65 })
  );
  pillarPedestal.position.y = 0.575;
  pillarPedestal.castShadow = true;
  pillarPedestal.userData.clickable = { kind: 'approval', label: 'Cột Chờ Chủ Duyệt' };
  inboxPillarGroup.add(pillarPedestal);
  interactables.push(pillarPedestal);

  const inboxCrystalMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.45,
    roughness: 0.12,
    metalness: 0.35
  });
  const inboxCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), inboxCrystalMat);
  inboxCrystal.position.y = 1.72;
  inboxCrystal.userData.clickable = { kind: 'approval', label: 'Cột Chờ Chủ Duyệt' };
  inboxPillarGroup.add(inboxCrystal);
  interactables.push(inboxCrystal);

  const inboxRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.64, 0.025, 16, 48),
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.25
    })
  );
  inboxRing.position.y = 1.72;
  inboxPillarGroup.add(inboxRing);

  // 6. Suite Wall LED Boards & Upgraded Architectural Bowtie Plaque
  const tier1Board = createDynamicBoardMesh(4.9, 1.68);
  tier1Board.group.position.set(-12.6, 2.28, -13.15);
  tier1Board.screen.userData.clickable = { kind: 'tab', tab: 'ssot', label: 'Bảng Chiến Lược Tầng 1' };
  interactables.push(tier1Board.screen);
  root.add(tier1Board.group);

  const hookScreens = [];
  for (let h = 0; h < 5; h++) {
    const mon = createDynamicBoardMesh(0.9, 1.58);
    mon.group.position.set(9.15 + h * 1.7, 2.08, -13.1);
    mon.screen.userData.clickable = { kind: 'tab', tab: 'workflow', label: `Màn hình 9:16 Hook H${h + 1}` };
    interactables.push(mon.screen);
    root.add(mon.group);
    hookScreens.push(mon);
  }

  const tier3Board = createDynamicBoardMesh(4.9, 1.68);
  tier3Board.group.position.set(18.12, 2.28, 7.2);
  tier3Board.group.rotation.y = -Math.PI / 2;
  tier3Board.screen.userData.clickable = { kind: 'tab', tab: 'ads', label: 'Sàn Giao Dịch Meta Ads & TCPL' };
  interactables.push(tier3Board.screen);
  root.add(tier3Board.group);

  const tier4Board = createDynamicBoardMesh(4.9, 1.68);
  tier4Board.group.position.set(-18.12, 2.28, 7.2);
  tier4Board.group.rotation.y = Math.PI / 2;
  tier4Board.screen.userData.clickable = { kind: 'tab', tab: 'inbox', label: 'Trung Tâm Chốt Đơn Hình Nơ ALL1 Chat' };
  interactables.push(tier4Board.screen);
  root.add(tier4Board.group);

  // Sculpted Architectural Beveled Bowtie on Walnut Slat Feature Plaque (mounted inside Tier 4 Suite)
  const bowtieArt = createArchitecturalBowtieEmblem();
  bowtieArt.group.position.set(-12.6, 2.42, 1.32);
  root.add(bowtieArt.group);

  // 7. Designer Botanical Planters
  const planterCoords = [
    [-5.5, -3.8, 1.02],
    [5.5, -3.8, 1.02],
    [-5.5, 10.0, 1.06],
    [5.5, 10.0, 1.06],
    [-17.1, -11.9, 0.92],
    [17.1, -11.9, 0.92],
    [17.1, 11.9, 0.92],
    [-17.1, 11.9, 0.92]
  ];
  for (const [px, pz, sc] of planterCoords) {
    root.add(createDesignerBotanicalPlanter(px, pz, sc));
  }

  // 8. Dynamic Brand Theme Redraw
  function applyBrandThemeToOffice(snapshot) {
    const ctxData = snapshot.brandContext;
    const primaryHex = ctxData.voiceAndVisuals?.hexColors?.primary || '#2563EB';
    const brandColor = new THREE.Color(primaryHex);
    for (const mat of brandStripMaterials) {
      mat.color.copy(brandColor);
      if (mat.emissive) mat.emissive.copy(brandColor);
    }

    const pendingCount = (snapshot.ownerInbox?.escalations || []).filter(
      (e) => e.status === 'PENDING'
    ).length;
    const inboxHex = pendingCount > 0 ? 0xf59e0b : 0x10b981;
    inboxCrystalMat.color.setHex(inboxHex);
    inboxCrystalMat.emissive.setHex(inboxHex);
    inboxRing.material.color.setHex(inboxHex);
    inboxRing.material.emissive.setHex(inboxHex);

    // A. Main Lobby Brand Signboard
    {
      const c = lobbyBoard.canvas;
      const g = c.getContext('2d');
      g.fillStyle = '#0b1120';
      g.fillRect(0, 0, c.width, c.height);
      g.fillStyle = primaryHex;
      g.fillRect(0, 0, 28, c.height);
      g.fillRect(0, c.height - 10, c.width, 10);

      g.fillStyle = '#fbbf24';
      g.font = 'bold 23px Inter, Segoe UI, sans-serif';
      g.fillText('★ TỔNG ĐÀI CHỈ HUY VĂN PHÒNG AI ĐA THƯƠNG HIỆU · ALL1 ECOSYSTEM', 52, 50);

      g.fillStyle = '#ffffff';
      g.font = '800 54px Inter, Segoe UI, sans-serif';
      g.fillText((ctxData.brandName || ctxData.brandSlug).toUpperCase().slice(0, 28), 52, 116);

      g.fillStyle = '#38bdf8';
      g.font = '600 24px Inter, Segoe UI, sans-serif';
      g.fillText(
        `Phễu: ${ctxData.funnelBlueprint.industryPack}  |  SKU: ${ctxData.products.length}  |  Kiểm duyệt: ${ctxData.complianceLevel}`,
        52,
        160
      );
      lobbyBoard.texture.needsUpdate = true;
    }

    // B. Tier 1 Board
    {
      const c = tier1Board.canvas;
      const g = c.getContext('2d');
      g.fillStyle = '#0b1120';
      g.fillRect(0, 0, c.width, c.height);
      g.fillStyle = primaryHex;
      g.fillRect(0, 0, c.width, 14);
      g.fillStyle = '#60a5fa';
      g.font = 'bold 28px Inter, Segoe UI, sans-serif';
      g.fillText('TẦNG 1 · AI BRAIN & MA TRẬN NỘI DUNG', 36, 62);
      g.fillStyle = '#f8fafc';
      g.font = 'bold 38px Inter, Segoe UI, sans-serif';
      g.fillText(`Gói Phễu: ${ctxData.funnelBlueprint.industryPack}`, 36, 125);
      g.fillStyle = '#cbd5e1';
      g.font = '26px Inter, Segoe UI, sans-serif';
      g.fillText(
        `Mô hình thuyết phục: ${ctxData.funnelBlueprint.persuasionFrameworks.join(' + ')}`,
        36,
        180
      );
      g.fillText(
        `5 File SSOT: ${snapshot.brainLint?.clean ? 'ĐỒNG BỘ SẠCH 100%' : 'CẦN KIỂM TRA'} (${snapshot.historySnapshotCount || 0} bản lưu)`,
        36,
        232
      );
      tier1Board.texture.needsUpdate = true;
    }

    // C. Tier 2 5-Hook Vertical 9:16 Screens
    const hooks = snapshot.latestWorkflowBatch?.items?.[0]?.hookVariants || [];
    hookScreens.forEach((mon, idx) => {
      const c = mon.canvas;
      const g = c.getContext('2d');
      g.fillStyle = '#0f172a';
      g.fillRect(0, 0, c.width, c.height);
      g.fillStyle = primaryHex;
      g.beginPath();
      g.roundRect(24, 24, c.width - 48, 122, 20);
      g.fill();

      g.fillStyle = '#ffffff';
      g.font = '800 72px Inter, Segoe UI, sans-serif';
      g.fillText(`9:16 H${idx + 1}`, 56, 108);

      const hv = hooks[idx];
      g.fillStyle = '#c4b5fd';
      g.font = 'bold 46px Inter, Segoe UI, sans-serif';
      g.fillText(hv ? hv.tactic.slice(0, 18) : `BIẾN THỂ #${idx + 1}`, 48, 260);

      g.fillStyle = '#f8fafc';
      g.font = 'bold 58px Inter, Segoe UI, sans-serif';
      g.fillText((hv ? hv.onscreenOpen : 'SẴN SÀNG RENDER').slice(0, 14), 48, 420);

      g.fillStyle = '#34d399';
      g.font = '600 42px Inter, Segoe UI, sans-serif';
      g.fillText('ALL1 WORKFLOW', 48, c.height - 80);
      mon.texture.needsUpdate = true;
    });

    // D. Tier 3 Meta Ads Board
    {
      const c = tier3Board.canvas;
      const g = c.getContext('2d');
      g.fillStyle = '#0b1120';
      g.fillRect(0, 0, c.width, c.height);
      g.fillStyle = '#10b981';
      g.fillRect(0, 0, c.width, 14);
      g.fillStyle = '#34d399';
      g.font = 'bold 28px Inter, Segoe UI, sans-serif';
      g.fillText('TẦNG 3 · ALL1 BROWSER & SÀN META ADS', 36, 62);

      const diag = snapshot.latestAdsDiagnostics;
      const tcplText = diag?.tcplUsed
        ? `${Number(diag.tcplUsed).toLocaleString('vi-VN')} VND`
        : 'Chưa nạp CSV';
      const decs = Array.isArray(diag?.decisions) ? diag.decisions : [];
      const winners = decs.filter((d) => String(d.action).includes('SCALE') || d.action === 'MAINTAIN').length;
      const kills = decs.filter((d) => String(d.action).includes('KILL') || String(d.action).includes('ABANDON')).length;

      g.fillStyle = '#ffffff';
      g.font = 'bold 40px Inter, Segoe UI, sans-serif';
      g.fillText(`Trần cắt lỗ TCPL: ${tcplText}`, 36, 130);
      g.fillStyle = '#cbd5e1';
      g.font = '28px Inter, Segoe UI, sans-serif';
      g.fillText(`Mẫu đạt chuẩn/Scale: ${winners}   |   Cần ngắt lỗ: ${kills}`, 36, 188);
      g.fillStyle = '#fbbf24';
      g.font = 'bold 26px Inter, Segoe UI, sans-serif';
      g.fillText(`KHÓA AN TOÀN CHIẾN DỊCH NHÁP: STATUS = PAUSED (${snapshot.pausedDrafts?.length || 0})`, 36, 245);
      tier3Board.texture.needsUpdate = true;
    }

    // E. Tier 4 ALL1 Chat Bowtie Board
    {
      const c = tier4Board.canvas;
      const g = c.getContext('2d');
      g.fillStyle = '#0b1120';
      g.fillRect(0, 0, c.width, c.height);
      g.fillStyle = '#06b6d4';
      g.fillRect(0, 0, c.width, 14);
      g.fillStyle = '#22d3ee';
      g.font = 'bold 28px Inter, Segoe UI, sans-serif';
      g.fillText('TẦNG 4 · ALL1 CHAT & HẬU MÃI HÌNH NƠ', 36, 62);

      const chatKb = snapshot.chatKbSummary;
      g.fillStyle = '#ffffff';
      g.font = 'bold 38px Inter, Segoe UI, sans-serif';
      g.fillText(`Điểm chạm Bowtie: ${chatKb?.touchpointCount || 5} mốc tự động`, 36, 128);
      g.fillStyle = '#cbd5e1';
      g.font = '27px Inter, Segoe UI, sans-serif';
      g.fillText('Cửa sổ miễn phí: Messenger 24h · Zalo OA 48h · ZNS', 36, 185);
      g.fillText(
        `Chu kỳ nhắc mua lại: ${chatKb?.replenishmentCycleDays ? chatKb.replenishmentCycleDays + ' ngày' : 'Theo hành vi đơn hàng'}`,
        36,
        238
      );
      tier4Board.texture.needsUpdate = true;
    }
  }

  function animateArchitecture(elapsedSec) {
    inboxCrystal.rotation.y = elapsedSec * 1.3;
    inboxCrystal.position.y = 1.72 + Math.sin(elapsedSec * 2.5) * 0.06;
    inboxRing.rotation.x = Math.PI / 2 + Math.sin(elapsedSec * 1.4) * 0.25;
    inboxRing.rotation.y = elapsedSec * 0.9;
    holoCoreGem.rotation.y = elapsedSec * 1.1;
    holoCoreGem.position.y = Math.sin(elapsedSec * 2.2) * 0.05;
    bowtieArt.knotRing.rotation.z = elapsedSec * 0.6;
  }

  const zoneLabels3D = [
    { title: '★ SẢNH TỔNG CHỈ HUY CAO · TẦNG 0', pos: new THREE.Vector3(0, 4.45, -12.6) },
    { title: 'TẦNG 1 · AI BRAIN & CONTENT', pos: new THREE.Vector3(-12.6, 3.85, -12.6) },
    { title: 'TẦNG 2 · STUDIO VIDEO 9:16', pos: new THREE.Vector3(12.6, 3.85, -12.6) },
    { title: 'TẦNG 3 · BROWSER & META ADS', pos: new THREE.Vector3(16.8, 3.85, 7.2) },
    { title: 'TẦNG 4 · ALL1 CHAT HÌNH NƠ', pos: new THREE.Vector3(-16.8, 3.85, 7.2) }
  ];

  function drawDefaultSignage(statusText = 'Chạy cùng OpenMausBot · Cầu nối chỉ đọc') {
    const primaryHex = '#2563EB';
    {
      const c = lobbyBoard.canvas;
      const g = c.getContext('2d');
      g.fillStyle = '#0b1120';
      g.fillRect(0, 0, c.width, c.height);
      g.fillStyle = primaryHex;
      g.fillRect(0, 0, 28, c.height);
      g.fillRect(0, c.height - 10, c.width, 10);

      g.fillStyle = '#fbbf24';
      g.font = 'bold 23px Inter, Segoe UI, sans-serif';
      g.fillText('★ VĂN PHÒNG KÍNH AI 3D · 11 NHÂN SỰ ROBOT', 52, 50);

      g.fillStyle = '#ffffff';
      g.font = '800 54px Inter, Segoe UI, sans-serif';
      g.fillText('VANPHONGAI v2', 52, 116);

      g.fillStyle = '#38bdf8';
      g.font = '600 24px Inter, Segoe UI, sans-serif';
      g.fillText(statusText.slice(0, 56), 52, 160);
      lobbyBoard.texture.needsUpdate = true;
    }

    const staticPanels = [
      { board: tier1Board, accent: '#60a5fa', title: 'TẦNG 1 · AI BRAIN & CONTENT', sub: 'Nghiên cứu thị trường · Sản phẩm · Nội dung · Copywriter' },
      { board: tier3Board, accent: '#34d399', title: 'TẦNG 3 · BROWSER & META ADS', sub: 'Xuất bản mạng xã hội · Tối ưu hiệu suất quảng cáo' },
      { board: tier4Board, accent: '#22d3ee', title: 'TẦNG 4 · ALL1 CHAT HÌNH NƠ', sub: 'Tư vấn chốt đơn · Chăm sóc khách hàng & Kế toán' }
    ];
    for (const panel of staticPanels) {
      const c = panel.board.canvas;
      const g = c.getContext('2d');
      g.fillStyle = '#0b1120';
      g.fillRect(0, 0, c.width, c.height);
      g.fillStyle = panel.accent;
      g.fillRect(0, 0, c.width, 14);
      g.fillStyle = panel.accent;
      g.font = 'bold 28px Inter, Segoe UI, sans-serif';
      g.fillText(panel.title, 36, 72);
      g.fillStyle = '#e2e8f0';
      g.font = '28px Inter, Segoe UI, sans-serif';
      g.fillText(panel.sub, 36, 150);
      panel.board.texture.needsUpdate = true;
    }

    hookScreens.forEach((mon, idx) => {
      const c = mon.canvas;
      const g = c.getContext('2d');
      g.fillStyle = '#0f172a';
      g.fillRect(0, 0, c.width, c.height);
      g.fillStyle = '#8b5cf6';
      g.beginPath();
      g.roundRect(24, 24, c.width - 48, 122, 20);
      g.fill();
      g.fillStyle = '#ffffff';
      g.font = '800 72px Inter, Segoe UI, sans-serif';
      g.fillText(`9:16 H${idx + 1}`, 56, 108);
      g.fillStyle = '#c4b5fd';
      g.font = 'bold 46px Inter, Segoe UI, sans-serif';
      g.fillText(`STUDIO #${idx + 1}`, 48, 280);
      mon.texture.needsUpdate = true;
    });
  }

  drawDefaultSignage();

  return {
    root,
    interactables,
    zoneLabels3D,
    drawDefaultSignage,
    applyBrandThemeToOffice,
    animateArchitecture
  };
}

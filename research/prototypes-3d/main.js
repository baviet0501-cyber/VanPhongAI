import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// ============================================================================
// 1. V1 LOCKED ROSTER: 1 CAO + 7 HIGH-TECH ROBOT SPECIALISTS
// ============================================================================
const CAO_SPEC = {
  id: 'cao',
  name: 'Robot CAO — Giám Đốc AI',
  shortName: 'CAO · Giám Đốc AI',
  dept: 'PHÒNG TỔNG CHỈ HUY (1 CỬA)',
  scope: 'Phỏng vấn lập SSOT · Tuyển đội từ Quiz · Rèn Skill mới & Điều phối',
  tier: 4,
  model: 'Claude / Antigravity MCP',
  reviewer: 'Chủ Doanh Nghiệp',
  color: 0xf5c451,
  deskPos: new THREE.Vector3(0, 0, -10.8),
  deskRotY: 0,
  skills: ['interview-me', 'quiz-squad-mapper', 'tdd-skill-factory', 'pre-mortem-meeting', 'roi-auditor']
};

const SPECIALISTS = [
  {
    id: 'researcher',
    name: 'Robot Nghiên Cứu & SEO',
    shortName: 'Nghiên cứu & SEO',
    dept: 'KHU TĂNG TRƯỞNG (TRÁI)',
    scope: 'Quét nỗi đau khách hàng có link nguồn & phân tích đối thủ',
    tier: 4,
    model: 'Gemini / Antigravity MCP',
    reviewer: 'Robot Biên Kịch',
    color: 0x38bdf8,
    deskPos: new THREE.Vector3(-14.5, 0, -1.5),
    deskRotY: Math.PI / 2,
    skills: ['competitor-gap', 'keyword-research', 'serp-analysis', 'pain-miner']
  },
  {
    id: 'content',
    name: 'Robot Biên Kịch & Content',
    shortName: 'Biên kịch Content',
    dept: 'KHU TĂNG TRƯỞNG (TRÁI)',
    scope: 'Viết kịch bản Hook-Story-Offer & bài chuẩn SEO thương hiệu',
    tier: 3,
    model: 'Claude Cowork MCP',
    reviewer: 'Robot Copywriter',
    color: 0x818cf8,
    deskPos: new THREE.Vector3(-14.5, 0, 4.0),
    deskRotY: Math.PI / 2,
    skills: ['content-brief', 'hook-story-offer', 'schema-markup']
  },
  {
    id: 'designer',
    name: 'Robot Thiết Kế & Media',
    shortName: 'Thiết kế & Media',
    dept: 'KHU TĂNG TRƯỞNG (TRÁI)',
    scope: 'Giữ chuẩn bộ nhận diện, tạo ấn phẩm Canva & dựng khuôn Video',
    tier: 3,
    model: 'Multimodal MCP',
    reviewer: 'Robot CAO',
    color: 0xc084fc,
    deskPos: new THREE.Vector3(-14.5, 0, 9.5),
    deskRotY: Math.PI / 2,
    skills: ['canva-brand-check', 'canva-bulk-create', 'one-frame-video']
  },
  {
    id: 'copywriter',
    name: 'Robot Copywriter & Báo Giá',
    shortName: 'Copywriter & Báo giá',
    dept: 'KHU DOANH THU (PHẢI)',
    scope: 'Viết Sales Page 9 phần, Proposal B2B & chuỗi Email sau mua',
    tier: 3,
    model: 'Claude Cowork MCP',
    reviewer: 'Robot Chốt Sale',
    color: 0xf472b6,
    deskPos: new THREE.Vector3(14.5, 0, -1.5),
    deskRotY: -Math.PI / 2,
    skills: ['sales-page-9-blocks', 'b2b-proposal', 'email-0-2-7', 'anti-hype']
  },
  {
    id: 'closer',
    name: 'Robot Chốt Sale & CSKH',
    shortName: 'Chốt Sale & CSKH',
    dept: 'KHU DOANH THU (PHẢI)',
    scope: 'Trả lời Inbox 2 tầng theo FAQ chuẩn & xử lý 8 mẫu từ chối',
    tier: 4,
    model: 'ChatGPT / Claude MCP',
    reviewer: 'Robot Copywriter',
    color: 0x34d399,
    deskPos: new THREE.Vector3(14.5, 0, 4.0),
    deskRotY: -Math.PI / 2,
    skills: ['inbox-2-tier', 'objection-8-scripts', 'faq-harvester']
  },
  {
    id: 'finance_ads',
    name: 'Robot Quảng Cáo & Kế Toán',
    shortName: 'Ads & Đối soát tiền',
    dept: 'KHU VẬN HÀNH (PHẢI)',
    scope: 'Đọc số giữ chân 24h, đề xuất ngân sách & đối soát đơn tiền thật',
    tier: 3,
    model: 'Fast Analytical MCP',
    reviewer: 'Robot CAO',
    color: 0xfbbf24,
    deskPos: new THREE.Vector3(14.5, 0, 9.5),
    deskRotY: -Math.PI / 2,
    skills: ['ads-retention-24h', 'cpa-killswitch', 'cash-reconcile', 'roi-ledger']
  },
  {
    id: 'tech_qa',
    name: 'Robot Kỹ Sư Tech & QA',
    shortName: 'Tech & Kiểm định QA',
    dept: 'KHU HẠ TẦNG (GIỮA DƯỚI)',
    scope: 'Giữ trang bán, cổng thanh toán VietQR, nối Webhook & Review Code',
    tier: 4,
    model: 'Antigravity / Claude Code',
    reviewer: 'Robot CAO',
    color: 0x2dd4bf,
    deskPos: new THREE.Vector3(0, 0, 11.2),
    deskRotY: Math.PI,
    skills: ['tdd-workflow', 'payment-webhook', 'code-review', 'devtools-qa']
  }
];

const ROOM_ZONES = [
  { label: 'THƯ VIỆN TRI THỨC SSOT (8 FILE)', pos: new THREE.Vector3(-13.5, 3.3, -10.5) },
  { label: 'ĐÀI TỔNG CHỈ HUY CAO', pos: new THREE.Vector3(0, 3.8, -11.5) },
  { label: 'PHÒNG RÈN SKILL (TDD FORGE)', pos: new THREE.Vector3(13.5, 3.3, -10.5) },
  { label: 'PHÒNG HỌP SA BÀN HOLOGRAM', pos: new THREE.Vector3(0, 3.2, 1.2) }
];

// ============================================================================
// 2. THREE.JS RENDERER & POST-PROCESSING
// ============================================================================
const wrap = document.getElementById('canvas-wrap');
const labelsLayer = document.getElementById('labels-layer');

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
wrap.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x060b16);
scene.fog = new THREE.FogExp2(0x060b16, 0.011);

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 200);
camera.position.set(0, 22, 27);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.maxPolarAngle = Math.PI * 0.45;
controls.minDistance = 8;
controls.maxDistance = 52;
controls.target.set(0, 1.2, 0.5);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.52, 0.45, 0.78);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

// ============================================================================
// 3. OFFICE ARCHITECTURE BUILDER (5 PURPOSEFUL HIGH-TECH ZONES)
// ============================================================================
const worldGroup = new THREE.Group();
scene.add(worldGroup);

const dynamicGroup = new THREE.Group();
scene.add(dynamicGroup);

let squadCount = 6;
let camMode = 'orbit';
let selectedBotId = 'cao';
let approvalBotId = null;

const bots = new Map(); // id -> bot runtime object
let clickableMeshes = [];
let roomLabelObjs = [];
let warRoomHolo = null;
let forgeChamberRing = null;
let forgeChamberLight = null;
let floorWalkMesh = null;
let effects = [];

const ceoHuman = {
  group: null,
  pos: new THREE.Vector3(0, 0, 14.2),
  target: null,
  rotY: Math.PI,
  keys: { w: false, a: false, s: false, d: false }
};

function buildOfficeArchitecture() {
  // Lights
  worldGroup.add(new THREE.AmbientLight(0x94b4ff, 0.65));
  const sun = new THREE.DirectionalLight(0xfff8eb, 1.25);
  sun.position.set(16, 28, 18);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -24;
  sun.shadow.camera.right = 24;
  sun.shadow.camera.top = 20;
  sun.shadow.camera.bottom = -20;
  worldGroup.add(sun);

  // Main Office Floor (40 x 30)
  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(40, 0.5, 30),
    new THREE.MeshStandardMaterial({ color: 0x0b1324, roughness: 0.28, metalness: 0.5 })
  );
  floor.position.y = -0.25;
  floor.receiveShadow = true;
  worldGroup.add(floor);
  floorWalkMesh = floor;

  const grid = new THREE.GridHelper(40, 40, 0x1e3a5f, 0x112038);
  grid.position.y = 0.01;
  grid.scale.z = 30 / 40;
  worldGroup.add(grid);

  // Glowing Neon Floor Circuit Corridors connecting Rooms to War Room
  const stripMatGold = new THREE.MeshBasicMaterial({ color: 0xf5c451, transparent: true, opacity: 0.5 });
  const stripMatCyan = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.42 });

  const vLine = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 20), stripMatGold);
  vLine.rotateX(-Math.PI / 2);
  vLine.position.set(0, 0.02, 0);
  worldGroup.add(vLine);

  const hLine = new THREE.Mesh(new THREE.PlaneGeometry(28, 0.16), stripMatCyan);
  hLine.rotateX(-Math.PI / 2);
  hLine.position.set(0, 0.02, 1.2);
  worldGroup.add(hLine);

  // Sleek Frosted Glass Room Partitions
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.14,
    roughness: 0.1,
    metalness: 0.7
  });
  const neonRailMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 1.35
  });

  const partitions = [
    // Outer perimeter low glass walls
    { x: 0, z: -14.9, w: 39.8, d: 0.18, h: 3.2 },
    { x: -19.9, z: 0, w: 0.18, d: 29.8, h: 2.6 },
    { x: 19.9, z: 0, w: 0.18, d: 29.8, h: 2.6 },
    // Top row dividers: SSOT Vault (-20..-7), CAO Bridge (-7..7), Skill Forge (7..20)
    { x: -7.2, z: -10.8, w: 0.16, d: 8.2, h: 2.8 },
    { x: 7.2, z: -10.8, w: 0.16, d: 8.2, h: 2.8 },
    { x: -15.2, z: -6.7, w: 9.2, d: 0.16, h: 2.8 },
    { x: 15.2, z: -6.7, w: 9.2, d: 0.16, h: 2.8 }
  ];
  partitions.forEach((p) => {
    const wMesh = new THREE.Mesh(new THREE.BoxGeometry(p.w, p.h, p.d), glassMat);
    wMesh.position.set(p.x, p.h / 2, p.z);
    worldGroup.add(wMesh);

    const rail = new THREE.Mesh(new THREE.BoxGeometry(p.w + 0.04, 0.07, p.d + 0.04), neonRailMat);
    rail.position.set(p.x, p.h + 0.03, p.z);
    worldGroup.add(rail);
  });

  // --- ZONE 1: CAO EXECUTIVE BRIDGE (0, -11) ---
  const caoDais = new THREE.Mesh(
    new THREE.CylinderGeometry(3.8, 4.2, 0.32, 32),
    new THREE.MeshStandardMaterial({ color: 0x131e36, metalness: 0.7, roughness: 0.2 })
  );
  caoDais.position.set(0, 0.16, -10.8);
  worldGroup.add(caoDais);

  const caoRim = new THREE.Mesh(
    new THREE.TorusGeometry(4.0, 0.04, 12, 64),
    new THREE.MeshStandardMaterial({ color: 0xf5c451, emissive: 0xf5c451, emissiveIntensity: 1.9 })
  );
  caoRim.rotateX(Math.PI / 2);
  caoRim.position.set(0, 0.32, -10.8);
  worldGroup.add(caoRim);

  // Executive Wall KPI Board behind CAO
  const boardCanvas = document.createElement('canvas');
  boardCanvas.width = 512;
  boardCanvas.height = 192;
  const bctx = boardCanvas.getContext('2d');
  bctx.fillStyle = '#071022';
  bctx.fillRect(0, 0, 512, 192);
  bctx.strokeStyle = '#f5c451';
  bctx.lineWidth = 5;
  bctx.strokeRect(5, 5, 502, 182);
  bctx.fillStyle = '#f5c451';
  bctx.font = 'bold 24px sans-serif';
  bctx.fillText('TRUNG TÂM ĐIỀU HÀNH AI DOANH NGHIỆP', 24, 42);
  bctx.fillStyle = '#38bdf8';
  bctx.font = 'bold 30px sans-serif';
  bctx.fillText('QA 3 LỚP: 8.9/10  |  0% BỊA DỮ LIỆU', 24, 96);
  bctx.fillStyle = '#94a3b8';
  bctx.font = '20px sans-serif';
  bctx.fillText('MCP Connected: Claude Cowork · ChatGPT · Antigravity', 24, 148);
  const boardMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(8.2, 3.0),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(boardCanvas) })
  );
  boardMesh.position.set(0, 2.3, -14.7);
  worldGroup.add(boardMesh);

  // --- ZONE 2: HOLOGRAM WAR ROOM (CENTER: 0, 1.2) ---
  const tableBase = new THREE.Mesh(
    new THREE.CylinderGeometry(2.6, 2.2, 0.82, 32),
    new THREE.MeshStandardMaterial({ color: 0x111c33, metalness: 0.75, roughness: 0.2 })
  );
  tableBase.position.set(0, 0.41, 1.2);
  tableBase.castShadow = true;
  worldGroup.add(tableBase);

  const tableRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.55, 0.045, 12, 48),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 1.8 })
  );
  tableRing.rotateX(Math.PI / 2);
  tableRing.position.set(0, 0.83, 1.2);
  worldGroup.add(tableRing);

  warRoomHolo = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.75, 1),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, wireframe: true, transparent: true, opacity: 0.65 })
  );
  warRoomHolo.position.set(0, 1.85, 1.2);
  worldGroup.add(warRoomHolo);

  // --- ZONE 3: SSOT KNOWLEDGE LIBRARY (-13.5, -10.8) ---
  for (let i = 0; i < 4; i++) {
    const shelf = new THREE.Mesh(
      new THREE.BoxGeometry(1.7, 2.5, 0.45),
      new THREE.MeshStandardMaterial({ color: 0x13203a, metalness: 0.6, roughness: 0.3 })
    );
    shelf.position.set(-16.8 + i * 2.2, 1.25, -13.6);
    worldGroup.add(shelf);

    // 2 Glowing SSOT Data Slabs per shelf (= 8 canonical SSOT files!)
    [-0.38, 0.38].forEach((ox) => {
      const crystal = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, 1.6, 0.5),
        new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          emissive: 0x0284c7,
          emissiveIntensity: 1.5
        })
      );
      crystal.position.set(-16.8 + i * 2.2 + ox, 1.3, -13.58);
      worldGroup.add(crystal);
    });
  }

  // --- ZONE 4: TDD SKILL FORGE LAB (13.5, -10.8) ---
  const forgePad = new THREE.Mesh(
    new THREE.CylinderGeometry(2.1, 2.3, 0.25, 24),
    new THREE.MeshStandardMaterial({ color: 0x1a1f38, metalness: 0.8, roughness: 0.2 })
  );
  forgePad.position.set(13.5, 0.125, -10.8);
  worldGroup.add(forgePad);

  forgeChamberRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.7, 0.08, 16, 48),
    new THREE.MeshStandardMaterial({
      color: 0xa855f7,
      emissive: 0xa855f7,
      emissiveIntensity: 1.8
    })
  );
  forgeChamberRing.rotateX(Math.PI / 2);
  forgeChamberRing.position.set(13.5, 1.6, -10.8);
  worldGroup.add(forgeChamberRing);

  forgeChamberLight = new THREE.PointLight(0xa855f7, 2.0, 9);
  forgeChamberLight.position.set(13.5, 2.5, -10.8);
  worldGroup.add(forgeChamberLight);

  // Room Labels in DOM
  ROOM_ZONES.forEach((rz) => {
    const el = document.createElement('div');
    el.className = 'room-tag';
    el.textContent = rz.label;
    labelsLayer.appendChild(el);
    roomLabelObjs.push({ el, pos: rz.pos });
  });
}

// ============================================================================
// 4. HIGH-TECH WORKSTATION + ARTICULATED ROBOT BUILDER
// ============================================================================
function createWorkstationMesh(pos, rotY, accentColor, isCao) {
  const g = new THREE.Group();
  g.position.copy(pos);
  g.rotation.y = rotY;

  // Desk surface in front of robot (+Z in local group)
  const deskW = isCao ? 3.0 : 2.1;
  const deskTop = new THREE.Mesh(
    new THREE.BoxGeometry(deskW, 0.1, 0.95),
    new THREE.MeshStandardMaterial({ color: 0x172542, metalness: 0.7, roughness: 0.22 })
  );
  deskTop.position.set(0, 0.85, 0.92);
  deskTop.castShadow = true;
  g.add(deskTop);

  const deskEdge = new THREE.Mesh(
    new THREE.BoxGeometry(deskW + 0.04, 0.04, 0.98),
    new THREE.MeshStandardMaterial({ color: accentColor, emissive: accentColor, emissiveIntensity: 1.5 })
  );
  deskEdge.position.set(0, 0.88, 0.92);
  g.add(deskEdge);

  // Dual Curved Glowing Monitors facing the robot (-Z toward robot)
  [-0.48, 0.48].forEach((mx) => {
    const mon = new THREE.Mesh(
      new THREE.BoxGeometry(0.78, 0.48, 0.05),
      new THREE.MeshStandardMaterial({
        color: 0x091529,
        emissive: accentColor,
        emissiveIntensity: 1.1
      })
    );
    mon.position.set(mx, 1.25, 1.15);
    mon.rotation.y = mx > 0 ? -0.18 : 0.18;
    g.add(mon);
  });

  return g;
}

function createRobotCharacter(spec, isCao) {
  const root = new THREE.Group();
  root.position.copy(spec.deskPos);
  root.rotation.y = spec.deskRotY;

  const scale = isCao ? 1.18 : 1.0;
  root.scale.setScalar(scale);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: isCao ? 0xf5c451 : 0x1e293b,
    metalness: 0.72,
    roughness: 0.24
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: spec.color,
    emissive: spec.color,
    emissiveIntensity: 1.7
  });

  // Articulated Legs
  const legGeo = new THREE.CapsuleGeometry(0.11, 0.34, 6, 12);
  const leftLeg = new THREE.Mesh(legGeo, bodyMat);
  leftLeg.position.set(-0.18, 0.32, 0);
  leftLeg.castShadow = true;
  root.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeo, bodyMat);
  rightLeg.position.set(0.18, 0.32, 0);
  rightLeg.castShadow = true;
  root.add(rightLeg);

  // Sleek Cyber Torso + Chest Core
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.68, 0.42), bodyMat);
  torso.position.y = 0.92;
  torso.castShadow = true;
  torso.userData.botId = spec.id;
  root.add(torso);
  clickableMeshes.push(torso);

  const chestCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), trimMat);
  chestCore.position.set(0, 0.95, 0.23);
  root.add(chestCore);

  // Articulated Arms
  const armGeo = new THREE.CapsuleGeometry(0.09, 0.36, 6, 12);
  const leftArm = new THREE.Mesh(armGeo, bodyMat);
  leftArm.position.set(-0.42, 0.92, 0.08);
  root.add(leftArm);

  const rightArm = new THREE.Mesh(armGeo, bodyMat);
  rightArm.position.set(0.42, 0.92, 0.08);
  root.add(rightArm);

  // Robot Head + Expressive Glowing LED Visor
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.44, 0.44), bodyMat);
  head.position.y = 1.56;
  head.castShadow = true;
  head.userData.botId = spec.id;
  root.add(head);
  clickableMeshes.push(head);

  const visor = new THREE.Mesh(
    new THREE.PlaneGeometry(0.44, 0.24),
    new THREE.MeshBasicMaterial({ color: 0x040914 })
  );
  visor.position.set(0, 1.56, 0.225);
  root.add(visor);

  // Glowing LED Eyes inside Visor
  const eyeGeo = new THREE.PlaneGeometry(0.09, 0.06);
  const eyeMat = new THREE.MeshBasicMaterial({ color: spec.color });
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.1, 1.57, 0.23);
  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.1, 1.57, 0.23);
  root.add(leftEye, rightEye);

  // Crown Antenna / Halo
  const antenna = new THREE.Mesh(new THREE.OctahedronGeometry(isCao ? 0.16 : 0.1, 0), trimMat);
  antenna.position.y = 1.92;
  root.add(antenna);

  // Floating Skill Gems Halo behind Shoulders (1 Gem per Curated Skill!)
  const skillHalo = new THREE.Group();
  skillHalo.position.set(0, 1.35, -0.26);
  rebuildSkillGems(skillHalo, spec.skills.length, spec.color);
  root.add(skillHalo);

  // Carried Data Cube (Visible when walking to hand off work for Peer Review!)
  const carryCube = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.32, 0.32),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x38bdf8,
      emissiveIntensity: 2.4
    })
  );
  carryCube.position.set(0, 1.02, 0.52);
  carryCube.visible = false;
  root.add(carryCube);

  // Sovereign Approval Pillar (Visible when waiting for CEO Red-Line Approval)
  const beacon = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 1.0, 12, 24, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
      depthWrite: false
    })
  );
  beacon.position.y = 6;
  beacon.visible = false;
  beacon.userData.botId = spec.id;
  root.add(beacon);
  clickableMeshes.push(beacon);

  // Projected 2D Nameplate
  const labelEl = document.createElement('div');
  labelEl.className = `bot-label ${isCao ? 'is-cao' : ''}`;
  labelEl.innerHTML = `<span class="dot" id="dot-${spec.id}"></span><span id="lbl-${spec.id}">${spec.shortName}</span>`;
  labelEl.addEventListener('click', (e) => {
    e.stopPropagation();
    selectBot(spec.id);
  });
  labelsLayer.appendChild(labelEl);

  return {
    spec,
    root,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    antenna,
    skillHalo,
    carryCube,
    beacon,
    labelEl,
    statusText: isCao ? 'Đang điều phối tại Đài Chỉ Huy' : 'Đang làm việc tại bàn chuyên môn',
    waypoints: [],
     carrying: false,
    onArrive: null
  };
}

function rebuildSkillGems(haloGroup, count, colorHex) {
  while (haloGroup.children.length) haloGroup.remove(haloGroup.children[0]);
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2;
    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.075, 0),
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: colorHex, emissiveIntensity: 2.2 })
    );
    gem.position.set(Math.cos(ang) * 0.48, Math.sin(ang) * 0.48, 0);
    haloGroup.add(gem);
  }
}

function populateSquad() {
  while (dynamicGroup.children.length) dynamicGroup.remove(dynamicGroup.children[0]);
  document.querySelectorAll('.bot-label').forEach((el) => el.remove());
  bots.clear();
  clickableMeshes = [];

  // 1. Spawn CAO Desk & Robot
  dynamicGroup.add(createWorkstationMesh(CAO_SPEC.deskPos, CAO_SPEC.deskRotY, CAO_SPEC.color, true));
  const caoBot = createRobotCharacter(CAO_SPEC, true);
  dynamicGroup.add(caoBot.root);
  bots.set('cao', caoBot);

  // 2. Spawn Active Quiz Squad Desks & Robots
  const activeSpecs = SPECIALISTS.slice(0, squadCount - 1);
  activeSpecs.forEach((sp) => {
    dynamicGroup.add(createWorkstationMesh(sp.deskPos, sp.deskRotY, sp.color, false));
    const b = createRobotCharacter(sp, false);
    dynamicGroup.add(b.root);
    bots.set(sp.id, b);
  });

  // 3. Human CEO Avatar (for optional WASD mode)
  const ceoGrp = new THREE.Group();
  const cBody = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.32, 0.72, 8, 16),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.4, roughness: 0.3 })
  );
  cBody.position.y = 0.75;
  ceoGrp.add(cBody);
  const cRing = new THREE.Mesh(
    new THREE.RingGeometry(0.48, 0.62, 24),
    new THREE.MeshBasicMaterial({ color: 0x10b981, side: THREE.DoubleSide })
  );
  cRing.rotateX(-Math.PI / 2);
  cRing.position.y = 0.03;
  ceoGrp.add(cRing);
  ceoGrp.position.copy(ceoHuman.pos);
  ceoGrp.visible = camMode === 'ceo';
  dynamicGroup.add(ceoGrp);
  ceoHuman.group = ceoGrp;

  selectBot(bots.has(selectedBotId) ? selectedBotId : 'cao');
  updateMinimap();
}

// ============================================================================
// 5. PURPOSEFUL ROBOT BEHAVIORS (MEETING, HANDOFF, SSOT VAULT, SKILL FORGE)
// ============================================================================
function setToast(text) {
  document.getElementById('toast').textContent = text;
}

function sendBotTo(botId, targetVec, finalRotY, statusLabel, carryBox = false, onArrive = null) {
  const b = bots.get(botId);
  if (!b) return;
  b.waypoints = [{ pos: targetVec.clone(), rotY: finalRotY }];
  b.statusText = statusLabel;
  b.carrying = carryBox;
  b.carryCube.visible = carryBox;
  b.onArrive = onArrive;
  const dot = document.getElementById(`dot-${botId}`);
  if (dot) dot.classList.add('walk');
  if (selectedBotId === botId) selectBot(botId);
}

function spawnWave(pos, colorHex, maxR = 3.2) {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.25, 0.45, 40),
    new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
  );
  ring.rotateX(-Math.PI / 2);
  ring.position.set(pos.x, 0.06, pos.z);
  dynamicGroup.add(ring);
  effects.push({ ring, t: 0, maxR });
}

// Action 1: War Room Pre-Mortem Huddle!
document.getElementById('btn-meeting').addEventListener('click', () => {
  setToast('📡 CAO triệu tập Họp Pre-mortem 1 vòng: Toàn bộ Robot đi bộ vào vây quanh Sa bàn Hologram!');
  const list = Array.from(bots.values());
  list.forEach((b, idx) => {
    const ang = -Math.PI / 2 + (idx / list.length) * Math.PI * 2;
    const spot = new THREE.Vector3(Math.cos(ang) * 3.85, 0, 1.2 + Math.sin(ang) * 3.85);
    const lookCenterRot = Math.atan2(-Math.cos(ang), -Math.sin(ang));
    sendBotTo(b.spec.id, spot, lookCenterRot, 'Đang họp chia Mục tiêu 6 dòng tại Phòng Họp', false, () => {
      spawnWave(new THREE.Vector3(0, 0, 1.2), 0x38bdf8, 4.2);
      setTimeout(() => {
        sendBotTo(b.spec.id, b.spec.deskPos, b.spec.deskRotY, 'Đang thực thi chuỗi việc tại bàn chuyên môn');
        setToast('⚡ Đã chốt Timeline trên bảng Tasks! Dàn Robot tỏa về bàn bắt đầu sản xuất.');
      }, 2400);
    });
  });
});

// Action 2: Physical Walk-to-Desk Peer Review Handoff!
document.getElementById('btn-handoff').addEventListener('click', () => {
  const active = Array.from(bots.keys()).filter((k) => k !== 'cao');
  if (active.length < 2) return;
  const fromBot = bots.get(active[0]);
  const toBot = bots.get(active[Math.min(2, active.length - 1)]);

  const meetSpot = toBot.spec.deskPos.clone().add(new THREE.Vector3(toBot.spec.deskPos.x > 0 ? -1.8 : 1.8, 0, 0));
  const faceReviewer = toBot.spec.deskPos.x > 0 ? Math.PI / 2 : -Math.PI / 2;

  setToast(`📦 ${fromBot.spec.shortName} đang cầm Khối Dữ Liệu sang bàn ${toBot.spec.shortName} để Chấm chéo...`);
  sendBotTo(fromBot.spec.id, meetSpot, faceReviewer, `Đang mang bài sang nộp cho ${toBot.spec.shortName}`, true, () => {
    fromBot.carryCube.visible = false;
    spawnWave(toBot.spec.deskPos, 0x10b981, 3.8);
    setToast(`✅ Chấm chéo đạt 8.9/10! ${toBot.spec.shortName} xác nhận khớp SSOT, không cần sửa lại.`);
    setTimeout(() => {
      sendBotTo(fromBot.spec.id, fromBot.spec.deskPos, fromBot.spec.deskRotY, 'Đang làm việc tại bàn chuyên môn');
    }, 1100);
  });
});

// Action 3: Walk into SSOT Library Vault to verify facts!
document.getElementById('btn-ssot').addEventListener('click', () => {
  const targetId = bots.has('closer') ? 'closer' : Array.from(bots.keys())[1];
  const bot = bots.get(targetId);
  const libSpot = new THREE.Vector3(-13.5, 0, -11.6);
  setToast(`📚 ${bot.spec.shortName} đi bộ vào Thư Viện SSOT để đối chiếu bảng giá & FAQ gốc (chống bịa 100%)...`);
  sendBotTo(targetId, libSpot, Math.PI, 'Đang đọc 8 file Sự Thật Chung tại Thư Viện SSOT', false, () => {
    spawnWave(libSpot, 0x38bdf8, 3.2);
    setTimeout(() => {
      sendBotTo(targetId, bot.spec.deskPos, bot.spec.deskRotY, 'Đã đồng bộ SSOT · Đang trực chiến tại bàn');
      setToast(`✅ ${bot.spec.shortName} đã nạp dữ liệu chuẩn từ Thư Viện SSOT và quay về bàn!`);
    }, 1800);
  });
});

// Action 4: Walk into TDD Skill Forge Chamber (RED -> GREEN -> Add New Skill Gem!)
document.getElementById('btn-forge').addEventListener('click', () => {
  const active = Array.from(bots.keys()).filter((k) => k !== 'cao');
  const targetId = active[Math.floor(Math.random() * active.length)];
  const bot = bots.get(targetId);
  const forgeSpot = new THREE.Vector3(13.5, 0, -10.8);

  forgeChamberRing.material.color.setHex(0xef4444);
  forgeChamberRing.material.emissive.setHex(0xef4444);
  forgeChamberLight.color.setHex(0xef4444);

  setToast(`🔥 CAO gọi ${bot.spec.shortName} bước vào Phòng Rèn Skill: Chạy test lỗi nền TDD (RED)...`);
  sendBotTo(targetId, forgeSpot, 0, 'Đang trong Phòng Rèn Skill (Kiểm thử áp lực TDD)', false, () => {
    setTimeout(() => {
      forgeChamberRing.material.color.setHex(0x10b981);
      forgeChamberRing.material.emissive.setHex(0x10b981);
      forgeChamberLight.color.setHex(0x10b981);
      spawnWave(forgeSpot, 0x10b981, 4.0);

      const newSkill = `company-sop-v${bot.spec.skills.length - 2}`;
      if (!bot.spec.skills.includes(newSkill)) bot.spec.skills.push(newSkill);
      rebuildSkillGems(bot.skillHalo, bot.spec.skills.length, bot.spec.color);
      selectBot(targetId);
      setToast(`✅ Vượt chuẩn GREEN! Đã gắn thêm ngọc kỹ năng "${newSkill}" cho riêng ${bot.spec.shortName}!`);

      setTimeout(() => {
        forgeChamberRing.material.color.setHex(0xa855f7);
        forgeChamberRing.material.emissive.setHex(0xa855f7);
        forgeChamberLight.color.setHex(0xa855f7);
        sendBotTo(targetId, bot.spec.deskPos, bot.spec.deskRotY, 'Đang vận hành với bộ Skill mới nâng cấp');
      }, 1600);
    }, 1200);
  });
});

// Action 5: Sovereign Red-Line Approval Pillar
document.getElementById('btn-approval').addEventListener('click', () => {
  const targetId = bots.has('finance_ads') ? 'finance_ads' : Array.from(bots.keys()).pop();
  bots.forEach((b, id) => {
    b.beacon.visible = false;
    document.getElementById(`dot-${id}`)?.classList.remove('wait');
  });
  approvalBotId = targetId;
  const bot = bots.get(targetId);
  bot.beacon.visible = true;
  bot.statusText = '👑 Đang chờ Sếp bấm Phê Duyệt khoản chi (Lằn ranh đỏ)';
  document.getElementById(`dot-${targetId}`)?.classList.add('wait');
  spawnWave(bot.root.position, 0xf59e0b, 4.2);
  selectBot(targetId);
  setToast(`👑 Cột Sáng Phê Duyệt dựng tại bàn ${bot.spec.shortName} — Robot dừng chờ Sếp chốt tiền!`);
});

document.getElementById('btn-approve').addEventListener('click', () => {
  if (!approvalBotId) return;
  const bot = bots.get(approvalBotId);
  bot.beacon.visible = false;
  bot.statusText = 'Đã được Sếp duyệt · Đang thực thi an toàn';
  document.getElementById(`dot-${approvalBotId}`)?.classList.remove('wait');
  approvalBotId = null;
  spawnWave(bot.root.position, 0x10b981, 5.5);
  selectBot(bot.spec.id);
  setToast('✅ Sếp đã Phê Duyệt! Lệnh được ghi vào Sổ Quyết Định và thực thi.');
});

document.getElementById('btn-reject').addEventListener('click', () => {
  if (!approvalBotId) return;
  const bot = bots.get(approvalBotId);
  bot.beacon.visible = false;
  bot.statusText = 'Đã hủy đề xuất theo lệnh Sếp';
  document.getElementById(`dot-${approvalBotId}`)?.classList.remove('wait');
  approvalBotId = null;
  selectBot(bot.spec.id);
  setToast('✕ Đã từ chối khoản chi & lưu lý do vào Sổ Bài Học.');
});

// ============================================================================
// 6. INSPECTOR, CAMERA MODES, SQUAD SWITCHER & MINIMAP
// ============================================================================
function selectBot(id) {
  const b = bots.get(id);
  if (!b) return;
  selectedBotId = id;
  const sp = b.spec;

  document.getElementById('insp-dept').textContent = sp.dept;
  document.getElementById('insp-name').textContent = sp.name;
  document.getElementById('insp-state').textContent = `● ${b.statusText}`;
  document.getElementById('insp-scope').textContent = sp.scope;
  document.getElementById('insp-tier').textContent = `Nấc ${sp.tier} / 5`;
  document.getElementById('insp-model').textContent = sp.model;
  document.getElementById('insp-reviewer').textContent = sp.reviewer;
  document.getElementById('insp-skill-count').textContent = String(sp.skills.length);

  const bar = document.getElementById('insp-tier-bar');
  bar.innerHTML = '';
  for (let i = 1; i <= 5; i++) {
    const seg = document.createElement('div');
    seg.className = `tier-seg ${i <= sp.tier ? 'on' : ''}`;
    bar.appendChild(seg);
  }

  const sw = document.getElementById('insp-skills');
  sw.innerHTML = '';
  sp.skills.forEach((sk) => {
    const pill = document.createElement('span');
    pill.className = 'skill-badge';
    pill.textContent = sk;
    sw.appendChild(pill);
  });

  document.getElementById('approval-card').classList.toggle('visible', approvalBotId === id);
}

function updateMinimap() {
  const svg = document.getElementById('mm-svg');
  let html = `
    <rect x="-20" y="-15" width="40" height="30" fill="none" stroke="#334155" stroke-width="0.6"/>
    <rect x="-19.5" y="-14.5" width="12" height="7.6" fill="rgba(56,189,248,0.08)" stroke="#0284c7" stroke-width="0.35"/>
    <rect x="-7" y="-14.5" width="14" height="7.6" fill="rgba(245,196,81,0.08)" stroke="#f5c451" stroke-width="0.35"/>
    <rect x="7.5" y="-14.5" width="12" height="7.6" fill="rgba(168,85,247,0.08)" stroke="#a855f7" stroke-width="0.35"/>
    <circle cx="0" cy="1.2" r="2.8" fill="rgba(56,189,248,0.12)" stroke="#38bdf8" stroke-width="0.4"/>
  `;
  bots.forEach((b, id) => {
    const hex = '#' + b.spec.color.toString(16).padStart(6, '0');
    html += `<circle id="mm-${id}" cx="${b.root.position.x.toFixed(1)}" cy="${b.root.position.z.toFixed(1)}" r="${id === 'cao' ? 1.35 : 1.05}" fill="${hex}"/>`;
  });
  svg.innerHTML = html;
}

document.querySelectorAll('.chip-btn[data-squad]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.chip-btn[data-squad]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    squadCount = Number(btn.dataset.squad);
    approvalBotId = null;
    populateSquad();
    setToast(`⚡ Đã định hình lại Văn phòng cho đội hình ${squadCount} Robot theo kết quả Quiz!`);
  });
});

document.querySelectorAll('.chip-btn[data-cam]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.chip-btn[data-cam]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    camMode = btn.dataset.cam;
    if (ceoHuman.group) ceoHuman.group.visible = camMode === 'ceo';

    if (camMode === 'orbit') {
      controls.enabled = true;
      camera.position.set(0, 22, 27);
      controls.target.set(0, 1.2, 0.5);
    } else if (camMode === 'warroom') {
      controls.enabled = true;
      camera.position.set(0, 9.5, 11.5);
      controls.target.set(0, 1.4, 0.8);
    } else {
      controls.enabled = false;
      setToast('🚶 Chế độ Đi bộ CEO: Dùng phím W A S D hoặc Click chuột xuống sàn để đi kiểm tra từng bàn Robot!');
    }
  });
});

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
renderer.domElement.addEventListener('pointerdown', (e) => {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);

  const hits = raycaster.intersectObjects(clickableMeshes, false);
  if (hits.length > 0 && hits[0].object.userData.botId) {
    selectBot(hits[0].object.userData.botId);
    spawnWave(bots.get(hits[0].object.userData.botId).root.position, 0xf5c451, 2.4);
    return;
  }

  if (camMode === 'ceo' && floorWalkMesh) {
    const fHit = raycaster.intersectObject(floorWalkMesh, false);
    if (fHit.length > 0) {
      ceoHuman.target = new THREE.Vector3(
        THREE.MathUtils.clamp(fHit[0].point.x, -18, 18),
        0,
        THREE.MathUtils.clamp(fHit[0].point.z, -13, 14)
      );
      spawnWave(ceoHuman.target, 0x10b981, 1.3);
    }
  }
});

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k in ceoHuman.keys) ceoHuman.keys[k] = true;
});
window.addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  if (k in ceoHuman.keys) ceoHuman.keys[k] = false;
});
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});

// ============================================================================
// 7. 60 FPS ANIMATION LOOP
// ============================================================================
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.getElapsedTime();

  if (warRoomHolo) {
    warRoomHolo.rotation.y = t * 0.65;
    warRoomHolo.rotation.x = Math.sin(t * 0.8) * 0.25;
  }
  if (forgeChamberRing) {
    forgeChamberRing.rotation.z = t * 1.4;
    forgeChamberRing.position.y = 1.45 + Math.sin(t * 2.2) * 0.28;
  }

  // Update Every Robot's Walking / Typing / Skill Halo / 2D Label
  bots.forEach((b, id) => {
    b.skillHalo.rotation.z = t * 0.9;
    b.antenna.rotation.y = t * 1.6;

    if (b.waypoints.length > 0) {
      const wp = b.waypoints[0];
      const delta = wp.pos.clone().sub(b.root.position);
      const dist = delta.length();
      if (dist < 0.16) {
        b.root.position.copy(wp.pos);
        b.root.rotation.y = wp.rotY;
        b.waypoints.shift();
        b.leftLeg.rotation.x = 0;
        b.rightLeg.rotation.x = 0;
        document.getElementById(`dot-${id}`)?.classList.remove('walk');
        if (b.onArrive) {
          const cb = b.onArrive;
          b.onArrive = null;
          cb();
        }
      } else {
        delta.normalize();
        b.root.position.addScaledVector(delta, dt * 6.8);
        b.root.rotation.y = Math.atan2(delta.x, delta.z);
        // Brisk robot walk cycle
        const swing = Math.sin(t * 13) * 0.55;
        b.leftLeg.rotation.x = swing;
        b.rightLeg.rotation.x = -swing;
        b.leftArm.rotation.x = b.carrying ? -0.9 : -swing * 0.7;
        b.rightArm.rotation.x = b.carrying ? -0.9 : swing * 0.7;
      }
    } else {
      // Typing / orchestrating subtle motion at station
      b.leftArm.rotation.x = -0.45 + Math.sin(t * 9 + b.root.position.x) * 0.14;
      b.rightArm.rotation.x = -0.45 + Math.cos(t * 9 + b.root.position.z) * 0.14;
    }

    if (b.carryCube.visible) {
      b.carryCube.rotation.y = t * 2.5;
    }
    if (b.beacon.visible) {
      b.beacon.material.opacity = 0.22 + Math.sin(t * 5) * 0.12;
    }

    // Update Minimap Dot
    const mmDot = document.getElementById(`mm-${id}`);
    if (mmDot) {
      mmDot.setAttribute('cx', b.root.position.x.toFixed(1));
      mmDot.setAttribute('cy', b.root.position.z.toFixed(1));
    }

    // Project 2D Label
    const p = b.root.position.clone().add(new THREE.Vector3(0, id === 'cao' ? 2.65 : 2.28, 0));
    p.project(camera);
    if (p.z > 1) {
      b.labelEl.style.display = 'none';
    } else {
      b.labelEl.style.display = 'flex';
      const x = (p.x * 0.5 + 0.5) * window.innerWidth;
      const y = (-p.y * 0.5 + 0.5) * window.innerHeight;
      b.labelEl.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
    }
  });

  // Project Room Zone Headers
  roomLabelObjs.forEach((rz) => {
    const p = rz.pos.clone().project(camera);
    if (p.z > 1) {
      rz.el.style.display = 'none';
    } else {
      rz.el.style.display = 'block';
      const x = (p.x * 0.5 + 0.5) * window.innerWidth;
      const y = (-p.y * 0.5 + 0.5) * window.innerHeight;
      rz.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
    }
  });

  // CEO WASD Camera Mode
  if (camMode === 'ceo' && ceoHuman.group) {
    const mv = new THREE.Vector3();
    if (ceoHuman.keys.w) mv.z -= 1;
    if (ceoHuman.keys.s) mv.z += 1;
    if (ceoHuman.keys.a) mv.x -= 1;
    if (ceoHuman.keys.d) mv.x += 1;
    if (mv.lengthSq() > 0) {
      ceoHuman.target = null;
      mv.normalize().multiplyScalar(dt * 7.5);
      ceoHuman.pos.add(mv);
      ceoHuman.rotY = Math.atan2(mv.x, mv.z);
    } else if (ceoHuman.target) {
      const d = ceoHuman.target.clone().sub(ceoHuman.pos);
      if (d.length() < 0.2) ceoHuman.target = null;
      else {
        d.normalize().multiplyScalar(dt * 7.5);
        ceoHuman.pos.add(d);
        ceoHuman.rotY = Math.atan2(d.x, d.z);
      }
    }
    ceoHuman.pos.x = THREE.MathUtils.clamp(ceoHuman.pos.x, -18, 18);
    ceoHuman.pos.z = THREE.MathUtils.clamp(ceoHuman.pos.z, -13, 14);
    ceoHuman.group.position.copy(ceoHuman.pos);
    ceoHuman.group.rotation.y = ceoHuman.rotY;

    const camGoal = ceoHuman.pos.clone().add(new THREE.Vector3(0, 8.5, 11));
    camera.position.lerp(camGoal, 0.12);
    camera.lookAt(ceoHuman.pos.x, 1.2, ceoHuman.pos.z - 2);
  }

  // Shockwaves
  for (let i = effects.length - 1; i >= 0; i--) {
    const ef = effects[i];
    ef.t += dt * 1.9;
    if (ef.t >= 1) {
      dynamicGroup.remove(ef.ring);
      effects.splice(i, 1);
    } else {
      ef.ring.scale.setScalar(1 + ef.t * ef.maxR);
      ef.ring.material.opacity = (1 - ef.t) * 0.85;
    }
  }

  if (controls.enabled) controls.update();
  composer.render();
}

buildOfficeArchitecture();
populateSquad();
animate();

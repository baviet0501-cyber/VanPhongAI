import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createCurvedWorkstation, getSharedContactShadowTexture } from './scene-architecture.js';

/**
 * 3-Tier Prestige & Rank System:
 * - CHIEF (Rank S — Scale 1.30x, Elevated Marble Dais y=0.22): Sovereign 3-Spire Gold Crown, Winged Gold Pauldrons, Holographic Light Mantle, Diamond Core
 * - LEAD  (Rank A — Scale 1.12x): Tier-Lead Pauldrons, Floating Back Rank Ring, Unique Department Emblem
 * - SPECIALIST (Rank B — Scale 0.98x): Agile Tactical Chassis + Distinct Specialty Gear
 */
export const OFFICE_ROSTER = [
  {
    id: 'cao',
    manifestId: 'cao',
    rank: 'CHIEF',
    rankBadge: '★ TỔNG GIÁM ĐỐC',
    scale: 1.30,
    deskElevationY: 0.22,
    shortName: 'CAO · Giám Đốc AI',
    fullName: 'Tổng Quản CAO — Giám Đốc Điều Hành Tối Cao (Tầng 0)',
    tierLabel: 'BẬC S · TỔNG CHỈ HUY TỐI CAO',
    accentHex: '#f59e0b',
    secondaryHex: '#fef08a',
    roomZone: 'ATRIUM',
    deskPos: new THREE.Vector3(0, 0.22, -9.2),
    deskRotY: 0,
    meetingSeatIndex: 0,
    tripleMonitor: true,
    accessoryType: 'SOVEREIGN_CROWN_AND_CAPE',
    roleDesc: 'Chỉ huy tối cao: Phỏng vấn khóa SSOT, phân rã Goal Contract, cầm trịch Họp Bàn Tròn & cổng tự hành 24/7'
  },
  {
    id: 'reviewer',
    manifestId: 'cao',
    rank: 'SPECIALIST',
    rankBadge: '● GIÁM KHẢO',
    scale: 1.0,
    deskElevationY: 0,
    shortName: 'Giám Khảo Độc Lập',
    fullName: 'Giám Khảo Độc Lập — Chấm Điểm Bài Viết (>= 8.0/10)',
    tierLabel: 'BẬC B · KIỂM ĐỊNH ĐỘC LẬP (TẦNG 0)',
    accentHex: '#d97706',
    secondaryHex: '#fde68a',
    roomZone: 'ATRIUM',
    deskPos: new THREE.Vector3(3.2, 0, 9.6),
    deskRotY: -Math.PI * 0.75,
    meetingSeatIndex: 10,
    tripleMonitor: false,
    accessoryType: 'JUDGE_BALANCE_HALO',
    roleDesc: 'Lượt chấm điểm độc lập trong code (ClaudeCliProvider, không có tool): bài viết đạt từ 8.0/10 mới được phép đăng.'
  },
  {
    id: 'agent_01_brand_architect',
    manifestId: 'agent_01_brand_architect',
    rank: 'LEAD',
    rankBadge: '◆ TRƯỞNG KHỐI',
    scale: 1.12,
    deskElevationY: 0,
    shortName: '01 · Trưởng Kiến Trúc',
    fullName: 'Agent 01 — Trưởng Khối Kiến Trúc Thương Hiệu & Biên Lãi',
    tierLabel: 'BẬC A · TRƯỞNG KHỐI BRAIN (TẦNG 1)',
    accentHex: '#2563eb',
    secondaryHex: '#93c5fd',
    roomZone: 'NW',
    deskPos: new THREE.Vector3(-15.0, 0, -9.6),
    deskRotY: Math.PI / 2,
    meetingSeatIndex: 1,
    tripleMonitor: true,
    accessoryType: 'ARCHITECT_HOLOCUBE',
    roleDesc: 'Trưởng khối Chiến lược: Khóa định vị USP, chân dung ICP, toán học biên lãi COD & khiên pháp lý'
  },
  {
    id: 'agent_02_competitor_spy',
    manifestId: 'agent_02_competitor_spy',
    rank: 'SPECIALIST',
    rankBadge: '● TRINH SÁT',
    scale: 0.98,
    deskElevationY: 0,
    shortName: '02 · Tình Báo Đối Thủ',
    fullName: 'Agent 02 — Chuyên Viên Trinh Sát Đối Thủ & VoC',
    tierLabel: 'BẬC B · TÌNH BÁO CHIẾN THUẬT (TẦNG 1)',
    accentHex: '#0284c7',
    secondaryHex: '#7dd3fc',
    roomZone: 'NW',
    deskPos: new THREE.Vector3(-15.0, 0, -4.5),
    deskRotY: Math.PI / 2,
    meetingSeatIndex: 2,
    tripleMonitor: false,
    accessoryType: 'RECON_RADAR_MONOCLE',
    roleDesc: 'Đào sâu thư viện quảng cáo đối thủ & trích xuất nguyên văn nỗi đau khách hàng (VoC)'
  },
  {
    id: 'agent_tin_tuc',
    manifestId: 'agent_02_competitor_spy',
    rank: 'SPECIALIST',
    rankBadge: '● BẢN TIN NGÀNH',
    scale: 0.98,
    deskElevationY: 0,
    shortName: 'Bản Tin Ngành',
    fullName: 'Biên Tập Viên Bản Tin Ngành (Hằng Ngày)',
    tierLabel: 'BẬC B · BẢN TIN THỊ TRƯỜNG (TẦNG 1)',
    accentHex: '#0ea5e9',
    secondaryHex: '#bae6fd',
    roomZone: 'NW',
    deskPos: new THREE.Vector3(-10.4, 0, -4.0),
    deskRotY: Math.PI,
    meetingSeatIndex: 9,
    tripleMonitor: false,
    accessoryType: 'NEWS_ANTENNA_TABLET',
    roleDesc: 'Mỗi ngày chọn 3–7 tin ngành mới nhất trong 7 ngày, kiểm chứng trích dẫn nguyên văn và loại tin nhạy cảm.'
  },
  {
    id: 'agent_03_content_matrix',
    manifestId: 'agent_03_content_matrix',
    rank: 'SPECIALIST',
    rankBadge: '● BIÊN KỊCH',
    scale: 1.0,
    deskElevationY: 0,
    shortName: '03 · Biên Kịch 5-Hook',
    fullName: 'Agent 03 — Chuyên Gia Ma Trận Content & 18 Đòn Hook',
    tierLabel: 'BẬC B · SÁNG TẠO NỘI DUNG (TẦNG 1)',
    accentHex: '#6366f1',
    secondaryHex: '#c7d2fe',
    roomZone: 'NW',
    deskPos: new THREE.Vector3(-10.4, 0, -10.2),
    deskRotY: 0,
    meetingSeatIndex: 3,
    tripleMonitor: true,
    accessoryType: 'COPYWRITER_HEADPHONES_CARDS',
    roleDesc: 'Biên soạn ma trận 20 ô nội dung, 5 biến thể mở đầu 3s & lọc sạch văn mẫu AI'
  },
  {
    id: 'agent_04_workflow_packager',
    manifestId: 'agent_04_workflow_packager',
    rank: 'LEAD',
    rankBadge: '◆ ĐẠO DIỄN',
    scale: 1.13,
    deskElevationY: 0,
    shortName: '04 · Đạo Diễn 9:16',
    fullName: 'Agent 04 — Đạo Diễn Trưởng ALL1 WorkFlow Studio 9:16',
    tierLabel: 'BẬC A · ĐẠO DIỄN TRƯỞNG (TẦNG 2)',
    accentHex: '#8b5cf6',
    secondaryHex: '#ddd6fe',
    roomZone: 'NE',
    deskPos: new THREE.Vector3(13.2, 0, -6.8),
    deskRotY: Math.PI,
    meetingSeatIndex: 4,
    tripleMonitor: true,
    accessoryType: 'DIRECTOR_LENS_9X16',
    roleDesc: 'Chỉ huy Studio Tầng 2: Đóng gói lô JSON + CSV xuất hàng loạt video dọc 9:16 đa biến thể'
  },
  {
    id: 'agent_05_browser_publisher',
    manifestId: 'agent_05_browser_publisher',
    rank: 'SPECIALIST',
    rankBadge: '● ĐIỀU PHỐI PAGE',
    scale: 0.98,
    deskElevationY: 0,
    shortName: '05 · Xuất Bản Page',
    fullName: 'Agent 05 — Chuyên Viên Điều Phối All1 Browser Đa Fanpage',
    tierLabel: 'BẬC B · PHÁT SÓNG ĐA KÊNH (TẦNG 3)',
    accentHex: '#10b981',
    secondaryHex: '#a7f3d0',
    roomZone: 'SE',
    deskPos: new THREE.Vector3(10.5, 0, 9.8),
    deskRotY: Math.PI,
    meetingSeatIndex: 5,
    tripleMonitor: false,
    accessoryType: 'PUBLISHER_SATELLITE_FIN',
    roleDesc: 'Đăng bài & Reels MP4 <=150MB lên dàn Fanpage chính chủ kèm bình luận đầu tiên'
  },
  {
    id: 'agent_06_ads_performance',
    manifestId: 'agent_06_ads_performance',
    rank: 'LEAD',
    rankBadge: '◆ BÁC SĨ ADS',
    scale: 1.12,
    deskElevationY: 0,
    shortName: '06 · Trưởng Meta Ads',
    fullName: 'Agent 06 — Trưởng Khối Bác Sĩ Meta Ads & Kiểm Toán TCPL',
    tierLabel: 'BẬC A · TRƯỞNG KHỐI HIỆU SUẤT (TẦNG 3)',
    accentHex: '#059669',
    secondaryHex: '#fde68a',
    roomZone: 'SE',
    deskPos: new THREE.Vector3(15.0, 0, 6.8),
    deskRotY: -Math.PI / 2,
    meetingSeatIndex: 6,
    tripleMonitor: true,
    accessoryType: 'ADS_DOCTOR_SHIELD_BARS',
    roleDesc: 'Trưởng khối Hiệu suất: Chẩn đoán 8 bệnh Ads, cắt lỗ theo TCPL & khóa cứng nháp PAUSED'
  },
  {
    id: 'agent_07_chat_closer',
    manifestId: 'agent_07_08_chat_bowtie',
    rank: 'LEAD',
    rankBadge: '◆ TRƯỞNG SALE',
    scale: 1.11,
    deskElevationY: 0,
    shortName: '07 · Trưởng Chốt Đơn',
    fullName: 'Agent 07 — Trưởng Khối Chốt Đơn Đa Kênh ALL1 Chat',
    tierLabel: 'BẬC A · TRƯỞNG CHỐT ĐƠN (TẦNG 4)',
    accentHex: '#06b6d4',
    secondaryHex: '#a5f3fc',
    roomZone: 'SW',
    deskPos: new THREE.Vector3(-10.5, 0, 9.8),
    deskRotY: Math.PI,
    meetingSeatIndex: 7,
    tripleMonitor: true,
    accessoryType: 'CLOSER_BOOM_MIC_RING',
    roleDesc: 'Trưởng khối Sale: Chốt đơn đa kênh Messenger/Zalo OA đúng bảng giá SSOT & chuyển người thật'
  },
  {
    id: 'agent_08_care_bowtie',
    manifestId: 'agent_07_08_chat_bowtie',
    rank: 'SPECIALIST',
    rankBadge: '● CSKH HÌNH NƠ',
    scale: 0.98,
    deskElevationY: 0,
    shortName: '08 · Hậu Mãi Hình Nơ',
    fullName: 'Agent 08 — Chuyên Viên Chăm Sóc Hậu Mãi & Mua Lại Hình Nơ',
    tierLabel: 'BẬC B · CHĂM SÓC BOWTIE (TẦNG 4)',
    accentHex: '#f43f5e',
    secondaryHex: '#fecdd3',
    roomZone: 'SW',
    deskPos: new THREE.Vector3(-15.0, 0, 6.8),
    deskRotY: Math.PI / 2,
    meetingSeatIndex: 8,
    tripleMonitor: false,
    accessoryType: 'CARE_BOWTIE_HEART',
    roleDesc: 'Chăm sóc sau mua Ngày 0-2-7 đúng cửa sổ 24h/48h & tự động nhắc mua lặp lại đúng chu kỳ'
  }
];

const DOORWAY_PORTALS = {
  NW: { inside: new THREE.Vector3(-8.4, 0, -6.8), outside: new THREE.Vector3(-4.8, 0, -6.8) },
  NE: { inside: new THREE.Vector3(8.4, 0, -6.8), outside: new THREE.Vector3(4.8, 0, -6.8) },
  SE: { inside: new THREE.Vector3(8.4, 0, 6.8), outside: new THREE.Vector3(4.8, 0, 6.8) },
  SW: { inside: new THREE.Vector3(-8.4, 0, 6.8), outside: new THREE.Vector3(-4.8, 0, 6.8) }
};

/**
 * Role-specific LED visor expressions — Chief has hawk-crest eyes, Spy has crosshair eye, Copywriter has waveform, etc.!
 */
function createVisorFaceTexture(spec) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;

  function draw(mode = 'FOCUS') {
    const g = canvas.getContext('2d');
    g.fillStyle = '#050811';
    g.fillRect(0, 0, 256, 128);

    const eyeColor =
      mode === 'ALERT'
        ? '#fbbf24'
        : mode === 'STANDBY'
          ? '#475569'
          : spec.rank === 'CHIEF'
            ? '#fcd34d'
            : spec.accentHex;

    g.fillStyle = eyeColor;
    g.strokeStyle = eyeColor;
    g.shadowColor = eyeColor;
    g.shadowBlur = mode === 'STANDBY' ? 0 : 18;

    if (mode === 'BLINK') {
      g.fillRect(54, 62, 50, 6);
      g.fillRect(152, 62, 50, 6);
    } else if (mode === 'HAPPY') {
      g.lineWidth = 10;
      g.beginPath();
      g.arc(80, 72, 22, Math.PI, 0, false);
      g.stroke();
      g.beginPath();
      g.arc(176, 72, 22, Math.PI, 0, false);
      g.stroke();
    } else if (spec.rank === 'CHIEF') {
      // Sovereign sharp angled command eyes + central diamond pip
      g.beginPath();
      g.moveTo(48, 46);
      g.lineTo(106, 56);
      g.lineTo(100, 76);
      g.lineTo(52, 68);
      g.closePath();
      g.fill();

      g.beginPath();
      g.moveTo(208, 46);
      g.lineTo(150, 56);
      g.lineTo(156, 76);
      g.lineTo(204, 68);
      g.closePath();
      g.fill();

      g.fillRect(124, 34, 8, 8);
    } else if (spec.id === 'agent_02_competitor_spy') {
      // Left normal eye + Right tactical crosshair target reticle
      g.beginPath();
      g.roundRect(58, 48, 42, 30, 10);
      g.fill();

      g.lineWidth = 5;
      g.beginPath();
      g.arc(176, 63, 19, 0, Math.PI * 2);
      g.stroke();
      g.fillRect(173, 59, 6, 8);
    } else if (spec.id === 'agent_tin_tuc') {
      // News scan visor eyes + subtle live ticker bar
      g.beginPath();
      g.roundRect(54, 46, 46, 26, 8);
      g.roundRect(156, 46, 46, 26, 8);
      g.fill();
      g.fillRect(62, 84, 132, 6);
    } else if (spec.id === 'reviewer') {
      // Crisp symmetric judge visor
      g.beginPath();
      g.roundRect(52, 48, 48, 28, 6);
      g.roundRect(156, 48, 48, 28, 6);
      g.fill();
      g.fillRect(118, 56, 20, 8);
    } else if (spec.id === 'agent_08_care_bowtie') {
      // Warm gentle curved eyes
      g.beginPath();
      g.roundRect(58, 46, 40, 34, 17);
      g.roundRect(158, 46, 40, 34, 17);
      g.fill();
    } else {
      g.beginPath();
      g.roundRect(58, 46, 44, 32, 11);
      g.roundRect(154, 46, 44, 32, 11);
      g.fill();
    }

    texture.needsUpdate = true;
  }

  draw('FOCUS');
  return { texture, draw };
}

/**
 * Attaches unmistakable rank armor & specialty role props to each of the 9 AI Androids.
 */
function attachRankAndRoleGear(spec, { root, bodyGroup, headGroup, accentMat, goldMetalMat, silverMetalMat }) {
  const floatingParts = [];

  // 1. RANK-LEVEL PRESTIGE (CHIEF vs LEAD vs SPECIALIST)
  if (spec.rank === 'CHIEF') {
    // Sovereign Ground Aura Ring
    const floorHalo = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.5, 40),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide, transparent: true, opacity: 0.75 })
    );
    floorHalo.rotation.x = -Math.PI / 2;
    floorHalo.position.y = 0.015;
    root.add(floorHalo);

    // Winged 24K Gold Shoulder Pauldrons
    for (const side of [-1, 1]) {
      const pauldron = new THREE.Mesh(
        new RoundedBoxGeometry(0.2, 0.11, 0.24, 3, 0.03),
        goldMetalMat
      );
      pauldron.position.set(side * 0.28, 0.56, 0);
      pauldron.rotation.z = side * -0.28;
      pauldron.castShadow = true;
      bodyGroup.add(pauldron);

      const wingFin = new THREE.Mesh(new RoundedBoxGeometry(0.04, 0.22, 0.14, 2, 0.015), accentMat);
      wingFin.position.set(side * 0.34, 0.66, -0.04);
      wingFin.rotation.z = side * -0.35;
      bodyGroup.add(wingFin);
    }

    // Translucent Golden Holographic Command Mantle / Cape behind torso
    const capeGeo = new THREE.CylinderGeometry(0.18, 0.36, 0.86, 20, 1, true, -Math.PI * 0.36, Math.PI * 0.72);
    const cape = new THREE.Mesh(
      capeGeo,
      new THREE.MeshPhysicalMaterial({
        color: 0xf59e0b,
        emissive: 0xd97706,
        emissiveIntensity: 0.75,
        transparent: true,
        opacity: 0.42,
        roughness: 0.15,
        side: THREE.DoubleSide
      })
    );
    cape.position.set(0, 0.14, -0.11);
    cape.rotation.y = Math.PI;
    cape.rotation.x = 0.14;
    bodyGroup.add(cape);

    // Sovereign 3-Spire Floating Golden Crown Halo above Head
    const crownGroup = new THREE.Group();
    crownGroup.position.set(0, 0.28, 0);
    const crownRing = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.02, 14, 36), accentMat);
    crownRing.rotation.x = Math.PI / 2;
    crownGroup.add(crownRing);

    for (const [cx, cy, cz, ch] of [
      [0, 0.08, 0.13, 0.13],
      [-0.1, 0.06, 0.09, 0.09],
      [0.1, 0.06, 0.09, 0.09]
    ]) {
      const spire = new THREE.Mesh(new THREE.OctahedronGeometry(ch * 0.55, 0), accentMat);
      spire.scale.set(0.65, 1.6, 0.65);
      spire.position.set(cx, cy, cz);
      crownGroup.add(spire);
    }
    headGroup.add(crownGroup);
    floatingParts.push({ mesh: crownGroup, baseY: 0.28, bobAmp: 0.025, rotSpeed: 0.6 });

    // Diamond Golden Chest Core
    const diamondCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), accentMat);
    diamondCore.position.set(0, 0.39, 0.2);
    bodyGroup.add(diamondCore);
  } else if (spec.rank === 'LEAD') {
    // Tier-Lead Brushed Platinum Pauldrons + Back Rank Halo Ring
    for (const side of [-1, 1]) {
      const pauldron = new THREE.Mesh(
        new RoundedBoxGeometry(0.16, 0.085, 0.2, 3, 0.025),
        silverMetalMat
      );
      pauldron.position.set(side * 0.26, 0.53, 0);
      pauldron.rotation.z = side * -0.2;
      bodyGroup.add(pauldron);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.022, 0.21), accentMat);
      trim.position.set(side * 0.26, 0.575, 0);
      trim.rotation.z = side * -0.2;
      bodyGroup.add(trim);
    }

    const backHalo = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.016, 12, 36), accentMat);
    backHalo.position.set(0, 0.48, -0.17);
    bodyGroup.add(backHalo);
  }

  // 2. INDIVIDUAL ROLE SPECIALTY PROPS (Unique to each Agent 01..08!)
  switch (spec.accessoryType) {
    case 'ARCHITECT_HOLOCUBE': {
      // Agent 01: Forehead Architect Diadem + Orbiting Wireframe Blueprint Cube
      const diadem = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), accentMat);
      diadem.position.set(0, 0.16, 0.16);
      headGroup.add(diadem);

      const cubeGroup = new THREE.Group();
      cubeGroup.position.set(-0.38, 0.68, 0.08);
      const wireCube = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.16, 0.16),
        new THREE.MeshBasicMaterial({ color: spec.accentHex, wireframe: true })
      );
      const innerCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), accentMat);
      cubeGroup.add(wireCube, innerCore);
      bodyGroup.add(cubeGroup);
      floatingParts.push({ mesh: cubeGroup, baseY: 0.68, bobAmp: 0.04, rotSpeed: 1.4 });
      break;
    }

    case 'RECON_RADAR_MONOCLE': {
      // Agent 02: Swept Dual Radar Antenna Ears + Glowing Cyan Recon Monocle over Right Eye
      for (const side of [-1, 1]) {
        const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.018, 0.24, 10), silverMetalMat);
        ant.position.set(side * 0.19, 0.14, -0.02);
        ant.rotation.z = side * -0.22;
        ant.rotation.x = -0.25;
        headGroup.add(ant);

        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 10), accentMat);
        tip.position.set(side * 0.22, 0.25, -0.05);
        headGroup.add(tip);
      }

      const monocle = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.01, 12, 24), accentMat);
      monocle.position.set(0.068, 0.015, 0.195);
      headGroup.add(monocle);
      break;
    }

    case 'COPYWRITER_HEADPHONES_CARDS': {
      // Agent 03: Studio Headphones + 3 Floating Hook Storyboard Cards
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(0.195, 0.02, 12, 32, Math.PI),
        silverMetalMat
      );
      band.position.set(0, 0.02, 0);
      headGroup.add(band);

      for (const side of [-1, 1]) {
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.045, 18), accentMat);
        cup.rotation.z = Math.PI / 2;
        cup.position.set(side * 0.195, 0.01, 0);
        headGroup.add(cup);
      }

      const cardsGroup = new THREE.Group();
      cardsGroup.position.set(0.38, 0.62, 0.1);
      for (let c = -1; c <= 1; c++) {
        const card = new THREE.Mesh(new RoundedBoxGeometry(0.09, 0.14, 0.012, 2, 0.004), accentMat);
        card.position.set(c * 0.055, Math.abs(c) * -0.015, 0);
        card.rotation.z = -c * 0.24;
        cardsGroup.add(card);
      }
      bodyGroup.add(cardsGroup);
      floatingParts.push({ mesh: cardsGroup, baseY: 0.62, bobAmp: 0.035, rotSpeed: 0.5 });
      break;
    }

    case 'DIRECTOR_LENS_9X16': {
      // Agent 04: Cinema Visor Hood + Floating 9:16 Reels Frame Hologram
      const visorHood = new THREE.Mesh(
        new RoundedBoxGeometry(0.26, 0.04, 0.09, 2, 0.008),
        silverMetalMat
      );
      visorHood.position.set(0, 0.085, 0.17);
      headGroup.add(visorHood);

      const frameGroup = new THREE.Group();
      frameGroup.position.set(0.4, 0.68, 0.12);
      const vFrame = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.25, 0.015),
        new THREE.MeshBasicMaterial({ color: spec.accentHex, wireframe: true })
      );
      const playTri = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.07, 3), accentMat);
      playTri.rotation.z = -Math.PI / 2;
      frameGroup.add(vFrame, playTri);
      bodyGroup.add(frameGroup);
      floatingParts.push({ mesh: frameGroup, baseY: 0.68, bobAmp: 0.04, rotSpeed: 0.9 });
      break;
    }

    case 'PUBLISHER_SATELLITE_FIN': {
      // Agent 05: Broadcast Signal Fin on Crown + 3 Orbiting Fanpage Nodes
      const fin = new THREE.Mesh(new RoundedBoxGeometry(0.03, 0.13, 0.18, 2, 0.01), accentMat);
      fin.position.set(0, 0.21, -0.01);
      headGroup.add(fin);

      const orbitGroup = new THREE.Group();
      orbitGroup.position.set(0, 0.58, 0);
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2;
        const sat = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 12), accentMat);
        sat.position.set(Math.cos(a) * 0.34, 0, Math.sin(a) * 0.34);
        orbitGroup.add(sat);
      }
      bodyGroup.add(orbitGroup);
      floatingParts.push({ mesh: orbitGroup, baseY: 0.58, bobAmp: 0.015, rotSpeed: 2.1 });
      break;
    }

    case 'ADS_DOCTOR_SHIELD_BARS': {
      // Agent 06: Medical/Diagnostic Cross Emblem on Chest + 3 Rising Profit Bars beside Shoulder
      const crossH = new THREE.Mesh(new RoundedBoxGeometry(0.13, 0.04, 0.035, 2, 0.008), accentMat);
      crossH.position.set(0, 0.38, 0.2);
      const crossV = new THREE.Mesh(new RoundedBoxGeometry(0.04, 0.13, 0.035, 2, 0.008), accentMat);
      crossV.position.set(0, 0.38, 0.2);
      bodyGroup.add(crossH, crossV);

      const chartGroup = new THREE.Group();
      chartGroup.position.set(0.38, 0.64, 0.08);
      const barHeights = [0.09, 0.15, 0.22];
      barHeights.forEach((bh, idx) => {
        const bar = new THREE.Mesh(
          new RoundedBoxGeometry(0.04, bh, 0.04, 2, 0.008),
          idx === 2 ? goldMetalMat : accentMat
        );
        bar.position.set((idx - 1) * 0.06, bh / 2 - 0.06, 0);
        chartGroup.add(bar);
      });
      bodyGroup.add(chartGroup);
      floatingParts.push({ mesh: chartGroup, baseY: 0.64, bobAmp: 0.03, rotSpeed: 0.7 });
      break;
    }

    case 'CLOSER_BOOM_MIC_RING': {
      // Agent 07: Executive Boom Headset Mic curving across cheek + Cyan Target Ring
      const earPiece = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 16), accentMat);
      earPiece.rotation.z = Math.PI / 2;
      earPiece.position.set(-0.19, 0.0, 0.02);
      headGroup.add(earPiece);

      const boomArm = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.18, 10), silverMetalMat);
      boomArm.position.set(-0.12, -0.05, 0.14);
      boomArm.rotation.z = 1.15;
      boomArm.rotation.y = 0.55;
      headGroup.add(boomArm);

      const micTip = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 10), accentMat);
      micTip.position.set(-0.04, -0.07, 0.195);
      headGroup.add(micTip);
      break;
    }

    case 'CARE_BOWTIE_HEART': {
      // Agent 08: Floating Ribbon-Bowtie Halo above Head + Warm Rose Care Core
      const bowGroup = new THREE.Group();
      bowGroup.position.set(0, 0.25, 0.02);
      const wL = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.12, 4), accentMat);
      wL.rotation.z = -Math.PI / 2;
      wL.position.x = -0.06;
      const wR = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.12, 4), accentMat);
      wR.rotation.z = Math.PI / 2;
      wR.position.x = 0.06;
      const centerPearl = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 12), goldMetalMat);
      bowGroup.add(wL, wR, centerPearl);
      headGroup.add(bowGroup);
      floatingParts.push({ mesh: bowGroup, baseY: 0.25, bobAmp: 0.025, rotSpeed: 0.8 });
      break;
    }

    case 'NEWS_ANTENNA_TABLET': {
      // News Agent: Dual Broadcast Fin Antennas + Floating News Ticker Tablet
      for (const side of [-1, 1]) {
        const fin = new THREE.Mesh(new RoundedBoxGeometry(0.022, 0.14, 0.07, 2, 0.006), accentMat);
        fin.position.set(side * 0.18, 0.13, -0.03);
        fin.rotation.z = side * -0.18;
        headGroup.add(fin);
      }

      const tabletGroup = new THREE.Group();
      tabletGroup.position.set(0.37, 0.64, 0.1);
      const tablet = new THREE.Mesh(
        new RoundedBoxGeometry(0.2, 0.14, 0.014, 2, 0.005),
        new THREE.MeshBasicMaterial({ color: spec.accentHex, wireframe: true })
      );
      const newsCore = new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.024, 0.018, 2, 0.004), accentMat);
      newsCore.position.y = 0.025;
      const newsSub = new THREE.Mesh(new RoundedBoxGeometry(0.11, 0.018, 0.018, 2, 0.004), silverMetalMat);
      newsSub.position.y = -0.02;
      tabletGroup.add(tablet, newsCore, newsSub);
      bodyGroup.add(tabletGroup);
      floatingParts.push({ mesh: tabletGroup, baseY: 0.64, bobAmp: 0.032, rotSpeed: 0.75 });
      break;
    }

    case 'JUDGE_BALANCE_HALO': {
      // Independent Reviewer: Golden Scale Halo + Floating Score Seal
      const haloRing = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.016, 12, 32), goldMetalMat);
      haloRing.rotation.x = Math.PI / 2;
      haloRing.position.set(0, 0.26, 0);
      headGroup.add(haloRing);

      const sealGroup = new THREE.Group();
      sealGroup.position.set(-0.36, 0.66, 0.08);
      const sealBeam = new THREE.Mesh(new RoundedBoxGeometry(0.2, 0.022, 0.022, 2, 0.005), goldMetalMat);
      const panL = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.02, 0.03, 14), accentMat);
      panL.position.set(-0.085, -0.045, 0);
      const panR = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.02, 0.03, 14), accentMat);
      panR.position.set(0.085, -0.045, 0);
      sealGroup.add(sealBeam, panL, panR);
      bodyGroup.add(sealGroup);
      floatingParts.push({ mesh: sealGroup, baseY: 0.66, bobAmp: 0.03, rotSpeed: 0.65 });
      break;
    }
  }

  return floatingParts;
}

/**
 * Builds a sleek sculpted PBR Humanoid Android scaled & armored according to Rank.
 */
function buildRankedHumanoidAndroidMesh(spec) {
  const root = new THREE.Group();
  const shadowTex = getSharedContactShadowTexture();

  // Soft Grounding Foot Contact Shadow
  const footShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.82 * spec.scale, 0.82 * spec.scale),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
  );
  footShadow.rotation.x = -Math.PI / 2;
  footShadow.position.y = 0.01;
  root.add(footShadow);

  const scaledRig = new THREE.Group();
  scaledRig.scale.setScalar(spec.scale);
  root.add(scaledRig);

  const shellMat = new THREE.MeshPhysicalMaterial({
    color: spec.rank === 'CHIEF' ? 0xffffff : 0xf8fafc,
    roughness: 0.16,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08
  });
  const titaniumMat = new THREE.MeshStandardMaterial({
    color: spec.rank === 'CHIEF' ? 0x475569 : 0x64748b,
    roughness: 0.26,
    metalness: 0.85
  });
  const goldMetalMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xd97706,
    emissiveIntensity: 0.45,
    roughness: 0.18,
    metalness: 0.92
  });
  const silverMetalMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.2,
    metalness: 0.88
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.accentHex),
    emissive: new THREE.Color(spec.accentHex),
    emissiveIntensity: 0.72,
    roughness: 0.18,
    metalness: 0.35
  });

  // Pelvis & Sculpted V-Tapered Torso
  const bodyGroup = new THREE.Group();
  bodyGroup.position.y = 0.78;
  scaledRig.add(bodyGroup);

  const pelvis = new THREE.Mesh(
    new RoundedBoxGeometry(0.28, 0.15, 0.2, 3, 0.04),
    spec.rank === 'CHIEF' ? goldMetalMat : titaniumMat
  );
  bodyGroup.add(pelvis);

  const abdomen = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.135, 0.2, 20), titaniumMat);
  abdomen.position.y = 0.16;
  bodyGroup.add(abdomen);

  const chestArmor = new THREE.Mesh(
    new RoundedBoxGeometry(0.39, 0.34, 0.27, 4, 0.065),
    shellMat
  );
  chestArmor.position.y = 0.37;
  chestArmor.castShadow = true;
  bodyGroup.add(chestArmor);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.024, 14, 32), accentMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.55;
  bodyGroup.add(collar);

  if (spec.rank !== 'CHIEF' && spec.accessoryType !== 'ADS_DOCTOR_SHIELD_BARS') {
    const chestBadge = new THREE.Mesh(
      new RoundedBoxGeometry(spec.rank === 'LEAD' ? 0.17 : 0.12, 0.055, 0.035, 2, 0.01),
      accentMat
    );
    chestBadge.position.set(0, 0.39, 0.14);
    bodyGroup.add(chestBadge);
  }

  // Sculpted Helmet Head + Curved Panoramic Obsidian Visor
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.074, 0.11, 16), titaniumMat);
  neck.position.y = 0.6;
  bodyGroup.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.y = 0.78;
  bodyGroup.add(headGroup);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.188, 32, 24), shellMat);
  cranium.scale.set(0.96, 1.06, 0.98);
  cranium.castShadow = true;
  headGroup.add(cranium);

  // Curved Panoramic Visor wrapping smoothly around front of helmet!
  const visor = createVisorFaceTexture(spec);
  const curvedVisorGeo = new THREE.CylinderGeometry(
    0.184,
    0.184,
    0.125,
    28,
    1,
    true,
    -Math.PI * 0.32,
    Math.PI * 0.64
  );
  const visorMesh = new THREE.Mesh(
    curvedVisorGeo,
    new THREE.MeshBasicMaterial({ map: visor.texture })
  );
  visorMesh.position.set(0, 0.008, 0.006);
  headGroup.add(visorMesh);

  // Articulated Capsule Arms
  function createArm(side) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.25, 0.49, 0);

    const shoulderJoint = new THREE.Mesh(
      new THREE.SphereGeometry(0.058, 16, 16),
      spec.rank === 'CHIEF' ? goldMetalMat : titaniumMat
    );
    pivot.add(shoulderJoint);

    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.18, 8, 14), shellMat);
    upper.position.y = -0.14;
    upper.castShadow = true;
    pivot.add(upper);

    const elbow = new THREE.Group();
    elbow.position.y = -0.27;
    pivot.add(elbow);

    const elbowJoint = new THREE.Mesh(new THREE.SphereGeometry(0.042, 14, 14), titaniumMat);
    elbow.add(elbowJoint);

    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.038, 0.17, 8, 14), shellMat);
    forearm.position.y = -0.13;
    forearm.castShadow = true;
    elbow.add(forearm);

    const hand = new THREE.Mesh(
      new RoundedBoxGeometry(0.055, 0.07, 0.065, 2, 0.015),
      spec.rank === 'CHIEF' ? goldMetalMat : titaniumMat
    );
    hand.position.y = -0.26;
    elbow.add(hand);

    bodyGroup.add(pivot);
    return { pivot, elbow, hand };
  }

  const leftArm = createArm(-1);
  const rightArm = createArm(1);

  // HDR Glowing Data Briefcase for Inter-Room Handoffs
  const briefcase = new THREE.Mesh(
    new RoundedBoxGeometry(0.28, 0.2, 0.075, 2, 0.015),
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(spec.accentHex),
      emissive: new THREE.Color(spec.accentHex),
      emissiveIntensity: 1.65,
      roughness: 0.12
    })
  );
  briefcase.position.set(0.06, -0.34, 0.04);
  briefcase.visible = false;
  rightArm.elbow.add(briefcase);

  // Articulated Capsule Legs + Beveled Boots
  function createLeg(side) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.1, 0.72, 0);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.054, 0.23, 8, 16), shellMat);
    thigh.position.y = -0.17;
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -0.35;
    hip.add(knee);

    const kneeJoint = new THREE.Mesh(
      new THREE.SphereGeometry(0.046, 14, 14),
      spec.rank === 'CHIEF' ? goldMetalMat : titaniumMat
    );
    knee.add(kneeJoint);

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.22, 8, 16), shellMat);
    shin.position.y = -0.17;
    shin.castShadow = true;
    knee.add(shin);

    const boot = new THREE.Mesh(
      new RoundedBoxGeometry(0.1, 0.06, 0.2, 2, 0.018),
      spec.rank === 'CHIEF' ? goldMetalMat : titaniumMat
    );
    boot.position.set(0, -0.34, 0.04);
    boot.castShadow = true;
    knee.add(boot);

    scaledRig.add(hip);
    return { hip, knee };
  }

  const leftLeg = createLeg(-1);
  const rightLeg = createLeg(1);

  const floatingParts = attachRankAndRoleGear(spec, {
    root: scaledRig,
    bodyGroup,
    headGroup,
    accentMat,
    goldMetalMat,
    silverMetalMat
  });

  // Invisible Raycast Hitbox
  const hitCylinder = new THREE.Mesh(
    new THREE.CylinderGeometry(0.48 * spec.scale, 0.48 * spec.scale, 2.0 * spec.scale, 12),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitCylinder.position.y = 1.0 * spec.scale;
  hitCylinder.userData.clickable = { kind: 'robot', agentId: spec.id, label: spec.fullName };
  root.add(hitCylinder);

  return {
    root,
    scaledRig,
    bodyGroup,
    headGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    briefcase,
    accentMat,
    visor,
    floatingParts,
    hitCylinder
  };
}

function buildSafeWaypointPath(fromPos, fromZone, toPos, toZone) {
  const points = [];
  if (fromZone === toZone) {
    points.push(toPos.clone());
    return points;
  }

  if (fromZone !== 'ATRIUM' && DOORWAY_PORTALS[fromZone]) {
    points.push(DOORWAY_PORTALS[fromZone].inside.clone());
    points.push(DOORWAY_PORTALS[fromZone].outside.clone());
  }

  if (toZone !== 'ATRIUM' && DOORWAY_PORTALS[toZone]) {
    points.push(DOORWAY_PORTALS[toZone].outside.clone());
    points.push(DOORWAY_PORTALS[toZone].inside.clone());
  }

  points.push(toPos.clone());
  return points;
}

export function createOfficeRobotsController(scene, interactables) {
  const robots = new Map();

  for (const spec of OFFICE_ROSTER) {
    const ws = createCurvedWorkstation({
      accentHex: spec.accentHex,
      tripleMonitor: spec.tripleMonitor,
      isExecutive: spec.rank === 'CHIEF'
    });
    ws.group.position.copy(spec.deskPos);
    ws.group.rotation.y = spec.deskRotY;
    scene.add(ws.group);

    const rig = buildRankedHumanoidAndroidMesh(spec);
    rig.root.position.copy(spec.deskPos);
    rig.root.rotation.y = spec.deskRotY;
    scene.add(rig.root);
    interactables.push(rig.hitCylinder);

    robots.set(spec.id, {
      spec,
      ws,
      rig,
      activeInBrand: true,
      currentMood: 'FOCUS',
      state: 'DESK_TYPING',
      currentZone: spec.roomZone,
      waypoints: [],
      carryingBriefcase: false,
      targetRotY: spec.deskRotY,
      statusBubble:
        spec.rank === 'CHIEF'
          ? 'Đang chỉ huy toàn văn phòng từ Đài Trung Tâm'
          : 'Đang trực tại trạm chuyên môn',
      onArriveCallback: null,
      blinkTimer: Math.random() * 4
    });
  }

  function applySeatedPose(bot, elapsedSec, isTyping) {
    const { rig } = bot;
    rig.bodyGroup.position.y = 0.56;
    rig.leftLeg.hip.position.y = 0.52;
    rig.rightLeg.hip.position.y = 0.52;
    rig.leftLeg.hip.rotation.x = -Math.PI / 2.15;
    rig.rightLeg.hip.rotation.x = -Math.PI / 2.15;
    rig.leftLeg.knee.rotation.x = Math.PI / 2.15;
    rig.rightLeg.knee.rotation.x = Math.PI / 2.15;

    if (isTyping) {
      const speed = elapsedSec * 9.0;
      rig.leftArm.pivot.rotation.x = -0.68 + Math.sin(speed) * 0.07;
      rig.rightArm.pivot.rotation.x = -0.68 + Math.cos(speed * 1.1) * 0.07;
      rig.leftArm.elbow.rotation.x = -0.78 + Math.cos(speed) * 0.11;
      rig.rightArm.elbow.rotation.x = -0.78 + Math.sin(speed * 1.1) * 0.11;
      rig.headGroup.rotation.y = Math.sin(elapsedSec * 1.35) * 0.14;
      rig.headGroup.rotation.x = 0.06;
    } else {
      rig.leftArm.pivot.rotation.x = -0.25;
      rig.rightArm.pivot.rotation.x = -0.25;
      rig.leftArm.elbow.rotation.x = -0.45;
      rig.rightArm.elbow.rotation.x = -0.45;
      rig.headGroup.rotation.set(0.18, 0, 0);
    }
  }

  function applyStandingOrWalkingPose(bot, elapsedSec, isWalking) {
    const { rig, carryingBriefcase } = bot;
    const stride = elapsedSec * 8.2;
    const bounce = isWalking ? Math.abs(Math.sin(stride)) * 0.035 : 0;

    rig.bodyGroup.position.y = 0.78 + bounce;
    rig.leftLeg.hip.position.y = 0.72 + bounce;
    rig.rightLeg.hip.position.y = 0.72 + bounce;

    if (isWalking) {
      rig.leftLeg.hip.rotation.x = Math.sin(stride) * 0.48;
      rig.rightLeg.hip.rotation.x = -Math.sin(stride) * 0.48;
      rig.leftLeg.knee.rotation.x = Math.max(0, -Math.sin(stride) * 0.42);
      rig.rightLeg.knee.rotation.x = Math.max(0, Math.sin(stride) * 0.42);

      rig.leftArm.pivot.rotation.x = -Math.sin(stride) * 0.38;
      rig.leftArm.elbow.rotation.x = -0.25;

      if (carryingBriefcase) {
        rig.rightArm.pivot.rotation.x = -0.35;
        rig.rightArm.elbow.rotation.x = -0.55;
      } else {
        rig.rightArm.pivot.rotation.x = Math.sin(stride) * 0.38;
        rig.rightArm.elbow.rotation.x = -0.25;
      }
      rig.headGroup.rotation.set(0, 0, 0);
    } else {
      rig.leftLeg.hip.rotation.x = 0;
      rig.rightLeg.hip.rotation.x = 0;
      rig.leftLeg.knee.rotation.x = 0;
      rig.rightLeg.knee.rotation.x = 0;
      rig.leftArm.pivot.rotation.x = -0.12;
      rig.rightArm.pivot.rotation.x = carryingBriefcase ? -0.35 : -0.12;
      rig.leftArm.elbow.rotation.x = -0.2;
      rig.rightArm.elbow.rotation.x = carryingBriefcase ? -0.55 : -0.2;
      rig.headGroup.rotation.y = Math.sin(elapsedSec * 1.8) * 0.12;
    }
  }

  function sendRobotTo(agentId, targetPos, targetZone, targetRotY, opts = {}) {
    const bot = robots.get(agentId);
    if (!bot) return;
    bot.waypoints = buildSafeWaypointPath(bot.rig.root.position, bot.currentZone, targetPos, targetZone);
    bot.currentZone = targetZone;
    bot.targetRotY = targetRotY;
    bot.state = 'WALKING';
    bot.carryingBriefcase = Boolean(opts.briefcase);
    bot.rig.briefcase.visible = bot.carryingBriefcase;
    if (opts.statusBubble) bot.statusBubble = opts.statusBubble;
    bot.onArriveCallback = opts.onArrive || null;
  }

  function returnAllToDesks() {
    for (const [id, bot] of robots.entries()) {
      if (!bot.activeInBrand) continue;
      sendRobotTo(id, bot.spec.deskPos, bot.spec.roomZone, bot.spec.deskRotY, {
        briefcase: false,
        statusBubble:
          bot.spec.rank === 'CHIEF'
            ? 'Đang chỉ huy toàn văn phòng từ Đài Trung Tâm'
            : 'Đang xử lý chuyên môn tại trạm',
        onArrive: (b) => {
          b.state = 'DESK_TYPING';
          b.rig.visor.draw('FOCUS');
        }
      });
    }
  }

  function callRoundtableMeeting(agentIds, topicText = 'Họp chốt chiến dịch tại Bàn Kính Tròn') {
    const list = agentIds && agentIds.length > 0 ? agentIds : Array.from(robots.keys());
    for (const id of list) {
      const bot = robots.get(id);
      if (!bot || !bot.activeInBrand) continue;
      const angle = (bot.spec.meetingSeatIndex / 11) * Math.PI * 2;
      const standSpot = new THREE.Vector3(
        Math.sin(angle) * 3.45,
        0,
        1.4 + Math.cos(angle) * 3.45
      );
      const faceCenterRot = Math.atan2(-Math.sin(angle), -Math.cos(angle));
      sendRobotTo(id, standSpot, 'ATRIUM', faceCenterRot, {
        briefcase: false,
        statusBubble: topicText,
        onArrive: (b) => {
          b.state = 'MEETING';
          b.rig.visor.draw('HAPPY');
        }
      });
    }
  }

  function handoffDataBriefcase(fromId, toId, message) {
    const fromBot = robots.get(fromId);
    const toBot = robots.get(toId);
    if (!fromBot || !toBot) return;

    const offset = new THREE.Vector3(-1.05, 0, -0.45).applyAxisAngle(
      new THREE.Vector3(0, 1, 0),
      toBot.spec.deskRotY
    );
    const meetPos = new THREE.Vector3(
      toBot.spec.deskPos.x + offset.x,
      toBot.spec.deskElevationY || 0,
      toBot.spec.deskPos.z + offset.z
    );
    const faceReceiver = Math.atan2(
      toBot.spec.deskPos.x - meetPos.x,
      toBot.spec.deskPos.z - meetPos.z
    );

    sendRobotTo(fromId, meetPos, toBot.spec.roomZone, faceReceiver, {
      briefcase: true,
      statusBubble: message || `Bàn giao dữ liệu sang ${toBot.spec.shortName}`,
      onArrive: (b) => {
        b.carryingBriefcase = false;
        b.rig.briefcase.visible = false;
        b.rig.visor.draw('HAPPY');
        toBot.statusBubble = `Đã nhận bàn giao từ ${fromBot.spec.shortName}`;
        toBot.rig.visor.draw('HAPPY');
        setTimeout(() => {
          sendRobotTo(fromId, fromBot.spec.deskPos, fromBot.spec.roomZone, fromBot.spec.deskRotY, {
            briefcase: false,
            statusBubble: 'Đã bàn giao xong · Quay về vị trí',
            onArrive: (backBot) => {
              backBot.state = 'DESK_TYPING';
              backBot.rig.visor.draw('FOCUS');
            }
          });
        }, 1100);
      }
    });
  }

  function walkToSsotVault(agentId = 'agent_01_brand_architect', label = 'Đối chiếu Tủ SSOT') {
    sendRobotTo(agentId, new THREE.Vector3(-3.8, 0, -9.5), 'ATRIUM', -Math.PI * 0.75, {
      briefcase: true,
      statusBubble: label,
      onArrive: (b) => {
        b.carryingBriefcase = false;
        b.rig.briefcase.visible = false;
        b.state = 'READING_SSOT';
        b.rig.visor.draw('HAPPY');
        setTimeout(() => {
          sendRobotTo(agentId, b.spec.deskPos, b.spec.roomZone, b.spec.deskRotY, {
            statusBubble: 'Đã cập nhật SSOT sạch 100%',
            onArrive: (back) => {
              back.state = 'DESK_TYPING';
              back.rig.visor.draw('FOCUS');
            }
          });
        }, 1600);
      }
    });
  }

  function walkToApprovalPillar(agentId = 'cao', label = 'Chờ Chủ duyệt') {
    sendRobotTo(agentId, new THREE.Vector3(3.7, 0, -9.5), 'ATRIUM', Math.PI * 0.75, {
      briefcase: false,
      statusBubble: label,
      onArrive: (b) => {
        b.state = 'APPROVAL_WAIT';
        b.currentMood = 'ALERT';
        b.rig.visor.draw('ALERT');
      }
    });
  }

  const VALID_MOODS = new Set(['FOCUS', 'HAPPY', 'ALERT', 'STANDBY']);

  function setAgentWorking(robotId, bubble, mood) {
    const bot = robots.get(robotId);
    if (!bot) return;
    const safeMood = VALID_MOODS.has(mood) ? mood : 'FOCUS';
    if (typeof bubble === 'string' && bubble.length > 0) {
      bot.statusBubble = bubble;
    }
    bot.currentMood = safeMood;
    bot.rig.visor.draw(safeMood);

    if (bot.state === 'WALKING') {
      return;
    }

    const distToDesk = Math.hypot(
      bot.rig.root.position.x - bot.spec.deskPos.x,
      bot.rig.root.position.z - bot.spec.deskPos.z
    );

    if (distToDesk > 0.35 && (safeMood === 'HAPPY' || safeMood === 'STANDBY' || safeMood === 'FOCUS')) {
      sendRobotTo(robotId, bot.spec.deskPos, bot.spec.roomZone, bot.spec.deskRotY, {
        briefcase: false,
        statusBubble: bot.statusBubble,
        onArrive: (b) => {
          b.state = safeMood === 'STANDBY' ? 'STANDBY' : 'DESK_TYPING';
          b.currentMood = safeMood;
          b.rig.visor.draw(safeMood);
        }
      });
      return;
    }

    bot.state = safeMood === 'STANDBY' ? 'STANDBY' : 'DESK_TYPING';
  }

  function setActiveRobots(robotIds) {
    const activeSet = new Set(Array.isArray(robotIds) ? robotIds : []);
    for (const [id, bot] of robots.entries()) {
      const wasActive = bot.activeInBrand;
      const enabled = activeSet.has(id);
      bot.activeInBrand = enabled;
      if (!enabled) {
        bot.waypoints = [];
        bot.rig.root.position.copy(bot.spec.deskPos);
        bot.rig.root.rotation.y = bot.spec.deskRotY;
        bot.currentZone = bot.spec.roomZone;
        bot.state = 'STANDBY';
        bot.statusBubble = 'Chưa ghép bot';
        bot.currentMood = 'STANDBY';
        bot.rig.accentMat.emissiveIntensity = 0.12;
        bot.ws.screenMat.emissiveIntensity = 0.05;
        bot.rig.visor.draw('STANDBY');
      } else {
        if (!wasActive) {
          bot.state = 'DESK_TYPING';
          bot.statusBubble = 'Đang chờ việc';
          bot.currentMood = 'FOCUS';
          bot.rig.visor.draw('FOCUS');
        }
        bot.rig.accentMat.emissiveIntensity = 0.72;
        bot.ws.screenMat.emissiveIntensity = 0.42;
      }
    }
  }

  function syncActiveBrandRoster(manifest) {
    const activeSet = new Set(manifest?.activeAgents || []);
    const matchedIds = [];
    for (const [id, bot] of robots.entries()) {
      if (activeSet.has(bot.spec.manifestId)) {
        matchedIds.push(id);
      }
    }
    setActiveRobots(matchedIds);
  }

  function updateRobots(deltaSec, elapsedSec) {
    const walkSpeed = 4.6;
    for (const [, bot] of robots.entries()) {
      // Animate floating rank crowns, holo cubes, storyboards, and satellite nodes!
      for (const fp of bot.rig.floatingParts) {
        fp.mesh.position.y = fp.baseY + Math.sin(elapsedSec * 2.4) * fp.bobAmp;
        fp.mesh.rotation.y = elapsedSec * fp.rotSpeed;
      }

      if (bot.state === 'WALKING' && bot.waypoints.length > 0) {
        const target = bot.waypoints[0];
        const pos = bot.rig.root.position;
        const dx = target.x - pos.x;
        const dy = (target.y || 0) - pos.y;
        const dz = target.z - pos.z;
        const dist = Math.hypot(dx, dz);

        if (dist < 0.12) {
          pos.copy(target);
          bot.waypoints.shift();
          if (bot.waypoints.length === 0) {
            bot.rig.root.rotation.y = bot.targetRotY;
            const cb = bot.onArriveCallback;
            bot.onArriveCallback = null;
            if (cb) cb(bot);
            else bot.state = 'DESK_TYPING';
          }
        } else {
          const step = Math.min(dist, walkSpeed * deltaSec);
          pos.x += (dx / dist) * step;
          pos.z += (dz / dist) * step;
          pos.y += dy * Math.min(1, deltaSec * 6);
          bot.rig.root.rotation.y = Math.atan2(dx, dz);
        }
        applyStandingOrWalkingPose(bot, elapsedSec, true);
      } else if (bot.state === 'DESK_TYPING') {
        bot.blinkTimer -= deltaSec;
        if (bot.blinkTimer <= 0) {
          bot.rig.visor.draw('BLINK');
          if (bot.blinkTimer <= -0.14) {
            bot.rig.visor.draw(bot.currentMood || 'FOCUS');
            bot.blinkTimer = 2.8 + Math.random() * 3.5;
          }
        }
        applySeatedPose(bot, elapsedSec, true);
      } else if (bot.state === 'STANDBY') {
        applySeatedPose(bot, elapsedSec, false);
      } else {
        applyStandingOrWalkingPose(bot, elapsedSec, false);
      }
    }
  }

  return {
    robots,
    returnAllToDesks,
    callRoundtableMeeting,
    handoffDataBriefcase,
    walkToSsotVault,
    walkToApprovalPillar,
    setAgentWorking,
    setActiveRobots,
    syncActiveBrandRoster,
    updateRobots
  };
}

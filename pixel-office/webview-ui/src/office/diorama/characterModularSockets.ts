import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

import { DIORAMA_PALETTE } from '../../constants.js';
import type { CozyClayMaterialKit } from './cozyClayMaterials.js';
import { batchStaticMeshesInGroup } from './dioramaFurniture.js';

export interface RoleSocketAttachmentHandle {
  dispose: () => void;
}

/**
 * Sixteen distinct bone-mounted Cozy Soft Clay accessory presets covering every
 * canonical VN AI Office v5 modular role.
 */
export const SIXTEEN_ACCESSORY_PRESETS = [
  'ceo-lead',
  'leader-strategist',
  'researcher',
  'content-writer',
  'media-artist',
  'social-megaphone',
  'seeding-community',
  'fb-ads-visor',
  'tiktok-ringlight',
  'google-ads-compass',
  'product-badge',
  'sales-headset',
  'finance-tie',
  'tech-headphones',
  'seo-lens',
  'video-clapper',
] as const;

export type CanonicalAccessoryPreset = (typeof SIXTEEN_ACCESSORY_PRESETS)[number];

/**
 * Alias map bridging Python Core (`src/ai_office/roster_catalog.py`) and Fastify bridge
 * preset strings onto the 16 canonical 3D socket presets.
 */
const ACCESSORY_PRESET_ALIASES: Readonly<Record<string, CanonicalAccessoryPreset>> = {
  'ceo-lead': 'ceo-lead',
  'leader-strategist': 'leader-strategist',
  researcher: 'researcher',
  'content-writer': 'content-writer',
  'media-artist': 'media-artist',
  'media-designer': 'media-artist',
  'social-megaphone': 'social-megaphone',
  'social-channel': 'social-megaphone',
  'seeding-community': 'seeding-community',
  'fb-ads-visor': 'fb-ads-visor',
  'facebook-ads': 'fb-ads-visor',
  'tiktok-ringlight': 'tiktok-ringlight',
  'tiktok-ads': 'tiktok-ringlight',
  'google-ads-compass': 'google-ads-compass',
  'google-ads': 'google-ads-compass',
  'product-badge': 'product-badge',
  'product-offer': 'product-badge',
  'sales-headset': 'sales-headset',
  'sales-cskh': 'sales-headset',
  'finance-tie': 'finance-tie',
  'finance-roi': 'finance-tie',
  'tech-headphones': 'tech-headphones',
  'tech-guardian': 'tech-headphones',
  'seo-lens': 'seo-lens',
  'web-seo': 'seo-lens',
  'video-clapper': 'video-clapper',
  'video-producer': 'video-clapper',
};

const LEGACY_ROLE_IDX_TO_PRESET: readonly CanonicalAccessoryPreset[] = [
  'ceo-lead',
  'researcher',
  'content-writer',
  'media-artist',
  'fb-ads-visor',
  'product-badge',
  'sales-headset',
  'finance-tie',
  'tech-headphones',
] as const;

/**
 * Normalizes a preset string (including Python `roster_catalog.py` alias names) into a
 * canonical 3D accessory preset key, or returns the sanitized lowercase custom preset string.
 */
export function normalizeAccessoryPreset(preset: string | undefined): string {
  const clean = typeof preset === 'string' ? preset.trim().toLowerCase() : '';
  if (!clean) return 'custom-role';
  return Object.prototype.hasOwnProperty.call(ACCESSORY_PRESET_ALIASES, clean)
    ? ACCESSORY_PRESET_ALIASES[clean]!
    : clean;
}

/**
 * Attaches role-identifying Cozy Soft Clay modular accessories directly onto a rigged
 * Kenney Mini Character's `head` and `torso` bones by canonical preset string (or custom
 * `#17+` fallback colored with `accentHex`).
 * Coordinates are in Kenney model local space (1.0 model unit = 1.62 world units).
 */
export function attachRoleAccessoriesByPreset(
  preset: string,
  headBone: THREE.Object3D | null,
  torsoBone: THREE.Object3D | null,
  kit: CozyClayMaterialKit,
  accentHex?: number,
): RoleSocketAttachmentHandle {
  const disposables: Array<{ dispose: () => void }> = [];
  const attached: Array<{ parent: THREE.Object3D; child: THREE.Object3D }> = [];

  const mount = (parent: THREE.Object3D | null, child: THREE.Object3D) => {
    if (!parent) return;
    child.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = false;
        m.receiveShadow = true;
      }
    });
    if ((child as THREE.Group).isGroup) {
      batchStaticMeshesInGroup(child as THREE.Group, disposables);
    }
    parent.add(child);
    attached.push({ parent, child });
  };

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };

  const normalizedPreset = normalizeAccessoryPreset(preset);
  const resolvedAccent =
    typeof accentHex === 'number' && Number.isFinite(accentHex) ? accentHex & 0xffffff : 0x8b5cf6;

  const goldMat = kit.accentMetal(DIORAMA_PALETTE.goldBrass, 0.28, 0.85, 2);
  const darkMetalMat = kit.accentMetal(0x283142, 0.34, 0.72, 2);
  const whiteBadgeMat = kit.clay(0xf8fafc, { roughness: 0.85, rimStrength: 0.08, pastel: false });

  // Helper: sleek modular eyeglasses fitted cleanly to Kenney head bone (face front z≈+0.176)
  const buildGlasses = (frameMat: THREE.Material) => {
    const g = new THREE.Group();
    const rimGeo = trackGeo(new THREE.TorusGeometry(0.044, 0.008, 8, 16));
    const rimL = new THREE.Mesh(rimGeo, frameMat);
    rimL.position.set(-0.064, 0.135, 0.184);
    const rimR = new THREE.Mesh(rimGeo, frameMat);
    rimR.position.set(0.064, 0.135, 0.184);
    const bridge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.04, 0.009, 0.009)), frameMat);
    bridge.position.set(0, 0.142, 0.186);
    const templeGeo = trackGeo(new THREE.BoxGeometry(0.009, 0.009, 0.14));
    const tL = new THREE.Mesh(templeGeo, frameMat);
    tL.position.set(-0.112, 0.14, 0.115);
    const tR = new THREE.Mesh(templeGeo, frameMat);
    tR.position.set(0.112, 0.14, 0.115);
    g.add(rimL, rimR, bridge, tL, tR);
    return g;
  };

  // Helper: neat company lanyard ID card on chest
  const buildIdBadge = (accentMat: THREE.Material) => {
    const g = new THREE.Group();
    const card = new THREE.Mesh(
      trackGeo(new RoundedBoxGeometry(0.048, 0.062, 0.012, 1, 0.004)),
      whiteBadgeMat,
    );
    card.position.set(0.056, 0.105, 0.118);
    const clip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.014, 0.015)), accentMat);
    clip.position.set(0.056, 0.136, 0.119);
    g.add(card, clip);
    return g;
  };

  // Helper: cozy soft-clay baseball/director cap with rounded brim
  const buildCap = (crownMat: THREE.Material, brimMat: THREE.Material) => {
    const g = new THREE.Group();
    const dome = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.195, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56)),
      crownMat,
    );
    dome.position.set(0, 0.285, -0.005);
    const brim = new THREE.Mesh(
      trackGeo(new RoundedBoxGeometry(0.24, 0.024, 0.14, 2, 0.008)),
      brimMat,
    );
    brim.position.set(0, 0.285, 0.145);
    brim.rotation.x = 0.08;
    const button = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.02, 8, 6)), brimMat);
    button.position.set(0, 0.482, -0.005);
    g.add(dome, brim, button);
    return g;
  };

  switch (normalizedPreset) {
    case 'ceo-lead': {
      // 01. CEO / Trợ Lý Điều Hành (LEAD): Gold executive star pin + subtle lapel bar
      const pin = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.022, 0)), goldMat);
      pin.position.set(0.064, 0.125, 0.118);
      mount(torsoBone, pin);
      break;
    }

    case 'leader-strategist': {
      // 02. Trưởng Phòng Chiến Lược: Royal purple-gold strategist headband + chest chevron emblem
      const accentMat = kit.clay(accentHex ?? 0xa855f7, { roughness: 0.88, rimStrength: 0.12 });
      const crown = new THREE.Group();
      const band = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.205, 0.018, 8, 22, Math.PI)),
        accentMat,
      );
      band.position.set(0, 0.215, 0.025);
      band.rotation.x = -0.18;
      const gem = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.026, 0)), goldMat);
      gem.position.set(0, 0.42, 0.065);
      crown.add(band, gem);
      mount(headBone, crown);
      mount(torsoBone, buildIdBadge(accentMat));
      break;
    }

    case 'researcher': {
      // 03. Nghiên Cứu Thị Trường (male-e already has round glasses): Researcher ID badge + pocket pen
      const badgeGrp = buildIdBadge(goldMat);
      const pen = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.006, 0.006, 0.056, 8)),
        kit.clay(accentHex ?? 0x3b82f6),
      );
      pen.position.set(-0.058, 0.122, 0.116);
      pen.rotation.z = 0.12;
      badgeGrp.add(pen);
      mount(torsoBone, badgeGrp);
      break;
    }

    case 'content-writer': {
      // 04. Content & Kịch Bản: Cozy pastel coral scarf + stylish writer glasses
      const scarf = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.115, 0.03, 8, 18)),
        kit.fabric(0xe57c66, 2),
      );
      scarf.rotation.x = Math.PI / 2;
      scarf.position.set(0, 0.158, 0.01);
      mount(torsoBone, scarf);
      mount(headBone, buildGlasses(darkMetalMat));
      break;
    }

    case 'media-artist': {
      // 05. Thiết Kế & Media: Tilted cozy artist beret resting above bangs + creative badge
      const beretGrp = new THREE.Group();
      const beret = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.185, 16, 12)),
        kit.fabric(0xc84b6b, 2),
      );
      beret.scale.set(1.08, 0.34, 1.05);
      beret.position.set(0.02, 0.388, 0.0);
      beret.rotation.set(-0.08, 0, -0.18);
      const stem = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.012, 0.016, 0.045, 6)),
        kit.fabric(0x96324d, 2),
      );
      stem.position.set(0.035, 0.445, 0.0);
      stem.rotation.z = -0.18;
      beretGrp.add(beret, stem);
      mount(headBone, beretGrp);
      mount(torsoBone, buildIdBadge(kit.clay(0xc84b6b)));
      break;
    }

    case 'social-megaphone': {
      // 06. Chăm Sóc Mạng Xã Hội: Mini cozy megaphone lapel charm + teal creator earpiece
      const tealMat = kit.clay(accentHex ?? 0x14b8a6, { roughness: 0.88 });
      const mega = new THREE.Group();
      const cone = new THREE.Mesh(
        trackGeo(new THREE.ConeGeometry(0.032, 0.068, 12)),
        tealMat,
      );
      cone.rotation.z = -Math.PI / 2.2;
      cone.position.set(0.058, 0.125, 0.122);
      const handle = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.012, 0.03, 0.012)),
        darkMetalMat,
      );
      handle.position.set(0.038, 0.104, 0.12);
      mega.add(cone, handle);
      mount(torsoBone, mega);

      const earpiece = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.024, 10)),
        tealMat,
      );
      earpiece.rotation.z = Math.PI / 2;
      earpiece.position.set(-0.205, 0.145, 0.01);
      mount(headBone, earpiece);
      break;
    }

    case 'seeding-community': {
      // 07. Seeding & Cộng Đồng: Lime street cap + community star lanyard badge
      const limeMat = kit.fabric(accentHex ?? 0x84cc16, 2);
      const darkBrimMat = kit.fabric(0x3f6212, 2);
      mount(headBone, buildCap(limeMat, darkBrimMat));
      mount(torsoBone, buildIdBadge(kit.clay(accentHex ?? 0x84cc16)));
      break;
    }

    case 'fb-ads-visor': {
      // 08. Quảng Cáo Facebook: Sleek rectangular analytics glasses + cobalt visor brow bar
      const glasses = buildGlasses(darkMetalMat);
      const visorBar = new THREE.Mesh(
        trackGeo(new RoundedBoxGeometry(0.22, 0.022, 0.026, 2, 0.007)),
        kit.clay(accentHex ?? 0x2563eb),
      );
      visorBar.position.set(0, 0.22, 0.188);
      glasses.add(visorBar);
      mount(headBone, glasses);
      break;
    }

    case 'tiktok-ringlight': {
      // 09. Quảng Cáo TikTok: Glowing pastel-magenta halo ringlight headband + creator lanyard
      const ringGrp = new THREE.Group();
      const band = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.212, 0.014, 8, 20, Math.PI)),
        darkMetalMat,
      );
      band.position.set(0, 0.2, 0.01);
      const ringMat = new THREE.MeshStandardMaterial({
        color: 0xf472b6,
        emissive: new THREE.Color(accentHex ?? 0xec4899),
        emissiveIntensity: 1.35,
        roughness: 0.3,
      });
      disposables.push(ringMat);
      const halo = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.058, 0.012, 8, 18)), ringMat);
      halo.position.set(0.115, 0.415, 0.05);
      halo.rotation.y = -0.25;
      ringGrp.add(band, halo);
      mount(headBone, ringGrp);
      mount(torsoBone, buildIdBadge(kit.clay(accentHex ?? 0xec4899)));
      break;
    }

    case 'google-ads-compass': {
      // 10. Quảng Cáo Google: Emerald-gold compass medallion + crisp thin-rimmed glasses
      const emeraldMat = kit.clay(accentHex ?? 0x10b981);
      const compassGrp = new THREE.Group();
      const dial = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.012, 14)),
        emeraldMat,
      );
      dial.rotation.x = Math.PI / 2;
      dial.position.set(0.056, 0.115, 0.118);
      const needle = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.016, 0)), goldMat);
      needle.scale.set(0.55, 1.35, 0.55);
      needle.position.set(0.056, 0.115, 0.126);
      compassGrp.add(dial, needle);
      mount(torsoBone, compassGrp);
      mount(headBone, buildGlasses(goldMat));
      break;
    }

    case 'product-badge': {
      // 11. Sản Phẩm & Đào Tạo: Executive gold lanyard badge + warm pearl brooch
      const badgeGrp = buildIdBadge(goldMat);
      const brooch = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.018, 10, 8)),
        kit.clay(accentHex ?? 0xf97316),
      );
      brooch.position.set(-0.052, 0.128, 0.118);
      badgeGrp.add(brooch);
      mount(torsoBone, badgeGrp);
      break;
    }

    case 'sales-headset': {
      // 12. Chốt Sale & CSKH: Single-ear wireless CSKH headset with mic boom + ID badge
      const hs = new THREE.Group();
      const band = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.228, 0.015, 8, 20, Math.PI)),
        darkMetalMat,
      );
      band.position.set(0, 0.18, -0.01);
      const cup = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.056, 0.056, 0.04, 12)),
        darkMetalMat,
      );
      cup.rotation.z = Math.PI / 2;
      cup.position.set(0.224, 0.14, 0.0);
      const boom = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.007, 0.007, 0.15, 6)),
        darkMetalMat,
      );
      boom.position.set(0.16, 0.095, 0.125);
      boom.rotation.set(Math.PI / 2.2, 0, 0.5);
      hs.add(band, cup, boom);
      mount(headBone, hs);
      mount(torsoBone, buildIdBadge(darkMetalMat));
      break;
    }

    case 'finance-tie': {
      // 13. Kế Toán & ROI (male-a already has round glasses): Smart royal blue tie + gold bar
      const tieGrp = new THREE.Group();
      const tie = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.038, 0.13, 0.02)),
        kit.fabric(0x2b6cb0, 2),
      );
      tie.position.set(0, 0.095, 0.114);
      const clip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.01, 0.024)), goldMat);
      clip.position.set(0, 0.115, 0.116);
      tieGrp.add(tie, clip);
      mount(torsoBone, tieGrp);
      break;
    }

    case 'tech-headphones': {
      // 14. Kỹ Thuật & Thanh Toán: Over-ear matte studio headphones with softly glowing cyan LED rings
      const hp = new THREE.Group();
      const band = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.236, 0.018, 8, 22, Math.PI)),
        darkMetalMat,
      );
      band.position.set(0, 0.185, -0.01);
      hp.add(band);

      const ledMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: new THREE.Color(0x38bdf8),
        emissiveIntensity: 1.45,
        roughness: 0.25,
      });
      disposables.push(ledMat);

      const cupGeo = trackGeo(new THREE.CylinderGeometry(0.064, 0.064, 0.048, 14));
      const ledGeo = trackGeo(new THREE.TorusGeometry(0.044, 0.008, 6, 14));
      for (const sx of [-0.232, 0.232] as const) {
        const cup = new THREE.Mesh(cupGeo, darkMetalMat);
        cup.rotation.z = Math.PI / 2;
        cup.position.set(sx, 0.145, 0.0);
        const led = new THREE.Mesh(ledGeo, ledMat);
        led.rotation.y = Math.PI / 2;
        led.position.set(sx + (sx > 0 ? 0.026 : -0.026), 0.145, 0.0);
        hp.add(cup, led);
      }
      mount(headBone, hp);
      break;
    }

    case 'seo-lens': {
      // 15. Web & SEO Địa Phương: Cyan search-lens glasses + aqua lanyard badge
      const cyanMat = kit.accentMetal(accentHex ?? 0x06b6d4, 0.3, 0.72, 2);
      const lensGrp = buildGlasses(cyanMat);
      const magnifierStem = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.048, 8)),
        cyanMat,
      );
      magnifierStem.position.set(0.095, 0.088, 0.184);
      magnifierStem.rotation.z = -0.55;
      lensGrp.add(magnifierStem);
      mount(headBone, lensGrp);
      mount(torsoBone, buildIdBadge(kit.clay(accentHex ?? 0x06b6d4)));
      break;
    }

    case 'video-clapper': {
      // 16. Sản Xuất Video (MP4): Director visor cap + black-and-amber mini clapperboard chest badge
      const amberMat = kit.clay(accentHex ?? 0xf59e0b);
      const slateMat = kit.clay(0x1f2937, { roughness: 0.88, pastel: false });
      mount(headBone, buildCap(slateMat, amberMat));

      const clapperGrp = new THREE.Group();
      const board = new THREE.Mesh(
        trackGeo(new RoundedBoxGeometry(0.064, 0.052, 0.014, 1, 0.004)),
        slateMat,
      );
      board.position.set(0.052, 0.105, 0.12);
      const hinge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.064, 0.016, 0.016)), amberMat);
      hinge.position.set(0.052, 0.136, 0.121);
      hinge.rotation.z = 0.16;
      clapperGrp.add(board, hinge);
      mount(torsoBone, clapperGrp);
      break;
    }

    default: {
      // Custom #17+ overflow roles: department/accent-colored lanyard badge + matching crown headpin
      const customMat = kit.clay(resolvedAccent, { roughness: 0.88, rimStrength: 0.14 });
      mount(torsoBone, buildIdBadge(customMat));

      const pinGrp = new THREE.Group();
      const headPin = new THREE.Mesh(
        trackGeo(new THREE.OctahedronGeometry(0.032, 0)),
        customMat,
      );
      headPin.position.set(0.115, 0.365, 0.095);
      const pinTrim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.026, 0.007, 6, 12)), goldMat);
      pinTrim.position.set(0.115, 0.365, 0.095);
      pinGrp.add(headPin, pinTrim);
      mount(headBone, pinGrp);
      break;
    }
  }

  return {
    dispose: () => {
      for (const { parent, child } of attached) {
        parent.remove(child);
      }
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}

/**
 * Backward-compatible legacy 1..9 role index wrapper around `attachRoleAccessoriesByPreset`.
 */
export function attachRoleAccessoriesToBones(
  roleIdx: number, // 1..9 canonical VN AI Office staff
  headBone: THREE.Object3D | null,
  torsoBone: THREE.Object3D | null,
  kit: CozyClayMaterialKit,
): RoleSocketAttachmentHandle {
  const safeIdx =
    Number.isInteger(roleIdx) && roleIdx >= 1 && roleIdx <= LEGACY_ROLE_IDX_TO_PRESET.length
      ? roleIdx - 1
      : LEGACY_ROLE_IDX_TO_PRESET.length - 1;
  const preset = LEGACY_ROLE_IDX_TO_PRESET[safeIdx] ?? 'tech-headphones';
  return attachRoleAccessoriesByPreset(preset, headBone, torsoBone, kit);
}

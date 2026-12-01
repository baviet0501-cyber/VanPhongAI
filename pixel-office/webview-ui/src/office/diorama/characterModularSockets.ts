import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

import { DIORAMA_PALETTE } from '../../constants.js';
import type { CozyClayMaterialKit } from './cozyClayMaterials.js';

export interface RoleSocketAttachmentHandle {
  dispose: () => void;
}

/**
 * Attaches role-identifying Cozy Soft Clay modular accessories directly onto a rigged
 * Kenney Mini Character's `head` and `torso` bones so accessories follow every nod, walk, and sit.
 * Coordinates are in Kenney model local space (1.0 model unit = 1.62 world units).
 */
export function attachRoleAccessoriesToBones(
  roleIdx: number, // 1..9 canonical VN AI Office staff
  headBone: THREE.Object3D | null,
  torsoBone: THREE.Object3D | null,
  kit: CozyClayMaterialKit,
): RoleSocketAttachmentHandle {
  const disposables: Array<{ dispose: () => void }> = [];
  const attached: Array<{ parent: THREE.Object3D; child: THREE.Object3D }> = [];

  const mount = (parent: THREE.Object3D | null, child: THREE.Object3D) => {
    if (!parent) return;
    child.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
    });
    parent.add(child);
    attached.push({ parent, child });
  };

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };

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
    const card = new THREE.Mesh(trackGeo(new RoundedBoxGeometry(0.048, 0.062, 0.012, 1, 0.004)), whiteBadgeMat);
    card.position.set(0.056, 0.105, 0.118);
    const clip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.014, 0.015)), accentMat);
    clip.position.set(0.056, 0.136, 0.119);
    g.add(card, clip);
    return g;
  };

  switch (roleIdx) {
    case 1: {
      // 01. Trợ Lý Điều Hành (LEAD): Gold executive star pin + subtle crown-gold lapel accent
      const pin = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.022, 0)), goldMat);
      pin.position.set(0.064, 0.125, 0.118);
      mount(torsoBone, pin);
      break;
    }
    case 2: {
      // 02. Nghiên Cứu (already has round glasses in male-e): Researcher ID badge + pocket pen
      mount(torsoBone, buildIdBadge(goldMat));
      break;
    }
    case 3: {
      // 03. Content & Đa Kênh: Cozy pastel coral scarf + stylish writer glasses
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
    case 4: {
      // 04. Thiết Kế & Media: Tilted cozy artist beret resting above bangs + creative badge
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
    case 5: {
      // 05. Quảng Cáo: Sleek rectangular dark glasses
      mount(headBone, buildGlasses(darkMetalMat));
      break;
    }
    case 6: {
      // 06. SP & Copywriter: Executive gold lanyard badge + subtle pearl brooch
      mount(torsoBone, buildIdBadge(goldMat));
      break;
    }
    case 7: {
      // 07. Chốt Sale: Single-ear wireless CSKH headset with mic boom + ID badge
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
    case 8: {
      // 08. Kế Toán & ROI (already has round glasses in male-a): Smart blue tie + gold pin
      const tie = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.038, 0.13, 0.02)),
        kit.fabric(0x2b6cb0, 2),
      );
      tie.position.set(0, 0.095, 0.114);
      mount(torsoBone, tie);
      break;
    }
    case 9:
    default: {
      // 09. Kỹ Thuật (Tech): Over-ear matte studio headphones with softly glowing cyan LED rings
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

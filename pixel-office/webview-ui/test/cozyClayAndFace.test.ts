import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

import {
  createCharacterFaceOverlay,
  type FaceExpressionState,
} from '../src/office/diorama/characterFaceOverlay.js';
import { attachRoleAccessoriesToBones } from '../src/office/diorama/characterModularSockets.js';
import {
  CozyClayMaterialKit,
  stylizeLoadedGlbToSoftClay,
} from '../src/office/diorama/cozyClayMaterials.js';

describe('Cozy Soft Clay Material Kit & Dynamic Face Overlay', () => {
  it('converts glossy PBR GLB materials to matte Cozy Soft Clay (roughness >= 0.85, metalness === 0)', () => {
    const group = new THREE.Group();
    const glossy = new THREE.MeshStandardMaterial({
      color: 0xff4422,
      roughness: 0.2,
      metalness: 0.8,
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), glossy);
    group.add(mesh);

    const created = stylizeLoadedGlbToSoftClay(group);
    expect(created.length).toBe(1);
    const outMat = mesh.material as THREE.MeshStandardMaterial;
    expect(outMat.roughness).toBeGreaterThanOrEqual(0.85);
    expect(outMat.metalness).toBe(0);
    expect(outMat.envMapIntensity).toBeLessThanOrEqual(0.25);
    expect(outMat.customProgramCacheKey()).toContain('cozy-soft-clay-rim');

    glossy.dispose();
    for (const m of created) m.dispose();
    mesh.geometry.dispose();
  });

  it('cycles all 5 dynamic facial expression states and blink without error in headless environment', () => {
    const overlay = createCharacterFaceOverlay(0xf1c29b);
    const states: FaceExpressionState[] = ['working', 'idle', 'walking', 'waiting', 'done'];

    for (const st of states) {
      overlay.updateExpression(st, false);
      expect(overlay.currentState).toBe(st);
      expect(overlay.currentBlink).toBe(false);

      overlay.updateExpression(st, true);
      expect(overlay.currentBlink).toBe(true);
    }

    overlay.dispose();
  });

  it('mounts and cleanly disposes role accessories on head/torso bones for all 9 VN staff roles', () => {
    const kit = new CozyClayMaterialKit();
    for (let role = 1; role <= 9; role++) {
      const head = new THREE.Group();
      const torso = new THREE.Group();
      const handle = attachRoleAccessoriesToBones(role, head, torso, kit);
      expect(head.children.length + torso.children.length).toBeGreaterThan(0);
      handle.dispose();
      expect(head.children.length).toBe(0);
      expect(torso.children.length).toBe(0);
    }
    kit.dispose();
  });
});

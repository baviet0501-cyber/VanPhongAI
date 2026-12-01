import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

import {
  buildArticulatedVoxelActor,
  buildArticulatedVoxelPet,
  computeVoxelSeatedArmAngles,
  createCozyVoxelMaterial,
  VOXEL_ERGONOMICS,
  VOXEL_ROLE_PROFILES,
} from '../src/office/diorama/voxelCharacterRig.js';
import { computeWorkstationErgonomics, ERGONOMIC_3D } from '../src/office/diorama/workstationErgonomics.js';
import type { OfficeLayout, Seat } from '../src/office/types.js';
import { Direction, TileType } from '../src/office/types.js';

describe('voxelCharacterRig (3D Pixel Articulated Models)', () => {
  it('defines 9 unique canonical VN staff voxel profiles with distinct hairstyles and outfits', () => {
    expect(VOXEL_ROLE_PROFILES.length).toBe(9);
    const hairstyles = new Set(VOXEL_ROLE_PROFILES.map((p) => p.hairStyle));
    const accessories = new Set(VOXEL_ROLE_PROFILES.map((p) => p.accessory));
    expect(hairstyles.size).toBe(9);
    expect(accessories.size).toBeGreaterThanOrEqual(8);
  });

  it('builds articulated 3D Pixel characters for all 9 staff + robot subagent with face expressions', () => {
    const mat = createCozyVoxelMaterial();
    expect(mat.roughness).toBeGreaterThanOrEqual(0.85);
    expect(mat.metalness).toBe(0);

    for (let id = 1; id <= 9; id++) {
      const actor = buildArticulatedVoxelActor(id, false, mat, null);
      let meshCount = 0;
      actor.root.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) meshCount++;
      });
      // At least legs (2) + torso (1) + arms (2) + head (1) + pixel face plate (1)
      expect(meshCount).toBeGreaterThanOrEqual(7);
      expect(() => actor.updateFace('working', false)).not.toThrow();
      expect(() => actor.updateFace('done', false)).not.toThrow();
      expect(() => actor.updateFace('idle', true)).not.toThrow();
      actor.dispose();
    }

    const robot = buildArticulatedVoxelActor(-1, true, mat, null);
    expect(robot.antennaTip).not.toBeNull();
    robot.dispose();
    mat.dispose();
  });

  it('seats voxel characters cleanly on the 0.42 cushion with knees below 0.60 desk underside and fingertips on keyboard', () => {
    const seatedHipY = VOXEL_ERGONOMICS.hipY + VOXEL_ERGONOMICS.seatedBodyLiftY;
    const thighHalfThick = 1.5 * 0.048;
    // Bottom of horizontal thighs sits flush on chair cushion top (0.42)
    expect(Math.abs(seatedHipY - thighHalfThick - ERGONOMIC_3D.chairSeatTopY)).toBeLessThan(0.01);
    // Top of knees clears desk underside (0.60)
    expect(seatedHipY + thighHalfThick).toBeLessThan(ERGONOMIC_3D.deskUndersideY);

    const layout: OfficeLayout = {
      version: 1,
      cols: 10,
      rows: 10,
      tiles: new Array(100).fill(TileType.FLOOR_1),
      furniture: [
        { uid: 'desk-staff-01', type: 'DESK_FRONT', col: 3, row: 3 },
        { uid: 'seat-staff-01', type: 'CUSHIONED_CHAIR_BACK', col: 4, row: 5 },
      ],
    };
    const seats = new Map<string, Seat>([
      [
        'seat-staff-01',
        { uid: 'seat-staff-01', seatCol: 4, seatRow: 5, facingDir: Direction.UP, assigned: true },
      ],
    ]);
    const ergo = computeWorkstationErgonomics(layout, seats);
    const seat01 = ergo.seats.get('seat-staff-01');
    expect(seat01?.keyboardWorldPos).toBeTruthy();

    const angles = computeVoxelSeatedArmAngles(
      seat01!.characterX,
      seat01!.characterZ,
      Math.PI, // Direction.UP
      seat01!.keyboardWorldPos!,
    );
    expect(angles.fingertipError).toBeLessThan(0.05);
    expect(angles.leftRotX).toBeLessThan(-0.8);
    expect(angles.rightRotX).toBeLessThan(-0.8);
  });

  it('builds articulated 4-legged 3D Pixel pets (Claudio Corgi & GitCat) with wagging tails', () => {
    const mat = createCozyVoxelMaterial();
    for (const petType of [0, 1]) {
      const pet = buildArticulatedVoxelPet(petType, mat, null);
      expect(pet.legs.length).toBe(4);
      expect(pet.tailPivot).toBeTruthy();
      pet.dispose();
    }
    mat.dispose();
  });
});

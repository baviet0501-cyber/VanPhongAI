import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

import { VN_BADGE_COLORS } from '../src/constants.js';
import { buildRoomDioramaShell } from '../src/office/diorama/dioramaFurniture.js';
import {
  buildCulledGreedySpriteGeometry,
  buildEdtInflatedSpriteGeometry,
  buildQuadCarvedCharacterGeometry,
  computeSpriteEdt2d,
  resolveCameraRelativeDirection,
} from '../src/office/diorama/voxelMesher.js';
import { OfficeState } from '../src/office/engine/officeState.js';
import { CharacterState, Direction } from '../src/office/types.js';

describe('3D Voxel Greedy Mesher, GazPrash EDT/QUAD Carving & Wall Cutaway', () => {
  it('merges contiguous identical voxels via 2D greedy meshing (< naive 12*N triangles)', () => {
    const sprite: string[][] = Array.from({ length: 16 }, (_, r) =>
      Array.from({ length: 16 }, (_, c) =>
        r >= 4 && r < 12 && c >= 4 && c < 12 ? VN_BADGE_COLORS.dangerBorder : '',
      ),
    );
    const geom = buildCulledGreedySpriteGeometry(sprite, { depthVoxels: 2 });
    expect(geom).not.toBeNull();
    const indexCount = geom!.getIndex()?.count ?? 0;
    const triangles = indexCount / 3;
    expect(triangles).toBe(12);
    geom!.dispose();
  });

  it('computes exact Felzenszwalb 2D EDT and builds AO-shaded inflated 3D sculpture', () => {
    const sprite: string[][] = Array.from({ length: 12 }, (_, r) =>
      Array.from({ length: 12 }, (_, c) =>
        r >= 2 && r < 10 && c >= 2 && c < 10 ? VN_BADGE_COLORS.infoBorder : '',
      ),
    );
    const edt = computeSpriteEdt2d(sprite);
    // Center pixel (5,5) is 4 steps from transparent border (r=1 or c=1)
    expect(edt[5 * 12 + 5]).toBeGreaterThanOrEqual(3.9);
    expect(edt[0]).toBe(0);

    const geom = buildEdtInflatedSpriteGeometry(sprite, 3);
    expect(geom).not.toBeNull();
    expect((geom!.getIndex()?.count ?? 0) / 3).toBeGreaterThan(24);
    geom!.dispose();
  });

  it('carves 360-degree 4-view visual hull character geometry via GazPrash QUAD mode', () => {
    const mkView = (cMin: number, cMax: number, color: string): string[][] =>
      Array.from({ length: 16 }, (_, r) =>
        Array.from({ length: 16 }, (_, c) => (r >= 2 && r < 15 && c >= cMin && c <= cMax ? color : '')),
      );
    const front = mkView(4, 11, VN_BADGE_COLORS.successBorder);
    const back = mkView(4, 11, VN_BADGE_COLORS.infoBorder);
    const right = mkView(5, 10, VN_BADGE_COLORS.warningBorder);

    const carved = buildQuadCarvedCharacterGeometry(front, back, right);
    expect(carved).not.toBeNull();
    expect((carved!.getAttribute('position')?.count ?? 0)).toBeGreaterThan(40);
    carved!.dispose();
  });

  it('dynamically lowers camera-facing walls during 360-degree diorama orbit', () => {
    const os = new OfficeState();
    const wallMat = new THREE.MeshStandardMaterial();
    const shell = buildRoomDioramaShell(os.getLayout(), wallMat, true);
    expect(shell.northWallAttachmentGroup.visible).toBe(true);

    // Orbit camera behind North wall (azimuth = Math.PI -> camDirZ = -1 < -0.25)
    shell.updateWallCutaway(Math.PI, 1.0);
    expect(shell.northWallAttachmentGroup.visible).toBe(false);

    // Return camera to South-West default (-0.56 rad -> North wall rises back up!)
    shell.updateWallCutaway(-0.56, 1.0);
    expect(shell.northWallAttachmentGroup.visible).toBe(true);

    shell.dispose();
    wallMat.dispose();
  });

  it('rotates sprite facing direction relative to 360-degree camera azimuth', () => {
    expect(resolveCameraRelativeDirection(Direction.DOWN, 0)).toBe(Direction.DOWN);
    expect(resolveCameraRelativeDirection(Direction.DOWN, Math.PI)).toBe(Direction.UP);
    expect(resolveCameraRelativeDirection(Direction.DOWN, Math.PI / 2)).toBe(Direction.RIGHT);
    expect(resolveCameraRelativeDirection(Direction.DOWN, -Math.PI / 2)).toBe(Direction.LEFT);
  });
});

describe('VN AI Office Interactive Stations & 0-Token Choreography FSM', () => {
  it('maps canonical furniture UIDs to interactive command station tabs', () => {
    const os = new OfficeState();
    expect(os.getStationTabForUid('station-ceo-desk')).toBe('ceo');
    expect(os.getStationTabForUid('desk-staff-01')).toBe('tasks');
    expect(os.getStationTabForUid('station-meeting-table')).toBe('tasks');
    expect(os.getStationTabForUid('station-memory-cabinet')).toBe('memory');
    expect(os.getStationTabForUid('station-finance-desk')).toBe('finance');
    expect(os.getStationTabForUid('desk-staff-03')).toBeNull();
  });

  it('drives walk_out -> interact -> walk_back choreography without consuming LLM tokens', () => {
    const os = new OfficeState();
    os.addAgent(1, 0, 0);
    os.addAgent(2, 1, 0);
    const ok = os.enqueueChoreography({
      fromAgentId: 1,
      toAgentId: 2,
      bubbleText: 'Bàn giao brief sang Nghiên cứu!',
      badgeTone: 'info',
    });
    expect(ok).toBe(true);
    const ch1 = os.characters.get(1)!;
    expect(ch1.choreography).toBeDefined();
    expect(ch1.choreography?.bubbleText).toContain('Bàn giao brief');

    for (let step = 0; step < 800; step++) {
      os.update(0.05);
      if (!ch1.choreography) break;
    }
    expect(ch1.choreography).toBeNull();
    expect([CharacterState.TYPE, CharacterState.IDLE]).toContain(ch1.state);
  });
});

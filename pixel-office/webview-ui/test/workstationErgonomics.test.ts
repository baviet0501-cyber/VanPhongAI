import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

import { dirToWorldYaw } from '../src/office/diorama/dioramaCharacters.js';
import { batchStaticMeshesInGroup } from '../src/office/diorama/dioramaFurniture.js';
import {
  computeSeatedTypingArmAngles,
  computeWorkstationErgonomics,
  ERGONOMIC_3D,
  resolveMonitorYawForPlacedItem,
  seatFacingToMonitorYaw,
} from '../src/office/diorama/workstationErgonomics.js';
import type { OfficeLayout, Seat } from '../src/office/types.js';
import { Direction, TileType } from '../src/office/types.js';

function makeDeskSeatLayout(): { layout: OfficeLayout; seats: Map<string, Seat> } {
  const cols = 10;
  const rows = 10;
  const tiles = new Array(cols * rows).fill(TileType.FLOOR_1);
  const layout: OfficeLayout = {
    version: 1,
    cols,
    rows,
    tiles,
    furniture: [
      { uid: 'desk-staff-01', type: 'DESK_FRONT', col: 3, row: 3 },
      { uid: 'seat-staff-01', type: 'CUSHIONED_CHAIR_BACK', col: 4, row: 5 },
      { uid: 'station-ceo-desk', type: 'DESK_FRONT', col: 6, row: 2 },
    ],
  };
  const seats = new Map<string, Seat>([
    [
      'seat-staff-01',
      {
        uid: 'seat-staff-01',
        seatCol: 4,
        seatRow: 5,
        facingDir: Direction.UP,
        assigned: true,
      },
    ],
  ]);
  return { layout, seats };
}

describe('Workstation Ergonomics 3D Coupling', () => {
  it('couples staff desk and chair so knees tuck under desk and fingertips land directly on keyboard (<= 0.05 tiles)', () => {
    const { layout, seats } = makeDeskSeatLayout();
    const ergo = computeWorkstationErgonomics(layout, seats);

    const desk = ergo.desks.get('desk-staff-01');
    const seat = ergo.seats.get('seat-staff-01');
    expect(desk).toBeDefined();
    expect(seat).toBeDefined();
    expect(seat!.deskUid).toBe('desk-staff-01');
    expect(seat!.keyboardWorldPos).not.toBeNull();

    // Desk is compact (not oversized 2.84 x 1.66)
    expect(desk!.topW).toBeLessThanOrEqual(2.35);
    expect(desk!.topD).toBeLessThanOrEqual(1.18);

    // Seated hips sit on cushion (0.42), knees (~0.52) stay cleanly under desk underside (0.60)
    expect(ERGONOMIC_3D.chairSeatTopY).toBeCloseTo(0.42, 2);
    expect(ERGONOMIC_3D.deskUndersideY).toBeGreaterThanOrEqual(0.58);

    // Fingertip distance to keyboard target is <= 0.05 tiles (no typing in mid-air!)
    const yaw = dirToWorldYaw(seat!.facingDir);
    const armAngles = computeSeatedTypingArmAngles(
      seat!.characterX,
      seat!.characterZ,
      yaw,
      seat!.keyboardWorldPos!,
    );
    expect(armAngles.fingertipError).toBeLessThanOrEqual(0.05);
    expect(armAngles.handReachDistance).toBeGreaterThan(0.3);
    expect(armAngles.handReachDistance).toBeLessThan(0.5);
  });

  it('keeps desk footprint inside its blocked rows without intruding into row behind or walkways beside it', () => {
    const { layout, seats } = makeDeskSeatLayout();
    const ergo = computeWorkstationErgonomics(layout, seats);
    const desk = ergo.desks.get('desk-staff-01')!;
    // Desk placed at row 3..4 -> back edge must stay >= 3.0 (never intrudes into row 2)
    expect(desk.centerZ - desk.topD * 0.5).toBeGreaterThanOrEqual(3.0);
    // Front edge stays flush at chair boundary (~5.04)
    expect(desk.frontEdgeZ).toBeLessThanOrEqual(5.1);
  });

  it('handles standalone chairs without desks gracefully', () => {
    const layout: OfficeLayout = {
      version: 1,
      cols: 6,
      rows: 6,
      tiles: new Array(36).fill(TileType.FLOOR_1),
      furniture: [{ uid: 'solo-chair', type: 'CUSHIONED_CHAIR_FRONT', col: 2, row: 2 }],
    };
    const seats = new Map<string, Seat>([
      [
        'solo-chair',
        { uid: 'solo-chair', seatCol: 2, seatRow: 2, facingDir: Direction.DOWN, assigned: false },
      ],
    ]);
    const ergo = computeWorkstationErgonomics(layout, seats);
    const s = ergo.seats.get('solo-chair')!;
    expect(s.deskUid).toBeNull();
    expect(s.keyboardWorldPos).toBeNull();
    expect(s.chairX).toBe(2.5);
    expect(s.chairZ).toBe(2.5);
    expect(new THREE.Vector3(s.characterX, 0, s.characterZ).length()).toBeGreaterThan(0);
  });

  it('orients paired workstation monitors directly toward the seated person (including CEO pc-staff-01 even if saved as PC_BACK)', () => {
    const cols = 24;
    const rows = 22;
    const layout: OfficeLayout = {
      version: 1,
      cols,
      rows,
      tiles: new Array(cols * rows).fill(TileType.FLOOR_1),
      furniture: [
        { uid: 'desk-staff-01', type: 'DESK_FRONT', col: 10, row: 5 },
        { uid: 'pc-staff-01', type: 'PC_BACK', col: 11, row: 5 },
        { uid: 'seat-staff-01', type: 'CUSHIONED_CHAIR_BACK', col: 11, row: 7 },
      ],
    };
    const seats = new Map<string, Seat>([
      [
        'seat-staff-01',
        {
          uid: 'seat-staff-01',
          seatCol: 11,
          seatRow: 7,
          facingDir: Direction.UP,
          assigned: true,
        },
      ],
    ]);

    const ergo = computeWorkstationErgonomics(layout, seats);
    const desk = ergo.desks.get('desk-staff-01')!;
    expect(desk.monitorYaw).toBeCloseTo(0, 5);

    const resolvedYaw = resolveMonitorYawForPlacedItem(
      ergo,
      layout.furniture[1]!,
      Math.PI, // raw PC_BACK fallback yaw would have been backwards!
    );
    expect(resolvedYaw).toBeCloseTo(0, 5);

    // Verify local +Z screen normal points opposite to gaze vector across all 4 cardinal directions
    const cases: Array<[Direction, THREE.Vector3]> = [
      [Direction.UP, new THREE.Vector3(0, 0, -1)],
      [Direction.DOWN, new THREE.Vector3(0, 0, 1)],
      [Direction.LEFT, new THREE.Vector3(-1, 0, 0)],
      [Direction.RIGHT, new THREE.Vector3(1, 0, 0)],
    ];
    for (const [dir, gaze] of cases) {
      const mYaw = seatFacingToMonitorYaw(dir);
      const screenNormal = new THREE.Vector3(0, 0, 1).applyAxisAngle(
        new THREE.Vector3(0, 1, 0),
        mYaw,
      );
      expect(screenNormal.dot(gaze)).toBeCloseTo(-1, 5);
    }
  });

  it('batches mixed indexed and non-indexed static meshes per material while preserving keepDynamic & keepSubtreeSeparate', () => {
    const root = new THREE.Group();
    const disposables: Array<{ dispose: () => void }> = [];
    const sharedMat = new THREE.MeshStandardMaterial({ color: 0x88aa66 });
    const dynamicMat = new THREE.MeshStandardMaterial({ color: 0x3388ff });

    // 10 indexed BoxGeometry meshes + 10 non-indexed DodecahedronGeometry meshes sharing `sharedMat`
    const boxGeo = new THREE.BoxGeometry(0.4, 0.4, 0.4); // indexed
    const dodecGeo = new THREE.DodecahedronGeometry(0.25, 0); // non-indexed
    for (let i = 0; i < 10; i++) {
      const a = new THREE.Mesh(boxGeo, sharedMat);
      a.position.set(i, 0, 0);
      a.castShadow = true;
      const b = new THREE.Mesh(dodecGeo, sharedMat);
      b.position.set(i, 1, 0);
      b.castShadow = true;
      root.add(a, b);
    }

    // 1 dynamic screen mesh that must NOT be merged
    const dynMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.3), dynamicMat);
    dynMesh.userData.keepDynamic = true;
    root.add(dynMesh);

    // 1 cutaway pivot group whose children must stay separate
    const cutawayPivot = new THREE.Group();
    cutawayPivot.userData.keepSubtreeSeparate = true;
    const wallPart = new THREE.Mesh(boxGeo, sharedMat);
    wallPart.castShadow = true;
    cutawayPivot.add(wallPart);
    root.add(cutawayPivot);

    const mergedBuckets = batchStaticMeshesInGroup(root, disposables);
    expect(mergedBuckets).toBe(1);

    // 20 static meshes collapsed into 1 merged mesh + dynMesh + cutawayPivot = 3 children on root
    let meshCount = 0;
    root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) meshCount++;
    });
    expect(meshCount).toBe(3); // 1 batched + 1 dynMesh + 1 wallPart inside cutawayPivot
    expect(cutawayPivot.children.includes(wallPart)).toBe(true);
    expect(root.children.includes(dynMesh)).toBe(true);

    for (const d of disposables) d.dispose();
    boxGeo.dispose();
    dodecGeo.dispose();
    dynMesh.geometry.dispose();
    sharedMat.dispose();
    dynamicMat.dispose();
  });
});

import * as THREE from 'three';

import { getCatalogEntry } from '../layout/furnitureCatalog.js';
import type { Direction as DirectionVal, OfficeLayout, PlacedFurniture, Seat } from '../types.js';
import { Direction } from '../types.js';

/**
 * Single Source of Truth for 3D Ergonomic Workstation Proportions
 * ===============================================================
 * Preserves 100% 1:1 2D Pixel grid compatibility while eliminating:
 * 1. Overly bulky 2.84 x 1.66 desks
 * 2. The 0.67-tile gap between desk & chair that made characters type in mid-air
 * 3. Chair backrest/knee clipping against the desk underside
 *
 * Calibrated directly against Kenney Mini Characters 2.0 rigged GLB proportions
 * at scale = 1.62 (standing height ~1.22 tiles, arm reach ~0.46 tiles).
 */
export const ERGONOMIC_3D = {
  /** Compact staff desk dimensions (in 3D tile units) */
  deskWidthStaff: 2.28,
  deskDepthStaff: 1.12,
  /** Slightly larger executive CEO desk */
  deskWidthCeo: 2.46,
  deskDepthCeo: 1.2,
  /** Desk tabletop height & thickness (underside clearance = 0.60 > seated knee height 0.52) */
  deskTopY: 0.66,
  deskThick: 0.06,
  deskUndersideY: 0.6,

  /** Shift desk center toward seated side so front edge lands at R + 2.04 (0.22 ahead of seated char) */
  deskForwardOffset: 0.48,

  /** Ergonomic swivel chair dimensions */
  chairSeatTopY: 0.42,
  chairSeatThick: 0.075,
  chairBackTopY: 0.82,
  /** Pull coupled chair center from R+2.50 -> R+2.30 (closer to desk underside) */
  chairPullTowardDesk: 0.2,
  /** Seated character sits gently forward at R+2.26 so fingertips land right on keyboard at R+1.86 */
  characterSeatTuck: 0.24,

  /** Keyboard & mouse offsets from desk center along desk local +Z (toward seated staff) */
  keyboardLocalX: -0.06,
  keyboardLocalZ: 0.38,
  keyboardSurfaceY: 0.675,
  mouseLocalX: 0.34,
  mouseLocalZ: 0.39,
  /** Monitor sits toward back half of desk (~1.0 tile viewing distance from seated face) */
  monitorLocalZ: -0.24,

  /** Rigged Kenney Mini Character uniform scale & seated root Y lift */
  glbCharacterScale: 1.62,
  /** During `sit` clip (root.y = -0.15, torso.y = 0.176), pelvis rests cleanly on 0.42 cushion */
  glbSeatedLiftY: 0.378,
  /** Exact free-hand arm length in world units at scale 1.62: 0.284 * 1.62 = 0.460 */
  glbArmReachWorld: 0.46,
  /** Shoulder height while seated (world Y): (0.176 - 0.15 + 0.1115) * 1.62 + 0.378 */
  glbSeatedShoulderY: 0.601,
  /** Horizontal shoulder half-span while seated (world X): 0.100 * 1.62 */
  glbShoulderHalfX: 0.162,
} as const;

export interface DeskPairedSeatRef {
  seatCol: number;
  seatRow: number;
  facingDir: DirectionVal;
}

export interface DeskErgonomics {
  uid: string;
  centerX: number;
  centerZ: number;
  topW: number;
  topD: number;
  topY: number;
  frontEdgeZ: number;
  keyboardPos: THREE.Vector3;
  mousePos: THREE.Vector3;
  monitorPos: THREE.Vector3;
  /** World Y rotation so monitor's +Z screen faces the paired chair directly (null if unpaired) */
  monitorYaw: number | null;
  pairedSeats: DeskPairedSeatRef[];
  isCeo: boolean;
}

export interface SeatErgonomics {
  seatUid: string;
  deskUid: string | null;
  facingDir: DirectionVal;
  /** World XZ where the 3D chair mesh stands */
  chairX: number;
  chairZ: number;
  /** World XZ where the seated character's root stands */
  characterX: number;
  characterZ: number;
  /** World target for left/right hands on keyboard (null if standalone chair without desk) */
  keyboardWorldPos: THREE.Vector3 | null;
  mouseWorldPos: THREE.Vector3 | null;
}

export interface WorkstationErgonomicsMap {
  desks: Map<string, DeskErgonomics>;
  seats: Map<string, SeatErgonomics>;
  /** Maps any desk tile key ("col,row") to its DeskErgonomics so PCs/mugs snap cleanly to shifted desk! */
  deskByTile: Map<string, DeskErgonomics>;
}

function facingUnitVector(dir: DirectionVal): { dx: number; dz: number } {
  switch (dir) {
    case Direction.UP:
      return { dx: 0, dz: -1 };
    case Direction.DOWN:
      return { dx: 0, dz: 1 };
    case Direction.LEFT:
      return { dx: -1, dz: 0 };
    case Direction.RIGHT:
      return { dx: 1, dz: 0 };
  }
}

/**
 * Converts a seated character's facing direction into the world Y-axis yaw
 * for `buildPcMonitorMesh` (where local +Z is the glowing screen normal)
 * so the screen always points opposite to the character's gaze (straight into their eyes).
 */
export function seatFacingToMonitorYaw(dir: DirectionVal): number {
  switch (dir) {
    case Direction.UP:
      return 0; // Character looks North (-Z) -> Screen faces South (+Z)
    case Direction.DOWN:
      return Math.PI; // Character looks South (+Z) -> Screen faces North (-Z)
    case Direction.RIGHT:
      return -Math.PI / 2; // Character looks East (+X) -> Screen faces West (-X)
    case Direction.LEFT:
      return Math.PI / 2; // Character looks West (-X) -> Screen faces East (+X)
  }
}

/**
 * Computes coordinated 3D ergonomic positions for all desks, paired PCs, chairs,
 * and keyboard hand targets directly from the 2D layout & seat map.
 */
export function computeWorkstationErgonomics(
  layout: OfficeLayout,
  seats: Map<string, Seat>,
): WorkstationErgonomicsMap {
  const desks = new Map<string, DeskErgonomics>();
  const seatMap = new Map<string, SeatErgonomics>();
  const deskByTile = new Map<string, DeskErgonomics>();

  // 1. Compute ergonomic desk placements
  for (const item of layout.furniture) {
    const baseId = item.type.replace(/:left$/, '');
    if (!baseId.startsWith('DESK_')) continue;

    const entry = getCatalogEntry(item.type);
    const footprintW = entry?.footprintW ?? (baseId === 'DESK_SIDE' ? 1 : 3);
    const footprintH = entry?.footprintH ?? (baseId === 'DESK_SIDE' ? 4 : 2);
    const isCeo = item.uid === 'station-ceo-desk';
    const isSide = baseId === 'DESK_SIDE';

    const topW = isSide
      ? Math.max(0.84, footprintW - 0.14)
      : isCeo
        ? Math.min(footprintW - 0.16, ERGONOMIC_3D.deskWidthCeo)
        : Math.min(footprintW - 0.16, ERGONOMIC_3D.deskWidthStaff);
    const topD = isSide
      ? Math.max(1.8, footprintH - 0.32)
      : isCeo
        ? Math.min(footprintH - 0.24, ERGONOMIC_3D.deskDepthCeo)
        : Math.min(footprintH - 0.24, ERGONOMIC_3D.deskDepthStaff);

    const centerX = item.col + footprintW * 0.5;
    // Shift DESK_FRONT forward toward the South chair row (R+2) unless it's CEO desk (no front chair on R+2)
    const shiftZ = !isSide && !isCeo ? ERGONOMIC_3D.deskForwardOffset : 0.16;
    const centerZ = item.row + footprintH * 0.5 + shiftZ;
    const topY = ERGONOMIC_3D.deskTopY;
    const frontEdgeZ = centerZ + topD * 0.5;

    const keyboardPos = new THREE.Vector3(
      centerX + ERGONOMIC_3D.keyboardLocalX,
      ERGONOMIC_3D.keyboardSurfaceY,
      centerZ + ERGONOMIC_3D.keyboardLocalZ,
    );
    const mousePos = new THREE.Vector3(
      centerX + ERGONOMIC_3D.mouseLocalX,
      ERGONOMIC_3D.keyboardSurfaceY,
      centerZ + ERGONOMIC_3D.mouseLocalZ,
    );
    const monitorPos = new THREE.Vector3(
      centerX,
      topY,
      centerZ + ERGONOMIC_3D.monitorLocalZ,
    );

    const deskErgo: DeskErgonomics = {
      uid: item.uid,
      centerX,
      centerZ,
      topW,
      topD,
      topY,
      frontEdgeZ,
      keyboardPos,
      mousePos,
      monitorPos,
      monitorYaw: null,
      pairedSeats: [],
      isCeo,
    };

    desks.set(item.uid, deskErgo);
    for (let dr = 0; dr < footprintH; dr++) {
      for (let dc = 0; dc < footprintW; dc++) {
        deskByTile.set(`${item.col + dc},${item.row + dr}`, deskErgo);
      }
    }
  }

  // 2. Pair each chair/seat with the desk immediately in front of its facing direction
  for (const [seatUid, seat] of seats) {
    const { dx, dz } = facingUnitVector(seat.facingDir);
    const frontDesk = deskByTile.get(`${seat.seatCol + dx},${seat.seatRow + dz}`) ?? null;
    const baseChairX = seat.seatCol + 0.5;
    const baseChairZ = seat.seatRow + 0.5;

    if (frontDesk) {
      const chairX = baseChairX + dx * ERGONOMIC_3D.chairPullTowardDesk;
      const chairZ = baseChairZ + dz * ERGONOMIC_3D.chairPullTowardDesk;
      const characterX = baseChairX + dx * ERGONOMIC_3D.characterSeatTuck;
      const characterZ = baseChairZ + dz * ERGONOMIC_3D.characterSeatTuck;
      const pairedYaw = seatFacingToMonitorYaw(seat.facingDir);
      if (frontDesk.monitorYaw === null) {
        frontDesk.monitorYaw = pairedYaw;
      }
      frontDesk.pairedSeats.push({
        seatCol: seat.seatCol,
        seatRow: seat.seatRow,
        facingDir: seat.facingDir,
      });

      seatMap.set(seatUid, {
        seatUid,
        deskUid: frontDesk.uid,
        facingDir: seat.facingDir,
        chairX,
        chairZ,
        characterX,
        characterZ,
        keyboardWorldPos: frontDesk.keyboardPos.clone(),
        mouseWorldPos: frontDesk.mousePos.clone(),
      });
    } else {
      seatMap.set(seatUid, {
        seatUid,
        deskUid: null,
        facingDir: seat.facingDir,
        chairX: baseChairX,
        chairZ: baseChairZ,
        characterX: baseChairX,
        characterZ: baseChairZ,
        keyboardWorldPos: null,
        mouseWorldPos: null,
      });
    }
  }

  return { desks, seats: seatMap, deskByTile };
}

/**
 * Helper to look up the DeskErgonomics beneath a surface-placed item (PC, coffee mug).
 */
export function findDeskErgonomicsForPlacedItem(
  ergo: WorkstationErgonomicsMap,
  item: PlacedFurniture,
): DeskErgonomics | null {
  return ergo.deskByTile.get(`${item.col},${item.row}`) ?? null;
}

/**
 * Resolves the world Y-axis rotation for a placed PC monitor so it always faces
 * the closest chair paired with its desk, falling back to `fallbackYaw` for unpaired desks.
 */
export function resolveMonitorYawForPlacedItem(
  ergo: WorkstationErgonomicsMap,
  item: PlacedFurniture,
  fallbackYaw: number,
): number {
  const desk = findDeskErgonomicsForPlacedItem(ergo, item);
  if (!desk || desk.pairedSeats.length === 0) {
    return fallbackYaw;
  }
  let bestSeat = desk.pairedSeats[0]!;
  let bestDistSq = Infinity;
  for (const s of desk.pairedSeats) {
    const dSq = (s.seatCol - item.col) ** 2 + (s.seatRow - item.row) ** 2;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestSeat = s;
    }
  }
  return seatFacingToMonitorYaw(bestSeat.facingDir);
}

/**
 * Computes exact arm bone Euler angles for a Kenney Mini Character (where T-pose arm-left
 * extends along +X and arm-right along -X) so fingertips land directly on the keyboard surface.
 */
export function computeSeatedTypingArmAngles(
  characterX: number,
  characterZ: number,
  facingYaw: number,
  keyboardWorldPos: THREE.Vector3,
): {
  leftRotY: number;
  leftRotZ: number;
  rightRotY: number;
  rightRotZ: number;
  handReachDistance: number;
  fingertipError: number;
} {
  // Transform keyboard offset into character local space (where +Z is forward, +X is character's left)
  const dxW = keyboardWorldPos.x - characterX;
  const dzW = keyboardWorldPos.z - characterZ;
  const cosY = Math.cos(-facingYaw);
  const sinY = Math.sin(-facingYaw);
  const localX = dxW * cosY + dzW * sinY;
  const localZ = -dxW * sinY + dzW * cosY;

  const shoulderY = ERGONOMIC_3D.glbSeatedShoulderY;
  const dy = keyboardWorldPos.y - shoulderY;
  const reach = ERGONOMIC_3D.glbArmReachWorld;

  // Left & right hand targets: natural shoulder-width spacing on home row keys
  const targetLeftX = localX + 0.165;
  const targetRightX = localX - 0.165;
  const shoulderZ = -0.028;
  const fwdDist = Math.max(0.18, localZ - shoulderZ);

  // Arm-left starts along +X from (+shoulderHalfX, shoulderY, shoulderZ)
  const dlx = targetLeftX - ERGONOMIC_3D.glbShoulderHalfX;
  const drx = targetRightX + ERGONOMIC_3D.glbShoulderHalfX;

  // Rotation around Y brings +X arm forward to +Z: rotY = -atan2(fwdDist, dlx)
  const leftRotY = -Math.atan2(fwdDist, dlx);
  // Arm-right starts along -X: rotY = atan2(fwdDist, -drx)
  const rightRotY = Math.atan2(fwdDist, -drx);

  // Slight elevation pitch around Z so hands sit cleanly ON TOP of keys (y = 0.675)
  const horizLeft = Math.hypot(dlx, fwdDist);
  const horizRight = Math.hypot(drx, fwdDist);
  const leftRotZ = Math.atan2(dy, Math.max(0.1, horizLeft));
  const rightRotZ = -Math.atan2(dy, Math.max(0.1, horizRight));

  // Verify actual fingertip position vs keyboard target
  const tipLeftX = ERGONOMIC_3D.glbShoulderHalfX + reach * Math.cos(leftRotZ) * Math.cos(-leftRotY);
  const tipLeftZ = shoulderZ + reach * Math.cos(leftRotZ) * Math.sin(-leftRotY);
  const tipLeftY = shoulderY + reach * Math.sin(leftRotZ);
  const errX = tipLeftX - targetLeftX;
  const errY = tipLeftY - keyboardWorldPos.y;
  const errZ = tipLeftZ - localZ;
  const fingertipError = Math.hypot(errX, errY, errZ);

  return {
    leftRotY,
    leftRotZ,
    rightRotY,
    rightRotZ,
    handReachDistance: Math.hypot(fwdDist, dy),
    fingertipError,
  };
}

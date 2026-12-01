import fs from 'node:fs';
import path from 'node:path';

import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';

import { dirToWorldYaw } from '../src/office/diorama/dioramaCharacters.js';
import { buildRoomDioramaShell } from '../src/office/diorama/dioramaFurniture.js';
import {
  computeSeatedTypingArmAngles,
  computeWorkstationErgonomics,
} from '../src/office/diorama/workstationErgonomics.js';
import { OfficeState } from '../src/office/engine/officeState.js';
import type { LoadedAssetData } from '../src/office/layout/furnitureCatalog.js';
import { buildDynamicCatalog, getCatalogEntry } from '../src/office/layout/furnitureCatalog.js';
import {
  getBlockedTiles,
  layoutToSeats,
  layoutToTileMap,
} from '../src/office/layout/layoutSerializer.js';
import { findPath, isWalkable } from '../src/office/layout/tileMap.js';
import { pairWorkstations } from '../src/office/layout/workstations.js';
import type { OfficeLayout, SpriteData } from '../src/office/types.js';
import { Direction, TileType } from '../src/office/types.js';

type CatalogAsset = LoadedAssetData['catalog'][number];

interface ManifestNode {
  id?: string;
  name?: string;
  type?: string;
  category?: string;
  file?: string;
  width?: number;
  height?: number;
  footprintW?: number;
  footprintH?: number;
  orientation?: string;
  state?: string;
  canPlaceOnSurfaces?: boolean;
  backgroundTiles?: number;
  canPlaceOnWalls?: boolean;
  mirrorSide?: boolean;
  rotationScheme?: string;
  animationGroup?: string;
  frame?: number;
  members?: ManifestNode[];
}

const ASSETS_DIR = path.resolve(import.meta.dirname, '../public/assets');
const LAYOUT_PATH = path.join(ASSETS_DIR, 'default-layout-2.json');

const BASELINE_CORE_SEATS: Readonly<Record<string, { col: number; row: number }>> = {
  'seat-staff-01': { col: 11, row: 7 },
  'seat-staff-02': { col: 2, row: 5 },
  'seat-staff-03': { col: 6, row: 5 },
  'seat-staff-04': { col: 2, row: 10 },
  'seat-staff-05': { col: 6, row: 10 },
  'seat-staff-06': { col: 17, row: 5 },
  'seat-staff-07': { col: 20, row: 5 },
  'seat-staff-08': { col: 17, row: 13 },
  'seat-staff-09': { col: 20, row: 13 },
};

const BASELINE_SPECIAL_STATIONS: Readonly<Record<string, { col: number; row: number }>> = {
  'station-ceo-desk': { col: 10, row: 2 },
  'station-finance-desk': { col: 16, row: 11 },
  'station-meeting-table': { col: 10, row: 11 },
  'station-memory-cabinet': { col: 9, row: 0 },
  'station-memory-cabinet-2': { col: 13, row: 0 },
  'station-whiteboard': { col: 3, row: 0 },
};

const MODULAR_SEAT_UIDS: readonly string[] = [
  'seat-module-10',
  'seat-module-11',
  'seat-module-12',
  'seat-module-13',
  'seat-module-14',
  'seat-module-15',
  'seat-module-16',
];

const ALL_SIXTEEN_SEAT_UIDS: readonly string[] = [
  ...Object.keys(BASELINE_CORE_SEATS),
  ...MODULAR_SEAT_UIDS,
];

function loadRealFurnitureCatalog(): LoadedAssetData {
  const furnitureDir = path.join(ASSETS_DIR, 'furniture');
  const catalog: CatalogAsset[] = [];
  const sprites: Record<string, SpriteData> = {};

  for (const dir of fs.readdirSync(furnitureDir, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    const manifestPath = path.join(furnitureDir, dir.name, 'manifest.json');
    if (!fs.existsSync(manifestPath)) continue;
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as ManifestNode;

    const walk = (node: ManifestNode, inherited: Partial<ManifestNode> & { groupId?: string }) => {
      const merged = {
        ...inherited,
        ...(node.category !== undefined ? { category: node.category } : {}),
        ...(node.canPlaceOnWalls !== undefined ? { canPlaceOnWalls: node.canPlaceOnWalls } : {}),
        ...(node.canPlaceOnSurfaces !== undefined
          ? { canPlaceOnSurfaces: node.canPlaceOnSurfaces }
          : {}),
        ...(node.backgroundTiles !== undefined ? { backgroundTiles: node.backgroundTiles } : {}),
        ...(node.rotationScheme !== undefined ? { rotationScheme: node.rotationScheme } : {}),
        ...(node.orientation !== undefined ? { orientation: node.orientation } : {}),
        ...(node.state !== undefined ? { state: node.state } : {}),
        ...(node.mirrorSide !== undefined ? { mirrorSide: node.mirrorSide } : {}),
      };

      if (node.members && node.members.length > 0) {
        for (const child of node.members) {
          walk(child, merged);
        }
        return;
      }

      if (!node.id || !node.footprintW || !node.footprintH) return;
      const category = merged.category ?? 'misc';
      const entry: CatalogAsset = {
        id: node.id,
        label: node.name ?? merged.name ?? node.id,
        category,
        width: node.width ?? node.footprintW * 16,
        height: node.height ?? node.footprintH * 16,
        footprintW: node.footprintW,
        footprintH: node.footprintH,
        isDesk: category === 'desks',
        ...(merged.groupId ? { groupId: merged.groupId } : {}),
        ...(merged.orientation ? { orientation: merged.orientation } : {}),
        ...(merged.state ? { state: merged.state } : {}),
        ...(merged.canPlaceOnSurfaces ? { canPlaceOnSurfaces: true } : {}),
        ...(merged.backgroundTiles ? { backgroundTiles: merged.backgroundTiles } : {}),
        ...(merged.canPlaceOnWalls ? { canPlaceOnWalls: true } : {}),
        ...(merged.mirrorSide ? { mirrorSide: true } : {}),
        ...(merged.rotationScheme ? { rotationScheme: merged.rotationScheme } : {}),
        ...(node.animationGroup ? { animationGroup: node.animationGroup } : {}),
        ...(node.frame !== undefined ? { frame: node.frame } : {}),
      };
      catalog.push(entry);
      const spriteRows = Math.max(1, entry.height);
      const spriteCols = Math.max(1, entry.width);
      sprites[entry.id] = Array.from({ length: spriteRows }, () =>
        new Array<string>(spriteCols).fill(''),
      );
    };

    walk(manifest, { groupId: manifest.id, name: manifest.name });
  }

  return { catalog, sprites };
}

function findSolidNonSurfaceOverlaps(layout: OfficeLayout): Array<{ tile: string; uids: string[] }> {
  const occupancy = new Map<string, string[]>();
  for (const item of layout.furniture) {
    const entry = getCatalogEntry(item.type);
    if (!entry || entry.canPlaceOnSurfaces) continue;
    const bgRows = entry.backgroundTiles ?? 0;
    for (let dr = bgRows; dr < entry.footprintH; dr++) {
      for (let dc = 0; dc < entry.footprintW; dc++) {
        const key = `${item.col + dc},${item.row + dr}`;
        const list = occupancy.get(key) ?? [];
        list.push(item.uid);
        occupancy.set(key, list);
      }
    }
  }
  const overlaps: Array<{ tile: string; uids: string[] }> = [];
  for (const [tile, uids] of occupancy) {
    if (uids.length > 1) overlaps.push({ tile, uids });
  }
  return overlaps;
}

describe('Default Layout Rev 3 — 16 Modular Workstations', () => {
  let layout: OfficeLayout;

  beforeAll(() => {
    const assets = loadRealFurnitureCatalog();
    expect(buildDynamicCatalog(assets)).toBe(true);
    layout = JSON.parse(fs.readFileSync(LAYOUT_PATH, 'utf-8')) as OfficeLayout;
  });

  it('bumps layoutRevision to 3 with valid parallel grid arrays and compact 3D-friendly dimensions', () => {
    const cellCount = layout.cols * layout.rows;
    expect(layout.version).toBe(1);
    expect(layout.layoutRevision).toBe(3);
    expect(layout.tiles).toHaveLength(cellCount);
    expect(layout.tileColors).toBeDefined();
    expect(layout.tileColors).toHaveLength(cellCount);
    expect(layout.areas).toBeDefined();
    expect(layout.areas!.length).toBeGreaterThanOrEqual(5);
    expect(layout.areaTiles).toBeDefined();
    expect(layout.areaTiles).toHaveLength(cellCount);

    // Compact dimensions stay well within DioramaCanvas directional shadow frustum (±16 x ±14)
    expect(layout.cols).toBeLessThanOrEqual(32);
    expect(layout.rows).toBeLessThanOrEqual(28);

    const definedLabels = new Set(layout.areas!.map((a) => a.label));
    expect(definedLabels.size).toBe(layout.areas!.length);
    for (const lbl of layout.areaTiles!) {
      if (lbl !== null) {
        expect(definedLabels.has(lbl)).toBe(true);
      }
    }
  });

  it('preserves all 9 core seats and special stations at exact baseline coordinates and adds seat-module-10..16', () => {
    const byUid = new Map(layout.furniture.map((f) => [f.uid, f]));
    expect(byUid.size).toBe(layout.furniture.length);

    for (const [uid, expected] of Object.entries(BASELINE_CORE_SEATS)) {
      const item = byUid.get(uid);
      expect(item, `Missing baseline seat ${uid}`).toBeDefined();
      expect({ col: item!.col, row: item!.row }).toEqual(expected);
    }

    for (const [uid, expected] of Object.entries(BASELINE_SPECIAL_STATIONS)) {
      const item = byUid.get(uid);
      expect(item, `Missing baseline station ${uid}`).toBeDefined();
      expect({ col: item!.col, row: item!.row }).toEqual(expected);
    }

    const seatCoords = new Set<string>();
    for (const uid of ALL_SIXTEEN_SEAT_UIDS) {
      const item = byUid.get(uid);
      expect(item, `Missing canonical seat ${uid}`).toBeDefined();
      const coordKey = `${item!.col},${item!.row}`;
      expect(seatCoords.has(coordKey), `Duplicate seat coord at ${coordKey}`).toBe(false);
      seatCoords.add(coordKey);
    }
  });

  it('uses valid catalog types, has zero non-surface overlaps, and places all 16 seats on valid floor tiles', () => {
    for (const item of layout.furniture) {
      const entry = getCatalogEntry(item.type);
      expect(entry, `Unknown catalog type ${item.type} on ${item.uid}`).toBeDefined();
      expect(item.col).toBeGreaterThanOrEqual(0);
      expect(item.row).toBeGreaterThanOrEqual(0);
      expect(item.col + entry!.footprintW).toBeLessThanOrEqual(layout.cols);
      expect(item.row + entry!.footprintH).toBeLessThanOrEqual(layout.rows);
    }

    expect(findSolidNonSurfaceOverlaps(layout)).toEqual([]);

    // Also ensure all 7 new modular desks + chairs have zero full-footprint overlap with any non-surface item
    const modularNonSurface = layout.furniture.filter(
      (f) => f.uid.startsWith('desk-module-') || f.uid.startsWith('seat-module-'),
    );
    expect(modularNonSurface).toHaveLength(14);
    const fullTiles = new Map<string, string[]>();
    for (const item of layout.furniture) {
      const entry = getCatalogEntry(item.type)!;
      if (entry.canPlaceOnSurfaces) continue;
      for (let dr = 0; dr < entry.footprintH; dr++) {
        for (let dc = 0; dc < entry.footprintW; dc++) {
          const k = `${item.col + dc},${item.row + dr}`;
          const list = fullTiles.get(k) ?? [];
          list.push(item.uid);
          fullTiles.set(k, list);
        }
      }
    }
    for (const item of modularNonSurface) {
      const entry = getCatalogEntry(item.type)!;
      for (let dr = 0; dr < entry.footprintH; dr++) {
        for (let dc = 0; dc < entry.footprintW; dc++) {
          const k = `${item.col + dc},${item.row + dr}`;
          expect(fullTiles.get(k)).toEqual([item.uid]);
        }
      }
    }

    const tileMap = layoutToTileMap(layout);
    const seats = layoutToSeats(layout.furniture);
    for (const uid of ALL_SIXTEEN_SEAT_UIDS) {
      const seat = seats.get(uid);
      expect(seat, `Seat ${uid} not parsed by layoutToSeats`).toBeDefined();
      const tile = tileMap[seat!.seatRow]?.[seat!.seatCol];
      expect(tile, `Seat ${uid} tile invalid`).toBeDefined();
      expect(tile).not.toBe(TileType.WALL);
      expect(tile).not.toBe(TileType.VOID);
      expect(layout.areaTiles![seat!.seatRow * layout.cols + seat!.seatCol]).toBeTruthy();
    }
  });

  it('pairs all 16 workstations 1-to-1 with a PC and satisfies 3D ergonomic keyboard reach', () => {
    const seats = layoutToSeats(layout.furniture);
    const paired = pairWorkstations(seats, layout.furniture, getCatalogEntry);
    const usedPcs = new Set<string>();

    for (const uid of ALL_SIXTEEN_SEAT_UIDS) {
      const pcUid = paired.get(uid);
      expect(pcUid, `Seat ${uid} is not paired with a PC`).toBeTruthy();
      expect(usedPcs.has(pcUid!), `PC ${pcUid} shared by multiple seats`).toBe(false);
      usedPcs.add(pcUid!);
    }

    const ergo = computeWorkstationErgonomics(layout, seats);
    for (const uid of ALL_SIXTEEN_SEAT_UIDS) {
      const seatErgo = ergo.seats.get(uid);
      expect(seatErgo, `Missing 3D ergonomics for ${uid}`).toBeDefined();
      expect(seatErgo!.deskUid, `Seat ${uid} not coupled to 3D desk`).toBeTruthy();
      expect(seatErgo!.keyboardWorldPos).not.toBeNull();
      const yaw = dirToWorldYaw(seatErgo!.facingDir);
      const arms = computeSeatedTypingArmAngles(
        seatErgo!.characterX,
        seatErgo!.characterZ,
        yaw,
        seatErgo!.keyboardWorldPos!,
      );
      expect(arms.fingertipError).toBeLessThanOrEqual(0.05);
    }
  });

  it('ensures all 16 seats are mutually reachable via findPath respecting seatBackTransitions', () => {
    const office = new OfficeState(layout);
    const tileMap = layoutToTileMap(layout);
    const seats = layoutToSeats(layout.furniture);
    const blockedTiles = getBlockedTiles(layout.furniture);

    // Central shared corridor anchor between Ban Điều Hành, Phòng Họp, and East/West wings
    const corridorAnchor = { col: 11, row: 9 };
    expect(isWalkable(corridorAnchor.col, corridorAnchor.row, tileMap, blockedTiles)).toBe(true);

    const approachBySeat = new Map<string, { col: number; row: number }>();

    for (const uid of ALL_SIXTEEN_SEAT_UIDS) {
      const seat = seats.get(uid)!;
      expect(seat).toBeDefined();

      // Verify seat has at least one walkable side approach tile (not blocked by backrest)
      const backDr = seat.facingDir === Direction.UP ? 1 : seat.facingDir === Direction.DOWN ? -1 : 0;
      const backDc =
        seat.facingDir === Direction.LEFT ? 1 : seat.facingDir === Direction.RIGHT ? -1 : 0;
      const sideCandidates = [
        { col: seat.seatCol - 1, row: seat.seatRow },
        { col: seat.seatCol + 1, row: seat.seatRow },
        { col: seat.seatCol, row: seat.seatRow - 1 },
        { col: seat.seatCol, row: seat.seatRow + 1 },
      ].filter((pt) => !(pt.col === seat.seatCol + backDc && pt.row === seat.seatRow + backDr));

      const approach = sideCandidates.find((pt) => isWalkable(pt.col, pt.row, tileMap, blockedTiles));
      expect(approach, `Seat ${uid} has no walkable non-backrest approach tile`).toBeDefined();
      approachBySeat.set(uid, approach!);

      // Unblock only this seat's own tile (mirroring OfficeState.withOwnSeatUnblocked)
      const seatKey = `${seat.seatCol},${seat.seatRow}`;
      const unblockedForSeat = new Set(blockedTiles);
      unblockedForSeat.delete(seatKey);

      const pathToSeat = findPath(
        corridorAnchor.col,
        corridorAnchor.row,
        seat.seatCol,
        seat.seatRow,
        tileMap,
        unblockedForSeat,
        office.seatBackTransitions,
      );
      expect(
        pathToSeat.length,
        `Seat ${uid} (${seat.seatCol},${seat.seatRow}) unreachable from corridor (${corridorAnchor.col},${corridorAnchor.row})`,
      ).toBeGreaterThan(0);

      const pathOutFromSeat = findPath(
        seat.seatCol,
        seat.seatRow,
        corridorAnchor.col,
        corridorAnchor.row,
        tileMap,
        unblockedForSeat,
        office.seatBackTransitions,
      );
      expect(
        pathOutFromSeat.length,
        `Seat ${uid} cannot exit back to corridor`,
      ).toBeGreaterThan(0);
    }

    // Verify mutual reachability from seat-staff-01's approach tile to every other seat's approach tile
    const ceoApproach = approachBySeat.get('seat-staff-01')!;
    for (const uid of ALL_SIXTEEN_SEAT_UIDS) {
      if (uid === 'seat-staff-01') continue;
      const targetApproach = approachBySeat.get(uid)!;
      const pathBetween = findPath(
        ceoApproach.col,
        ceoApproach.row,
        targetApproach.col,
        targetApproach.row,
        tileMap,
        blockedTiles,
        office.seatBackTransitions,
      );
      expect(
        pathBetween.length,
        `No walkable path between seat-staff-01 and ${uid}`,
      ).toBeGreaterThan(0);
    }
  });

  it('builds the 3D diorama room shell and completes 0-token choreography to modular seats', () => {
    const wallMat = new THREE.MeshStandardMaterial();
    const shell = buildRoomDioramaShell(layout, wallMat, true);
    expect(shell.northWallAttachmentGroup.visible).toBe(true);
    shell.updateWallCutaway(Math.PI, 1.0);
    expect(shell.northWallAttachmentGroup.visible).toBe(false);
    shell.dispose();
    wallMat.dispose();

    const office = new OfficeState(layout);
    office.addAgent(1, 0, 0, 'seat-staff-01', true);
    office.addAgent(15, 1, 0, 'seat-module-15', true);
    const ok = office.enqueueChoreography({
      fromAgentId: 1,
      toAgentId: 15,
      bubbleText: 'Bàn giao SEO sang Web & SEO!',
      badgeTone: 'info',
    });
    expect(ok).toBe(true);
    const ceo = office.characters.get(1)!;
    expect(ceo.choreography?.phase).toBe('walk_out');
    expect(ceo.path.length).toBeGreaterThan(0);
  });
});

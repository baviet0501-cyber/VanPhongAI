import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

import type { ColorValue } from '../../components/ui/types.js';
import {
  CARPET_DEFAULT_ACCENT_COLOR,
  CARPET_DEFAULT_COLOR,
  DIORAMA_BASEPLATE_HEX,
  DIORAMA_DESK_TOP_HEIGHT_TILES,
  DIORAMA_FLOOR_THICKNESS_TILES,
  DIORAMA_LAWN_DAY_HEX,
  DIORAMA_PALETTE,
  DIORAMA_PATIO_HEX,
  DIORAMA_PC_EMISSIVE_HEX,
  DIORAMA_WALL_BASE_HEX,
  DIORAMA_WALL_CAP_HEX,
  DIORAMA_WALL_CUTAWAY_HEIGHT_TILES,
  DIORAMA_WALL_HEIGHT_TILES,
  DIORAMA_WALL_TRIM_HEX,
} from '../../constants.js';
import { getColorizedSprite } from '../colorize.js';
import { getCatalogEntry, getOrientationInGroup } from '../layout/furnitureCatalog.js';
import {
  getCarpetJunctionSprite,
  getCarpetPaletteKey,
  hasCarpetSprites,
} from '../sprites/carpetTiles.js';
import type { OfficeLayout, PlacedFurniture, SpriteData, TileType as TileTypeVal } from '../types.js';
import { TileType } from '../types.js';
import {
  getClockFaceTexture,
  getFloorZoneTextureSet,
  getLiveCodeScreenTexture,
  getPlasterWallTextureSet,
  getSpriteDataTexture,
  getWhiteboardTexture,
} from './dioramaTextures.js';
import type { VoxelGeometryCache } from './voxelMesher.js';

export type WallCutawaySide = 'north' | 'south' | 'west' | 'east' | 'interior';

interface CutawayWallEntry {
  side: WallCutawaySide;
  pivot: THREE.Group;
  currentFactor: number;
}

export interface RoomShellHandle {
  group: THREE.Group;
  lawnMaterial: THREE.MeshStandardMaterial;
  northWallAttachmentGroup: THREE.Group;
  updateWallCutaway: (cameraAzimuthRad: number, dt: number) => boolean;
  dispose: () => void;
}

export interface PcScreenBinding {
  uid: string;
  screenMaterial: THREE.MeshStandardMaterial;
}

export interface BuiltFurnitureResult {
  pcScreens: PcScreenBinding[];
  deskLightPositions: Array<[number, number, number]>;
  ceoBeaconPos: [number, number, number] | null;
  memoryStripPos: [number, number, number] | null;
}

function parseHexStringToInt(raw: string, fallback: number): number {
  if (!raw || raw.length < 7) return fallback;
  const clean = raw.slice(1, 7);
  const val = parseInt(clean, 16);
  return Number.isNaN(val) ? fallback : val;
}

/**
 * Samples the median/dominant midtone color from a colorized 2D sprite and gently lifts dark 2D shading
 * so custom-painted furniture in the 2D Editor preserves its exact hue & richness in sunlit 3D.
 */
export function sampleFurnitureTintHex(sprite: SpriteData, fallbackHex: number): number {
  const samples: Array<{ lum: number; r: number; g: number; b: number }> = [];
  for (const row of sprite) {
    for (const px of row) {
      if (!px || px.length < 7) continue;
      const r = parseInt(px.slice(1, 3), 16);
      const g = parseInt(px.slice(3, 5), 16);
      const b = parseInt(px.slice(5, 7), 16);
      if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) continue;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      // Ignore near-black pixel outlines (< 28) and specular white highlights (> 242)
      if (lum > 28 && lum < 242) {
        samples.push({ lum, r, g, b });
      }
    }
  }
  if (samples.length === 0) return fallbackHex;
  samples.sort((a, b) => a.lum - b.lum);
  // Pick upper-midtone (68th percentile) to represent sunlit surface color rather than dark shadow
  const pick = samples[Math.min(samples.length - 1, Math.floor(samples.length * 0.68))]!;
  const liftCh = (v: number) =>
    Math.min(255, Math.round(Math.pow(v / 255, 0.82) * 242 + 10));
  return (liftCh(pick.r) << 16) | (liftCh(pick.g) << 8) | liftCh(pick.b);
}

function orientationToYaw(orient: string | undefined, isLeftMirror: boolean): number {
  if (isLeftMirror || orient === 'left') return -Math.PI / 2;
  switch (orient) {
    case 'back':
      return Math.PI;
    case 'right':
    case 'side':
      return Math.PI / 2;
    case 'front':
    default:
      return 0;
  }
}

function createParkTree(scale = 1): THREE.Group {
  const tree = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({
    color: DIORAMA_PALETTE.treeTrunk,
    roughness: 0.9,
  });
  const leafMat1 = new THREE.MeshStandardMaterial({
    color: DIORAMA_PALETTE.leafBright,
    roughness: 0.78,
  });
  const leafMat2 = new THREE.MeshStandardMaterial({
    color: DIORAMA_PALETTE.leafMid,
    roughness: 0.82,
  });

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 0.75, 8), trunkMat);
  trunk.position.y = 0.36;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  tree.add(trunk);

  const canopyMain = new THREE.Mesh(new THREE.DodecahedronGeometry(0.56, 1), leafMat1);
  canopyMain.position.set(0, 1.02, 0);
  canopyMain.castShadow = true;
  canopyMain.receiveShadow = true;
  tree.add(canopyMain);

  const canopySide = new THREE.Mesh(new THREE.DodecahedronGeometry(0.38, 1), leafMat2);
  canopySide.position.set(0.28, 0.86, 0.18);
  canopySide.castShadow = true;
  tree.add(canopySide);

  const canopyTop = new THREE.Mesh(new THREE.DodecahedronGeometry(0.34, 1), leafMat1);
  canopyTop.position.set(-0.18, 1.32, -0.1);
  canopyTop.castShadow = true;
  tree.add(canopyTop);

  tree.scale.setScalar(scale);
  return tree;
}

/**
 * Builds the 1:1 2D-matched Cozy 3D Diorama architectural shell:
 * - Exterior sunlit park lawn + stone patio border + stylized cozy park trees
 * - Exact 2D floor zones (FLOOR_1..9 + tileColors) upscaled with PBR normal maps
 * - Exact 2D marching-squares carpets (carpetTiles)
 * - Optional 5 Vietnamese Department Area overlays + crisp zone borders
 * - Beveled cream plaster walls + wood trim with dynamic camera-facing cutaway!
 */
export function buildRoomDioramaShell(
  layout: OfficeLayout,
  wallStencilTemplate: THREE.MeshStandardMaterial,
  showAreas: boolean,
): RoomShellHandle {
  const group = new THREE.Group();
  const northWallAttachmentGroup = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const cutawayEntries: CutawayWallEntry[] = [];

  const { cols, rows, tiles, tileColors, carpetTiles, areas, areaTiles } = layout;

  // Determine active building bounds (non-VOID tiles)
  let minCol = cols;
  let maxCol = 0;
  let minRow = rows;
  let maxRow = 0;
  let minWallCol = cols;
  let maxWallCol = 0;
  let minWallRow = rows;
  let maxWallRow = 0;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const t = tiles[r * cols + c] ?? TileType.VOID;
      if (t === TileType.VOID) continue;
      if (c < minCol) minCol = c;
      if (c > maxCol) maxCol = c;
      if (r < minRow) minRow = r;
      if (r > maxRow) maxRow = r;
      if (t === TileType.WALL) {
        if (c < minWallCol) minWallCol = c;
        if (c > maxWallCol) maxWallCol = c;
        if (r < minWallRow) minWallRow = r;
        if (r > maxWallRow) maxWallRow = r;
      }
    }
  }
  if (minCol > maxCol) {
    minCol = 0;
    maxCol = cols - 1;
    minRow = 0;
    maxRow = rows - 1;
  }

  const centerX = (minCol + maxCol + 1) * 0.5;
  const centerZ = (minRow + maxRow + 1) * 0.5;
  const spanW = maxCol - minCol + 1;
  const spanH = maxRow - minRow + 1;

  // 1. Exterior Park Lawn + Stone Patio + Diorama Base Slab
  const lawnMaterial = new THREE.MeshStandardMaterial({
    color: DIORAMA_LAWN_DAY_HEX,
    roughness: 0.92,
    metalness: 0.0,
  });
  disposables.push(lawnMaterial);

  const lawnGeo = new RoundedBoxGeometry(spanW + 10, 0.24, spanH + 10, 3, 0.12);
  disposables.push(lawnGeo);
  const lawnMesh = new THREE.Mesh(lawnGeo, lawnMaterial);
  lawnMesh.position.set(centerX, -DIORAMA_FLOOR_THICKNESS_TILES - 0.12, centerZ);
  lawnMesh.receiveShadow = true;
  group.add(lawnMesh);

  const patioMat = new THREE.MeshStandardMaterial({
    color: DIORAMA_PATIO_HEX,
    roughness: 0.85,
    metalness: 0.02,
  });
  const baseSlabMat = new THREE.MeshStandardMaterial({
    color: DIORAMA_BASEPLATE_HEX,
    roughness: 0.8,
  });
  disposables.push(patioMat, baseSlabMat);

  const patioGeo = new RoundedBoxGeometry(spanW + 1.4, DIORAMA_FLOOR_THICKNESS_TILES, spanH + 1.4, 2, 0.06);
  disposables.push(patioGeo);
  const patioMesh = new THREE.Mesh(patioGeo, patioMat);
  patioMesh.position.set(centerX, -DIORAMA_FLOOR_THICKNESS_TILES * 0.5 - 0.01, centerZ);
  patioMesh.receiveShadow = true;
  group.add(patioMesh);

  // Stylized Park Trees framing the exterior corners
  const treeCoords: ReadonlyArray<[number, number, number]> = [
    [minCol - 2.2, minRow - 1.4, 1.05],
    [maxCol + 3.1, minRow - 1.2, 0.95],
    [minCol - 2.6, maxRow + 1.8, 0.88],
    [maxCol + 3.2, maxRow + 2.1, 1.08],
    [minCol - 2.9, centerZ, 0.82],
    [maxCol + 3.5, centerZ - 1.5, 0.9],
  ];
  for (const [tx, tz, sc] of treeCoords) {
    const t = createParkTree(sc);
    t.position.set(tx, -DIORAMA_FLOOR_THICKNESS_TILES, tz);
    group.add(t);
  }

  // 2. 1:1 Floor Tiles Grouped by Exact (TileType, ColorValue) Zone
  interface FloorZoneBucket {
    tileType: TileTypeVal;
    colorVal: ColorValue | null;
    cells: Array<[number, number]>;
  }
  const zoneBuckets = new Map<string, FloorZoneBucket>();

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const t = tiles[idx] ?? TileType.VOID;
      if (t === TileType.VOID) continue;
      // Under walls, lay warm floor wood so cutaway walls reveal clean subflooring
      const effectiveTile = t === TileType.WALL ? TileType.FLOOR_1 : t;
      const cVal = t === TileType.WALL ? null : (tileColors?.[idx] ?? null);
      const key = `${effectiveTile}:${cVal ? `${cVal.h}_${cVal.s}_${cVal.b}_${cVal.c}` : 'default'}`;
      let b = zoneBuckets.get(key);
      if (!b) {
        b = { tileType: effectiveTile, colorVal: cVal, cells: [] };
        zoneBuckets.set(key, b);
      }
      b.cells.push([c, r]);
    }
  }

  for (const bucket of zoneBuckets.values()) {
    const texPair = getFloorZoneTextureSet(bucket.tileType, bucket.colorVal);
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (const [c, r] of bucket.cells) {
      const base = positions.length / 3;
      const x0 = c;
      const x1 = c + 1;
      const z0 = r;
      const z1 = r + 1;
      positions.push(x0, 0, z1, x1, 0, z1, x1, 0, z0, x0, 0, z0);
      normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
      uvs.push(x0, z1, x1, z1, x1, z0, x0, z0);
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeBoundingSphere();
    disposables.push(geo);

    const mat = new THREE.MeshStandardMaterial({
      map: texPair.map,
      normalMap: texPair.normalMap,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughness: 0.72,
      metalness: 0.03,
      stencilWrite: true,
      stencilRef: 0,
      stencilFunc: THREE.AlwaysStencilFunc,
      stencilZPass: THREE.ReplaceStencilOp,
    });
    disposables.push(mat);

    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    group.add(mesh);
  }

  // 3. 1:1 Marching-Squares Carpets (Matches renderer.ts renderCarpetLayer 100%)
  if (hasCarpetSprites() && carpetTiles && carpetTiles.length > 0) {
    const quadGeo = new THREE.PlaneGeometry(1, 1);
    quadGeo.rotateX(-Math.PI / 2);
    disposables.push(quadGeo);
    const matCache = new Map<SpriteData, THREE.MeshStandardMaterial>();

    for (let jy = 0; jy <= rows; jy++) {
      for (let jx = 0; jx <= cols; jx++) {
        const localGroups = new Map<
          string,
          {
            variant: number;
            color: ColorValue;
            accentColor: ColorValue;
            paletteKey: string;
            order: number;
          }
        >();
        const adj = [
          [jx - 1, jy - 1],
          [jx, jy - 1],
          [jx, jy],
          [jx - 1, jy],
        ] as const;

        for (const [ac, ar] of adj) {
          if (ac < 0 || ar < 0 || ac >= cols || ar >= rows) continue;
          const ct = carpetTiles[ar * cols + ac];
          if (!ct) continue;
          const col = ct.color ?? CARPET_DEFAULT_COLOR;
          const acc = ct.accentColor ?? CARPET_DEFAULT_ACCENT_COLOR;
          const pKey = getCarpetPaletteKey(col, acc);
          const k = `${ct.variant}:${pKey}`;
          const ord = ct.order ?? 0;
          const prev = localGroups.get(k);
          if (!prev || ord > prev.order) {
            localGroups.set(k, { variant: ct.variant, color: col, accentColor: acc, paletteKey: pKey, order: ord });
          }
        }
        if (localGroups.size === 0) continue;

        const ordered = [...localGroups.values()].sort((a, b) => a.order - b.order);
        let layerStep = 0;
        for (const { variant, color, accentColor, paletteKey } of ordered) {
          const sp = getCarpetJunctionSprite(jx, jy, variant, carpetTiles, cols, rows, color, accentColor, paletteKey);
          if (!sp) continue;
          let cMat = matCache.get(sp);
          if (!cMat) {
            cMat = new THREE.MeshStandardMaterial({
              map: getSpriteDataTexture(sp),
              alphaTest: 0.25,
              roughness: 0.92,
              metalness: 0.0,
            });
            matCache.set(sp, cMat);
            disposables.push(cMat);
          }
          const rugQuad = new THREE.Mesh(quadGeo, cMat);
          rugQuad.position.set(jx, 0.012 + layerStep * 0.002, jy);
          rugQuad.receiveShadow = true;
          rugQuad.renderOrder = 2;
          group.add(rugQuad);
          layerStep++;
        }
      }
    }
  }

  // 4. Optional 5 Vietnamese Department Areas (Soft Floor Wash + Perimeter Accent Strip)
  if (showAreas && areas && areaTiles && areas.length > 0) {
    const areaColorMap = new Map<string, number>();
    for (const a of areas) {
      areaColorMap.set(a.label, parseHexStringToInt(a.color, DIORAMA_PALETTE.goldBrass));
    }

    const areaCells = new Map<string, Array<[number, number]>>();
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const lbl = areaTiles[r * cols + c];
        if (!lbl || !areaColorMap.has(lbl)) continue;
        const t = tiles[r * cols + c] ?? TileType.VOID;
        if (t === TileType.VOID || t === TileType.WALL) continue;
        let arr = areaCells.get(lbl);
        if (!arr) {
          arr = [];
          areaCells.set(lbl, arr);
        }
        arr.push([c, r]);
      }
    }

    for (const [lbl, cells] of areaCells) {
      const hex = areaColorMap.get(lbl) ?? DIORAMA_PALETTE.goldBrass;
      const cellSet = new Set(cells.map(([c, r]) => `${c},${r}`));
      const washPos: number[] = [];
      const washIdx: number[] = [];
      const borderPos: number[] = [];
      const borderIdx: number[] = [];
      const bw = 0.07;

      const pushFlatRect = (
        posArr: number[],
        idxArr: number[],
        x0: number,
        z0: number,
        x1: number,
        z1: number,
        y: number,
      ) => {
        const b = posArr.length / 3;
        posArr.push(x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z0);
        idxArr.push(b, b + 1, b + 2, b, b + 2, b + 3);
      };

      for (const [c, r] of cells) {
        pushFlatRect(washPos, washIdx, c, r, c + 1, r + 1, 0.006);
        if (!cellSet.has(`${c},${r - 1}`)) pushFlatRect(borderPos, borderIdx, c, r, c + 1, r + bw, 0.009);
        if (!cellSet.has(`${c},${r + 1}`)) pushFlatRect(borderPos, borderIdx, c, r + 1 - bw, c + 1, r + 1, 0.009);
        if (!cellSet.has(`${c - 1},${r}`)) pushFlatRect(borderPos, borderIdx, c, r, c + bw, r + 1, 0.009);
        if (!cellSet.has(`${c + 1},${r}`)) pushFlatRect(borderPos, borderIdx, c + 1 - bw, r, c + 1, r + 1, 0.009);
      }

      if (washPos.length > 0) {
        const wGeo = new THREE.BufferGeometry();
        wGeo.setAttribute('position', new THREE.Float32BufferAttribute(washPos, 3));
        wGeo.computeVertexNormals();
        wGeo.setIndex(washIdx);
        const wMat = new THREE.MeshBasicMaterial({
          color: hex,
          transparent: true,
          opacity: 0.11,
          depthWrite: false,
        });
        disposables.push(wGeo, wMat);
        const wMesh = new THREE.Mesh(wGeo, wMat);
        wMesh.renderOrder = 2;
        group.add(wMesh);
      }

      if (borderPos.length > 0) {
        const bGeo = new THREE.BufferGeometry();
        bGeo.setAttribute('position', new THREE.Float32BufferAttribute(borderPos, 3));
        bGeo.computeVertexNormals();
        bGeo.setIndex(borderIdx);
        const bMat = new THREE.MeshBasicMaterial({
          color: hex,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
        });
        disposables.push(bGeo, bMat);
        const bMesh = new THREE.Mesh(bGeo, bMat);
        bMesh.renderOrder = 2;
        group.add(bMesh);
      }
    }
  }

  // 5. 1:1 Architectural Plaster Walls with Dynamic Camera-Facing Cutaway
  const plasterTex = getPlasterWallTextureSet();
  const plasterWallMat = wallStencilTemplate.clone();
  plasterWallMat.vertexColors = false;
  plasterWallMat.color.setHex(DIORAMA_WALL_BASE_HEX);
  plasterWallMat.map = plasterTex.map;
  plasterWallMat.normalMap = plasterTex.normalMap;
  plasterWallMat.normalScale = new THREE.Vector2(0.3, 0.3);
  plasterWallMat.roughness = 0.85;

  const wallCapMat = wallStencilTemplate.clone();
  wallCapMat.vertexColors = false;
  wallCapMat.color.setHex(DIORAMA_WALL_CAP_HEX);
  wallCapMat.roughness = 0.65;

  const wallTrimMat = wallStencilTemplate.clone();
  wallTrimMat.vertexColors = false;
  wallTrimMat.color.setHex(DIORAMA_WALL_TRIM_HEX);
  wallTrimMat.roughness = 0.75;

  disposables.push(plasterWallMat, wallCapMat, wallTrimMat);

  const sideGroups: Record<WallCutawaySide, THREE.Group> = {
    north: new THREE.Group(),
    south: new THREE.Group(),
    west: new THREE.Group(),
    east: new THREE.Group(),
    interior: new THREE.Group(),
  };

  for (const side of ['north', 'south', 'west', 'east', 'interior'] as const) {
    const g = sideGroups[side];
    group.add(g);
    if (side !== 'interior') {
      cutawayEntries.push({ side, pivot: g, currentFactor: 1.0 });
    }
  }
  // Attach North-wall mounted props (whiteboard, clock, painting) so if North wall cuts away, they stay coherent
  group.add(northWallAttachmentGroup);

  const classifyWallCell = (c: number, r: number): WallCutawaySide => {
    if (r === minWallRow) return 'north';
    if (r === maxWallRow) return 'south';
    if (c === minWallCol) return 'west';
    if (c === maxWallCol) return 'east';
    return 'interior';
  };

  // Merge horizontal runs along rows for north/south/interior, and individual/vertical segments cleanly
  const wallVisited = new Uint8Array(rows * cols);
  const wallH = DIORAMA_WALL_HEIGHT_TILES;
  const capH = 0.09;
  const baseH = 0.12;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      if (wallVisited[idx] || tiles[idx] !== TileType.WALL) continue;
      const side = classifyWallCell(c, r);

      let runW = 1;
      let runH = 1;
      if (side === 'north' || side === 'south') {
        while (
          c + runW < cols &&
          !wallVisited[r * cols + (c + runW)] &&
          tiles[r * cols + (c + runW)] === TileType.WALL &&
          classifyWallCell(c + runW, r) === side
        ) {
          runW++;
        }
      } else {
        while (
          r + runH < rows &&
          !wallVisited[(r + runH) * cols + c] &&
          tiles[(r + runH) * cols + c] === TileType.WALL &&
          classifyWallCell(c, r + runH) === side
        ) {
          runH++;
        }
      }

      for (let dr = 0; dr < runH; dr++) {
        for (let dc = 0; dc < runW; dc++) {
          wallVisited[(r + dr) * cols + (c + dc)] = 1;
        }
      }

      // Slightly slimmer interior/exterior wall thickness (0.88) looks refined & architectural
      const wX = runW > 1 ? runW : 0.88;
      const wZ = runH > 1 ? runH : 0.88;
      const cx = c + runW * 0.5;
      const cz = r + runH * 0.5;
      const segH = side === 'interior' && r >= rows * 0.5 ? wallH * 0.54 : wallH;

      const bodyGeo = new RoundedBoxGeometry(wX, segH - capH, wZ, 2, 0.045);
      const capGeo = new RoundedBoxGeometry(wX + 0.04, capH, wZ + 0.04, 2, 0.025);
      const trimGeo = new THREE.BoxGeometry(wX + 0.03, baseH, wZ + 0.03);
      disposables.push(bodyGeo, capGeo, trimGeo);

      const bodyMesh = new THREE.Mesh(bodyGeo, plasterWallMat);
      bodyMesh.position.set(cx, (segH - capH) * 0.5, cz);
      bodyMesh.castShadow = true;
      bodyMesh.receiveShadow = true;

      const capMesh = new THREE.Mesh(capGeo, wallCapMat);
      capMesh.position.set(cx, segH - capH * 0.5, cz);
      capMesh.castShadow = true;
      capMesh.receiveShadow = true;

      const trimMesh = new THREE.Mesh(trimGeo, wallTrimMat);
      trimMesh.position.set(cx, baseH * 0.5, cz);
      trimMesh.receiveShadow = true;

      const targetPivot = sideGroups[side];
      targetPivot.add(bodyMesh, capMesh, trimMesh);
    }
  }

  const minScaleY = DIORAMA_WALL_CUTAWAY_HEIGHT_TILES / DIORAMA_WALL_HEIGHT_TILES;

  const updateWallCutaway = (cameraAzimuthRad: number, dt: number): boolean => {
    const camDirX = Math.sin(cameraAzimuthRad);
    const camDirZ = Math.cos(cameraAzimuthRad);
    const speed = Math.min(1, dt * 10);
    let changed = false;

    for (const entry of cutawayEntries) {
      let facingCamera = false;
      if (entry.side === 'south') facingCamera = camDirZ > 0.25;
      else if (entry.side === 'north') facingCamera = camDirZ < -0.25;
      else if (entry.side === 'east') facingCamera = camDirX > 0.25;
      else if (entry.side === 'west') facingCamera = camDirX < -0.25;

      const target = facingCamera ? minScaleY : 1.0;
      const diff = target - entry.currentFactor;
      if (Math.abs(diff) > 0.002) {
        entry.currentFactor += diff * speed;
        entry.pivot.scale.y = entry.currentFactor;
        changed = true;
      } else if (entry.currentFactor !== target) {
        entry.currentFactor = target;
        entry.pivot.scale.y = target;
        changed = true;
      }

      if (entry.side === 'north') {
        northWallAttachmentGroup.visible = entry.currentFactor > 0.62;
      }
    }
    return changed;
  };

  // Initialize cutaway immediately for default camera azimuth (-0.58 rad -> South + West cutaway!)
  updateWallCutaway(-0.58, 1.0);

  return {
    group,
    lawnMaterial,
    northWallAttachmentGroup,
    updateWallCutaway,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

// ── 1:1 Volumetric Cozy 3D Furniture Builders (All 25 Catalog Types) ──────────

class FurnitureAssetPool {
  private geos: THREE.BufferGeometry[] = [];
  private mats: THREE.Material[] = [];
  private colorMats = new Map<string, THREE.MeshStandardMaterial>();

  trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geos.push(g);
    return g;
  }

  mat(hex: number, roughness = 0.68, metalness = 0.06): THREE.MeshStandardMaterial {
    const key = `${hex}:${roughness}:${metalness}`;
    const hit = this.colorMats.get(key);
    if (hit) return hit;
    const m = new THREE.MeshStandardMaterial({
      color: hex,
      roughness,
      metalness,
      stencilWrite: true,
      stencilRef: 0,
      stencilFunc: THREE.AlwaysStencilFunc,
      stencilZPass: THREE.ReplaceStencilOp,
    });
    this.colorMats.set(key, m);
    this.mats.push(m);
    return m;
  }

  trackMat<T extends THREE.Material>(m: T): T {
    this.mats.push(m);
    return m;
  }

  dispose(): void {
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
    this.geos.length = 0;
    this.mats.length = 0;
    this.colorMats.clear();
  }
}

function enableShadows(obj: THREE.Object3D, cast = true, receive = true): void {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
}

function buildDeskMesh(
  pool: FurnitureAssetPool,
  wTiles: number,
  hTiles: number,
  woodHex: number,
  isCeo: boolean,
): THREE.Group {
  const g = new THREE.Group();
  const topW = wTiles - 0.16;
  const topD = hTiles - 0.34;
  const topThick = 0.08;
  const topY = DIORAMA_DESK_TOP_HEIGHT_TILES;

  const topMat = pool.mat(isCeo ? DIORAMA_PALETTE.woodCeoTop : woodHex, 0.52, 0.05);
  const legMat = pool.mat(isCeo ? DIORAMA_PALETTE.goldBrass : DIORAMA_PALETTE.metalDark, 0.4, isCeo ? 0.55 : 0.35);

  const topGeo = pool.trackGeo(new RoundedBoxGeometry(topW, topThick, topD, 2, 0.03));
  const topMesh = new THREE.Mesh(topGeo, topMat);
  topMesh.position.set(0, topY - topThick * 0.5, 0);
  g.add(topMesh);

  // 4 slender corner legs -> completely hollow underneath for chairs & seated knees!
  const legH = topY - topThick;
  const legGeo = pool.trackGeo(new THREE.CylinderGeometry(0.045, 0.038, legH, 8));
  const lx = topW * 0.5 - 0.14;
  const lz = topD * 0.5 - 0.14;
  for (const [sx, sz] of [
    [-lx, -lz],
    [lx, -lz],
    [-lx, lz],
    [lx, lz],
  ] as const) {
    const leg = new THREE.Mesh(legGeo, legMat);
    leg.position.set(sx, legH * 0.5, sz);
    g.add(leg);
  }

  // Modesty front apron rail (high up so knees & chair slide cleanly under)
  const apronGeo = pool.trackGeo(new THREE.BoxGeometry(topW - 0.32, 0.18, 0.04));
  const apron = new THREE.Mesh(apronGeo, pool.mat(isCeo ? DIORAMA_PALETTE.woodCeo : DIORAMA_PALETTE.woodDark, 0.65));
  apron.position.set(0, topY - topThick - 0.09, -lz + 0.06);
  g.add(apron);

  // Desktop keyboard + mouse + sticky note facing seated side (+Z for DESK_FRONT)
  if (wTiles >= 2) {
    const kbGeo = pool.trackGeo(new RoundedBoxGeometry(0.54, 0.024, 0.2, 1, 0.01));
    const kb = new THREE.Mesh(kbGeo, pool.mat(DIORAMA_PALETTE.whitePaper, 0.5, 0.1));
    kb.position.set(-0.06, topY + 0.012, 0.32);
    g.add(kb);

    const mouseGeo = pool.trackGeo(new RoundedBoxGeometry(0.1, 0.022, 0.14, 1, 0.01));
    const mouse = new THREE.Mesh(mouseGeo, pool.mat(DIORAMA_PALETTE.whitePaper, 0.5, 0.1));
    mouse.position.set(0.34, topY + 0.011, 0.33);
    g.add(mouse);

    const noteGeo = pool.trackGeo(new THREE.BoxGeometry(0.18, 0.012, 0.18));
    const note = new THREE.Mesh(noteGeo, pool.mat(DIORAMA_PALETTE.creamNote, 0.8));
    note.position.set(-0.68, topY + 0.008, 0.22);
    note.rotation.y = 0.18;
    g.add(note);
  }

  if (isCeo) {
    // CEO Executive brass nameplate on the North/front executive edge
    const plateGeo = pool.trackGeo(new RoundedBoxGeometry(0.52, 0.1, 0.08, 1, 0.015));
    const plate = new THREE.Mesh(plateGeo, pool.mat(DIORAMA_PALETTE.goldBrass, 0.3, 0.7));
    plate.position.set(-0.65, topY + 0.05, -0.45);
    g.add(plate);
  }

  enableShadows(g, true, true);
  return g;
}

function buildPcMonitorMesh(
  pool: FurnitureAssetPool,
  seed: number,
  yaw: number,
): { group: THREE.Group; screenMaterial: THREE.MeshStandardMaterial } {
  const g = new THREE.Group();
  const bezelMat = pool.mat(DIORAMA_PALETTE.inkBezel, 0.42, 0.25);
  const standMat = pool.mat(DIORAMA_PALETTE.metalLight, 0.35, 0.55);

  const baseGeo = pool.trackGeo(new RoundedBoxGeometry(0.32, 0.024, 0.22, 1, 0.01));
  const base = new THREE.Mesh(baseGeo, standMat);
  base.position.set(0, 0.012, 0);
  g.add(base);

  const neckGeo = pool.trackGeo(new THREE.BoxGeometry(0.07, 0.24, 0.04));
  const neck = new THREE.Mesh(neckGeo, standMat);
  neck.position.set(0, 0.13, -0.04);
  neck.rotation.x = 0.12;
  g.add(neck);

  const panelW = 0.78;
  const panelH = 0.48;
  const panelGeo = pool.trackGeo(new RoundedBoxGeometry(panelW, panelH, 0.045, 2, 0.015));
  const panel = new THREE.Mesh(panelGeo, bezelMat);
  panel.position.set(0, 0.4, 0);
  g.add(panel);

  const codeTex = getLiveCodeScreenTexture(seed);
  const screenMaterial = pool.trackMat(
    new THREE.MeshStandardMaterial({
      map: codeTex,
      emissive: new THREE.Color(DIORAMA_PC_EMISSIVE_HEX),
      emissiveMap: codeTex,
      emissiveIntensity: 0.45,
      roughness: 0.28,
      metalness: 0.08,
    }),
  );

  const scrGeo = pool.trackGeo(new THREE.PlaneGeometry(panelW - 0.06, panelH - 0.06));
  const scr = new THREE.Mesh(scrGeo, screenMaterial);
  // Local +Z is the front of the monitor (facing seated staff at row+2 when yaw=0!)
  scr.position.set(0, 0.4, 0.026);
  g.add(scr);

  // Subtle glowing status pill on the back of the monitor (-Z)
  const logoGeo = pool.trackGeo(new THREE.CircleGeometry(0.038, 12));
  logoGeo.rotateY(Math.PI);
  const logo = new THREE.Mesh(
    logoGeo,
    pool.mat(DIORAMA_PC_EMISSIVE_HEX, 0.2, 0.3),
  );
  logo.position.set(0, 0.42, -0.026);
  g.add(logo);

  g.rotation.y = yaw;
  enableShadows(g, true, true);
  return { group: g, screenMaterial };
}

function buildChairMesh(
  pool: FurnitureAssetPool,
  cushionHex: number,
  wooden: boolean,
  yaw: number,
): THREE.Group {
  const g = new THREE.Group();
  const seatY = 0.44;

  if (wooden) {
    const woodMat = pool.mat(cushionHex, 0.65, 0.04);
    const seatGeo = pool.trackGeo(new RoundedBoxGeometry(0.58, 0.06, 0.56, 2, 0.02));
    const seat = new THREE.Mesh(seatGeo, woodMat);
    seat.position.set(0, seatY, 0);
    g.add(seat);

    const legGeo = pool.trackGeo(new THREE.CylinderGeometry(0.032, 0.026, seatY, 6));
    for (const [lx, lz] of [
      [-0.22, -0.22],
      [0.22, -0.22],
      [-0.22, 0.22],
      [0.22, 0.22],
    ] as const) {
      const leg = new THREE.Mesh(legGeo, woodMat);
      leg.position.set(lx, seatY * 0.5, lz);
      g.add(leg);
    }

    // Backrest on local -Z so local +Z is the open front!
    const backGeo = pool.trackGeo(new RoundedBoxGeometry(0.56, 0.46, 0.06, 2, 0.02));
    const back = new THREE.Mesh(backGeo, woodMat);
    back.position.set(0, seatY + 0.25, -0.24);
    g.add(back);
  } else {
    const fabricMat = pool.mat(cushionHex, 0.78, 0.02);
    const frameMat = pool.mat(DIORAMA_PALETTE.metalDark, 0.45, 0.35);

    // 5-star swivel caster base
    const stemGeo = pool.trackGeo(new THREE.CylinderGeometry(0.038, 0.038, seatY - 0.06, 8));
    const stem = new THREE.Mesh(stemGeo, frameMat);
    stem.position.set(0, (seatY - 0.06) * 0.5 + 0.04, 0);
    g.add(stem);

    const spokeGeo = pool.trackGeo(new THREE.BoxGeometry(0.045, 0.03, 0.56));
    for (let i = 0; i < 3; i++) {
      const sp = new THREE.Mesh(spokeGeo, frameMat);
      sp.position.set(0, 0.045, 0);
      sp.rotation.y = (i * Math.PI) / 3;
      g.add(sp);
    }

    const seatGeo = pool.trackGeo(new RoundedBoxGeometry(0.62, 0.09, 0.6, 2, 0.035));
    const seat = new THREE.Mesh(seatGeo, fabricMat);
    seat.position.set(0, seatY, 0.02);
    g.add(seat);

    // Ergonomic backrest on local -Z (so when yaw=Math.PI for CHAIR_BACK, backrest is on +Z facing South!)
    const backGeo = pool.trackGeo(new RoundedBoxGeometry(0.58, 0.52, 0.09, 2, 0.035));
    const back = new THREE.Mesh(backGeo, fabricMat);
    back.position.set(0, seatY + 0.29, -0.25);
    back.rotation.x = -0.08;
    g.add(back);

    const armGeo = pool.trackGeo(new RoundedBoxGeometry(0.06, 0.04, 0.38, 1, 0.015));
    for (const sx of [-0.31, 0.31] as const) {
      const arm = new THREE.Mesh(armGeo, frameMat);
      arm.position.set(sx, seatY + 0.19, -0.02);
      g.add(arm);
    }
  }

  g.rotation.y = yaw;
  enableShadows(g, true, true);
  return g;
}

function buildBookshelfMesh(
  pool: FurnitureAssetPool,
  wTiles: number,
  tallDouble: boolean,
  woodHex: number,
): THREE.Group {
  const g = new THREE.Group();
  const w = wTiles - 0.12;
  const h = tallDouble ? 1.78 : 1.18;
  const d = 0.44;
  const woodMat = pool.mat(woodHex, 0.62, 0.04);
  const darkBackMat = pool.mat(DIORAMA_PALETTE.woodDark, 0.8, 0.02);

  // Back panel + 2 side panels
  const back = new THREE.Mesh(pool.trackGeo(new THREE.BoxGeometry(w, h, 0.05)), darkBackMat);
  back.position.set(0, h * 0.5, -d * 0.5 + 0.025);
  g.add(back);

  const sideGeo = pool.trackGeo(new RoundedBoxGeometry(0.07, h, d, 1, 0.015));
  for (const sx of [-w * 0.5 + 0.035, w * 0.5 - 0.035] as const) {
    const side = new THREE.Mesh(sideGeo, woodMat);
    side.position.set(sx, h * 0.5, 0);
    g.add(side);
  }

  const shelfCount = tallDouble ? 4 : 3;
  const shelfGeo = pool.trackGeo(new RoundedBoxGeometry(w, 0.055, d, 1, 0.012));
  const spineColors = DIORAMA_PALETTE.bookSpinePalette;

  for (let s = 0; s <= shelfCount; s++) {
    const sy = 0.04 + (s / shelfCount) * (h - 0.08);
    const sh = new THREE.Mesh(shelfGeo, woodMat);
    sh.position.set(0, sy, 0);
    g.add(sh);

    if (s < shelfCount) {
      const bayH = (h - 0.08) / shelfCount - 0.06;
      let cursorX = -w * 0.5 + 0.12;
      let bIdx = s * 5;
      while (cursorX < w * 0.5 - 0.18) {
        const bw = 0.065 + ((bIdx * 17) % 3) * 0.022;
        const bh = bayH * (0.72 + ((bIdx * 13) % 4) * 0.06);
        const colHex = spineColors[bIdx % spineColors.length]!;
        const bookGeo = pool.trackGeo(new RoundedBoxGeometry(bw, bh, d - 0.12, 1, 0.01));
        const book = new THREE.Mesh(bookGeo, pool.mat(colHex, 0.55, 0.04));
        book.position.set(cursorX + bw * 0.5, sy + 0.028 + bh * 0.5, 0.02);
        g.add(book);
        cursorX += bw + (((bIdx + 1) % 4 === 0) ? 0.08 : 0.012);
        bIdx++;
      }
    }
  }

  enableShadows(g, true, true);
  return g;
}

function buildSofaMesh(
  pool: FurnitureAssetPool,
  fabricHex: number,
  yaw: number,
): THREE.Group {
  const g = new THREE.Group();
  const fabMat = pool.mat(fabricHex, 0.82, 0.02);
  const legMat = pool.mat(DIORAMA_PALETTE.woodDark, 0.65);

  const baseGeo = pool.trackGeo(new RoundedBoxGeometry(1.76, 0.24, 0.82, 2, 0.05));
  const base = new THREE.Mesh(baseGeo, fabMat);
  base.position.set(0, 0.2, 0);
  g.add(base);

  // Two plush seat cushions
  const cushGeo = pool.trackGeo(new RoundedBoxGeometry(0.74, 0.14, 0.64, 2, 0.04));
  for (const cx of [-0.39, 0.39] as const) {
    const c = new THREE.Mesh(cushGeo, fabMat);
    c.position.set(cx, 0.37, 0.05);
    g.add(c);
  }

  // Backrest on -Z (faces +Z when yaw=0 for SOFA_FRONT!)
  const backGeo = pool.trackGeo(new RoundedBoxGeometry(1.76, 0.52, 0.22, 2, 0.06));
  const back = new THREE.Mesh(backGeo, fabMat);
  back.position.set(0, 0.54, -0.3);
  g.add(back);

  // Rolled armrests
  const armGeo = pool.trackGeo(new RoundedBoxGeometry(0.2, 0.36, 0.82, 2, 0.06));
  for (const ax of [-0.82, 0.82] as const) {
    const arm = new THREE.Mesh(armGeo, fabMat);
    arm.position.set(ax, 0.42, 0);
    g.add(arm);
  }

  const footGeo = pool.trackGeo(new THREE.CylinderGeometry(0.04, 0.03, 0.1, 6));
  for (const [fx, fz] of [
    [-0.76, -0.3],
    [0.76, -0.3],
    [-0.76, 0.3],
    [0.76, 0.3],
  ] as const) {
    const ft = new THREE.Mesh(footGeo, legMat);
    ft.position.set(fx, 0.05, fz);
    g.add(ft);
  }

  g.rotation.y = yaw;
  enableShadows(g, true, true);
  return g;
}

function buildTableMesh(
  pool: FurnitureAssetPool,
  wTiles: number,
  hTiles: number,
  heightY: number,
  woodHex: number,
  isConference: boolean,
  isCoffeeTable: boolean,
): THREE.Group {
  const g = new THREE.Group();
  const topW = wTiles - 0.24;
  const topD = hTiles - 0.24;
  const thick = 0.075;
  const woodMat = pool.mat(woodHex, 0.54, 0.05);
  const legMat = pool.mat(DIORAMA_PALETTE.metalDark, 0.45, 0.35);

  const topGeo = pool.trackGeo(new RoundedBoxGeometry(topW, thick, topD, 3, 0.04));
  const top = new THREE.Mesh(topGeo, woodMat);
  top.position.set(0, heightY - thick * 0.5, 0);
  g.add(top);

  const legH = heightY - thick;
  const legGeo = pool.trackGeo(new THREE.CylinderGeometry(0.05, 0.04, legH, 8));
  const lx = topW * 0.5 - 0.18;
  const lz = topD * 0.5 - 0.18;
  for (const [sx, sz] of [
    [-lx, -lz],
    [lx, -lz],
    [-lx, lz],
    [lx, lz],
  ] as const) {
    const leg = new THREE.Mesh(legGeo, legMat);
    leg.position.set(sx, legH * 0.5, sz);
    g.add(leg);
  }

  if (isConference) {
    // Center aluminum cable inlay + meeting documents
    const inlay = new THREE.Mesh(
      pool.trackGeo(new RoundedBoxGeometry(0.28, 0.012, topD * 0.62, 1, 0.005)),
      pool.mat(DIORAMA_PALETTE.metalMid, 0.35, 0.5),
    );
    inlay.position.set(0, heightY + 0.006, 0);
    g.add(inlay);

    for (const [dx, dz, rot] of [
      [-0.65, -0.7, 0.12],
      [0.68, 0.55, -0.15],
    ] as const) {
      const doc = new THREE.Mesh(
        pool.trackGeo(new THREE.BoxGeometry(0.32, 0.015, 0.42)),
        pool.mat(DIORAMA_PALETTE.whitePaper, 0.75),
      );
      doc.position.set(dx, heightY + 0.009, dz);
      doc.rotation.y = rot;
      g.add(doc);
    }
  } else if (isCoffeeTable) {
    const shelf = new THREE.Mesh(
      pool.trackGeo(new RoundedBoxGeometry(topW - 0.22, 0.04, topD - 0.22, 1, 0.015)),
      pool.mat(DIORAMA_PALETTE.woodDark, 0.7),
    );
    shelf.position.set(0, 0.14, 0);
    g.add(shelf);
  }

  enableShadows(g, true, true);
  return g;
}

function buildPlantMesh(
  pool: FurnitureAssetPool,
  variant: 'bushy' | 'tall' | 'large' | 'cactus' | 'pot' | 'hanging',
): THREE.Group {
  const g = new THREE.Group();
  const potMat = pool.mat(DIORAMA_PALETTE.terracottaPot, 0.76, 0.02);
  const soilMat = pool.mat(DIORAMA_PALETTE.soilDark, 0.95);
  const l1 = pool.mat(DIORAMA_PALETTE.leafBright, 0.72);
  const l2 = pool.mat(DIORAMA_PALETTE.leafMid, 0.76);
  const l3 = pool.mat(DIORAMA_PALETTE.leafDeep, 0.8);

  if (variant === 'hanging') {
    const bowl = new THREE.Mesh(pool.trackGeo(new THREE.CylinderGeometry(0.24, 0.15, 0.22, 10)), potMat);
    bowl.position.set(0, 1.15, 0.16);
    g.add(bowl);
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2;
      const vine = new THREE.Mesh(pool.trackGeo(new THREE.DodecahedronGeometry(0.14, 0)), i % 2 === 0 ? l1 : l2);
      vine.position.set(Math.cos(ang) * 0.18, 1.02 - (i % 2) * 0.14, 0.16 + Math.sin(ang) * 0.14);
      g.add(vine);
    }
    enableShadows(g, false, true);
    return g;
  }

  const isLarge = variant === 'large';
  const potR = isLarge ? 0.38 : 0.24;
  const potH = isLarge ? 0.46 : 0.32;

  const pot = new THREE.Mesh(pool.trackGeo(new THREE.CylinderGeometry(potR, potR * 0.76, potH, 12)), potMat);
  pot.position.y = potH * 0.5;
  g.add(pot);

  const rim = new THREE.Mesh(
    pool.trackGeo(new THREE.CylinderGeometry(potR + 0.03, potR + 0.02, 0.055, 12)),
    potMat,
  );
  rim.position.y = potH - 0.02;
  g.add(rim);

  const soil = new THREE.Mesh(pool.trackGeo(new THREE.CylinderGeometry(potR - 0.02, potR - 0.02, 0.03, 10)), soilMat);
  soil.position.y = potH - 0.01;
  g.add(soil);

  if (variant === 'pot') {
    enableShadows(g, true, true);
    return g;
  }

  if (variant === 'cactus') {
    const body = new THREE.Mesh(pool.trackGeo(new THREE.CapsuleGeometry(0.12, 0.48, 6, 10)), l2);
    body.position.set(0, potH + 0.28, 0);
    g.add(body);
    const armL = new THREE.Mesh(pool.trackGeo(new THREE.CapsuleGeometry(0.065, 0.2, 4, 8)), l1);
    armL.position.set(-0.16, potH + 0.34, 0);
    armL.rotation.z = 0.45;
    g.add(armL);
    const armR = new THREE.Mesh(pool.trackGeo(new THREE.CapsuleGeometry(0.06, 0.16, 4, 8)), l1);
    armR.position.set(0.15, potH + 0.26, 0);
    armR.rotation.z = -0.45;
    g.add(armR);
  } else if (variant === 'large') {
    const stem = new THREE.Mesh(
      pool.trackGeo(new THREE.CylinderGeometry(0.045, 0.065, 0.85, 7)),
      pool.mat(DIORAMA_PALETTE.treeTrunk, 0.88),
    );
    stem.position.y = potH + 0.4;
    g.add(stem);

    const puffs: ReadonlyArray<[number, number, number, number, THREE.MeshStandardMaterial]> = [
      [0, potH + 0.92, 0, 0.38, l1],
      [-0.26, potH + 0.72, 0.14, 0.28, l2],
      [0.28, potH + 0.76, -0.1, 0.3, l3],
      [0.12, potH + 1.12, 0.1, 0.25, l1],
    ];
    for (const [px, py, pz, rad, m] of puffs) {
      const pf = new THREE.Mesh(pool.trackGeo(new THREE.DodecahedronGeometry(rad, 1)), m);
      pf.position.set(px, py, pz);
      g.add(pf);
    }
  } else {
    const hScale = variant === 'tall' ? 1.22 : 1.0;
    const puffs: ReadonlyArray<[number, number, number, number, THREE.MeshStandardMaterial]> = [
      [0, potH + 0.28 * hScale, 0, 0.24, l1],
      [-0.14, potH + 0.2 * hScale, 0.1, 0.18, l2],
      [0.15, potH + 0.22 * hScale, -0.08, 0.19, l3],
      [0, potH + 0.44 * hScale, 0.02, 0.17, l1],
    ];
    for (const [px, py, pz, rad, m] of puffs) {
      const pf = new THREE.Mesh(pool.trackGeo(new THREE.DodecahedronGeometry(rad, 1)), m);
      pf.position.set(px, py, pz);
      g.add(pf);
    }
  }

  enableShadows(g, true, true);
  return g;
}

function findWallRowForItem(layout: OfficeLayout, col: number, row: number, footprintH: number): number {
  for (let dr = footprintH - 1; dr >= 0; dr--) {
    const rr = row + dr;
    if (rr >= 0 && rr < layout.rows && layout.tiles[rr * layout.cols + col] === TileType.WALL) {
      return rr;
    }
  }
  if (row === 0 && layout.rows > 1 && layout.tiles[1 * layout.cols + col] === TileType.WALL) {
    return 1;
  }
  return row + footprintH - 1;
}

function findSurfaceHeightUnder(
  placed: PlacedFurniture[],
  selfUid: string,
  col: number,
  row: number,
): number {
  for (const other of placed) {
    if (other.uid === selfUid) continue;
    const e = getCatalogEntry(other.type);
    if (!e || e.canPlaceOnSurfaces || e.canPlaceOnWalls) continue;
    if (
      col >= other.col &&
      col < other.col + e.footprintW &&
      row >= other.row &&
      row < other.row + e.footprintH
    ) {
      if (other.type === 'COFFEE_TABLE') return 0.44;
      if (other.type.startsWith('SMALL_TABLE')) return 0.68;
      if (e.isDesk || other.type === 'TABLE_FRONT') return DIORAMA_DESK_TOP_HEIGHT_TILES;
    }
  }
  return DIORAMA_DESK_TOP_HEIGHT_TILES;
}

/**
 * Rebuilds all placed furniture in the 2D layout as rich, 1:1 2D-matched Cozy 3D Diorama models.
 */
export function populateVolumetricFurniture(
  layout: OfficeLayout,
  furnitureRoot: THREE.Group,
  northWallGroup: THREE.Group,
  pickableGroup: THREE.Group,
  layerPickable: number,
  getStationTabForUid: (uid: string) => string | null,
  voxelCache: VoxelGeometryCache,
  poolRef: { current: FurnitureAssetPool | null },
): BuiltFurnitureResult {
  while (furnitureRoot.children.length > 0) {
    furnitureRoot.remove(furnitureRoot.children[0]!);
  }
  while (northWallGroup.children.length > 0) {
    northWallGroup.remove(northWallGroup.children[0]!);
  }
  for (let i = pickableGroup.children.length - 1; i >= 0; i--) {
    const obj = pickableGroup.children[i]!;
    if (obj.userData.pickKind === 'station') {
      pickableGroup.remove(obj);
    }
  }

  poolRef.current?.dispose();
  const pool = new FurnitureAssetPool();
  poolRef.current = pool;

  const stationProxyGeo = pool.trackGeo(new THREE.BoxGeometry(2.6, 1.65, 1.95));
  const invisiblePickMat = pool.trackMat(new THREE.MeshBasicMaterial({ visible: false }));

  const pcScreens: PcScreenBinding[] = [];
  const deskLightPositions: Array<[number, number, number]> = [];
  let ceoBeaconPos: [number, number, number] | null = null;
  let memoryStripPos: [number, number, number] | null = null;

  // Determine North wall row so North-wall items attach cleanly to northWallGroup
  let minWallRow = layout.rows;
  for (let r = 0; r < layout.rows; r++) {
    for (let c = 0; c < layout.cols; c++) {
      if (layout.tiles[r * layout.cols + c] === TileType.WALL && r < minWallRow) {
        minWallRow = r;
      }
    }
  }

  let pcSeed = 0;
  for (const item of layout.furniture) {
    const entry = getCatalogEntry(item.type);
    if (!entry) continue;

    let colorizedSprite = entry.sprite;
    if (item.color) {
      const { h, s, b: bv, c: cv } = item.color;
      colorizedSprite = getColorizedSprite(
        `d3d-${item.type}-${h}-${s}-${bv}-${cv}-${item.color.colorize ? 1 : 0}`,
        entry.sprite,
        item.color,
      );
    }

    const isLeftMirror = Boolean(entry.mirrorSide && item.type.endsWith(':left'));
    const orient = entry.orientation ?? getOrientationInGroup(item.type);
    const yaw = orientationToYaw(orient, isLeftMirror);

    const centerX = item.col + entry.footprintW * 0.5;
    let centerZ = item.row + entry.footprintH * 0.5;
    let node: THREE.Object3D;
    let attachToNorthWall = false;

    const baseId = item.type.replace(/:left$/, '');

    if (baseId.startsWith('DESK_')) {
      const isCeo = item.uid === 'station-ceo-desk';
      const woodHex = item.color
        ? sampleFurnitureTintHex(colorizedSprite, DIORAMA_PALETTE.woodWarm)
        : DIORAMA_PALETTE.woodWarm;
      node = buildDeskMesh(pool, entry.footprintW, entry.footprintH, woodHex, isCeo);
      node.position.set(centerX, 0, centerZ);
      deskLightPositions.push([centerX, 1.88, centerZ]);
      if (isCeo) {
        ceoBeaconPos = [centerX, 1.52, centerZ];
      }
    } else if (baseId.startsWith('PC_')) {
      const surfaceY = findSurfaceHeightUnder(layout.furniture, item.uid, item.col, item.row);
      const { group: pcGrp, screenMaterial } = buildPcMonitorMesh(pool, pcSeed++, yaw);
      // Place monitor cleanly on the back half of the desk tile
      const pcZ =
        orient === 'back' ? item.row + entry.footprintH - 0.55 : item.row + 0.55;
      pcGrp.position.set(centerX, surfaceY, pcZ);
      centerZ = pcZ;
      node = pcGrp;
      pcScreens.push({ uid: item.uid, screenMaterial });
    } else if (baseId.startsWith('CUSHIONED_CHAIR_')) {
      const fallbackChairHex = 0x4b5563;
      const cushHex = item.color
        ? sampleFurnitureTintHex(colorizedSprite, fallbackChairHex)
        : sampleFurnitureTintHex(colorizedSprite, fallbackChairHex);
      node = buildChairMesh(pool, cushHex, false, yaw);
      node.position.set(centerX, 0, centerZ);
    } else if (baseId.startsWith('WOODEN_CHAIR_')) {
      const woodHex = sampleFurnitureTintHex(colorizedSprite, DIORAMA_PALETTE.woodWarm);
      node = buildChairMesh(pool, woodHex, true, yaw);
      // Wooden chair has footprintH=2 with backgroundTiles=1; seat is on bottom row
      const seatZ = item.row + entry.footprintH - 0.5;
      centerZ = seatZ;
      node.position.set(centerX, 0, seatZ);
    } else if (baseId === 'BOOKSHELF' || baseId === 'DOUBLE_BOOKSHELF') {
      const woodHex = sampleFurnitureTintHex(colorizedSprite, DIORAMA_PALETTE.woodDark);
      node = buildBookshelfMesh(pool, entry.footprintW, baseId === 'DOUBLE_BOOKSHELF', woodHex);
      const wallR = findWallRowForItem(layout, item.col, item.row, entry.footprintH);
      if (item.row <= minWallRow && wallR === minWallRow) {
        centerZ = wallR + 1.0 + 0.24;
      }
      node.position.set(centerX, 0, centerZ);
      if (item.uid === 'station-memory-cabinet') {
        memoryStripPos = [centerX, 1.84, centerZ + 0.2];
      }
    } else if (baseId.startsWith('SOFA_')) {
      const sofaHex = sampleFurnitureTintHex(colorizedSprite, 0xb85252);
      node = buildSofaMesh(pool, sofaHex, yaw);
      node.position.set(centerX, 0, centerZ);
    } else if (baseId === 'CUSHIONED_BENCH' || baseId === 'WOODEN_BENCH') {
      const benchHex = sampleFurnitureTintHex(colorizedSprite, DIORAMA_PALETTE.woodWarm);
      const bGrp = new THREE.Group();
      const seat = new THREE.Mesh(
        pool.trackGeo(new RoundedBoxGeometry(0.84, 0.1, 0.52, 2, 0.03)),
        pool.mat(benchHex, 0.72),
      );
      seat.position.y = 0.42;
      bGrp.add(seat);
      const legGeo = pool.trackGeo(new THREE.CylinderGeometry(0.035, 0.03, 0.4, 6));
      for (const [lx, lz] of [
        [-0.34, -0.18],
        [0.34, -0.18],
        [-0.34, 0.18],
        [0.34, 0.18],
      ] as const) {
        const leg = new THREE.Mesh(legGeo, pool.mat(DIORAMA_PALETTE.woodDark, 0.7));
        leg.position.set(lx, 0.2, lz);
        bGrp.add(leg);
      }
      enableShadows(bGrp, true, true);
      bGrp.position.set(centerX, 0, centerZ);
      node = bGrp;
    } else if (baseId === 'TABLE_FRONT') {
      const woodHex = sampleFurnitureTintHex(colorizedSprite, DIORAMA_PALETTE.woodWarm);
      node = buildTableMesh(pool, entry.footprintW, entry.footprintH, DIORAMA_DESK_TOP_HEIGHT_TILES, woodHex, true, false);
      node.position.set(centerX, 0, centerZ);
    } else if (baseId === 'COFFEE_TABLE') {
      const woodHex = sampleFurnitureTintHex(colorizedSprite, DIORAMA_PALETTE.woodWarm);
      node = buildTableMesh(pool, entry.footprintW, entry.footprintH, 0.44, woodHex, false, true);
      node.position.set(centerX, 0, centerZ);
    } else if (baseId.startsWith('SMALL_TABLE_')) {
      const woodHex = sampleFurnitureTintHex(colorizedSprite, DIORAMA_PALETTE.woodWarm);
      node = buildTableMesh(pool, entry.footprintW, entry.footprintH, 0.68, woodHex, false, false);
      node.position.set(centerX, 0, centerZ);
    } else if (baseId === 'WHITEBOARD') {
      const wallR = findWallRowForItem(layout, item.col, item.row, entry.footprintH);
      const mountZ = wallR + 0.96;
      const wbGrp = new THREE.Group();
      const frame = new THREE.Mesh(
        pool.trackGeo(new RoundedBoxGeometry(1.82, 1.05, 0.06, 1, 0.015)),
        pool.mat(DIORAMA_PALETTE.metalLight, 0.4, 0.5),
      );
      frame.position.set(0, 1.18, 0);
      wbGrp.add(frame);

      const face = new THREE.Mesh(
        pool.trackGeo(new THREE.PlaneGeometry(1.7, 0.93)),
        pool.trackMat(
          new THREE.MeshStandardMaterial({
            map: getWhiteboardTexture(),
            roughness: 0.32,
            metalness: 0.02,
          }),
        ),
      );
      face.position.set(0, 1.18, 0.035);
      wbGrp.add(face);

      const tray = new THREE.Mesh(
        pool.trackGeo(new THREE.BoxGeometry(1.2, 0.035, 0.1)),
        pool.mat(DIORAMA_PALETTE.metalMid, 0.4, 0.5),
      );
      tray.position.set(0, 0.66, 0.05);
      wbGrp.add(tray);

      wbGrp.position.set(centerX, 0, mountZ);
      centerZ = mountZ;
      attachToNorthWall = wallR === minWallRow;
      node = wbGrp;
    } else if (baseId === 'CLOCK') {
      const wallR = findWallRowForItem(layout, item.col, item.row, entry.footprintH);
      const mountZ = wallR + 0.96;
      const clkGrp = new THREE.Group();
      const rim = new THREE.Mesh(
        pool.trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.06, 20)),
        pool.mat(DIORAMA_PALETTE.metalDark, 0.45, 0.3),
      );
      rim.rotation.x = Math.PI / 2;
      rim.position.set(0, 1.38, 0);
      clkGrp.add(rim);

      const dial = new THREE.Mesh(
        pool.trackGeo(new THREE.CircleGeometry(0.27, 20)),
        pool.trackMat(
          new THREE.MeshStandardMaterial({
            map: getClockFaceTexture(),
            roughness: 0.35,
          }),
        ),
      );
      dial.position.set(0, 1.38, 0.034);
      clkGrp.add(dial);

      clkGrp.position.set(centerX, 0, mountZ);
      centerZ = mountZ;
      attachToNorthWall = wallR === minWallRow;
      node = clkGrp;
    } else if (
      baseId === 'LARGE_PAINTING' ||
      baseId === 'SMALL_PAINTING' ||
      baseId === 'SMALL_PAINTING_2'
    ) {
      const wallR = findWallRowForItem(layout, item.col, item.row, entry.footprintH);
      const mountZ = wallR + 0.96;
      const isLarge = baseId === 'LARGE_PAINTING';
      const pw = isLarge ? 1.65 : 0.82;
      const ph = isLarge ? 1.02 : 0.78;
      const pGrp = new THREE.Group();

      const frame = new THREE.Mesh(
        pool.trackGeo(new RoundedBoxGeometry(pw, ph, 0.065, 1, 0.015)),
        pool.mat(DIORAMA_PALETTE.woodDark, 0.58, 0.08),
      );
      frame.position.set(0, 1.24, 0);
      pGrp.add(frame);

      const art = new THREE.Mesh(
        pool.trackGeo(new THREE.PlaneGeometry(pw - 0.14, ph - 0.14)),
        pool.trackMat(
          new THREE.MeshStandardMaterial({
            map: getSpriteDataTexture(colorizedSprite),
            alphaTest: 0.1,
            roughness: 0.48,
          }),
        ),
      );
      art.position.set(0, 1.24, 0.036);
      pGrp.add(art);

      pGrp.position.set(centerX, 0, mountZ);
      centerZ = mountZ;
      attachToNorthWall = wallR === minWallRow;
      node = pGrp;
    } else if (baseId === 'PLANT') {
      node = buildPlantMesh(pool, 'bushy');
      node.position.set(centerX, 0, item.row + entry.footprintH - 0.5);
    } else if (baseId === 'PLANT_2') {
      node = buildPlantMesh(pool, 'tall');
      node.position.set(centerX, 0, item.row + entry.footprintH - 0.5);
    } else if (baseId === 'LARGE_PLANT') {
      node = buildPlantMesh(pool, 'large');
      node.position.set(centerX, 0, item.row + entry.footprintH - 0.8);
    } else if (baseId === 'CACTUS') {
      node = buildPlantMesh(pool, 'cactus');
      node.position.set(centerX, 0, item.row + entry.footprintH - 0.5);
    } else if (baseId === 'POT') {
      node = buildPlantMesh(pool, 'pot');
      node.position.set(centerX, 0, centerZ);
    } else if (baseId === 'HANGING_PLANT') {
      const wallR = findWallRowForItem(layout, item.col, item.row, entry.footprintH);
      node = buildPlantMesh(pool, 'hanging');
      node.position.set(centerX, 0, wallR + 0.96);
      attachToNorthWall = wallR === minWallRow;
    } else if (baseId === 'COFFEE') {
      const surfaceY = findSurfaceHeightUnder(layout.furniture, item.uid, item.col, item.row);
      const mugGrp = new THREE.Group();
      const saucer = new THREE.Mesh(
        pool.trackGeo(new THREE.CylinderGeometry(0.14, 0.11, 0.022, 12)),
        pool.mat(DIORAMA_PALETTE.ceramicWhite, 0.35, 0.05),
      );
      saucer.position.y = 0.011;
      mugGrp.add(saucer);

      const cup = new THREE.Mesh(
        pool.trackGeo(new THREE.CylinderGeometry(0.085, 0.072, 0.16, 12)),
        pool.mat(DIORAMA_PALETTE.ceramicWhite, 0.3, 0.05),
      );
      cup.position.y = 0.095;
      mugGrp.add(cup);

      const brew = new THREE.Mesh(
        pool.trackGeo(new THREE.CircleGeometry(0.074, 12)),
        pool.mat(DIORAMA_PALETTE.espressoDark, 0.25),
      );
      brew.rotation.x = -Math.PI / 2;
      brew.position.y = 0.176;
      mugGrp.add(brew);

      enableShadows(mugGrp, true, true);
      mugGrp.position.set(centerX, surfaceY, centerZ);
      node = mugGrp;
    } else if (baseId === 'BIN') {
      const binGrp = new THREE.Group();
      const body = new THREE.Mesh(
        pool.trackGeo(new THREE.CylinderGeometry(0.22, 0.16, 0.42, 12)),
        pool.mat(DIORAMA_PALETTE.metalMid, 0.5, 0.4),
      );
      body.position.y = 0.21;
      binGrp.add(body);

      const rim = new THREE.Mesh(
        pool.trackGeo(new THREE.TorusGeometry(0.22, 0.022, 6, 14)),
        pool.mat(DIORAMA_PALETTE.metalDark, 0.4, 0.5),
      );
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.42;
      binGrp.add(rim);

      enableShadows(binGrp, true, true);
      binGrp.position.set(centerX, 0, centerZ);
      node = binGrp;
    } else {
      // GazPrash 2D EDT + 0fps Vertex AO sculpture fallback for custom user assets!
      const edtGeo = voxelCache.getEdt(colorizedSprite, entry.canPlaceOnWalls ? 1 : 3);
      const fallbackMat = pool.trackMat(
        new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.72,
          metalness: 0.05,
        }),
      );
      const m = new THREE.Mesh(edtGeo, fallbackMat);
      const y0 = entry.canPlaceOnSurfaces
        ? findSurfaceHeightUnder(layout.furniture, item.uid, item.col, item.row)
        : entry.canPlaceOnWalls
          ? 0.65
          : 0;
      m.position.set(centerX, y0, centerZ);
      m.castShadow = !entry.canPlaceOnWalls;
      m.receiveShadow = true;
      node = m;
    }

    if (node) {
      if (attachToNorthWall) {
        northWallGroup.add(node);
      } else {
        furnitureRoot.add(node);
      }
    }

    const stationTab = getStationTabForUid(item.uid);
    if (stationTab) {
      const sPick = new THREE.Mesh(stationProxyGeo, invisiblePickMat);
      sPick.position.set(centerX, 0.85, centerZ);
      sPick.layers.set(layerPickable);
      sPick.userData = { pickKind: 'station', stationTab, uid: item.uid };
      pickableGroup.add(sPick);
    }
  }

  return {
    pcScreens,
    deskLightPositions,
    ceoBeaconPos,
    memoryStripPos,
  };
}

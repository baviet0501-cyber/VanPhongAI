import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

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
import { CozyClayMaterialKit } from './cozyClayMaterials.js';
import {
  getClockFaceTexture,
  getContactShadowTexture,
  getFloorZoneTextureSet,
  getLawnGrassTextureSet,
  getLiveCodeScreenTexture,
  getPlasterWallTextureSet,
  getSpriteDataTexture,
  getWhiteboardTexture,
  getWoodGrainTextureSet,
} from './dioramaTextures.js';
import {
  type GardenAccentVariant,
  instantiateGardenAccentGlb,
  instantiateIndoorPlantGlb,
  instantiateOutdoorTreeGlb,
  type OutdoorTreeVariant,
} from './plantAssetRegistry.js';
import type { VoxelGeometryCache } from './voxelMesher.js';
import {
  type DeskErgonomics,
  ERGONOMIC_3D,
  findDeskErgonomicsForPlacedItem,
  resolveMonitorYawForPlacedItem,
  type WorkstationErgonomicsMap,
} from './workstationErgonomics.js';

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
  windowGlowMaterials: THREE.MeshStandardMaterial[];
  updateWallCutaway: (cameraAzimuthRad: number, dt: number) => boolean;
  updateAmbient: (timeSec: number) => void;
  dispose: () => void;
}

export interface PcScreenBinding {
  uid: string;
  screenMaterial: THREE.MeshStandardMaterial;
}

export interface BuiltFurnitureResult {
  pcScreens: PcScreenBinding[];
  deskLampMaterials: THREE.MeshStandardMaterial[];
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

/**
 * Matches 2D `SEAT_FACING_FOR_ITEM` in `workstations.ts`:
 * - `front` -> screen faces South (+Z, yaw = 0) for UP-facing South chair
 * - `back` -> screen faces North (-Z, yaw = PI) for DOWN-facing North chair
 * - `side`/`right` -> screen faces West (-X, yaw = -PI/2) for RIGHT-facing West chair
 * - `left` / `:left` -> screen faces East (+X, yaw = +PI/2) for LEFT-facing East chair
 */
function pcOrientationToYaw(orient: string | undefined, isLeftMirror: boolean): number {
  if (isLeftMirror || orient === 'left') return Math.PI / 2;
  switch (orient) {
    case 'back':
      return Math.PI;
    case 'right':
    case 'side':
      return -Math.PI / 2;
    case 'front':
    default:
      return 0;
  }
}

function ensureFloat32Attr(
  geo: THREE.BufferGeometry,
  name: string,
  expectedItemSize: number,
): void {
  const attr = geo.getAttribute(name);
  if (!attr) return;
  const isCleanFloat32 =
    !(attr as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute &&
    attr.array instanceof Float32Array &&
    !attr.normalized &&
    attr.itemSize === expectedItemSize;
  if (isCleanFloat32) return;

  const count = attr.count;
  const out = new Float32Array(count * expectedItemSize);
  for (let i = 0; i < count; i++) {
    out[i * expectedItemSize] = attr.getX(i);
    if (expectedItemSize >= 2) out[i * expectedItemSize + 1] = attr.getY(i);
    if (expectedItemSize >= 3) out[i * expectedItemSize + 2] = attr.getZ(i);
  }
  geo.setAttribute(name, new THREE.Float32BufferAttribute(out, expectedItemSize));
}

/**
 * Batches static non-animated meshes inside `rootGroup` by `(material, shadow, renderOrder, layer)`
 * into single merged `BufferGeometry` draw calls while respecting `keepSubtreeSeparate` and `keepDynamic`.
 */
export function batchStaticMeshesInGroup(
  rootGroup: THREE.Group,
  disposables: Array<{ dispose: () => void }>,
): number {
  rootGroup.updateMatrixWorld(true);
  const invRoot = rootGroup.matrixWorld.clone().invert();

  const buckets = new Map<string, THREE.Mesh[]>();
  const stack: THREE.Object3D[] = [...rootGroup.children];

  while (stack.length > 0) {
    const obj = stack.pop()!;
    if (!obj.visible) continue;
    if (obj.userData?.keepSubtreeSeparate) continue;

    const mesh = obj as THREE.Mesh;
    if (
      mesh.isMesh &&
      !(mesh as unknown as THREE.SkinnedMesh).isSkinnedMesh &&
      !Array.isArray(mesh.material) &&
      mesh.material &&
      !mesh.userData?.keepDynamic &&
      !mesh.material.userData?.hasVertexSway
    ) {
      const mat = mesh.material;
      const key = `${mat.uuid}|${mesh.castShadow ? 1 : 0}|${mesh.receiveShadow ? 1 : 0}|${mesh.renderOrder}|${mesh.layers.mask}`;
      let list = buckets.get(key);
      if (!list) {
        list = [];
        buckets.set(key, list);
      }
      list.push(mesh);
    }

    for (let i = obj.children.length - 1; i >= 0; i--) {
      stack.push(obj.children[i]!);
    }
  }

  let mergedBucketCount = 0;
  const localMat = new THREE.Matrix4();

  for (const meshes of buckets.values()) {
    if (meshes.length < 2) {
      const single = meshes[0]!;
      single.matrixAutoUpdate = false;
      single.updateMatrix();
      continue;
    }

    const sample = meshes[0]!;
    const mat = sample.material as THREE.Material;
    const keepColor = Boolean((mat as THREE.MeshStandardMaterial).vertexColors);
    const hasAnyNonIndexed = meshes.some((m) => m.geometry.index === null);
    const normGeos: THREE.BufferGeometry[] = [];
    let valid = true;

    for (const m of meshes) {
      const src = m.geometry;
      if (!src || !src.hasAttribute('position')) {
        valid = false;
        break;
      }
      const g = hasAnyNonIndexed && src.index ? src.toNonIndexed() : src.clone();
      ensureFloat32Attr(g, 'position', 3);
      if (g.hasAttribute('normal')) {
        ensureFloat32Attr(g, 'normal', 3);
      } else {
        g.computeVertexNormals();
      }
      localMat.multiplyMatrices(invRoot, m.matrixWorld);
      g.applyMatrix4(localMat);

      const vCount = g.getAttribute('position').count;
      if (g.hasAttribute('uv')) {
        ensureFloat32Attr(g, 'uv', 2);
      } else {
        g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(vCount * 2), 2));
      }
      if (keepColor) {
        if (g.hasAttribute('color')) {
          ensureFloat32Attr(g, 'color', 3);
        } else {
          const ones = new Float32Array(vCount * 3).fill(1);
          g.setAttribute('color', new THREE.Float32BufferAttribute(ones, 3));
        }
      }

      for (const attrName of Object.keys(g.attributes)) {
        const keep =
          attrName === 'position' ||
          attrName === 'normal' ||
          attrName === 'uv' ||
          (keepColor && attrName === 'color');
        if (!keep) {
          g.deleteAttribute(attrName);
        }
      }
      g.morphAttributes = {};
      g.clearGroups();
      normGeos.push(g);
    }

    if (!valid || normGeos.length < 2) {
      for (const g of normGeos) g.dispose();
      continue;
    }

    const merged = mergeGeometries(normGeos, false);
    for (const g of normGeos) g.dispose();
    if (!merged) continue;

    merged.computeBoundingSphere();
    disposables.push(merged);

    for (const m of meshes) {
      m.parent?.remove(m);
    }

    const batched = new THREE.Mesh(merged, mat);
    batched.castShadow = sample.castShadow;
    batched.receiveShadow = sample.receiveShadow;
    batched.renderOrder = sample.renderOrder;
    batched.layers.mask = sample.layers.mask;
    batched.matrixAutoUpdate = false;
    batched.updateMatrix();
    rootGroup.add(batched);
    mergedBucketCount++;
  }

  return mergedBucketCount;
}

function attachWindSwayShader(mat: THREE.MeshStandardMaterial, phaseOffset: number): void {
  mat.userData.hasVertexSway = true;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = { value: 0 };
    shader.uniforms.uPhase = { value: phaseOffset };
    mat.userData.swayShader = shader;
    shader.vertexShader =
      'uniform float uTime;\nuniform float uPhase;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float swayH = max(position.y + 0.4, 0.0);
         transformed.x += sin(uTime * 1.35 + uPhase) * 0.032 * swayH;
         transformed.z += cos(uTime * 1.05 + uPhase * 1.3) * 0.024 * swayH;`,
      );
  };
  mat.customProgramCacheKey = () => 'diorama-tree-sway';
}

function createParkTree(
  scale = 1,
  phaseOffset = 0,
  disposables: Array<{ dispose: () => void }>,
  swayMaterials: THREE.MeshStandardMaterial[],
  variant: OutdoorTreeVariant = 'detailed',
): THREE.Group {
  const glbTree = instantiateOutdoorTreeGlb(variant, scale, phaseOffset, disposables, swayMaterials);
  if (glbTree) {
    return glbTree;
  }

  const tree = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({
    color: DIORAMA_PALETTE.treeTrunk,
    roughness: 0.9,
    envMapIntensity: 0.4,
  });
  const leafMat1 = new THREE.MeshStandardMaterial({
    color: DIORAMA_PALETTE.leafBright,
    roughness: 0.72,
    envMapIntensity: 0.55,
  });
  const leafMat2 = new THREE.MeshStandardMaterial({
    color: DIORAMA_PALETTE.leafMid,
    roughness: 0.78,
    envMapIntensity: 0.5,
  });
  const leafMat3 = new THREE.MeshStandardMaterial({
    color: DIORAMA_PALETTE.leafDeep,
    roughness: 0.82,
    envMapIntensity: 0.45,
  });
  attachWindSwayShader(leafMat1, phaseOffset);
  attachWindSwayShader(leafMat2, phaseOffset + 1.1);
  attachWindSwayShader(leafMat3, phaseOffset + 2.2);
  swayMaterials.push(leafMat1, leafMat2, leafMat3);
  disposables.push(trunkMat, leafMat1, leafMat2, leafMat3);

  const trunkGeo = new THREE.CylinderGeometry(0.11, 0.17, 0.78, 8);
  const cMainGeo = new THREE.DodecahedronGeometry(0.56, 0);
  const cSideGeo = new THREE.DodecahedronGeometry(0.4, 0);
  const cTopGeo = new THREE.DodecahedronGeometry(0.35, 0);
  const cAccentGeo = new THREE.DodecahedronGeometry(0.28, 0);
  disposables.push(trunkGeo, cMainGeo, cSideGeo, cTopGeo, cAccentGeo);

  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = 0.38;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  tree.add(trunk);

  const canopyMain = new THREE.Mesh(cMainGeo, leafMat1);
  canopyMain.position.set(0, 1.04, 0);
  canopyMain.castShadow = true;
  canopyMain.receiveShadow = true;
  tree.add(canopyMain);

  const canopySide = new THREE.Mesh(cSideGeo, leafMat2);
  canopySide.position.set(0.3, 0.86, 0.2);
  canopySide.castShadow = true;
  tree.add(canopySide);

  const canopyBack = new THREE.Mesh(cAccentGeo, leafMat3);
  canopyBack.position.set(-0.28, 0.9, -0.22);
  canopyBack.castShadow = true;
  tree.add(canopyBack);

  const canopyTop = new THREE.Mesh(cTopGeo, leafMat1);
  canopyTop.position.set(-0.16, 1.36, -0.08);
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
  const swayMaterials: THREE.MeshStandardMaterial[] = [];
  const windowGlowMaterials: THREE.MeshStandardMaterial[] = [];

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

  // 1. Exterior Park Lawn + Stone Patio + Architectural Plinth Base
  const lawnTex = getLawnGrassTextureSet();
  const lawnMaterial = new THREE.MeshStandardMaterial({
    color: DIORAMA_LAWN_DAY_HEX,
    map: lawnTex.map,
    normalMap: lawnTex.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.9,
    metalness: 0.0,
    envMapIntensity: 0.45,
  });
  disposables.push(lawnMaterial);

  const lawnGeo = new RoundedBoxGeometry(spanW + 10.5, 0.34, spanH + 10.5, 1, 0.14);
  disposables.push(lawnGeo);
  const lawnMesh = new THREE.Mesh(lawnGeo, lawnMaterial);
  lawnMesh.position.set(centerX, -DIORAMA_FLOOR_THICKNESS_TILES - 0.17, centerZ);
  lawnMesh.receiveShadow = true;
  group.add(lawnMesh);

  // Architectural walnut plinth skirt beneath the grass diorama island
  const plinthMat = new THREE.MeshStandardMaterial({
    color: 0x3b332c,
    roughness: 0.72,
    metalness: 0.08,
    envMapIntensity: 0.55,
  });
  const plinthGeo = new RoundedBoxGeometry(spanW + 10.7, 0.42, spanH + 10.7, 1, 0.12);
  disposables.push(plinthMat, plinthGeo);
  const plinthMesh = new THREE.Mesh(plinthGeo, plinthMat);
  plinthMesh.position.set(centerX, -DIORAMA_FLOOR_THICKNESS_TILES - 0.52, centerZ);
  group.add(plinthMesh);

  const patioMat = new THREE.MeshStandardMaterial({
    color: DIORAMA_PATIO_HEX,
    roughness: 0.82,
    metalness: 0.03,
    envMapIntensity: 0.55,
  });
  const baseSlabMat = new THREE.MeshStandardMaterial({
    color: DIORAMA_BASEPLATE_HEX,
    roughness: 0.78,
  });
  disposables.push(patioMat, baseSlabMat);

  const patioGeo = new RoundedBoxGeometry(spanW + 1.5, DIORAMA_FLOOR_THICKNESS_TILES, spanH + 1.5, 1, 0.06);
  disposables.push(patioGeo);
  const patioMesh = new THREE.Mesh(patioGeo, patioMat);
  patioMesh.position.set(centerX, -DIORAMA_FLOOR_THICKNESS_TILES * 0.5 - 0.01, centerZ);
  patioMesh.receiveShadow = true;
  group.add(patioMesh);

  // Warm exterior corner garden lanterns (glow gently at sunset & night)
  const bollardBodyMat = new THREE.MeshStandardMaterial({
    color: DIORAMA_PALETTE.metalDark,
    roughness: 0.35,
    metalness: 0.75,
    envMapIntensity: 1.0,
  });
  const bollardGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfff3d6,
    emissive: new THREE.Color(0xffb86b),
    emissiveIntensity: 0.5,
    roughness: 0.2,
    metalness: 0.0,
  });
  const bollardPostGeo = new THREE.CylinderGeometry(0.06, 0.08, 0.55, 8);
  const bollardLampGeo = new THREE.CylinderGeometry(0.065, 0.065, 0.14, 8);
  const bollardCapGeo = new THREE.ConeGeometry(0.11, 0.09, 8);
  disposables.push(bollardBodyMat, bollardGlowMat, bollardPostGeo, bollardLampGeo, bollardCapGeo);
  windowGlowMaterials.push(bollardGlowMat);

  const bollardCoords: ReadonlyArray<[number, number]> = [
    [minCol - 1.25, minRow - 1.05],
    [maxCol + 2.25, minRow - 1.05],
    [minCol - 1.25, maxRow + 1.95],
    [maxCol + 2.25, maxRow + 1.95],
  ];
  for (const [bx, bz] of bollardCoords) {
    const post = new THREE.Mesh(bollardPostGeo, bollardBodyMat);
    post.position.set(bx, -DIORAMA_FLOOR_THICKNESS_TILES + 0.27, bz);
    post.castShadow = true;
    const lamp = new THREE.Mesh(bollardLampGeo, bollardGlowMat);
    lamp.position.set(bx, -DIORAMA_FLOOR_THICKNESS_TILES + 0.6, bz);
    const cap = new THREE.Mesh(bollardCapGeo, bollardBodyMat);
    cap.position.set(bx, -DIORAMA_FLOOR_THICKNESS_TILES + 0.7, bz);
    group.add(post, lamp, cap);
  }

  // Sculpted CC0 Park Trees framing the exterior courtyard (low-poly cozy clay oak & pine)
  const treeCoords: ReadonlyArray<[number, number, number, OutdoorTreeVariant]> = [
    [minCol - 1.9, minRow - 1.0, 1.02, 'oak'],
    [maxCol + 2.0, minRow - 0.9, 1.0, 'oak'],
    [minCol - 2.0, maxRow + 1.1, 0.96, 'pine'],
    [maxCol + 2.2, maxRow + 1.2, 1.04, 'oak'],
    [minCol - 2.1, centerZ + 0.4, 0.95, 'pine'],
    [maxCol + 2.3, centerZ - 1.2, 0.98, 'pine'],
  ];
  treeCoords.forEach(([tx, tz, sc, variant], idx) => {
    const t = createParkTree(sc, idx * 1.4, disposables, swayMaterials, variant);
    t.position.set(tx, -DIORAMA_FLOOR_THICKNESS_TILES, tz);
    group.add(t);
  });

  // Cozy courtyard bushes & flower clusters tucked beside exterior trees and patio corners
  const gardenAccents: ReadonlyArray<[number, number, number, GardenAccentVariant]> = [
    [minCol - 1.2, minRow - 0.4, 1.05, 'bush'],
    [minCol - 1.5, minRow + 0.6, 1.05, 'flowerYellow'],
    [maxCol + 1.4, minRow - 0.2, 1.0, 'bush'],
    [maxCol + 1.6, minRow - 1.3, 1.05, 'flowerPurple'],
    [minCol - 1.4, maxRow + 0.2, 1.1, 'bush'],
    [minCol - 1.5, maxRow - 0.9, 1.05, 'flowerPurple'],
    [maxCol + 1.6, maxRow + 0.4, 1.05, 'bush'],
    [maxCol + 1.7, maxRow - 0.8, 1.05, 'flowerYellow'],
  ];
  gardenAccents.forEach(([gx, gz, sc, variant], idx) => {
    const accent = instantiateGardenAccentGlb(variant, sc, idx * 0.9, disposables, swayMaterials);
    if (accent) {
      accent.position.set(gx, -DIORAMA_FLOOR_THICKNESS_TILES, gz);
      group.add(accent);
    }
  });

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
      normalScale: new THREE.Vector2(0.48, 0.48),
      roughnessMap: texPair.roughnessMap ?? null,
      roughness: texPair.roughnessMap ? 1.0 : 0.72,
      metalness: 0.04,
      envMapIntensity: 0.75,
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
  const wallWoodTex = getWoodGrainTextureSet();
  const plasterWallMat = wallStencilTemplate.clone();
  plasterWallMat.vertexColors = false;
  plasterWallMat.color.setHex(DIORAMA_WALL_BASE_HEX);
  plasterWallMat.map = plasterTex.map;
  plasterWallMat.normalMap = plasterTex.normalMap;
  plasterWallMat.normalScale = new THREE.Vector2(0.32, 0.32);
  plasterWallMat.roughness = 0.91;
  plasterWallMat.envMapIntensity = 0.28;

  const wallCapMat = wallStencilTemplate.clone();
  wallCapMat.vertexColors = false;
  wallCapMat.color.setHex(DIORAMA_WALL_CAP_HEX);
  wallCapMat.map = wallWoodTex.map;
  wallCapMat.normalMap = wallWoodTex.normalMap;
  wallCapMat.normalScale = new THREE.Vector2(0.32, 0.32);
  wallCapMat.roughnessMap = wallWoodTex.roughnessMap ?? null;
  wallCapMat.roughness = 0.92;
  wallCapMat.envMapIntensity = 0.38;

  const wallTrimMat = wallStencilTemplate.clone();
  wallTrimMat.vertexColors = false;
  wallTrimMat.color.setHex(DIORAMA_WALL_TRIM_HEX);
  wallTrimMat.roughness = 0.82;
  wallTrimMat.envMapIntensity = 0.34;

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
    g.userData.keepSubtreeSeparate = true;
    group.add(g);
    if (side !== 'interior') {
      cutawayEntries.push({ side, pivot: g, currentFactor: 1.0 });
    }
  }
  // Attach North-wall mounted props (whiteboard, clock, painting) so if North wall cuts away, they stay coherent
  northWallAttachmentGroup.userData.keepSubtreeSeparate = true;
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

      // Slimmer architectural wall thickness (0.66 interior, 0.78 exterior) so characters never clip shoulders at doorways
      const wallThick = side === 'interior' ? 0.66 : 0.78;
      const wX = runW > 1 ? runW : wallThick;
      const wZ = runH > 1 ? runH : wallThick;
      const cx = c + runW * 0.5;
      const cz = r + runH * 0.5;
      const segH = side === 'interior' && r >= rows * 0.5 ? wallH * 0.54 : wallH;

      const bodyGeo = new RoundedBoxGeometry(wX, segH - capH, wZ, 1, 0.045);
      const capGeo = new RoundedBoxGeometry(wX + 0.04, capH, wZ + 0.04, 1, 0.025);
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

  // Batch wall segments inside each cutaway pivot BEFORE scaling `pivot.scale.y`,
  // then batch static courtyard & carpet meshes inside `group`!
  for (const side of ['north', 'south', 'west', 'east', 'interior'] as const) {
    batchStaticMeshesInGroup(sideGroups[side], disposables);
  }
  batchStaticMeshesInGroup(group, disposables);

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

  const updateAmbient = (timeSec: number): void => {
    for (const mat of swayMaterials) {
      const sh = mat.userData.swayShader as { uniforms?: { uTime?: { value: number } } } | undefined;
      if (sh?.uniforms?.uTime) {
        sh.uniforms.uTime.value = timeSec;
      }
    }
  };

  return {
    group,
    lawnMaterial,
    northWallAttachmentGroup,
    windowGlowMaterials,
    updateWallCutaway,
    updateAmbient,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

// ── 1:1 Volumetric Cozy 3D Furniture Builders (All 25 Catalog Types) ──────────

class FurnitureAssetPool {
  private geos: THREE.BufferGeometry[] = [];
  private mats: THREE.Material[] = [];
  private extraDisposables: Array<{ dispose: () => void }> = [];
  private colorMats = new Map<string, THREE.MeshStandardMaterial>();
  private clayKit = new CozyClayMaterialKit();
  private contactShadowMaterial: THREE.MeshBasicMaterial | null = null;
  private contactShadowGeo: THREE.PlaneGeometry | null = null;
  private sharedLampBulbMaterial: THREE.MeshStandardMaterial | null = null;

  trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geos.push(g);
    return g;
  }

  mat(hex: number, roughness = 0.84, metalness = 0.02, envMapIntensity = 0.3): THREE.MeshStandardMaterial {
    const key = `${hex}:${roughness}:${metalness}:${envMapIntensity}`;
    const hit = this.colorMats.get(key);
    if (hit) return hit;
    const m = new THREE.MeshStandardMaterial({
      color: hex,
      roughness,
      metalness,
      envMapIntensity,
      stencilWrite: true,
      stencilRef: 0,
      stencilFunc: THREE.AlwaysStencilFunc,
      stencilZPass: THREE.ReplaceStencilOp,
    });
    this.colorMats.set(key, m);
    this.mats.push(m);
    return m;
  }

  woodMat(hex: number, lacquered = false): THREE.MeshStandardMaterial {
    return this.clayKit.warmWood(hex, lacquered, 0);
  }

  fabricMat(hex: number): THREE.MeshStandardMaterial {
    return this.clayKit.fabric(hex, 0);
  }

  metalMat(hex: number, roughness = 0.36, metalness = 0.78): THREE.MeshStandardMaterial {
    return this.clayKit.accentMetal(hex, roughness, metalness, 0);
  }

  lampBulbMat(deskLampMaterials: THREE.MeshStandardMaterial[]): THREE.MeshStandardMaterial {
    if (!this.sharedLampBulbMaterial) {
      this.sharedLampBulbMaterial = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xfff5dc,
          emissive: new THREE.Color(0xffb86b),
          emissiveIntensity: 0.55,
          roughness: 0.2,
          metalness: 0.0,
        }),
      );
      deskLampMaterials.push(this.sharedLampBulbMaterial);
    }
    return this.sharedLampBulbMaterial;
  }

  createContactShadow(w: number, d: number, opacity = 0.24): THREE.Mesh {
    if (!this.contactShadowGeo) {
      this.contactShadowGeo = this.trackGeo(new THREE.PlaneGeometry(1, 1));
      this.contactShadowGeo.rotateX(-Math.PI / 2);
    }
    if (!this.contactShadowMaterial) {
      this.contactShadowMaterial = this.trackMat(
        new THREE.MeshBasicMaterial({
          map: getContactShadowTexture(),
          transparent: true,
          opacity,
          depthWrite: false,
        }),
      );
    }
    const mesh = new THREE.Mesh(this.contactShadowGeo, this.contactShadowMaterial);
    mesh.scale.set(w, 1, d);
    mesh.position.y = 0.015;
    mesh.renderOrder = 3;
    return mesh;
  }

  trackMat<T extends THREE.Material>(m: T): T {
    this.mats.push(m);
    return m;
  }

  getDisposablesBucket(): Array<{ dispose: () => void }> {
    return this.extraDisposables;
  }

  dispose(): void {
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
    for (const d of this.extraDisposables) d.dispose();
    this.clayKit.dispose();
    this.geos.length = 0;
    this.mats.length = 0;
    this.extraDisposables.length = 0;
    this.colorMats.clear();
    this.contactShadowMaterial = null;
    this.contactShadowGeo = null;
    this.sharedLampBulbMaterial = null;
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
  deskLampMaterials: THREE.MeshStandardMaterial[],
  deskErgo?: DeskErgonomics | null,
): THREE.Group {
  const g = new THREE.Group();
  const topW = deskErgo ? deskErgo.topW : wTiles - 0.16;
  const topD = deskErgo ? deskErgo.topD : Math.min(hTiles - 0.34, ERGONOMIC_3D.deskDepthStaff);
  const topThick = ERGONOMIC_3D.deskThick;
  const topY = deskErgo ? deskErgo.topY : ERGONOMIC_3D.deskTopY;

  const topMat = pool.woodMat(isCeo ? DIORAMA_PALETTE.woodCeoTop : woodHex, isCeo);
  const legMat = isCeo
    ? pool.metalMat(DIORAMA_PALETTE.goldBrass, 0.28, 0.85)
    : pool.metalMat(DIORAMA_PALETTE.metalDark, 0.38, 0.72);

  const topGeo = pool.trackGeo(new RoundedBoxGeometry(topW, topThick, topD, 1, 0.042));
  const topMesh = new THREE.Mesh(topGeo, topMat);
  topMesh.position.set(0, topY - topThick * 0.5, 0);
  topMesh.castShadow = true;
  topMesh.receiveShadow = true;
  g.add(topMesh);

  // Subtle matte leather writing pad under keyboard & mouse
  const matPadGeo = pool.trackGeo(
    new RoundedBoxGeometry(Math.min(1.0, topW * 0.48), 0.009, Math.min(0.42, topD * 0.42), 1, 0.004),
  );
  const matPad = new THREE.Mesh(
    matPadGeo,
    pool.mat(isCeo ? 0x263143 : 0x3b485b, 0.88, 0.02, 0.24),
  );
  matPad.position.set(0.06, topY + 0.0045, ERGONOMIC_3D.keyboardLocalZ - 0.02);
  matPad.receiveShadow = true;
  g.add(matPad);

  // 4 slender tapered legs -> completely open underneath for ergonomic knees!
  const legH = topY - topThick;
  const legGeo = pool.trackGeo(new THREE.CylinderGeometry(0.04, 0.032, legH, 8));
  const lx = topW * 0.5 - 0.12;
  const lz = topD * 0.5 - 0.12;
  for (const [sx, sz] of [
    [-lx, -lz],
    [lx, -lz],
    [-lx, lz],
    [lx, lz],
  ] as const) {
    const leg = new THREE.Mesh(legGeo, legMat);
    leg.position.set(sx, legH * 0.5, sz);
    leg.castShadow = true;
    leg.receiveShadow = true;
    g.add(leg);
  }

  // Slim rear structural rail (high up on back side -> zero knee collision)
  const apronGeo = pool.trackGeo(new THREE.BoxGeometry(topW - 0.28, 0.11, 0.035));
  const apron = new THREE.Mesh(apronGeo, pool.woodMat(isCeo ? DIORAMA_PALETTE.woodCeo : DIORAMA_PALETTE.woodDark, isCeo));
  apron.position.set(0, topY - topThick - 0.055, -lz + 0.04);
  apron.castShadow = true;
  apron.receiveShadow = true;
  g.add(apron);

  // Desktop keyboard + mouse + sticky note + cozy miniature architectural desk lamp
  if (wTiles >= 2) {
    const kbGeo = pool.trackGeo(new RoundedBoxGeometry(0.52, 0.02, 0.18, 1, 0.008));
    const kb = new THREE.Mesh(kbGeo, pool.mat(DIORAMA_PALETTE.whitePaper, 0.78, 0.04, 0.3));
    kb.position.set(ERGONOMIC_3D.keyboardLocalX, topY + 0.014, ERGONOMIC_3D.keyboardLocalZ);
    kb.receiveShadow = true;
    g.add(kb);

    const mouseGeo = pool.trackGeo(new RoundedBoxGeometry(0.095, 0.02, 0.135, 1, 0.01));
    const mouse = new THREE.Mesh(mouseGeo, pool.mat(DIORAMA_PALETTE.whitePaper, 0.78, 0.04, 0.3));
    mouse.position.set(ERGONOMIC_3D.mouseLocalX, topY + 0.013, ERGONOMIC_3D.mouseLocalZ);
    mouse.receiveShadow = true;
    g.add(mouse);

    const noteGeo = pool.trackGeo(new THREE.BoxGeometry(0.16, 0.01, 0.16));
    const note = new THREE.Mesh(noteGeo, pool.mat(DIORAMA_PALETTE.creamNote, 0.9, 0.0, 0.2));
    note.position.set(-0.74, topY + 0.006, 0.22);
    note.rotation.y = 0.18;
    note.receiveShadow = true;
    g.add(note);

    // Architectural brass/matte desk lamp on back-right corner (glows warmly at sunset/night)
    const lampX = topW * 0.5 - 0.24;
    const lampZ = -topD * 0.5 + 0.22;
    const lampBase = new THREE.Mesh(
      pool.trackGeo(new THREE.CylinderGeometry(0.095, 0.11, 0.024, 8)),
      pool.metalMat(isCeo ? DIORAMA_PALETTE.goldBrass : DIORAMA_PALETTE.metalDark, 0.32, 0.8),
    );
    lampBase.position.set(lampX, topY + 0.012, lampZ);
    lampBase.receiveShadow = true;
    g.add(lampBase);

    const lampStem = new THREE.Mesh(
      pool.trackGeo(new THREE.CylinderGeometry(0.016, 0.018, 0.32, 6)),
      pool.metalMat(DIORAMA_PALETTE.goldBrass, 0.28, 0.84),
    );
    lampStem.position.set(lampX, topY + 0.17, lampZ);
    lampStem.rotation.z = 0.12;
    g.add(lampStem);

    const lampShade = new THREE.Mesh(
      pool.trackGeo(new THREE.ConeGeometry(0.125, 0.115, 10, 1, true)),
      pool.mat(isCeo ? 0x265c4e : 0x354257, 0.65, 0.12, 0.4),
    );
    lampShade.position.set(lampX - 0.038, topY + 0.325, lampZ + 0.02);
    lampShade.rotation.z = 0.22;
    g.add(lampShade);

    const bulbMat = pool.lampBulbMat(deskLampMaterials);
    const lampBulb = new THREE.Mesh(pool.trackGeo(new THREE.SphereGeometry(0.048, 8, 6)), bulbMat);
    lampBulb.position.set(lampX - 0.046, topY + 0.28, lampZ + 0.02);
    g.add(lampBulb);
  }

  if (isCeo) {
    // CEO Executive brass nameplate on front-left edge
    const plateGeo = pool.trackGeo(new RoundedBoxGeometry(0.48, 0.09, 0.07, 1, 0.015));
    const plate = new THREE.Mesh(plateGeo, pool.metalMat(DIORAMA_PALETTE.goldBrass, 0.26, 0.88));
    plate.position.set(-0.62, topY + 0.045, -topD * 0.5 + 0.22);
    plate.receiveShadow = true;
    g.add(plate);
  }

  g.add(pool.createContactShadow(topW * 1.08, topD * 1.12, 0.24));
  return g;
}

function buildPcMonitorMesh(
  pool: FurnitureAssetPool,
  seed: number,
  yaw: number,
): { group: THREE.Group; screenMaterial: THREE.MeshStandardMaterial } {
  const g = new THREE.Group();
  const bezelMat = pool.mat(DIORAMA_PALETTE.inkBezel, 0.34, 0.35, 0.9);
  const standMat = pool.metalMat(DIORAMA_PALETTE.metalLight, 0.28, 0.84);

  const baseGeo = pool.trackGeo(new RoundedBoxGeometry(0.32, 0.024, 0.22, 1, 0.01));
  const base = new THREE.Mesh(baseGeo, standMat);
  base.position.set(0, 0.012, 0);
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);

  const neckGeo = pool.trackGeo(new THREE.BoxGeometry(0.07, 0.24, 0.04));
  const neck = new THREE.Mesh(neckGeo, standMat);
  neck.position.set(0, 0.13, -0.04);
  neck.rotation.x = 0.12;
  neck.castShadow = true;
  neck.receiveShadow = true;
  g.add(neck);

  const panelW = 0.78;
  const panelH = 0.48;
  const panelGeo = pool.trackGeo(new RoundedBoxGeometry(panelW, panelH, 0.045, 1, 0.015));
  const panel = new THREE.Mesh(panelGeo, bezelMat);
  panel.position.set(0, 0.4, 0);
  panel.castShadow = true;
  panel.receiveShadow = true;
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
  scr.userData.keepDynamic = true;
  g.add(scr);

  // Subtle glowing status pill on the back of the monitor (-Z)
  const logoGeo = pool.trackGeo(new THREE.CircleGeometry(0.038, 10));
  logoGeo.rotateY(Math.PI);
  const logo = new THREE.Mesh(
    logoGeo,
    pool.mat(DIORAMA_PC_EMISSIVE_HEX, 0.2, 0.3),
  );
  logo.position.set(0, 0.42, -0.026);
  g.add(logo);

  g.rotation.y = yaw;
  return { group: g, screenMaterial };
}

function buildChairMesh(
  pool: FurnitureAssetPool,
  cushionHex: number,
  wooden: boolean,
  yaw: number,
): THREE.Group {
  const g = new THREE.Group();
  const seatTopY = ERGONOMIC_3D.chairSeatTopY;
  const seatThick = ERGONOMIC_3D.chairSeatThick;
  const seatCenterY = seatTopY - seatThick * 0.5;

  if (wooden) {
    const woodMat = pool.woodMat(cushionHex, false);
    const seatGeo = pool.trackGeo(new RoundedBoxGeometry(0.54, 0.055, 0.52, 1, 0.02));
    const seat = new THREE.Mesh(seatGeo, woodMat);
    seat.position.set(0, seatCenterY, 0);
    g.add(seat);

    const legGeo = pool.trackGeo(new THREE.CylinderGeometry(0.03, 0.024, seatCenterY, 6));
    for (const [lx, lz] of [
      [-0.2, -0.2],
      [0.2, -0.2],
      [-0.2, 0.2],
      [0.2, 0.2],
    ] as const) {
      const leg = new THREE.Mesh(legGeo, woodMat);
      leg.position.set(lx, seatCenterY * 0.5, lz);
      g.add(leg);
    }

    const backGeo = pool.trackGeo(new RoundedBoxGeometry(0.52, 0.38, 0.055, 1, 0.02));
    const back = new THREE.Mesh(backGeo, woodMat);
    back.position.set(0, seatTopY + 0.19, -0.22);
    g.add(back);
  } else {
    const fabricMat = pool.fabricMat(cushionHex);
    const frameMat = pool.metalMat(DIORAMA_PALETTE.metalDark, 0.38, 0.72);

    // Compact 5-star ergonomic swivel base
    const stemGeo = pool.trackGeo(new THREE.CylinderGeometry(0.036, 0.036, seatCenterY - 0.04, 6));
    const stem = new THREE.Mesh(stemGeo, frameMat);
    stem.position.set(0, (seatCenterY - 0.04) * 0.5 + 0.035, 0);
    g.add(stem);

    const spokeGeo = pool.trackGeo(new THREE.BoxGeometry(0.04, 0.028, 0.5));
    for (let i = 0; i < 3; i++) {
      const sp = new THREE.Mesh(spokeGeo, frameMat);
      sp.position.set(0, 0.04, 0);
      sp.rotation.y = (i * Math.PI) / 3;
      g.add(sp);
    }

    // Soft rounded cozy cushion (top surface sits cleanly at ERGONOMIC_3D.chairSeatTopY = 0.42!)
    const seatGeo = pool.trackGeo(new RoundedBoxGeometry(0.58, seatThick, 0.56, 1, 0.034));
    const seat = new THREE.Mesh(seatGeo, fabricMat);
    seat.position.set(0, seatCenterY, 0.02);
    g.add(seat);

    // Mid-low cozy ergonomic backrest (top at y=0.82 -> leaves cute chibi head & shoulders clearly visible!)
    const backGeo = pool.trackGeo(new RoundedBoxGeometry(0.54, 0.38, 0.08, 1, 0.036));
    const back = new THREE.Mesh(backGeo, fabricMat);
    back.position.set(0, seatTopY + 0.21, -0.23);
    back.rotation.x = -0.1;
    g.add(back);

    // Low sleek armrests that slide neatly beneath desk underside (0.60)
    const armGeo = pool.trackGeo(new RoundedBoxGeometry(0.052, 0.035, 0.34, 1, 0.015));
    for (const sx of [-0.29, 0.29] as const) {
      const arm = new THREE.Mesh(armGeo, frameMat);
      arm.position.set(sx, seatTopY + 0.13, -0.02);
      g.add(arm);
    }
  }

  g.rotation.y = yaw;
  enableShadows(g, true, true);
  g.add(pool.createContactShadow(0.72, 0.72, 0.22));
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
  const d = 0.3;
  const woodMat = pool.woodMat(woodHex, false);
  const darkBackMat = pool.woodMat(DIORAMA_PALETTE.woodDark, false);

  // Back panel + 2 side panels
  const back = new THREE.Mesh(pool.trackGeo(new THREE.BoxGeometry(w, h, 0.05)), darkBackMat);
  back.position.set(0, h * 0.5, -d * 0.5 + 0.025);
  back.castShadow = true;
  back.receiveShadow = true;
  g.add(back);

  const sideGeo = pool.trackGeo(new RoundedBoxGeometry(0.07, h, d, 1, 0.015));
  for (const sx of [-w * 0.5 + 0.035, w * 0.5 - 0.035] as const) {
    const side = new THREE.Mesh(sideGeo, woodMat);
    side.position.set(sx, h * 0.5, 0);
    side.castShadow = true;
    side.receiveShadow = true;
    g.add(side);
  }

  const shelfCount = tallDouble ? 4 : 3;
  const shelfGeo = pool.trackGeo(new RoundedBoxGeometry(w, 0.055, d, 1, 0.012));
  const spineColors = DIORAMA_PALETTE.bookSpinePalette;

  for (let s = 0; s <= shelfCount; s++) {
    const sy = 0.04 + (s / shelfCount) * (h - 0.08);
    const sh = new THREE.Mesh(shelfGeo, woodMat);
    sh.position.set(0, sy, 0);
    sh.castShadow = true;
    sh.receiveShadow = true;
    g.add(sh);

    if (s < shelfCount) {
      const bayH = (h - 0.08) / shelfCount - 0.06;
      let cursorX = -w * 0.5 + 0.12;
      let bIdx = s * 5;
      while (cursorX < w * 0.5 - 0.18) {
        const bw = 0.065 + ((bIdx * 17) % 3) * 0.022;
        const bh = bayH * (0.72 + ((bIdx * 13) % 4) * 0.06);
        const colHex = spineColors[bIdx % spineColors.length]!;
        const bookGeo = pool.trackGeo(new THREE.BoxGeometry(bw, bh, d - 0.12));
        const book = new THREE.Mesh(bookGeo, pool.mat(colHex, 0.55, 0.04));
        book.position.set(cursorX + bw * 0.5, sy + 0.028 + bh * 0.5, 0.02);
        book.receiveShadow = true;
        g.add(book);
        cursorX += bw + (((bIdx + 1) % 4 === 0) ? 0.08 : 0.012);
        bIdx++;
      }
    }
  }

  return g;
}

function buildSofaMesh(
  pool: FurnitureAssetPool,
  fabricHex: number,
  yaw: number,
): THREE.Group {
  const g = new THREE.Group();
  const fabMat = pool.fabricMat(fabricHex);
  const pillowMat = pool.fabricMat(0xf5e9d3);
  const legMat = pool.woodMat(DIORAMA_PALETTE.woodDark, false);

  const baseGeo = pool.trackGeo(new RoundedBoxGeometry(1.76, 0.24, 0.82, 1, 0.05));
  const base = new THREE.Mesh(baseGeo, fabMat);
  base.position.set(0, 0.2, 0);
  g.add(base);

  // Two plush seat cushions
  const cushGeo = pool.trackGeo(new RoundedBoxGeometry(0.74, 0.14, 0.64, 1, 0.04));
  for (const cx of [-0.39, 0.39] as const) {
    const c = new THREE.Mesh(cushGeo, fabMat);
    c.position.set(cx, 0.37, 0.05);
    g.add(c);
  }

  // Soft accent throw pillow for cozy lounge character
  const pillowGeo = pool.trackGeo(new RoundedBoxGeometry(0.32, 0.28, 0.12, 1, 0.05));
  const pillow = new THREE.Mesh(pillowGeo, pillowMat);
  pillow.position.set(-0.52, 0.54, -0.1);
  pillow.rotation.set(-0.2, 0.28, 0.12);
  g.add(pillow);

  // Backrest on -Z (faces +Z when yaw=0 for SOFA_FRONT!)
  const backGeo = pool.trackGeo(new RoundedBoxGeometry(1.76, 0.52, 0.22, 1, 0.06));
  const back = new THREE.Mesh(backGeo, fabMat);
  back.position.set(0, 0.54, -0.3);
  g.add(back);

  // Rolled armrests
  const armGeo = pool.trackGeo(new RoundedBoxGeometry(0.2, 0.36, 0.82, 1, 0.06));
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
  g.add(pool.createContactShadow(2.05, 1.08, 0.28));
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
  const woodMat = pool.woodMat(woodHex, isConference);
  const legMat = pool.metalMat(DIORAMA_PALETTE.metalDark, 0.32, 0.8);

  const topGeo = pool.trackGeo(new RoundedBoxGeometry(topW, thick, topD, 1, 0.04));
  const top = new THREE.Mesh(topGeo, woodMat);
  top.position.set(0, heightY - thick * 0.5, 0);
  top.castShadow = true;
  top.receiveShadow = true;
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
    leg.castShadow = true;
    leg.receiveShadow = true;
    g.add(leg);
  }

  if (isConference) {
    // Center brushed aluminum cable inlay + meeting documents
    const inlay = new THREE.Mesh(
      pool.trackGeo(new RoundedBoxGeometry(0.28, 0.012, topD * 0.62, 1, 0.005)),
      pool.metalMat(DIORAMA_PALETTE.metalMid, 0.28, 0.86),
    );
    inlay.position.set(0, heightY + 0.006, 0);
    inlay.receiveShadow = true;
    g.add(inlay);

    for (const [dx, dz, rot] of [
      [-0.65, -0.7, 0.12],
      [0.68, 0.55, -0.15],
    ] as const) {
      const doc = new THREE.Mesh(
        pool.trackGeo(new THREE.BoxGeometry(0.32, 0.015, 0.42)),
        pool.mat(DIORAMA_PALETTE.whitePaper, 0.78, 0.0),
      );
      doc.position.set(dx, heightY + 0.009, dz);
      doc.rotation.y = rot;
      doc.receiveShadow = true;
      g.add(doc);
    }
  } else if (isCoffeeTable) {
    const shelf = new THREE.Mesh(
      pool.trackGeo(new RoundedBoxGeometry(topW - 0.22, 0.04, topD - 0.22, 1, 0.015)),
      pool.woodMat(DIORAMA_PALETTE.woodDark, false),
    );
    shelf.position.set(0, 0.14, 0);
    shelf.castShadow = true;
    shelf.receiveShadow = true;
    g.add(shelf);
  }

  g.add(pool.createContactShadow(topW * 1.14, topD * 1.14, 0.26));
  return g;
}

function buildPlantMesh(
  pool: FurnitureAssetPool,
  variant: 'bushy' | 'tall' | 'large' | 'cactus' | 'pot' | 'hanging',
): THREE.Group {
  const glbPlant = instantiateIndoorPlantGlb(variant, pool.getDisposablesBucket());
  if (glbPlant) {
    if (variant !== 'hanging') {
      const shadowW = variant === 'large' ? 0.92 : 0.62;
      glbPlant.add(pool.createContactShadow(shadowW, shadowW, 0.24));
    }
    enableShadows(glbPlant, variant !== 'hanging', true);
    return glbPlant;
  }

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
      const pf = new THREE.Mesh(pool.trackGeo(new THREE.DodecahedronGeometry(rad, 0)), m);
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
      const pf = new THREE.Mesh(pool.trackGeo(new THREE.DodecahedronGeometry(rad, 0)), m);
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
  ergonomics?: WorkstationErgonomicsMap,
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
  const deskLampMaterials: THREE.MeshStandardMaterial[] = [];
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
      const deskErgo = ergonomics?.desks.get(item.uid) ?? null;
      const woodHex = item.color
        ? sampleFurnitureTintHex(colorizedSprite, DIORAMA_PALETTE.woodWarm)
        : DIORAMA_PALETTE.woodWarm;
      node = buildDeskMesh(pool, entry.footprintW, entry.footprintH, woodHex, isCeo, deskLampMaterials, deskErgo);
      const dx = deskErgo ? deskErgo.centerX : centerX;
      const dz = deskErgo ? deskErgo.centerZ : centerZ;
      node.position.set(dx, 0, dz);
      centerZ = dz;
      deskLightPositions.push([dx + 0.45, 1.32, dz - 0.15]);
      if (isCeo) {
        ceoBeaconPos = [dx, 1.48, dz];
      }
    } else if (baseId.startsWith('PC_')) {
      const deskErgo = ergonomics ? findDeskErgonomicsForPlacedItem(ergonomics, item) : null;
      const surfaceY = deskErgo ? deskErgo.topY : findSurfaceHeightUnder(layout.furniture, item.uid, item.col, item.row);
      const fallbackPcYaw = pcOrientationToYaw(orient, isLeftMirror);
      const pcYaw = ergonomics
        ? resolveMonitorYawForPlacedItem(ergonomics, item, fallbackPcYaw)
        : fallbackPcYaw;
      const { group: pcGrp, screenMaterial } = buildPcMonitorMesh(pool, pcSeed++, pcYaw);
      const pcX = deskErgo ? deskErgo.monitorPos.x : centerX;
      const pcZ = deskErgo
        ? deskErgo.monitorPos.z
        : orient === 'back'
          ? item.row + entry.footprintH - 0.55
          : item.row + 0.55;
      pcGrp.position.set(pcX, surfaceY, pcZ);
      centerZ = pcZ;
      node = pcGrp;
      pcScreens.push({ uid: item.uid, screenMaterial });
    } else if (baseId.startsWith('CUSHIONED_CHAIR_')) {
      const fallbackChairHex = 0x4b5563;
      const cushHex = item.color
        ? sampleFurnitureTintHex(colorizedSprite, fallbackChairHex)
        : sampleFurnitureTintHex(colorizedSprite, fallbackChairHex);
      const seatErgo = ergonomics?.seats.get(item.uid) ?? null;
      node = buildChairMesh(pool, cushHex, false, yaw);
      const cx = seatErgo ? seatErgo.chairX : centerX;
      const cz = seatErgo ? seatErgo.chairZ : centerZ;
      node.position.set(cx, 0, cz);
      centerZ = cz;
    } else if (baseId.startsWith('WOODEN_CHAIR_')) {
      const woodHex = sampleFurnitureTintHex(colorizedSprite, DIORAMA_PALETTE.woodWarm);
      const seatErgo = ergonomics?.seats.get(item.uid) ?? null;
      node = buildChairMesh(pool, woodHex, true, yaw);
      const seatX = seatErgo ? seatErgo.chairX : centerX;
      const seatZ = seatErgo ? seatErgo.chairZ : item.row + entry.footprintH - 0.5;
      centerZ = seatZ;
      node.position.set(seatX, 0, seatZ);
    } else if (baseId === 'BOOKSHELF' || baseId === 'DOUBLE_BOOKSHELF') {
      const woodHex = sampleFurnitureTintHex(colorizedSprite, DIORAMA_PALETTE.woodDark);
      node = buildBookshelfMesh(pool, entry.footprintW, baseId === 'DOUBLE_BOOKSHELF', woodHex);
      const wallR = findWallRowForItem(layout, item.col, item.row, entry.footprintH);
      if (item.row <= minWallRow && wallR === minWallRow) {
        // Tuck flush against North wall face so row 2 remains clear for walking characters
        centerZ = wallR + 0.88 + 0.16;
      }
      node.position.set(centerX, 0, centerZ);
      if (item.uid === 'station-memory-cabinet') {
        memoryStripPos = [centerX, 1.84, centerZ + 0.16];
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
      const bgRows = entry.backgroundTiles ?? 0;
      const solidH = Math.max(1, entry.footprintH - bgRows);
      const solidCenterZ = item.row + bgRows + solidH * 0.5;
      node = buildTableMesh(pool, entry.footprintW, solidH, DIORAMA_DESK_TOP_HEIGHT_TILES, woodHex, true, false);
      node.position.set(centerX, 0, solidCenterZ);
      centerZ = solidCenterZ;
    } else if (baseId === 'COFFEE_TABLE') {
      const woodHex = sampleFurnitureTintHex(colorizedSprite, DIORAMA_PALETTE.woodWarm);
      const bgRows = entry.backgroundTiles ?? 0;
      const solidH = Math.max(1, entry.footprintH - bgRows);
      const solidCenterZ = item.row + bgRows + solidH * 0.5;
      node = buildTableMesh(pool, entry.footprintW, solidH, 0.44, woodHex, false, true);
      node.position.set(centerX, 0, solidCenterZ);
      centerZ = solidCenterZ;
    } else if (baseId.startsWith('SMALL_TABLE_')) {
      const woodHex = sampleFurnitureTintHex(colorizedSprite, DIORAMA_PALETTE.woodWarm);
      const bgRows = entry.backgroundTiles ?? 0;
      const solidH = Math.max(1, entry.footprintH - bgRows);
      const solidCenterZ = item.row + bgRows + solidH * 0.5;
      node = buildTableMesh(pool, entry.footprintW, solidH, 0.68, woodHex, false, false);
      node.position.set(centerX, 0, solidCenterZ);
      centerZ = solidCenterZ;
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
      node.position.set(centerX, 0, item.row + entry.footprintH - 0.5);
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
      const deskErgo = ergonomics ? findDeskErgonomicsForPlacedItem(ergonomics, item) : null;
      const surfaceY = deskErgo ? deskErgo.topY : findSurfaceHeightUnder(layout.furniture, item.uid, item.col, item.row);
      const mugGrp = new THREE.Group();
      const ceramicMat = pool.mat(DIORAMA_PALETTE.ceramicWhite, 0.24, 0.02, 0.55);
      const saucer = new THREE.Mesh(
        pool.trackGeo(new THREE.CylinderGeometry(0.14, 0.11, 0.022, 10)),
        ceramicMat,
      );
      saucer.position.y = 0.011;
      saucer.receiveShadow = true;
      mugGrp.add(saucer);

      const cup = new THREE.Mesh(
        pool.trackGeo(new THREE.CylinderGeometry(0.085, 0.072, 0.16, 10)),
        ceramicMat,
      );
      cup.position.y = 0.095;
      cup.receiveShadow = true;
      mugGrp.add(cup);

      const brew = new THREE.Mesh(
        pool.trackGeo(new THREE.CircleGeometry(0.074, 10)),
        pool.mat(DIORAMA_PALETTE.espressoDark, 0.2, 0.02, 0.55),
      );
      brew.rotation.x = -Math.PI / 2;
      brew.position.y = 0.176;
      mugGrp.add(brew);

      const mugZ = deskErgo ? deskErgo.centerZ + 0.12 : centerZ;
      mugGrp.position.set(centerX, surfaceY, mugZ);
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

  // Collapse ~620 static furniture & North-wall meshes into ~22 shared-material draw calls
  batchStaticMeshesInGroup(furnitureRoot, pool.getDisposablesBucket());
  batchStaticMeshesInGroup(northWallGroup, pool.getDisposablesBucket());

  return {
    pcScreens,
    deskLampMaterials,
    deskLightPositions,
    ceoBeaconPos,
    memoryStripPos,
  };
}

import * as THREE from 'three';

import { TILE_SIZE } from '../../constants.js';
import type { Direction as DirectionVal, SpriteData } from '../types.js';
import { Direction } from '../types.js';

export interface VoxelMeshOptions {
  depthVoxels?: number;
  anchorX?: 'center' | 'left';
  mirrorX?: boolean;
}

const VOXEL = 1 / TILE_SIZE;
const tmpColor = new THREE.Color();

function parseSpriteColorLinearRgb(raw: string): [number, number, number] {
  const clean = raw.length === 9 ? raw.slice(0, 7) : raw;
  tmpColor.set(clean);
  return [tmpColor.r, tmpColor.g, tmpColor.b];
}

interface GreedyRect {
  c: number;
  r: number;
  w: number;
  h: number;
  color: string;
}

function extractGreedy2DRects(sprite: SpriteData, mirrorX: boolean): GreedyRect[] {
  const rows = sprite.length;
  const cols = rows > 0 ? (sprite[0]?.length ?? 0) : 0;
  const visited = new Uint8Array(rows * cols);
  const rects: GreedyRect[] = [];

  const pxAt = (r: number, c: number): string => {
    const srcC = mirrorX ? cols - 1 - c : c;
    return sprite[r]?.[srcC] ?? '';
  };

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const color = pxAt(r, c);
      if (color === '' || visited[idx]) continue;

      let w = 1;
      while (c + w < cols && !visited[r * cols + (c + w)] && pxAt(r, c + w) === color) {
        w++;
      }

      let h = 1;
      outer: while (r + h < rows) {
        for (let dc = 0; dc < w; dc++) {
          const checkIdx = (r + h) * cols + (c + dc);
          if (visited[checkIdx] || pxAt(r + h, c + dc) !== color) {
            break outer;
          }
        }
        h++;
      }

      for (let dr = 0; dr < h; dr++) {
        for (let dc = 0; dc < w; dc++) {
          visited[(r + dr) * cols + (c + dc)] = 1;
        }
      }
      rects.push({ c, r, w, h, color });
    }
  }
  return rects;
}

/**
 * Classic culled + greedy 2D slab geometry (preserved for unit-test & thin-prop compatibility).
 */
export function buildCulledGreedySpriteGeometry(
  sprite: SpriteData,
  options: VoxelMeshOptions = {},
): THREE.BufferGeometry | null {
  const rows = sprite.length;
  const cols = rows > 0 ? (sprite[0]?.length ?? 0) : 0;
  if (rows === 0 || cols === 0) return null;

  const depthVoxels = Math.max(1, options.depthVoxels ?? 3);
  const mirrorX = options.mirrorX ?? false;
  const anchorX = options.anchorX ?? 'center';
  const offsetX = anchorX === 'center' ? -(cols * VOXEL) * 0.5 : 0;
  const halfZ = (depthVoxels * VOXEL) * 0.5;

  const rects = extractGreedy2DRects(sprite, mirrorX);
  if (rects.length === 0) return null;

  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const pushQuad = (
    v0: [number, number, number],
    v1: [number, number, number],
    v2: [number, number, number],
    v3: [number, number, number],
    nx: number,
    ny: number,
    nz: number,
    rgb: [number, number, number],
  ) => {
    const base = positions.length / 3;
    positions.push(...v0, ...v1, ...v2, ...v3);
    for (let i = 0; i < 4; i++) {
      normals.push(nx, ny, nz);
      colors.push(rgb[0], rgb[1], rgb[2]);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  // Front (+Z) and Back (-Z) greedy quads
  for (const rect of rects) {
    const rgb = parseSpriteColorLinearRgb(rect.color);
    const x0 = offsetX + rect.c * VOXEL;
    const x1 = offsetX + (rect.c + rect.w) * VOXEL;
    const y1 = (rows - rect.r) * VOXEL;
    const y0 = (rows - (rect.r + rect.h)) * VOXEL;

    pushQuad([x0, y0, halfZ], [x1, y0, halfZ], [x1, y1, halfZ], [x0, y1, halfZ], 0, 0, 1, rgb);
    pushQuad([x1, y0, -halfZ], [x0, y0, -halfZ], [x0, y1, -halfZ], [x1, y1, -halfZ], 0, 0, -1, rgb);
  }

  const pxAt = (r: number, c: number): string => {
    if (r < 0 || r >= rows || c < 0 || c >= cols) return '';
    const srcC = mirrorX ? cols - 1 - c : c;
    return sprite[r]?.[srcC] ?? '';
  };

  // Perimeter side faces (1D RLE merged runs along top/bottom/left/right boundary edges)
  for (let r = 0; r < rows; r++) {
    const y1 = (rows - r) * VOXEL;
    const y0 = (rows - (r + 1)) * VOXEL;

    // Top (+Y) runs
    for (let c = 0; c < cols; ) {
      const colStr = pxAt(r, c);
      if (colStr === '' || pxAt(r - 1, c) !== '') {
        c++;
        continue;
      }
      let end = c + 1;
      while (end < cols && pxAt(r, end) === colStr && pxAt(r - 1, end) === '') end++;
      const rgb = parseSpriteColorLinearRgb(colStr);
      const x0 = offsetX + c * VOXEL;
      const x1 = offsetX + end * VOXEL;
      pushQuad([x0, y1, halfZ], [x1, y1, halfZ], [x1, y1, -halfZ], [x0, y1, -halfZ], 0, 1, 0, rgb);
      c = end;
    }

    // Bottom (-Y) runs
    for (let c = 0; c < cols; ) {
      const colStr = pxAt(r, c);
      if (colStr === '' || pxAt(r + 1, c) !== '') {
        c++;
        continue;
      }
      let end = c + 1;
      while (end < cols && pxAt(r, end) === colStr && pxAt(r + 1, end) === '') end++;
      const rgb = parseSpriteColorLinearRgb(colStr);
      const x0 = offsetX + c * VOXEL;
      const x1 = offsetX + end * VOXEL;
      pushQuad([x0, y0, -halfZ], [x1, y0, -halfZ], [x1, y0, halfZ], [x0, y0, halfZ], 0, -1, 0, rgb);
      c = end;
    }
  }

  for (let c = 0; c < cols; c++) {
    const x0 = offsetX + c * VOXEL;
    const x1 = offsetX + (c + 1) * VOXEL;

    // Left (-X) runs
    for (let r = 0; r < rows; ) {
      const colStr = pxAt(r, c);
      if (colStr === '' || pxAt(r, c - 1) !== '') {
        r++;
        continue;
      }
      let end = r + 1;
      while (end < rows && pxAt(end, c) === colStr && pxAt(end, c - 1) === '') end++;
      const rgb = parseSpriteColorLinearRgb(colStr);
      const y1 = (rows - r) * VOXEL;
      const y0 = (rows - end) * VOXEL;
      pushQuad([x0, y0, -halfZ], [x0, y0, halfZ], [x0, y1, halfZ], [x0, y1, -halfZ], -1, 0, 0, rgb);
      r = end;
    }

    // Right (+X) runs
    for (let r = 0; r < rows; ) {
      const colStr = pxAt(r, c);
      if (colStr === '' || pxAt(r, c + 1) !== '') {
        r++;
        continue;
      }
      let end = r + 1;
      while (end < rows && pxAt(end, c) === colStr && pxAt(end, c + 1) === '') end++;
      const rgb = parseSpriteColorLinearRgb(colStr);
      const y1 = (rows - r) * VOXEL;
      const y0 = (rows - end) * VOXEL;
      pushQuad([x1, y0, halfZ], [x1, y0, -halfZ], [x1, y1, -halfZ], [x1, y1, halfZ], 1, 0, 0, rgb);
      r = end;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

// ── Felzenszwalb & Huttenlocher Exact 2D Euclidean Distance Transform (ported from GazPrash) ──

function edt1d(f: Float64Array, n: number, inf: number): Float64Array {
  const d = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  let k = 0;
  v[0] = 0;
  z[0] = -inf - 1;
  z[1] = inf + 1;

  for (let q = 1; q < n; q++) {
    let s: number;
    for (;;) {
      const vk = v[k] ?? 0;
      s = ((f[q] ?? 0) + q * q - ((f[vk] ?? 0) + vk * vk)) / (2 * (q - vk));
      if (s > (z[k] ?? -inf)) break;
      k--;
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = inf + 1;
  }

  k = 0;
  for (let q = 0; q < n; q++) {
    while ((z[k + 1] ?? inf) < q) k++;
    const vk = v[k] ?? 0;
    d[q] = (q - vk) * (q - vk) + (f[vk] ?? 0);
  }
  return d;
}

/**
 * Computes exact Euclidean distance from every solid pixel (mask[r*w + c] === 1)
 * to its nearest transparent pixel (0) in O(W * H) time.
 */
export function computeSpriteEdt2d(sprite: SpriteData): Float32Array {
  const h = sprite.length;
  const w = h > 0 ? (sprite[0]?.length ?? 0) : 0;
  const out = new Float32Array(w * h);
  if (w === 0 || h === 0) return out;

  const padW = w + 2;
  const padH = h + 2;
  const inf = (padW + padH) * (padW + padH) + 1e6;
  const grid = new Float64Array(padW * padH);

  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      const solid = (sprite[r]?.[c] ?? '') !== '';
      grid[(r + 1) * padW + (c + 1)] = solid ? inf : 0;
    }
  }

  const colBuf = new Float64Array(padH);
  for (let x = 0; x < padW; x++) {
    for (let y = 0; y < padH; y++) colBuf[y] = grid[y * padW + x] ?? 0;
    const res = edt1d(colBuf, padH, inf);
    for (let y = 0; y < padH; y++) grid[y * padW + x] = res[y] ?? 0;
  }

  const rowBuf = new Float64Array(padW);
  for (let y = 0; y < padH; y++) {
    for (let x = 0; x < padW; x++) rowBuf[x] = grid[y * padW + x] ?? 0;
    const res = edt1d(rowBuf, padW, inf);
    for (let x = 0; x < padW; x++) grid[y * padW + x] = res[x] ?? 0;
  }

  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      out[r * w + c] = Math.sqrt(grid[(r + 1) * padW + (c + 1)] ?? 0);
    }
  }
  return out;
}

// ── 3D Volumetric Voxel Grid Mesher with 0fps.net 4-Neighbor Vertex AO ──────

const AO_CURVE = [0.64, 0.78, 0.9, 1.0] as const;

export interface VoxelGridMeshOptions {
  /** Treat y < 0 as solid floor for contact AO (true for grounded meshes, false for articulated limbs/heads). */
  groundAo?: boolean;
  /** Optional local Y offset applied to all emitted vertices (e.g. negative height so arm/leg hangs from top pivot). */
  offsetY?: number;
  /** Optional local Z offset applied to all emitted vertices. */
  offsetZ?: number;
}

function vertexAoState(s1: number, s2: number, corner: number): number {
  if (s1 && s2) return 0;
  return 3 - (s1 + s2 + corner);
}

/**
 * Meshes a 3D color voxel grid (gx * gy * gz) with:
 * - Hidden interior face culling
 * - 0fps.net 4-neighbor Per-Vertex Ambient Occlusion (+ optional ground plane y < 0 contact AO)
 * - Anisotropy-free diagonal flipping
 */
export function meshVoxelGridWithVertexAo(
  gx: number,
  gy: number,
  gz: number,
  voxels: string[],
  voxelSize = VOXEL,
  options?: VoxelGridMeshOptions,
): THREE.BufferGeometry | null {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const groundAo = options?.groundAo ?? true;
  const offY = options?.offsetY ?? 0;
  const extraZ = options?.offsetZ ?? 0;

  const idxOf = (x: number, y: number, z: number) => (y * gz + z) * gx + x;
  const isSolid = (x: number, y: number, z: number): number => {
    if (y < 0) return groundAo ? 1 : 0;
    if (x < 0 || x >= gx || y >= gy || z < 0 || z >= gz) return 0;
    return (voxels[idxOf(x, y, z)] ?? '') !== '' ? 1 : 0;
  };

  const offX = -(gx * voxelSize) * 0.5;
  const offZ = -(gz * voxelSize) * 0.5 + extraZ;

  const emitFace = (
    pts: [[number, number, number], [number, number, number], [number, number, number], [number, number, number]],
    nx: number,
    ny: number,
    nz: number,
    baseRgb: [number, number, number],
    ao: [number, number, number, number],
  ) => {
    const base = positions.length / 3;
    for (let i = 0; i < 4; i++) {
      const p = pts[i]!;
      const f = AO_CURVE[ao[i]!] ?? 1.0;
      positions.push(p[0], p[1], p[2]);
      normals.push(nx, ny, nz);
      colors.push(baseRgb[0] * f, baseRgb[1] * f, baseRgb[2] * f);
    }
    if (ao[0] + ao[2] >= ao[1] + ao[3]) {
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    } else {
      indices.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
    }
  };

  for (let y = 0; y < gy; y++) {
    for (let z = 0; z < gz; z++) {
      for (let x = 0; x < gx; x++) {
        const raw = voxels[idxOf(x, y, z)] ?? '';
        if (raw === '') continue;
        const rgb = parseSpriteColorLinearRgb(raw);

        const x0 = offX + x * voxelSize;
        const x1 = x0 + voxelSize;
        const y0 = offY + y * voxelSize;
        const y1 = y0 + voxelSize;
        const z0 = offZ + z * voxelSize;
        const z1 = z0 + voxelSize;

        // +Z Front
        if (!isSolid(x, y, z + 1)) {
          const a0 = vertexAoState(isSolid(x - 1, y, z + 1), isSolid(x, y - 1, z + 1), isSolid(x - 1, y - 1, z + 1));
          const a1 = vertexAoState(isSolid(x + 1, y, z + 1), isSolid(x, y - 1, z + 1), isSolid(x + 1, y - 1, z + 1));
          const a2 = vertexAoState(isSolid(x + 1, y, z + 1), isSolid(x, y + 1, z + 1), isSolid(x + 1, y + 1, z + 1));
          const a3 = vertexAoState(isSolid(x - 1, y, z + 1), isSolid(x, y + 1, z + 1), isSolid(x - 1, y + 1, z + 1));
          emitFace([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], 0, 0, 1, rgb, [a0, a1, a2, a3]);
        }
        // -Z Back
        if (!isSolid(x, y, z - 1)) {
          const a0 = vertexAoState(isSolid(x + 1, y, z - 1), isSolid(x, y - 1, z - 1), isSolid(x + 1, y - 1, z - 1));
          const a1 = vertexAoState(isSolid(x - 1, y, z - 1), isSolid(x, y - 1, z - 1), isSolid(x - 1, y - 1, z - 1));
          const a2 = vertexAoState(isSolid(x - 1, y, z - 1), isSolid(x, y + 1, z - 1), isSolid(x - 1, y + 1, z - 1));
          const a3 = vertexAoState(isSolid(x + 1, y, z - 1), isSolid(x, y + 1, z - 1), isSolid(x + 1, y + 1, z - 1));
          emitFace([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], 0, 0, -1, rgb, [a0, a1, a2, a3]);
        }
        // +X Right
        if (!isSolid(x + 1, y, z)) {
          const a0 = vertexAoState(isSolid(x + 1, y, z + 1), isSolid(x + 1, y - 1, z), isSolid(x + 1, y - 1, z + 1));
          const a1 = vertexAoState(isSolid(x + 1, y, z - 1), isSolid(x + 1, y - 1, z), isSolid(x + 1, y - 1, z - 1));
          const a2 = vertexAoState(isSolid(x + 1, y, z - 1), isSolid(x + 1, y + 1, z), isSolid(x + 1, y + 1, z - 1));
          const a3 = vertexAoState(isSolid(x + 1, y, z + 1), isSolid(x + 1, y + 1, z), isSolid(x + 1, y + 1, z + 1));
          emitFace([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], 1, 0, 0, rgb, [a0, a1, a2, a3]);
        }
        // -X Left
        if (!isSolid(x - 1, y, z)) {
          const a0 = vertexAoState(isSolid(x - 1, y, z - 1), isSolid(x - 1, y - 1, z), isSolid(x - 1, y - 1, z - 1));
          const a1 = vertexAoState(isSolid(x - 1, y, z + 1), isSolid(x - 1, y - 1, z), isSolid(x - 1, y - 1, z + 1));
          const a2 = vertexAoState(isSolid(x - 1, y, z + 1), isSolid(x - 1, y + 1, z), isSolid(x - 1, y + 1, z + 1));
          const a3 = vertexAoState(isSolid(x - 1, y, z - 1), isSolid(x - 1, y + 1, z), isSolid(x - 1, y + 1, z - 1));
          emitFace([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], -1, 0, 0, rgb, [a0, a1, a2, a3]);
        }
        // +Y Top
        if (!isSolid(x, y + 1, z)) {
          const a0 = vertexAoState(isSolid(x - 1, y + 1, z), isSolid(x, y + 1, z + 1), isSolid(x - 1, y + 1, z + 1));
          const a1 = vertexAoState(isSolid(x + 1, y + 1, z), isSolid(x, y + 1, z + 1), isSolid(x + 1, y + 1, z + 1));
          const a2 = vertexAoState(isSolid(x + 1, y + 1, z), isSolid(x, y + 1, z - 1), isSolid(x + 1, y + 1, z - 1));
          const a3 = vertexAoState(isSolid(x - 1, y + 1, z), isSolid(x, y + 1, z - 1), isSolid(x - 1, y + 1, z - 1));
          emitFace([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], 0, 1, 0, rgb, [a0, a1, a2, a3]);
        }
        // -Y Bottom (skip when resting on floor y === 0 with groundAo enabled)
        if ((!groundAo || y > 0) && !isSolid(x, y - 1, z)) {
          const a0 = vertexAoState(isSolid(x - 1, y - 1, z), isSolid(x, y - 1, z - 1), isSolid(x - 1, y - 1, z - 1));
          const a1 = vertexAoState(isSolid(x + 1, y - 1, z), isSolid(x, y - 1, z - 1), isSolid(x + 1, y - 1, z - 1));
          const a2 = vertexAoState(isSolid(x + 1, y - 1, z), isSolid(x, y - 1, z + 1), isSolid(x + 1, y - 1, z + 1));
          const a3 = vertexAoState(isSolid(x - 1, y - 1, z), isSolid(x, y - 1, z + 1), isSolid(x - 1, y - 1, z + 1));
          emitFace([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], 0, -1, 0, rgb, [a0, a1, a2, a3]);
        }
      }
    }
  }

  if (positions.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * GazPrash/2d-to-3d-voxelizer SINGLE mode:
 * Inflates a 2D sprite into a rounded 3D voxel sculpture using Felzenszwalb 2D EDT + Vertex AO.
 */
export function buildEdtInflatedSpriteGeometry(
  sprite: SpriteData,
  maxHalfDepth = 4,
): THREE.BufferGeometry | null {
  const rows = sprite.length;
  const cols = rows > 0 ? (sprite[0]?.length ?? 0) : 0;
  if (rows === 0 || cols === 0) return null;

  const edt = computeSpriteEdt2d(sprite);
  let maxDist = 1;
  for (let i = 0; i < edt.length; i++) {
    if ((edt[i] ?? 0) > maxDist) maxDist = edt[i] ?? 1;
  }

  const gz = maxHalfDepth * 2 + 1;
  const midZ = maxHalfDepth;
  const voxels = new Array<string>(cols * rows * gz).fill('');

  for (let r = 0; r < rows; r++) {
    const y = rows - 1 - r;
    for (let c = 0; c < cols; c++) {
      const colHex = sprite[r]?.[c] ?? '';
      if (colHex === '') continue;
      const dNorm = Math.min(1, (edt[r * cols + c] ?? 0) / maxDist);
      const halfSpan = Math.max(0, Math.min(maxHalfDepth, Math.round(Math.sqrt(dNorm) * maxHalfDepth)));
      for (let dz = -halfSpan; dz <= halfSpan; dz++) {
        const z = midZ + dz;
        voxels[(y * gz + z) * cols + c] = colHex;
      }
    }
  }

  return meshVoxelGridWithVertexAo(cols, rows, gz, voxels, VOXEL);
}

/**
 * GazPrash/2d-to-3d-voxelizer QUAD mode:
 * True 4-View Orthographic Visual Hull Space Carving ([FRONT, BACK, RIGHT, LEFT])
 * with elliptical head/torso rounding and 0fps.net 4-Neighbor Vertex AO!
 */
export function buildQuadCarvedCharacterGeometry(
  front: SpriteData,
  back: SpriteData,
  right: SpriteData,
  left?: SpriteData,
): THREE.BufferGeometry | null {
  const rows = front.length;
  const cols = rows > 0 ? (front[0]?.length ?? 0) : 0;
  if (rows === 0 || cols === 0) return null;

  const gz = cols;
  const voxels = new Array<string>(cols * rows * gz).fill('');

  for (let r = 0; r < rows; r++) {
    const y = rows - 1 - r;
    // Measure row bounds on front & side for elliptical corner trimming
    let xMin = cols;
    let xMax = -1;
    let zMin = gz;
    let zMax = -1;
    for (let x = 0; x < cols; x++) {
      if ((front[r]?.[x] ?? '') !== '' || (back[r]?.[cols - 1 - x] ?? '') !== '') {
        if (x < xMin) xMin = x;
        if (x > xMax) xMax = x;
      }
    }
    for (let z = 0; z < gz; z++) {
      // Side sprite column maps z=0 (back) .. z=gz-1 (front)
      const sideCol = z;
      if ((right[r]?.[sideCol] ?? '') !== '') {
        if (z < zMin) zMin = z;
        if (z > zMax) zMax = z;
      }
    }
    if (xMax < xMin || zMax < zMin) continue;

    const cx = (xMin + xMax) * 0.5;
    const cz = (zMin + zMax) * 0.5;
    const rx = Math.max(1.5, (xMax - xMin + 1) * 0.5);
    const rz = Math.max(1.5, (zMax - zMin + 1) * 0.5);

    for (let z = zMin; z <= zMax; z++) {
      const pRight = right[r]?.[z] ?? '';
      const pLeft = left ? (left[r]?.[gz - 1 - z] ?? pRight) : pRight;
      if (pRight === '' && pLeft === '') continue;

      for (let x = xMin; x <= xMax; x++) {
        const pFront = front[r]?.[x] ?? '';
        const pBack = back[r]?.[cols - 1 - x] ?? pFront;
        if (pFront === '' && pBack === '') continue;

        // Subtle elliptical corner trim when row is >= 5 voxels wide (head/hair/torso)
        if (rx >= 2.5 && rz >= 2.5) {
          const nx = (x - cx) / (rx + 0.35);
          const nz = (z - cz) / (rz + 0.35);
          if (nx * nx + nz * nz > 1.18) continue;
        }

        // Color assignment from closest visible orthographic face (GazPrash QUAD rule)
        const dFront = zMax - z;
        const dBack = z - zMin;
        const dLeft = x - xMin;
        const dRight = xMax - x;
        const minFace = Math.min(dFront, dBack, dLeft, dRight);

        let chosen = pFront || pBack || pRight || pLeft;
        if (minFace === dFront && pFront) chosen = pFront;
        else if (minFace === dBack && pBack) chosen = pBack;
        else if (minFace === dRight && pRight) chosen = pRight;
        else if (minFace === dLeft && pLeft) chosen = pLeft;

        voxels[(y * gz + z) * cols + x] = chosen;
      }
    }
  }

  return meshVoxelGridWithVertexAo(cols, rows, gz, voxels, VOXEL);
}

// ── Camera-Relative Sprite Helper (Preserved for tests & fallback) ───────────

const DIR_TO_CW: Record<DirectionVal, number> = {
  [Direction.DOWN]: 0,
  [Direction.LEFT]: 1,
  [Direction.UP]: 2,
  [Direction.RIGHT]: 3,
};

const CW_TO_DIR: readonly DirectionVal[] = [
  Direction.DOWN,
  Direction.LEFT,
  Direction.UP,
  Direction.RIGHT,
];

export function resolveCameraRelativeDirection(
  worldDir: DirectionVal,
  cameraAzimuthRad: number,
): DirectionVal {
  const camQuadrant = ((Math.round(cameraAzimuthRad / (Math.PI / 2)) % 4) + 4) % 4;
  const relIdx = (((DIR_TO_CW[worldDir] - camQuadrant) % 4) + 4) % 4;
  return CW_TO_DIR[relIdx] ?? Direction.DOWN;
}

export class VoxelGeometryCache {
  private spriteCache = new Map<SpriteData, Map<string, THREE.BufferGeometry>>();
  private quadCache = new WeakMap<SpriteData, THREE.BufferGeometry>();
  private allGeometries: THREE.BufferGeometry[] = [];
  private emptyGeo = new THREE.BufferGeometry();

  get(sprite: SpriteData, opts: VoxelMeshOptions = {}): THREE.BufferGeometry {
    let sub = this.spriteCache.get(sprite);
    if (!sub) {
      sub = new Map();
      this.spriteCache.set(sprite, sub);
    }
    const key = `${opts.depthVoxels ?? 3}:${opts.anchorX ?? 'center'}:${opts.mirrorX ? 1 : 0}`;
    const hit = sub.get(key);
    if (hit) return hit;

    const built = buildCulledGreedySpriteGeometry(sprite, opts) ?? this.emptyGeo;
    sub.set(key, built);
    if (built !== this.emptyGeo) this.allGeometries.push(built);
    return built;
  }

  getEdt(sprite: SpriteData, maxHalfDepth = 3): THREE.BufferGeometry {
    let sub = this.spriteCache.get(sprite);
    if (!sub) {
      sub = new Map();
      this.spriteCache.set(sprite, sub);
    }
    const key = `edt:${maxHalfDepth}`;
    const hit = sub.get(key);
    if (hit) return hit;

    const built = buildEdtInflatedSpriteGeometry(sprite, maxHalfDepth) ?? this.emptyGeo;
    sub.set(key, built);
    if (built !== this.emptyGeo) this.allGeometries.push(built);
    return built;
  }

  getQuadCharacter(
    front: SpriteData,
    back: SpriteData,
    right: SpriteData,
    left?: SpriteData,
  ): THREE.BufferGeometry {
    const hit = this.quadCache.get(front);
    if (hit) return hit;
    const built = buildQuadCarvedCharacterGeometry(front, back, right, left) ?? this.emptyGeo;
    this.quadCache.set(front, built);
    if (built !== this.emptyGeo) this.allGeometries.push(built);
    return built;
  }

  disposeAll(): void {
    for (const g of this.allGeometries) g.dispose();
    this.allGeometries.length = 0;
    this.spriteCache.clear();
    this.emptyGeo.dispose();
  }
}

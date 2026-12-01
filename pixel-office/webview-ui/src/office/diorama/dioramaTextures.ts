import * as THREE from 'three';

import type { ColorValue } from '../../components/ui/types.js';
import { DIORAMA_PALETTE, TILE_SIZE } from '../../constants.js';
import { getColorizedFloorSprite } from '../floorTiles.js';
import type { SpriteData } from '../types.js';

export interface PbrTexturePair {
  map: THREE.DataTexture;
  normalMap: THREE.DataTexture;
}

const floorTextureCache = new Map<string, PbrTexturePair>();
const spriteTextureCache = new WeakMap<SpriteData, THREE.DataTexture>();
let plasterWallPair: PbrTexturePair | null = null;
let whiteboardTex: THREE.DataTexture | null = null;
let clockFaceTex: THREE.DataTexture | null = null;
const codeScreenCache = new Map<number, THREE.DataTexture>();

function hexNumToRgbBytes(hex: number): [number, number, number] {
  return [(hex >> 16) & 0xff, (hex >> 8) & 0xff, hex & 0xff];
}

function parseHexStrToRgbaBytes(raw: string): [number, number, number, number] {
  if (!raw || raw.length < 7) return [0, 0, 0, 0];
  const r = parseInt(raw.slice(1, 3), 16);
  const g = parseInt(raw.slice(3, 5), 16);
  const b = parseInt(raw.slice(5, 7), 16);
  const a = raw.length === 9 ? parseInt(raw.slice(7, 9), 16) : 255;
  return [
    Number.isNaN(r) ? 180 : r,
    Number.isNaN(g) ? 160 : g,
    Number.isNaN(b) ? 140 : b,
    Number.isNaN(a) ? 255 : a,
  ];
}

function hash2d(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

function buildNormalMapFromHeight(
  heightField: Float32Array,
  w: number,
  h: number,
  strength: number,
  repeat: boolean,
): THREE.DataTexture {
  const data = new Uint8Array(w * h * 4);
  const sampleH = (x: number, y: number): number => {
    const sx = repeat ? ((x % w) + w) % w : Math.max(0, Math.min(w - 1, x));
    const sy = repeat ? ((y % h) + h) % h : Math.max(0, Math.min(h - 1, y));
    return heightField[sy * w + sx] ?? 0.5;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const hl = sampleH(x - 1, y);
      const hr = sampleH(x + 1, y);
      const hd = sampleH(x, y - 1);
      const hu = sampleH(x, y + 1);
      let nx = (hl - hr) * strength;
      let ny = (hd - hu) * strength;
      let nz = 1.0;
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * w + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Upscales the exact 16x16 colorized 2D floor tile pattern 8x (128x128) with:
 * - Cozy sunlit albedo lift (preserving exact 2D zone hue, saturation & pattern)
 * - Subtle micro wood-grain / stone texture variation
 * - Tangent-space normal map derived from plank/tile bevel luminance
 */
export function getFloorZoneTextureSet(
  tileType: number,
  colorVal: ColorValue | null | undefined,
): PbrTexturePair {
  const c = colorVal ?? { h: 0, s: 0, b: 0, c: 0 };
  const key = `${tileType}:${c.h}:${c.s}:${c.b}:${c.c}:${c.colorize ? 1 : 0}`;
  const cached = floorTextureCache.get(key);
  if (cached) return cached;

  const sprite = getColorizedFloorSprite(tileType, c);
  const scale = 8;
  const size = TILE_SIZE * scale; // 128x128
  const rgba = new Uint8Array(size * size * 4);
  const heightField = new Float32Array(size * size);

  for (let py = 0; py < size; py++) {
    // Flip Y so UV v=0..1 matches sprite row 15..0 cleanly
    const sr = Math.min(TILE_SIZE - 1, Math.floor((size - 1 - py) / scale));
    const subY = py % scale;
    for (let px = 0; px < size; px++) {
      const sc = Math.min(TILE_SIZE - 1, Math.floor(px / scale));
      const subX = px % scale;
      const raw = sprite[sr]?.[sc] ?? '';
      const [r0, g0, b0] =
        raw !== '' ? parseHexStrToRgbaBytes(raw) : hexNumToRgbBytes(DIORAMA_PALETTE.woodWarm);

      // Lift dark 2D canvas floor brightness into sunlit cozy diorama range while keeping exact hue/pattern
      const lift = (v: number): number => {
        const norm = v / 255;
        const lifted = Math.pow(norm, 0.72) * 0.88 + 0.1;
        return Math.min(255, Math.max(0, Math.round(lifted * 255)));
      };

      const grain = (hash2d(px, py >> 2, tileType * 17) - 0.5) * 8;
      // Soft bevel near pixel-pattern transitions
      const edgeMicro = subX === 0 || subY === 0 ? -4 : subX === scale - 1 ? 2 : 0;

      const rr = Math.max(0, Math.min(255, Math.round(lift(r0) + grain + edgeMicro)));
      const gg = Math.max(0, Math.min(255, Math.round(lift(g0) + grain + edgeMicro)));
      const bb = Math.max(0, Math.min(255, Math.round(lift(b0) + grain + edgeMicro)));

      const outIdx = (py * size + px) * 4;
      rgba[outIdx] = rr;
      rgba[outIdx + 1] = gg;
      rgba[outIdx + 2] = bb;
      rgba[outIdx + 3] = 255;

      const lum = (0.299 * rr + 0.587 * gg + 0.114 * bb) / 255;
      heightField[py * size + px] = lum;
    }
  }

  const map = new THREE.DataTexture(rgba, size, size, THREE.RGBAFormat);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;

  const normalMap = buildNormalMapFromHeight(heightField, size, size, 2.2, true);
  const pair: PbrTexturePair = { map, normalMap };
  floorTextureCache.set(key, pair);
  return pair;
}

/**
 * Warm mottled cream architectural plaster texture + subtle plaster normal map.
 */
export function getPlasterWallTextureSet(): PbrTexturePair {
  if (plasterWallPair) return plasterWallPair;
  const size = 64;
  const rgba = new Uint8Array(size * size * 4);
  const heightField = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n1 = hash2d(x >> 1, y >> 1, 101);
      const n2 = hash2d(x, y, 203);
      const delta = (n1 * 0.65 + n2 * 0.35 - 0.5) * 10;
      const idx = (y * size + x) * 4;
      const v = Math.max(232, Math.min(255, Math.round(246 + delta)));
      rgba[idx] = v;
      rgba[idx + 1] = Math.max(226, v - 3);
      rgba[idx + 2] = Math.max(218, v - 8);
      rgba[idx + 3] = 255;
      heightField[y * size + x] = 0.5 + delta / 40;
    }
  }

  const map = new THREE.DataTexture(rgba, size, size, THREE.RGBAFormat);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;

  const normalMap = buildNormalMapFromHeight(heightField, size, size, 1.15, true);
  plasterWallPair = { map, normalMap };
  return plasterWallPair;
}

/**
 * Converts any 2D SpriteData (paintings, carpets, custom icons) into a crisp NearestFilter DataTexture.
 */
export function getSpriteDataTexture(sprite: SpriteData): THREE.DataTexture {
  const hit = spriteTextureCache.get(sprite);
  if (hit) return hit;

  const h = sprite.length;
  const w = h > 0 ? (sprite[0]?.length ?? 1) : 1;
  const rgba = new Uint8Array(w * h * 4);

  for (let r = 0; r < h; r++) {
    const py = h - 1 - r;
    for (let c = 0; c < w; c++) {
      const px = sprite[r]?.[c] ?? '';
      const idx = (py * w + c) * 4;
      if (px === '') {
        rgba[idx + 3] = 0;
      } else {
        const [rr, gg, bb, aa] = parseHexStrToRgbaBytes(px);
        rgba[idx] = rr;
        rgba[idx + 1] = gg;
        rgba[idx + 2] = bb;
        rgba[idx + 3] = aa;
      }
    }
  }

  const tex = new THREE.DataTexture(rgba, w, h, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  spriteTextureCache.set(sprite, tex);
  return tex;
}

/**
 * Crisp dark-mode IDE / Analytics dashboard screen DataTexture for 3D PC monitors.
 */
export function getLiveCodeScreenTexture(seed = 0): THREE.DataTexture {
  const key = seed % 6;
  const hit = codeScreenCache.get(key);
  if (hit) return hit;

  const w = 64;
  const h = 40;
  const rgba = new Uint8Array(w * h * 4);
  const bg = hexNumToRgbBytes(DIORAMA_PALETTE.screenOff);
  const topBar = hexNumToRgbBytes(DIORAMA_PALETTE.metalDark);
  const accents = DIORAMA_PALETTE.bookSpinePalette.map(hexNumToRgbBytes);

  const setPx = (x: number, y: number, rgb: [number, number, number]) => {
    if (x < 0 || x >= w || y < 0 || y >= h) return;
    const py = h - 1 - y;
    const idx = (py * w + x) * 4;
    rgba[idx] = rgb[0];
    rgba[idx + 1] = rgb[1];
    rgba[idx + 2] = rgb[2];
    rgba[idx + 3] = 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      setPx(x, y, y < 5 ? topBar : bg);
    }
  }

  // Traffic-light window dots
  setPx(3, 2, accents[1]!);
  setPx(6, 2, accents[2]!);
  setPx(9, 2, accents[3]!);

  // Left sidebar + code lines + right mini chart
  for (let row = 0; row < 8; row++) {
    const y = 8 + row * 4;
    const indent = (hash2d(row, key, 11) > 0.45 ? 4 : 0) + 8;
    const len = 10 + Math.floor(hash2d(row, key, 29) * 22);
    const colRgb = accents[(row + key) % accents.length]!;
    for (let x = indent; x < Math.min(42, indent + len); x++) {
      setPx(x, y, colRgb);
      setPx(x, y + 1, colRgb);
    }
  }

  // Right metric bar chart
  for (let bIdx = 0; bIdx < 4; bIdx++) {
    const bx = 46 + bIdx * 4;
    const bh = 6 + Math.floor(hash2d(bIdx, key, 71) * 18);
    const barRgb = accents[(bIdx + 3 + key) % accents.length]!;
    for (let y = 34 - bh; y < 34; y++) {
      setPx(bx, y, barRgb);
      setPx(bx + 1, y, barRgb);
      setPx(bx + 2, y, barRgb);
    }
  }

  const tex = new THREE.DataTexture(rgba, w, h, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  codeScreenCache.set(key, tex);
  return tex;
}

/**
 * Kanban & OKR sprint board texture for the North-wall WHITEBOARD.
 */
export function getWhiteboardTexture(): THREE.DataTexture {
  if (whiteboardTex) return whiteboardTex;
  const w = 96;
  const h = 56;
  const rgba = new Uint8Array(w * h * 4);
  const paper = hexNumToRgbBytes(DIORAMA_PALETTE.whitePaper);
  const grid = hexNumToRgbBytes(DIORAMA_PALETTE.metalLight);
  const ink = hexNumToRgbBytes(DIORAMA_PALETTE.metalDark);
  const noteYellow = hexNumToRgbBytes(DIORAMA_PALETTE.creamNote);
  const accents = DIORAMA_PALETTE.bookSpinePalette.map(hexNumToRgbBytes);

  const setPx = (x: number, y: number, rgb: [number, number, number]) => {
    if (x < 0 || x >= w || y < 0 || y >= h) return;
    const py = h - 1 - y;
    const idx = (py * w + x) * 4;
    rgba[idx] = rgb[0];
    rgba[idx + 1] = rgb[1];
    rgba[idx + 2] = rgb[2];
    rgba[idx + 3] = 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const isColLine = x === 32 || x === 64;
      const isHeaderLine = y === 10;
      setPx(x, y, isColLine || isHeaderLine ? grid : paper);
    }
  }

  // Column header bars
  for (let col = 0; col < 3; col++) {
    const hdrRgb = accents[(col + 3) % accents.length]!;
    for (let x = col * 32 + 5; x < col * 32 + 26; x++) {
      for (let y = 4; y <= 6; y++) setPx(x, y, hdrRgb);
    }
  }

  // Sticky notes in the 3 Kanban columns
  const notes: ReadonlyArray<[number, number, [number, number, number]]> = [
    [6, 15, noteYellow],
    [18, 15, accents[4]!],
    [6, 28, accents[6]!],
    [37, 15, noteYellow],
    [49, 15, accents[3]!],
    [37, 29, noteYellow],
    [69, 15, accents[3]!],
    [81, 15, accents[3]!],
    [69, 28, accents[4]!],
  ];
  for (const [nx, ny, nRgb] of notes) {
    for (let dy = 0; dy < 9; dy++) {
      for (let dx = 0; dx < 9; dx++) {
        setPx(nx + dx, ny + dy, dy === 2 && dx >= 1 && dx <= 7 ? ink : nRgb);
      }
    }
  }

  const tex = new THREE.DataTexture(rgba, w, h, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  whiteboardTex = tex;
  return tex;
}

/**
 * Crisp analog wall clock face texture.
 */
export function getClockFaceTexture(): THREE.DataTexture {
  if (clockFaceTex) return clockFaceTex;
  const size = 48;
  const rgba = new Uint8Array(size * size * 4);
  const face = hexNumToRgbBytes(DIORAMA_PALETTE.whitePaper);
  const tick = hexNumToRgbBytes(DIORAMA_PALETTE.metalDark);
  const redHand = hexNumToRgbBytes(DIORAMA_PALETTE.bookSpinePalette[1]!);
  const cx = (size - 1) * 0.5;
  const cy = (size - 1) * 0.5;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const py = size - 1 - y;
      const idx = (py * size + x) * 4;
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      let rgb = face;
      if (dist > 20.5) {
        rgb = tick;
      } else if (dist > 17.2 && (Math.abs(dx) < 1.3 || Math.abs(dy) < 1.3)) {
        rgb = tick;
      } else if (Math.abs(dx) < 1.3 && dy < 1 && dy > -12) {
        rgb = tick; // 12 o'clock minute hand
      } else if (Math.abs(dy - dx * 0.55) < 1.2 && dx > -1 && dx < 10) {
        rgb = tick; // ~2 o'clock hour hand
      } else if (Math.abs(dx + dy * 0.8) < 0.9 && dy >= 0 && dy < 14) {
        rgb = redHand; // second hand
      } else if (dist < 2.2) {
        rgb = redHand;
      }
      rgba[idx] = rgb[0];
      rgba[idx + 1] = rgb[1];
      rgba[idx + 2] = rgb[2];
      rgba[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(rgba, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  clockFaceTex = tex;
  return tex;
}

import * as THREE from 'three';

import type { FaceExpressionState } from './characterFaceOverlay.js';
import { attachCozyClayRimShader } from './cozyClayMaterials.js';
import { meshVoxelGridWithVertexAo } from './voxelMesher.js';

/** Unified voxel cube size (in world tiles) so every body part, hair curl, and accessory shares 1:1 grid crisply. */
export const VOXEL_CHAR_UNIT = 0.048;
export const VOXEL_PET_UNIT = 0.042;

/** Ergonomic seating constants calibrated against ERGONOMIC_3D (chairSeatTopY=0.42, deskUndersideY=0.60, keyboardY=0.675). */
export const VOXEL_ERGONOMICS = {
  /** Hip pivot Y while standing (6 voxels tall legs -> soles sit flush at y=0.000) */
  hipY: 6 * VOXEL_CHAR_UNIT,
  /** Body lift while seated so horizontal 3-voxel-thick thighs rest cleanly ON TOP of y=0.42 chair cushion */
  seatedBodyLiftY: 0.204,
  /** Seated shoulder height in world tiles: seatedBodyLiftY + 12*VOXEL_CHAR_UNIT = 0.780 */
  seatedShoulderY: 0.204 + 12 * VOXEL_CHAR_UNIT,
  /** Horizontal shoulder half-span in world tiles */
  shoulderHalfX: 5 * VOXEL_CHAR_UNIT,
  /** Effective arm reach from shoulder pivot to fingertip in world tiles */
  armReachWorld: 8.5 * VOXEL_CHAR_UNIT,
} as const;

type VoxelHairStyle =
  | 'spiky'
  | 'swept'
  | 'purpleBun'
  | 'spaceBuns'
  | 'sleekPart'
  | 'backBun'
  | 'ponytail'
  | 'neatPart'
  | 'techPonytail';

type VoxelAccessory =
  | 'leadStar'
  | 'labGoggles'
  | 'roundGlassesScarf'
  | 'pinkBeret'
  | 'roundGlasses'
  | 'goldBadge'
  | 'cskhHeadset'
  | 'roundGlassesTie'
  | 'studioHeadphones';

export interface VoxelRoleProfile {
  roleIdx: number;
  skin: string;
  skinShade: string;
  hair: string;
  hairShade: string;
  hairStyle: VoxelHairStyle;
  headband?: string;
  shirt: string;
  shirtAccent: string;
  tie?: string;
  pants: string;
  shoes: string;
  handColor?: string;
  accessory: VoxelAccessory;
}

/**
 * 9 distinct handcrafted 3D Pixel (MagicaVoxel-style) role designs matching all 9 canonical
 * VN AI Office staff identities and their Chibi 3D counterparts.
 */
export const VOXEL_ROLE_PROFILES: readonly VoxelRoleProfile[] = [
  {
    // 01. Trợ Lý Điều Hành (LEAD)
    roleIdx: 1,
    skin: '#f3c6a0',
    skinShade: '#e3b088',
    hair: '#c8844c',
    hairShade: '#9e6234',
    hairStyle: 'spiky',
    shirt: '#2c384e',
    shirtAccent: '#f4f0e8',
    tie: '#c8424b',
    pants: '#232c3e',
    shoes: '#352a26',
    accessory: 'leadStar',
  },
  {
    // 02. Nghiên Cứu
    roleIdx: 2,
    skin: '#f4c7a4',
    skinShade: '#e2b18c',
    hair: '#b9653c',
    hairShade: '#8f4826',
    hairStyle: 'swept',
    shirt: '#ebe7df',
    shirtAccent: '#4fa3a5',
    pants: '#465466',
    shoes: '#38302d',
    handColor: '#3a3f4a',
    accessory: 'labGoggles',
  },
  {
    // 03. Content & Đa Kênh
    roleIdx: 3,
    skin: '#e8b38c',
    skinShade: '#d49d76',
    hair: '#695ca8',
    hairShade: '#50448a',
    hairStyle: 'purpleBun',
    headband: '#e86f4c',
    shirt: '#4d76c4',
    shirtAccent: '#e57c66',
    pants: '#34476b',
    shoes: '#3f3548',
    accessory: 'roundGlassesScarf',
  },
  {
    // 04. Thiết Kế & Media
    roleIdx: 4,
    skin: '#f6cca9',
    skinShade: '#e4b590',
    hair: '#dfb078',
    hairShade: '#c4925a',
    hairStyle: 'spaceBuns',
    shirt: '#f2e6d8',
    shirtAccent: '#d96984',
    pants: '#586985',
    shoes: '#6e4942',
    accessory: 'pinkBeret',
  },
  {
    // 05. Quảng Cáo
    roleIdx: 5,
    skin: '#e5af84',
    skinShade: '#cf986d',
    hair: '#32353d',
    hairShade: '#22242a',
    hairStyle: 'sleekPart',
    shirt: '#4ea876',
    shirtAccent: '#e27b47',
    pants: '#3d5148',
    shoes: '#3a2f2a',
    accessory: 'roundGlasses',
  },
  {
    // 06. SP & Copywriter
    roleIdx: 6,
    skin: '#f3c5a1',
    skinShade: '#e0af89',
    hair: '#d58c56',
    hairShade: '#b36e3d',
    hairStyle: 'backBun',
    shirt: '#8b7cc2',
    shirtAccent: '#f5efe6',
    pants: '#474363',
    shoes: '#473633',
    accessory: 'goldBadge',
  },
  {
    // 07. Chốt Sale
    roleIdx: 7,
    skin: '#f0be96',
    skinShade: '#dca67e',
    hair: '#a65336',
    hairShade: '#803b24',
    hairStyle: 'ponytail',
    shirt: '#39465c',
    shirtAccent: '#e69856',
    pants: '#2b3445',
    shoes: '#362c28',
    accessory: 'cskhHeadset',
  },
  {
    // 08. Kế Toán & ROI
    roleIdx: 8,
    skin: '#dc9f74',
    skinShade: '#c6885d',
    hair: '#3b3330',
    hairShade: '#282220',
    hairStyle: 'neatPart',
    shirt: '#457c63',
    shirtAccent: '#f2eee6',
    tie: '#3b73b5',
    pants: '#34414e',
    shoes: '#332924',
    accessory: 'roundGlassesTie',
  },
  {
    // 09. Kỹ Thuật (Tech)
    roleIdx: 9,
    skin: '#f1c39f',
    skinShade: '#dfa983',
    hair: '#2a2e38',
    hairShade: '#1c1f26',
    hairStyle: 'techPonytail',
    shirt: '#384457',
    shirtAccent: '#48b8d0',
    pants: '#28303e',
    shoes: '#2d323b',
    accessory: 'studioHeadphones',
  },
] as const;

export interface ArticulatedVoxelActor {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  torsoGroup: THREE.Group;
  headPivot: THREE.Group;
  armLeftPivot: THREE.Group;
  armRightPivot: THREE.Group;
  legLeftPivot: THREE.Group;
  legRightPivot: THREE.Group;
  antennaTip: THREE.Mesh | null;
  updateFace: (state: FaceExpressionState, blinking: boolean) => void;
  dispose: () => void;
}

export interface ArticulatedVoxelPet {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  legs: THREE.Group[];
  tailPivot: THREE.Group;
  dispose: () => void;
}

class VoxelGridBuilder {
  readonly gx: number;
  readonly gy: number;
  readonly gz: number;
  readonly data: string[];

  constructor(gx: number, gy: number, gz: number) {
    this.gx = gx;
    this.gy = gy;
    this.gz = gz;
    this.data = new Array<string>(gx * gy * gz).fill('');
  }

  set(x: number, y: number, z: number, color: string): void {
    const ix = Math.round(x);
    const iy = Math.round(y);
    const iz = Math.round(z);
    if (ix < 0 || ix >= this.gx || iy < 0 || iy >= this.gy || iz < 0 || iz >= this.gz) return;
    this.data[(iy * this.gz + iz) * this.gx + ix] = color;
  }

  clear(x: number, y: number, z: number): void {
    this.set(x, y, z, '');
  }

  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: string): void {
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          this.set(x, y, z, color);
        }
      }
    }
  }

  toGeometry(voxelSize: number, opts?: { groundAo?: boolean; offsetY?: number; offsetZ?: number }): THREE.BufferGeometry {
    return (
      meshVoxelGridWithVertexAo(this.gx, this.gy, this.gz, this.data, voxelSize, {
        groundAo: opts?.groundAo ?? false,
        offsetY: opts?.offsetY ?? 0,
        offsetZ: opts?.offsetZ ?? 0,
      }) ?? new THREE.BufferGeometry()
    );
  }
}

interface PixelCanvas2DLike {
  fillStyle: string;
  clearRect(x: number, y: number, w: number, h: number): void;
  fillRect(x: number, y: number, w: number, h: number): void;
}

interface PixelCanvasLike {
  width: number;
  height: number;
  getContext(type: '2d'): PixelCanvas2DLike | null;
}

const FACE_GRID_W = 20;
const FACE_GRID_H = 18;

function drawVoxelFacePixels(
  ctx: PixelCanvas2DLike,
  state: FaceExpressionState,
  blinking: boolean,
  isRobot: boolean,
): void {
  ctx.clearRect(0, 0, FACE_GRID_W, FACE_GRID_H);

  if (isRobot) {
    // Dark glossy visor frame
    ctx.fillStyle = '#1b2434';
    ctx.fillRect(3, 5, 14, 7);
    if (blinking) {
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(5, 8, 3, 1);
      ctx.fillRect(12, 8, 3, 1);
    } else if (state === 'done') {
      ctx.fillStyle = '#fde047';
      ctx.fillRect(5, 7, 3, 1);
      ctx.fillRect(5, 8, 1, 1);
      ctx.fillRect(7, 8, 1, 1);
      ctx.fillRect(12, 7, 3, 1);
      ctx.fillRect(12, 8, 1, 1);
      ctx.fillRect(14, 8, 1, 1);
    } else {
      ctx.fillStyle = state === 'waiting' ? '#fbbf24' : '#38bdf8';
      ctx.fillRect(5, 7, 3, 3);
      ctx.fillRect(12, 7, 3, 3);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(6, 7, 1, 1);
      ctx.fillRect(13, 7, 1, 1);
    }
    return;
  }

  // Soft pastel rosy pixel cheeks (cleanly below glasses rim at voxel y=2 -> canvas y=12..14)
  ctx.fillStyle = state === 'done' ? 'rgba(247, 127, 149, 0.74)' : 'rgba(247, 134, 154, 0.54)';
  ctx.fillRect(2, 12, 3, 2);
  ctx.fillRect(15, 12, 3, 2);

  // Cute pixel eyes aligned 1:1 with voxel glasses openings (x=4..6 & 14..16, y=8..10)
  if (blinking) {
    ctx.fillStyle = '#251e2e';
    ctx.fillRect(4, 9, 2, 1);
    ctx.fillRect(14, 9, 2, 1);
  } else if (state === 'done') {
    // Joyful ^ ^ pixel eyes + warm sparkle
    ctx.fillStyle = '#251e2e';
    ctx.fillRect(4, 9, 1, 1);
    ctx.fillRect(5, 8, 1, 1);
    ctx.fillRect(6, 9, 1, 1);
    ctx.fillRect(13, 9, 1, 1);
    ctx.fillRect(14, 8, 1, 1);
    ctx.fillRect(15, 9, 1, 1);
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(17, 4, 2, 2);
  } else {
    // Crisp dark chibi eyes (2x2 aligned inside voxel lens opening) + 1px specular catchlight
    ctx.fillStyle = '#241d2e';
    ctx.fillRect(4, 8, 2, 2);
    ctx.fillRect(14, 8, 2, 2);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(5, 8, 1, 1);
    ctx.fillRect(15, 8, 1, 1);
  }

  // Subtle cute mouth pixel centered below eyes
  if (state === 'done' || state === 'walking') {
    ctx.fillStyle = '#c86a62';
    ctx.fillRect(9, 13, 2, 1);
  } else if (state === 'waiting') {
    ctx.fillStyle = '#b86862';
    ctx.fillRect(9, 13, 2, 2);
    // Surprised raised brows + blue pixel teardrop
    ctx.fillStyle = '#382e44';
    ctx.fillRect(4, 5, 2, 1);
    ctx.fillRect(14, 5, 2, 1);
    ctx.fillStyle = '#60a5fa';
    ctx.fillRect(17, 5, 2, 3);
  } else if (state === 'working') {
    // Focused pixel brows cleanly above glasses rim (y=5..6)
    ctx.fillStyle = 'rgba(42, 34, 52, 0.78)';
    ctx.fillRect(4, 5, 2, 1);
    ctx.fillRect(6, 6, 1, 1);
    ctx.fillRect(14, 5, 2, 1);
    ctx.fillRect(13, 6, 1, 1);
  }
}

function createVoxelFacePlate(isRobot: boolean): {
  mesh: THREE.Mesh;
  update: (state: FaceExpressionState, blinking: boolean) => void;
  dispose: () => void;
} {
  let canvas: PixelCanvasLike | null = null;
  let ctx: PixelCanvas2DLike | null = null;
  let texture: THREE.Texture;

  const doc = (globalThis as { document?: { createElement: (tag: string) => PixelCanvasLike } })
    .document;
  if (doc) {
    canvas = doc.createElement('canvas');
    canvas.width = FACE_GRID_W;
    canvas.height = FACE_GRID_H;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      ctx = null;
    }
  }

  if (canvas && ctx) {
    drawVoxelFacePixels(ctx, 'idle', false, isRobot);
    const cTex = new THREE.CanvasTexture(
      canvas as unknown as ConstructorParameters<typeof THREE.CanvasTexture>[0],
    );
    cTex.colorSpace = THREE.SRGBColorSpace;
    cTex.magFilter = THREE.NearestFilter;
    cTex.minFilter = THREE.NearestFilter;
    cTex.generateMipmaps = false;
    cTex.needsUpdate = true;
    texture = cTex;
  } else {
    const empty = new Uint8Array(4 * 4 * 4);
    const dTex = new THREE.DataTexture(empty, 4, 4, THREE.RGBAFormat);
    dTex.colorSpace = THREE.SRGBColorSpace;
    dTex.needsUpdate = true;
    texture = dTex;
  }

  const geo = new THREE.PlaneGeometry(10 * VOXEL_CHAR_UNIT, 9 * VOXEL_CHAR_UNIT);
  const mat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'vn-voxel-face-plate';
  mesh.renderOrder = 14;

  let lastState: FaceExpressionState = 'idle';
  let lastBlink = false;

  return {
    mesh,
    update(state: FaceExpressionState, blinking: boolean) {
      if (lastState === state && lastBlink === blinking) return;
      lastState = state;
      lastBlink = blinking;
      if (ctx) {
        drawVoxelFacePixels(ctx, state, blinking, isRobot);
        texture.needsUpdate = true;
      }
    },
    dispose() {
      geo.dispose();
      mat.dispose();
      texture.dispose();
    },
  };
}

/**
 * Shared Cozy Soft Clay Voxel material: crisp matte finish with warm Fresnel rim
 * and stencil write = 2 so characters keep clean behind-wall silhouettes.
 */
export function createCozyVoxelMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.0,
    envMapIntensity: 0.22,
    stencilWrite: true,
    stencilRef: 2,
    stencilFunc: THREE.AlwaysStencilFunc,
    stencilZPass: THREE.ReplaceStencilOp,
  });
  attachCozyClayRimShader(mat, 0.12);
  return mat;
}

export function selectVoxelRoleProfile(agentId: number): VoxelRoleProfile {
  const idx = (Math.abs(agentId) - 1) % VOXEL_ROLE_PROFILES.length;
  return VOXEL_ROLE_PROFILES[idx] ?? VOXEL_ROLE_PROFILES[0]!;
}

/**
 * Builds a complete, articulated, MagicaVoxel-grade 3D Pixel character rig
 * (distinct head/hair/accessory, torso, swinging arms, seated-ready legs)
 * using uniform 0.048-tile voxel cubes with warm 4-neighbor Vertex AO.
 */
export function buildArticulatedVoxelActor(
  agentId: number,
  isSubagent: boolean,
  litMat: THREE.Material,
  silMat?: THREE.Material | null,
): ArticulatedVoxelActor {
  const disposables: Array<{ dispose: () => void }> = [];
  const profile = selectVoxelRoleProfile(agentId);

  const root = new THREE.Group();
  root.name = isSubagent ? `voxel-robot-${agentId}` : `voxel-staff-${agentId}`;

  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const makeMeshPair = (geo: THREE.BufferGeometry): THREE.Group => {
    disposables.push(geo);
    const holder = new THREE.Group();
    const lit = new THREE.Mesh(geo, litMat);
    lit.castShadow = true;
    lit.receiveShadow = true;
    lit.renderOrder = 10;
    holder.add(lit);
    if (silMat) {
      const sil = new THREE.Mesh(geo, silMat);
      sil.renderOrder = 20;
      holder.add(sil);
    }
    return holder;
  };

  const V = VOXEL_CHAR_UNIT;

  // 1. LEGS (3x6x3 voxels each, hanging from hip pivot down to y = 0)
  const buildLegGeo = (): THREE.BufferGeometry => {
    const g = new VoxelGridBuilder(3, 6, 3);
    const pants = isSubagent ? '#546b82' : profile.pants;
    const shoes = isSubagent ? '#37485c' : profile.shoes;
    const sole = '#eae4d8';
    g.box(0, 2, 0, 2, 5, 2, pants);
    g.box(0, 1, 0, 2, 1, 2, shoes);
    g.box(0, 0, 0, 2, 0, 2, sole);
    return g.toGeometry(V, { offsetY: -6 * V });
  };
  const legLeftPivot = new THREE.Group();
  legLeftPivot.position.set(2 * V, VOXEL_ERGONOMICS.hipY, 0);
  legLeftPivot.add(makeMeshPair(buildLegGeo()));

  const legRightPivot = new THREE.Group();
  legRightPivot.position.set(-2 * V, VOXEL_ERGONOMICS.hipY, 0);
  legRightPivot.add(makeMeshPair(buildLegGeo()));

  // 2. TORSO (8x7x6 voxels centered on chest, bottom at hipY)
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, VOXEL_ERGONOMICS.hipY, 0);
  {
    const g = new VoxelGridBuilder(8, 7, 6);
    if (isSubagent) {
      g.box(0, 0, 1, 7, 6, 4, '#e4edf2');
      g.box(1, 1, 5, 6, 5, 5, '#59b5c8');
      g.box(2, 2, 5, 5, 4, 5, '#253347');
      g.set(3, 3, 5, '#38bdf8');
      g.set(4, 3, 5, '#38bdf8');
    } else {
      // Main torso block (z=1..4, front relief on z=5)
      g.box(0, 0, 1, 7, 6, 4, profile.shirt);
      // Belt / waist trim
      g.box(0, 0, 1, 7, 0, 4, profile.pants);
      // Collar / V-neck detail on front (z=4)
      g.box(2, 5, 4, 5, 6, 4, profile.shirtAccent);
      g.box(3, 4, 4, 4, 5, 4, profile.shirtAccent);

      if (profile.tie) {
        g.box(3, 1, 5, 4, 4, 5, profile.tie);
        g.set(3, 5, 5, profile.tie);
      }

      if (profile.accessory === 'leadStar') {
        g.set(5, 4, 5, '#f2c14e');
      } else if (profile.accessory === 'roundGlassesScarf') {
        // Cozy coral voxel scarf wrapped around upper neck
        g.box(0, 5, 0, 7, 6, 5, '#e57c66');
        g.box(1, 3, 5, 2, 4, 5, '#e57c66');
      } else if (profile.accessory === 'goldBadge') {
        g.box(5, 3, 5, 6, 4, 5, '#f8fafc');
        g.set(5, 5, 5, '#f2c14e');
      } else if (profile.roleIdx === 2) {
        // White lab coat inner teal shirt strip
        g.box(3, 1, 4, 4, 5, 4, profile.shirtAccent);
        g.box(5, 3, 5, 6, 4, 5, '#f8fafc');
      } else if (profile.roleIdx === 5) {
        // Warm orange overall straps
        g.box(1, 1, 5, 1, 5, 5, profile.shirtAccent);
        g.box(6, 1, 5, 6, 5, 5, profile.shirtAccent);
      } else if (profile.roleIdx === 4 || profile.roleIdx === 7) {
        // Neat lanyard ID badge on chest
        g.box(5, 2, 5, 6, 4, 5, '#f8fafc');
        g.set(5, 5, 5, profile.shirtAccent);
      }
    }
    torsoGroup.add(makeMeshPair(g.toGeometry(V)));
  }

  // 3. ARMS (3x9x3 voxels hanging from shoulder pivot, exact reach 0.408 tiles to keyboard!)
  const buildArmGeo = (): THREE.BufferGeometry => {
    const g = new VoxelGridBuilder(3, 9, 3);
    const sleeve = isSubagent ? '#d4e2ea' : profile.shirt;
    const cuff = isSubagent ? '#59b5c8' : profile.shirtAccent;
    const hand = isSubagent ? '#41556b' : (profile.handColor ?? profile.skin);
    g.box(0, 4, 0, 2, 8, 2, sleeve);
    g.box(0, 3, 0, 2, 3, 2, cuff);
    g.box(0, 0, 0, 2, 2, 2, hand);
    return g.toGeometry(V, { offsetY: -8 * V });
  };
  const armLeftPivot = new THREE.Group();
  armLeftPivot.position.set(VOXEL_ERGONOMICS.shoulderHalfX, VOXEL_ERGONOMICS.hipY + 6 * V, 0);
  armLeftPivot.add(makeMeshPair(buildArmGeo()));

  const armRightPivot = new THREE.Group();
  armRightPivot.position.set(-VOXEL_ERGONOMICS.shoulderHalfX, VOXEL_ERGONOMICS.hipY + 6 * V, 0);
  armRightPivot.add(makeMeshPair(buildArmGeo()));

  // 4. HEAD + SCULPTED 3D VOXEL HAIR + ROLE ACCESSORIES (14x14x14 grid centered around 10x9x9 face)
  const headPivot = new THREE.Group();
  headPivot.position.set(0, VOXEL_ERGONOMICS.hipY + 7 * V, 0);
  let antennaTip: THREE.Mesh | null = null;
  {
    // Grid coordinates: x in [0..13] (head core 2..11), y in [0..13] (head core 0..8), z in [0..13] (head core 2..10, +Z is face front!)
    const g = new VoxelGridBuilder(14, 14, 14);
    if (isSubagent) {
      // Cute rounded voxel robot head
      g.box(2, 0, 2, 11, 8, 10, '#eef4f7');
      // Chamfer top corners
      for (const cx of [2, 11]) {
        for (const cz of [2, 10]) {
          g.clear(cx, 8, cz);
          g.clear(cx, 0, cz);
        }
      }
      // Side ear pods
      g.box(1, 3, 5, 1, 5, 7, '#59b5c8');
      g.box(12, 3, 5, 12, 5, 7, '#59b5c8');
      // Antenna stem
      g.box(6, 9, 6, 7, 10, 7, '#64748b');

      // Glowing cyan antenna tip cube
      const tipGeo = new THREE.BoxGeometry(2 * V, 2 * V, 2 * V);
      const tipMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: new THREE.Color(0x38bdf8),
        emissiveIntensity: 1.5,
        roughness: 0.3,
      });
      disposables.push(tipGeo, tipMat);
      antennaTip = new THREE.Mesh(tipGeo, tipMat);
      antennaTip.position.set(0, 12 * V, 0);
      headPivot.add(antennaTip);
    } else {
      // Softly chamfered chubby chibi voxel head (core x=2..11, y=0..8, z=2..10)
      g.box(2, 0, 2, 11, 8, 10, profile.skin);
      // Chamfer extreme corner columns on bottom & top for cute soft chibi contour
      for (const cx of [2, 11]) {
        for (const cz of [2, 10]) {
          g.clear(cx, 0, cz);
          g.clear(cx, 8, cz);
        }
      }
      // Cute protruding 1-voxel ears on sides
      g.box(1, 3, 6, 1, 4, 7, profile.skinShade);
      g.box(12, 3, 6, 12, 4, 7, profile.skinShade);

      // Base hair cap (top y=7..9, back z=1..3, sides x=1..2 & 11..12)
      g.box(2, 7, 2, 11, 9, 10, profile.hair);
      g.box(2, 2, 1, 11, 8, 2, profile.hairShade);
      g.box(1, 5, 2, 2, 8, 8, profile.hair);
      g.box(11, 5, 2, 12, 8, 8, profile.hair);
      // Front hairline bangs (z=11 relief layer)
      g.box(2, 7, 11, 11, 8, 11, profile.hair);

      // Role-specific sculpted 3D voxel hairstyles!
      switch (profile.hairStyle) {
        case 'spiky':
          g.box(3, 10, 4, 5, 10, 9, profile.hair);
          g.box(7, 10, 3, 10, 10, 8, profile.hair);
          g.box(4, 11, 6, 6, 11, 8, profile.hairShade);
          g.set(3, 6, 11, profile.hair);
          g.set(9, 6, 11, profile.hair);
          break;
        case 'swept':
          g.box(3, 10, 3, 10, 10, 9, profile.hair);
          g.box(2, 6, 11, 5, 7, 11, profile.hair);
          g.box(9, 6, 11, 11, 7, 11, profile.hair);
          break;
        case 'purpleBun':
          // High sculpted purple bun on top + coral headband
          g.box(5, 10, 4, 8, 12, 7, profile.hair);
          g.box(6, 12, 5, 7, 12, 6, profile.hairShade);
          if (profile.headband) {
            g.box(1, 7, 7, 12, 8, 9, profile.headband);
            g.box(2, 9, 7, 11, 9, 9, profile.headband);
          }
          break;
        case 'spaceBuns':
          // Cute twin voxel space buns on left & right crown
          g.box(1, 9, 4, 3, 11, 7, profile.hair);
          g.box(10, 9, 4, 12, 11, 7, profile.hair);
          g.box(3, 6, 11, 10, 7, 11, profile.hair);
          break;
        case 'sleekPart':
          g.box(3, 10, 3, 10, 10, 9, profile.hair);
          g.box(2, 6, 11, 8, 7, 11, profile.hair);
          break;
        case 'backBun':
          g.box(5, 4, 0, 8, 7, 1, profile.hair);
          g.box(2, 6, 11, 4, 7, 11, profile.hair);
          g.box(9, 6, 11, 11, 7, 11, profile.hair);
          break;
        case 'ponytail':
        case 'techPonytail':
          // Long sculpted back ponytail + side framing locks
          g.box(5, 1, 0, 8, 6, 1, profile.hair);
          g.box(6, 0, 0, 7, 2, 0, profile.hairShade);
          g.box(1, 3, 8, 1, 6, 9, profile.hair);
          g.box(12, 3, 8, 12, 6, 9, profile.hair);
          break;
        case 'neatPart':
          g.box(3, 10, 3, 10, 10, 8, profile.hair);
          g.box(2, 6, 11, 4, 7, 11, profile.hair);
          break;
      }

      // Role-specific sculpted 3D voxel head accessories!
      const drawVoxelGlasses = (frameHex: string, lensHex?: string) => {
        // Left & right 3x3 voxel frames on z=11 (+Z front)
        for (const ox of [3, 8]) {
          g.box(ox, 3, 11, ox + 2, 5, 11, frameHex);
          if (lensHex) {
            g.set(ox + 1, 4, 11, lensHex);
          } else {
            g.clear(ox + 1, 4, 11);
          }
        }
        // Nose bridge + side temples
        g.box(6, 4, 11, 7, 4, 11, frameHex);
        g.box(1, 4, 6, 1, 4, 10, frameHex);
        g.box(12, 4, 6, 12, 4, 10, frameHex);
      };

      if (profile.accessory === 'labGoggles') {
        drawVoxelGlasses('#b7c8db');
      } else if (
        profile.accessory === 'roundGlassesScarf' ||
        profile.accessory === 'roundGlasses' ||
        profile.accessory === 'roundGlassesTie'
      ) {
        drawVoxelGlasses('#262b38');
      } else if (profile.accessory === 'pinkBeret') {
        // Tilted cozy raspberry-pink 3D voxel artist beret resting on crown
        g.box(2, 10, 3, 10, 11, 10, '#cf5374');
        g.box(3, 12, 4, 9, 12, 9, '#cf5374');
        g.set(6, 13, 6, '#96324d');
      } else if (profile.accessory === 'cskhHeadset') {
        // Over-head slim band + right ear cup + mic boom
        g.box(1, 5, 5, 1, 10, 7, '#2a3242');
        g.box(2, 10, 5, 11, 10, 7, '#2a3242');
        g.box(0, 3, 5, 1, 5, 7, '#2a3242');
        g.box(1, 2, 8, 3, 2, 11, '#2a3242');
      } else if (profile.accessory === 'studioHeadphones') {
        // Chunky over-ear studio voxel headphones + glowing cyan LED cubes!
        g.box(2, 10, 5, 11, 10, 7, '#272f40');
        g.box(1, 6, 5, 1, 10, 7, '#272f40');
        g.box(12, 6, 5, 12, 10, 7, '#272f40');
        g.box(0, 3, 4, 1, 6, 8, '#272f40');
        g.box(12, 3, 4, 13, 6, 8, '#272f40');

        // Emissive cyan LED accent cubes on outer ear cups
        const ledGeo = new THREE.BoxGeometry(0.45 * V, 2 * V, 2 * V);
        const ledMat = new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          emissive: new THREE.Color(0x38bdf8),
          emissiveIntensity: 1.55,
          roughness: 0.25,
        });
        disposables.push(ledGeo, ledMat);
        for (const sx of [-7.12 * V, 7.12 * V] as const) {
          const led = new THREE.Mesh(ledGeo, ledMat);
          led.position.set(sx, 5 * V, 0);
          headPivot.add(led);
        }
      }
    }

    // Center the head core (z=2..10 -> center z=6.5 on 14-wide grid -> shift +0.5*V on Z)
    headPivot.add(makeMeshPair(g.toGeometry(V, { offsetZ: 0.5 * V })));
  }

  // Mount crisp 1:1 nearest-neighbor pixel face plate flush on front of head core (z = +4.5*V + 0.002)
  const facePlate = createVoxelFacePlate(isSubagent);
  facePlate.mesh.position.set(0, 4.5 * V, 4.5 * V + 0.0025);
  headPivot.add(facePlate.mesh);

  bodyPivot.add(legLeftPivot, legRightPivot, torsoGroup, armLeftPivot, armRightPivot, headPivot);

  return {
    root,
    bodyPivot,
    torsoGroup,
    headPivot,
    armLeftPivot,
    armRightPivot,
    legLeftPivot,
    legRightPivot,
    antennaTip,
    updateFace: facePlate.update,
    dispose() {
      facePlate.dispose();
      for (const d of disposables) d.dispose();
    },
  };
}

/**
 * Computes exact X/Y Euler rotations (order 'YXZ') for a voxel character's hanging arms
 * so fingertips rest directly ON TOP of the desk keyboard surface (zero mid-air typing!).
 */
export function computeVoxelSeatedArmAngles(
  characterX: number,
  characterZ: number,
  facingYaw: number,
  keyboardWorldPos: THREE.Vector3,
): {
  leftRotX: number;
  leftRotY: number;
  rightRotX: number;
  rightRotY: number;
  fingertipError: number;
} {
  const dxW = keyboardWorldPos.x - characterX;
  const dzW = keyboardWorldPos.z - characterZ;
  const cosY = Math.cos(-facingYaw);
  const sinY = Math.sin(-facingYaw);
  const localX = dxW * cosY + dzW * sinY;
  const localZ = -dxW * sinY + dzW * cosY;

  const shoulderY = VOXEL_ERGONOMICS.seatedShoulderY;
  const dy = keyboardWorldPos.y - shoulderY; // negative (~ -0.105)
  const fwdDist = Math.max(0.18, localZ - 0.02);

  // Natural shoulder-width home row targets (+X = character left, -X = character right)
  const targetLeftX = localX + 0.165;
  const targetRightX = localX - 0.165;
  const dlx = targetLeftX - VOXEL_ERGONOMICS.shoulderHalfX;
  const drx = targetRightX + VOXEL_ERGONOMICS.shoulderHalfX;

  // Hanging arm points along (0, -L, 0). Rotating by pitchX < 0 around X brings it to (0, -L*cos(p), -L*sin(p)).
  // Wait: around +X, (0, -1, 0) rotated by -theta -> (0, -cos(theta), +sin(theta)).
  // To match target (horiz, dy) where dy < 0 and horiz > 0: theta = atan2(horiz, -dy) -> pitchX = -theta.
  const horizLeft = Math.hypot(dlx, fwdDist);
  const horizRight = Math.hypot(drx, fwdDist);
  const leftRotX = -Math.atan2(horizLeft, Math.max(0.02, -dy));
  const rightRotX = -Math.atan2(horizRight, Math.max(0.02, -dy));

  // Around +Y after X pitch: local +Z swings toward +X by sin(rotY) -> rotY = atan2(dx, fwdDist)
  const leftRotY = Math.atan2(dlx, fwdDist);
  const rightRotY = Math.atan2(drx, fwdDist);

  // Measure actual fingertip vs keyboard home-row target
  const L = VOXEL_ERGONOMICS.armReachWorld;
  const sinP = Math.sin(-leftRotX);
  const cosP = Math.cos(-leftRotX);
  const tipX = VOXEL_ERGONOMICS.shoulderHalfX + L * sinP * Math.sin(leftRotY);
  const tipZ = 0.02 + L * sinP * Math.cos(leftRotY);
  const tipY = shoulderY - L * cosP;
  const fingertipError = Math.hypot(tipX - targetLeftX, tipY - keyboardWorldPos.y, tipZ - localZ);

  return { leftRotX, leftRotY, rightRotX, rightRotY, fingertipError };
}

/**
 * Builds an articulated MagicaVoxel-style 3D Pixel office pet (Claudio Corgi or GitCat Tuxedo Cat)
 * with 4 trotting voxel legs, perky ears, snout, collar, and wagging voxel tail!
 */
export function buildArticulatedVoxelPet(
  petType: number,
  litMat: THREE.Material,
  silMat?: THREE.Material | null,
): ArticulatedVoxelPet {
  const disposables: Array<{ dispose: () => void }> = [];
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const V = VOXEL_PET_UNIT;
  const isCat = petType === 1;

  const fur = isCat ? '#323746' : '#e28a52';
  const furShade = isCat ? '#222633' : '#c6713c';
  const belly = '#f4eee4';
  const earInner = isCat ? '#e89ba4' : '#f2a69c';
  const collar = isCat ? '#6366f1' : '#e85d56';
  const eyeHex = isCat ? '#a3e635' : '#1f1b24';
  const noseHex = isCat ? '#f09ca6' : '#261e24';

  const makeMeshPair = (geo: THREE.BufferGeometry): THREE.Group => {
    disposables.push(geo);
    const holder = new THREE.Group();
    const lit = new THREE.Mesh(geo, litMat);
    lit.castShadow = true;
    lit.receiveShadow = true;
    lit.renderOrder = 10;
    holder.add(lit);
    if (silMat) {
      const sil = new THREE.Mesh(geo, silMat);
      sil.renderOrder = 20;
      holder.add(sil);
    }
    return holder;
  };

  // Body + Head sculpted on crisp 7x9x12 voxel grid (resting above 3-voxel-tall legs)
  const bodyGrid = new VoxelGridBuilder(7, 9, 12);
  // Torso (x=1..5, y=0..3, z=1..7)
  bodyGrid.box(1, 0, 1, 5, 3, 7, fur);
  bodyGrid.box(2, 0, 2, 4, 1, 7, belly);
  // Collar ring
  bodyGrid.box(1, 2, 7, 5, 3, 7, collar);
  // Head (x=1..5, y=2..6, z=7..10)
  bodyGrid.box(1, 2, 7, 5, 6, 10, fur);
  // Cute snout + nose on z=11
  bodyGrid.box(2, 2, 11, 4, 3, 11, isCat ? fur : belly);
  bodyGrid.set(3, 3, 11, noseHex);
  // Crisp voxel eyes on front z=10
  bodyGrid.set(2, 4, 10, eyeHex);
  bodyGrid.set(4, 4, 10, eyeHex);
  // Perky ears (y=7..8)
  bodyGrid.box(1, 7, 8, 2, 8, 9, furShade);
  bodyGrid.box(4, 7, 8, 5, 8, 9, furShade);
  bodyGrid.set(1, 7, 9, earInner);
  bodyGrid.set(5, 7, 9, earInner);

  const bodyMesh = makeMeshPair(bodyGrid.toGeometry(V));
  bodyMesh.position.y = 2.5 * V;
  bodyGroup.add(bodyMesh);

  // 4 Articulated trotting voxel legs (2x3x2 voxels each)
  const buildPetLegGeo = () => {
    const lg = new VoxelGridBuilder(2, 3, 2);
    lg.box(0, 1, 0, 1, 2, 1, furShade);
    lg.box(0, 0, 0, 1, 0, 1, belly);
    return lg.toGeometry(V, { offsetY: -2.5 * V });
  };
  const legs: THREE.Group[] = [];
  const legPositions: ReadonlyArray<[number, number]> = [
    [-1.6 * V, 2.2 * V],
    [1.6 * V, 2.2 * V],
    [-1.6 * V, -2.5 * V],
    [1.6 * V, -2.5 * V],
  ];
  for (const [lx, lz] of legPositions) {
    const lp = new THREE.Group();
    lp.position.set(lx, 2.5 * V, lz);
    lp.add(makeMeshPair(buildPetLegGeo()));
    bodyGroup.add(lp);
    legs.push(lp);
  }

  // Articulated wagging voxel tail
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 5.2 * V, -4.5 * V);
  const tg = new VoxelGridBuilder(2, isCat ? 5 : 3, 2);
  tg.box(0, 0, 0, 1, isCat ? 3 : 1, 1, fur);
  tg.box(0, isCat ? 4 : 2, 0, 1, isCat ? 4 : 2, 1, belly);
  const tailMesh = makeMeshPair(tg.toGeometry(V));
  tailMesh.rotation.x = -0.35;
  tailPivot.add(tailMesh);
  bodyGroup.add(tailPivot);

  return {
    root,
    bodyGroup,
    legs,
    tailPivot,
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}

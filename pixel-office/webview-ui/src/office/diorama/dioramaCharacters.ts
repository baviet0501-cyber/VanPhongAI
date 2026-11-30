import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

import type { DioramaCharacterStyle } from '../../constants.js';
import { DIORAMA_PALETTE, DIORAMA_SILHOUETTE_HEX } from '../../constants.js';
import { getCharacterSprite } from '../engine/characters.js';
import { getPetSpriteData } from '../engine/petEntity.js';
import type { PetSpriteFrames } from '../sprites/petSpriteData.js';
import { getCharacterSprites, getCharacterTemplatesVersion } from '../sprites/spriteData.js';
import type { Character, Direction as DirectionVal, Pet, SpriteData } from '../types.js';
import { CharacterState, Direction, TILE_SIZE } from '../types.js';
import type { VoxelGeometryCache } from './voxelMesher.js';

export interface CharacterPaletteColors {
  hairHex: number;
  skinHex: number;
  shirtHex: number;
  pantsHex: number;
  shoeHex: number;
}

function sampleRegionHex(
  sprite: SpriteData,
  rStart: number,
  rEnd: number,
  cStart: number,
  cEnd: number,
  fallback: number,
): number {
  const counts = new Map<number, number>();
  for (let r = rStart; r <= rEnd; r++) {
    const row = sprite[r];
    if (!row) continue;
    for (let c = cStart; c <= cEnd; c++) {
      const px = row[c];
      if (!px || px.length < 7) continue;
      const rv = parseInt(px.slice(1, 3), 16);
      const gv = parseInt(px.slice(3, 5), 16);
      const bv = parseInt(px.slice(5, 7), 16);
      if (Number.isNaN(rv) || Number.isNaN(gv) || Number.isNaN(bv)) continue;
      const lum = 0.299 * rv + 0.587 * gv + 0.114 * bv;
      // Skip pure 1px black outline pixels when inner colors exist
      if (lum < 16) continue;
      const hex = (rv << 16) | (gv << 8) | bv;
      counts.set(hex, (counts.get(hex) ?? 0) + 1);
    }
  }
  let bestHex = fallback;
  let bestCount = 0;
  for (const [hex, cnt] of counts) {
    if (cnt > bestCount) {
      bestCount = cnt;
      bestHex = hex;
    }
  }
  return bestHex;
}

const paletteCache = new Map<string, CharacterPaletteColors>();

/**
 * Extracts exact 1:1 hair, skin, shirt (including repeat recolor!), pants, and shoe colors
 * directly from the character's 2D 16x32 pixel sheets.
 */
export function extractCharacterPalette(palette: number, repeat: number): CharacterPaletteColors {
  const ver = getCharacterTemplatesVersion();
  const key = `${ver}:${palette}:${repeat}`;
  const cached = paletteCache.get(key);
  if (cached) return cached;

  const sprites = getCharacterSprites(palette, repeat, false);
  const down = sprites.walk[Direction.DOWN][0];
  const up = sprites.walk[Direction.UP][0];

  const hairHex = sampleRegionHex(up, 6, 14, 5, 10, 0x4a3222);
  const skinHex = sampleRegionHex(down, 14, 17, 6, 9, DIORAMA_PALETTE.skinFallback);
  const shirtHex = sampleRegionHex(down, 19, 24, 5, 10, 0x3b82f6);
  const pantsHex = sampleRegionHex(down, 25, 28, 5, 10, 0x334155);
  const shoeHex = sampleRegionHex(down, 29, 31, 4, 11, 0x1e293b);

  const res: CharacterPaletteColors = { hairHex, skinHex, shirtHex, pantsHex, shoeHex };
  paletteCache.set(key, res);
  return res;
}

export function dirToWorldYaw(dir: DirectionVal): number {
  switch (dir) {
    case Direction.UP:
      return Math.PI;
    case Direction.RIGHT:
      return Math.PI / 2;
    case Direction.LEFT:
      return -Math.PI / 2;
    case Direction.DOWN:
    default:
      return 0;
  }
}

interface ChibiRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headGroup: THREE.Group;
  eyeLeft: THREE.Mesh;
  eyeRight: THREE.Mesh;
  armLeftPivot: THREE.Group;
  armRightPivot: THREE.Group;
  legLeftPivot: THREE.Group;
  legRightPivot: THREE.Group;
  paletteKey: string;
}

interface CharacterActorEntry {
  container: THREE.Group;
  chibi: ChibiRig | null;
  voxelLit: THREE.Mesh;
  voxelSil: THREE.Mesh;
  shadowDisc: THREE.Mesh;
  pickMesh: THREE.Mesh;
}

interface PetActorEntry {
  container: THREE.Group;
  chibiGroup: THREE.Group | null;
  chibiTail: THREE.Mesh | null;
  voxelLit: THREE.Mesh;
  voxelSil: THREE.Mesh;
  shadowDisc: THREE.Mesh;
  pickMesh: THREE.Mesh;
  tintHex: number;
}

export class DioramaCharacterManager {
  private actors = new Map<number, CharacterActorEntry>();
  private pets = new Map<string, PetActorEntry>();
  private sharedGeos: THREE.BufferGeometry[] = [];
  private sharedMats: THREE.Material[] = [];
  private colorMatMap = new Map<string, THREE.MeshStandardMaterial>();

  private shadowGeo: THREE.CircleGeometry;
  private shadowMat: THREE.MeshBasicMaterial;
  private charPickGeo: THREE.BoxGeometry;
  private petPickGeo: THREE.BoxGeometry;
  private pickMat: THREE.MeshBasicMaterial;
  private voxelLitMat: THREE.MeshStandardMaterial;
  private voxelSilMat: THREE.MeshBasicMaterial;

  // Shared Chibi anatomical geometries
  private headGeo: THREE.SphereGeometry;
  private hairCapGeo: THREE.SphereGeometry;
  private hairTuftGeo: THREE.DodecahedronGeometry;
  private hairSideGeo: THREE.CapsuleGeometry;
  private eyeGeo: THREE.SphereGeometry;
  private catchlightGeo: THREE.SphereGeometry;
  private blushGeo: THREE.CircleGeometry;
  private torsoGeo: THREE.BufferGeometry;
  private collarGeo: THREE.BoxGeometry;
  private armGeo: THREE.CapsuleGeometry;
  private handGeo: THREE.SphereGeometry;
  private legGeo: THREE.CapsuleGeometry;
  private shoeGeo: THREE.BufferGeometry;

  private tempChar = {} as Character;

  constructor() {
    this.shadowGeo = this.trackGeo(new THREE.CircleGeometry(0.32, 18));
    this.shadowGeo.rotateX(-Math.PI / 2);
    this.shadowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: DIORAMA_PALETTE.shadowDisc,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      }),
    );

    this.charPickGeo = this.trackGeo(new THREE.BoxGeometry(0.92, 1.55, 0.92));
    this.petPickGeo = this.trackGeo(new THREE.BoxGeometry(0.82, 0.85, 0.82));
    this.pickMat = this.trackMat(new THREE.MeshBasicMaterial({ visible: false }));

    this.voxelLitMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.68,
        metalness: 0.03,
        stencilWrite: true,
        stencilRef: 2,
        stencilFunc: THREE.AlwaysStencilFunc,
        stencilZPass: THREE.ReplaceStencilOp,
      }),
    );

    this.voxelSilMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: DIORAMA_SILHOUETTE_HEX,
        transparent: true,
        opacity: 0.45,
        toneMapped: false,
        depthTest: true,
        depthWrite: false,
        depthFunc: THREE.GreaterDepth,
        stencilWrite: true,
        stencilRef: 1,
        stencilFunc: THREE.EqualStencilFunc,
        stencilZPass: THREE.IncrementWrapStencilOp,
      }),
    );

    this.headGeo = this.trackGeo(new THREE.SphereGeometry(0.255, 20, 16));
    this.hairCapGeo = this.trackGeo(
      new THREE.SphereGeometry(0.272, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.62),
    );
    this.hairTuftGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.095, 1));
    this.hairSideGeo = this.trackGeo(new THREE.CapsuleGeometry(0.065, 0.14, 4, 8));
    this.eyeGeo = this.trackGeo(new THREE.SphereGeometry(0.034, 10, 8));
    this.catchlightGeo = this.trackGeo(new THREE.SphereGeometry(0.013, 6, 6));
    this.blushGeo = this.trackGeo(new THREE.CircleGeometry(0.042, 10));
    this.torsoGeo = this.trackGeo(new RoundedBoxGeometry(0.38, 0.42, 0.26, 3, 0.08));
    this.collarGeo = this.trackGeo(new THREE.BoxGeometry(0.16, 0.08, 0.27));
    this.armGeo = this.trackGeo(new THREE.CapsuleGeometry(0.062, 0.2, 4, 8));
    this.handGeo = this.trackGeo(new THREE.SphereGeometry(0.058, 8, 8));
    this.legGeo = this.trackGeo(new THREE.CapsuleGeometry(0.072, 0.2, 4, 8));
    this.shoeGeo = this.trackGeo(new RoundedBoxGeometry(0.14, 0.09, 0.2, 2, 0.035));
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.sharedGeos.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.sharedMats.push(m);
    return m;
  }

  private stdMat(hex: number, roughness = 0.65, metalness = 0.03): THREE.MeshStandardMaterial {
    const key = `${hex}:${roughness}`;
    const hit = this.colorMatMap.get(key);
    if (hit) return hit;
    const m = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: hex,
        roughness,
        metalness,
        stencilWrite: true,
        stencilRef: 2,
        stencilFunc: THREE.AlwaysStencilFunc,
        stencilZPass: THREE.ReplaceStencilOp,
      }),
    );
    this.colorMatMap.set(key, m);
    return m;
  }

  private buildChibiRig(pal: CharacterPaletteColors, paletteKey: string, styleIdx: number): ChibiRig {
    const root = new THREE.Group();
    const bodyPivot = new THREE.Group();
    root.add(bodyPivot);

    const hairMat = this.stdMat(pal.hairHex, 0.62);
    const skinMat = this.stdMat(pal.skinHex, 0.58);
    const shirtMat = this.stdMat(pal.shirtHex, 0.68);
    const pantsMat = this.stdMat(pal.pantsHex, 0.74);
    const shoeMat = this.stdMat(pal.shoeHex, 0.55);
    const eyeMat = this.stdMat(DIORAMA_PALETTE.pupilDark, 0.2);
    const whiteMat = this.stdMat(DIORAMA_PALETTE.eyeWhite, 0.3);
    const blushMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: DIORAMA_PALETTE.cheekBlush,
        transparent: true,
        opacity: 0.42,
      }),
    );

    // Legs (pivoted at hip y = 0.38)
    const legLeftPivot = new THREE.Group();
    legLeftPivot.position.set(-0.1, 0.38, 0);
    const legL = new THREE.Mesh(this.legGeo, pantsMat);
    legL.position.set(0, -0.15, 0);
    const shoeL = new THREE.Mesh(this.shoeGeo, shoeMat);
    shoeL.position.set(0, -0.33, 0.03);
    legLeftPivot.add(legL, shoeL);

    const legRightPivot = new THREE.Group();
    legRightPivot.position.set(0.1, 0.38, 0);
    const legR = new THREE.Mesh(this.legGeo, pantsMat);
    legR.position.set(0, -0.15, 0);
    const shoeR = new THREE.Mesh(this.shoeGeo, shoeMat);
    shoeR.position.set(0, -0.33, 0.03);
    legRightPivot.add(legR, shoeR);

    bodyPivot.add(legLeftPivot, legRightPivot);

    // Torso + Collar
    const torso = new THREE.Mesh(this.torsoGeo, shirtMat);
    torso.position.set(0, 0.58, 0);
    bodyPivot.add(torso);

    const collar = new THREE.Mesh(this.collarGeo, whiteMat);
    collar.position.set(0, 0.76, 0.01);
    bodyPivot.add(collar);

    // Arms (pivoted at shoulder y = 0.74)
    const armLeftPivot = new THREE.Group();
    armLeftPivot.position.set(-0.24, 0.74, 0);
    const armL = new THREE.Mesh(this.armGeo, shirtMat);
    armL.position.set(0, -0.13, 0);
    const handL = new THREE.Mesh(this.handGeo, skinMat);
    handL.position.set(0, -0.27, 0);
    armLeftPivot.add(armL, handL);

    const armRightPivot = new THREE.Group();
    armRightPivot.position.set(0.24, 0.74, 0);
    const armR = new THREE.Mesh(this.armGeo, shirtMat);
    armR.position.set(0, -0.13, 0);
    const handR = new THREE.Mesh(this.handGeo, skinMat);
    handR.position.set(0, -0.27, 0);
    armRightPivot.add(armR, handR);

    bodyPivot.add(armLeftPivot, armRightPivot);

    // Cozy Chibi Head + Hair + Expressive Face (pivoted at neck y = 0.82)
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.82, 0);

    const head = new THREE.Mesh(this.headGeo, skinMat);
    head.position.set(0, 0.22, 0);
    head.scale.set(1.06, 0.98, 1.0);
    headGroup.add(head);

    const hairCap = new THREE.Mesh(this.hairCapGeo, hairMat);
    hairCap.position.set(0, 0.24, -0.02);
    hairCap.rotation.x = -0.22;
    headGroup.add(hairCap);

    // Bangs / side locks varied subtly by character palette index
    const bangLeft = new THREE.Mesh(this.hairTuftGeo, hairMat);
    bangLeft.position.set(-0.11, 0.39, 0.19);
    bangLeft.scale.set(1.2, 0.75, 0.85);
    const bangRight = new THREE.Mesh(this.hairTuftGeo, hairMat);
    bangRight.position.set(0.1, 0.4, 0.18);
    bangRight.scale.set(1.3, 0.8, 0.85);
    headGroup.add(bangLeft, bangRight);

    if (styleIdx % 2 === 1) {
      // Longer side locks for Dress / Aura / Offer profiles
      for (const sx of [-0.23, 0.23] as const) {
        const lock = new THREE.Mesh(this.hairSideGeo, hairMat);
        lock.position.set(sx, 0.16, 0.02);
        headGroup.add(lock);
      }
    } else if (styleIdx === 2) {
      // Spiky crown accent
      const spike = new THREE.Mesh(this.hairTuftGeo, hairMat);
      spike.position.set(0, 0.49, 0.04);
      headGroup.add(spike);
    }

    // Eyes + white catchlights + rosy cheeks on +Z front face
    const eyeLeft = new THREE.Mesh(this.eyeGeo, eyeMat);
    eyeLeft.position.set(-0.095, 0.21, 0.235);
    eyeLeft.scale.set(0.9, 1.25, 0.55);
    const clL = new THREE.Mesh(this.catchlightGeo, whiteMat);
    clL.position.set(0.012, 0.014, 0.022);
    eyeLeft.add(clL);

    const eyeRight = new THREE.Mesh(this.eyeGeo, eyeMat);
    eyeRight.position.set(0.095, 0.21, 0.235);
    eyeRight.scale.set(0.9, 1.25, 0.55);
    const clR = new THREE.Mesh(this.catchlightGeo, whiteMat);
    clR.position.set(0.012, 0.014, 0.022);
    eyeRight.add(clR);

    const cheekL = new THREE.Mesh(this.blushGeo, blushMat);
    cheekL.position.set(-0.145, 0.155, 0.232);
    cheekL.rotation.y = -0.25;
    const cheekR = new THREE.Mesh(this.blushGeo, blushMat);
    cheekR.position.set(0.145, 0.155, 0.232);
    cheekR.rotation.y = 0.25;

    headGroup.add(eyeLeft, eyeRight, cheekL, cheekR);
    bodyPivot.add(headGroup);

    root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh && m.material !== blushMat) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
    });

    return {
      root,
      bodyPivot,
      headGroup,
      eyeLeft,
      eyeRight,
      armLeftPivot,
      armRightPivot,
      legLeftPivot,
      legRightPivot,
      paletteKey,
    };
  }

  private buildChibiPet(tintHex: number): { group: THREE.Group; tail: THREE.Mesh } {
    const g = new THREE.Group();
    const furMat = this.stdMat(tintHex, 0.72);
    const earInnerMat = this.stdMat(DIORAMA_PALETTE.cheekBlush, 0.65);
    const eyeMat = this.stdMat(DIORAMA_PALETTE.pupilDark, 0.2);

    const body = new THREE.Mesh(
      this.trackGeo(new RoundedBoxGeometry(0.32, 0.24, 0.42, 2, 0.08)),
      furMat,
    );
    body.position.set(0, 0.18, 0);
    g.add(body);

    const head = new THREE.Mesh(this.trackGeo(new SphereGeometrySafe(0.17)), furMat);
    head.position.set(0, 0.34, 0.16);
    g.add(head);

    const earGeo = this.trackGeo(new THREE.ConeGeometry(0.065, 0.13, 4));
    for (const sx of [-0.09, 0.09] as const) {
      const ear = new THREE.Mesh(earGeo, furMat);
      ear.position.set(sx, 0.49, 0.16);
      ear.rotation.z = sx < 0 ? 0.2 : -0.2;
      g.add(ear);

      const eye = new THREE.Mesh(this.catchlightGeo, eyeMat);
      eye.scale.setScalar(1.6);
      eye.position.set(sx * 0.75, 0.35, 0.31);
      g.add(eye);
    }

    const nose = new THREE.Mesh(this.catchlightGeo, earInnerMat);
    nose.position.set(0, 0.32, 0.33);
    g.add(nose);

    const tail = new THREE.Mesh(
      this.trackGeo(new THREE.CapsuleGeometry(0.032, 0.22, 4, 6)),
      furMat,
    );
    tail.position.set(0, 0.28, -0.24);
    tail.rotation.x = -0.65;
    g.add(tail);

    g.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    return { group: g, tail };
  }

  syncCharacters(
    chars: readonly Character[],
    style: DioramaCharacterStyle,
    nowMs: number,
    charactersGroup: THREE.Group,
    pickableGroup: THREE.Group,
    layerPickable: number,
    voxelCache: VoxelGeometryCache,
    selectedAgentId: number | null,
    selectionRing: THREE.Mesh,
  ): void {
    const liveIds = new Set<number>();
    const ver = getCharacterTemplatesVersion();

    for (const ch of chars) {
      liveIds.add(ch.id);
      const palKey = `${ver}:${ch.palette}:${ch.repeat}`;
      let entry = this.actors.get(ch.id);

      if (!entry) {
        const container = new THREE.Group();
        const shadowDisc = new THREE.Mesh(this.shadowGeo, this.shadowMat);
        shadowDisc.position.y = 0.014;
        shadowDisc.renderOrder = 3;
        container.add(shadowDisc);

        const dummyGeo = new THREE.BufferGeometry();
        const voxelLit = new THREE.Mesh(dummyGeo, this.voxelLitMat);
        voxelLit.castShadow = true;
        voxelLit.receiveShadow = true;
        voxelLit.renderOrder = 10;

        const voxelSil = new THREE.Mesh(dummyGeo, this.voxelSilMat);
        voxelSil.renderOrder = 20;
        container.add(voxelLit, voxelSil);

        const pickMesh = new THREE.Mesh(this.charPickGeo, this.pickMat);
        pickMesh.layers.set(layerPickable);
        pickMesh.userData = { pickKind: 'character', agentId: ch.id };

        charactersGroup.add(container);
        pickableGroup.add(pickMesh);

        entry = {
          container,
          chibi: null,
          voxelLit,
          voxelSil,
          shadowDisc,
          pickMesh,
        };
        this.actors.set(ch.id, entry);
      }

      const yaw = dirToWorldYaw(ch.dir);
      let wx = ch.x / TILE_SIZE;
      let wz = ch.y / TILE_SIZE;

      // When seated typing/idle in chair, tuck slightly toward the desk along facing vector
      const isSeated = ch.state === CharacterState.TYPE;
      if (isSeated) {
        wx += Math.sin(yaw) * 0.06;
        wz += Math.cos(yaw) * 0.06;
      }

      entry.container.position.set(wx, 0, wz);
      entry.container.rotation.y = yaw;
      entry.pickMesh.position.set(wx, 0.78, wz);

      if (style === 'chibi') {
        entry.voxelLit.visible = false;
        entry.voxelSil.visible = false;

        if (!entry.chibi || entry.chibi.paletteKey !== palKey) {
          if (entry.chibi) entry.container.remove(entry.chibi.root);
          const pal = extractCharacterPalette(ch.palette, ch.repeat);
          entry.chibi = this.buildChibiRig(pal, palKey, ch.palette % 6);
          entry.container.add(entry.chibi.root);
        }
        entry.chibi.root.visible = true;

        // Animate Chibi Rig
        const rig = entry.chibi;
        const blinkScale = ch.blinkShut > 0 ? 0.12 : 1.25;
        rig.eyeLeft.scale.y = blinkScale;
        rig.eyeRight.scale.y = blinkScale;

        if (ch.state === CharacterState.WALK) {
          const phase = nowMs * 0.013 + ch.id * 1.7;
          const swing = Math.sin(phase) * 0.62;
          rig.bodyPivot.position.y = Math.abs(Math.sin(phase)) * 0.055;
          rig.legLeftPivot.rotation.x = swing;
          rig.legRightPivot.rotation.x = -swing;
          rig.armLeftPivot.rotation.x = -swing * 0.85;
          rig.armRightPivot.rotation.x = swing * 0.85;
          rig.headGroup.rotation.x = 0.04;
          rig.headGroup.rotation.z = Math.sin(phase * 0.5) * 0.04;
        } else if (isSeated) {
          // Seated in ergonomic chair, knees bent forward under hollow desk!
          rig.bodyPivot.position.y = -0.12;
          rig.legLeftPivot.rotation.x = -1.28;
          rig.legRightPivot.rotation.x = -1.28;
          if (ch.isActive) {
            const tap = Math.sin(nowMs * 0.022 + ch.id) * 0.16;
            rig.armLeftPivot.rotation.x = -1.05 + tap;
            rig.armRightPivot.rotation.x = -1.05 - tap;
            rig.headGroup.rotation.x = 0.08 + Math.sin(nowMs * 0.004 + ch.id) * 0.03;
            rig.headGroup.rotation.z = Math.sin(nowMs * 0.003 + ch.id) * 0.04;
          } else {
            rig.armLeftPivot.rotation.x = -0.55;
            rig.armRightPivot.rotation.x = -0.55;
            rig.headGroup.rotation.x = Math.sin(nowMs * 0.002 + ch.id) * 0.03;
            rig.headGroup.rotation.z = 0;
          }
        } else {
          // Standing IDLE breathing
          const breath = Math.sin(nowMs * 0.003 + ch.id * 1.3);
          rig.bodyPivot.position.y = breath * 0.015;
          rig.legLeftPivot.rotation.x = 0;
          rig.legRightPivot.rotation.x = 0;
          rig.armLeftPivot.rotation.x = breath * 0.04;
          rig.armRightPivot.rotation.x = -breath * 0.04;
          rig.headGroup.rotation.x = 0;
          rig.headGroup.rotation.z = breath * 0.025;
        }
      } else {
        // Voxel 3D Mode: GazPrash 4-View Visual Hull Space Carving + 0fps Vertex AO!
        if (entry.chibi) entry.chibi.root.visible = false;
        entry.voxelLit.visible = true;
        entry.voxelSil.visible = true;

        const sprites = getCharacterSprites(ch.palette, ch.repeat, ch.blinkShut > 0);
        Object.assign(this.tempChar, ch, { dir: Direction.DOWN });
        const frontSp = getCharacterSprite(this.tempChar, sprites);
        this.tempChar.dir = Direction.UP;
        const backSp = getCharacterSprite(this.tempChar, sprites);
        this.tempChar.dir = Direction.RIGHT;
        const rightSp = getCharacterSprite(this.tempChar, sprites);
        this.tempChar.dir = Direction.LEFT;
        const leftSp = getCharacterSprite(this.tempChar, sprites);

        const quadGeo = voxelCache.getQuadCharacter(frontSp, backSp, rightSp, leftSp);
        if (entry.voxelLit.geometry !== quadGeo) {
          entry.voxelLit.geometry = quadGeo;
          entry.voxelSil.geometry = quadGeo;
        }
        const walkHop =
          ch.state === CharacterState.WALK
            ? Math.abs(Math.sin(nowMs * 0.013 + ch.id)) * 0.04
            : 0;
        entry.voxelLit.position.y = walkHop;
        entry.voxelSil.position.y = walkHop;
      }

      if (selectedAgentId === ch.id) {
        selectionRing.visible = true;
        selectionRing.position.set(wx, 0.02, wz);
      }
    }

    if (selectedAgentId === null) {
      selectionRing.visible = false;
    }

    for (const [id, entry] of this.actors) {
      if (!liveIds.has(id)) {
        charactersGroup.remove(entry.container);
        pickableGroup.remove(entry.pickMesh);
        this.actors.delete(id);
      }
    }
  }

  syncPets(
    petsList: readonly Pet[],
    getPetSpritesFn: (petType: number) => PetSpriteFrames | null,
    style: DioramaCharacterStyle,
    nowMs: number,
    charactersGroup: THREE.Group,
    pickableGroup: THREE.Group,
    layerPickable: number,
    voxelCache: VoxelGeometryCache,
  ): void {
    const liveIds = new Set<string>();

    for (const pet of petsList) {
      const petSprites = getPetSpritesFn(pet.petType);
      const pSprite = getPetSpriteData(pet, petSprites);
      if (!pSprite) continue;
      liveIds.add(pet.id);

      const tintHex = sampleRegionHex(
        pSprite,
        2,
        pSprite.length - 2,
        2,
        (pSprite[0]?.length ?? 16) - 2,
        pet.petType === 0 ? 0xe07a5f : 0x3d405b,
      );

      let pm = this.pets.get(pet.id);
      if (!pm) {
        const container = new THREE.Group();
        const shadowDisc = new THREE.Mesh(this.shadowGeo, this.shadowMat);
        shadowDisc.scale.setScalar(0.75);
        shadowDisc.position.y = 0.013;
        container.add(shadowDisc);

        const dummyGeo = new THREE.BufferGeometry();
        const voxelLit = new THREE.Mesh(dummyGeo, this.voxelLitMat);
        voxelLit.castShadow = true;
        voxelLit.renderOrder = 10;
        const voxelSil = new THREE.Mesh(dummyGeo, this.voxelSilMat);
        voxelSil.renderOrder = 20;
        container.add(voxelLit, voxelSil);

        const pickMesh = new THREE.Mesh(this.petPickGeo, this.pickMat);
        pickMesh.layers.set(layerPickable);
        pickMesh.userData = { pickKind: 'pet', petId: pet.id };

        charactersGroup.add(container);
        pickableGroup.add(pickMesh);

        pm = {
          container,
          chibiGroup: null,
          chibiTail: null,
          voxelLit,
          voxelSil,
          shadowDisc,
          pickMesh,
          tintHex,
        };
        this.pets.set(pet.id, pm);
      }

      const px = pet.x / TILE_SIZE;
      const pz = pet.y / TILE_SIZE;
      const yaw = dirToWorldYaw(pet.dir);
      pm.container.position.set(px, 0, pz);
      pm.container.rotation.y = yaw;
      pm.pickMesh.position.set(px, 0.42, pz);

      if (style === 'chibi') {
        pm.voxelLit.visible = false;
        pm.voxelSil.visible = false;
        if (!pm.chibiGroup) {
          const built = this.buildChibiPet(pm.tintHex);
          pm.chibiGroup = built.group;
          pm.chibiTail = built.tail;
          pm.container.add(pm.chibiGroup);
        }
        pm.chibiGroup.visible = true;
        const hop = pet.path.length > 0 ? Math.abs(Math.sin(nowMs * 0.016)) * 0.05 : 0;
        pm.chibiGroup.position.y = hop;
        if (pm.chibiTail) {
          pm.chibiTail.rotation.z = Math.sin(nowMs * 0.008) * 0.35;
        }
      } else {
        if (pm.chibiGroup) pm.chibiGroup.visible = false;
        pm.voxelLit.visible = true;
        pm.voxelSil.visible = true;
        const edtGeo = voxelCache.getEdt(pSprite, 3);
        if (pm.voxelLit.geometry !== edtGeo) {
          pm.voxelLit.geometry = edtGeo;
          pm.voxelSil.geometry = edtGeo;
        }
      }
    }

    for (const [id, pm] of this.pets) {
      if (!liveIds.has(id)) {
        charactersGroup.remove(pm.container);
        pickableGroup.remove(pm.pickMesh);
        this.pets.delete(id);
      }
    }
  }

  dispose(): void {
    for (const g of this.sharedGeos) g.dispose();
    for (const m of this.sharedMats) m.dispose();
    this.sharedGeos.length = 0;
    this.sharedMats.length = 0;
    this.colorMatMap.clear();
    this.actors.clear();
    this.pets.clear();
  }
}

class SphereGeometrySafe extends THREE.SphereGeometry {
  constructor(radius: number) {
    super(radius, 14, 12);
  }
}

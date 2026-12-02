import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

import type { DioramaCharacterStyle } from '../../constants.js';
import { DIORAMA_PALETTE, DIORAMA_SILHOUETTE_HEX } from '../../constants.js';
import { getPetSpriteData } from '../engine/petEntity.js';
import type { PetSpriteFrames } from '../sprites/petSpriteData.js';
import { getCharacterSprites, getCharacterTemplatesVersion } from '../sprites/spriteData.js';
import type { Character, Direction as DirectionVal, Pet, Seat, SpriteData } from '../types.js';
import { CharacterState, Direction, TILE_SIZE } from '../types.js';
import {
  instantiateRiggedGlbActor,
  preloadAllOfficeCharacterGlbs,
  type RiggedGlbActor,
  select3DVisualForRole,
  transitionActorClip,
} from './characterAssetRegistry.js';
import {
  createCharacterFaceOverlay,
  type FaceExpressionState,
  type FaceOverlayHandle,
} from './characterFaceOverlay.js';
import {
  attachRoleAccessoriesByPreset,
  type RoleSocketAttachmentHandle,
} from './characterModularSockets.js';
import { CozyClayMaterialKit } from './cozyClayMaterials.js';
import { batchStaticMeshesInGroup } from './dioramaFurniture.js';
import { getContactShadowTexture } from './dioramaTextures.js';
import {
  type ArticulatedVoxelActor,
  type ArticulatedVoxelPet,
  buildArticulatedVoxelActor,
  buildArticulatedVoxelPet,
  computeVoxelSeatedArmAngles,
  createCozyVoxelMaterial,
  VOXEL_CHAR_UNIT,
  VOXEL_ERGONOMICS,
} from './voxelCharacterRig.js';
import type { VoxelGeometryCache } from './voxelMesher.js';
import {
  computeSeatedTypingArmAngles,
  ERGONOMIC_3D,
  type WorkstationErgonomicsMap,
} from './workstationErgonomics.js';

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

function shadeHex(hex: number, factor: number): number {
  const c = new THREE.Color(hex);
  if (factor < 1) {
    c.multiplyScalar(factor);
  } else {
    c.lerp(new THREE.Color(0xffffff), Math.min(1, factor - 1));
  }
  return c.getHex();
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

interface FallbackClayRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headGroup: THREE.Group;
  armLeftPivot: THREE.Group;
  armRightPivot: THREE.Group;
  legLeftPivot: THREE.Group;
  legRightPivot: THREE.Group;
  paletteKey: string;
}

function buildCharacterVisualKey(ch: Character): string {
  const vp = ch.visualProfile;
  const vpKey = vp
    ? `${vp.glbFile}|${vp.outfitTintHex ?? ''}|${vp.accessoryPreset}|${vp.accentColor}|${vp.avatar2dId}`
    : '';
  return `${ch.isSubagent ? '1' : '0'}:${ch.roleSlug ?? ''}:${vpKey}`;
}

interface CharacterActorEntry {
  container: THREE.Group;
  glbActor: RiggedGlbActor | null;
  faceOverlay: FaceOverlayHandle | null;
  roleSockets: RoleSocketAttachmentHandle | null;
  fallbackRig: FallbackClayRig | null;
  voxelRig: ArticulatedVoxelActor | null;
  visualKey: string;
  shadowDisc: THREE.Mesh;
  pickMesh: THREE.Mesh;
  doneFlashUntilMs: number;
  wasWalkingChoreo: boolean;
}

interface PetActorEntry {
  container: THREE.Group;
  chibiGroup: THREE.Group | null;
  chibiTail: THREE.Group | null;
  chibiLegs: THREE.Group[];
  voxelPet: ArticulatedVoxelPet | null;
  shadowDisc: THREE.Mesh;
  pickMesh: THREE.Mesh;
  tintHex: number;
  petType: number;
}

export class DioramaCharacterManager {
  private actors = new Map<number, CharacterActorEntry>();
  private pets = new Map<string, PetActorEntry>();
  private sharedGeos: THREE.BufferGeometry[] = [];
  private sharedMats: THREE.Material[] = [];
  private clayKit = new CozyClayMaterialKit();

  private shadowGeo: THREE.PlaneGeometry;
  private shadowMat: THREE.MeshBasicMaterial;
  private charPickGeo: THREE.BoxGeometry;
  private petPickGeo: THREE.BoxGeometry;
  private pickMat: THREE.MeshBasicMaterial;
  private voxelLitMat: THREE.MeshStandardMaterial;
  private voxelSilMat: THREE.MeshBasicMaterial;

  // Compact Cozy Soft Clay fallback geometries (shown cleanly while GLBs stream in / in headless tests)
  private fbHeadGeo: THREE.BufferGeometry;
  private fbTorsoGeo: THREE.BufferGeometry;
  private fbArmGeo: THREE.BufferGeometry;
  private fbLegGeo: THREE.BufferGeometry;
  private fbEyeGeo: THREE.SphereGeometry;
  private catchlightGeo: THREE.SphereGeometry;

  constructor() {
    preloadAllOfficeCharacterGlbs();

    this.shadowGeo = this.trackGeo(new THREE.PlaneGeometry(0.82, 0.82));
    this.shadowGeo.rotateX(-Math.PI / 2);
    this.shadowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: getContactShadowTexture(),
        transparent: true,
        opacity: 0.4,
        depthWrite: false,
      }),
    );

    this.charPickGeo = this.trackGeo(new THREE.BoxGeometry(0.92, 1.55, 0.92));
    this.petPickGeo = this.trackGeo(new THREE.BoxGeometry(0.82, 0.85, 0.82));
    this.pickMat = this.trackMat(new THREE.MeshBasicMaterial({ visible: false }));

    this.voxelLitMat = this.trackMat(createCozyVoxelMaterial());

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

    this.fbHeadGeo = this.trackGeo(new RoundedBoxGeometry(0.46, 0.44, 0.42, 3, 0.14));
    this.fbTorsoGeo = this.trackGeo(new RoundedBoxGeometry(0.36, 0.36, 0.26, 3, 0.09));
    this.fbArmGeo = this.trackGeo(new RoundedBoxGeometry(0.14, 0.24, 0.14, 2, 0.05));
    this.fbLegGeo = this.trackGeo(new RoundedBoxGeometry(0.15, 0.24, 0.16, 2, 0.05));
    this.fbEyeGeo = this.trackGeo(new THREE.SphereGeometry(0.032, 10, 8));
    this.catchlightGeo = this.trackGeo(new THREE.SphereGeometry(0.011, 6, 6));
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.sharedGeos.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.sharedMats.push(m);
    return m;
  }

  private buildFallbackClayRig(pal: CharacterPaletteColors, paletteKey: string): FallbackClayRig {
    const root = new THREE.Group();
    const bodyPivot = new THREE.Group();
    root.add(bodyPivot);

    const skinMat = this.clayKit.clay(pal.skinHex, { roughness: 0.9, rimStrength: 0.14 });
    const hairMat = this.clayKit.clay(pal.hairHex, { roughness: 0.88, rimStrength: 0.14 });
    const shirtMat = this.clayKit.fabric(pal.shirtHex, 2);
    const pantsMat = this.clayKit.fabric(pal.pantsHex, 2);
    const eyeMat = this.clayKit.clay(DIORAMA_PALETTE.pupilDark, { roughness: 0.3, rimStrength: 0, pastel: false });

    const legLeftPivot = new THREE.Group();
    legLeftPivot.position.set(-0.1, 0.24, 0);
    const legL = new THREE.Mesh(this.fbLegGeo, pantsMat);
    legL.position.set(0, -0.11, 0);
    legLeftPivot.add(legL);

    const legRightPivot = new THREE.Group();
    legRightPivot.position.set(0.1, 0.24, 0);
    const legR = new THREE.Mesh(this.fbLegGeo, pantsMat);
    legR.position.set(0, -0.11, 0);
    legRightPivot.add(legR);

    const torso = new THREE.Mesh(this.fbTorsoGeo, shirtMat);
    torso.position.set(0, 0.42, 0);

    const armLeftPivot = new THREE.Group();
    armLeftPivot.position.set(-0.24, 0.52, 0);
    const armL = new THREE.Mesh(this.fbArmGeo, skinMat);
    armL.position.set(0, -0.09, 0);
    armLeftPivot.add(armL);

    const armRightPivot = new THREE.Group();
    armRightPivot.position.set(0.24, 0.52, 0);
    const armR = new THREE.Mesh(this.fbArmGeo, skinMat);
    armR.position.set(0, -0.09, 0);
    armRightPivot.add(armR);

    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.62, 0);
    const head = new THREE.Mesh(this.fbHeadGeo, skinMat);
    head.position.set(0, 0.22, 0);
    const hair = new THREE.Mesh(this.fbHeadGeo, hairMat);
    hair.scale.set(1.04, 0.56, 1.04);
    hair.position.set(0, 0.34, -0.02);
    const eyeL = new THREE.Mesh(this.fbEyeGeo, eyeMat);
    eyeL.position.set(-0.085, 0.2, 0.205);
    const eyeR = new THREE.Mesh(this.fbEyeGeo, eyeMat);
    eyeR.position.set(0.085, 0.2, 0.205);
    headGroup.add(head, hair, eyeL, eyeR);

    bodyPivot.add(legLeftPivot, legRightPivot, torso, armLeftPivot, armRightPivot, headGroup);

    root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
    });

    return {
      root,
      bodyPivot,
      headGroup,
      armLeftPivot,
      armRightPivot,
      legLeftPivot,
      legRightPivot,
      paletteKey,
    };
  }

  /**
   * Builds chubby, ultra-cute Cozy Soft Clay 3D office pets (Shiba dog & round cat)
   * matching the rounded-cube chibi proportions & matte pastel finish of Kenney Mini Characters.
   */
  private buildCozyClayPet(
    tintHex: number,
    petType: number,
  ): { group: THREE.Group; tail: THREE.Group; legs: THREE.Group[] } {
    const g = new THREE.Group();
    const furMat = this.clayKit.clay(tintHex, { roughness: 0.92, rimStrength: 0.16 });
    const bellyMat = this.clayKit.clay(shadeHex(tintHex, 1.45), { roughness: 0.93, rimStrength: 0.12 });
    const earInnerMat = this.clayKit.clay(DIORAMA_PALETTE.cheekBlush, { roughness: 0.9, rimStrength: 0.08 });
    const eyeMat = this.clayKit.clay(DIORAMA_PALETTE.pupilDark, { roughness: 0.22, rimStrength: 0, pastel: false });
    const whiteMat = this.clayKit.clay(DIORAMA_PALETTE.eyeWhite, { roughness: 0.25, rimStrength: 0, pastel: false });
    const collarMat = this.clayKit.fabric(petType === 0 ? 0xe05d5d : 0x4c8bf5, 2);
    const bellMat = this.clayKit.accentMetal(DIORAMA_PALETTE.goldBrass, 0.26, 0.85, 2);
    const blushMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: DIORAMA_PALETTE.cheekBlush,
        transparent: true,
        opacity: 0.42,
      }),
    );

    // Chubby rounded body
    const body = new THREE.Mesh(
      this.trackGeo(new RoundedBoxGeometry(0.32, 0.24, 0.42, 3, 0.11)),
      furMat,
    );
    body.position.set(0, 0.22, 0);
    g.add(body);

    const chest = new THREE.Mesh(
      this.trackGeo(new RoundedBoxGeometry(0.22, 0.16, 0.14, 2, 0.065)),
      bellyMat,
    );
    chest.position.set(0, 0.19, 0.16);
    g.add(chest);

    const collar = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.115, 0.024, 8, 16)),
      collarMat,
    );
    collar.rotation.x = Math.PI * 0.42;
    collar.position.set(0, 0.285, 0.14);
    g.add(collar);

    const bell = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.036, 10, 8)), bellMat);
    bell.position.set(0, 0.215, 0.245);
    g.add(bell);

    // Oversized cute rounded-cube head matching Kenney Mini Character aesthetic
    const head = new THREE.Mesh(
      this.trackGeo(new RoundedBoxGeometry(0.34, 0.29, 0.3, 3, 0.12)),
      furMat,
    );
    head.position.set(0, 0.4, 0.16);
    g.add(head);

    // Chubby muzzle + tiny nose button
    const snout = new THREE.Mesh(
      this.trackGeo(new RoundedBoxGeometry(0.13, 0.082, 0.095, 2, 0.038)),
      bellyMat,
    );
    snout.position.set(0, 0.345, 0.315);
    g.add(snout);

    const nose = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.026, 8, 8)), eyeMat);
    nose.position.set(0, 0.368, 0.362);
    g.add(nose);

    // Cute rounded ears
    const earGeo = this.trackGeo(new THREE.ConeGeometry(0.068, 0.135, 8));
    const earInGeo = this.trackGeo(new THREE.ConeGeometry(0.038, 0.085, 8));
    for (const sx of [-0.115, 0.115] as const) {
      const ear = new THREE.Mesh(earGeo, furMat);
      ear.position.set(sx, 0.56, 0.14);
      ear.rotation.z = sx > 0 ? -0.26 : 0.26;
      const inner = new THREE.Mesh(earInGeo, earInnerMat);
      inner.position.set(sx * 0.98, 0.55, 0.16);
      inner.rotation.z = ear.rotation.z;
      g.add(ear, inner);
    }

    // Expressive glossy eyes with catchlights + rosy cheeks
    const pEyeGeo = this.trackGeo(new THREE.SphereGeometry(0.03, 10, 8));
    const cheekGeo = this.trackGeo(new THREE.CircleGeometry(0.032, 10));
    for (const sx of [-0.08, 0.08] as const) {
      const e = new THREE.Mesh(pEyeGeo, eyeMat);
      e.position.set(sx, 0.41, 0.305);
      const cl = new THREE.Mesh(this.catchlightGeo, whiteMat);
      cl.scale.setScalar(0.85);
      cl.position.set(0.009, 0.01, 0.02);
      e.add(cl);
      g.add(e);

      const ck = new THREE.Mesh(cheekGeo, blushMat);
      ck.position.set(sx * 1.45, 0.355, 0.312);
      g.add(ck);
    }

    // 4 articulated chubby paws
    const legGeo = this.trackGeo(new RoundedBoxGeometry(0.085, 0.14, 0.095, 2, 0.035));
    const legs: THREE.Group[] = [];
    for (const [lx, lz] of [
      [-0.095, 0.13],
      [0.095, 0.13],
      [-0.095, -0.13],
      [0.095, -0.13],
    ] as const) {
      const lp = new THREE.Group();
      lp.userData.keepSubtreeSeparate = true;
      lp.position.set(lx, 0.14, lz);
      const legMesh = new THREE.Mesh(legGeo, furMat);
      legMesh.position.set(0, -0.065, 0);
      lp.add(legMesh);
      g.add(lp);
      legs.push(lp);
    }

    // Fluffy curved tail
    const tailPivot = new THREE.Group();
    tailPivot.userData.keepSubtreeSeparate = true;
    tailPivot.position.set(0, 0.27, -0.2);
    const tailMesh = new THREE.Mesh(
      this.trackGeo(new THREE.CapsuleGeometry(0.044, 0.15, 4, 8)),
      furMat,
    );
    tailMesh.position.set(0, 0.08, -0.05);
    tailMesh.rotation.x = -0.68;
    tailPivot.add(tailMesh);
    g.add(tailPivot);

    g.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh && m.material !== blushMat) {
        m.castShadow = m === body || m === head;
        m.receiveShadow = true;
      }
    });
    batchStaticMeshesInGroup(g, this.sharedGeos);
    return { group: g, tail: tailPivot, legs };
  }

  private resolveFaceExpression(
    ch: Character,
    entry: CharacterActorEntry,
    isSeated: boolean,
    nowMs: number,
  ): FaceExpressionState {
    if (ch.choreography?.phase === 'interact') {
      entry.doneFlashUntilMs = nowMs + 2500;
      return 'done';
    }
    if (entry.wasWalkingChoreo && !ch.choreography) {
      entry.doneFlashUntilMs = nowMs + 2500;
    }
    entry.wasWalkingChoreo = Boolean(ch.choreography);

    if (nowMs < entry.doneFlashUntilMs) return 'done';
    if (ch.bubbleType === 'waiting') return 'waiting';
    if (ch.state === CharacterState.WALK) return 'walking';
    if (isSeated && ch.isActive) return 'working';
    return 'idle';
  }

  syncCharacters(
    characters: readonly Character[],
    style: DioramaCharacterStyle,
    nowMs: number,
    charactersGroup: THREE.Group,
    pickableGroup: THREE.Group,
    layerPickable: number,
    _voxelCache: VoxelGeometryCache,
    selectedAgentId: number | null,
    selectionRing: THREE.Mesh,
    seats?: Map<string, Seat>,
    ergonomics?: WorkstationErgonomicsMap,
    dtSec = 0.016,
  ): void {
    const liveIds = new Set<number>();
    const clampedDt = Math.min(Math.max(dtSec, 0.001), 0.1);

    for (const ch of characters) {
      liveIds.add(ch.id);
      const palKey = `${getCharacterTemplatesVersion()}:${ch.palette}:${ch.repeat}:${ch.id}`;
      const nextVisualKey = buildCharacterVisualKey(ch);

      let entry = this.actors.get(ch.id);
      if (!entry) {
        const container = new THREE.Group();
        const shadowDisc = new THREE.Mesh(this.shadowGeo, this.shadowMat);
        shadowDisc.position.y = 0.014;
        container.add(shadowDisc);

        const pickMesh = new THREE.Mesh(this.charPickGeo, this.pickMat);
        pickMesh.layers.set(layerPickable);
        pickMesh.userData = { pickKind: 'character', agentId: ch.id };

        charactersGroup.add(container);
        pickableGroup.add(pickMesh);

        entry = {
          container,
          glbActor: null,
          faceOverlay: null,
          roleSockets: null,
          fallbackRig: null,
          voxelRig: null,
          visualKey: nextVisualKey,
          shadowDisc,
          pickMesh,
          doneFlashUntilMs: 0,
          wasWalkingChoreo: false,
        };
        this.actors.set(ch.id, entry);
      } else if (entry.visualKey !== nextVisualKey) {
        // Re-key cached 3D actors cleanly when roleSlug / visualProfile changes (e.g. company hot-swap)
        entry.roleSockets?.dispose();
        entry.roleSockets = null;
        entry.faceOverlay?.dispose();
        entry.faceOverlay = null;
        if (entry.glbActor) {
          entry.container.remove(entry.glbActor.root);
          entry.glbActor.dispose();
          entry.glbActor = null;
        }
        if (entry.voxelRig) {
          entry.container.remove(entry.voxelRig.root);
          entry.voxelRig.dispose();
          entry.voxelRig = null;
        }
        entry.visualKey = nextVisualKey;
      }

      // Determine ergonomic seated status (typing OR resting/idle right on own chair tile)
      const assignedSeat = ch.seatId ? seats?.get(ch.seatId) : undefined;
      const seatErgo = ch.seatId ? ergonomics?.seats.get(ch.seatId) : undefined;
      const atOwnSeat = Boolean(
        assignedSeat &&
          ch.tileCol === assignedSeat.seatCol &&
          ch.tileRow === assignedSeat.seatRow &&
          ch.path.length === 0,
      );
      const isSeated =
        ch.state === CharacterState.TYPE || (atOwnSeat && ch.state !== CharacterState.WALK);

      const effectiveDir = isSeated && assignedSeat ? assignedSeat.facingDir : ch.dir;
      const yaw = dirToWorldYaw(effectiveDir);

      // Snap seated characters cleanly to their coupled ergonomic chair coordinate (knees under desk, hands on keyboard!)
      let wx = ch.x / TILE_SIZE;
      let wz = ch.y / TILE_SIZE;
      if (isSeated && seatErgo) {
        wx = seatErgo.characterX;
        wz = seatErgo.characterZ;
      } else if (isSeated) {
        wx += Math.sin(yaw) * 0.08;
        wz += Math.cos(yaw) * 0.08;
      }

      entry.container.position.set(wx, 0, wz);
      entry.container.rotation.y = yaw;
      entry.pickMesh.position.set(wx, isSeated ? 0.9 : 0.72, wz);
      entry.shadowDisc.visible = !isSeated;

      if (style === 'chibi') {
        if (entry.voxelRig) entry.voxelRig.root.visible = false;

        // Upgrade seamlessly to Rigged CC0 Kenney Mini Character GLB as soon as cached!
        if (!entry.glbActor) {
          const glb = instantiateRiggedGlbActor(ch.id, ch.isSubagent, ch.roleSlug, ch.visualProfile);
          if (glb) {
            entry.glbActor = glb;
            entry.container.add(glb.root);

            if (!ch.isSubagent) {
              const visual = select3DVisualForRole(ch.roleSlug, ch.id, false, ch.visualProfile);
              entry.roleSockets = attachRoleAccessoriesByPreset(
                visual.accessoryPreset,
                glb.bones.head,
                glb.bones.torso,
                this.clayKit,
                visual.accentColor,
              );
              const pal = extractCharacterPalette(ch.palette, ch.repeat);
              entry.faceOverlay = createCharacterFaceOverlay(pal.skinHex);
              if (glb.bones.head) {
                glb.bones.head.add(entry.faceOverlay.mesh);
              }
            }

            if (entry.fallbackRig) {
              entry.fallbackRig.root.visible = false;
            }
          }
        }

        if (entry.glbActor) {
          const actor = entry.glbActor;
          actor.root.visible = true;
          if (entry.fallbackRig) entry.fallbackRig.root.visible = false;

          // 1. Transition rigged clip smoothly (walk / sit / idle)
          if (ch.state === CharacterState.WALK) {
            transitionActorClip(actor, 'walk', 0.14);
            actor.root.position.y = 0;
          } else if (isSeated) {
            transitionActorClip(actor, 'sit', 0.16);
            // Lift pelvis flush ON TOP of ergonomic chair seat cushion (y = 0.42)
            actor.root.position.y = ERGONOMIC_3D.glbSeatedLiftY;
          } else {
            transitionActorClip(actor, 'idle', 0.18);
            actor.root.position.y = 0;
          }

          // 2. Step AnimationMixer with real frame delta
          actor.mixer.update(clampedDt);

          // 3. Keyboard-Anchored Hand Rig (runs AFTER mixer.update so hands touch the keyboard!)
          if (isSeated && seatErgo?.keyboardWorldPos && actor.bones.armLeft && actor.bones.armRight) {
            const angles = computeSeatedTypingArmAngles(
              wx,
              wz,
              yaw,
              seatErgo.keyboardWorldPos,
            );
            actor.bones.armLeft.rotation.order = 'YXZ';
            actor.bones.armRight.rotation.order = 'YXZ';

            if (ch.isActive) {
              // Crisp alternating keystroke typing bounce directly on keyboard keys
              const phase = nowMs * 0.02 + ch.id * 1.9;
              const tapL = Math.sin(phase) * 0.055;
              const tapR = Math.sin(phase + Math.PI) * 0.055;
              const sweepL = Math.cos(phase * 0.5) * 0.045;
              const sweepR = Math.sin(phase * 0.45) * 0.045;

              actor.bones.armLeft.rotation.set(0, angles.leftRotY + sweepL, angles.leftRotZ + tapL);
              actor.bones.armRight.rotation.set(0, angles.rightRotY + sweepR, angles.rightRotZ - tapR);

              if (actor.bones.head) {
                actor.bones.head.rotation.x = 0.05 + Math.sin(nowMs * 0.004 + ch.id) * 0.025;
                actor.bones.head.rotation.y = Math.sin(nowMs * 0.0018 + ch.id) * 0.09;
              }
            } else {
              // Relaxed seated resting pose: left hand on keyboard edge, right hand relaxed toward mouse
              const breath = Math.sin(nowMs * 0.0024 + ch.id * 1.3);
              actor.bones.armLeft.rotation.set(0, angles.leftRotY + 0.06, angles.leftRotZ - 0.04 + breath * 0.015);
              actor.bones.armRight.rotation.set(0, angles.rightRotY - 0.09, angles.rightRotZ + 0.04 - breath * 0.015);

              if (actor.bones.head) {
                actor.bones.head.rotation.x = 0.02 + breath * 0.02;
                actor.bones.head.rotation.y = Math.sin(nowMs * 0.001 + ch.id * 2.1) * 0.14;
              }
            }
          }

          // 4. Update 5-state Dynamic Facial Expression Overlay + Blinking
          if (entry.faceOverlay) {
            const expr = this.resolveFaceExpression(ch, entry, isSeated, nowMs);
            entry.faceOverlay.updateExpression(expr, ch.blinkShut > 0);
          }
        } else {
          // Graceful Cozy Soft Clay fallback while GLB streams in (or in headless tests)
          if (!entry.fallbackRig || entry.fallbackRig.paletteKey !== palKey) {
            if (entry.fallbackRig) entry.container.remove(entry.fallbackRig.root);
            const pal = extractCharacterPalette(ch.palette, ch.repeat);
            entry.fallbackRig = this.buildFallbackClayRig(pal, palKey);
            entry.container.add(entry.fallbackRig.root);
          }
          const rig = entry.fallbackRig;
          rig.root.visible = true;

          if (ch.state === CharacterState.WALK) {
            const phase = nowMs * 0.013 + ch.id * 1.7;
            const swing = Math.sin(phase) * 0.55;
            rig.bodyPivot.position.y = Math.abs(Math.sin(phase)) * 0.045;
            rig.legLeftPivot.rotation.x = swing;
            rig.legRightPivot.rotation.x = -swing;
            rig.armLeftPivot.rotation.x = -swing * 0.7;
            rig.armRightPivot.rotation.x = swing * 0.7;
          } else if (isSeated) {
            rig.bodyPivot.position.y = 0.22;
            rig.legLeftPivot.rotation.x = -1.35;
            rig.legRightPivot.rotation.x = -1.35;
            const tap = ch.isActive ? Math.sin(nowMs * 0.02 + ch.id) * 0.1 : 0;
            rig.armLeftPivot.rotation.x = -1.2 + tap;
            rig.armRightPivot.rotation.x = -1.2 - tap;
          } else {
            const breath = Math.sin(nowMs * 0.003 + ch.id);
            rig.bodyPivot.position.y = breath * 0.012;
            rig.legLeftPivot.rotation.x = 0;
            rig.legRightPivot.rotation.x = 0;
            rig.armLeftPivot.rotation.x = breath * 0.04;
            rig.armRightPivot.rotation.x = -breath * 0.04;
          }
        }
      } else {
        // 3D Pixel (MagicaVoxel-grade Articulated Voxel Rig + Keyboard Hand Coupling + 5-State Pixel Face)
        if (entry.glbActor) entry.glbActor.root.visible = false;
        if (entry.fallbackRig) entry.fallbackRig.root.visible = false;

        if (!entry.voxelRig) {
          entry.voxelRig = buildArticulatedVoxelActor(
            ch.id,
            ch.isSubagent,
            this.voxelLitMat,
            this.voxelSilMat,
            ch.roleSlug,
            ch.visualProfile,
          );
          entry.container.add(entry.voxelRig.root);
        }

        const rig = entry.voxelRig;
        rig.root.visible = true;
        rig.armLeftPivot.rotation.order = 'YXZ';
        rig.armRightPivot.rotation.order = 'YXZ';

        if (ch.state === CharacterState.WALK) {
          const phase = nowMs * 0.013 + ch.id * 1.7;
          const swing = Math.sin(phase) * 0.62;
          rig.bodyPivot.position.set(0, Math.abs(Math.sin(phase)) * 0.045, 0);
          rig.torsoGroup.rotation.set(0.06, 0, 0);
          rig.legLeftPivot.rotation.set(swing, 0, 0);
          rig.legRightPivot.rotation.set(-swing, 0, 0);
          rig.armLeftPivot.rotation.set(-swing * 0.72, 0, 0);
          rig.armRightPivot.rotation.set(swing * 0.72, 0, 0);
          rig.headPivot.rotation.set(0, Math.sin(phase * 0.5) * 0.06, Math.sin(phase) * 0.03);
        } else if (isSeated) {
          // Sit flush ON TOP of ergonomic swivel chair cushion (y=0.42), thighs tucked neatly under desk (y=0.60)
          rig.bodyPivot.position.set(0, VOXEL_ERGONOMICS.seatedBodyLiftY, 0);
          rig.torsoGroup.rotation.set(0.04, 0, 0);
          rig.legLeftPivot.rotation.set(-Math.PI / 2, 0, 0);
          rig.legRightPivot.rotation.set(-Math.PI / 2, 0, 0);

          if (seatErgo?.keyboardWorldPos) {
            const angles = computeVoxelSeatedArmAngles(wx, wz, yaw, seatErgo.keyboardWorldPos);
            if (ch.isActive) {
              const phase = nowMs * 0.02 + ch.id * 1.9;
              const tapL = Math.sin(phase) * 0.06;
              const tapR = Math.sin(phase + Math.PI) * 0.06;
              rig.armLeftPivot.rotation.set(angles.leftRotX + tapL, angles.leftRotY, 0);
              rig.armRightPivot.rotation.set(angles.rightRotX + tapR, angles.rightRotY, 0);
              rig.headPivot.rotation.set(
                0.05 + Math.sin(nowMs * 0.004 + ch.id) * 0.025,
                Math.sin(nowMs * 0.0018 + ch.id) * 0.09,
                0,
              );
            } else {
              const breath = Math.sin(nowMs * 0.0024 + ch.id * 1.3);
              rig.armLeftPivot.rotation.set(
                angles.leftRotX + 0.04 + breath * 0.014,
                angles.leftRotY + 0.06,
                0,
              );
              rig.armRightPivot.rotation.set(
                angles.rightRotX + 0.04 - breath * 0.014,
                angles.rightRotY - 0.09,
                0,
              );
              rig.headPivot.rotation.set(
                0.02 + breath * 0.02,
                Math.sin(nowMs * 0.001 + ch.id * 2.1) * 0.12,
                0,
              );
            }
          } else {
            rig.armLeftPivot.rotation.set(-0.95, 0, 0);
            rig.armRightPivot.rotation.set(-0.95, 0, 0);
            rig.headPivot.rotation.set(0, 0, 0);
          }
        } else {
          const breath = Math.sin(nowMs * 0.003 + ch.id);
          rig.bodyPivot.position.set(0, breath * 0.012, 0);
          rig.torsoGroup.rotation.set(0, 0, 0);
          rig.legLeftPivot.rotation.set(0, 0, 0);
          rig.legRightPivot.rotation.set(0, 0, 0);
          rig.armLeftPivot.rotation.set(breath * 0.04, 0, 0);
          rig.armRightPivot.rotation.set(-breath * 0.04, 0, 0);
          rig.headPivot.rotation.set(breath * 0.02, Math.sin(nowMs * 0.0012 + ch.id) * 0.1, 0);
        }

        if (rig.antennaTip) {
          rig.antennaTip.position.y = 12 * VOXEL_CHAR_UNIT + Math.sin(nowMs * 0.008 + ch.id) * 0.016;
        }

        const expr = this.resolveFaceExpression(ch, entry, isSeated, nowMs);
        rig.updateFace(expr, ch.blinkShut > 0);
      }

      if (selectedAgentId === ch.id) {
        selectionRing.visible = true;
        selectionRing.position.set(wx, 0.022, wz);
      }
    }

    if (selectedAgentId === null) {
      selectionRing.visible = false;
    }

    for (const [id, entry] of this.actors) {
      if (!liveIds.has(id)) {
        entry.roleSockets?.dispose();
        entry.faceOverlay?.dispose();
        entry.glbActor?.dispose();
        entry.voxelRig?.dispose();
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
    _voxelCache: VoxelGeometryCache,
  ): void {
    void _voxelCache;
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
        pet.petType === 0 ? 0xe07a5f : 0x4b5563,
      );

      let pm = this.pets.get(pet.id);
      if (!pm) {
        const container = new THREE.Group();
        const shadowDisc = new THREE.Mesh(this.shadowGeo, this.shadowMat);
        shadowDisc.scale.setScalar(0.66);
        shadowDisc.position.y = 0.014;
        container.add(shadowDisc);

        const pickMesh = new THREE.Mesh(this.petPickGeo, this.pickMat);
        pickMesh.layers.set(layerPickable);
        pickMesh.userData = { pickKind: 'pet', petId: pet.id };

        charactersGroup.add(container);
        pickableGroup.add(pickMesh);

        pm = {
          container,
          chibiGroup: null,
          chibiTail: null,
          chibiLegs: [],
          voxelPet: null,
          shadowDisc,
          pickMesh,
          tintHex,
          petType: pet.petType,
        };
        this.pets.set(pet.id, pm);
      }

      const px = pet.x / TILE_SIZE;
      const pz = pet.y / TILE_SIZE;
      const yaw = dirToWorldYaw(pet.dir);
      pm.container.position.set(px, 0, pz);
      pm.container.rotation.y = yaw;
      pm.pickMesh.position.set(px, 0.42, pz);

      const walking = pet.path.length > 0;
      const trotPhase = nowMs * 0.018;

      if (style === 'chibi') {
        if (pm.voxelPet) pm.voxelPet.root.visible = false;
        if (!pm.chibiGroup) {
          const built = this.buildCozyClayPet(pm.tintHex, pm.petType);
          pm.chibiGroup = built.group;
          pm.chibiTail = built.tail;
          pm.chibiLegs = built.legs;
          pm.container.add(pm.chibiGroup);
        }
        pm.chibiGroup.visible = true;
        pm.chibiGroup.position.y = walking ? Math.abs(Math.sin(trotPhase)) * 0.042 : 0;
        if (pm.chibiLegs.length === 4) {
          const legSwing = walking ? Math.sin(trotPhase) * 0.5 : 0;
          pm.chibiLegs[0]!.rotation.x = legSwing;
          pm.chibiLegs[1]!.rotation.x = -legSwing;
          pm.chibiLegs[2]!.rotation.x = -legSwing;
          pm.chibiLegs[3]!.rotation.x = legSwing;
        }
        if (pm.chibiTail) {
          pm.chibiTail.rotation.z = Math.sin(nowMs * (walking ? 0.014 : 0.007)) * 0.35;
        }
      } else {
        if (pm.chibiGroup) pm.chibiGroup.visible = false;
        if (!pm.voxelPet) {
          pm.voxelPet = buildArticulatedVoxelPet(pm.petType, this.voxelLitMat, this.voxelSilMat);
          pm.container.add(pm.voxelPet.root);
        }
        pm.voxelPet.root.visible = true;
        pm.voxelPet.bodyGroup.position.y = walking ? Math.abs(Math.sin(trotPhase)) * 0.04 : 0;
        if (pm.voxelPet.legs.length === 4) {
          const legSwing = walking ? Math.sin(trotPhase) * 0.52 : 0;
          pm.voxelPet.legs[0]!.rotation.x = legSwing;
          pm.voxelPet.legs[1]!.rotation.x = -legSwing;
          pm.voxelPet.legs[2]!.rotation.x = -legSwing;
          pm.voxelPet.legs[3]!.rotation.x = legSwing;
        }
        pm.voxelPet.tailPivot.rotation.z = Math.sin(nowMs * (walking ? 0.015 : 0.008)) * 0.36;
      }
    }

    for (const [id, pm] of this.pets) {
      if (!liveIds.has(id)) {
        pm.voxelPet?.dispose();
        charactersGroup.remove(pm.container);
        pickableGroup.remove(pm.pickMesh);
        this.pets.delete(id);
      }
    }
  }

  dispose(): void {
    for (const entry of this.actors.values()) {
      entry.roleSockets?.dispose();
      entry.faceOverlay?.dispose();
      entry.glbActor?.dispose();
      entry.voxelRig?.dispose();
    }
    for (const pm of this.pets.values()) {
      pm.voxelPet?.dispose();
    }
    for (const g of this.sharedGeos) g.dispose();
    for (const m of this.sharedMats) m.dispose();
    this.clayKit.dispose();
    this.sharedGeos.length = 0;
    this.sharedMats.length = 0;
    this.actors.clear();
    this.pets.clear();
  }
}

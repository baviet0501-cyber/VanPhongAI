import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

import { stylizeLoadedGlbToSoftClay } from './cozyClayMaterials.js';
import { ERGONOMIC_3D } from './workstationErgonomics.js';

/**
 * Canonical 9 Vietnamese AI Office Staff -> CC0 Kenney Mini Characters 2.0 mapping
 * (All files bundled offline in `public/assets/models/characters/`, CC0 1.0 license).
 */
export const ROLE_TO_GLB_FILE: readonly string[] = [
  'character-male-d.glb',   // 01. Trợ Lý Điều Hành (LEAD) — Dark suit & red tie
  'character-male-e.glb',   // 02. Nghiên Cứu — Research coat & round glasses
  'character-female-c.glb', // 03. Content & Đa Kênh — Purple bun & coral headband
  'character-female-b.glb', // 04. Thiết Kế & Media — Twin space buns & yellow headband
  'character-male-f.glb',   // 05. Quảng Cáo — Emerald casual shirt & dark hair
  'character-female-d.glb', // 06. SP & Copywriter — Lavender executive suit & bun
  'character-female-f.glb', // 07. Chốt Sale — Auburn ponytail & dark stylish jacket
  'character-male-a.glb',   // 08. Kế Toán & ROI — Round glasses & forest green sweater
  'character-female-e.glb', // 09. Kỹ Thuật (Tech) — Black ponytail & tech coat
] as const;

export const SUBAGENT_GLB_FILE = 'character-robot.glb';

export interface RiggedGlbActor {
  root: THREE.Group;
  modelRoot: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  actions: {
    idle: THREE.AnimationAction | null;
    walk: THREE.AnimationAction | null;
    sit: THREE.AnimationAction | null;
    emoteYes: THREE.AnimationAction | null;
  };
  bones: {
    root: THREE.Object3D | null;
    torso: THREE.Object3D | null;
    head: THREE.Object3D | null;
    armLeft: THREE.Object3D | null;
    armRight: THREE.Object3D | null;
    legLeft: THREE.Object3D | null;
    legRight: THREE.Object3D | null;
  };
  activeClip: 'idle' | 'walk' | 'sit' | 'emoteYes' | null;
  glbFile: string;
  dispose: () => void;
}

const templateCache = new Map<string, GLTF>();
const pendingLoads = new Map<string, Promise<GLTF | null>>();
const failedLoads = new Set<string>();
const readyListeners = new Set<() => void>();

let sharedLoader: GLTFLoader | null = null;

function getLoader(): GLTFLoader {
  if (!sharedLoader) {
    sharedLoader = new GLTFLoader();
  }
  return sharedLoader;
}

function resolveModelUrl(fileName: string): string {
  const metaEnv = (import.meta as unknown as { env?: { BASE_URL?: string } }).env;
  const base = metaEnv?.BASE_URL ?? './';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}assets/models/characters/${fileName}`;
}

export function selectGlbFileForAgent(agentId: number, isSubagent: boolean): string {
  if (isSubagent) return SUBAGENT_GLB_FILE;
  const idx = (Math.abs(agentId) - 1) % ROLE_TO_GLB_FILE.length;
  return ROLE_TO_GLB_FILE[idx] ?? ROLE_TO_GLB_FILE[0]!;
}

export function subscribeCharacterAssetsReady(cb: () => void): () => void {
  readyListeners.add(cb);
  return () => {
    readyListeners.delete(cb);
  };
}

function notifyReady(): void {
  for (const cb of readyListeners) {
    try {
      cb();
    } catch {
      // Ignore subscriber errors during teardown
    }
  }
}

/**
 * Triggers non-blocking background loading & caching of a single GLB file.
 */
export function ensureGlbLoaded(fileName: string): void {
  if (templateCache.has(fileName) || pendingLoads.has(fileName) || failedLoads.has(fileName)) {
    return;
  }
  // Skip network fetch in non-browser unit tests without window/fetch
  if (typeof globalThis === 'undefined' || !('window' in globalThis) || typeof fetch === 'undefined') {
    return;
  }

  const url = resolveModelUrl(fileName);
  const promise = getLoader()
    .loadAsync(url)
    .then((gltf) => {
      templateCache.set(fileName, gltf);
      pendingLoads.delete(fileName);
      notifyReady();
      return gltf;
    })
    .catch(() => {
      failedLoads.add(fileName);
      pendingLoads.delete(fileName);
      return null;
    });
  pendingLoads.set(fileName, promise);
}

/**
 * Preloads all 9 canonical staff GLBs + robot subagent GLB in parallel once.
 */
export function preloadAllOfficeCharacterGlbs(): void {
  for (const file of ROLE_TO_GLB_FILE) {
    ensureGlbLoaded(file);
  }
  ensureGlbLoaded(SUBAGENT_GLB_FILE);
}

function findClip(clips: THREE.AnimationClip[], candidates: readonly string[]): THREE.AnimationClip | null {
  for (const name of candidates) {
    const exact = clips.find((c) => c.name.toLowerCase() === name.toLowerCase());
    if (exact) return exact;
  }
  return null;
}

/**
 * Instantiates an independently animated Cozy Soft Clay rigged GLB actor using SkeletonUtils.clone.
 * Returns null if the GLB is still downloading (caller smoothly renders the fallback rig until ready).
 */
export function instantiateRiggedGlbActor(
  agentId: number,
  isSubagent: boolean,
): RiggedGlbActor | null {
  const fileName = selectGlbFileForAgent(agentId, isSubagent);
  const template = templateCache.get(fileName);
  if (!template) {
    ensureGlbLoaded(fileName);
    return null;
  }

  const root = new THREE.Group();
  const modelRoot = SkeletonUtils.clone(template.scene);
  modelRoot.scale.setScalar(ERGONOMIC_3D.glbCharacterScale);
  root.add(modelRoot);

  // Convert GLB materials to unified Cozy Soft Clay (matte, zero plastic glare, soft warm rim)
  const clonedMaterials = stylizeLoadedGlbToSoftClay(modelRoot, {
    roughness: 0.9,
    envMapIntensity: 0.18,
    rimStrength: 0.14,
    stencilRef: 2,
  });

  const mixer = new THREE.AnimationMixer(modelRoot);
  const clips = template.animations ?? [];
  const idleClip = findClip(clips, ['idle', 'static']);
  const walkClip = findClip(clips, ['walk', 'sprint']);
  const sitClip = findClip(clips, ['sit', 'drive', 'idle']);
  const emoteYesClip = findClip(clips, ['emote-yes', 'idle']);

  const actions = {
    idle: idleClip ? mixer.clipAction(idleClip) : null,
    walk: walkClip ? mixer.clipAction(walkClip) : null,
    sit: sitClip ? mixer.clipAction(sitClip) : null,
    emoteYes: emoteYesClip ? mixer.clipAction(emoteYesClip) : null,
  };

  if (actions.idle) {
    actions.idle.play();
  }

  const bones = {
    root: modelRoot.getObjectByName('root') ?? null,
    torso: modelRoot.getObjectByName('torso') ?? null,
    head: modelRoot.getObjectByName('head') ?? null,
    armLeft: modelRoot.getObjectByName('arm-left') ?? null,
    armRight: modelRoot.getObjectByName('arm-right') ?? null,
    legLeft: modelRoot.getObjectByName('leg-left') ?? null,
    legRight: modelRoot.getObjectByName('leg-right') ?? null,
  };

  return {
    root,
    modelRoot,
    mixer,
    actions,
    bones,
    activeClip: actions.idle ? 'idle' : null,
    glbFile: fileName,
    dispose: () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(modelRoot);
      for (const m of clonedMaterials) {
        m.dispose();
      }
    },
  };
}

/**
 * Smoothly cross-fades the actor's AnimationMixer to the target clip.
 */
export function transitionActorClip(
  actor: RiggedGlbActor,
  target: 'idle' | 'walk' | 'sit' | 'emoteYes',
  fadeSec = 0.16,
): void {
  if (actor.activeClip === target) return;
  const next = actor.actions[target];
  if (!next) return;

  const prev = actor.activeClip ? actor.actions[actor.activeClip] : null;
  next.reset();
  next.setEffectiveTimeScale(target === 'walk' ? 1.35 : 1.0);
  next.setEffectiveWeight(1.0);
  next.play();

  if (prev && prev !== next) {
    prev.crossFadeTo(next, fadeSec, false);
  }
  actor.activeClip = target;
}

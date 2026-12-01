import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

import type { AgentVisualProfile } from '../types.js';
import { normalizeAccessoryPreset } from './characterModularSockets.js';
import { stylizeLoadedGlbToSoftClay } from './cozyClayMaterials.js';
import { ERGONOMIC_3D } from './workstationErgonomics.js';

/**
 * Verified CC0 1.0 Kenney Mini Characters 2.0 `.glb` files bundled offline on disk under
 * `public/assets/models/characters/` (zero HTTP 404 guarantee).
 */
export const BUNDLED_CHARACTER_GLBS: readonly string[] = [
  'character-male-d.glb',
  'character-male-e.glb',
  'character-female-c.glb',
  'character-female-b.glb',
  'character-male-f.glb',
  'character-female-d.glb',
  'character-female-f.glb',
  'character-male-a.glb',
  'character-female-e.glb',
] as const;

const BUNDLED_CHARACTER_GLB_SET = new Set<string>(BUNDLED_CHARACTER_GLBS);

/**
 * Legacy unbundled Kenney filenames remapped cleanly to bundled equivalents so
 * `GLTFLoader` never hits an HTTP 404 on stale saved profiles or fixtures.
 */
const LEGACY_UNBUNDLED_GLB_FALLBACKS: Readonly<Record<string, string>> = {
  'character-female-a.glb': 'character-female-d.glb',
  'character-male-b.glb': 'character-male-f.glb',
  'character-male-c.glb': 'character-male-e.glb',
};

/**
 * Canonical 9 Vietnamese AI Office Staff -> CC0 Kenney Mini Characters 2.0 mapping
 * (All files bundled offline in `public/assets/models/characters/`, CC0 1.0 license).
 */
export const ROLE_TO_GLB_FILE: readonly string[] = [
  'character-male-d.glb', // 01. Trợ Lý Điều Hành (LEAD) — Dark suit & red tie
  'character-male-e.glb', // 02. Nghiên Cứu — Research coat & round glasses
  'character-female-c.glb', // 03. Content & Đa Kênh — Purple bun & coral headband
  'character-female-b.glb', // 04. Thiết Kế & Media — Twin space buns & yellow headband
  'character-male-f.glb', // 05. Quảng Cáo — Emerald casual shirt & dark hair
  'character-female-d.glb', // 06. SP & Copywriter — Lavender executive suit & bun
  'character-female-f.glb', // 07. Chốt Sale — Auburn ponytail & dark stylish jacket
  'character-male-a.glb', // 08. Kế Toán & ROI — Round glasses & forest green sweater
  'character-female-e.glb', // 09. Kỹ Thuật (Tech) — Black ponytail & tech coat
] as const;

export const SUBAGENT_GLB_FILE = 'character-robot.glb';

export interface RoleVisual3DSpec {
  glbFile: string;
  outfitTintHex: number | null;
  accessoryPreset: string;
  accentColor: number;
}

const CANONICAL_VISUAL_SPECS: Readonly<Record<string, RoleVisual3DSpec>> = {
  ceo: {
    glbFile: 'character-male-d.glb',
    outfitTintHex: null,
    accessoryPreset: 'ceo-lead',
    accentColor: 0xeab308,
  },
  leader: {
    glbFile: 'character-female-d.glb',
    outfitTintHex: 0xa855f7,
    accessoryPreset: 'leader-strategist',
    accentColor: 0xa855f7,
  },
  'nghien-cuu': {
    glbFile: 'character-male-e.glb',
    outfitTintHex: null,
    accessoryPreset: 'researcher',
    accentColor: 0x3b82f6,
  },
  content: {
    glbFile: 'character-female-c.glb',
    outfitTintHex: null,
    accessoryPreset: 'content-writer',
    accentColor: 0xe57c66,
  },
  media: {
    glbFile: 'character-female-b.glb',
    outfitTintHex: null,
    accessoryPreset: 'media-artist',
    accentColor: 0xc84b6b,
  },
  social: {
    glbFile: 'character-male-f.glb',
    outfitTintHex: 0x14b8a6,
    accessoryPreset: 'social-megaphone',
    accentColor: 0x14b8a6,
  },
  seeding: {
    glbFile: 'character-male-e.glb',
    outfitTintHex: 0x84cc16,
    accessoryPreset: 'seeding-community',
    accentColor: 0x84cc16,
  },
  'facebook-ads': {
    glbFile: 'character-male-f.glb',
    outfitTintHex: null,
    accessoryPreset: 'fb-ads-visor',
    accentColor: 0x2563eb,
  },
  'tiktok-ads': {
    glbFile: 'character-female-b.glb',
    outfitTintHex: 0xec4899,
    accessoryPreset: 'tiktok-ringlight',
    accentColor: 0xec4899,
  },
  'google-ads': {
    glbFile: 'character-male-a.glb',
    outfitTintHex: 0x10b981,
    accessoryPreset: 'google-ads-compass',
    accentColor: 0x10b981,
  },
  'san-pham-dao-tao': {
    glbFile: 'character-female-d.glb',
    outfitTintHex: null,
    accessoryPreset: 'product-badge',
    accentColor: 0xf97316,
  },
  'sale-cskh': {
    glbFile: 'character-female-f.glb',
    outfitTintHex: null,
    accessoryPreset: 'sales-headset',
    accentColor: 0xef4444,
  },
  'so-lieu': {
    glbFile: 'character-male-a.glb',
    outfitTintHex: null,
    accessoryPreset: 'finance-tie',
    accentColor: 0x2b6cb0,
  },
  tech: {
    glbFile: 'character-female-e.glb',
    outfitTintHex: null,
    accessoryPreset: 'tech-headphones',
    accentColor: 0x38bdf8,
  },
  'web-seo': {
    glbFile: 'character-male-e.glb',
    outfitTintHex: 0x06b6d4,
    accessoryPreset: 'seo-lens',
    accentColor: 0x06b6d4,
  },
  'san-xuat': {
    glbFile: 'character-male-d.glb',
    outfitTintHex: 0xf59e0b,
    accessoryPreset: 'video-clapper',
    accentColor: 0xf59e0b,
  },
};

/**
 * Full 3D visual registry covering all 16 canonical v5 role slugs AND all 9 v4.1 legacy
 * staff aliases, guaranteeing 16 strictly unique `(glbFile, outfitTintHex, accessoryPreset)`
 * tuples on verified bundled CC0 GLBs.
 */
export const ROLE_SLUG_TO_VISUAL_3D: Readonly<Record<string, RoleVisual3DSpec>> = {
  ...CANONICAL_VISUAL_SPECS,
  // Legacy v4.1 aliases
  'chief-of-staff': CANONICAL_VISUAL_SPECS['ceo']!,
  'market-researcher': CANONICAL_VISUAL_SPECS['nghien-cuu']!,
  'content-studio-writer': CANONICAL_VISUAL_SPECS['content']!,
  'creative-media-producer': CANONICAL_VISUAL_SPECS['media']!,
  'ads-growth-optimizer': CANONICAL_VISUAL_SPECS['facebook-ads']!,
  'offer-sales-copywriter': CANONICAL_VISUAL_SPECS['san-pham-dao-tao']!,
  'sales-cskh-specialist': CANONICAL_VISUAL_SPECS['sale-cskh']!,
  'finance-roi-auditor': CANONICAL_VISUAL_SPECS['so-lieu']!,
  'tech-payment-guardian': CANONICAL_VISUAL_SPECS['tech']!,
};

const LEGACY_9_SPECS: readonly RoleVisual3DSpec[] = [
  CANONICAL_VISUAL_SPECS['ceo']!,
  CANONICAL_VISUAL_SPECS['nghien-cuu']!,
  CANONICAL_VISUAL_SPECS['content']!,
  CANONICAL_VISUAL_SPECS['media']!,
  CANONICAL_VISUAL_SPECS['facebook-ads']!,
  CANONICAL_VISUAL_SPECS['san-pham-dao-tao']!,
  CANONICAL_VISUAL_SPECS['sale-cskh']!,
  CANONICAL_VISUAL_SPECS['so-lieu']!,
  CANONICAL_VISUAL_SPECS['tech']!,
] as const;

const CUSTOM_OVERFLOW_TINT_PALETTE: readonly number[] = [
  0x8b5cf6, 0x0d9488, 0xf43f5e, 0x6366f1, 0x65a30d, 0xea580c, 0x0ea5e9, 0xd946ef, 0xca8a04,
  0x22c55e, 0xfb7185, 0x4f46e5,
] as const;

function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function parseHexColorString(color: string | undefined): number | undefined {
  if (typeof color !== 'string') return undefined;
  const trimmed = color.trim();
  const normalized = trimmed.startsWith(String.fromCharCode(35)) ? trimmed.slice(1) : trimmed;
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) return undefined;
  const parsed = Number.parseInt(normalized, 16);
  return Number.isFinite(parsed) ? parsed & 0xffffff : undefined;
}

/**
 * Resolves any requested `.glb` filename strictly onto an on-disk bundled CC0 file
 * (`BUNDLED_CHARACTER_GLBS` or `SUBAGENT_GLB_FILE`), cleanly remapping legacy unbundled
 * references so `GLTFLoader` never requests a missing file (zero HTTP 404).
 */
export function resolveBundledGlbFile(requested: string | undefined, fallbackIdx: number): string {
  const trimmed = typeof requested === 'string' ? requested.trim() : '';
  if (trimmed === SUBAGENT_GLB_FILE || BUNDLED_CHARACTER_GLB_SET.has(trimmed)) {
    return trimmed;
  }
  const remapped = Object.prototype.hasOwnProperty.call(LEGACY_UNBUNDLED_GLB_FALLBACKS, trimmed)
    ? LEGACY_UNBUNDLED_GLB_FALLBACKS[trimmed]
    : undefined;
  if (remapped) {
    return remapped;
  }
  const safeIdx = Number.isFinite(fallbackIdx) ? Math.abs(Math.trunc(fallbackIdx)) : 0;
  return BUNDLED_CHARACTER_GLBS[safeIdx % BUNDLED_CHARACTER_GLBS.length]!;
}

/**
 * Resolves the complete 3D Cozy Soft Clay visual specification (bundled GLB file, optional
 * pastel outfit tint, canonical bone accessory preset, and accent hex) for any canonical
 * v5 slug, legacy v4.1 alias, numeric legacy agentId (`1..9`), or custom `#17+` role.
 */
export function select3DVisualForRole(
  roleSlug: string | undefined,
  agentId: number,
  isSubagent: boolean,
  visualProfile?: AgentVisualProfile,
): RoleVisual3DSpec {
  if (isSubagent) {
    return {
      glbFile: SUBAGENT_GLB_FILE,
      outfitTintHex: null,
      accessoryPreset: 'subagent-robot',
      accentColor: 0x38bdf8,
    };
  }

  const normalizedSlug = typeof roleSlug === 'string' ? roleSlug.trim().toLowerCase() : '';
  const canonical =
    normalizedSlug && Object.prototype.hasOwnProperty.call(ROLE_SLUG_TO_VISUAL_3D, normalizedSlug)
      ? ROLE_SLUG_TO_VISUAL_3D[normalizedSlug]
      : undefined;
  const fallbackIndex = agentId === 0 ? 0 : Math.abs(Math.trunc(agentId)) - 1;

  if (canonical) {
    if (!visualProfile) {
      return { ...canonical };
    }
    const requestedGlb = visualProfile.glbFile?.trim() ?? '';
    const glbFile = requestedGlb
      ? resolveBundledGlbFile(requestedGlb, fallbackIndex)
      : canonical.glbFile;
    const wasRemappedFromUnbundled = Boolean(requestedGlb) && requestedGlb !== glbFile;
    const outfitTintHex =
      typeof visualProfile.outfitTintHex === 'number' && Number.isFinite(visualProfile.outfitTintHex)
        ? visualProfile.outfitTintHex & 0xffffff
        : wasRemappedFromUnbundled || visualProfile.outfitTintHex === undefined
          ? canonical.outfitTintHex
          : null;
    const presetCandidate = visualProfile.accessoryPreset?.trim();
    const accessoryPreset = presetCandidate
      ? normalizeAccessoryPreset(presetCandidate)
      : canonical.accessoryPreset;
    const accentColor = parseHexColorString(visualProfile.accentColor) ?? canonical.accentColor;

    return {
      glbFile,
      outfitTintHex,
      accessoryPreset,
      accentColor,
    };
  }

  if (normalizedSlug.length > 0) {
    const hash = fnv1a32(normalizedSlug);
    const defaultGlb = BUNDLED_CHARACTER_GLBS[hash % BUNDLED_CHARACTER_GLBS.length]!;
    const defaultTint =
      CUSTOM_OVERFLOW_TINT_PALETTE[(hash >>> 4) % CUSTOM_OVERFLOW_TINT_PALETTE.length]!;
    const glbFile = visualProfile?.glbFile?.trim()
      ? resolveBundledGlbFile(visualProfile.glbFile, hash)
      : defaultGlb;
    const outfitTintHex =
      typeof visualProfile?.outfitTintHex === 'number' &&
      Number.isFinite(visualProfile.outfitTintHex)
        ? visualProfile.outfitTintHex & 0xffffff
        : defaultTint;
    const presetRaw = visualProfile?.accessoryPreset?.trim();
    const accessoryPreset = presetRaw
      ? normalizeAccessoryPreset(presetRaw)
      : `custom-${normalizedSlug}`;
    const accentColor = parseHexColorString(visualProfile?.accentColor) ?? outfitTintHex;

    return {
      glbFile,
      outfitTintHex,
      accessoryPreset,
      accentColor,
    };
  }

  const legacySpec =
    LEGACY_9_SPECS[fallbackIndex % LEGACY_9_SPECS.length] ?? LEGACY_9_SPECS[0]!;
  if (!visualProfile) {
    return { ...legacySpec };
  }

  const glbFile = visualProfile.glbFile?.trim()
    ? resolveBundledGlbFile(visualProfile.glbFile, fallbackIndex)
    : legacySpec.glbFile;
  const outfitTintHex =
    typeof visualProfile.outfitTintHex === 'number' && Number.isFinite(visualProfile.outfitTintHex)
      ? visualProfile.outfitTintHex & 0xffffff
      : null;
  const presetRaw = visualProfile.accessoryPreset?.trim();
  const accessoryPreset = presetRaw
    ? normalizeAccessoryPreset(presetRaw)
    : legacySpec.accessoryPreset;
  const accentColor = parseHexColorString(visualProfile.accentColor) ?? legacySpec.accentColor;

  return {
    glbFile,
    outfitTintHex,
    accessoryPreset,
    accentColor,
  };
}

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
  visualSpec?: RoleVisual3DSpec;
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
 * Triggers non-blocking background loading & caching of a single bundled GLB file.
 */
export function ensureGlbLoaded(fileName: string): void {
  const safeFileName = resolveBundledGlbFile(fileName, 0);
  if (
    templateCache.has(safeFileName) ||
    pendingLoads.has(safeFileName) ||
    failedLoads.has(safeFileName)
  ) {
    return;
  }
  // Skip network fetch in non-browser unit tests without window/fetch
  if (typeof globalThis === 'undefined' || !('window' in globalThis) || typeof fetch === 'undefined') {
    return;
  }

  const url = resolveModelUrl(safeFileName);
  const promise = getLoader()
    .loadAsync(url)
    .then((gltf) => {
      templateCache.set(safeFileName, gltf);
      pendingLoads.delete(safeFileName);
      notifyReady();
      return gltf;
    })
    .catch(() => {
      failedLoads.add(safeFileName);
      pendingLoads.delete(safeFileName);
      return null;
    });
  pendingLoads.set(safeFileName, promise);
}

/**
 * Preloads all verified bundled CC0 character GLBs + robot subagent GLB in parallel once.
 */
export function preloadAllOfficeCharacterGlbs(): void {
  for (const file of BUNDLED_CHARACTER_GLBS) {
    ensureGlbLoaded(file);
  }
  ensureGlbLoaded(SUBAGENT_GLB_FILE);
}

function findClip(
  clips: THREE.AnimationClip[],
  candidates: readonly string[],
): THREE.AnimationClip | null {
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
  roleSlug?: string,
  visualProfile?: AgentVisualProfile,
): RiggedGlbActor | null {
  const visual = select3DVisualForRole(roleSlug, agentId, isSubagent, visualProfile);
  const fileName = visual.glbFile;
  const template = templateCache.get(fileName);
  if (!template) {
    ensureGlbLoaded(fileName);
    return null;
  }

  const root = new THREE.Group();
  const modelRoot = SkeletonUtils.clone(template.scene);
  modelRoot.scale.setScalar(ERGONOMIC_3D.glbCharacterScale);
  root.add(modelRoot);

  // Convert GLB materials to unified Cozy Soft Clay (matte, zero plastic glare, soft warm rim, gentle outfit tint)
  const clonedMaterials = stylizeLoadedGlbToSoftClay(modelRoot, {
    roughness: 0.9,
    envMapIntensity: 0.18,
    rimStrength: 0.14,
    stencilRef: 2,
    outfitTintHex: isSubagent ? null : (visual.outfitTintHex ?? null),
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
    visualSpec: visual,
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

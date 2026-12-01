import * as THREE from 'three';

import type { DioramaCharacterStyle } from '../../constants.js';
import type { AgentVisualProfile } from '../types.js';
import {
  ensureGlbLoaded,
  instantiateRiggedGlbActor,
  ROLE_TO_GLB_FILE,
  select3DVisualForRole,
  subscribeCharacterAssetsReady,
} from './characterAssetRegistry.js';
import { createCharacterFaceOverlay } from './characterFaceOverlay.js';
import { attachRoleAccessoriesByPreset } from './characterModularSockets.js';
import { CozyClayMaterialKit } from './cozyClayMaterials.js';
import { buildArticulatedVoxelActor, createCozyVoxelMaterial } from './voxelCharacterRig.js';

const PORTRAIT_PX = 96;

function normalizeRoleSlug(roleSlug: string | undefined): string {
  return typeof roleSlug === 'string' ? roleSlug.trim().toLowerCase() : '';
}

/**
 * Pure cache key for a baked 3D character portrait (Chibi 3D or 3D Pixel Voxel).
 * - Subagents share the robot key (`subagent` / `voxel-subagent`).
 * - Modular v5 roles with a non-empty `roleSlug` key directly by slug (`role-leader`,
 *   `role-web-seo`, `voxel-role-web-seo`, etc.) for zero collision across 16+ roles.
 * - Legacy numeric callers without `roleSlug` preserve `role-1..role-9` / `voxel-role-1..9`.
 */
export function getPortraitCacheKey(
  agentId: number,
  isSubagent = false,
  style: DioramaCharacterStyle = 'chibi',
  roleSlug?: string,
): string {
  const prefix = style === 'voxel' ? 'voxel-' : '';
  if (isSubagent) return `${prefix}subagent`;
  const cleanSlug = normalizeRoleSlug(roleSlug);
  if (cleanSlug.length > 0) {
    return `${prefix}role-${cleanSlug}`;
  }
  const safeId = Number.isFinite(agentId) ? Math.abs(Math.trunc(agentId)) : 1;
  const roleIdx = safeId === 0 ? 1 : ((safeId - 1) % ROLE_TO_GLB_FILE.length) + 1;
  return `${prefix}role-${roleIdx}`;
}

/**
 * Computes portrait camera framing parameters shared by Kenney Mini Characters (scale 1.62)
 * and Articulated 3D Pixel Voxel characters (both stand ~1.24 tiles tall, head center y≈0.84).
 */
export function getPortraitCameraFraming(): {
  fovDeg: number;
  camPos: readonly [number, number, number];
  lookAt: readonly [number, number, number];
  modelYawRad: number;
} {
  return {
    fovDeg: 26,
    camPos: [0, 0.9, 2.08],
    lookAt: [0, 0.84, 0],
    modelYawRad: 0.24,
  };
}

interface PortraitRequest {
  agentId: number;
  isSubagent: boolean;
  style: DioramaCharacterStyle;
  roleSlug?: string;
  visualProfile?: AgentVisualProfile;
  visualSig: string;
}

const portraitCache = new Map<string, string>();
const portraitVisualSigCache = new Map<string, string>();
const pendingKeys = new Map<string, PortraitRequest>();
const listeners = new Set<() => void>();
let portraitsVersion = 0;
let cacheEpoch = 0;
let batchScheduled = false;
let assetSubscriptionInitialized = false;

function computePortraitVisualSig(
  roleSlug: string | undefined,
  agentId: number,
  isSubagent: boolean,
  style: DioramaCharacterStyle,
  visualProfile?: AgentVisualProfile,
): string {
  const cleanSlug = normalizeRoleSlug(roleSlug);
  const effectiveSlug = cleanSlug.length > 0 ? cleanSlug : undefined;
  const visual = select3DVisualForRole(effectiveSlug, agentId, isSubagent, visualProfile);
  return [
    style,
    effectiveSlug ?? '',
    isSubagent ? '1' : '0',
    visual.glbFile,
    visual.outfitTintHex ?? '',
    visual.accessoryPreset,
    visual.accentColor,
    visualProfile?.avatar2dId ?? '',
  ].join('|');
}

function notifyListeners(): void {
  portraitsVersion++;
  for (const cb of listeners) {
    try {
      cb();
    } catch {
      // Ignore subscriber errors during teardown
    }
  }
}

export function subscribe3DPortraits(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function get3DPortraitsVersion(): number {
  return portraitsVersion;
}

export function get3DPortraitCacheEpoch(): number {
  return cacheEpoch;
}

/**
 * Clears baked 3D portrait URLs and queued requests (e.g. on company/roster hot-swap)
 * without creating or leaking WebGL contexts, then notifies subscribers to re-request.
 */
export function invalidate3DPortraits(): void {
  cacheEpoch++;
  portraitCache.clear();
  portraitVisualSigCache.clear();
  pendingKeys.clear();
  notifyListeners();
}

export function getCached3DPortraitUrl(
  agentId: number,
  isSubagent = false,
  style: DioramaCharacterStyle = 'chibi',
  roleSlug?: string,
  visualProfile?: AgentVisualProfile,
): string | null {
  const cleanSlug = normalizeRoleSlug(roleSlug);
  const effectiveSlug = cleanSlug.length > 0 ? cleanSlug : undefined;
  const key = getPortraitCacheKey(agentId, isSubagent, style, effectiveSlug);
  const cached = portraitCache.get(key);
  if (!cached) return null;

  const expectedSig = computePortraitVisualSig(
    effectiveSlug,
    agentId,
    isSubagent,
    style,
    visualProfile,
  );
  const cachedSig = portraitVisualSigCache.get(key);
  if (cachedSig !== undefined && cachedSig !== expectedSig) {
    portraitCache.delete(key);
    portraitVisualSigCache.delete(key);
    return null;
  }
  return cached;
}

interface PortraitCanvasLike {
  width: number;
  height: number;
  toDataURL(type: string): string;
}

function scheduleBakeBatch(): void {
  if (batchScheduled || pendingKeys.size === 0) return;
  if (typeof globalThis === 'undefined' || !('document' in globalThis)) return;
  batchScheduled = true;

  const raf = (globalThis as { requestAnimationFrame?: (cb: () => void) => number })
    .requestAnimationFrame;
  const scheduleFn = typeof raf === 'function' ? raf : (fn: () => void) => setTimeout(fn, 16);

  scheduleFn(() => {
    batchScheduled = false;
    bakeReadyPendingPortraits();
  });
}

function ensureAssetSubscription(): void {
  if (assetSubscriptionInitialized) return;
  assetSubscriptionInitialized = true;
  subscribeCharacterAssetsReady(() => {
    if (pendingKeys.size > 0) {
      scheduleBakeBatch();
    }
  });
}

/**
 * Requests a 3D headshot PNG (Chibi 3D GLB or Articulated 3D Pixel Voxel) for the given agent.
 */
export function request3DPortrait(
  agentId: number,
  isSubagent = false,
  style: DioramaCharacterStyle = 'chibi',
  roleSlug?: string,
  visualProfile?: AgentVisualProfile,
): void {
  const cleanSlug = normalizeRoleSlug(roleSlug);
  const effectiveSlug = cleanSlug.length > 0 ? cleanSlug : undefined;
  const key = getPortraitCacheKey(agentId, isSubagent, style, effectiveSlug);
  const visualSig = computePortraitVisualSig(
    effectiveSlug,
    agentId,
    isSubagent,
    style,
    visualProfile,
  );

  if (portraitCache.has(key)) {
    const cachedSig = portraitVisualSigCache.get(key);
    if (cachedSig === visualSig) return;
    portraitCache.delete(key);
    portraitVisualSigCache.delete(key);
  }

  const existing = pendingKeys.get(key);
  if (
    existing &&
    existing.agentId === agentId &&
    existing.isSubagent === isSubagent &&
    existing.style === style &&
    existing.roleSlug === effectiveSlug &&
    existing.visualSig === visualSig
  ) {
    return;
  }

  ensureAssetSubscription();
  pendingKeys.set(key, {
    agentId,
    isSubagent,
    style,
    roleSlug: effectiveSlug,
    visualProfile,
    visualSig,
  });
  if (style === 'chibi') {
    const visual = select3DVisualForRole(effectiveSlug, agentId, isSubagent, visualProfile);
    ensureGlbLoaded(visual.glbFile);
  }
  scheduleBakeBatch();
}

/**
 * Renders every ready-to-bake queued character using ONE short-lived offscreen WebGLRenderer,
 * exports crisp 96x96 transparent PNG data URLs, and immediately releases the WebGL context.
 */
function bakeReadyPendingPortraits(): void {
  if (pendingKeys.size === 0) return;
  const bakeEpoch = cacheEpoch;

  const readyItems: Array<{ key: string } & PortraitRequest> = [];
  for (const [key, item] of pendingKeys) {
    if (portraitCache.has(key) && portraitVisualSigCache.get(key) === item.visualSig) {
      pendingKeys.delete(key);
      continue;
    }
    readyItems.push({ key, ...item });
  }
  if (readyItems.length === 0) return;

  const doc = (globalThis as { document?: { createElement: (tag: string) => PortraitCanvasLike } })
    .document;
  if (!doc) return;

  let voxelMat: THREE.MeshStandardMaterial | null = null;
  let clayKit: CozyClayMaterialKit | null = null;
  const readyModels: Array<{
    key: string;
    visualSig: string;
    root: THREE.Group;
    dispose: () => void;
    disposed?: boolean;
  }> = [];
  let renderer: THREE.WebGLRenderer | null = null;
  let bakedAny = false;

  try {
    voxelMat = createCozyVoxelMaterial();
    clayKit = new CozyClayMaterialKit();

    for (const item of readyItems) {
      if (item.style === 'voxel') {
        const vActor = buildArticulatedVoxelActor(
          item.agentId,
          item.isSubagent,
          voxelMat,
          null,
          item.roleSlug,
          item.visualProfile,
        );
        readyModels.push({
          key: item.key,
          visualSig: item.visualSig,
          root: vActor.root,
          dispose: () => vActor.dispose(),
        });
      } else {
        const actor = instantiateRiggedGlbActor(
          item.agentId,
          item.isSubagent,
          item.roleSlug,
          item.visualProfile,
        );
        if (!actor) continue;

        let sockets: ReturnType<typeof attachRoleAccessoriesByPreset> | null = null;
        let faceOverlay: ReturnType<typeof createCharacterFaceOverlay> | null = null;
        try {
          if (!item.isSubagent) {
            const visual =
              actor.visualSpec ??
              select3DVisualForRole(item.roleSlug, item.agentId, false, item.visualProfile);
            sockets = attachRoleAccessoriesByPreset(
              visual.accessoryPreset,
              actor.bones.head,
              actor.bones.torso,
              clayKit,
              visual.accentColor,
            );
            faceOverlay = createCharacterFaceOverlay();
            if (actor.bones.head) {
              actor.bones.head.add(faceOverlay.mesh);
            }
          }
          if (actor.actions.idle) {
            actor.actions.idle.reset().play();
            actor.mixer.update(0.01);
          }
        } catch (err) {
          faceOverlay?.dispose();
          sockets?.dispose();
          actor.dispose();
          throw err;
        }

        readyModels.push({
          key: item.key,
          visualSig: item.visualSig,
          root: actor.root,
          dispose: () => {
            faceOverlay?.dispose();
            sockets?.dispose();
            actor.dispose();
          },
        });
      }
    }

    if (readyModels.length === 0 || bakeEpoch !== cacheEpoch) {
      return;
    }

    const canvas = doc.createElement('canvas');
    canvas.width = PORTRAIT_PX;
    canvas.height = PORTRAIT_PX;

    renderer = new THREE.WebGLRenderer({
      canvas: canvas as unknown as ConstructorParameters<typeof THREE.WebGLRenderer>[0] extends {
        canvas?: infer C;
      }
        ? C
        : never,
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'default',
    });
    renderer.setPixelRatio(1);
    renderer.setSize(PORTRAIT_PX, PORTRAIT_PX, false);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;

    const scene = new THREE.Scene();
    const framing = getPortraitCameraFraming();
    const camera = new THREE.PerspectiveCamera(framing.fovDeg, 1, 0.1, 20);
    camera.position.set(framing.camPos[0], framing.camPos[1], framing.camPos[2]);
    camera.lookAt(framing.lookAt[0], framing.lookAt[1], framing.lookAt[2]);
    camera.updateMatrixWorld();

    const hemi = new THREE.HemisphereLight(0xfffaf0, 0xa8927a, 1.48);
    const key = new THREE.DirectionalLight(0xfff1dc, 1.75);
    key.position.set(2.2, 3.0, 3.2);
    const fill = new THREE.DirectionalLight(0xc8deff, 0.72);
    fill.position.set(-2.5, 1.8, 2.0);
    const rim = new THREE.DirectionalLight(0xffdfb0, 0.78);
    rim.position.set(-1.1, 2.3, -2.4);
    scene.add(hemi, key, fill, rim);

    for (const entry of readyModels) {
      try {
        if (bakeEpoch !== cacheEpoch) {
          break;
        }
        entry.root.position.set(0, 0, 0);
        entry.root.rotation.set(0, framing.modelYawRad, 0);
        scene.add(entry.root);

        renderer.clear();
        renderer.render(scene, camera);
        const dataUrl = canvas.toDataURL('image/png');
        if (bakeEpoch === cacheEpoch && dataUrl && dataUrl.startsWith('data:image/png')) {
          portraitCache.set(entry.key, dataUrl);
          portraitVisualSigCache.set(entry.key, entry.visualSig);
          pendingKeys.delete(entry.key);
          bakedAny = true;
        }
      } finally {
        scene.remove(entry.root);
        if (!entry.disposed) {
          entry.disposed = true;
          entry.dispose();
        }
      }
    }
  } catch {
    // Cleanup happens unconditionally in finally
  } finally {
    for (const entry of readyModels) {
      if (!entry.disposed) {
        entry.disposed = true;
        try {
          entry.dispose();
        } catch {
          // Ignore disposal errors
        }
      }
    }
    voxelMat?.dispose();
    clayKit?.dispose();
    if (renderer) {
      renderer.forceContextLoss();
      renderer.dispose();
    }
  }

  if (bakedAny && bakeEpoch === cacheEpoch) {
    notifyListeners();
  }
}

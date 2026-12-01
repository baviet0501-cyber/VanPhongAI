import * as THREE from 'three';

import type { DioramaCharacterStyle } from '../../constants.js';
import {
  ensureGlbLoaded,
  instantiateRiggedGlbActor,
  ROLE_TO_GLB_FILE,
  selectGlbFileForAgent,
  subscribeCharacterAssetsReady,
} from './characterAssetRegistry.js';
import { createCharacterFaceOverlay } from './characterFaceOverlay.js';
import { attachRoleAccessoriesToBones } from './characterModularSockets.js';
import { CozyClayMaterialKit } from './cozyClayMaterials.js';
import { buildArticulatedVoxelActor, createCozyVoxelMaterial } from './voxelCharacterRig.js';

const PORTRAIT_PX = 96;

/**
 * Pure cache key for a baked 3D character portrait (Chibi 3D or 3D Pixel Voxel).
 * All 9 canonical VN staff map cleanly to distinct role keys; subagents share the robot key.
 */
export function getPortraitCacheKey(
  agentId: number,
  isSubagent = false,
  style: DioramaCharacterStyle = 'chibi',
): string {
  const prefix = style === 'voxel' ? 'voxel-' : '';
  if (isSubagent) return `${prefix}subagent`;
  const roleIdx = ((Math.abs(agentId) - 1) % ROLE_TO_GLB_FILE.length) + 1;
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
}

const portraitCache = new Map<string, string>();
const pendingKeys = new Map<string, PortraitRequest>();
const listeners = new Set<() => void>();
let portraitsVersion = 0;
let batchScheduled = false;
let assetSubscriptionInitialized = false;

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

export function getCached3DPortraitUrl(
  agentId: number,
  isSubagent = false,
  style: DioramaCharacterStyle = 'chibi',
): string | null {
  return portraitCache.get(getPortraitCacheKey(agentId, isSubagent, style)) ?? null;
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
): void {
  const key = getPortraitCacheKey(agentId, isSubagent, style);
  if (portraitCache.has(key)) return;

  ensureAssetSubscription();
  pendingKeys.set(key, { agentId, isSubagent, style });
  if (style === 'chibi') {
    ensureGlbLoaded(selectGlbFileForAgent(agentId, isSubagent));
  }
  scheduleBakeBatch();
}

/**
 * Renders every ready-to-bake queued character using ONE short-lived offscreen WebGLRenderer,
 * exports crisp 96x96 transparent PNG data URLs, and immediately releases the WebGL context.
 */
function bakeReadyPendingPortraits(): void {
  if (pendingKeys.size === 0) return;

  const readyItems: Array<{ key: string } & PortraitRequest> = [];
  for (const [key, item] of pendingKeys) {
    if (portraitCache.has(key)) {
      pendingKeys.delete(key);
      continue;
    }
    readyItems.push({ key, ...item });
  }
  if (readyItems.length === 0) return;

  const doc = (globalThis as { document?: { createElement: (tag: string) => PortraitCanvasLike } })
    .document;
  if (!doc) return;

  const voxelMat = createCozyVoxelMaterial();
  const readyModels: Array<{
    key: string;
    root: THREE.Group;
    dispose: () => void;
  }> = [];

  const clayKit = new CozyClayMaterialKit();

  for (const item of readyItems) {
    if (item.style === 'voxel') {
      const vActor = buildArticulatedVoxelActor(item.agentId, item.isSubagent, voxelMat, null);
      readyModels.push({
        key: item.key,
        root: vActor.root,
        dispose: () => vActor.dispose(),
      });
    } else {
      const actor = instantiateRiggedGlbActor(item.agentId, item.isSubagent);
      if (!actor) continue;

      let sockets: ReturnType<typeof attachRoleAccessoriesToBones> | null = null;
      let faceOverlay: ReturnType<typeof createCharacterFaceOverlay> | null = null;
      if (!item.isSubagent) {
        const roleIdx = ((Math.abs(item.agentId) - 1) % ROLE_TO_GLB_FILE.length) + 1;
        sockets = attachRoleAccessoriesToBones(roleIdx, actor.bones.head, actor.bones.torso, clayKit);
        faceOverlay = createCharacterFaceOverlay();
        if (actor.bones.head) {
          actor.bones.head.add(faceOverlay.mesh);
        }
      }
      if (actor.actions.idle) {
        actor.actions.idle.reset().play();
        actor.mixer.update(0.01);
      }

      readyModels.push({
        key: item.key,
        root: actor.root,
        dispose: () => {
          faceOverlay?.dispose();
          sockets?.dispose();
          actor.dispose();
        },
      });
    }
  }

  if (readyModels.length === 0) {
    voxelMat.dispose();
    clayKit.dispose();
    return;
  }

  let renderer: THREE.WebGLRenderer | null = null;
  let bakedAny = false;

  try {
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
        entry.root.position.set(0, 0, 0);
        entry.root.rotation.set(0, framing.modelYawRad, 0);
        scene.add(entry.root);

        renderer.clear();
        renderer.render(scene, camera);
        const dataUrl = canvas.toDataURL('image/png');
        if (dataUrl && dataUrl.startsWith('data:image/png')) {
          portraitCache.set(entry.key, dataUrl);
          pendingKeys.delete(entry.key);
          bakedAny = true;
        }
      } finally {
        scene.remove(entry.root);
        entry.dispose();
      }
    }
  } catch {
    for (const entry of readyModels) {
      entry.dispose();
    }
  } finally {
    voxelMat.dispose();
    clayKit.dispose();
    if (renderer) {
      renderer.forceContextLoss();
      renderer.dispose();
    }
  }

  if (bakedAny) {
    notifyListeners();
  }
}

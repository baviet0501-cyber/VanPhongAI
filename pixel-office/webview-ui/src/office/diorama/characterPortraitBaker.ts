import * as THREE from 'three';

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

const PORTRAIT_PX = 96;

/**
 * Pure cache key for a baked 3D Cozy Soft Clay character portrait.
 * All 9 canonical VN staff map cleanly to role-1..role-9; subagents share the robot portrait.
 */
export function getPortraitCacheKey(agentId: number, isSubagent = false): string {
  if (isSubagent) return 'subagent';
  const roleIdx = ((Math.abs(agentId) - 1) % ROLE_TO_GLB_FILE.length) + 1;
  return `role-${roleIdx}`;
}

/**
 * Computes portrait camera framing parameters for a Kenney Mini Character at scale 1.62.
 * Frames head, hair/accessories (beret, headphones, glasses), and upper shoulders cleanly.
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

const portraitCache = new Map<string, string>();
const pendingKeys = new Map<string, { agentId: number; isSubagent: boolean }>();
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

export function getCached3DPortraitUrl(agentId: number, isSubagent = false): string | null {
  return portraitCache.get(getPortraitCacheKey(agentId, isSubagent)) ?? null;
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
  const scheduleFn =
    typeof raf === 'function' ? raf : (fn: () => void) => setTimeout(fn, 16);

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
 * Requests a 3D Cozy Soft Clay headshot PNG for the given agent.
 * Triggers non-blocking GLB loading if needed and schedules an offscreen studio bake.
 */
export function request3DPortrait(agentId: number, isSubagent = false): void {
  const key = getPortraitCacheKey(agentId, isSubagent);
  if (portraitCache.has(key)) return;

  ensureAssetSubscription();
  pendingKeys.set(key, { agentId, isSubagent });
  ensureGlbLoaded(selectGlbFileForAgent(agentId, isSubagent));
  scheduleBakeBatch();
}

/**
 * Renders every ready-to-bake queued character using ONE short-lived offscreen WebGLRenderer,
 * exports crisp 96x96 transparent PNG data URLs, and immediately releases the WebGL context
 * so zero extra GPU contexts remain alive.
 */
function bakeReadyPendingPortraits(): void {
  if (pendingKeys.size === 0) return;

  const readyItems: Array<{ key: string; agentId: number; isSubagent: boolean }> = [];
  for (const [key, item] of pendingKeys) {
    if (portraitCache.has(key)) {
      pendingKeys.delete(key);
      continue;
    }
    readyItems.push({ key, ...item });
  }
  if (readyItems.length === 0) return;

  const doc = (
    globalThis as { document?: { createElement: (tag: string) => PortraitCanvasLike } }
  ).document;
  if (!doc) return;

  // Probe whether at least one requested GLB is loaded before creating a WebGL context
  const instantiated: Array<{
    key: string;
    agentId: number;
    isSubagent: boolean;
    actor: NonNullable<ReturnType<typeof instantiateRiggedGlbActor>>;
  }> = [];

  for (const item of readyItems) {
    const actor = instantiateRiggedGlbActor(item.agentId, item.isSubagent);
    if (actor) {
      instantiated.push({ ...item, actor });
    }
  }
  if (instantiated.length === 0) return;

  let renderer: THREE.WebGLRenderer | null = null;
  const clayKit = new CozyClayMaterialKit();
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

    // Warm Cozy Soft Clay portrait studio 3-point lighting
    const hemi = new THREE.HemisphereLight(0xfffaf0, 0xa8927a, 1.48);
    const key = new THREE.DirectionalLight(0xfff1dc, 1.75);
    key.position.set(2.2, 3.0, 3.2);
    const fill = new THREE.DirectionalLight(0xc8deff, 0.72);
    fill.position.set(-2.5, 1.8, 2.0);
    const rim = new THREE.DirectionalLight(0xffdfb0, 0.78);
    rim.position.set(-1.1, 2.3, -2.4);
    scene.add(hemi, key, fill, rim);

    for (const entry of instantiated) {
      const { actor, key: cacheKey, agentId, isSubagent } = entry;
      let sockets: ReturnType<typeof attachRoleAccessoriesToBones> | null = null;
      let faceOverlay: ReturnType<typeof createCharacterFaceOverlay> | null = null;

      try {
        if (!isSubagent) {
          const roleIdx = ((Math.abs(agentId) - 1) % ROLE_TO_GLB_FILE.length) + 1;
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

        actor.root.position.set(0, 0, 0);
        actor.root.rotation.set(0, framing.modelYawRad, 0);
        scene.add(actor.root);

        renderer.clear();
        renderer.render(scene, camera);
        const dataUrl = canvas.toDataURL('image/png');
        if (dataUrl && dataUrl.startsWith('data:image/png')) {
          portraitCache.set(cacheKey, dataUrl);
          pendingKeys.delete(cacheKey);
          bakedAny = true;
        }
      } finally {
        scene.remove(actor.root);
        faceOverlay?.dispose();
        sockets?.dispose();
        actor.dispose();
      }
    }
  } catch {
    // Gracefully skip baking if WebGL is unavailable; cards keep 2D mugshot fallback
    for (const entry of instantiated) {
      entry.actor.dispose();
    }
  } finally {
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

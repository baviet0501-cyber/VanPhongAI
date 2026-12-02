import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

import { attachCozyClayRimShader } from './cozyClayMaterials.js';

export type IndoorPlantVariant = 'bushy' | 'tall' | 'large' | 'cactus' | 'pot' | 'hanging';
export type OutdoorTreeVariant = 'detailed' | 'oak' | 'pine' | 'autumn';
export type GardenAccentVariant = 'bush' | 'flowerYellow' | 'flowerPurple';

/**
 * Curated CC0 1.0 Kenney Furniture Kit + Nature Kit botanical GLB catalog
 * bundled offline in `public/assets/models/plants/` (~202 KB total, zero external textures).
 */
export const PLANT_GLB_FILES = [
  'pottedPlant.glb',
  'plantSmall1.glb',
  'plantSmall2.glb',
  'plantSmall3.glb',
  'pot_large.glb',
  'tree_palmDetailedShort.glb',
  'cactus_tall.glb',
  'tree_detailed.glb',
  'tree_detailed_fall.glb',
  'tree_oak.glb',
  'tree_pineRoundB.glb',
  'plant_bushDetailed.glb',
  'flower_yellowB.glb',
  'flower_purpleB.glb',
] as const;

export type PlantGlbFile = (typeof PLANT_GLB_FILES)[number];

export const OUTDOOR_TREE_GLB_MAP: Record<OutdoorTreeVariant, PlantGlbFile> = {
  detailed: 'tree_detailed.glb',
  oak: 'tree_oak.glb',
  pine: 'tree_pineRoundB.glb',
  autumn: 'tree_detailed_fall.glb',
};

export const GARDEN_ACCENT_GLB_MAP: Record<GardenAccentVariant, PlantGlbFile> = {
  bush: 'plant_bushDetailed.glb',
  flowerYellow: 'flower_yellowB.glb',
  flowerPurple: 'flower_purpleB.glb',
};

const templateCache = new Map<string, GLTF>();
const pendingLoads = new Map<string, Promise<GLTF | null>>();
const failedLoads = new Set<string>();
const readyListeners = new Set<() => void>();
let preloadBatchStarted = false;
let sharedLoader: GLTFLoader | null = null;

function getLoader(): GLTFLoader {
  if (!sharedLoader) {
    sharedLoader = new GLTFLoader();
  }
  return sharedLoader;
}

function resolvePlantModelUrl(fileName: string): string {
  const metaEnv = (import.meta as unknown as { env?: { BASE_URL?: string } }).env;
  const base = metaEnv?.BASE_URL ?? './';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}assets/models/plants/${fileName}`;
}

export function subscribePlantAssetsReady(cb: () => void): () => void {
  readyListeners.add(cb);
  return () => {
    readyListeners.delete(cb);
  };
}

function notifyPlantsReady(): void {
  for (const cb of readyListeners) {
    try {
      cb();
    } catch {
      // Ignore subscriber errors during teardown
    }
  }
}

export function isPlantGlbCached(fileName: PlantGlbFile): boolean {
  return templateCache.has(fileName);
}

function ensurePlantGlbLoaded(fileName: PlantGlbFile): Promise<GLTF | null> {
  const existing = templateCache.get(fileName);
  if (existing) return Promise.resolve(existing);
  const inflight = pendingLoads.get(fileName);
  if (inflight) return inflight;
  if (failedLoads.has(fileName)) return Promise.resolve(null);

  if (typeof globalThis === 'undefined' || !('window' in globalThis) || typeof fetch === 'undefined') {
    return Promise.resolve(null);
  }

  const url = resolvePlantModelUrl(fileName);
  const promise = getLoader()
    .loadAsync(url)
    .then((gltf) => {
      templateCache.set(fileName, gltf);
      pendingLoads.delete(fileName);
      return gltf;
    })
    .catch(() => {
      failedLoads.add(fileName);
      pendingLoads.delete(fileName);
      return null;
    });
  pendingLoads.set(fileName, promise);
  return promise;
}

/**
 * Preloads all 14 CC0 botanical GLBs in parallel and notifies listeners ONCE
 * when the batch completes so the 3D scene upgrades indoor plants & park trees cleanly.
 */
export function preloadAllPlantGlbs(): void {
  if (preloadBatchStarted) return;
  if (typeof globalThis === 'undefined' || !('window' in globalThis) || typeof fetch === 'undefined') {
    return;
  }
  preloadBatchStarted = true;

  void Promise.allSettled(PLANT_GLB_FILES.map((f) => ensurePlantGlbLoaded(f))).then(() => {
    if (templateCache.size > 0) {
      notifyPlantsReady();
    }
  });
}

/**
 * Remaps Kenney's raw teal-tinted foliage & wood material names into lush, warm
 * Cozy Soft Clay botanical tones (sage/emerald leaves, terracotta/cream ceramic pots,
 * warm oak/birch bark, sunlit blossoms).
 */
export function mapBotanicalMaterialColor(
  matName: string,
  options?: { leafHex?: number; potHex?: number; potRimHex?: number },
): { hex: number; roughness: number; isFoliage: boolean } {
  const key = matName.toLowerCase();
  if (key.includes('fall')) {
    return { hex: 0xe6954c, roughness: 0.89, isFoliage: true };
  }
  if (key.includes('leafsdark')) {
    return { hex: options?.leafHex ?? 0x3f7c4f, roughness: 0.9, isFoliage: true };
  }
  if (key.includes('leaf') || key.includes('plant') || key.includes('grass')) {
    return { hex: options?.leafHex ?? 0x5ca45c, roughness: 0.88, isFoliage: true };
  }
  if (key.includes('birch')) {
    return { hex: 0xe7dfd0, roughness: 0.9, isFoliage: false };
  }
  if (key.includes('barkdark')) {
    return { hex: options?.potRimHex ?? 0x624533, roughness: 0.92, isFoliage: false };
  }
  if (key.includes('bark')) {
    return { hex: 0x7d583e, roughness: 0.92, isFoliage: false };
  }
  if (key.includes('wooddark')) {
    return { hex: options?.potRimHex ?? 0xa65c3e, roughness: 0.86, isFoliage: false };
  }
  if (key.includes('wood')) {
    return { hex: options?.potHex ?? 0xc97852, roughness: 0.86, isFoliage: false };
  }
  if (key.includes('yellow')) {
    return { hex: 0xf6c954, roughness: 0.84, isFoliage: true };
  }
  if (key.includes('purple')) {
    return { hex: 0xa982db, roughness: 0.84, isFoliage: true };
  }
  if (key.includes('red')) {
    return { hex: 0xe26d68, roughness: 0.84, isFoliage: true };
  }
  return { hex: 0xeee6d8, roughness: 0.88, isFoliage: false };
}

const staticBotanicalMatCache = new Map<string, THREE.MeshStandardMaterial>();
const swayBotanicalMatCache = new Map<string, THREE.MeshStandardMaterial>();

function getOrCreateStaticBotanicalMaterial(hex: number, roughness: number): THREE.MeshStandardMaterial {
  const key = `${hex}:${roughness}`;
  const cached = staticBotanicalMatCache.get(key);
  if (cached) return cached;
  const clayMat = new THREE.MeshStandardMaterial({
    color: hex,
    roughness,
    metalness: 0.0,
    envMapIntensity: 0.24,
    side: THREE.DoubleSide,
  });
  attachCozyClayRimShader(clayMat, 0.14);
  staticBotanicalMatCache.set(key, clayMat);
  return clayMat;
}

function attachBotanicalWindSway(
  mat: THREE.MeshStandardMaterial,
  amplitude = 0.026,
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = { value: 0 };
    mat.userData.swayShader = shader;
    shader.vertexShader =
      'uniform float uTime;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float worldPhase = position.x * 0.73 + position.z * 0.51;
         float swayH = clamp((position.y + 0.16) * 0.42, 0.0, 1.15);
         transformed.x += sin(uTime * 1.25 + worldPhase) * ${amplitude.toFixed(4)} * swayH;
         transformed.z += cos(uTime * 0.98 + worldPhase * 1.3) * ${(amplitude * 0.78).toFixed(4)} * swayH;`,
      );
  };
  mat.customProgramCacheKey = () => `cozy-botanical-sway-world-${amplitude.toFixed(4)}`;
}

function getOrCreateSwayBotanicalMaterial(
  hex: number,
  roughness: number,
  amplitude: number,
): THREE.MeshStandardMaterial {
  const key = `${hex}:${roughness}:${amplitude.toFixed(4)}`;
  const cached = swayBotanicalMatCache.get(key);
  if (cached) return cached;
  const clayMat = new THREE.MeshStandardMaterial({
    color: hex,
    roughness,
    metalness: 0.0,
    envMapIntensity: 0.24,
    side: THREE.DoubleSide,
  });
  attachBotanicalWindSway(clayMat, amplitude);
  swayBotanicalMatCache.set(key, clayMat);
  return clayMat;
}

function cloneAndStylizePlantGlb(
  fileName: PlantGlbFile,
  _disposables: Array<{ dispose: () => void }>,
  options?: {
    leafHex?: number;
    potHex?: number;
    potRimHex?: number;
    swayPhase?: number;
    swayAmplitude?: number;
    swayMaterials?: THREE.MeshStandardMaterial[];
    castShadow?: boolean;
  },
): THREE.Group | null {
  const gltf = templateCache.get(fileName);
  if (!gltf) return null;

  const shouldCast = options?.castShadow ?? true;
  const clone = gltf.scene.clone(true);
  clone.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = shouldCast;
    mesh.receiveShadow = true;

    const remapOne = (src: THREE.Material): THREE.MeshStandardMaterial => {
      const spec = mapBotanicalMaterialColor(src.name || '', options);
      if (spec.isFoliage && options?.swayPhase !== undefined && options.swayMaterials) {
        const swayMat = getOrCreateSwayBotanicalMaterial(
          spec.hex,
          spec.roughness,
          options.swayAmplitude ?? 0.026,
        );
        if (!options.swayMaterials.includes(swayMat)) {
          options.swayMaterials.push(swayMat);
        }
        return swayMat;
      }

      return getOrCreateStaticBotanicalMaterial(spec.hex, spec.roughness);
    };

    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map(remapOne);
    } else if (mesh.material) {
      mesh.material = remapOne(mesh.material);
    }
  });

  return clone;
}

/**
 * Instantiates a Cozy Soft Clay sculpted indoor office plant from the CC0 Kenney GLB catalog.
 * Returns null while GLBs are still streaming so the caller falls back cleanly.
 */
export function instantiateIndoorPlantGlb(
  variant: IndoorPlantVariant,
  disposables: Array<{ dispose: () => void }>,
): THREE.Group | null {
  const root = new THREE.Group();

  if (variant === 'bushy') {
    const model = cloneAndStylizePlantGlb('plantSmall2.glb', disposables, {
      leafHex: 0x5aa65b,
      potHex: 0xcf7c54,
      potRimHex: 0xa85f3e,
    });
    if (!model) return null;
    model.scale.setScalar(3.65);
    root.add(model);
    return root;
  }

  if (variant === 'tall') {
    const model = cloneAndStylizePlantGlb('pottedPlant.glb', disposables, {
      leafHex: 0x4f9858,
      potHex: 0xe6dac8,
      potRimHex: 0x8e6b51,
    });
    if (!model) return null;
    model.scale.setScalar(2.55);
    root.add(model);
    return root;
  }

  if (variant === 'large') {
    const pot = cloneAndStylizePlantGlb('pot_large.glb', disposables, {
      potHex: 0xc97650,
      potRimHex: 0x9c5539,
    });
    const palm = cloneAndStylizePlantGlb('tree_palmDetailedShort.glb', disposables, {
      leafHex: 0x529c57,
    });
    if (!pot || !palm) return null;
    pot.scale.set(1.16, 1.95, 1.16);
    palm.scale.setScalar(1.26);
    palm.position.y = 0.24;
    root.add(pot, palm);
    return root;
  }

  if (variant === 'cactus') {
    const pot = cloneAndStylizePlantGlb('pot_large.glb', disposables, {
      potHex: 0xd4855c,
      potRimHex: 0xaa623f,
    });
    const cactus = cloneAndStylizePlantGlb('cactus_tall.glb', disposables, {
      leafHex: 0x5da165,
    });
    if (!pot || !cactus) return null;
    pot.scale.set(0.82, 1.4, 0.82);
    cactus.scale.setScalar(1.02);
    cactus.position.y = 0.18;
    root.add(pot, cactus);
    return root;
  }

  if (variant === 'pot') {
    const model = cloneAndStylizePlantGlb('plantSmall1.glb', disposables, {
      leafHex: 0x62ab5f,
      potHex: 0xebe1d2,
      potRimHex: 0xbc9b7e,
    });
    if (!model) return null;
    model.scale.setScalar(2.35);
    root.add(model);
    return root;
  }

  // hanging variant
  const model = cloneAndStylizePlantGlb('plantSmall3.glb', disposables, {
    leafHex: 0x5aa65b,
    potHex: 0xc97650,
    potRimHex: 0x9c5539,
  });
  if (!model) return null;
  model.scale.setScalar(2.15);
  model.position.set(0, 0.9, 0.14);
  root.add(model);
  return root;
}

/**
 * Instantiates a sculpted CC0 Cozy Soft Clay outdoor courtyard tree with subtle wind sway.
 */
export function instantiateOutdoorTreeGlb(
  variant: OutdoorTreeVariant,
  scale: number,
  phaseOffset: number,
  disposables: Array<{ dispose: () => void }>,
  swayMaterials: THREE.MeshStandardMaterial[],
): THREE.Group | null {
  const file = OUTDOOR_TREE_GLB_MAP[variant];
  const leafTint =
    variant === 'oak'
      ? 0x68ae5c
      : variant === 'pine'
        ? 0x3e7a4e
        : variant === 'detailed'
          ? 0x539a55
          : undefined;
  const model = cloneAndStylizePlantGlb(file, disposables, {
    leafHex: leafTint,
    swayPhase: phaseOffset,
    swayAmplitude: variant === 'pine' ? 0.018 : 0.026,
    swayMaterials,
  });
  if (!model) return null;

  const baseScale =
    variant === 'detailed'
      ? 2.55
      : variant === 'oak'
        ? 2.65
        : variant === 'pine'
          ? 2.75
          : 2.48;
  const root = new THREE.Group();
  model.scale.setScalar(baseScale * scale);
  model.rotation.y = (phaseOffset * 1.7) % (Math.PI * 2);
  root.add(model);
  return root;
}

/**
 * Instantiates sculpted exterior courtyard bushes & flower clusters to frame the lawn naturally.
 */
export function instantiateGardenAccentGlb(
  variant: GardenAccentVariant,
  scale: number,
  phaseOffset: number,
  disposables: Array<{ dispose: () => void }>,
  swayMaterials: THREE.MeshStandardMaterial[],
): THREE.Group | null {
  const file = GARDEN_ACCENT_GLB_MAP[variant];
  const model = cloneAndStylizePlantGlb(file, disposables, {
    leafHex: variant === 'bush' ? 0x559d54 : 0x5ca45c,
    swayPhase: phaseOffset,
    swayAmplitude: 0.016,
    swayMaterials,
    castShadow: variant === 'bush',
  });
  if (!model) return null;

  const baseScale = variant === 'bush' ? 1.65 : 2.35;
  const root = new THREE.Group();
  model.scale.setScalar(baseScale * scale);
  model.rotation.y = (phaseOffset * 2.1) % (Math.PI * 2);
  root.add(model);
  return root;
}

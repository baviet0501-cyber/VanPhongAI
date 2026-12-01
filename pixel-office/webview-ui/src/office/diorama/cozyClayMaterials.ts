import * as THREE from 'three';

import { getWoodGrainTextureSet } from './dioramaTextures.js';

export interface CozyClayStylizeOptions {
  /** Base roughness for clay skin/hair/body surfaces (default 0.9 -> zero plastic sheen) */
  roughness?: number;
  /** Soft environment bounce intensity (default 0.18 -> warm matte clay look) */
  envMapIntensity?: number;
  /** Warm rim glow strength (default 0.14 -> soft chubby silhouette separation) */
  rimStrength?: number;
  /** Stencil ref value (2 for characters, 0 for furniture) */
  stencilRef?: number;
  /** Optional gentle pastel desaturation multiplier (default 0.88) */
  saturationScale?: number;
  /** Optional subtle pastel outfit tint (0xRRGGBB) applied only to body/outfit meshes */
  outfitTintHex?: number | null;
  /** Blend strength for outfitTintHex in [0, 0.55] (default 0.28) */
  outfitTintStrength?: number;
}

const DEFAULT_RIM_COLOR = 0xfff1dc;
const SKIN_OR_FACE_MESH_PATTERN = /(skin|face|head|eye)/i;

/**
 * Gently warms and softens harsh digital colors into a cohesive Cozy Soft Clay / Pastel palette.
 */
export function softenPastelHex(hex: number, saturationScale = 0.84, lightnessLift = 0.02): number {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  hsl.s = Math.max(0, Math.min(1, hsl.s * saturationScale));
  hsl.l = Math.max(0.06, Math.min(0.94, hsl.l + lightnessLift));
  c.setHSL(hsl.h, hsl.s, hsl.l);
  return c.getHex();
}

/**
 * Injects a subtle, HDR-NaN-safe warm clay Fresnel rim light into a Standard/Physical material
 * so matte characters and props feel plump and handcrafted instead of flat or glossy plastic.
 */
export function attachCozyClayRimShader(
  mat: THREE.MeshStandardMaterial,
  rimStrength = 0.14,
  rimColorHex = DEFAULT_RIM_COLOR,
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uClayRimColor = { value: new THREE.Color(rimColorHex) };
    shader.uniforms.uClayRimStrength = { value: rimStrength };
    shader.fragmentShader =
      'uniform vec3 uClayRimColor;\nuniform float uClayRimStrength;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         float clayNdotV = clamp(dot(normalize(vNormal + vec3(1e-5)), normalize(vViewPosition + vec3(1e-5))), 0.0, 1.0);
         float clayRim = pow(max(0.0001, 1.0 - clayNdotV), 2.6);
         totalEmissiveRadiance += uClayRimColor * clayRim * uClayRimStrength;`,
      );
  };
  mat.customProgramCacheKey = () => `cozy-soft-clay-rim:${rimStrength.toFixed(2)}:${rimColorHex}`;
}

/**
 * Converts every MeshStandardMaterial inside a loaded GLB hierarchy to our unified
 * Cozy Soft Clay finish (matte, zero plastic glare, warm soft rim, proper shadows & stencil).
 */
export function stylizeLoadedGlbToSoftClay(
  root: THREE.Object3D,
  options: CozyClayStylizeOptions = {},
): THREE.Material[] {
  const roughness = options.roughness ?? 0.9;
  const envMapIntensity = options.envMapIntensity ?? 0.18;
  const rimStrength = options.rimStrength ?? 0.14;
  const stencilRef = options.stencilRef ?? 2;
  const rawStrength = options.outfitTintStrength ?? 0.28;
  const tintStrength = Math.max(0, Math.min(0.55, Number.isFinite(rawStrength) ? rawStrength : 0.28));
  const softenedOutfitTint =
    options.outfitTintHex != null && Number.isFinite(options.outfitTintHex) && tintStrength > 0
      ? new THREE.Color(softenPastelHex(options.outfitTintHex & 0xffffff, 0.86, 0.02))
      : null;
  const createdMaterials: THREE.Material[] = [];

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const meshIsSkinOrFace = SKIN_OR_FACE_MESH_PATTERN.test(mesh.name ?? '');

    const convertSingle = (orig: THREE.Material): THREE.Material => {
      const src = orig as THREE.MeshStandardMaterial;
      const baseColor = src.color ? src.color.clone() : new THREE.Color(0xffffff);
      const matIsSkinOrFace = meshIsSkinOrFace || SKIN_OR_FACE_MESH_PATTERN.test(src.name ?? '');
      if (softenedOutfitTint && !matIsSkinOrFace) {
        baseColor.lerp(softenedOutfitTint, tintStrength);
      }

      const cloned = new THREE.MeshStandardMaterial({
        name: src.name ? `${src.name}_softClay` : 'softClay',
        color: baseColor,
        map: src.map ?? null,
        normalMap: src.normalMap ?? null,
        roughness,
        metalness: 0.0,
        envMapIntensity,
        transparent: src.transparent ?? false,
        opacity: src.opacity ?? 1.0,
        alphaTest: src.alphaTest ?? 0,
        side: src.side ?? THREE.FrontSide,
        stencilWrite: true,
        stencilRef,
        stencilFunc: THREE.AlwaysStencilFunc,
        stencilZPass: THREE.ReplaceStencilOp,
      });

      if (cloned.map) {
        cloned.map.colorSpace = THREE.SRGBColorSpace;
        cloned.map.anisotropy = 4;
      }

      if (rimStrength > 0) {
        attachCozyClayRimShader(cloned, rimStrength);
      }

      createdMaterials.push(cloned);
      return cloned;
    };

    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map(convertSingle);
    } else if (mesh.material) {
      mesh.material = convertSingle(mesh.material);
    }
  });

  return createdMaterials;
}

/**
 * Shared Cozy Soft Clay Material Factory for procedural sockets, furniture & fallback actors.
 */
export class CozyClayMaterialKit {
  private created: THREE.Material[] = [];
  private clayCache = new Map<string, THREE.MeshStandardMaterial>();
  private fabricCache = new Map<string, THREE.MeshPhysicalMaterial>();
  private woodCache = new Map<string, THREE.Material>();
  private metalCache = new Map<string, THREE.MeshStandardMaterial>();

  clay(
    hex: number,
    opts: { roughness?: number; rimStrength?: number; stencilRef?: number; pastel?: boolean } = {},
  ): THREE.MeshStandardMaterial {
    const rough = opts.roughness ?? 0.9;
    const rim = opts.rimStrength ?? 0.13;
    const sRef = opts.stencilRef ?? 2;
    const finalHex = opts.pastel === false ? hex : softenPastelHex(hex, 0.88, 0.015);
    const key = `${finalHex}:${rough}:${rim}:${sRef}`;
    const hit = this.clayCache.get(key);
    if (hit) return hit;

    const m = new THREE.MeshStandardMaterial({
      color: finalHex,
      roughness: rough,
      metalness: 0.0,
      envMapIntensity: 0.18,
      stencilWrite: true,
      stencilRef: sRef,
      stencilFunc: THREE.AlwaysStencilFunc,
      stencilZPass: THREE.ReplaceStencilOp,
    });
    if (rim > 0) {
      attachCozyClayRimShader(m, rim);
    }
    this.clayCache.set(key, m);
    this.created.push(m);
    return m;
  }

  fabric(hex: number, stencilRef = 0): THREE.MeshPhysicalMaterial {
    const softHex = softenPastelHex(hex, 0.82, 0.02);
    const key = `${softHex}:${stencilRef}`;
    const hit = this.fabricCache.get(key);
    if (hit) return hit;

    const sheenColor = new THREE.Color(softHex).lerp(new THREE.Color(0xfff7ed), 0.38);
    const m = new THREE.MeshPhysicalMaterial({
      color: softHex,
      roughness: 0.93,
      metalness: 0.0,
      sheen: 0.52,
      sheenRoughness: 0.72,
      sheenColor,
      envMapIntensity: 0.22,
      stencilWrite: true,
      stencilRef,
      stencilFunc: THREE.AlwaysStencilFunc,
      stencilZPass: THREE.ReplaceStencilOp,
    });
    this.fabricCache.set(key, m);
    this.created.push(m);
    return m;
  }

  warmWood(hex: number, lacquered = false, stencilRef = 0): THREE.Material {
    const softHex = softenPastelHex(hex, 0.9, 0.01);
    const key = `${softHex}:${lacquered ? 1 : 0}:${stencilRef}`;
    const hit = this.woodCache.get(key);
    if (hit) return hit;

    const woodTex = getWoodGrainTextureSet();
    const m = lacquered
      ? new THREE.MeshPhysicalMaterial({
          color: softHex,
          map: woodTex.map,
          normalMap: woodTex.normalMap,
          normalScale: new THREE.Vector2(0.35, 0.35),
          roughnessMap: woodTex.roughnessMap ?? null,
          roughness: 0.82,
          metalness: 0.02,
          clearcoat: 0.22,
          clearcoatRoughness: 0.36,
          envMapIntensity: 0.5,
          stencilWrite: true,
          stencilRef,
          stencilFunc: THREE.AlwaysStencilFunc,
          stencilZPass: THREE.ReplaceStencilOp,
        })
      : new THREE.MeshStandardMaterial({
          color: softHex,
          map: woodTex.map,
          normalMap: woodTex.normalMap,
          normalScale: new THREE.Vector2(0.34, 0.34),
          roughnessMap: woodTex.roughnessMap ?? null,
          roughness: 0.92,
          metalness: 0.02,
          envMapIntensity: 0.38,
          stencilWrite: true,
          stencilRef,
          stencilFunc: THREE.AlwaysStencilFunc,
          stencilZPass: THREE.ReplaceStencilOp,
        });
    this.woodCache.set(key, m);
    this.created.push(m);
    return m;
  }

  accentMetal(hex: number, roughness = 0.36, metalness = 0.78, stencilRef = 0): THREE.MeshStandardMaterial {
    const key = `${hex}:${roughness}:${metalness}:${stencilRef}`;
    const hit = this.metalCache.get(key);
    if (hit) return hit;

    const m = new THREE.MeshStandardMaterial({
      color: hex,
      roughness,
      metalness,
      envMapIntensity: 0.82,
      stencilWrite: true,
      stencilRef,
      stencilFunc: THREE.AlwaysStencilFunc,
      stencilZPass: THREE.ReplaceStencilOp,
    });
    this.metalCache.set(key, m);
    this.created.push(m);
    return m;
  }

  dispose(): void {
    for (const m of this.created) m.dispose();
    this.created.length = 0;
    this.clayCache.clear();
    this.fabricCache.clear();
    this.woodCache.clear();
    this.metalCache.clear();
  }
}

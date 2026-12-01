import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

import {
  BUNDLED_CHARACTER_GLBS,
  resolveBundledGlbFile,
  ROLE_SLUG_TO_VISUAL_3D,
  ROLE_TO_GLB_FILE,
  select3DVisualForRole,
  selectGlbFileForAgent,
  SUBAGENT_GLB_FILE,
} from '../src/office/diorama/characterAssetRegistry.js';
import {
  attachRoleAccessoriesByPreset,
  attachRoleAccessoriesToBones,
  normalizeAccessoryPreset,
  SIXTEEN_ACCESSORY_PRESETS,
} from '../src/office/diorama/characterModularSockets.js';
import {
  CozyClayMaterialKit,
  stylizeLoadedGlbToSoftClay,
} from '../src/office/diorama/cozyClayMaterials.js';
import { DioramaCharacterManager } from '../src/office/diorama/dioramaCharacters.js';
import {
  buildArticulatedVoxelActor,
  createCozyVoxelMaterial,
  resolveVoxelRoleProfile,
  VOXEL_ROLE_PROFILES,
} from '../src/office/diorama/voxelCharacterRig.js';
import { VoxelGeometryCache } from '../src/office/diorama/voxelMesher.js';
import {
  type AgentVisualProfile,
  type Character,
  CharacterState,
  Direction,
} from '../src/office/types.js';

const CHARACTERS_MODEL_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../public/assets/models/characters',
);

const formatHex = (rgb: number): string =>
  `${String.fromCharCode(35)}${(rgb & 0xffffff).toString(16).padStart(6, '0')}`;

const SIXTEEN_CANONICAL_SLUGS = [
  'ceo',
  'leader',
  'nghien-cuu',
  'content',
  'media',
  'social',
  'seeding',
  'facebook-ads',
  'tiktok-ads',
  'google-ads',
  'san-pham-dao-tao',
  'sale-cskh',
  'so-lieu',
  'tech',
  'web-seo',
  'san-xuat',
] as const;

const LEGACY_TO_CANONICAL_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['chief-of-staff', 'ceo'],
  ['market-researcher', 'nghien-cuu'],
  ['content-studio-writer', 'content'],
  ['creative-media-producer', 'media'],
  ['ads-growth-optimizer', 'facebook-ads'],
  ['offer-sales-copywriter', 'san-pham-dao-tao'],
  ['sales-cskh-specialist', 'sale-cskh'],
  ['finance-roi-auditor', 'so-lieu'],
  ['tech-payment-guardian', 'tech'],
];

const LEGACY_NINE_GLB_FILES = [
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

const PYTHON_BRIDGE_PRESET_ALIASES = [
  'media-designer',
  'social-channel',
  'facebook-ads',
  'tiktok-ads',
  'google-ads',
  'product-offer',
  'sales-cskh',
  'finance-roi',
  'tech-guardian',
  'web-seo',
  'video-producer',
] as const;

function makeTestCharacter(overrides: Partial<Character> = {}): Character {
  return {
    id: 10,
    state: CharacterState.IDLE,
    dir: Direction.DOWN,
    x: 32,
    y: 32,
    tileCol: 2,
    tileRow: 2,
    path: [],
    moveProgress: 0,
    currentTool: null,
    palette: 0,
    repeat: 0,
    frame: 0,
    frameTimer: 0,
    wanderTimer: 0,
    wanderCount: 0,
    wanderLimit: 3,
    isActive: false,
    seatId: null,
    bubbleType: null,
    bubbleTimer: 0,
    seatTimer: 0,
    isSubagent: false,
    helperIdleSec: 0,
    parentAgentId: null,
    matrixEffect: null,
    matrixEffectTimer: 0,
    matrixEffectSeeds: [],
    contextTokens: 0,
    maxContextTokens: 200_000,
    blinkIn: 3,
    blinkShut: 0,
    ...overrides,
  };
}

describe('BUNDLED_CHARACTER_GLBS & resolveBundledGlbFile (Zero-404 Offline Guarantee)', () => {
  it('lists only verified on-disk CC0 Kenney GLB files plus robot subagent', () => {
    expect(BUNDLED_CHARACTER_GLBS.length).toBeGreaterThanOrEqual(9);
    for (const file of [...BUNDLED_CHARACTER_GLBS, SUBAGENT_GLB_FILE]) {
      const fullPath = path.join(CHARACTERS_MODEL_DIR, file);
      expect(fs.existsSync(fullPath), `Missing on-disk GLB: ${file}`).toBe(true);
    }
  });

  it('remaps unbundled or unknown GLB names cleanly to verified bundled on-disk files', () => {
    for (const file of [...BUNDLED_CHARACTER_GLBS, SUBAGENT_GLB_FILE]) {
      expect(resolveBundledGlbFile(file, 0)).toBe(file);
    }
    expect(resolveBundledGlbFile('character-female-a.glb', 0)).toBe('character-female-d.glb');
    expect(resolveBundledGlbFile('character-male-b.glb', 0)).toBe('character-male-f.glb');
    expect(resolveBundledGlbFile('character-male-c.glb', 0)).toBe('character-male-e.glb');

    const fallbackMissing = resolveBundledGlbFile('character-does-not-exist.glb', 4);
    const fallbackUndef = resolveBundledGlbFile(undefined, 2);
    expect(BUNDLED_CHARACTER_GLBS).toContain(fallbackMissing);
    expect(BUNDLED_CHARACTER_GLBS).toContain(fallbackUndef);
  });
});

describe('ROLE_SLUG_TO_VISUAL_3D & select3DVisualForRole', () => {
  it('resolves all 16 canonical slugs to 16 strictly unique (glbFile, outfitTintHex, accessoryPreset) tuples on disk', () => {
    const tuples = new Set<string>();
    const presets = new Set<string>();

    for (const [idx, slug] of SIXTEEN_CANONICAL_SLUGS.entries()) {
      expect(ROLE_SLUG_TO_VISUAL_3D[slug], `Missing registry entry for ${slug}`).toBeDefined();
      const visual = select3DVisualForRole(slug, idx + 1, false);
      expect(BUNDLED_CHARACTER_GLBS).toContain(visual.glbFile);
      expect(
        fs.existsSync(path.join(CHARACTERS_MODEL_DIR, visual.glbFile)),
        `GLB must exist on disk for ${slug}: ${visual.glbFile}`,
      ).toBe(true);
      expect(SIXTEEN_ACCESSORY_PRESETS).toContain(visual.accessoryPreset);

      tuples.add(JSON.stringify([visual.glbFile, visual.outfitTintHex, visual.accessoryPreset]));
      presets.add(visual.accessoryPreset);
    }

    expect(tuples.size).toBe(16);
    expect(presets.size).toBe(16);
  });

  it('maps all 9 legacy v4.1 aliases to their canonical v5 specs and preserves selectGlbFileForAgent(1..9)', () => {
    expect(ROLE_TO_GLB_FILE).toEqual(LEGACY_NINE_GLB_FILES);
    for (let id = 1; id <= 9; id++) {
      expect(selectGlbFileForAgent(id, false)).toBe(LEGACY_NINE_GLB_FILES[id - 1]);
    }
    expect(selectGlbFileForAgent(1, true)).toBe(SUBAGENT_GLB_FILE);

    for (const [legacyAlias, canonicalSlug] of LEGACY_TO_CANONICAL_PAIRS) {
      expect(select3DVisualForRole(legacyAlias, 1, false)).toEqual(
        select3DVisualForRole(canonicalSlug, 1, false),
      );
    }
  });

  it('deterministically styles custom #17+ roles and remaps legacy unbundled visualProfile payloads without 404', () => {
    const subagent = select3DVisualForRole('ceo', 1, true);
    expect(subagent.glbFile).toBe(SUBAGENT_GLB_FILE);
    expect(subagent.outfitTintHex).toBeNull();

    const hostA = select3DVisualForRole('livestream-host', 17, false);
    const hostB = select3DVisualForRole('livestream-host', 17, false);
    const affiliate = select3DVisualForRole('affiliate-lead', 18, false);
    expect(hostA).toEqual(hostB);
    expect(BUNDLED_CHARACTER_GLBS).toContain(hostA.glbFile);
    expect(typeof hostA.outfitTintHex).toBe('number');
    expect(hostA.accessoryPreset.length).toBeGreaterThan(0);
    expect(JSON.stringify(hostA)).not.toBe(JSON.stringify(affiliate));

    // Unbundled GLB arriving from an older payload remaps safely to a bundled GLB and keeps distinct tint
    const legacyLeaderProfile: AgentVisualProfile = {
      avatar2dId: 9,
      glbFile: 'character-female-a.glb',
      outfitTintHex: null,
      accessoryPreset: 'leader-strategist',
      accentColor: formatHex(0xa855f7),
      seatUid: 'seat-module-10',
    };
    const resolvedLeader = select3DVisualForRole('leader', 2, false, legacyLeaderProfile);
    expect(resolvedLeader.glbFile).toBe('character-female-d.glb');
    expect(resolvedLeader.outfitTintHex).toBe(0xa855f7);
    expect(resolvedLeader.accessoryPreset).toBe('leader-strategist');
  });
});

describe('stylizeLoadedGlbToSoftClay soft outfit tinting', () => {
  it('applies gentle pastel tint to outfit meshes while preserving matte clay roughness, metalness=0, stencilRef=2, and untinted head/skin meshes', () => {
    const group = new THREE.Group();

    const bodyOrigMat = new THREE.MeshStandardMaterial({
      name: 'colormap',
      color: 0xffffff,
      roughness: 0.25,
      metalness: 0.7,
    });
    const bodyMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), bodyOrigMat);
    bodyMesh.name = 'body-mesh';

    const headOrigMat = new THREE.MeshStandardMaterial({
      name: 'colormap',
      color: 0xffffff,
      roughness: 0.25,
      metalness: 0.7,
    });
    const headMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), headOrigMat);
    headMesh.name = 'head-mesh';

    const eyeOrigMat = new THREE.MeshStandardMaterial({
      name: 'eye_dark',
      color: 0x222222,
      roughness: 0.3,
      metalness: 0.2,
    });
    const eyeMesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), eyeOrigMat);
    eyeMesh.name = 'mesh_0';

    group.add(bodyMesh, headMesh, eyeMesh);

    const created = stylizeLoadedGlbToSoftClay(group, { outfitTintHex: 0x8b5cf6 });
    expect(created).toHaveLength(3);

    const outBody = bodyMesh.material as THREE.MeshStandardMaterial;
    const outHead = headMesh.material as THREE.MeshStandardMaterial;
    const outEye = eyeMesh.material as THREE.MeshStandardMaterial;

    // Body mesh receives soft pastel tint (noticeably shifted from pure white, but not saturated neon)
    expect(outBody.color.getHex()).not.toBe(0xffffff);
    expect(outBody.color.b).toBeGreaterThan(outBody.color.g);
    expect(outBody.roughness).toBeGreaterThanOrEqual(0.85);
    expect(outBody.metalness).toBe(0);
    expect(outBody.stencilRef).toBe(2);
    expect(outBody.customProgramCacheKey()).toContain('cozy-soft-clay-rim');

    // Head/skin/face/eye meshes stay untinted while still getting matte Cozy Soft Clay finish
    expect(outHead.color.getHex()).toBe(0xffffff);
    expect(outHead.roughness).toBeGreaterThanOrEqual(0.85);
    expect(outHead.metalness).toBe(0);
    expect(outHead.stencilRef).toBe(2);

    expect(outEye.color.getHex()).toBe(0x222222);
    expect(outEye.roughness).toBeGreaterThanOrEqual(0.85);
    expect(outEye.metalness).toBe(0);
    expect(outEye.stencilRef).toBe(2);

    bodyOrigMat.dispose();
    headOrigMat.dispose();
    eyeOrigMat.dispose();
    for (const m of created) m.dispose();
    bodyMesh.geometry.dispose();
    headMesh.geometry.dispose();
    eyeMesh.geometry.dispose();
  });
});

describe('SIXTEEN_ACCESSORY_PRESETS & attachRoleAccessoriesByPreset', () => {
  it('mounts >= 1 mesh and disposes cleanly for all 16 canonical presets, Python aliases, and custom #17+ fallback', () => {
    expect(SIXTEEN_ACCESSORY_PRESETS).toHaveLength(16);
    expect(new Set(SIXTEEN_ACCESSORY_PRESETS).size).toBe(16);

    const kit = new CozyClayMaterialKit();
    const allCases = [
      ...SIXTEEN_ACCESSORY_PRESETS,
      ...PYTHON_BRIDGE_PRESET_ALIASES,
      'custom-role',
      'custom-role-17',
    ];

    for (const preset of allCases) {
      const head = new THREE.Group();
      const torso = new THREE.Group();
      const handle = attachRoleAccessoriesByPreset(preset, head, torso, kit, 0x38bdf8);
      expect(
        head.children.length + torso.children.length,
        `Preset "${preset}" must attach >= 1 accessory mesh`,
      ).toBeGreaterThan(0);
      handle.dispose();
      expect(head.children.length, `Preset "${preset}" head cleanup`).toBe(0);
      expect(torso.children.length, `Preset "${preset}" torso cleanup`).toBe(0);
    }

    // All Python/Bridge alias strings normalize into SIXTEEN_ACCESSORY_PRESETS
    for (const alias of PYTHON_BRIDGE_PRESET_ALIASES) {
      expect(SIXTEEN_ACCESSORY_PRESETS).toContain(normalizeAccessoryPreset(alias));
    }

    // Safely handles null bones without throwing
    const nullHandle = attachRoleAccessoriesByPreset('custom-role-17', null, null, kit, 0x8b5cf6);
    expect(() => nullHandle.dispose()).not.toThrow();

    // Legacy 1..9 numeric API remains intact
    for (let roleIdx = 1; roleIdx <= 9; roleIdx++) {
      const head = new THREE.Group();
      const torso = new THREE.Group();
      const h = attachRoleAccessoriesToBones(roleIdx, head, torso, kit);
      expect(head.children.length + torso.children.length).toBeGreaterThan(0);
      h.dispose();
      expect(head.children.length + torso.children.length).toBe(0);
    }

    kit.dispose();
  });
});

describe('VOXEL_ROLE_PROFILES (16 profiles) & resolveVoxelRoleProfile', () => {
  it('expands VOXEL_ROLE_PROFILES to 16 distinct handcrafted profiles while preserving 0..8 verbatim', () => {
    expect(VOXEL_ROLE_PROFILES).toHaveLength(16);

    const roleIndices = new Set(VOXEL_ROLE_PROFILES.map((p) => p.roleIdx));
    const hairStyles = new Set(VOXEL_ROLE_PROFILES.map((p) => p.hairStyle));
    const accessories = new Set(VOXEL_ROLE_PROFILES.map((p) => p.accessory));
    expect(roleIndices.size).toBe(16);
    expect(hairStyles.size).toBe(16);
    expect(accessories.size).toBe(16);

    // First 9 entries keep exact v4.1 roleIdx/hairStyle/accessory invariants
    expect(VOXEL_ROLE_PROFILES[0]?.hairStyle).toBe('spiky');
    expect(VOXEL_ROLE_PROFILES[0]?.accessory).toBe('leadStar');
    expect(VOXEL_ROLE_PROFILES[8]?.hairStyle).toBe('techPonytail');
    expect(VOXEL_ROLE_PROFILES[8]?.accessory).toBe('studioHeadphones');
  });

  it('resolves all 16 canonical slugs to 16 unique voxel profiles, maps legacy aliases, and generates distinct #17+ profiles', () => {
    const resolved = SIXTEEN_CANONICAL_SLUGS.map((slug, idx) =>
      resolveVoxelRoleProfile(slug, idx + 1),
    );
    const signatures = new Set(
      resolved.map((p) => JSON.stringify([p.roleIdx, p.hairStyle, p.accessory, p.shirt, p.hair])),
    );
    expect(signatures.size).toBe(16);

    for (const [legacyAlias, canonicalSlug] of LEGACY_TO_CANONICAL_PAIRS) {
      expect(resolveVoxelRoleProfile(legacyAlias, 1)).toEqual(
        resolveVoxelRoleProfile(canonicalSlug, 1),
      );
    }

    const custom17A = resolveVoxelRoleProfile('livestream-host', 17);
    const custom17B = resolveVoxelRoleProfile('livestream-host', 17);
    const custom18 = resolveVoxelRoleProfile('affiliate-lead', 18);
    expect(custom17A).toEqual(custom17B);
    expect(custom17A.roleIdx).toBeGreaterThanOrEqual(17);
    expect(signatures.has(JSON.stringify([
      custom17A.roleIdx,
      custom17A.hairStyle,
      custom17A.accessory,
      custom17A.shirt,
      custom17A.hair,
    ]))).toBe(false);
    expect(JSON.stringify(custom17A)).not.toBe(JSON.stringify(custom18));
  });

  it('builds articulated 3D Pixel actors cleanly for all 16 canonical slugs plus custom #17 role', () => {
    const mat = createCozyVoxelMaterial();

    for (const [idx, slug] of [...SIXTEEN_CANONICAL_SLUGS, 'livestream-host'].entries()) {
      const actor = buildArticulatedVoxelActor(idx + 1, false, mat, null, slug);
      let meshCount = 0;
      actor.root.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) meshCount++;
      });
      expect(meshCount, `Voxel actor for ${slug} must contain >= 7 meshes`).toBeGreaterThanOrEqual(
        7,
      );
      expect(() => actor.updateFace('working', false)).not.toThrow();
      expect(() => actor.updateFace('done', false)).not.toThrow();
      actor.dispose();
    }

    mat.dispose();
  });
});

describe('DioramaCharacterManager roleSlug & visualProfile hot-swap plumbing', () => {
  it('rebuilds cached voxel rigs cleanly when roleSlug or visualProfile changes on hot-swap', () => {
    const manager = new DioramaCharacterManager();
    const charsGroup = new THREE.Group();
    const pickGroup = new THREE.Group();
    const voxelCache = new VoxelGeometryCache();
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.3, 8), new THREE.MeshBasicMaterial());

    const ch = makeTestCharacter({
      id: 10,
      roleSlug: 'leader',
      visualProfile: {
        avatar2dId: 9,
        glbFile: 'character-female-d.glb',
        outfitTintHex: 0xa855f7,
        accessoryPreset: 'leader-strategist',
        accentColor: formatHex(0xa855f7),
        seatUid: 'seat-module-10',
      },
    });

    manager.syncCharacters(
      [ch],
      'voxel',
      1000,
      charsGroup,
      pickGroup,
      1,
      voxelCache,
      null,
      ring,
    );
    const container = charsGroup.children[0] as THREE.Group;
    const firstVoxelRoot = container.children.find((o) => o.name.startsWith('voxel-'));
    expect(firstVoxelRoot).toBeDefined();

    // Hot-swap same agent ID to a different roleSlug & visualProfile
    ch.roleSlug = 'web-seo';
    ch.visualProfile = {
      avatar2dId: 14,
      glbFile: 'character-male-e.glb',
      outfitTintHex: 0x06b6d4,
      accessoryPreset: 'seo-lens',
      accentColor: formatHex(0x06b6d4),
      seatUid: 'seat-module-15',
    };

    manager.syncCharacters(
      [ch],
      'voxel',
      1100,
      charsGroup,
      pickGroup,
      1,
      voxelCache,
      null,
      ring,
    );
    const voxelRootsAfter = container.children.filter((o) => o.name.startsWith('voxel-'));
    expect(voxelRootsAfter).toHaveLength(1);
    const secondVoxelRoot = voxelRootsAfter[0];
    expect(secondVoxelRoot).toBeDefined();
    expect(secondVoxelRoot).not.toBe(firstVoxelRoot);
    expect(secondVoxelRoot?.name).toContain('web-seo');

    manager.dispose();
    voxelCache.disposeAll();
    ring.geometry.dispose();
    (ring.material as THREE.Material).dispose();
  });
});

describe('prototype-property lookup safety on arbitrary strings', () => {
  const PROTO_KEYS = ['constructor', 'toString', '__proto__', 'valueOf'] as const;

  it('safely handles prototype-key strings across resolveBundledGlbFile, select3DVisualForRole, accessory presets, and voxel profiles without throwing', () => {
    const kit = new CozyClayMaterialKit();
    const voxelMat = createCozyVoxelMaterial();

    try {
      for (const [idx, key] of PROTO_KEYS.entries()) {
        const glb = resolveBundledGlbFile(key, idx);
        expect(BUNDLED_CHARACTER_GLBS).toContain(glb);

        const visual = select3DVisualForRole(key, idx + 1, false);
        expect(BUNDLED_CHARACTER_GLBS).toContain(visual.glbFile);
        expect(typeof visual.outfitTintHex).toBe('number');
        expect(typeof visual.accessoryPreset).toBe('string');

        const normalizedPreset = normalizeAccessoryPreset(key);
        expect(typeof normalizedPreset).toBe('string');

        const head = new THREE.Group();
        const torso = new THREE.Group();
        const socketHandle = attachRoleAccessoriesByPreset(key, head, torso, kit, visual.accentColor);
        expect(head.children.length + torso.children.length).toBeGreaterThan(0);
        socketHandle.dispose();
        expect(head.children.length + torso.children.length).toBe(0);

        const voxelProfile = resolveVoxelRoleProfile(key, idx + 17);
        expect(voxelProfile.roleIdx).toBeGreaterThanOrEqual(17);
        expect(voxelProfile.accessory).toBe('customPin');

        const voxelActor = buildArticulatedVoxelActor(idx + 17, false, voxelMat, null, key);
        expect(voxelActor.root.children.length).toBeGreaterThan(0);
        voxelActor.dispose();
      }
    } finally {
      kit.dispose();
      voxelMat.dispose();
    }
  });
});

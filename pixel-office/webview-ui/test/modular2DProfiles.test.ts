import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { PNG } from 'pngjs';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import {
  CHARACTER_SLOTS,
  type CharacterProfile,
  isCharacterProfile,
  parseCharacterProfiles,
} from '../../core/src/characterProfiles.js';
import {
  DEFAULT_CHARACTER_PROFILES,
  MODULAR_16_CHARACTER_PROFILES,
  resolve2DProfileForRole,
} from '../../core/src/defaultCharacterProfiles.js';
import { startOfficeSync } from '../src/characters/officeSprites.js';
import { CharacterRenderer } from '../src/characters/renderer.js';
import { EYE_FOLDERS, EYE_SHAPES } from '../src/characters/slots.js';
import {
  decodeWardrobe,
  parseWardrobeManifest,
  type Rgba,
  type WardrobeManifest,
} from '../src/characters/wardrobe.js';
import { OfficeState } from '../src/office/engine/officeState.js';
import {
  buildDynamicCatalog,
  type LoadedAssetData,
} from '../src/office/layout/furnitureCatalog.js';
import {
  getCharacterSpritesForCharacter,
  getLoadedCharacterCount,
  setCharacterTemplates,
} from '../src/office/sprites/spriteData.js';
import {
  type AgentVisualProfile,
  Direction,
  type OfficeLayout,
  TileType,
} from '../src/office/types.js';

const art = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/characters/art');
const files = new Map<string, Rgba>(
  fs
    .readdirSync(art, { recursive: true, encoding: 'utf-8' })
    .filter((f) => f.endsWith('.png'))
    .map((f) => {
      const img = PNG.sync.read(fs.readFileSync(path.join(art, f)));
      const key = f
        .split(path.sep)
        .join('/')
        .replace(/\.png$/, '');
      return [key, { width: img.width, height: img.height, data: new Uint8ClampedArray(img.data) }];
    }),
);
const manifest: WardrobeManifest = parseWardrobeManifest(
  JSON.parse(fs.readFileSync(path.join(art, 'wardrobe.json'), 'utf-8')),
);
const wardrobe = decodeWardrobe(manifest, files, EYE_FOLDERS);
const renderer = new CharacterRenderer(wardrobe);

const VALID_EYE_SHAPES = new Set(EYE_SHAPES.map((s) => s.id));
const hashSheet = (sheet: Uint8ClampedArray): string =>
  createHash('sha256').update(sheet).digest('hex').slice(0, 16);

const profileSignature = (p: CharacterProfile): string =>
  JSON.stringify([p.body, p.hair, p.top ?? p.full, p.colors]);

const formatHex = (rgb: number): string =>
  `${String.fromCharCode(35)}${(rgb & 0xffffff).toString(16).padStart(6, '0')}`;

function assertValidWardrobePartsAndPalettes(profile: CharacterProfile, label: string): void {
  expect(isCharacterProfile(profile), `${label}: isCharacterProfile`).toBe(true);
  expect(profile.name, `${label}: non-empty name`).toBeTruthy();
  expect(profile.id, `${label}: non-empty id`).toBeTruthy();

  if (profile.eyeShape) {
    expect(VALID_EYE_SHAPES.has(profile.eyeShape), `${label}: eyeShape ${profile.eyeShape}`).toBe(
      true,
    );
  }

  for (const slot of CHARACTER_SLOTS) {
    const partId = profile[slot];
    if (!partId) continue;
    if (slot === 'under' || slot === 'utop') {
      expect(partId, `${label}: ${slot}`).toBe('basic');
      continue;
    }
    const parts = manifest.parts[slot] ?? [];
    const found = parts.find((entry) => entry.id === partId);
    expect(found, `${label}: valid ${slot} part "${partId}"`).toBeDefined();
  }

  for (const [colorKey, colorVal] of Object.entries(profile.colors ?? {})) {
    if (!colorVal?.palette) continue;
    const slot = colorKey === 'skin' ? 'body' : colorKey;
    const partId = profile[slot as keyof CharacterProfile];
    expect(typeof partId, `${label}: colored slot ${slot} has part`).toBe('string');
    const part = manifest.parts[slot]?.find((entry) => entry.id === partId);
    expect(
      part?.swaps && colorVal.palette in part.swaps,
      `${label}: palette "${colorVal.palette}" valid for ${slot}/${String(partId)}`,
    ).toBe(true);
  }
}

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

function makeDummyTemplateSet(count: number) {
  const emptyFrame = Array.from({ length: 32 }, () => Array.from({ length: 16 }, () => ''));
  const row = Array.from({ length: 8 }, () => emptyFrame);
  return Array.from({ length: count }, () => ({ down: row, up: row, right: row }));
}

describe('MODULAR_16_CHARACTER_PROFILES', () => {
  it('preserves DEFAULT_CHARACTER_PROFILES indices 0..5 verbatim and defines 16 profiles total', () => {
    expect(DEFAULT_CHARACTER_PROFILES).toHaveLength(6);
    expect(MODULAR_16_CHARACTER_PROFILES).toHaveLength(16);
    for (let i = 0; i < 6; i++) {
      expect(MODULAR_16_CHARACTER_PROFILES[i]).toEqual(DEFAULT_CHARACTER_PROFILES[i]);
    }
  });

  it('gives all 16 profiles unique (body, hair, top ?? full, colors) tuples, valid wardrobe parts, and distinct rendered sheets', () => {
    const signatures = new Set<string>();
    const ids = new Set<string>();
    const sheetHashes = new Set<string>();

    for (const [idx, profile] of MODULAR_16_CHARACTER_PROFILES.entries()) {
      assertValidWardrobePartsAndPalettes(profile, `index ${idx} (${profile.name ?? 'unnamed'})`);
      signatures.add(profileSignature(profile));
      ids.add(profile.id!);
      sheetHashes.add(hashSheet(renderer.buildSheet(profile)));
    }

    expect(signatures.size).toBe(16);
    expect(ids.size).toBe(16);
    expect(sheetHashes.size).toBe(16);
    expect(parseCharacterProfiles([...MODULAR_16_CHARACTER_PROFILES])).toEqual([
      ...MODULAR_16_CHARACTER_PROFILES,
    ]);
  });
});

describe('resolve2DProfileForRole', () => {
  it('resolves all 16 canonical role slugs to 16 distinct profiles', () => {
    const resolved = SIXTEEN_CANONICAL_SLUGS.map((slug, idx) =>
      resolve2DProfileForRole(slug, idx),
    );
    const signatures = new Set(resolved.map(profileSignature));
    const ids = new Set(resolved.map((p) => p.id));

    expect(resolved).toHaveLength(16);
    expect(signatures.size).toBe(16);
    expect(ids.size).toBe(16);
  });

  it('maps all 9 legacy v4.1 staff aliases to their canonical v5 profiles', () => {
    for (const [legacyAlias, canonicalSlug] of LEGACY_TO_CANONICAL_PAIRS) {
      expect(resolve2DProfileForRole(legacyAlias, 0)).toEqual(
        resolve2DProfileForRole(canonicalSlug, 0),
      );
    }
  });

  it('resolves numeric avatar2dId 0..15 when roleSlug is undefined', () => {
    for (let i = 0; i < 16; i++) {
      expect(resolve2DProfileForRole(undefined, i)).toEqual(MODULAR_16_CHARACTER_PROFILES[i]);
    }
  });

  it('synthesizes deterministic, valid, non-colliding profiles for custom #17+ roles', () => {
    const baseSignatures = new Set(MODULAR_16_CHARACTER_PROFILES.map(profileSignature));
    const baseSheetHashes = new Set(
      MODULAR_16_CHARACTER_PROFILES.map((p) => hashSheet(renderer.buildSheet(p))),
    );

    const hostA = resolve2DProfileForRole('livestream-host', 16);
    const hostB = resolve2DProfileForRole('livestream-host', 16);
    const affiliate = resolve2DProfileForRole('affiliate-lead', 17);
    const anonymousOverflow = resolve2DProfileForRole(undefined, 18);

    expect(hostA).toEqual(hostB);
    for (const [label, profile] of [
      ['livestream-host', hostA],
      ['affiliate-lead', affiliate],
      ['overflow-18', anonymousOverflow],
    ] as const) {
      assertValidWardrobePartsAndPalettes(profile, label);
      expect(baseSignatures.has(profileSignature(profile)), `${label} tuple unique vs 0..15`).toBe(
        false,
      );
      expect(
        baseSheetHashes.has(hashSheet(renderer.buildSheet(profile))),
        `${label} sheet unique vs 0..15`,
      ).toBe(false);
    }

    expect(profileSignature(hostA)).not.toBe(profileSignature(affiliate));
    expect(profileSignature(hostA)).not.toBe(profileSignature(anonymousOverflow));
    expect(profileSignature(affiliate)).not.toBe(profileSignature(anonymousOverflow));
  });
});

function layoutWithModularSeats(): OfficeLayout {
  const cols = 8;
  const rows = 6;
  return {
    version: 1,
    cols,
    rows,
    tiles: new Array<TileType>(cols * rows).fill(TileType.FLOOR_1),
    furniture: [
      { uid: 'seat-module-10', type: 'MODULAR_TEST_CHAIR', col: 1, row: 1 },
      { uid: 'seat-module-15', type: 'MODULAR_TEST_CHAIR', col: 4, row: 1 },
    ],
  };
}

describe('OfficeState roleSlug & visualProfile plumbing', () => {
  beforeAll(() => {
    const chair: LoadedAssetData['catalog'][number] = {
      id: 'MODULAR_TEST_CHAIR',
      label: 'chair',
      category: 'chairs',
      width: 16,
      height: 16,
      footprintW: 1,
      footprintH: 1,
      isDesk: false,
    };
    buildDynamicCatalog({ catalog: [chair], sprites: { MODULAR_TEST_CHAIR: [['c']] } });
  });

  afterEach(() => {
    setCharacterTemplates(makeDummyTemplateSet(6));
  });

  it('preserves legacy numeric addAgent(id, palette, repeat, seatId) behavior', () => {
    const os = new OfficeState(layoutWithModularSeats());
    os.addAgent(1, 2, 1, 'seat-module-10', true);
    const ch = os.characters.get(1);
    expect(ch).toBeDefined();
    expect(ch?.palette).toBe(2);
    expect(ch?.repeat).toBe(1);
    expect(ch?.seatId).toBe('seat-module-10');
    expect(ch?.roleSlug).toBeUndefined();
    expect(ch?.visualProfile).toBeUndefined();
  });

  it('stores roleSlug & visualProfile and resolves avatar2dId safely for 6-sheet and 16-sheet casts', () => {
    const leaderProfile: AgentVisualProfile = {
      avatar2dId: 9,
      glbFile: 'character-female-a.glb',
      outfitTintHex: null,
      accessoryPreset: 'leader-strategist',
      accentColor: formatHex(0xa855f7),
      seatUid: 'seat-module-10',
    };

    // Legacy 6-sheet cast loaded -> safe modulo fallback (9 % 6 = 3, repeat = 1)
    setCharacterTemplates(makeDummyTemplateSet(6));
    const os6 = new OfficeState(layoutWithModularSeats());
    os6.addAgent(
      10,
      3,
      1,
      undefined,
      true,
      'Chiến lược & Nội dung',
      undefined,
      'leader',
      leaderProfile,
    );
    const ch6 = os6.characters.get(10);
    expect(ch6?.roleSlug).toBe('leader');
    expect(ch6?.visualProfile).toEqual(leaderProfile);
    expect(ch6?.palette).toBe(3);
    expect(ch6?.repeat).toBe(1);
    expect(ch6?.seatId).toBe('seat-module-10');

    // Modular 16-sheet cast loaded -> direct avatar2dId index (palette = 9, repeat = 0)
    setCharacterTemplates(makeDummyTemplateSet(16));
    const os16 = new OfficeState(layoutWithModularSeats());
    os16.addAgent(
      10,
      3,
      1,
      undefined,
      true,
      'Chiến lược & Nội dung',
      undefined,
      'leader',
      leaderProfile,
    );
    const ch16 = os16.characters.get(10);
    expect(ch16?.roleSlug).toBe('leader');
    expect(ch16?.visualProfile).toEqual(leaderProfile);
    expect(ch16?.palette).toBe(9);
    expect(ch16?.repeat).toBe(0);
    expect(ch16?.seatId).toBe('seat-module-10');

    // updateAgentMetadata updates roleSlug/visualProfile in place for roster sync & reconnects
    const seoProfile: AgentVisualProfile = {
      avatar2dId: 14,
      glbFile: 'character-male-e.glb',
      outfitTintHex: 0x06b6d4,
      accessoryPreset: 'web-seo',
      accentColor: formatHex(0x06b6d4),
      seatUid: 'seat-module-15',
    };
    os16.updateAgentMetadata(10, {
      roleSlug: 'web-seo',
      visualProfile: seoProfile,
      agentName: '15. Web & SEO Địa Phương',
    });
    expect(ch16?.roleSlug).toBe('web-seo');
    expect(ch16?.visualProfile).toEqual(seoProfile);
    expect(ch16?.palette).toBe(14);
    expect(ch16?.repeat).toBe(0);
    expect(ch16?.agentName).toBe('15. Web & SEO Địa Phương');

    // Custom #17 overflow profile handles non-layout seatUid without colliding with ch16
    const overflowProfile: AgentVisualProfile = {
      avatar2dId: 16,
      glbFile: 'character-male-b.glb',
      outfitTintHex: 0x8b5cf6,
      accessoryPreset: 'custom-role',
      accentColor: formatHex(0x8b5cf6),
      seatUid: 'seat-overflow-17',
    };
    os16.addAgent(
      17,
      undefined,
      undefined,
      undefined,
      true,
      'Khối Mở Rộng',
      undefined,
      'livestream-host',
      overflowProfile,
    );
    const ch17 = os16.characters.get(17);
    expect(ch17?.roleSlug).toBe('livestream-host');
    expect(ch17?.visualProfile).toEqual(overflowProfile);
    expect(ch17?.palette).toBe(0);
    expect(ch17?.repeat).toBe(1);
    expect(ch17?.seatId).toBe('seat-module-15');
    expect(ch17?.seatId).not.toBe(ch16?.seatId);
  });

  it('C3 runtime: wires MODULAR_16_CHARACTER_PROFILES + resolve2DProfileForRole into officeSprites & OfficeState without % 6 clones', () => {
    const state = { renderer, profiles: DEFAULT_CHARACTER_PROFILES };
    const stop = startOfficeSync({
      subscribe: () => () => {},
      getState: () => state as never,
    });

    try {
      // Cast size upgrades from 6 -> 16 while preserving DEFAULT_CHARACTER_PROFILES 0..5 verbatim
      expect(getLoadedCharacterCount()).toBe(16);

      const spriteHash = (s: string[][]) =>
        createHash('sha256').update(JSON.stringify(s)).digest('hex').slice(0, 16);

      // All 16 canonical roles render 16 distinct 2D front sprites (no % 6 wrapping onto 0..5!)
      const canonicalHashes = new Set<string>();
      for (const [idx, slug] of SIXTEEN_CANONICAL_SLUGS.entries()) {
        const sprites = getCharacterSpritesForCharacter({
          palette: idx % 6,
          repeat: Math.floor(idx / 6),
          roleSlug: slug,
          visualProfile: { avatar2dId: idx },
        });
        canonicalHashes.add(spriteHash(sprites.walk[Direction.DOWN][0]));
      }
      expect(canonicalHashes.size).toBe(16);

      // Custom #17+ roles resolve deterministically via resolve2DProfileForRole without colliding on 0..15
      const hostSpritesA = getCharacterSpritesForCharacter({
        palette: 0,
        repeat: 2,
        roleSlug: 'livestream-host',
        visualProfile: { avatar2dId: 16 },
      });
      const hostSpritesB = getCharacterSpritesForCharacter({
        palette: 0,
        repeat: 2,
        roleSlug: 'livestream-host',
        visualProfile: { avatar2dId: 16 },
      });
      const affiliateSprites = getCharacterSpritesForCharacter({
        palette: 1,
        repeat: 2,
        roleSlug: 'affiliate-lead',
        visualProfile: { avatar2dId: 17 },
      });
      const hostHash = spriteHash(hostSpritesA.walk[Direction.DOWN][0]);
      const affiliateHash = spriteHash(affiliateSprites.walk[Direction.DOWN][0]);
      expect(hostHash).toBe(spriteHash(hostSpritesB.walk[Direction.DOWN][0]));
      expect(canonicalHashes.has(hostHash)).toBe(false);
      expect(canonicalHashes.has(affiliateHash)).toBe(false);
      expect(hostHash).not.toBe(affiliateHash);

      // OfficeState.reconcileModularPalettes & findAgentIdBySlug (C3 + I1)
      const os = new OfficeState(layoutWithModularSeats());
      os.addAgent(21, 3, 1, undefined, true, 'Chiến lược', undefined, 'leader', {
        avatar2dId: 9,
        glbFile: 'character-female-d.glb',
        outfitTintHex: 0xa855f7,
        accessoryPreset: 'leader-strategist',
        accentColor: formatHex(0xa855f7),
        seatUid: 'seat-module-10',
      });
      os.addAgent(22, 1, 0, undefined, true, 'Chiến lược', undefined, 'nghien-cuu', {
        avatar2dId: 1,
        glbFile: 'character-male-e.glb',
        outfitTintHex: null,
        accessoryPreset: 'researcher',
        accentColor: formatHex(0x3b82f6),
        seatUid: 'seat-module-15',
      });
      os.reconcileModularPalettes();
      expect(os.characters.get(21)?.palette).toBe(9);
      expect(os.characters.get(21)?.repeat).toBe(0);
      expect(os.findAgentIdBySlug('leader')).toBe(21);
      expect(os.findAgentIdBySlug('nghien-cuu')).toBe(22);
      expect(os.findAgentIdBySlug('market-researcher')).toBe(22);
    } finally {
      stop();
    }
  });
});

import { describe, expect, it } from 'vitest';

import {
  get3DPortraitsVersion,
  getCached3DPortraitUrl,
  getPortraitCacheKey,
  getPortraitCameraFraming,
  invalidate3DPortraits,
  request3DPortrait,
  subscribe3DPortraits,
} from '../src/office/diorama/characterPortraitBaker.js';
import type { AgentVisualProfile } from '../src/office/types.js';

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

describe('characterPortraitBaker', () => {
  it('assigns 9 distinct portrait cache keys for legacy numeric staff and a robot key for subagents', () => {
    const keys = new Set<string>();
    for (let id = 1; id <= 9; id++) {
      keys.add(getPortraitCacheKey(id, false));
    }
    expect(keys.size).toBe(9);
    expect(getPortraitCacheKey(1, false)).toBe('role-1');
    expect(getPortraitCacheKey(9, false)).toBe('role-9');
    expect(getPortraitCacheKey(10, false)).toBe('role-1');
    expect(getPortraitCacheKey(-1, true)).toBe('subagent');
    expect(getPortraitCacheKey(1, false, 'voxel')).toBe('voxel-role-1');
    expect(getPortraitCacheKey(3, false, 'voxel')).toBe('voxel-role-3');
    expect(getPortraitCacheKey(-1, true, 'voxel')).toBe('voxel-subagent');
  });

  it('keys portraits cleanly by roleSlug with zero collisions across 16 canonical slugs plus custom #17 in both chibi and voxel styles', () => {
    expect(getPortraitCacheKey(10, false, 'chibi', 'leader')).toBe('role-leader');
    expect(getPortraitCacheKey(1, false, 'chibi', 'ceo')).toBe('role-ceo');
    expect(getPortraitCacheKey(15, false, 'chibi', 'web-seo')).toBe('role-web-seo');
    expect(getPortraitCacheKey(15, false, 'voxel', 'web-seo')).toBe('voxel-role-web-seo');
    expect(getPortraitCacheKey(15, false, 'chibi', '  Web-SEO  ')).toBe('role-web-seo');
    expect(getPortraitCacheKey(3, false, 'chibi', '   ')).toBe('role-3');
    expect(getPortraitCacheKey(1, true, 'chibi', 'ceo')).toBe('subagent');
    expect(getPortraitCacheKey(1, true, 'voxel', 'ceo')).toBe('voxel-subagent');

    const allSlugs = [...SIXTEEN_CANONICAL_SLUGS, 'livestream-host'] as const;
    const chibiKeys = new Set<string>();
    const voxelKeys = new Set<string>();

    for (const [idx, slug] of allSlugs.entries()) {
      const agentId = idx + 1;
      const chibiKey = getPortraitCacheKey(agentId, false, 'chibi', slug);
      const voxelKey = getPortraitCacheKey(agentId, false, 'voxel', slug);
      expect(chibiKey).toBe(`role-${slug}`);
      expect(voxelKey).toBe(`voxel-role-${slug}`);
      chibiKeys.add(chibiKey);
      voxelKeys.add(voxelKey);
    }

    expect(chibiKeys.size).toBe(17);
    expect(voxelKeys.size).toBe(17);
    expect(new Set([...chibiKeys, ...voxelKeys]).size).toBe(34);
  });

  it('frames head, accessories, and upper shoulders cleanly for Kenney Mini Characters', () => {
    const f = getPortraitCameraFraming();
    expect(f.fovDeg).toBeGreaterThanOrEqual(20);
    expect(f.fovDeg).toBeLessThanOrEqual(35);
    expect(f.camPos[2]).toBeGreaterThan(1.5);
    expect(f.lookAt[1]).toBeGreaterThan(0.7);
    expect(f.lookAt[1]).toBeLessThan(1.0);
    expect(Math.abs(f.modelYawRad)).toBeGreaterThan(0.1);
  });

  it('safely handles roleSlug, visualProfile, and invalidate3DPortraits in headless Node without throwing', () => {
    const customVisual: AgentVisualProfile = {
      avatar2dId: 14,
      glbFile: 'character-male-e.glb',
      outfitTintHex: 0x06b6d4,
      accessoryPreset: 'web-seo',
      accentColor: `${String.fromCharCode(35)}06b6d4`,
      seatUid: 'seat-module-15',
    };

    expect(() => request3DPortrait(1, false)).not.toThrow();
    expect(() =>
      request3DPortrait(15, false, 'chibi', 'web-seo', customVisual),
    ).not.toThrow();
    expect(() =>
      request3DPortrait(15, false, 'voxel', 'web-seo', customVisual),
    ).not.toThrow();
    expect(getCached3DPortraitUrl(1, false)).toBeNull();
    expect(getCached3DPortraitUrl(15, false, 'chibi', 'web-seo')).toBeNull();
    expect(getCached3DPortraitUrl(15, false, 'voxel', 'web-seo')).toBeNull();

    const versionBefore = get3DPortraitsVersion();
    let notified = 0;
    const unsubscribe = subscribe3DPortraits(() => {
      notified++;
    });
    try {
      expect(() => invalidate3DPortraits()).not.toThrow();
      expect(get3DPortraitsVersion()).toBe(versionBefore + 1);
      expect(notified).toBe(1);
    } finally {
      unsubscribe();
    }
  });
});

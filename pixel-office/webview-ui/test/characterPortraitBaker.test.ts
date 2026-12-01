import { describe, expect, it } from 'vitest';

import {
  getCached3DPortraitUrl,
  getPortraitCacheKey,
  getPortraitCameraFraming,
  request3DPortrait,
} from '../src/office/diorama/characterPortraitBaker.js';

describe('characterPortraitBaker', () => {
  it('assigns 9 distinct portrait cache keys for the 9 canonical VN staff and a robot key for subagents', () => {
    const keys = new Set<string>();
    for (let id = 1; id <= 9; id++) {
      keys.add(getPortraitCacheKey(id, false));
    }
    expect(keys.size).toBe(9);
    expect(getPortraitCacheKey(1, false)).toBe('role-1');
    expect(getPortraitCacheKey(9, false)).toBe('role-9');
    expect(getPortraitCacheKey(10, false)).toBe('role-1');
    expect(getPortraitCacheKey(-1, true)).toBe('subagent');
    expect(getPortraitCacheKey(3, false, 'voxel')).toBe('voxel-role-3');
    expect(getPortraitCacheKey(-1, true, 'voxel')).toBe('voxel-subagent');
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

  it('safely no-ops portrait baking in headless Node without throwing', () => {
    expect(() => request3DPortrait(1, false)).not.toThrow();
    expect(getCached3DPortraitUrl(1, false)).toBeNull();
  });
});

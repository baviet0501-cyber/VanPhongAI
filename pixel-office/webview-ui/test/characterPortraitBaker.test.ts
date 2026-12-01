import { afterEach, describe, expect, it, vi } from 'vitest';

const bakerMocks = vi.hoisted(() => ({
  renderHook: null as (() => void) | null,
  voxelActorHook: null as ((callCount: number) => void) | null,
  voxelMatDisposed: 0,
  rendererForceContextLoss: 0,
  rendererDisposed: 0,
  actorDisposed: 0,
}));

vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>();
  class MockWebGLRenderer {
    outputColorSpace = '';
    toneMapping = 0;
    toneMappingExposure = 1;
    setPixelRatio(): void {}
    setSize(): void {}
    setClearColor(): void {}
    clear(): void {}
    render(): void {
      bakerMocks.renderHook?.();
    }
    forceContextLoss(): void {
      bakerMocks.rendererForceContextLoss++;
    }
    dispose(): void {
      bakerMocks.rendererDisposed++;
    }
  }
  return {
    ...actual,
    WebGLRenderer: MockWebGLRenderer,
  };
});

vi.mock('../src/office/diorama/voxelCharacterRig.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/office/diorama/voxelCharacterRig.js')>();
  let callCount = 0;
  return {
    ...actual,
    createCozyVoxelMaterial: (...args: Parameters<typeof actual.createCozyVoxelMaterial>) => {
      const mat = actual.createCozyVoxelMaterial(...args);
      const origDispose = mat.dispose.bind(mat);
      mat.dispose = () => {
        bakerMocks.voxelMatDisposed++;
        origDispose();
      };
      return mat;
    },
    buildArticulatedVoxelActor: (
      ...args: Parameters<typeof actual.buildArticulatedVoxelActor>
    ) => {
      callCount++;
      bakerMocks.voxelActorHook?.(callCount);
      const actor = actual.buildArticulatedVoxelActor(...args);
      const origDispose = actor.dispose.bind(actor);
      actor.dispose = () => {
        bakerMocks.actorDisposed++;
        origDispose();
      };
      return actor;
    },
  };
});

import {
  get3DPortraitCacheEpoch,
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

  describe('visualProfile signature eviction, cacheEpoch guard, and throw-safe disposal', () => {
    const origDoc = (globalThis as { document?: unknown }).document;
    const origRaf = (globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame;

    afterEach(() => {
      vi.useRealTimers();
      bakerMocks.renderHook = null;
      bakerMocks.voxelActorHook = null;
      bakerMocks.voxelMatDisposed = 0;
      bakerMocks.rendererForceContextLoss = 0;
      bakerMocks.rendererDisposed = 0;
      bakerMocks.actorDisposed = 0;
      if (origDoc === undefined) {
        delete (globalThis as { document?: unknown }).document;
      } else {
        (globalThis as { document?: unknown }).document = origDoc;
      }
      if (origRaf === undefined) {
        delete (globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame;
      } else {
        (globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame = origRaf;
      }
      invalidate3DPortraits();
    });

    function installMockDom(dataUrl = 'data:image/png;base64,MOCK_PORTRAIT'): void {
      (globalThis as { document?: unknown }).document = {
        createElement: () => ({
          width: 0,
          height: 0,
          toDataURL: () => dataUrl,
        }),
      };
      (globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame = (
        cb: () => void,
      ) => {
        setTimeout(cb, 0);
        return 1;
      };
    }

    it('evicts and re-queues cached portraits when visualProfile signature changes', () => {
      vi.useFakeTimers();
      installMockDom('data:image/png;base64,SIG_A');
      invalidate3DPortraits();

      const visualA: AgentVisualProfile = {
        avatar2dId: 14,
        glbFile: 'character-male-e.glb',
        outfitTintHex: 0x06b6d4,
        accessoryPreset: 'web-seo',
        accentColor: `${String.fromCharCode(35)}06b6d4`,
        seatUid: 'seat-module-15',
      };
      const visualB: AgentVisualProfile = {
        ...visualA,
        outfitTintHex: 0xf97316,
        accentColor: `${String.fromCharCode(35)}f97316`,
      };

      request3DPortrait(15, false, 'voxel', 'web-seo', visualA);
      vi.runAllTimers();

      expect(getCached3DPortraitUrl(15, false, 'voxel', 'web-seo', visualA)).toBe(
        'data:image/png;base64,SIG_A',
      );
      // Querying with a changed visualProfile evicts the stale signature entry immediately
      expect(getCached3DPortraitUrl(15, false, 'voxel', 'web-seo', visualB)).toBeNull();
      expect(getCached3DPortraitUrl(15, false, 'voxel', 'web-seo', visualA)).toBeNull();

      // Re-bake with visualA, then call request3DPortrait with visualB to confirm re-queue
      request3DPortrait(15, false, 'voxel', 'web-seo', visualA);
      vi.runAllTimers();
      expect(getCached3DPortraitUrl(15, false, 'voxel', 'web-seo', visualA)).toBe(
        'data:image/png;base64,SIG_A',
      );

      installMockDom('data:image/png;base64,SIG_B');
      request3DPortrait(15, false, 'voxel', 'web-seo', visualB);
      expect(getCached3DPortraitUrl(15, false, 'voxel', 'web-seo', visualA)).toBeNull();
      vi.runAllTimers();
      expect(getCached3DPortraitUrl(15, false, 'voxel', 'web-seo', visualB)).toBe(
        'data:image/png;base64,SIG_B',
      );
    });

    it('increments cacheEpoch on invalidate3DPortraits() and drops stale in-flight bake writes', () => {
      vi.useFakeTimers();
      installMockDom('data:image/png;base64,STALE');
      const epochBefore = get3DPortraitCacheEpoch();
      invalidate3DPortraits();
      expect(get3DPortraitCacheEpoch()).toBe(epochBefore + 1);

      // Simulate company hot-swap invalidation happening mid-render
      bakerMocks.renderHook = () => {
        invalidate3DPortraits();
      };
      request3DPortrait(3, false, 'voxel', 'content');
      vi.runAllTimers();

      expect(get3DPortraitCacheEpoch()).toBe(epochBefore + 2);
      expect(getCached3DPortraitUrl(3, false, 'voxel', 'content')).toBeNull();
      expect(bakerMocks.rendererForceContextLoss).toBe(1);
      expect(bakerMocks.rendererDisposed).toBe(1);
      expect(bakerMocks.voxelMatDisposed).toBe(1);
      expect(bakerMocks.actorDisposed).toBe(1);
    });

    it('disposes all allocated actors and materials without leaking when a model constructor throws', () => {
      vi.useFakeTimers();
      installMockDom('data:image/png;base64,SHOULD_NOT_COMMIT');
      invalidate3DPortraits();

      let seen = 0;
      bakerMocks.voxelActorHook = () => {
        seen++;
        if (seen === 2) {
          throw new Error('simulated constructor failure');
        }
      };

      request3DPortrait(1, false, 'voxel', 'ceo');
      request3DPortrait(2, false, 'voxel', 'leader');
      expect(() => vi.runAllTimers()).not.toThrow();

      // First actor and shared voxelMat were both disposed via finally despite second throw
      expect(bakerMocks.actorDisposed).toBe(1);
      expect(bakerMocks.voxelMatDisposed).toBe(1);
      expect(getCached3DPortraitUrl(1, false, 'voxel', 'ceo')).toBeNull();
      expect(getCached3DPortraitUrl(2, false, 'voxel', 'leader')).toBeNull();
    });
  });
});

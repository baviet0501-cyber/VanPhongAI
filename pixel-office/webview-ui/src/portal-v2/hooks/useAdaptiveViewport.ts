// typescript ~5.9 / src/portal-v2/hooks/useAdaptiveViewport.ts / 4-Tier Viewport, ResizeObserver Container & VisualViewport Hooks
import { type RefObject, useEffect, useState } from 'react';

export type ViewportTier = 'mobile' | 'compact' | 'desktop' | 'wide';

export function classifyViewportTier(width: number): ViewportTier {
  if (width < 640) return 'mobile';
  if (width < 1080) return 'compact';
  if (width < 1440) return 'desktop';
  return 'wide';
}

export function resolveAutoSidebarOpen(
  tier: ViewportTier,
  manualOverride: boolean | null,
): boolean {
  if (manualOverride !== null) {
    return manualOverride;
  }
  return tier === 'desktop' || tier === 'wide';
}

export interface AdaptiveViewportState {
  width: number;
  tier: ViewportTier;
  isMobile: boolean;
  isCompactWindow: boolean;
  isNarrowModal: boolean;
}

function readWindowWidth(): number {
  if (typeof window === 'undefined') return 1280;
  return window.innerWidth || 1280;
}

export function useAdaptiveViewport(): AdaptiveViewportState {
  const [width, setWidth] = useState<number>(readWindowWidth);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleResize = () => {
      setWidth(window.innerWidth || 1280);
    };
    handleResize();
    window.addEventListener('resize', handleResize, { passive: true });
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const tier = classifyViewportTier(width);
  return {
    width,
    tier,
    isMobile: tier === 'mobile',
    isCompactWindow: tier === 'compact',
    isNarrowModal: width < 768,
  };
}

export function useContainerWidth(
  ref: RefObject<HTMLElement | null>,
  fallbackWidth = 1024,
): number {
  const [containerWidth, setContainerWidth] = useState<number>(fallbackWidth);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const next = Math.round(el.getBoundingClientRect().width || el.clientWidth || fallbackWidth);
      if (next > 0) {
        setContainerWidth(next);
      }
    };
    measure();
    const observer = new ResizeObserver(() => measure());
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, fallbackWidth]);

  return containerWidth;
}

export function useVisualViewportOffset(): number {
  const [keyboardInset, setKeyboardInset] = useState(0);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    const update = () => {
      const diff = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      setKeyboardInset(diff > 80 ? diff : 0);
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);

  return keyboardInset;
}

// typescript ~5.9 / src/portal-v2/components/spatial/useDocumentPip.ts / OS Always-on-Top Document Picture-in-Picture (Zero WebGL Loss)
import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';

interface DocumentPictureInPictureApi {
  requestWindow: (options?: { width?: number; height?: number }) => Promise<Window>;
  window?: Window | null;
}

type WindowWithDocumentPip = Window & {
  documentPictureInPicture?: DocumentPictureInPictureApi;
};

export function isDocumentPipSupported(win?: Window): boolean {
  const target = (win ?? (typeof window !== 'undefined' ? window : undefined)) as
    | WindowWithDocumentPip
    | undefined;
  return Boolean(
    target &&
      'documentPictureInPicture' in target &&
      typeof target.documentPictureInPicture?.requestWindow === 'function',
  );
}

/**
 * Moves a live DOM element containing `<canvas>` (2D or Three.js WebGL) into `targetContainer`
 * without unmounting or remounting React, preserving the active WebGL context 100%.
 * Returns an idempotent `restore()` function that re-attaches the node back to its original parent.
 */
export function relocateLiveStageNode(
  stageNode: HTMLElement,
  targetContainer: HTMLElement,
): () => void {
  const homeParent = stageNode.parentElement as HTMLElement | null;
  let restored = false;
  targetContainer.appendChild(stageNode);
  return () => {
    if (restored) return;
    restored = true;
    if (homeParent) {
      homeParent.appendChild(stageNode);
    }
  };
}

export function copyStylesheetsToPipDocument(sourceDoc: Document, pipDoc: Document): void {
  for (const sheet of Array.from(sourceDoc.querySelectorAll('link[rel="stylesheet"], style'))) {
    pipDoc.head.appendChild(sheet.cloneNode(true));
  }
  pipDoc.body.setAttribute('data-vn-v2', 'true');
  pipDoc.body.style.margin = '0';
  pipDoc.body.style.width = '100vw';
  pipDoc.body.style.height = '100vh';
  pipDoc.body.style.overflow = 'hidden';
  pipDoc.body.style.background = '#0f172a';
}

export interface UseDocumentPipResult {
  supported: boolean;
  isPipOpen: boolean;
  isPipWindowOpen: boolean;
  openDocumentPip: () => Promise<boolean>;
  closeDocumentPip: () => void;
}

export function useDocumentPip(
  stageElementRef: RefObject<HTMLDivElement | null>,
): UseDocumentPipResult {
  const [supported] = useState<boolean>(() => isDocumentPipSupported());
  const [isPipOpen, setIsPipOpen] = useState(false);
  const pipWindowRef = useRef<Window | null>(null);
  const restoreFnRef = useRef<(() => void) | null>(null);

  const closeDocumentPip = useCallback(() => {
    if (restoreFnRef.current) {
      restoreFnRef.current();
      restoreFnRef.current = null;
    }
    const win = pipWindowRef.current;
    pipWindowRef.current = null;
    setIsPipOpen(false);
    if (win && !win.closed) {
      win.close();
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('resize'));
    }
  }, []);

  const openDocumentPip = useCallback(async (): Promise<boolean> => {
    if (typeof window === 'undefined' || !isDocumentPipSupported(window)) {
      return false;
    }
    const stageEl = stageElementRef.current;
    if (!stageEl) return false;
    if (pipWindowRef.current && !pipWindowRef.current.closed) {
      pipWindowRef.current.focus();
      return true;
    }

    try {
      const api = (window as WindowWithDocumentPip).documentPictureInPicture;
      if (!api) return false;
      const pipWin = await api.requestWindow({ width: 540, height: 420 });
      pipWin.document.title = 'VanPhongAI — Không gian Văn phòng 2D / 3D Live';
      copyStylesheetsToPipDocument(document, pipWin.document);

      const mountRoot = pipWin.document.createElement('div');
      mountRoot.className = 'vn-v2-portal flex h-screen w-screen flex-col overflow-hidden';
      pipWin.document.body.appendChild(mountRoot);

      const restore = relocateLiveStageNode(stageEl, mountRoot);
      restoreFnRef.current = restore;
      pipWindowRef.current = pipWin;
      setIsPipOpen(true);

      const handlePageHide = () => {
        if (restoreFnRef.current) {
          restoreFnRef.current();
          restoreFnRef.current = null;
        }
        pipWindowRef.current = null;
        setIsPipOpen(false);
        window.dispatchEvent(new Event('resize'));
      };
      pipWin.addEventListener('pagehide', handlePageHide, { once: true });
      pipWin.dispatchEvent(new Event('resize'));
      return true;
    } catch {
      return false;
    }
  }, [stageElementRef]);

  useEffect(() => {
    return () => {
      if (restoreFnRef.current) {
        restoreFnRef.current();
        restoreFnRef.current = null;
      }
      if (pipWindowRef.current && !pipWindowRef.current.closed) {
        pipWindowRef.current.close();
        pipWindowRef.current = null;
      }
    };
  }, []);

  return {
    supported,
    isPipOpen,
    isPipWindowOpen: isPipOpen,
    openDocumentPip,
    closeDocumentPip,
  };
}

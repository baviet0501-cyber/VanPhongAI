// typescript ~5.9 / pixel-office/webview-ui/src/crm/spatial/SpatialPipOverlay.tsx / Draggable & Resizable 2D/3D Mini PiP
/* eslint-disable react-refresh/only-export-components */
import { type ReactNode, useEffect, useRef, useState } from 'react';

import type { StationDrawerTab } from '../../office/diorama/DioramaCanvas.js';
import type { OfficeViewMode } from '../../vn/VnTopControlBar.js';
import type { CrmSectionId, CrmViewLayout } from '../crmTypes.js';

export function resolveInitialWorkspaceLayout(opts: {
  isBrowserRuntime: boolean;
  isE2E: boolean;
  search: string;
}): CrmViewLayout {
  if (!opts.isBrowserRuntime || opts.isE2E) {
    return 'spatial';
  }
  const params = new URLSearchParams(opts.search || '');
  const viewParam = (params.get('view') || '').trim().toLowerCase();
  if (viewParam === 'office' || viewParam === 'spatial') {
    return 'spatial';
  }
  if (viewParam === 'pip') {
    return 'crm_pip';
  }
  return 'crm';
}

export function resolveStationToCrmSection(tab: StationDrawerTab): CrmSectionId {
  if (tab === 'ceo') return 'approvals';
  if (tab === 'memory') return 'knowledge_sales';
  if (tab === 'tasks') return 'tasks';
  return 'reports';
}

export function resolveDeskJumpViewMode(
  currentLayout: CrmViewLayout,
  currentViewMode: OfficeViewMode,
): OfficeViewMode {
  if (currentLayout === 'crm') {
    return 'flat';
  }
  return currentViewMode;
}

export interface SpatialPipOverlayProps {
  visible: boolean;
  viewMode: OfficeViewMode;
  onToggleViewMode: (next: OfficeViewMode) => void;
  onExpandFull: () => void;
  onClose: () => void;
  /** Optional 2D zoom level (1 = whole office overview). */
  pipZoom?: number;
  onChangePipZoom?: (nextZoom: number) => void;
  /** Optional 3D left-mouse drag mode ('pan' vs 'orbit'). */
  dragMode3D?: 'pan' | 'orbit';
  onChangeDragMode3D?: (nextMode: 'pan' | 'orbit') => void;
  /** Reset camera & zoom to show 100% of the office floorplate. */
  onResetOverview?: () => void;
  children: ReactNode;
}

export function SpatialPipOverlay({
  visible,
  viewMode,
  onToggleViewMode,
  onExpandFull,
  onClose,
  pipZoom = 1,
  onChangePipZoom,
  dragMode3D = 'pan',
  onChangeDragMode3D,
  onResetOverview,
  children,
}: SpatialPipOverlayProps) {
  const [expanded, setExpanded] = useState(false);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const dragWindowRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const drag = dragWindowRef.current;
      if (!drag) return;
      setOffset({
        x: drag.origX + (e.clientX - drag.startX),
        y: drag.origY + (e.clientY - drag.startY),
      });
    };
    const onUp = () => {
      dragWindowRef.current = null;
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, []);

  if (!visible) return null;

  return (
    <div className="vn-crm-root" style={{ position: 'static', width: 0, height: 0 }}>
      <div
        className="crm-pip-overlay"
        data-testid="spatial-pip-overlay"
        data-expanded={expanded ? 'true' : 'false'}
        style={
          offset.x !== 0 || offset.y !== 0
            ? { transform: `translate(${offset.x}px, ${offset.y}px)` }
            : undefined
        }
      >
        <div
          className="crm-pip-header"
          title="Kéo thanh tiêu đề này để di chuyển cửa sổ Mini sang vị trí khác"
          onMouseDown={(e) => {
            if ((e.target as HTMLElement).closest('button')) return;
            dragWindowRef.current = {
              startX: e.clientX,
              startY: e.clientY,
              origX: offset.x,
              origY: offset.y,
            };
          }}
        >
          <span>Không gian ({viewMode === 'diorama' ? '3D' : '2D'})</span>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4 }}>
            <button
              type="button"
              className="crm-btn crm-btn-sm"
              data-variant={viewMode === 'flat' ? 'primary' : undefined}
              onClick={() => onToggleViewMode('flat')}
            >
              2D
            </button>
            <button
              type="button"
              className="crm-btn crm-btn-sm"
              data-variant={viewMode === 'diorama' ? 'primary' : undefined}
              onClick={() => onToggleViewMode('diorama')}
            >
              3D
            </button>

            {viewMode === 'flat' && onChangePipZoom ? (
              <>
                <button
                  type="button"
                  className="crm-btn crm-btn-sm"
                  title="Thu nhỏ phòng"
                  onClick={() => onChangePipZoom(Math.max(1, pipZoom - 1))}
                >
                  −
                </button>
                <span style={{ fontSize: 11, minWidth: 22, textAlign: 'center' }}>{pipZoom}x</span>
                <button
                  type="button"
                  className="crm-btn crm-btn-sm"
                  title="Phóng to phòng"
                  onClick={() => onChangePipZoom(Math.min(6, pipZoom + 1))}
                >
                  +
                </button>
              </>
            ) : null}

            {viewMode === 'diorama' && onChangeDragMode3D ? (
              <button
                type="button"
                className="crm-btn crm-btn-sm"
                title="Đổi thao tác kéo chuột trái trong 3D (Kéo mặt sàn / Xoay góc nhìn)"
                onClick={() => onChangeDragMode3D(dragMode3D === 'pan' ? 'orbit' : 'pan')}
              >
                {dragMode3D === 'pan' ? 'Chuột trái: Kéo' : 'Chuột trái: Xoay'}
              </button>
            ) : null}

            <button
              type="button"
              className="crm-btn crm-btn-sm"
              title="Thu gọn lại để nhìn bao quát toàn bộ phòng"
              onClick={onResetOverview}
            >
              Toàn phòng
            </button>

            <button
              type="button"
              className="crm-btn crm-btn-sm"
              title={expanded ? 'Thu về khung vừa' : 'Mở rộng khung Mini lớn hơn'}
              onClick={() => setExpanded((prev) => !prev)}
            >
              {expanded ? 'Thu vừa' : 'Cỡ rộng'}
            </button>

            <button type="button" className="crm-btn crm-btn-sm" onClick={onExpandFull}>
              Toàn khung
            </button>
            <button
              type="button"
              className="crm-btn crm-btn-sm crm-pip-close-btn"
              onClick={onClose}
            >
              Đóng
            </button>
          </div>
        </div>

        <div className="crm-pip-body">
          {children}
          <div className="crm-pip-hint">
            {viewMode === 'diorama'
              ? dragMode3D === 'pan'
                ? 'Kéo chuột trái để di chuyển · Chuột phải xoay · Lăn chuột thu phóng'
                : 'Kéo chuột trái để xoay · Chuột phải di chuyển · Lăn chuột thu phóng'
              : 'Kéo chuột trái để di chuyển · Lăn chuột thu phóng'}
          </div>
        </div>
      </div>
    </div>
  );
}

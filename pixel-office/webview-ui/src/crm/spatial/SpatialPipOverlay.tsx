// typescript ~5.9 / pixel-office/webview-ui/src/crm/spatial/SpatialPipOverlay.tsx / Floating 2D/3D Mini PiP
/* eslint-disable react-refresh/only-export-components */
import type { ReactNode } from 'react';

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
  children: ReactNode;
}

export function SpatialPipOverlay({
  visible,
  viewMode,
  onToggleViewMode,
  onExpandFull,
  onClose,
  children,
}: SpatialPipOverlayProps) {
  if (!visible) return null;

  return (
    <div className="vn-crm-root" style={{ position: 'static', width: 0, height: 0 }}>
      <div className="crm-pip-overlay" data-testid="spatial-pip-overlay">
        <div className="crm-pip-header">
          <span>Không gian ({viewMode === 'diorama' ? '3D' : '2D'})</span>
          <div style={{ display: 'flex', gap: 4 }}>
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
            <button type="button" className="crm-btn crm-btn-sm" onClick={onExpandFull}>
              Toàn khung
            </button>
            <button type="button" className="crm-btn crm-btn-sm" onClick={onClose}>
              Đóng
            </button>
          </div>
        </div>
        <div className="crm-pip-body">{children}</div>
      </div>
    </div>
  );
}

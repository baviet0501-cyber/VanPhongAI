// typescript ~5.9 / pixel-office/webview-ui/test/crmSpatialIntegration.test.tsx / vitest
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import {
  resolveInitialWorkspaceLayout,
  resolveStationToCrmSection,
  SpatialPipOverlay,
} from '../src/crm/spatial/SpatialPipOverlay.js';
import { VnTopControlBar } from '../src/vn/VnTopControlBar.js';

describe('CRM <-> 2D/3D Living Office Spatial Integration', () => {
  it('mounts CRM shell by default in standalone browser and preserves spatial canvas when isE2E, VS Code, or ?view=office', () => {
    expect(
      resolveInitialWorkspaceLayout({ isBrowserRuntime: true, isE2E: false, search: '' }),
    ).toBe('crm');
    expect(
      resolveInitialWorkspaceLayout({ isBrowserRuntime: true, isE2E: true, search: '' }),
    ).toBe('spatial');
    expect(
      resolveInitialWorkspaceLayout({
        isBrowserRuntime: true,
        isE2E: false,
        search: '?view=office',
      }),
    ).toBe('spatial');
    expect(
      resolveInitialWorkspaceLayout({ isBrowserRuntime: false, isE2E: false, search: '' }),
    ).toBe('spatial');
  });

  it('maps 2D/3D station beacons to the corresponding CRM sections', () => {
    expect(resolveStationToCrmSection('ceo')).toBe('approvals');
    expect(resolveStationToCrmSection('memory')).toBe('knowledge_sales');
    expect(resolveStationToCrmSection('tasks')).toBe('tasks');
    expect(resolveStationToCrmSection('finance')).toBe('reports');
  });

  it('renders SpatialPipOverlay with 2D/3D toggle, expand-full, and close controls, plus Back-to-CRM button on VnTopControlBar', () => {
    const pipHtml = renderToStaticMarkup(
      <SpatialPipOverlay
        visible
        viewMode="diorama"
        onToggleViewMode={vi.fn()}
        onExpandFull={vi.fn()}
        onClose={vi.fn()}
      >
        <div>LiveCanvasSlot</div>
      </SpatialPipOverlay>,
    );
    expect(pipHtml).toContain('spatial-pip-overlay');
    expect(pipHtml).toContain('LiveCanvasSlot');
    expect(pipHtml).toContain('Toàn khung');

    const topBarHtml = renderToStaticMarkup(
      <VnTopControlBar
        viewMode="flat"
        onToggleViewMode={vi.fn()}
        mood="sunny_afternoon"
        onMoodChange={vi.fn()}
        onResetCamera={vi.fn()}
        activeDrawerTab={null}
        onOpenStation={vi.fn()}
        pendingRedLaneCount={2}
        onTriggerDemoChoreo={vi.fn()}
        onBackToCrm={vi.fn()}
      />,
    );
    expect(topBarHtml).toContain('Quản Trị CRM');
  });
});

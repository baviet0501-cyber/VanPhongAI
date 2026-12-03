// typescript ~5.9 / pixel-office/webview-ui/test/portalV2SpatialHost.test.tsx / vitest
import {
  MOBILE_SPATIAL_SNAP_POINTS,
  resolveSpatialHostMode,
  SpatialWorkspaceHost,
} from '@v2/components/spatial/SpatialWorkspaceHost.js';
import {
  isDocumentPipSupported,
  relocateLiveStageNode,
} from '@v2/components/spatial/useDocumentPip.js';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

describe('Stage 2 — Zero-Occlusion SpatialWorkspaceHost (Docked Split + Document PiP + Mobile 3-Snap)', () => {
  it('resolves spatial host mode across pure CRM, mobile (<640), compact split (640-1023), and desktop (>=1024)', () => {
    expect(resolveSpatialHostMode('crm', 1440, null)).toBe('crm_only');
    expect(resolveSpatialHostMode('crm_pip', 390, null)).toBe('mobile_vaul_snap');
    expect(resolveSpatialHostMode('crm_pip', 820, null)).toBe('split_vertical');
    expect(resolveSpatialHostMode('crm_pip', 1440, null)).toBe('split_horizontal');
    expect(resolveSpatialHostMode('crm_pip', 820, 'horizontal')).toBe('split_horizontal');
    expect(MOBILE_SPATIAL_SNAP_POINTS).toEqual(['56px', 0.48, 0.92]);
  });

  it('detects Document Picture-in-Picture support and relocates live DOM node without recreating WebGL canvas', () => {
    expect(isDocumentPipSupported(undefined)).toBe(false);
    expect(isDocumentPipSupported({} as Window)).toBe(false);
    expect(
      isDocumentPipSupported({
        documentPictureInPicture: { requestWindow: vi.fn() },
      } as unknown as Window),
    ).toBe(true);

    // Minimal fake DOM parent/target to prove live node identity is preserved on move + restore
    const homeChildren: unknown[] = [];
    const pipChildren: unknown[] = [];
    const stageNode = { id: 'live-webgl-stage', parentElement: null as unknown };
    const homeParent = {
      appendChild(child: typeof stageNode) {
        pipChildren.splice(0, pipChildren.length);
        homeChildren.push(child);
        child.parentElement = homeParent;
        return child;
      },
    };
    const pipBody = {
      appendChild(child: typeof stageNode) {
        homeChildren.splice(0, homeChildren.length);
        pipChildren.push(child);
        child.parentElement = pipBody;
        return child;
      },
    };
    homeParent.appendChild(stageNode);

    const restore = relocateLiveStageNode(
      stageNode as unknown as HTMLElement,
      pipBody as unknown as HTMLElement,
    );
    expect(pipChildren[0]).toBe(stageNode);
    expect(homeChildren.length).toBe(0);

    restore();
    expect(homeChildren[0]).toBe(stageNode);
    expect(pipChildren.length).toBe(0);
  });

  it('renders docked resizable split on compact/desktop windows with zero fixed-overlay occlusion and 3-snap sheet on mobile', () => {
    const compactHtml = renderToStaticMarkup(
      <SpatialWorkspaceHost
        viewLayout="crm_pip"
        viewMode="flat"
        onToggleViewMode={vi.fn()}
        onExpandFull={vi.fn()}
        onCloseSpatial={vi.fn()}
        pipZoom={1}
        onChangePipZoom={vi.fn()}
        dragMode3D="pan"
        onChangeDragMode3D={vi.fn()}
        onResetOverview={vi.fn()}
        forceViewportWidth={820}
        renderInlineForSsr
        crmContent={<div>CRM_MAIN_PANEL</div>}
        spatialStage={<div className="pixel-2d-stage">PIXEL_STAGE_2D</div>}
      />,
    );
    expect(compactHtml).toContain('data-spatial-host-mode="split_vertical"');
    expect(compactHtml).toContain('CRM_MAIN_PANEL');
    expect(compactHtml).toContain('PIXEL_STAGE_2D');
    expect(compactHtml).toContain('Toàn phòng');
    expect(compactHtml).not.toContain('crm-pip-overlay');

    const mobileHtml = renderToStaticMarkup(
      <SpatialWorkspaceHost
        viewLayout="crm_pip"
        viewMode="diorama"
        onToggleViewMode={vi.fn()}
        onExpandFull={vi.fn()}
        onCloseSpatial={vi.fn()}
        pipZoom={1}
        onChangePipZoom={vi.fn()}
        dragMode3D="pan"
        onChangeDragMode3D={vi.fn()}
        onResetOverview={vi.fn()}
        forceViewportWidth={390}
        renderInlineForSsr
        crmContent={<div>CRM_MOBILE_PANEL</div>}
        spatialStage={<div>DIORAMA_STAGE_3D</div>}
      />,
    );
    expect(mobileHtml).toContain('data-spatial-host-mode="mobile_vaul_snap"');
    expect(mobileHtml).toContain('CRM_MOBILE_PANEL');
    expect(mobileHtml).toContain('DIORAMA_STAGE_3D');
    expect(mobileHtml).toContain('90%');

    const crmOnlyHtml = renderToStaticMarkup(
      <SpatialWorkspaceHost
        viewLayout="crm"
        viewMode="flat"
        onToggleViewMode={vi.fn()}
        onExpandFull={vi.fn()}
        onCloseSpatial={vi.fn()}
        pipZoom={1}
        onChangePipZoom={vi.fn()}
        dragMode3D="pan"
        onChangeDragMode3D={vi.fn()}
        onResetOverview={vi.fn()}
        forceViewportWidth={1440}
        renderInlineForSsr
        crmContent={<div>CRM_PURE_DARK_SAFE</div>}
        spatialStage={<div>HIDDEN_STAGE</div>}
      />,
    );
    expect(crmOnlyHtml).toContain('data-spatial-host-mode="crm_only"');
    expect(crmOnlyHtml).toContain('CRM_PURE_DARK_SAFE');
    expect(crmOnlyHtml).not.toContain('HIDDEN_STAGE');
  });
});

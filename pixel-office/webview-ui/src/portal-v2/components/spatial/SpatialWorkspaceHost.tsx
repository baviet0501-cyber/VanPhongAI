/* eslint-disable react-refresh/only-export-components */
// typescript ~5.9 / src/portal-v2/components/spatial/SpatialWorkspaceHost.tsx / Docked Resizable Split + OS Document PiP + Mobile Vaul 3-Snap
import { Badge } from '@v2/components/ui/badge.js';
import { Button } from '@v2/components/ui/button.js';
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from '@v2/components/ui/drawer.js';
import { useAdaptiveViewport } from '@v2/hooks/useAdaptiveViewport.js';
import { cn } from '@v2/lib/utils.js';
import {
  ChevronDown,
  ChevronUp,
  Columns2,
  ExternalLink,
  GripHorizontal,
  GripVertical,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  RotateCcw,
  Rows2,
  X,
} from 'lucide-react';
import { type ReactNode, useRef, useState } from 'react';
import { Group, Panel, Separator } from 'react-resizable-panels';

import type { CrmViewLayout } from '../../../crm/crmTypes.js';
import type { OfficeViewMode } from '../../../vn/VnTopControlBar.js';
import { useDocumentPip } from './useDocumentPip.js';

export type SpatialHostMode =
  | 'crm_only'
  | 'mobile_vaul_snap'
  | 'split_vertical'
  | 'split_horizontal';

export const MOBILE_SPATIAL_SNAP_POINTS = ['56px', 0.48, 0.92] as const;

export function resolveSpatialHostMode(
  viewLayout: CrmViewLayout,
  viewportWidth: number,
  orientationOverride: 'horizontal' | 'vertical' | null,
): SpatialHostMode {
  if (viewLayout !== 'crm_pip') {
    return 'crm_only';
  }
  if (viewportWidth < 640) {
    return 'mobile_vaul_snap';
  }
  if (orientationOverride === 'horizontal') {
    return 'split_horizontal';
  }
  if (orientationOverride === 'vertical') {
    return 'split_vertical';
  }
  if (viewportWidth < 1024) {
    return 'split_vertical';
  }
  return 'split_horizontal';
}

export interface SpatialWorkspaceHostProps {
  viewLayout: CrmViewLayout;
  viewMode: OfficeViewMode;
  onToggleViewMode: (next: OfficeViewMode) => void;
  onExpandFull: () => void;
  onCloseSpatial: () => void;
  pipZoom: number;
  onChangePipZoom: (nextZoom: number) => void;
  dragMode3D: 'pan' | 'orbit';
  onChangeDragMode3D: (nextMode: 'pan' | 'orbit') => void;
  onResetOverview: () => void;
  activeAgentsCount?: number;
  forceViewportWidth?: number;
  renderInlineForSsr?: boolean;
  crmContent: ReactNode;
  spatialStage: ReactNode;
}

export function SpatialWorkspaceHost({
  viewLayout,
  viewMode,
  onToggleViewMode,
  onExpandFull,
  onCloseSpatial,
  pipZoom,
  onChangePipZoom,
  dragMode3D,
  onChangeDragMode3D,
  onResetOverview,
  activeAgentsCount = 0,
  forceViewportWidth,
  renderInlineForSsr = false,
  crmContent,
  spatialStage,
}: SpatialWorkspaceHostProps) {
  const viewport = useAdaptiveViewport();
  const effectiveWidth = forceViewportWidth ?? viewport.width;

  const [orientationOverride, setOrientationOverride] = useState<'horizontal' | 'vertical' | null>(
    null,
  );
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [mobileSnap, setMobileSnap] = useState<number | string | null>(0.48);

  const stageNodeRef = useRef<HTMLDivElement | null>(null);
  const docPip = useDocumentPip(stageNodeRef);

  const mode = resolveSpatialHostMode(viewLayout, effectiveWidth, orientationOverride);

  const liveStageBlock =
    mode === 'crm_only' ? null : (
    <div
      ref={stageNodeRef}
      className="relative flex h-full w-full min-h-0 flex-1 flex-col overflow-hidden bg-slate-950 text-slate-100"
      data-testid="spatial-pip-overlay"
    >
      {/* Compact Spatial Toolbar (scoped with vn-v2-portal so 4px spacing & Be Vietnam Pro apply outside PortalV2App) */}
      <div className="vn-v2-portal flex shrink-0 flex-wrap items-center justify-between gap-1.5 border-b border-slate-800 bg-slate-900/95 px-2.5 py-1.5 text-xs">
        <div className="flex items-center gap-1.5">
          <span className="inline-block size-2 rounded-full bg-emerald-400" />
          <span className="font-semibold text-slate-100">
            Văn phòng ({viewMode === 'diorama' ? '3D' : '2D'})
          </span>
          {activeAgentsCount > 0 ? (
            <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
              {activeAgentsCount} trực
            </Badge>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <div className="inline-flex rounded-md border border-slate-700 bg-slate-800/80 p-0.5">
            <button
              type="button"
              onClick={() => onToggleViewMode('flat')}
              className={cn(
                'rounded px-2 py-0.5 text-[11px] font-medium transition-colors',
                viewMode === 'flat'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-slate-300 hover:text-white',
              )}
            >
              2D
            </button>
            <button
              type="button"
              onClick={() => onToggleViewMode('diorama')}
              className={cn(
                'rounded px-2 py-0.5 text-[11px] font-medium transition-colors',
                viewMode === 'diorama'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-slate-300 hover:text-white',
              )}
            >
              3D
            </button>
          </div>

          {viewMode === 'flat' ? (
            <div className="inline-flex items-center rounded-md border border-slate-700 bg-slate-800/80 px-1 py-0.5">
              <button
                type="button"
                title="Thu nhỏ phòng"
                className="px-1 text-slate-300 hover:text-white"
                onClick={() => onChangePipZoom(Math.max(1, pipZoom - 1))}
              >
                <Minus className="size-3" />
              </button>
              <span className="min-w-6 text-center font-mono text-[11px] font-semibold text-slate-100">
                {pipZoom}x
              </span>
              <button
                type="button"
                title="Phóng to phòng"
                className="px-1 text-slate-300 hover:text-white"
                onClick={() => onChangePipZoom(Math.min(6, pipZoom + 1))}
              >
                <Plus className="size-3" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onChangeDragMode3D(dragMode3D === 'pan' ? 'orbit' : 'pan')}
              className="rounded-md border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[11px] text-slate-200 hover:bg-slate-700"
              title="Đổi thao tác kéo chuột trái / ngón tay trong 3D"
            >
              {dragMode3D === 'pan' ? 'Kéo sàn' : 'Xoay góc'}
            </button>
          )}

          <button
            type="button"
            onClick={onResetOverview}
            title="Căn vừa toàn bộ phòng"
            className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[11px] text-slate-200 hover:bg-slate-700"
          >
            <RotateCcw className="size-3" />
            <span>Toàn phòng</span>
          </button>

          {mode !== 'mobile_vaul_snap' && !docPip.isPipOpen ? (
            <button
              type="button"
              onClick={() =>
                setOrientationOverride(mode === 'split_horizontal' ? 'vertical' : 'horizontal')
              }
              title={
                mode === 'split_horizontal'
                  ? 'Đổi sang chia Trên / Dưới'
                  : 'Đổi sang chia Trái / Phải'
              }
              className="inline-flex items-center rounded-md border border-slate-700 bg-slate-800/80 p-1 text-slate-200 hover:bg-slate-700"
            >
              {mode === 'split_horizontal' ? (
                <Rows2 className="size-3.5" />
              ) : (
                <Columns2 className="size-3.5" />
              )}
            </button>
          ) : null}

          {docPip.supported && mode !== 'mobile_vaul_snap' ? (
            docPip.isPipOpen ? (
              <button
                type="button"
                onClick={docPip.closeDocumentPip}
                className="inline-flex items-center gap-1 rounded-md bg-amber-500/20 px-2 py-0.5 text-[11px] font-medium text-amber-200 hover:bg-amber-500/30"
              >
                <Minimize2 className="size-3" />
                <span>Thu về trang</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void docPip.openDocumentPip()}
                data-testid="spatial-popout-os-pip-btn"
                title="Tách thành cửa sổ nổi luôn nằm trên cùng cạnh Claude Desktop App"
                className="inline-flex items-center gap-1 rounded-md border border-indigo-400/40 bg-indigo-500/20 px-2 py-0.5 text-[11px] font-medium text-indigo-200 hover:bg-indigo-500/30"
              >
                <ExternalLink className="size-3" />
                <span>Tách nổi</span>
              </button>
            )
          ) : null}

          {mode !== 'mobile_vaul_snap' && !docPip.isPipOpen ? (
            <button
              type="button"
              onClick={() => setDockCollapsed(true)}
              title="Thu gọn thành thanh trạng thái mỏng 36px"
              className="inline-flex items-center rounded-md border border-slate-700 bg-slate-800/80 px-1.5 py-0.5 text-[11px] text-slate-300 hover:bg-slate-700"
            >
              Thu gọn
            </button>
          ) : null}

          {mode === 'mobile_vaul_snap' ? (
            <>
              <button
                type="button"
                onClick={() => setMobileSnap('56px')}
                className="inline-flex items-center gap-0.5 rounded-md border border-slate-700 bg-slate-800/80 px-1.5 py-0.5 text-[11px] text-slate-200 hover:bg-slate-700"
              >
                <ChevronDown className="size-3" />
                <span>Hạ</span>
              </button>
              <button
                type="button"
                onClick={() => setMobileSnap(mobileSnap === 0.92 ? 0.48 : 0.92)}
                className="inline-flex items-center gap-0.5 rounded-md border border-slate-700 bg-slate-800/80 px-1.5 py-0.5 text-[11px] text-slate-200 hover:bg-slate-700"
              >
                <ChevronUp className="size-3" />
                <span>{mobileSnap === 0.92 ? '50%' : '90%'}</span>
              </button>
            </>
          ) : null}

          <button
            type="button"
            onClick={onExpandFull}
            title="Phóng toàn màn hình 2D/3D"
            className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[11px] text-slate-200 hover:bg-slate-700"
          >
            <Maximize2 className="size-3" />
            <span className="hidden sm:inline">Toàn khung</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (docPip.isPipOpen) docPip.closeDocumentPip();
              onCloseSpatial();
            }}
            title="Đóng khung 2D/3D"
            className="inline-flex items-center rounded-md border border-rose-500/40 bg-rose-500/20 p-1 text-rose-200 hover:bg-rose-500/35"
          >
            <X className="size-3.5" />
          </button>
        </div>
      </div>

      {/* Live 2D Pixel or 3D Diorama Stage */}
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {spatialStage}
        <div className="vn-v2-portal pointer-events-none absolute inset-x-2 bottom-1.5 flex justify-center">
          <span className="rounded-full bg-slate-950/75 px-2.5 py-0.5 text-[10px] text-slate-300 backdrop-blur">
            {viewMode === 'diorama'
              ? dragMode3D === 'pan'
                ? 'Kéo trái/1 ngón: Di chuyển · Chuột phải: Xoay · Lăn/Chụm: Thu phóng'
                : 'Kéo trái/1 ngón: Xoay · Chuột phải: Di chuyển · Lăn/Chụm: Thu phóng'
              : 'Kéo 1 ngón/chuột trái: Di chuyển · Lăn/Chụm 2 ngón: Thu phóng'}
          </span>
        </div>
      </div>
    </div>
  );

  // ── Mode A: Mobile 3-Snap Vaul Bottom Sheet (< 640px) ──
  if (mode === 'mobile_vaul_snap') {
    const peekBar = (
      <div className="vn-v2-portal flex shrink-0 items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-100">
        <button
          type="button"
          className="flex items-center gap-1.5 truncate font-medium"
          onClick={() => setMobileSnap(0.48)}
        >
          <span className="size-2 rounded-full bg-emerald-400" />
          <span>Văn phòng {viewMode === 'diorama' ? '3D' : '2D'} Live</span>
        </button>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-[11px] text-slate-200 hover:bg-slate-800 hover:text-white"
            onClick={() => setMobileSnap(0.48)}
          >
            Mở 50%
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-[11px] text-slate-200 hover:bg-slate-800 hover:text-white"
            onClick={() => setMobileSnap(0.92)}
          >
            <ChevronUp className="size-3" /> 90%
          </Button>
        </div>
      </div>
    );

    if (renderInlineForSsr) {
      return (
        <div
          className="relative flex h-full w-full flex-col overflow-hidden"
          data-spatial-host-mode="mobile_vaul_snap"
        >
          <div className="min-h-0 flex-1">{crmContent}</div>
          <div className="flex h-72 flex-col border-t bg-slate-950">{liveStageBlock}</div>
        </div>
      );
    }

    return (
      <div
        className="relative h-full w-full overflow-hidden"
        data-spatial-host-mode="mobile_vaul_snap"
      >
        {crmContent}
        <Drawer
          open
          modal={mobileSnap === 0.92}
          dismissible={false}
          snapPoints={[...MOBILE_SPATIAL_SNAP_POINTS]}
          activeSnapPoint={mobileSnap}
          setActiveSnapPoint={setMobileSnap}
        >
          <DrawerContent
            showOverlay={mobileSnap === 0.92}
            className="vn-v2-portal bottom-14 z-40 flex h-[86dvh] max-h-[86dvh] flex-col overflow-hidden border-slate-800 bg-slate-950 text-slate-100"
          >
            <DrawerHeader className="sr-only">
              <DrawerTitle>Không gian Văn phòng 2D/3D trên Điện thoại</DrawerTitle>
              <DrawerDescription>
                Kéo thanh nắm 3 nấc: 56px thu gọn, 48% chia đôi màn hình, 92% toàn màn hình.
              </DrawerDescription>
            </DrawerHeader>
            {mobileSnap === '56px' ? peekBar : liveStageBlock}
          </DrawerContent>
        </Drawer>
      </div>
    );
  }

  // ── If Popped Out to OS Always-on-Top Window (`Document Picture-in-Picture`) ──
  if (docPip.isPipOpen) {
    return (
      <div
        className="flex h-full w-full flex-col overflow-hidden"
        data-spatial-host-mode="os_document_pip"
      >
        <div className="min-h-0 flex-1 overflow-hidden">{crmContent}</div>
        <div className="vn-v2-portal flex h-9 shrink-0 items-center justify-between border-t bg-indigo-950 px-4 text-xs text-indigo-100">
          <span>
            Văn phòng {viewMode === 'diorama' ? '3D' : '2D'} đang mở ở cửa sổ nổi Always-on-Top cạnh
            Claude Desktop
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="h-6 px-2.5 text-xs"
              onClick={docPip.closeDocumentPip}
            >
              Gắn lại vào trang
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-6 px-2 text-xs text-indigo-200 hover:text-white"
              onClick={() => {
                docPip.closeDocumentPip();
                onCloseSpatial();
              }}
            >
              Đóng
            </Button>
          </div>
        </div>
        {/* Hidden anchor kept in React tree while live DOM element lives inside pipWindow */}
        <div className="hidden">{liveStageBlock}</div>
      </div>
    );
  }

  // ── If User Collapsed Spatial Dock to 36px Status Strip ──
  if (dockCollapsed) {
    return (
      <div
        className="flex h-full w-full flex-col overflow-hidden"
        data-spatial-host-mode={`${mode}_collapsed`}
      >
        <div className="min-h-0 flex-1 overflow-hidden">{crmContent}</div>
        <div className="vn-v2-portal flex h-9 shrink-0 items-center justify-between border-t border-slate-800 bg-slate-900 px-3 text-xs text-slate-200">
          <div className="flex items-center gap-2">
            <span className="inline-block size-2 rounded-full bg-emerald-400" />
            <span>
              Văn phòng {viewMode === 'diorama' ? '3D' : '2D'} đang thu gọn (0% che nội dung CRM)
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setDockCollapsed(false)}
              className="rounded bg-primary px-2.5 py-0.5 text-[11px] font-medium text-primary-foreground"
            >
              Mở lại khung chia
            </button>
            {docPip.supported ? (
              <button
                type="button"
                onClick={() => void docPip.openDocumentPip()}
                className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200"
              >
                Tách nổi OS
              </button>
            ) : null}
            <button
              type="button"
              onClick={onCloseSpatial}
              className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300"
            >
              Đóng
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── Mode B & C (+ Pure CRM): Stable Resizable Group so `crmContent` NEVER unmounts on CRM <-> Mini 2D/3D toggle ──
  const orientation =
    mode === 'split_vertical'
      ? 'vertical'
      : mode === 'crm_only' && effectiveWidth < 1024 && orientationOverride !== 'horizontal'
        ? 'vertical'
        : 'horizontal';

  return (
    <div className="h-full w-full overflow-hidden" data-spatial-host-mode={mode}>
      <Group orientation={orientation} className="h-full w-full">
        <Panel
          id="vn-crm-panel"
          defaultSize={mode === 'crm_only' ? '100%' : orientation === 'horizontal' ? '62%' : '60%'}
          minSize="35%"
          className="h-full min-h-0 min-w-0 overflow-hidden"
        >
          {crmContent}
        </Panel>

        {mode !== 'crm_only' ? (
          <>
            <Separator
              className={cn(
                'vn-v2-portal group relative flex shrink-0 items-center justify-center bg-border transition-colors hover:bg-primary/40 focus-visible:outline-none',
                orientation === 'horizontal' ? 'w-2 cursor-col-resize' : 'h-2 cursor-row-resize',
              )}
            >
              {orientation === 'horizontal' ? (
                <GripVertical className="size-3.5 text-muted-foreground group-hover:text-primary" />
              ) : (
                <GripHorizontal className="size-3.5 text-muted-foreground group-hover:text-primary" />
              )}
            </Separator>

            <Panel
              id="vn-spatial-panel"
              defaultSize={orientation === 'horizontal' ? '38%' : '40%'}
              minSize="22%"
              className="h-full min-h-0 min-w-0 overflow-hidden"
            >
              {liveStageBlock}
            </Panel>
          </>
        ) : null}
      </Group>
    </div>
  );
}

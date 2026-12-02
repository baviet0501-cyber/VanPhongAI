// typescript ~5.9 / src/portal-v2/components/org-chart/OrgChartCanvas.tsx / Adapted from paperclipai/paperclip (MIT)
import { Badge } from '@v2/components/ui/badge.js';
import { Button } from '@v2/components/ui/button.js';
import { Label } from '@v2/components/ui/label.js';
import { Switch } from '@v2/components/ui/switch.js';
import { cn } from '@v2/lib/utils.js';
import { Bot, Compass, Maximize2, Minus, Network, Plus, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type {
  OfficeTaskItem,
  RosterRoleItem,
  TrustRosterItem,
} from '../../../vn/vnOfficeDrawerHelpers.js';
import {
  buildOrgTreeFromRoster,
  DEFAULT_ORG_GEOMETRY,
  flattenLayout,
  layoutOrganization,
  routeReportingEdges,
} from './orgChartLayout.js';

export interface OrgChartCanvasProps {
  roster: readonly RosterRoleItem[];
  trustRoster: readonly TrustRosterItem[];
  tasks: readonly OfficeTaskItem[];
  defaultShowStandby?: boolean;
  busySlug?: string | null;
  onJumpToDesk?: (roleSlug: string, seatUid?: string) => void;
  onSelectRole?: (roleSlug: string) => void;
  onToggleRole?: (roleSlug: string, nextActive: boolean) => void;
}

export function OrgChartCanvas({
  roster,
  trustRoster,
  tasks,
  defaultShowStandby = false,
  busySlug = null,
  onJumpToDesk,
  onSelectRole,
  onToggleRole,
}: OrgChartCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [viewport, setViewport] = useState({ width: 1160, height: 680 });
  const [showStandby, setShowStandby] = useState(defaultShowStandby);
  const [userCamera, setUserCamera] = useState<{
    zoom: number;
    pan: { x: number; y: number };
  } | null>(null);
  const [dragging, setDragging] = useState<{ startX: number; startY: number } | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 100 && rect.height > 100) {
        setViewport({ width: Math.round(rect.width), height: Math.round(rect.height) });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const standbyCount = useMemo(
    () => roster.filter((r) => r.active === false).length,
    [roster],
  );

  const orgTree = useMemo(
    () => buildOrgTreeFromRoster(roster, trustRoster, tasks, showStandby),
    [roster, trustRoster, tasks, showStandby],
  );

  const layout = useMemo(
    () => layoutOrganization(orgTree, viewport, DEFAULT_ORG_GEOMETRY),
    [orgTree, viewport],
  );

  const allNodes = useMemo(() => flattenLayout(layout.roots), [layout.roots]);
  const edges = useMemo(
    () => routeReportingEdges(layout.roots, DEFAULT_ORG_GEOMETRY.rowGap),
    [layout.roots],
  );

  const computeCenteredCamera = useCallback(() => {
    const isPhoneWidth = viewport.width < 640;
    const fitZ = isPhoneWidth ? Math.max(layout.fitZoom, 0.72) : layout.fitZoom;
    const scaledW = layout.width * fitZ;
    const centeredX = isPhoneWidth
      ? Math.round((viewport.width - scaledW) / 2)
      : Math.max(12, Math.round((viewport.width - scaledW) / 2));
    return {
      zoom: fitZ,
      pan: { x: centeredX, y: 12 },
    };
  }, [layout.fitZoom, layout.width, viewport.width]);

  const activeCamera = userCamera ?? computeCenteredCamera();
  const zoom = activeCamera.zoom;
  const pan = activeCamera.pan;

  if (allNodes.length === 0) {
    return (
      <div className="flex min-h-80 flex-col items-center justify-center rounded-xl border border-dashed bg-card p-8 text-center">
        <Network className="mb-2 size-8 text-muted-foreground" />
        <p className="text-sm font-medium">Chưa có nhân sự AI nào được kích hoạt</p>
      </div>
    );
  }

  const canvasW = Math.max(layout.width, 960);
  const canvasH = Math.max(layout.height, 580);

  return (
    <div
      className="flex flex-col overflow-hidden rounded-xl border bg-muted/20 select-none"
      data-testid="v2-org-chart-canvas"
    >
      {/* Dedicated Non-Overlapping Top Bar (Mobile + Desktop Safe) */}
      <div className="flex items-center justify-between gap-2 border-b bg-card/95 px-3 py-1.5">
        {standbyCount > 0 ? (
          <div className="flex items-center gap-2">
            <Switch
              id="org-show-standby"
              checked={showStandby}
              onCheckedChange={(checked) => {
                setShowStandby(checked);
                setUserCamera(null);
              }}
            />
            <Label htmlFor="org-show-standby" className="cursor-pointer text-xs font-medium">
              <span className="sm:hidden">Dự bị ({standbyCount})</span>
              <span className="hidden sm:inline">Hiện cả vai dự bị ({standbyCount})</span>
            </Label>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">Kéo để di chuyển sơ đồ</span>
        )}

        <div className="flex items-center gap-0.5 rounded-lg border bg-background px-1 py-0.5">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7"
            title="Thu nhỏ"
            onClick={() =>
              setUserCamera({
                zoom: Math.max(0.35, Number((zoom - 0.08).toFixed(2))),
                pan,
              })
            }
          >
            <Minus className="size-3.5" />
          </Button>
          <span className="min-w-10 text-center text-xs font-medium tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7"
            title="Phóng to"
            onClick={() =>
              setUserCamera({
                zoom: Math.min(1.4, Number((zoom + 0.08).toFixed(2))),
                pan,
              })
            }
          >
            <Plus className="size-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7"
            title="Căn giữa & vừa khung"
            onClick={() => setUserCamera(null)}
          >
            <Maximize2 className="size-3.5" />
          </Button>
        </div>
      </div>

      <div
        ref={containerRef}
        className="relative min-h-120 w-full flex-1 touch-none overflow-hidden md:min-h-175"
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button, [role="switch"], label')) return;
          setDragging({ startX: e.clientX - pan.x, startY: e.clientY - pan.y });
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // ignore synthetic pointer events
          }
        }}
        onPointerMove={(e) => {
          if (!dragging) return;
          setUserCamera({
            zoom,
            pan: { x: e.clientX - dragging.startX, y: e.clientY - dragging.startY },
          });
        }}
        onPointerUp={(e) => {
          setDragging(null);
          try {
            e.currentTarget.releasePointerCapture(e.pointerId);
          } catch {
            // ignore
          }
        }}
        onPointerCancel={() => setDragging(null)}
      >

      <div
        className="origin-top-left transition-transform duration-75"
        style={{
          width: canvasW,
          height: canvasH,
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
        }}
      >
        <svg
          width={canvasW}
          height={canvasH}
          className="pointer-events-none absolute inset-0"
        >
          {edges.map((edge) => (
            <path
              key={`${edge.parent.id}->${edge.child.id}`}
              d={edge.path}
              fill="none"
              stroke="var(--border)"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
        </svg>

        {allNodes.map((node) => {
          const isExec = node.meta.tierType === 'executive';
          const isDept = node.meta.tierType === 'department';
          const isActive = node.meta.active !== false;
          const isBusy = busySlug === node.meta.slug;

          return (
            <div
              key={node.id}
              style={{
                left: node.x,
                top: node.y,
                width: node.width,
                minHeight: node.height,
              }}
              className={cn(
                'absolute flex flex-col justify-between rounded-xl border bg-card p-3 shadow-xs transition-shadow hover:shadow-md',
                isExec && 'border-primary/60 bg-primary/5 ring-1 ring-primary/20',
                isDept && 'border-border bg-secondary/45',
                !isActive && 'border-dashed bg-muted/30 opacity-80 hover:opacity-100',
              )}
            >
              {/* Top Section: Full Unclipped Title + Role Subtitle + Model Badge */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-start gap-1.5">
                    <Bot className="mt-0.5 size-3.5 shrink-0 text-primary" />
                    <span className="text-[13.5px] font-semibold leading-snug wrap-break-word text-foreground">
                      {node.name}
                    </span>
                  </div>
                  <p className="mt-1 pl-5 text-xs leading-snug wrap-break-word text-muted-foreground">
                    {node.role}
                  </p>
                </div>

                {node.meta.model ? (
                  <Badge variant="secondary" className="shrink-0 px-1.5 py-0 text-[10px] uppercase">
                    {node.meta.model}
                  </Badge>
                ) : null}
              </div>

              {/* Footer Section: Status + Desk/Enable Action (Single Clean Row) */}
              <div className="mt-2 flex items-center justify-between gap-1.5 border-t pt-2">
                <div className="flex items-center gap-1.5 text-xs">
                  {isActive && node.meta.trustLevel !== undefined ? (
                    <Badge variant="outline" className="shrink-0 gap-1 px-1.5 py-0 text-[11px]">
                      <ShieldCheck className="size-3 text-primary" />
                      Lv.{node.meta.trustLevel}
                    </Badge>
                  ) : null}

                  {!isActive ? (
                    <span className="whitespace-nowrap text-[11px] text-muted-foreground">
                      Dự bị
                    </span>
                  ) : (node.meta.activeTaskCount ?? 0) > 0 ? (
                    <Badge variant="default" className="shrink-0 whitespace-nowrap px-1.5 py-0 text-[11px]">
                      {node.meta.activeTaskCount} việc
                    </Badge>
                  ) : (
                    <span className="whitespace-nowrap text-[11px] text-muted-foreground">
                      Sẵn sàng
                    </span>
                  )}
                </div>

                {!isDept ? (
                  <div className="flex shrink-0 items-center gap-1">
                    {isActive ? (
                      <>
                        {onSelectRole ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-6 px-2 text-[11px]"
                            onClick={() => onSelectRole(node.meta.slug)}
                          >
                            Chi tiết
                          </Button>
                        ) : null}
                        {onJumpToDesk ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-6 shrink-0 gap-1 whitespace-nowrap px-2 text-[11px]"
                            onClick={() => onJumpToDesk(node.meta.slug, node.meta.seatUid)}
                          >
                            <Compass className="size-3" />
                            Bàn 2D/3D
                          </Button>
                        ) : null}
                      </>
                    ) : onToggleRole ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isBusy}
                        className="h-6 shrink-0 gap-1 whitespace-nowrap border-primary/40 px-2 text-[11px] text-primary"
                        onClick={() => onToggleRole(node.meta.slug, true)}
                      >
                        <Plus className="size-3" />
                        Bật vai
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>
          );
        })}
        </div>
      </div>
    </div>
  );
}

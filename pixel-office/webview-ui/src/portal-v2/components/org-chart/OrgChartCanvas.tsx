// typescript ~5.9 / src/portal-v2/components/org-chart/OrgChartCanvas.tsx / Adapted from paperclipai/paperclip (MIT)
import { Badge } from '@v2/components/ui/badge.js';
import { Button } from '@v2/components/ui/button.js';
import { cn } from '@v2/lib/utils.js';
import { Bot, Compass, Maximize2, Minus, Network, Plus, ShieldCheck } from 'lucide-react';
import { useMemo, useState } from 'react';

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
  onJumpToDesk?: (roleSlug: string, seatUid?: string) => void;
  onSelectRole?: (roleSlug: string) => void;
}

export function OrgChartCanvas({
  roster,
  trustRoster,
  tasks,
  onJumpToDesk,
  onSelectRole,
}: OrgChartCanvasProps) {
  const [zoom, setZoom] = useState(0.88);
  const [pan, setPan] = useState({ x: 16, y: 12 });
  const [dragging, setDragging] = useState<{ startX: number; startY: number } | null>(null);

  const orgTree = useMemo(
    () => buildOrgTreeFromRoster(roster, trustRoster, tasks),
    [roster, trustRoster, tasks],
  );

  const layout = useMemo(
    () => layoutOrganization(orgTree, { width: 1320, height: 760 }, DEFAULT_ORG_GEOMETRY),
    [orgTree],
  );

  const allNodes = useMemo(() => flattenLayout(layout.roots), [layout.roots]);
  const edges = useMemo(
    () => routeReportingEdges(layout.roots, DEFAULT_ORG_GEOMETRY.gap),
    [layout.roots],
  );

  if (allNodes.length === 0) {
    return (
      <div className="flex min-h-80 flex-col items-center justify-center rounded-xl border border-dashed bg-card p-8 text-center">
        <Network className="mb-2 size-8 text-muted-foreground" />
        <p className="text-sm font-medium">Chưa có nhân sự AI nào được kích hoạt</p>
      </div>
    );
  }

  return (
    <div
      className="relative min-h-135 w-full overflow-hidden rounded-xl border bg-muted/25 select-none"
      data-testid="v2-org-chart-canvas"
      onMouseDown={(e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        setDragging({ startX: e.clientX - pan.x, startY: e.clientY - pan.y });
      }}
      onMouseMove={(e) => {
        if (!dragging) return;
        setPan({ x: e.clientX - dragging.startX, y: e.clientY - dragging.startY });
      }}
      onMouseUp={() => setDragging(null)}
      onMouseLeave={() => setDragging(null)}
    >
      {/* Floating Zoom & Camera Toolbar */}
      <div className="absolute top-3 right-3 z-10 flex items-center gap-1 rounded-lg border bg-card/95 p-1 shadow-sm backdrop-blur">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-7"
          title="Thu nhỏ"
          onClick={() => setZoom((z) => Math.max(0.45, Number((z - 0.1).toFixed(2))))}
        >
          <Minus className="size-3.5" />
        </Button>
        <span className="min-w-12 text-center text-xs font-medium tabular-nums">
          {Math.round(zoom * 100)}%
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-7"
          title="Phóng to"
          onClick={() => setZoom((z) => Math.min(1.4, Number((z + 0.1).toFixed(2))))}
        >
          <Plus className="size-3.5" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-7"
          title="Căn giữa sơ đồ"
          onClick={() => {
            setZoom(0.88);
            setPan({ x: 16, y: 12 });
          }}
        >
          <Maximize2 className="size-3.5" />
        </Button>
      </div>

      <div
        className="origin-top-left transition-transform duration-75"
        style={{
          width: Math.max(layout.width, 960),
          height: Math.max(layout.height, 560),
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
        }}
      >
        <svg
          width={Math.max(layout.width, 960)}
          height={Math.max(layout.height, 560)}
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
                isDept && 'border-border bg-secondary/40',
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Bot className="size-3.5 shrink-0 text-primary" />
                    <span className="truncate text-sm font-semibold text-foreground">
                      {node.name}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">{node.role}</p>
                </div>
                {node.meta.model ? (
                  <Badge variant="secondary" className="shrink-0 text-[11px] uppercase">
                    {node.meta.model}
                  </Badge>
                ) : null}
              </div>

              <div className="mt-2 flex items-center justify-between gap-1.5 border-t pt-2">
                <div className="flex items-center gap-1.5 text-xs">
                  {node.meta.trustLevel !== undefined ? (
                    <Badge variant="outline" className="gap-1 px-1.5 py-0 text-[11px]">
                      <ShieldCheck className="size-3 text-primary" />
                      Lv.{node.meta.trustLevel}
                    </Badge>
                  ) : null}
                  {(node.meta.activeTaskCount ?? 0) > 0 ? (
                    <Badge variant="default" className="px-1.5 py-0 text-[11px]">
                      {node.meta.activeTaskCount} việc
                    </Badge>
                  ) : (
                    <span className="text-[11px] text-muted-foreground">Sẵn sàng</span>
                  )}
                </div>

                {!isDept ? (
                  <div className="flex items-center gap-1">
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
                        className="h-6 gap-1 px-2 text-[11px]"
                        onClick={() => onJumpToDesk(node.meta.slug, node.meta.seatUid)}
                      >
                        <Compass className="size-3" />
                        Bàn 2D/3D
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
  );
}

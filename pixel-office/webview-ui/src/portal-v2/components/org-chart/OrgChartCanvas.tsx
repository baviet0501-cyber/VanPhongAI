/* eslint-disable react-refresh/only-export-components */
// typescript ~5.9 / src/portal-v2/components/org-chart/OrgChartCanvas.tsx / Option A 3-Tier OrgChart (CEO -> Dept Head -> Specialist + WIP Guard)
import { Badge } from '@v2/components/ui/badge.js';
import { Button } from '@v2/components/ui/button.js';
import { Label } from '@v2/components/ui/label.js';
import { Switch } from '@v2/components/ui/switch.js';
import { cn } from '@v2/lib/utils.js';
import {
  AlertTriangle,
  Bot,
  Compass,
  Crown,
  FolderKanban,
  ListTree,
  Map as MapIcon,
  Maximize2,
  Minus,
  Network,
  Play,
  Plus,
  ShieldCheck,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type {
  OfficeTaskItem,
  RosterRoleItem,
  TrustRosterItem,
} from '../../../vn/vnOfficeDrawerHelpers.js';
import {
  buildOrgConnectorGraph,
  buildOrgTaskFlowOverlays,
  buildOrgTreeFromRoster,
  DEFAULT_ORG_GEOMETRY,
  flattenLayout,
  layoutOrganization,
  type OrgFlowState,
} from './orgChartLayout.js';
import { OrgOutlineTree } from './OrgOutlineTree.js';

function resolveFlowColorVar(state: OrgFlowState | undefined): string | null {
  if (state === 'dispatch') return 'var(--org-flow-dispatch)';
  if (state === 'blocked') return 'var(--org-flow-blocked)';
  if (state === 'working') return 'var(--org-flow-working)';
  return null;
}

export type OrgChartDisplayMode = 'outline' | 'canvas';

export function resolveDefaultOrgChartViewMode(
  containerWidth: number,
  manualMode: OrgChartDisplayMode | null,
): OrgChartDisplayMode {
  if (manualMode) return manualMode;
  return containerWidth < 720 ? 'outline' : 'canvas';
}

export function computePinchZoom(
  initialZoom: number,
  initialDistance: number,
  currentDistance: number,
): number {
  if (initialDistance <= 0 || currentDistance <= 0) return initialZoom;
  const raw = initialZoom * (currentDistance / initialDistance);
  return Math.max(0.35, Math.min(1.4, Number(raw.toFixed(2))));
}

export interface OrgChartCanvasProps {
  roster: readonly RosterRoleItem[];
  trustRoster: readonly TrustRosterItem[];
  tasks: readonly OfficeTaskItem[];
  defaultShowStandby?: boolean;
  busySlug?: string | null;
  forceViewMode?: OrgChartDisplayMode;
  dispatchedSlugs?: ReadonlySet<string> | null;
  dispatchPulseSeq?: number;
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
  forceViewMode,
  dispatchedSlugs = null,
  dispatchPulseSeq = 0,
  onJumpToDesk,
  onSelectRole,
  onToggleRole,
}: OrgChartCanvasProps) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? Math.max(320, window.innerWidth - 64) : 1160,
    height: typeof window !== 'undefined' ? Math.max(380, window.innerHeight - 190) : 560,
  }));
  const [manualMode, setManualMode] = useState<OrgChartDisplayMode | null>(null);
  const [showStandby, setShowStandby] = useState(defaultShowStandby);
  const [showMiniMap, setShowMiniMap] = useState(true);
  const [userCamera, setUserCamera] = useState<{
    zoom: number;
    pan: { x: number; y: number };
  } | null>(null);
  const [dragging, setDragging] = useState<{ startX: number; startY: number } | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [localBurstSlugs, setLocalBurstSlugs] = useState<ReadonlySet<string> | null>(null);
  const [localBurstSeq, setLocalBurstSeq] = useState(0);
  const burstTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (ev: MediaQueryListEvent) => setPrefersReducedMotion(ev.matches);
    mq.addEventListener?.('change', onChange);
    return () => {
      mq.removeEventListener?.('change', onChange);
      if (burstTimerRef.current) clearTimeout(burstTimerRef.current);
    };
  }, []);

  const triggerReplayBurst = useCallback(() => {
    const slugs = new Set<string>();
    for (const t of tasks) {
      if (t.status === 'done' || t.status === 'cancelled') continue;
      const s = (t.assignee_slug ?? '').trim().toLowerCase();
      if (s && s !== 'ceo' && s !== 'chief-of-staff') {
        slugs.add(s);
      }
    }
    if (slugs.size === 0) return;
    if (burstTimerRef.current) clearTimeout(burstTimerRef.current);
    setLocalBurstSlugs(slugs);
    setLocalBurstSeq((n) => n + 1);
    burstTimerRef.current = setTimeout(() => {
      setLocalBurstSlugs(null);
    }, 4500);
  }, [tasks]);

  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{ dist: number; zoom: number } | null>(null);

  useEffect(() => {
    const outerEl = outerRef.current;
    if (!outerEl || typeof ResizeObserver === 'undefined') return;
    const updateSize = () => {
      const outerRect = outerEl.getBoundingClientRect();
      const stageRect = containerRef.current?.getBoundingClientRect();
      if (outerRect.width > 100) {
        setViewport((prev) => ({
          width: Math.round(outerRect.width),
          height:
            stageRect && stageRect.height > 160
              ? Math.round(stageRect.height)
              : outerRect.height > 200
                ? Math.round(outerRect.height - 46)
                : prev.height,
        }));
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(outerEl);
    if (containerRef.current) {
      ro.observe(containerRef.current);
    }
    return () => ro.disconnect();
  }, []);

  const displayMode = forceViewMode ?? resolveDefaultOrgChartViewMode(viewport.width, manualMode);

  const standbyCount = useMemo(() => roster.filter((r) => r.active === false).length, [roster]);

  const orgTree = useMemo(
    () => buildOrgTreeFromRoster(roster, trustRoster, tasks, showStandby),
    [roster, trustRoster, tasks, showStandby],
  );

  const layout = useMemo(
    () => layoutOrganization(orgTree, viewport, DEFAULT_ORG_GEOMETRY),
    [orgTree, viewport],
  );

  const allNodes = useMemo(() => flattenLayout(layout.roots), [layout.roots]);
  const connectorGraph = useMemo(
    () => buildOrgConnectorGraph(layout.roots, DEFAULT_ORG_GEOMETRY.rowGap),
    [layout.roots],
  );

  const effectiveDispatchedSlugs = useMemo(() => {
    if (!dispatchedSlugs && !localBurstSlugs) return null;
    const merged = new Set<string>();
    if (dispatchedSlugs) {
      for (const s of dispatchedSlugs) merged.add(s);
    }
    if (localBurstSlugs) {
      for (const s of localBurstSlugs) merged.add(s);
    }
    return merged.size > 0 ? merged : null;
  }, [dispatchedSlugs, localBurstSlugs]);

  const taskFlow = useMemo(
    () => buildOrgTaskFlowOverlays(layout.roots, connectorGraph, tasks, effectiveDispatchedSlugs),
    [connectorGraph, effectiveDispatchedSlugs, layout.roots, tasks],
  );

  const hasAnyActiveTask = useMemo(
    () =>
      tasks.some(
        (t) =>
          t.status !== 'done' &&
          t.status !== 'cancelled' &&
          Boolean(t.assignee_slug) &&
          t.assignee_slug.toLowerCase() !== 'ceo',
      ),
    [tasks],
  );

  const burstKey = `${dispatchPulseSeq}-${localBurstSeq}`;

  const parentIdByChildId = useMemo(() => {
    const map = new Map<string, string>();
    for (const n of allNodes) {
      for (const c of n.children) {
        map.set(c.id, n.id);
      }
    }
    return map;
  }, [allNodes]);

  const activeLineage = useMemo(() => {
    const ancestorOverlayPaths: string[] = [];
    const highlightedPortIds = new Set<string>();
    if (!hoveredNodeId) {
      return { ancestorOverlayPaths, highlightedPortIds };
    }

    // 1. Walk UP from hovered node to CEO: light up exact single-branch lineage + ports
    let cur: string | undefined = hoveredNodeId;
    while (cur) {
      const edgeD = connectorGraph.edgePathByChildId[cur];
      const pId = parentIdByChildId.get(cur);
      if (edgeD && pId) {
        ancestorOverlayPaths.push(edgeD);
        highlightedPortIds.add(`in:${cur}`);
        highlightedPortIds.add(`out:${pId}`);
        highlightedPortIds.add(`junc:${pId}:r0`);
      }
      cur = pId;
    }

    // 2. Light up hovered node's own output + direct children's input ports
    highlightedPortIds.add(`out:${hoveredNodeId}`);
    for (const p of connectorGraph.ports) {
      if (p.kind === 'junction' && p.nodeId === hoveredNodeId) {
        highlightedPortIds.add(p.id);
      }
      if (p.kind === 'input' && parentIdByChildId.get(p.nodeId) === hoveredNodeId) {
        highlightedPortIds.add(p.id);
      }
    }

    return { ancestorOverlayPaths, highlightedPortIds };
  }, [connectorGraph, hoveredNodeId, parentIdByChildId]);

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
        <Network className="mb-2 size-8 text-muted-foreground" aria-hidden="true" />
        <p className="text-sm font-medium">Chưa có nhân sự AI nào được kích hoạt</p>
      </div>
    );
  }

  const canvasW = Math.max(layout.width, 960);
  const canvasH = Math.max(layout.height, 560);
  const miniMapScale = 148 / canvasW;
  const miniMapW = 148;
  const miniMapH = Math.max(68, Math.round(canvasH * miniMapScale));

  return (
    <div
      ref={outerRef}
      className="flex flex-col overflow-hidden rounded-xl border bg-muted/20 select-none"
      data-testid="v2-org-chart-canvas"
    >
      {/* Unified Single-Row Top Bar: Mode Switcher + Standby Toggle + Flow Legend + Zoom/MiniMap */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-card/95 px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="group"
            aria-label="Chế độ xem cây tổ chức"
            className="inline-flex items-center rounded-lg border bg-muted/50 p-0.5"
          >
            <Button
              type="button"
              variant={displayMode === 'outline' ? 'default' : 'ghost'}
              size="sm"
              className="h-7 gap-1 px-2 text-xs"
              onClick={() => setManualMode('outline')}
            >
              <ListTree className="size-3.5" aria-hidden="true" />
              <span>Danh sách gọn</span>
            </Button>
            <Button
              type="button"
              variant={displayMode === 'canvas' ? 'default' : 'ghost'}
              size="sm"
              className="h-7 gap-1 px-2 text-xs"
              onClick={() => setManualMode('canvas')}
            >
              <Network className="size-3.5" aria-hidden="true" />
              <span>Sơ đồ 2D</span>
            </Button>
          </div>

          {standbyCount > 0 ? (
            <div className="flex items-center gap-1.5">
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
          ) : null}

          {displayMode === 'canvas' &&
          (taskFlow.activeAgentCount > 0 || taskFlow.blockedAgentCount > 0) ? (
            <div
              className="hidden items-center gap-2 rounded-md border bg-muted/40 px-2 py-0.5 text-[11px] md:inline-flex"
              data-testid="org-task-flow-legend"
            >
              {taskFlow.activeAgentCount > 0 ? (
                <span className="inline-flex items-center gap-1.5 text-foreground">
                  <span
                    className="size-2 rounded-full"
                    style={{ backgroundColor: 'var(--org-flow-working)' }}
                    aria-hidden="true"
                  />
                  Đang nhận việc ({taskFlow.activeAgentCount})
                </span>
              ) : null}
              {taskFlow.blockedAgentCount > 0 ? (
                <span className="inline-flex items-center gap-1.5 text-foreground">
                  <span
                    className="size-2 rounded-full"
                    style={{ backgroundColor: 'var(--org-flow-blocked)' }}
                    aria-hidden="true"
                  />
                  Chờ duyệt ({taskFlow.blockedAgentCount})
                </span>
              ) : null}
            </div>
          ) : null}
        </div>

        {displayMode === 'canvas' ? (
          <div className="flex items-center gap-1.5">
            {hasAnyActiveTask ? (
              <Button
                type="button"
                variant={effectiveDispatchedSlugs ? 'default' : 'outline'}
                size="sm"
                className="h-7 gap-1 px-2.5 text-xs"
                data-testid="org-replay-task-flow-btn"
                title="Mô phỏng lại đường truyền giao việc từ 01. CEO xuống các Trưởng phòng & Chuyên viên đang nhận nhiệm vụ"
                onClick={triggerReplayBurst}
              >
                <Play className="size-3 fill-current" aria-hidden="true" />
                <span className="hidden sm:inline">
                  {effectiveDispatchedSlugs ? 'Đang truyền việc...' : 'Phát luồng việc'}
                </span>
              </Button>
            ) : null}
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
                <Minus className="size-3.5" aria-hidden="true" />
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
                <Plus className="size-3.5" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7"
                title="Căn giữa & vừa khung"
                onClick={() => setUserCamera(null)}
              >
                <Maximize2 className="size-3.5" aria-hidden="true" />
              </Button>
            </div>

            <Button
              type="button"
              variant={showMiniMap ? 'secondary' : 'outline'}
              size="icon"
              className="hidden size-7 sm:inline-flex"
              title="Ẩn / Hiện bản đồ thu nhỏ MiniMap"
              onClick={() => setShowMiniMap((prev) => !prev)}
            >
              <MapIcon className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        ) : null}
      </div>

      {displayMode === 'outline' ? (
        <OrgOutlineTree
          roster={roster}
          trustRoster={trustRoster}
          tasks={tasks}
          showStandby={showStandby}
          busySlug={busySlug}
          onJumpToDesk={onJumpToDesk}
          onSelectRole={onSelectRole}
          onToggleRole={onToggleRole}
        />
      ) : (
        <div
          ref={containerRef}
          className="relative h-[calc(100dvh-12.75rem)] min-h-88 w-full touch-none overflow-hidden"
          onDoubleClick={() => setUserCamera(null)}
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest('button, [role="switch"], label')) return;
            activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (activePointersRef.current.size === 2) {
              const pts = [...activePointersRef.current.values()];
              const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
              pinchStartRef.current = { dist, zoom };
              setDragging(null);
            } else {
              setDragging({ startX: e.clientX - pan.x, startY: e.clientY - pan.y });
            }
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // ignore synthetic pointer events
            }
          }}
          onPointerMove={(e) => {
            if (activePointersRef.current.has(e.pointerId)) {
              activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            }
            if (activePointersRef.current.size === 2 && pinchStartRef.current) {
              const pts = [...activePointersRef.current.values()];
              const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
              const nextZ = computePinchZoom(
                pinchStartRef.current.zoom,
                pinchStartRef.current.dist,
                dist,
              );
              setUserCamera({ zoom: nextZ, pan });
              return;
            }
            if (!dragging) return;
            setUserCamera({
              zoom,
              pan: { x: e.clientX - dragging.startX, y: e.clientY - dragging.startY },
            });
          }}
          onPointerUp={(e) => {
            activePointersRef.current.delete(e.pointerId);
            if (activePointersRef.current.size < 2) {
              pinchStartRef.current = null;
            }
            setDragging(null);
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {
              // ignore
            }
          }}
          onPointerCancel={(e) => {
            activePointersRef.current.delete(e.pointerId);
            pinchStartRef.current = null;
            setDragging(null);
          }}
        >
          <div
            className="origin-top-left transition-transform duration-75"
            style={{
              width: canvasW,
              height: canvasH,
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            }}
          >
            {/* 1. Deduplicated Bus-Bar Orthogonal Connectors + Event-Driven Task Flow (z-0 behind opaque cards) */}
            <svg
              width={canvasW}
              height={canvasH}
              className="pointer-events-none absolute inset-0 z-0"
            >
              {connectorGraph.segments.map((seg) => {
                const isDirectSubBus = hoveredNodeId !== null && seg.parentId === hoveredNodeId;
                return (
                  <path
                    key={seg.id}
                    d={seg.d}
                    fill="none"
                    stroke={isDirectSubBus ? 'var(--org-line-active)' : 'var(--org-line)'}
                    strokeWidth={isDirectSubBus ? 2.5 : 2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="transition-colors duration-150"
                  />
                );
              })}

              {/* Event-Driven Task Flow Overlays: Dispatch Burst / Active Working / Blocked */}
              {taskFlow.edges.map((edge) => {
                const flowColor = resolveFlowColorVar(edge.state) ?? 'var(--org-flow-working)';
                if (edge.state === 'blocked') {
                  return (
                    <path
                      key={`flow-blocked-${edge.childId}`}
                      data-testid={`org-flow-edge-${edge.childId}`}
                      data-flow-state="blocked"
                      d={edge.d}
                      fill="none"
                      stroke={flowColor}
                      strokeWidth={2.4}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  );
                }

                if (edge.state === 'dispatch') {
                  const hopDelay = edge.hopIndex === 0 ? '0s' : '0.78s';
                  return (
                    <g
                      key={`flow-dispatch-${burstKey}-${edge.childId}`}
                      data-testid={`org-flow-edge-${edge.childId}`}
                      data-flow-state="dispatch"
                    >
                      <path
                        d={edge.d}
                        fill="none"
                        stroke={flowColor}
                        strokeOpacity={0.35}
                        strokeWidth={2.6}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <path
                        d={edge.d}
                        fill="none"
                        stroke={flowColor}
                        strokeWidth={2.4}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="vn-org-flow-dispatch"
                      />
                      {!prefersReducedMotion ? (
                        <>
                          <circle r={6.5} fill={flowColor} fillOpacity={0.24}>
                            <animateMotion
                              dur="1.15s"
                              begin={hopDelay}
                              repeatCount="3"
                              path={edge.d}
                            />
                          </circle>
                          <circle r={3.6} fill={flowColor}>
                            <animateMotion
                              dur="1.15s"
                              begin={hopDelay}
                              repeatCount="3"
                              path={edge.d}
                            />
                          </circle>
                        </>
                      ) : null}
                    </g>
                  );
                }

                // Steady `working` state (`in_progress` / `working` / `review`)
                const hopDelay = edge.hopIndex === 0 ? '0s' : '1.05s';
                return (
                  <g
                    key={`flow-working-${edge.childId}`}
                    data-testid={`org-flow-edge-${edge.childId}`}
                    data-flow-state="working"
                  >
                    <path
                      d={edge.d}
                      fill="none"
                      stroke={flowColor}
                      strokeOpacity={0.28}
                      strokeWidth={2.2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d={edge.d}
                      fill="none"
                      stroke={flowColor}
                      strokeWidth={2.15}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="vn-org-flow-working"
                    />
                    {!prefersReducedMotion ? (
                      <circle r={3} fill={flowColor}>
                        <animateMotion
                          dur="2.8s"
                          begin={hopDelay}
                          repeatCount="indefinite"
                          path={edge.d}
                        />
                      </circle>
                    ) : null}
                  </g>
                );
              })}

              {activeLineage.ancestorOverlayPaths.map((d, idx) => (
                <path
                  key={`active-lineage-${idx}`}
                  d={d}
                  fill="none"
                  stroke="var(--org-line-active)"
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}

              {connectorGraph.ports
                .filter((p) => p.kind === 'junction')
                .map((port) => {
                  const isHighlighted = activeLineage.highlightedPortIds.has(port.id);
                  const flowColor = resolveFlowColorVar(taskFlow.portStates[port.id]);
                  return (
                    <circle
                      key={port.id}
                      cx={port.x}
                      cy={port.y}
                      r={3}
                      fill={
                        isHighlighted ? 'var(--org-line-active)' : (flowColor ?? 'var(--org-line)')
                      }
                    />
                  );
                })}
            </svg>

            {allNodes.map((node) => {
              const isExec = node.meta.tierType === 'executive';
              const isDeptHead = node.meta.tierType === 'department_head';
              const isActingDept = node.meta.tierType === 'acting_department';
              const isActive = node.meta.active !== false;
              const isHovered = hoveredNodeId === node.id;
              const nodeFlowState = taskFlow.nodeStates[node.id];
              const isBusy =
                busySlug === node.meta.slug ||
                (Boolean(node.meta.standbyHeadSlug) && busySlug === node.meta.standbyHeadSlug);
              const directCount = node.meta.activeTaskCount ?? 0;
              const queuedCount = node.meta.queuedTaskCount ?? 0;
              const subCount = node.meta.subordinateTaskCount ?? 0;

              return (
                <div
                  key={node.id}
                  data-testid={`org-node-${node.id}`}
                  data-flow-state={nodeFlowState ?? 'idle'}
                  onMouseEnter={() => setHoveredNodeId(node.id)}
                  onMouseLeave={() => setHoveredNodeId((prev) => (prev === node.id ? null : prev))}
                  style={{
                    left: node.x,
                    top: node.y,
                    width: node.width,
                    height: node.height,
                    backgroundColor: isExec
                      ? 'var(--org-card-exec)'
                      : isDeptHead
                        ? 'var(--org-card-head)'
                        : isActingDept
                          ? 'var(--org-card-acting)'
                          : 'var(--card)',
                  }}
                  className={cn(
                    'absolute z-10 flex flex-col justify-between overflow-hidden rounded-xl border p-3 shadow-sm transition-all duration-150',
                    isExec && 'border-primary/65 ring-1 ring-primary/25',
                    isDeptHead && 'border-primary/40',
                    isActingDept && 'border-amber-500/45',
                    nodeFlowState === 'working' && 'border-emerald-500/50',
                    nodeFlowState === 'blocked' && 'border-amber-500/65',
                    nodeFlowState === 'dispatch' && 'vn-org-card-dispatched border-sky-400/80',
                    isHovered && 'border-primary shadow-md',
                    !isActive && 'border-dashed opacity-85 hover:opacity-100',
                  )}
                >
                  <div className="space-y-1.5">
                    {/* Department Ribbon on Tier-2 Cards (Option A: Department + Head Unified!) */}
                    {(isDeptHead || isActingDept || isExec) && (
                      <div className="flex items-center justify-between gap-1.5">
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold tracking-wide uppercase',
                            isExec
                              ? 'bg-primary/15 text-primary'
                              : isActingDept
                                ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                                : 'bg-primary/12 text-primary',
                          )}
                        >
                          {isExec ? (
                            <Crown className="size-2.5 shrink-0" aria-hidden="true" />
                          ) : (
                            <FolderKanban className="size-2.5 shrink-0" aria-hidden="true" />
                          )}
                          <span>{node.meta.departmentName}</span>
                        </span>

                        {node.meta.model ? (
                          <Badge
                            variant="secondary"
                            className="shrink-0 px-1.5 py-0 text-[10px] uppercase"
                          >
                            {node.meta.model}
                          </Badge>
                        ) : null}
                      </div>
                    )}

                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start gap-1.5">
                          <Bot
                            className="mt-0.5 size-3.5 shrink-0 text-primary"
                            aria-hidden="true"
                          />
                          <span className="text-[13.5px] font-semibold leading-snug wrap-break-word text-foreground">
                            {node.name}
                          </span>
                        </div>
                        <p className="mt-0.5 pl-5 text-[11.5px] leading-snug wrap-break-word text-muted-foreground">
                          {node.role}
                        </p>
                      </div>

                      {!isDeptHead && !isActingDept && !isExec && node.meta.model ? (
                        <Badge
                          variant="secondary"
                          className="shrink-0 px-1.5 py-0 text-[10px] uppercase"
                        >
                          {node.meta.model}
                        </Badge>
                      ) : null}
                    </div>
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-1.5 border-t pt-2">
                    <div className="flex min-w-0 items-center gap-1 text-xs">
                      {isActive && !isActingDept && node.meta.trustLevel !== undefined ? (
                        <Badge variant="outline" className="shrink-0 gap-1 px-1.5 py-0 text-[11px]">
                          <ShieldCheck className="size-3 text-primary" aria-hidden="true" />
                          Lv.{node.meta.trustLevel}
                        </Badge>
                      ) : null}

                      {!isActive ? (
                        <span className="whitespace-nowrap text-[11px] text-muted-foreground">
                          Dự bị
                        </span>
                      ) : node.meta.wipOverloaded ? (
                        <Badge
                          variant="destructive"
                          className="shrink-0 gap-1 whitespace-nowrap px-1.5 py-0 text-[10.5px]"
                        >
                          <AlertTriangle className="size-2.5" aria-hidden="true" />
                          Quá tải ({directCount} việc)
                        </Badge>
                      ) : directCount > 0 ? (
                        <Badge
                          variant="default"
                          className="shrink-0 whitespace-nowrap px-1.5 py-0 text-[11px]"
                        >
                          {directCount} việc
                        </Badge>
                      ) : queuedCount > 0 ? (
                        <Badge
                          variant="secondary"
                          className="shrink-0 whitespace-nowrap px-1.5 py-0 text-[10.5px]"
                        >
                          Chờ lượt ({queuedCount})
                        </Badge>
                      ) : subCount > 0 ? (
                        <Badge
                          variant="secondary"
                          className="shrink-0 whitespace-nowrap px-1.5 py-0 text-[10.5px]"
                        >
                          Giám sát {subCount} việc
                        </Badge>
                      ) : (
                        <span className="whitespace-nowrap text-[11px] text-muted-foreground">
                          Sẵn sàng
                        </span>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      {isActingDept ? (
                        node.meta.standbyHeadSlug && onToggleRole ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isBusy}
                            title={
                              node.meta.standbyHeadName
                                ? `Bật ${node.meta.standbyHeadName} làm Trưởng phòng`
                                : 'Bật Trưởng phòng chuyên trách'
                            }
                            className="h-6 shrink-0 gap-1 whitespace-nowrap border-amber-500/50 bg-background/80 px-2 text-[11px] text-amber-800 hover:bg-amber-500/15 dark:text-amber-300"
                            onClick={() => onToggleRole(node.meta.standbyHeadSlug!, true)}
                          >
                            <Plus className="size-3" aria-hidden="true" />
                            Bật Trưởng phòng
                          </Button>
                        ) : null
                      ) : isActive ? (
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
                              <Compass className="size-3" aria-hidden="true" />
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
                          <Plus className="size-3" aria-hidden="true" />
                          Bật vai
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}

            {/* 3. Crisp Connection Port Handles (z-20 anchored cleanly on exact top/bottom card borders) */}
            <svg
              width={canvasW}
              height={canvasH}
              className="pointer-events-none absolute inset-0 z-20"
            >
              {connectorGraph.ports
                .filter((p) => p.kind !== 'junction')
                .map((port) => {
                  const isHighlighted = activeLineage.highlightedPortIds.has(port.id);
                  const flowColor = resolveFlowColorVar(taskFlow.portStates[port.id]);
                  const strokeColor = isHighlighted
                    ? 'var(--org-line-active)'
                    : (flowColor ?? 'var(--org-line)');
                  if (port.kind === 'output') {
                    return (
                      <circle
                        key={port.id}
                        cx={port.x}
                        cy={port.y}
                        r={4.2}
                        fill="var(--card)"
                        stroke={strokeColor}
                        strokeWidth={2}
                      />
                    );
                  }
                  return (
                    <circle
                      key={port.id}
                      cx={port.x}
                      cy={port.y}
                      r={3.4}
                      fill="var(--card)"
                      stroke={strokeColor}
                      strokeWidth={2}
                    />
                  );
                })}
            </svg>
          </div>

          {showMiniMap ? (
            <div
              data-testid="org-chart-minimap"
              className="pointer-events-none absolute right-2.5 bottom-2.5 hidden overflow-hidden rounded-lg border bg-card/90 p-1 shadow-md backdrop-blur sm:block"
              style={{ width: miniMapW + 8, height: miniMapH + 8 }}
            >
              <svg width={miniMapW} height={miniMapH} className="block">
                {allNodes.map((n) => (
                  <rect
                    key={n.id}
                    x={Math.round(n.x * miniMapScale)}
                    y={Math.round(n.y * miniMapScale)}
                    width={Math.max(4, Math.round(n.width * miniMapScale))}
                    height={Math.max(3, Math.round(n.height * miniMapScale))}
                    rx={1.5}
                    fill={
                      n.meta.tierType === 'executive'
                        ? 'var(--primary)'
                        : n.meta.tierType === 'department_head'
                          ? 'var(--chart-2)'
                          : n.meta.tierType === 'acting_department'
                            ? 'var(--chart-3)'
                            : 'var(--chart-1)'
                    }
                    opacity={n.meta.active === false ? 0.35 : 0.8}
                  />
                ))}
                <rect
                  x={Math.max(0, Math.round((-pan.x / zoom) * miniMapScale))}
                  y={Math.max(0, Math.round((-pan.y / zoom) * miniMapScale))}
                  width={Math.min(miniMapW, Math.round((viewport.width / zoom) * miniMapScale))}
                  height={Math.min(miniMapH, Math.round((viewport.height / zoom) * miniMapScale))}
                  fill="none"
                  stroke="var(--primary)"
                  strokeWidth={1.5}
                  rx={2}
                />
              </svg>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

import { Fragment, useEffect, useRef, useState } from 'react';

import { Button } from '../../components/ui/Button.js';
import { PixelIcon } from '../../components/ui/PixelIcon.js';
import type { DioramaMoodId } from '../../constants.js';
import {
  BUBBLE_FADE_DURATION_SEC,
  BUBBLE_SITTING_OFFSET_PX,
  BUBBLE_VERTICAL_OFFSET_PX,
  CHARACTER_SITTING_OFFSET_PX,
  CHOREO_3D_BUBBLE_SHADOW,
  CHOREO_3D_BUBBLE_TEXT_COLOR,
  COMPACT_2D_IDLE_DOT_FALLBACK,
  OVERLAY_BUBBLE_Z_INDEX,
  OVERLAY_LABEL_SELECTED_Z_INDEX,
  OVERLAY_LABEL_Z_INDEX,
  TEAM_LEAD_COLOR,
  TEAM_ROLE_COLOR,
  TOOL_OVERLAY_GAP_PX,
  TOOL_OVERLAY_VERTICAL_OFFSET,
  VN_BADGE_COLORS,
} from '../../constants.js';
import type { SubagentCharacter } from '../../hooks/useExtensionMessages.js';
import type { OfficeViewMode } from '../../vn/VnTopControlBar.js';
import { ContextBar } from '../ContextBar.js';
import { contextLeft } from '../contextGauge.js';
import type { DioramaProjectFn } from '../diorama/DioramaCanvas.js';
import type { OfficeState } from '../engine/officeState.js';
import { overlayProjection } from '../projection.js';
import { getCachedSprite } from '../sprites/spriteCache.js';
import { BUBBLE_PERMISSION_SPRITE, BUBBLE_WAITING_SPRITE } from '../sprites/spriteData.js';
import type { ToolActivity } from '../types.js';
import { CharacterState, Direction, TILE_SIZE } from '../types.js';
import {
  computeCompact2DMaxWidthPx,
  formatCompactAgentName,
  getCozy3DLabelTheme,
  getTrustBadgeStyle,
  shouldExpandAgentCard,
} from './agentOverlayLayout.js';

// Both turn-end states show the green checkmark bubble. A finished turn (Stop)
// shows ONLY the checkmark (the label falls through to its normal idle text);
// going idle waiting on the user (Notification(idle_prompt)) additionally
// surfaces this label. Driven by Character.waitingAwaitingInput.
const WAITING_INPUT_ACTIVITY_TEXT = 'Waiting for input';

function choreoToneStyle(tone: 'info' | 'success' | 'warning' | 'danger' | undefined): {
  bg: string;
  border: string;
} {
  if (tone === 'success') {
    return { bg: VN_BADGE_COLORS.successBg, border: VN_BADGE_COLORS.successBorder };
  }
  if (tone === 'warning') {
    return { bg: VN_BADGE_COLORS.warningBg, border: VN_BADGE_COLORS.warningBorder };
  }
  if (tone === 'danger') {
    return { bg: VN_BADGE_COLORS.dangerBg, border: VN_BADGE_COLORS.dangerBorder };
  }
  return { bg: VN_BADGE_COLORS.infoBg, border: VN_BADGE_COLORS.infoBorder };
}

interface ToolOverlayProps {
  officeState: OfficeState;
  agents: number[];
  agentTools: Record<number, ToolActivity[]>;
  subagentTools: Record<number, Record<string, ToolActivity[]>>;
  subagentCharacters: SubagentCharacter[];
  containerRef: React.RefObject<HTMLDivElement | null>;
  zoom: number;
  panRef: React.RefObject<{ x: number; y: number }>;
  onCloseAgent: (id: number) => void;
  alwaysShowOverlay: boolean;
  viewMode?: OfficeViewMode;
  dioramaMood?: DioramaMoodId;
  dioramaProjectionRef?: React.RefObject<DioramaProjectFn | null>;
}

/** Derive a short human-readable activity string from tools/status */
function getActivityText(
  agentId: number,
  agentTools: Record<number, ToolActivity[]>,
  isActive: boolean,
  bubbleType: 'permission' | 'waiting' | null,
  waitingAwaitingInput: boolean,
): string {
  if (bubbleType === 'permission') return 'Needs approval';
  // Only the idle case ("Waiting for input") gets a dedicated label. A finished
  // turn (Stop, waitingAwaitingInput=false) falls through so the checkmark alone
  // signals "done", same as the original behavior.
  if (bubbleType === 'waiting' && waitingAwaitingInput) return WAITING_INPUT_ACTIVITY_TEXT;

  const tools = agentTools[agentId];
  if (tools && tools.length > 0) {
    // Find the latest non-done tool
    const activeTool = [...tools].reverse().find((t) => !t.done);
    if (activeTool) {
      if (activeTool.permissionWait) return 'Needs approval';
      return activeTool.status;
    }
    // All tools done but agent still active (mid-turn) — keep showing last tool status
    if (isActive) {
      const lastTool = tools[tools.length - 1];
      if (lastTool) return lastTool.status;
    }
  }

  return 'Idle';
}

/** A speech-bubble sprite blitted into a DOM canvas. Bubbles live in the DOM
 *  (not the office canvas) so they can stack ABOVE the status label panels —
 *  canvas content can never out-paint the DOM overlay. */
function OverlayBubble({ cached, dpr }: { cached: HTMLCanvasElement; dpr: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = cached.width;
    canvas.height = cached.height;
    canvas.getContext('2d')?.drawImage(cached, 0, 0);
  }, [cached]);
  return (
    <canvas
      ref={canvasRef}
      className="block"
      style={{ width: cached.width / dpr, height: cached.height / dpr }}
    />
  );
}

export function ToolOverlay({
  officeState,
  agents,
  agentTools,
  subagentTools,
  subagentCharacters,
  containerRef,
  zoom,
  panRef,
  onCloseAgent,
  alwaysShowOverlay,
  viewMode = 'flat',
  dioramaMood = 'sunny_afternoon',
  dioramaProjectionRef,
}: ToolOverlayProps) {
  const [, setTick] = useState(0);
  const cachedRectRef = useRef<DOMRect | null>(null);

  useEffect(() => {
    const elNode = containerRef.current;
    if (!elNode || typeof ResizeObserver === 'undefined') return;
    cachedRectRef.current = elNode.getBoundingClientRect();
    const ro = new ResizeObserver(() => {
      cachedRectRef.current = elNode.getBoundingClientRect();
    });
    ro.observe(elNode);
    return () => ro.disconnect();
  }, [containerRef]);

  useEffect(() => {
    let rafId = 0;
    let lastTickMs = 0;
    let lastSig = '';
    const tick = (nowMs: number) => {
      if (!document.hidden) {
        let fast = officeState.cameraFollowId !== null;
        if (!fast) {
          for (const ch of officeState.characters.values()) {
            if (ch.state === CharacterState.WALK || ch.choreography) {
              fast = true;
              break;
            }
          }
        }
        const minIntervalMs = fast ? (viewMode === 'diorama' ? 32 : 50) : viewMode === 'diorama' ? 96 : 120;
        if (nowMs - lastTickMs >= minIntervalMs) {
          lastTickMs = nowMs;
          const projFn = viewMode === 'diorama' ? dioramaProjectionRef?.current : null;
          const camProbe = projFn ? projFn(192, 160, 25) : null;
          let sig = `${officeState.selectedAgentId ?? ''}|${officeState.hoveredAgentId ?? ''}|${
            camProbe ? `${camProbe.x.toFixed(1)},${camProbe.y.toFixed(1)}` : `${panRef.current.x.toFixed(1)},${panRef.current.y.toFixed(1)}`
          }`;
          for (const ch of officeState.characters.values()) {
            const bFade = ch.bubbleType === 'waiting' && ch.bubbleTimer < BUBBLE_FADE_DURATION_SEC
              ? Math.round(ch.bubbleTimer * 10)
              : 0;
            sig += `;${ch.id}:${Math.round(ch.x)},${Math.round(ch.y)},${ch.state},${ch.isActive ? 1 : 0},${ch.bubbleType ?? ''},${bFade},${ch.choreography?.bubbleText ?? ''}`;
          }
          if (sig !== lastSig) {
            lastSig = sig;
            setTick((n) => n + 1);
          }
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [officeState, viewMode, dioramaProjectionRef, panRef]);

  const el = containerRef.current;
  if (!el) return null;
  // dpr is also needed to size the bubble canvases in CSS px (OverlayBubble).
  const dpr = window.devicePixelRatio || 1;
  const containerRect = cachedRectRef.current ?? el.getBoundingClientRect();
  const project = overlayProjection(
    officeState.getLayout(),
    containerRect,
    zoom,
    panRef.current,
    dpr,
  );
  const isDiorama = viewMode === 'diorama';
  const dioramaProject = isDiorama ? (dioramaProjectionRef?.current ?? null) : null;
  const cozyTheme = getCozy3DLabelTheme(dioramaMood);

  // Tile size on screen in CSS px for 2D compact width capping (3 tiles between adjacent desks)
  const tileScreenPx = (TILE_SIZE * zoom) / dpr;
  const compact2DMaxWidth = computeCompact2DMaxWidthPx(tileScreenPx);

  const projectPoint = (worldX: number, worldY: number, liftPx = 0) => {
    if (dioramaProject) {
      return dioramaProject(worldX, worldY, liftPx);
    }
    return {
      x: project.toScreenX(worldX),
      y: project.toScreenY(worldY - liftPx),
      visible: true,
      depthScale: 1,
    };
  };

  const selectedId = officeState.selectedAgentId;
  const hoveredId = officeState.hoveredAgentId;
  // Hovering a sub-agent swaps its lead's label for its own (they'd overlap).
  const hoveredSubParentId =
    hoveredId !== null
      ? subagentCharacters.find((s) => s.id === hoveredId)?.parentAgentId
      : undefined;

  // All character IDs
  const allIds = [...agents, ...subagentCharacters.map((s) => s.id)];

  return (
    <>
      {allIds.map((id) => {
        const ch = officeState.characters.get(id);
        if (!ch) return null;

        const isSelected = selectedId === id;
        const isHovered = hoveredId === id;
        const isSub = ch.isSubagent;

        // Compute exact 3D head anchor (respecting ergonomic forward seat tuck & head height)
        const assignedSeat = ch.seatId ? officeState.seats.get(ch.seatId) : undefined;
        const atOwnSeat = Boolean(
          assignedSeat &&
            ch.tileCol === assignedSeat.seatCol &&
            ch.tileRow === assignedSeat.seatRow &&
            ch.path.length === 0,
        );
        const isSeated3D =
          ch.state === CharacterState.TYPE || (atOwnSeat && ch.state !== CharacterState.WALK);

        let anchorX = ch.x;
        let anchorY = ch.y;
        let headLiftPx = TOOL_OVERLAY_VERTICAL_OFFSET;
        if (isDiorama) {
          // Match ergonomic seat tuck (0.24 tiles toward facingDir) so pills sit dead-center over head
          if (isSeated3D && assignedSeat) {
            const tuckPx = 0.24 * TILE_SIZE;
            if (assignedSeat.facingDir === Direction.UP) anchorY -= tuckPx;
            else if (assignedSeat.facingDir === Direction.DOWN) anchorY += tuckPx;
            else if (assignedSeat.facingDir === Direction.LEFT) anchorX -= tuckPx;
            else if (assignedSeat.facingDir === Direction.RIGHT) anchorX += tuckPx;
          }
          // Kenney 3D head top sits at ~1.48 tiles seated / ~1.24 tiles standing
          headLiftPx = isSeated3D ? 25 : 22;
        } else if (ch.state === CharacterState.TYPE) {
          anchorY += CHARACTER_SITTING_OFFSET_PX;
        }

        // Speech bubble (permission dots / done checkmark / VN 0-token choreography)
        let bubbleNode = null;
        let bubbleTop: number | null = null;
        if (ch.choreography?.bubbleText) {
          const choreoColors = choreoToneStyle(ch.choreography.badgeTone);
          const pt = projectPoint(anchorX, anchorY, isDiorama ? headLiftPx + 7 : TOOL_OVERLAY_VERTICAL_OFFSET + 6);
          if (pt.visible) {
            bubbleTop = pt.y - 28;
            bubbleNode = (
              <div
                data-testid="vn-choreo-bubble"
                data-agent-id={id}
                className={
                  isDiorama
                    ? 'cozy-label-3d absolute -translate-x-1/2 -translate-y-full pointer-events-none whitespace-nowrap'
                    : 'absolute -translate-x-1/2 -translate-y-full pointer-events-none px-6 py-2 text-xs text-white whitespace-nowrap border-2 shadow-pixel'
                }
                style={
                  isDiorama
                    ? {
                        left: pt.x,
                        top: pt.y,
                        background: choreoColors.bg,
                        border: `1px solid ${choreoColors.border}`,
                        color: CHOREO_3D_BUBBLE_TEXT_COLOR,
                        borderRadius: '9999px',
                        padding: '3px 10px',
                        fontSize: '11.5px',
                        fontWeight: 600,
                        lineHeight: 1.3,
                        boxShadow: CHOREO_3D_BUBBLE_SHADOW,
                        zIndex: OVERLAY_BUBBLE_Z_INDEX,
                      }
                    : {
                        left: pt.x,
                        top: pt.y,
                        background: choreoColors.bg,
                        borderColor: choreoColors.border,
                        zIndex: OVERLAY_BUBBLE_Z_INDEX,
                      }
                }
              >
                {ch.choreography.bubbleText}
              </div>
            );
          }
        } else if (ch.bubbleType && !(ch.bubbleType === 'waiting' && ch.waitingAwaitingInput)) {
          const cachedBubble = getCachedSprite(
            ch.bubbleType === 'permission' ? BUBBLE_PERMISSION_SPRITE : BUBBLE_WAITING_SPRITE,
            zoom,
          );
          const bubbleSittingOff =
            !isDiorama && ch.state === CharacterState.TYPE ? BUBBLE_SITTING_OFFSET_PX : 0;
          const alpha =
            ch.bubbleType === 'waiting' && ch.bubbleTimer < BUBBLE_FADE_DURATION_SEC
              ? ch.bubbleTimer / BUBBLE_FADE_DURATION_SEC
              : 1;
          const pt = projectPoint(
            anchorX,
            anchorY + bubbleSittingOff,
            isDiorama ? headLiftPx + 5 : BUBBLE_VERTICAL_OFFSET_PX,
          );
          if (pt.visible) {
            bubbleTop = pt.y - (cachedBubble.height + zoom) / dpr;
            bubbleNode = (
              <div
                className="absolute -translate-x-1/2 pointer-events-none"
                style={{
                  left: pt.x,
                  top: bubbleTop,
                  opacity: alpha,
                  zIndex: OVERLAY_BUBBLE_Z_INDEX,
                }}
              >
                <OverlayBubble cached={cachedBubble} dpr={dpr} />
              </div>
            );
          }
        }

        // Only show the label for hovered or selected agents (unless
        // always-show is on) — the bubble renders regardless.
        if (!alwaysShowOverlay && !isSelected && !isHovered) {
          return bubbleNode && <Fragment key={id}>{bubbleNode}</Fragment>;
        }

        const headPt = projectPoint(anchorX, anchorY, headLiftPx);
        if (!headPt.visible) {
          return bubbleNode && <Fragment key={id}>{bubbleNode}</Fragment>;
        }
        const screenX = headPt.x;
        const screenY = headPt.y;
        const labelBottom =
          Math.min(screenY, bubbleTop ?? screenY) - (isDiorama ? 4 : TOOL_OVERLAY_GAP_PX);

        const isDone = ch.bubbleType === 'waiting' && !ch.waitingAwaitingInput;
        const givesWay = (isSub && !isSelected && !isHovered) || id === hoveredSubParentId;
        if ((isDone && !isSelected && !isHovered) || givesWay) {
          return (
            <Fragment key={id}>
              {bubbleNode}
              <div
                className="absolute"
                style={{ left: screenX, top: screenY, pointerEvents: 'none' }}
                data-testid="agent-overlay"
                data-agent-id={id}
              />
            </Fragment>
          );
        }

        // Get activity text
        const hasWaitingBubble = ch.bubbleType === 'waiting';
        const subHasPermission = isSub && ch.bubbleType === 'permission';
        let activityText: string;
        if (hasWaitingBubble && ch.waitingAwaitingInput) {
          activityText = WAITING_INPUT_ACTIVITY_TEXT;
        } else if (isSub) {
          if (subHasPermission) {
            activityText = 'Needs approval';
          } else {
            const sub = subagentCharacters.find((s) => s.id === id);
            const rows = sub ? subagentTools[sub.parentAgentId]?.[sub.parentToolId] : undefined;
            const activeRow =
              isSelected && rows ? [...rows].reverse().find((t) => !t.done) : undefined;
            activityText = activeRow?.status ?? (sub?.label || 'Subtask');
          }
        } else {
          activityText = getActivityText(
            id,
            agentTools,
            ch.isActive,
            ch.bubbleType,
            ch.waitingAwaitingInput ?? false,
          );
        }

        // Determine dot color
        const tools = agentTools[id];
        const hasPermission = subHasPermission || Boolean(tools?.some((t) => t.permissionWait && !t.done));
        const hasActiveTools = Boolean(tools?.some((t) => !t.done));
        const isActive = ch.isActive;
        const hasWaiting = ch.bubbleType === 'waiting';

        let dotColor: string | null = null;
        if (hasPermission || hasWaiting) {
          dotColor = 'var(--color-status-permission)';
        } else if (isActive && hasActiveTools) {
          dotColor = 'var(--color-status-active)';
        }

        // Team info + Vietnamese Elite Staff labels (full vs compact)
        const teamRoleLabel = ch.isTeamLead
          ? ch.agentName
            ? `${ch.agentName} · LEAD`
            : 'LEAD'
          : ch.agentName || null;
        const compactName = formatCompactAgentName(ch.agentName, Boolean(ch.isTeamLead));

        const expanded = shouldExpandAgentCard({
          isSelected,
          isHovered,
          isActive,
          hasActiveTools,
          hasPermission,
          waitingAwaitingInput: Boolean(hasWaitingBubble && ch.waitingAwaitingInput),
          isSubagent: isSub,
        });

        const contextRatio = ch.contextTokens / ch.maxContextTokens;
        const showContextGauge = !isSub && ch.contextReported === true;
        const contextTitle = `${Math.round(contextLeft(contextRatio) * 100)}% context left (${(ch.contextTokens / 1000).toFixed(0)}k of ${(ch.maxContextTokens / 1000).toFixed(0)}k tokens used)`;
        const labelZIndex = isSelected
          ? OVERLAY_LABEL_SELECTED_Z_INDEX + 1
          : isHovered
            ? OVERLAY_LABEL_SELECTED_Z_INDEX
            : OVERLAY_LABEL_Z_INDEX;

        // ── 3D DIORAMA: Cozy Glass Pill (Idle) -> Cozy Floating Card (Active/Hover/Select) ──
        if (isDiorama) {
          const depthScale = expanded ? 1 : (headPt.depthScale ?? 1);
          const trustStyle =
            ch.trustLevel !== undefined
              ? getTrustBadgeStyle(ch.trustLevel, cozyTheme.isLight)
              : null;
          const isPulsing = Boolean(dotColor && isActive && !hasPermission && !hasWaiting);

          return (
            <Fragment key={id}>
              {bubbleNode}
              <div
                className="cozy-label-3d absolute flex flex-col items-center"
                style={{
                  left: screenX,
                  top: labelBottom,
                  transform: `translate(-50%, -100%) scale(${depthScale})`,
                  transformOrigin: '50% 100%',
                  willChange: 'transform',
                  pointerEvents: isSelected ? 'auto' : 'none',
                  opacity: expanded ? 1 : 0.96,
                  zIndex: labelZIndex,
                  transition: 'opacity 140ms ease-out',
                }}
                data-testid="agent-overlay"
                data-agent-id={id}
                data-overlay-mode={expanded ? 'expanded' : 'compact'}
              >
                {expanded ? (
                  <div
                    className="flex flex-col overflow-hidden"
                    style={{
                      background: cozyTheme.cardBg,
                      border: `1px solid ${isSelected ? cozyTheme.selectedBorder : cozyTheme.border}`,
                      borderRadius: '11px',
                      boxShadow: cozyTheme.shadow,
                      minWidth: '154px',
                      maxWidth: '232px',
                    }}
                  >
                    <div
                      className="flex items-start gap-2"
                      style={{ padding: '6px 9px 6px 9px', gap: '6px' }}
                    >
                      <span
                        className={isPulsing ? 'pixel-pulse' : undefined}
                        style={{
                          width: '7px',
                          height: '7px',
                          marginTop: '4px',
                          borderRadius: '9999px',
                          flexShrink: 0,
                          background: dotColor ?? cozyTheme.idleDot,
                        }}
                      />
                      <div className="flex flex-col min-w-0 flex-1" style={{ gap: '2px' }}>
                        <div className="flex items-center min-w-0" style={{ gap: '5px' }}>
                          <span
                            className="overflow-hidden text-ellipsis whitespace-nowrap"
                            style={{
                              fontSize: '12px',
                              fontWeight: 700,
                              lineHeight: 1.28,
                              letterSpacing: '-0.01em',
                              color: ch.isTeamLead ? cozyTheme.leadText : cozyTheme.roleText,
                            }}
                          >
                            {teamRoleLabel ?? activityText}
                          </span>
                          {ch.trustLevel !== undefined && trustStyle && (
                            <span
                              data-testid="agent-trust-pill"
                              className="shrink-0 whitespace-nowrap"
                              style={{
                                fontSize: '9.5px',
                                fontWeight: 700,
                                lineHeight: 1.2,
                                padding: '1px 5px',
                                borderRadius: '9999px',
                                color: trustStyle.color,
                                background: trustStyle.bg,
                                border: `1px solid ${trustStyle.border}`,
                              }}
                            >
                              Lv.{ch.trustLevel}
                            </span>
                          )}
                        </div>
                        {teamRoleLabel && (
                          <span
                            className="overflow-hidden text-ellipsis whitespace-nowrap"
                            style={{
                              fontSize: '11px',
                              fontWeight: 500,
                              lineHeight: 1.28,
                              fontStyle: isSub ? 'italic' : undefined,
                              color: cozyTheme.secondaryText,
                            }}
                          >
                            {activityText}
                          </span>
                        )}
                        {ch.directoryName && (
                          <span
                            className="overflow-hidden text-ellipsis whitespace-nowrap"
                            style={{
                              fontSize: '10px',
                              fontWeight: 500,
                              lineHeight: 1.25,
                              color: cozyTheme.mutedText,
                            }}
                          >
                            {ch.directoryName}
                          </span>
                        )}
                      </div>
                      {isSelected && !isSub && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onCloseAgent(id);
                          }}
                          title="Close agent"
                          style={{
                            width: '18px',
                            height: '18px',
                            borderRadius: '9999px',
                            border: 'none',
                            background: 'transparent',
                            color: cozyTheme.mutedText,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '13px',
                            lineHeight: 1,
                            flexShrink: 0,
                          }}
                        >
                          ×
                        </button>
                      )}
                    </div>
                    {showContextGauge && (
                      <ContextBar
                        used={contextRatio}
                        width="100%"
                        height={3}
                        style={{ background: cozyTheme.barTrackBg }}
                        title={contextTitle}
                        testId="context-gauge"
                        pct={Math.round(contextRatio * 100)}
                      />
                    )}
                  </div>
                ) : (
                  <div
                    className="flex flex-col overflow-hidden"
                    style={{
                      background: cozyTheme.pillBg,
                      border: `1px solid ${cozyTheme.border}`,
                      borderRadius: '13px',
                      boxShadow: cozyTheme.shadow,
                      maxWidth: '164px',
                    }}
                  >
                    <div
                      className="flex items-center whitespace-nowrap overflow-hidden"
                      style={{
                        padding: showContextGauge ? '3px 7px 2px 6px' : '3px 7px 3px 6px',
                        gap: '5px',
                      }}
                    >
                      <span
                        className={isPulsing ? 'pixel-pulse' : undefined}
                        style={{
                          width: '6px',
                          height: '6px',
                          borderRadius: '9999px',
                          flexShrink: 0,
                          background: dotColor ?? cozyTheme.idleDot,
                        }}
                      />
                      <span
                        className="overflow-hidden text-ellipsis whitespace-nowrap"
                        style={{
                          fontSize: '11.5px',
                          fontWeight: ch.isTeamLead ? 700 : 600,
                          lineHeight: 1.25,
                          letterSpacing: '-0.01em',
                          color: ch.isTeamLead ? cozyTheme.leadText : cozyTheme.roleText,
                        }}
                      >
                        {compactName ?? activityText}
                      </span>
                      {ch.trustLevel !== undefined && trustStyle && (
                        <span
                          data-testid="agent-trust-pill"
                          className="shrink-0 whitespace-nowrap"
                          style={{
                            fontSize: '9.5px',
                            fontWeight: 700,
                            lineHeight: 1.15,
                            padding: '1px 5px',
                            borderRadius: '9999px',
                            color: trustStyle.color,
                            background: trustStyle.bg,
                            border: `1px solid ${trustStyle.border}`,
                          }}
                        >
                          Lv.{ch.trustLevel}
                        </span>
                      )}
                    </div>
                    {showContextGauge && (
                      <ContextBar
                        used={contextRatio}
                        width="100%"
                        height={2}
                        style={{ background: cozyTheme.barTrackBg }}
                        title={contextTitle}
                        testId="context-gauge"
                        pct={Math.round(contextRatio * 100)}
                      />
                    )}
                  </div>
                )}
                {/* Soft caret anchoring pill/card directly to character head */}
                <div
                  style={{
                    width: '6px',
                    height: '6px',
                    marginTop: '-3px',
                    transform: 'rotate(45deg)',
                    background: expanded ? cozyTheme.cardBg : cozyTheme.caretColor,
                    borderRight: `1px solid ${isSelected ? cozyTheme.selectedBorder : cozyTheme.border}`,
                    borderBottom: `1px solid ${isSelected ? cozyTheme.selectedBorder : cozyTheme.border}`,
                    pointerEvents: 'none',
                  }}
                />
              </div>
            </Fragment>
          );
        }

        // ── 2D PIXEL: Compact Desk-Fit Nameplate (Idle) -> Crisp Pixel Card (Active/Hover/Select) ──
        const trustStyle2D =
          ch.trustLevel !== undefined ? getTrustBadgeStyle(ch.trustLevel, false) : null;
        const isPulsing2D = Boolean(dotColor && isActive && !hasPermission && !hasWaiting);

        return (
          <Fragment key={id}>
            {bubbleNode}
            <div
              className="absolute flex flex-col items-center -translate-x-1/2 -translate-y-full"
              style={{
                left: screenX,
                top: labelBottom,
                pointerEvents: isSelected ? 'auto' : 'none',
                opacity: alwaysShowOverlay && !expanded ? 0.9 : 1,
                zIndex: labelZIndex,
              }}
              data-testid="agent-overlay"
              data-agent-id={id}
              data-overlay-mode={expanded ? 'expanded' : 'compact'}
            >
              {expanded ? (
                <div
                  className="flex flex-col pixel-panel overflow-hidden"
                  style={{
                    maxWidth: '224px',
                    borderColor: isSelected ? 'var(--color-accent-bright)' : 'var(--color-border)',
                  }}
                >
                  <div
                    className="flex items-center whitespace-nowrap"
                    style={{ padding: '4px 7px 5px 7px', gap: '5px' }}
                  >
                    {dotColor && (
                      <span
                        className={`rounded-full shrink-0 ${isPulsing2D ? 'pixel-pulse' : ''}`}
                        style={{ width: '6px', height: '6px', background: dotColor }}
                      />
                    )}
                    <div className="flex flex-col overflow-hidden" style={{ gap: '2px' }}>
                      {(teamRoleLabel || ch.trustLevel !== undefined) && (
                        <div className="flex items-center" style={{ gap: '4px' }}>
                          {teamRoleLabel && (
                            <span
                              className="overflow-hidden text-ellipsis block"
                              style={{
                                fontSize: '16px',
                                lineHeight: 1.22,
                                color: ch.isTeamLead ? TEAM_LEAD_COLOR : TEAM_ROLE_COLOR,
                                fontWeight: 'bold',
                              }}
                            >
                              {teamRoleLabel}
                            </span>
                          )}
                          {ch.trustLevel !== undefined && trustStyle2D && (
                            <span
                              data-testid="agent-trust-pill"
                              className="shrink-0 font-bold"
                              style={{
                                fontSize: '12px',
                                lineHeight: 1.1,
                                padding: '1px 3px',
                                color: trustStyle2D.color,
                                background: trustStyle2D.bg,
                                border: `1px solid ${trustStyle2D.border}`,
                              }}
                            >
                              Lv.{ch.trustLevel}
                            </span>
                          )}
                        </div>
                      )}
                      <span
                        className="overflow-hidden text-ellipsis block"
                        style={{
                          fontSize: isSub ? '15px' : '15px',
                          lineHeight: 1.22,
                          fontStyle: isSub ? 'italic' : undefined,
                          color: 'var(--color-text)',
                        }}
                      >
                        {activityText}
                      </span>
                      {ch.directoryName && (
                        <span
                          className="overflow-hidden text-ellipsis block"
                          style={{
                            fontSize: '13px',
                            lineHeight: 1.18,
                            color: 'var(--color-text-muted-solid)',
                          }}
                        >
                          {ch.directoryName}
                        </span>
                      )}
                    </div>
                    {isSelected && !isSub && (
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={(e) => {
                          e.stopPropagation();
                          onCloseAgent(id);
                        }}
                        title="Close agent"
                        className="ml-2 shrink-0"
                      >
                        <PixelIcon name="close" className="translate-y-2" />
                      </Button>
                    )}
                  </div>
                  {showContextGauge && (
                    <ContextBar
                      used={contextRatio}
                      width="100%"
                      height={3}
                      title={contextTitle}
                      testId="context-gauge"
                      pct={Math.round(contextRatio * 100)}
                    />
                  )}
                </div>
              ) : (
                <div
                  className="flex flex-col pixel-panel overflow-hidden"
                  style={{
                    maxWidth: `${compact2DMaxWidth}px`,
                    borderWidth: '1px',
                  }}
                >
                  <div
                    className="flex items-center whitespace-nowrap"
                    style={{ padding: '1px 4px', gap: '3px' }}
                  >
                    <span
                      className={`shrink-0 ${isPulsing2D ? 'pixel-pulse' : ''}`}
                      style={{
                        width: '4px',
                        height: '4px',
                        background: dotColor ?? COMPACT_2D_IDLE_DOT_FALLBACK,
                      }}
                    />
                    <span
                      className="overflow-hidden text-ellipsis block"
                      style={{
                        fontSize: '12px',
                        lineHeight: 1.25,
                        color: ch.isTeamLead ? TEAM_LEAD_COLOR : TEAM_ROLE_COLOR,
                        fontWeight: ch.isTeamLead ? 'bold' : undefined,
                      }}
                    >
                      {compactName ?? activityText}
                    </span>
                    {ch.trustLevel !== undefined && trustStyle2D && (
                      <span
                        data-testid="agent-trust-pill"
                        className="shrink-0 font-bold"
                        style={{
                          fontSize: '10.5px',
                          lineHeight: 1.05,
                          padding: '1px 2px',
                          color: trustStyle2D.color,
                          border: `1px solid ${trustStyle2D.border}`,
                        }}
                      >
                        L{ch.trustLevel}
                      </span>
                    )}
                  </div>
                  {showContextGauge && (
                    <ContextBar
                      used={contextRatio}
                      width="100%"
                      height={2}
                      title={contextTitle}
                      testId="context-gauge"
                      pct={Math.round(contextRatio * 100)}
                    />
                  )}
                </div>
              )}
            </div>
          </Fragment>
        );
      })}
    </>
  );
}

// typescript ~5.9 / src/portal-v2/components/org-chart/orgChartLayout.ts / 3-Tier Canonical OrgChart (CEO -> Dept Head -> Specialist + Headless Fallback)
import { formatRoleDisplayName } from '@v2/lib/humanizeBusinessText.js';

import { CANONICAL_SIX_DEPARTMENTS } from '../../../crm/crmTypes.js';
import type {
  OfficeTaskItem,
  RosterRoleItem,
  TrustRosterItem,
} from '../../../vn/vnOfficeDrawerHelpers.js';

export type OrgTierType = 'executive' | 'department_head' | 'acting_department' | 'role';

export interface OrgNodeMeta {
  slug: string;
  departmentName: string;
  model?: string;
  tierType?: OrgTierType;
  roleTier?: string;
  trustLevel?: number;
  trustLabel?: string;
  activeTaskCount?: number;
  queuedTaskCount?: number;
  coordTaskCount?: number;
  subordinateTaskCount?: number;
  wipOverloaded?: boolean;
  standbyHeadSlug?: string;
  standbyHeadName?: string;
  seatUid?: string;
  active?: boolean;
}

export interface OrgNode {
  id: string;
  name: string;
  role: string;
  status: string;
  meta: OrgNodeMeta;
  reports: OrgNode[];
}

export interface ChartGeometry {
  leaderWidth: number;
  leaderHeight: number;
  managerWidth: number;
  managerHeight: number;
  memberWidth: number;
  memberHeight: number;
  gap: number;
  rowGap: number;
  deptGap: number;
  levelGap: number;
  padding: number;
  fitZoomMax: number;
}

export const DEFAULT_ORG_GEOMETRY: ChartGeometry = {
  leaderWidth: 320,
  leaderHeight: 162,
  managerWidth: 308,
  managerHeight: 172,
  memberWidth: 272,
  memberHeight: 148,
  gap: 36,
  rowGap: 52,
  deptGap: 44,
  levelGap: 76,
  padding: 28,
  fitZoomMax: 0.95,
};

export const WIP_OVERLOAD_THRESHOLD = 3;

export interface LayoutNode {
  id: string;
  name: string;
  role: string;
  status: string;
  meta: OrgNodeMeta;
  x: number;
  y: number;
  width: number;
  height: number;
  depth: number;
  tier: 1 | 2 | 3;
  leader: boolean;
  children: LayoutNode[];
  offsetX?: number;
  offsetY?: number;
}

interface Block {
  roots: LayoutNode[];
  width: number;
  height: number;
}

function shift(node: LayoutNode, x: number, y: number): void {
  node.offsetX = (node.offsetX ?? 0) + x;
  node.offsetY = (node.offsetY ?? 0) + y;
}

function resolvePositions(node: LayoutNode, x = 0, y = 0): void {
  const nextX = x + (node.offsetX ?? 0);
  const nextY = y + (node.offsetY ?? 0);
  node.x += nextX;
  node.y += nextY;
  node.children.forEach((child) => resolvePositions(child, nextX, nextY));
  delete node.offsetX;
  delete node.offsetY;
}

function packGrid(blocks: Block[], columns: number, colGap: number, rowGap: number): Block {
  if (blocks.length === 0) return { roots: [], width: 0, height: 0 };
  const safeCols = Math.max(1, columns);
  const rows: Block[][] = [];
  for (let i = 0; i < blocks.length; i += safeCols) {
    rows.push(blocks.slice(i, i + safeCols));
  }
  const width = Math.max(
    0,
    ...rows.map((row) => row.reduce((sum, b) => sum + b.width, 0) + (row.length - 1) * colGap),
  );
  let y = 0;
  const roots: LayoutNode[] = [];
  for (const row of rows) {
    let x = 0;
    for (const block of row) {
      block.roots.forEach((node) => {
        shift(node, x, y);
        roots.push(node);
      });
      x += block.width + colGap;
    }
    y += Math.max(...row.map((b) => b.height)) + rowGap;
  }
  return { roots, width, height: Math.max(0, y - rowGap) };
}

export function flattenLayout(nodes: LayoutNode[]): LayoutNode[] {
  const result: LayoutNode[] = [];
  const walk = (n: LayoutNode) => {
    result.push(n);
    n.children.forEach(walk);
  };
  nodes.forEach(walk);
  return result;
}

/**
 * Hierarchical 3-Tier tree layout (Paperclip MIT adapted):
 * - Tier 1: Executive (`01. CEO`)
 * - Tier 2: Department Heads (`is_department_head=true`) OR Acting Department Hub if head is standby
 * - Tier 3: Specialist roles packed into a clean 2-column sub-grid with center connector gutter
 */
export function layoutOrganization(
  roots: OrgNode[],
  viewport: { width: number; height: number },
  g: ChartGeometry = DEFAULT_ORG_GEOMETRY,
): Block & { maxFitZoom: number; fitZoom: number } {
  if (!roots.length) {
    return { roots: [], width: 0, height: 0, maxFitZoom: g.fitZoomMax, fitZoom: 0.88 };
  }

  const snapshot = (node: OrgNode): OrgNode => {
    const { reports, ...fields } = node;
    return { ...fields, reports: reports.map(snapshot) };
  };
  const source = roots.map(snapshot);

  const build = (node: OrgNode, depth: number): Block => {
    const reports = node.reports;
    const isTier2Node =
      node.meta.tierType === 'department_head' || node.meta.tierType === 'acting_department';
    const leader = reports.length > 0 || isTier2Node;
    const tier: 1 | 2 | 3 =
      node.meta.tierType === 'executive' || depth === 0 ? 1 : isTier2Node || leader ? 2 : 3;

    const width = tier === 1 ? g.leaderWidth : tier === 2 ? g.managerWidth : g.memberWidth;
    const height = tier === 1 ? g.leaderHeight : tier === 2 ? g.managerHeight : g.memberHeight;

    const childBlocks = reports.map((child) => build(child, depth + 1));

    let children: Block;
    if (tier === 1) {
      children = packGrid(childBlocks, Math.max(1, childBlocks.length), g.deptGap, g.levelGap);
    } else {
      const leafCols = childBlocks.length <= 2 ? Math.max(1, childBlocks.length) : 2;
      children = packGrid(childBlocks, leafCols, g.gap, g.rowGap);
    }

    const blockWidth = Math.max(width, children.width);
    children.roots.forEach((child) =>
      shift(child, (blockWidth - children.width) / 2, height + g.levelGap),
    );

    return {
      roots: [
        {
          id: node.id,
          name: node.name,
          role: node.role,
          status: node.status,
          meta: node.meta,
          x: (blockWidth - width) / 2,
          y: 0,
          width,
          height,
          depth,
          tier,
          leader,
          children: children.roots,
        },
      ],
      width: blockWidth,
      height: height + (children.roots.length ? g.levelGap + children.height : 0),
    };
  };

  const packed = packGrid(
    source.map((root) => build(root, 0)),
    Math.max(1, source.length),
    g.deptGap,
    g.levelGap,
  );

  const totalWidth = packed.width + g.padding * 2;
  const totalHeight = packed.height + g.padding * 2;

  packed.roots.forEach((root) => {
    shift(root, g.padding, g.padding);
    resolvePositions(root);
  });

  const availW = Math.max(320, viewport.width - 24);
  const availH = Math.max(320, viewport.height - 60);
  const fitZoom = Math.max(
    0.36,
    Math.min(availW / Math.max(1, totalWidth), availH / Math.max(1, totalHeight), g.fitZoomMax),
  );

  return {
    roots: packed.roots,
    width: totalWidth,
    height: totalHeight,
    maxFitZoom: g.fitZoomMax,
    fitZoom: Number(fitZoom.toFixed(2)),
  };
}

export interface ReportingRoute {
  parent: LayoutNode;
  child: LayoutNode;
  points: Array<{ x: number; y: number }>;
  path: string;
}

function buildRoundedOrthogonalPath(
  points: ReadonlyArray<{ x: number; y: number }>,
  radius = 8,
): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  if (points.length === 2) {
    return `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}`;
  }

  const parts: string[] = [`M ${points[0].x} ${points[0].y}`];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const next = points[i + 1];

    const dx1 = curr.x - prev.x;
    const dy1 = curr.y - prev.y;
    const len1 = Math.hypot(dx1, dy1);

    const dx2 = next.x - curr.x;
    const dy2 = next.y - curr.y;
    const len2 = Math.hypot(dx2, dy2);

    const r = Math.min(radius, len1 / 2, len2 / 2);
    if (r < 1) {
      parts.push(`L ${curr.x} ${curr.y}`);
      continue;
    }

    const startX = curr.x - (dx1 / len1) * r;
    const startY = curr.y - (dy1 / len1) * r;
    const endX = curr.x + (dx2 / len2) * r;
    const endY = curr.y + (dy2 / len2) * r;

    parts.push(`L ${startX} ${startY}`);
    parts.push(`Q ${curr.x} ${curr.y} ${endX} ${endY}`);
  }

  const last = points[points.length - 1];
  parts.push(`L ${last.x} ${last.y}`);
  return parts.join(' ');
}

export function routeReportingEdges(
  roots: LayoutNode[],
  rowGap: number = DEFAULT_ORG_GEOMETRY.rowGap,
): ReportingRoute[] {
  const routes: ReportingRoute[] = [];

  const visit = (parent: LayoutNode) => {
    if (parent.children.length === 0) return;
    const bottom = parent.y + parent.height;
    const parentCenterX = parent.x + parent.width / 2;
    const firstRowY = Math.min(...parent.children.map((c) => c.y));
    const firstMidY = bottom + (firstRowY - bottom) / 2;

    for (const child of parent.children) {
      const childCenterX = child.x + child.width / 2;
      const isFirstRow = Math.abs(child.y - firstRowY) < 8;

      let points: Array<{ x: number; y: number }>;
      if (Math.abs(childCenterX - parentCenterX) < 1 && isFirstRow) {
        points = [
          { x: parentCenterX, y: bottom },
          { x: childCenterX, y: child.y },
        ];
      } else if (isFirstRow) {
        points = [
          { x: parentCenterX, y: bottom },
          { x: parentCenterX, y: firstMidY },
          { x: childCenterX, y: firstMidY },
          { x: childCenterX, y: child.y },
        ];
      } else {
        const rowMidY = child.y - rowGap / 2;
        points = [
          { x: parentCenterX, y: bottom },
          { x: parentCenterX, y: rowMidY },
          { x: childCenterX, y: rowMidY },
          { x: childCenterX, y: child.y },
        ];
      }

      routes.push({
        parent,
        child,
        points,
        path: buildRoundedOrthogonalPath(points, 8),
      });
    }

    parent.children.forEach(visit);
  };

  roots.forEach(visit);
  return routes;
}

export interface ConnectorSegment {
  id: string;
  parentId: string;
  childIds: string[];
  d: string;
}

export interface ConnectorPort {
  id: string;
  nodeId: string;
  kind: 'output' | 'input' | 'junction';
  x: number;
  y: number;
}

export interface OrgConnectorGraph {
  segments: ConnectorSegment[];
  ports: ConnectorPort[];
  /** Exact pixel-aligned parent->child path per `child.id` for surgical ancestor chain highlighting */
  edgePathByChildId: Record<string, string>;
}

/**
 * ChartHop / Deel / React Flow Deduplicated Bus-Bar Connector Builder:
 * - Every shared vertical trunk and horizontal bus bar is emitted ONCE (zero stroke-opacity stacking,
 *   zero pinched wishbone `─╯│╰─` forks!).
 * - Outer left/right children curve smoothly from a single continuous horizontal bracket (`r = 12px`),
 *   while interior children drop perpendicularly from the bus bar with a clean solder junction dot.
 * - Multi-row 2-column specialist grids route down a single central gutter spine with row brackets.
 */
export function buildOrgConnectorGraph(
  roots: LayoutNode[],
  rowGap: number = DEFAULT_ORG_GEOMETRY.rowGap,
): OrgConnectorGraph {
  const segments: ConnectorSegment[] = [];
  const ports: ConnectorPort[] = [];
  const edgePathByChildId: Record<string, string> = {};

  const visit = (parent: LayoutNode) => {
    const children = parent.children;
    if (children.length === 0) return;

    const parentBottom = Math.round(parent.y + parent.height);
    const parentCenterX = Math.round(parent.x + parent.width / 2);

    ports.push({
      id: `out:${parent.id}`,
      nodeId: parent.id,
      kind: 'output',
      x: parentCenterX,
      y: parentBottom,
    });

    // Group children by Y row (tolerance 12px)
    const sortedByY = [...children].sort((a, b) => a.y - b.y || a.x - b.x);
    const rows: LayoutNode[][] = [];
    for (const child of sortedByY) {
      const lastRow = rows[rows.length - 1];
      if (!lastRow || Math.abs(child.y - lastRow[0]!.y) > 12) {
        rows.push([child]);
      } else {
        lastRow.push(child);
      }
    }

    const firstRow = rows[0]!;
    const firstRowTop = Math.round(firstRow[0]!.y);
    const firstBusY = Math.round(parentBottom + (firstRowTop - parentBottom) * 0.5);

    for (const child of children) {
      ports.push({
        id: `in:${child.id}`,
        nodeId: child.id,
        kind: 'input',
        x: Math.round(child.x + child.width / 2),
        y: Math.round(child.y),
      });
    }

    // Special clean case: single child (`1:1`) with no deeper rows
    if (rows.length === 1 && firstRow.length === 1) {
      const onlyChild = firstRow[0]!;
      const childX = Math.round(onlyChild.x + onlyChild.width / 2);
      const childTop = Math.round(onlyChild.y);
      const d =
        Math.abs(childX - parentCenterX) <= 1
          ? `M ${parentCenterX} ${parentBottom} L ${childX} ${childTop}`
          : buildRoundedOrthogonalPath(
              [
                { x: parentCenterX, y: parentBottom },
                { x: parentCenterX, y: firstBusY },
                { x: childX, y: firstBusY },
                { x: childX, y: childTop },
              ],
              12,
            );
      segments.push({
        id: `seg:${parent.id}->${onlyChild.id}`,
        parentId: parent.id,
        childIds: [onlyChild.id],
        d,
      });
      edgePathByChildId[onlyChild.id] = d;
      children.forEach(visit);
      return;
    }

    // Determine how far the central vertical spine from `parent` needs to travel
    const lastRow = rows[rows.length - 1]!;
    const lastRowTop = Math.round(lastRow[0]!.y);
    const lastRowBusY = rows.length === 1 ? firstBusY : Math.round(lastRowTop - rowGap * 0.5);

    // If multiple rows exist, check whether the last row is a single off-center child:
    // if so, the central spine bends smoothly into that last single child with a rounded elbow!
    const lastRowSingleOffCenter =
      rows.length > 1 &&
      lastRow.length === 1 &&
      Math.abs(Math.round(lastRow[0]!.x + lastRow[0]!.width / 2) - parentCenterX) > 2;

    if (!lastRowSingleOffCenter) {
      // Single deduplicated vertical trunk from parent output port down to deepest bus bar
      segments.push({
        id: `trunk:${parent.id}`,
        parentId: parent.id,
        childIds: children.map((c) => c.id),
        d: `M ${parentCenterX} ${parentBottom} L ${parentCenterX} ${lastRowBusY}`,
      });
    } else {
      // Trunk goes continuously from parentBottom down to lastRowBusY and elbows smoothly into the last single child!
      const tailChild = lastRow[0]!;
      const tailX = Math.round(tailChild.x + tailChild.width / 2);
      const tailTop = Math.round(tailChild.y);
      const elbowD = buildRoundedOrthogonalPath(
        [
          { x: parentCenterX, y: parentBottom },
          { x: parentCenterX, y: lastRowBusY },
          { x: tailX, y: lastRowBusY },
          { x: tailX, y: tailTop },
        ],
        12,
      );
      segments.push({
        id: `trunk-elbow:${parent.id}->${tailChild.id}`,
        parentId: parent.id,
        childIds: children.map((c) => c.id),
        d: elbowD,
      });
      edgePathByChildId[tailChild.id] = elbowD;
    }

    // Emit clean horizontal bus bracket for each row
    rows.forEach((rowNodes, rowIdx) => {
      if (rowIdx === rows.length - 1 && lastRowSingleOffCenter) {
        // Already handled by the smooth trunk-elbow above!
        return;
      }

      const rowSorted = [...rowNodes].sort((a, b) => a.x - b.x);
      const rowTop = Math.round(rowSorted[0]!.y);
      const busY = rowIdx === 0 ? firstBusY : Math.round(rowTop - rowGap * 0.5);

      if (rowSorted.length === 1) {
        const single = rowSorted[0]!;
        const cx = Math.round(single.x + single.width / 2);
        const d =
          Math.abs(cx - parentCenterX) <= 1
            ? `M ${parentCenterX} ${busY} L ${cx} ${rowTop}`
            : buildRoundedOrthogonalPath(
                [
                  { x: parentCenterX, y: busY },
                  { x: cx, y: busY },
                  { x: cx, y: rowTop },
                ],
                12,
              );
        segments.push({
          id: `row-single:${parent.id}:${single.id}`,
          parentId: parent.id,
          childIds: [single.id],
          d,
        });
        edgePathByChildId[single.id] =
          Math.abs(cx - parentCenterX) <= 1
            ? `M ${parentCenterX} ${parentBottom} L ${cx} ${rowTop}`
            : `M ${parentCenterX} ${parentBottom} L ${parentCenterX} ${busY} L ${cx} ${busY} L ${cx} ${rowTop}`;
        return;
      }

      const leftChild = rowSorted[0]!;
      const rightChild = rowSorted[rowSorted.length - 1]!;
      const leftX = Math.round(leftChild.x + leftChild.width / 2);
      const rightX = Math.round(rightChild.x + rightChild.width / 2);
      const r = Math.min(12, Math.floor((rightX - leftX) / 2), Math.floor((rowTop - busY) * 0.75));

      // Continuous outer bracket: Left Child Top -> Rounded Left Shoulder -> Horizontal Bus -> Rounded Right Shoulder -> Right Child Top!
      const bracketPath = [
        `M ${leftX} ${rowTop}`,
        `L ${leftX} ${busY + r}`,
        `Q ${leftX} ${busY} ${leftX + r} ${busY}`,
        `L ${rightX - r} ${busY}`,
        `Q ${rightX} ${busY} ${rightX} ${busY + r}`,
        `L ${rightX} ${rowTop}`,
      ].join(' ');

      segments.push({
        id: `bracket:${parent.id}:r${rowIdx}`,
        parentId: parent.id,
        childIds: rowSorted.map((c) => c.id),
        d: bracketPath,
      });

      edgePathByChildId[leftChild.id] = [
        `M ${parentCenterX} ${parentBottom}`,
        `L ${parentCenterX} ${busY}`,
        `L ${leftX + r} ${busY}`,
        `Q ${leftX} ${busY} ${leftX} ${busY + r}`,
        `L ${leftX} ${rowTop}`,
      ].join(' ');

      edgePathByChildId[rightChild.id] = [
        `M ${parentCenterX} ${parentBottom}`,
        `L ${parentCenterX} ${busY}`,
        `L ${rightX - r} ${busY}`,
        `Q ${rightX} ${busY} ${rightX} ${busY + r}`,
        `L ${rightX} ${rowTop}`,
      ].join(' ');

      ports.push({
        id: `junc:${parent.id}:r${rowIdx}`,
        nodeId: parent.id,
        kind: 'junction',
        x: parentCenterX,
        y: busY,
      });

      // Any interior children between leftChild and rightChild drop perpendicularly from `busY`
      for (let i = 1; i < rowSorted.length - 1; i++) {
        const midChild = rowSorted[i]!;
        const midX = Math.round(midChild.x + midChild.width / 2);
        segments.push({
          id: `drop:${parent.id}->${midChild.id}`,
          parentId: parent.id,
          childIds: [midChild.id],
          d: `M ${midX} ${busY} L ${midX} ${rowTop}`,
        });
        edgePathByChildId[midChild.id] =
          Math.abs(midX - parentCenterX) <= 1
            ? `M ${parentCenterX} ${parentBottom} L ${midX} ${rowTop}`
            : `M ${parentCenterX} ${parentBottom} L ${parentCenterX} ${busY} L ${midX} ${busY} L ${midX} ${rowTop}`;
      }
    });

    children.forEach(visit);
  };

  roots.forEach(visit);
  return { segments, ports, edgePathByChildId };
}

export type OrgFlowState = 'dispatch' | 'blocked' | 'working';

export interface ActiveTaskFlowEdge {
  childId: string;
  parentId: string;
  d: string;
  state: OrgFlowState;
  /** 0 = CEO -> Tier 2, 1 = Tier 2 -> Tier 3 (staggers multi-hop packet arrival naturally) */
  hopIndex: number;
}

export interface OrgTaskFlowOverlay {
  edges: ActiveTaskFlowEdge[];
  nodeStates: Record<string, OrgFlowState>;
  portStates: Record<string, OrgFlowState>;
  activeAgentCount: number;
  blockedAgentCount: number;
}

const FLOW_STATE_PRIORITY: Record<OrgFlowState, number> = {
  working: 1,
  blocked: 2,
  dispatch: 3,
};

const FINISHED_TASK_STATUSES = new Set(['done', 'completed', 'cancelled']);
const ATTENTION_TASK_STATUSES = new Set([
  'blocked',
  'needs_revision',
  'awaiting_ceo',
  'red_lane_pending',
  'awaiting_ops',
  'awaiting_ops_url',
  'waiting_ops_url',
]);
const QUEUED_TASK_STATUSES = new Set(['not_started', 'pending', 'todo']);
const ACTIVE_ASSIGNED_STATUSES = new Set([
  'in_progress',
  'working',
  'review',
  'peer_reviewed',
  'draft_submitted',
]);

function pickHigherFlowState(
  current: OrgFlowState | undefined,
  incoming: OrgFlowState,
): OrgFlowState {
  if (!current) return incoming;
  return FLOW_STATE_PRIORITY[incoming] > FLOW_STATE_PRIORITY[current] ? incoming : current;
}

/**
 * Computes deduplicated, event-driven task flow overlays (`01. CEO -> Trưởng phòng -> Chuyên viên`):
 * - `dispatch`: Newly assigned / replayed tasks (staggered multi-hop packet burst)
 * - `blocked`: Tasks waiting on Red-Lane / CEO / peer review (`blocked` | `awaiting_ceo` | `needs_revision`)
 * - `working`: Tasks actively executing (`in_progress` | `working` | `review` | `peer_reviewed` | `draft_submitted`)
 * Idle or queued (`not_started` / `pending` / `todo`) branches emit ZERO continuous overlay paths.
 */
export function buildOrgTaskFlowOverlays(
  roots: LayoutNode[],
  connectorGraph: OrgConnectorGraph,
  tasks: readonly OfficeTaskItem[],
  dispatchedSlugs?: ReadonlySet<string> | null,
): OrgTaskFlowOverlay {
  const allNodes = flattenLayout(roots);
  const parentIdByChildId = new Map<string, string>();
  const nodeBySlug = new Map<string, LayoutNode>();

  for (const n of allNodes) {
    if (n.meta.tierType !== 'acting_department' && n.meta.slug) {
      nodeBySlug.set(n.meta.slug.toLowerCase(), n);
    }
    for (const c of n.children) {
      parentIdByChildId.set(c.id, n.id);
    }
  }

  const parentCodesWithChildren = new Set<string>();
  const doneTaskCodes = new Set<string>();
  for (const t of tasks) {
    if (t.parent_task_code) {
      parentCodesWithChildren.add(t.parent_task_code);
    }
    if (t.status === 'done') {
      doneTaskCodes.add(t.task_code);
    }
  }

  const leafStateByNodeId = new Map<string, OrgFlowState>();

  for (const rawSlug of dispatchedSlugs ?? []) {
    const slug = rawSlug.trim().toLowerCase();
    if (!slug) continue;
    const targetNode = nodeBySlug.get(slug);
    if (targetNode && targetNode.meta.tierType !== 'executive') {
      leafStateByNodeId.set(targetNode.id, 'dispatch');
    }
  }

  for (const task of tasks) {
    const st = (task.status || '').trim().toLowerCase();
    if (FINISHED_TASK_STATUSES.has(st)) continue;
    const slug = (task.assignee_slug ?? '').trim().toLowerCase();
    if (!slug) continue;

    const targetNode = nodeBySlug.get(slug);
    if (!targetNode || targetNode.meta.tierType === 'executive') continue;

    const isUmbrellaPhong =
      task.ticket_type === 'phong' && parentCodesWithChildren.has(task.task_code);
    if (isUmbrellaPhong && !dispatchedSlugs?.has(slug)) {
      continue;
    }

    const waitingUpstream =
      !ATTENTION_TASK_STATUSES.has(st) &&
      st !== 'in_progress' &&
      st !== 'working' &&
      Boolean(task.depends_on_code) &&
      !doneTaskCodes.has(task.depends_on_code!);

    let nextState: OrgFlowState | null = null;
    if (dispatchedSlugs?.has(slug)) {
      nextState = 'dispatch';
    } else if (ATTENTION_TASK_STATUSES.has(st)) {
      nextState = 'blocked';
    } else if (ACTIVE_ASSIGNED_STATUSES.has(st) && !waitingUpstream) {
      nextState = 'working';
    }

    if (nextState) {
      leafStateByNodeId.set(
        targetNode.id,
        pickHigherFlowState(leafStateByNodeId.get(targetNode.id), nextState),
      );
    }
  }

  const edgeMap = new Map<string, ActiveTaskFlowEdge>();
  const nodeStates: Record<string, OrgFlowState> = {};
  const portStates: Record<string, OrgFlowState> = {};

  let activeAgentCount = 0;
  let blockedAgentCount = 0;

  for (const [leafId, flowState] of leafStateByNodeId.entries()) {
    if (flowState === 'blocked') {
      blockedAgentCount += 1;
    } else {
      activeAgentCount += 1;
    }
    nodeStates[leafId] = pickHigherFlowState(nodeStates[leafId], flowState);

    // Collect ancestor chain from leaf up to CEO, then reverse so hopIndex 0 = CEO -> Tier 2, hopIndex 1 = Tier 2 -> Tier 3
    const chainChildIds: string[] = [];
    let cur: string | undefined = leafId;
    while (cur && parentIdByChildId.has(cur)) {
      chainChildIds.push(cur);
      cur = parentIdByChildId.get(cur);
    }
    chainChildIds.reverse();

    chainChildIds.forEach((childId, hopIndex) => {
      const parentId = parentIdByChildId.get(childId);
      const d = connectorGraph.edgePathByChildId[childId];
      if (!parentId || !d) return;

      const existing = edgeMap.get(childId);
      const mergedState = pickHigherFlowState(existing?.state, flowState);
      edgeMap.set(childId, {
        childId,
        parentId,
        d,
        state: mergedState,
        hopIndex: existing ? Math.min(existing.hopIndex, hopIndex) : hopIndex,
      });

      portStates[`out:${parentId}`] = pickHigherFlowState(portStates[`out:${parentId}`], flowState);
      portStates[`junc:${parentId}:r0`] = pickHigherFlowState(
        portStates[`junc:${parentId}:r0`],
        flowState,
      );
      portStates[`in:${childId}`] = pickHigherFlowState(portStates[`in:${childId}`], flowState);
    });
  }

  return {
    edges: [...edgeMap.values()],
    nodeStates,
    portStates,
    activeAgentCount,
    blockedAgentCount,
  };
}

function readSeatUid(role: RosterRoleItem): string | undefined {
  const raw = role.visual_profile?.seat_uid;
  return typeof raw === 'string' && raw.length > 0 ? raw : undefined;
}

/**
 * Option A — Canonical 3-Tier AI Organization Tree:
 * - Tier 1: `01. CEO / Trợ Lý Điều Hành` (Executive Orchestrator)
 * - Tier 2: Active Department Head (`is_department_head=true`) promoted directly to Tier 2
 *           carrying the Department Badge (ZERO duplicate box at Tier 3, ZERO duplicate 1-person box!).
 *           If a department's Head is currently Standby/Off, Tier 2 renders an Acting-Supervisor Hub
 *           (`01. CEO giao · 02. Leader chấm`) with a 1-click `+ Bật Trưởng phòng` action.
 * - Tier 3: Specialist Agents (`is_department_head=false`) reporting directly under their Department Head,
 *           with separated hands-on WIP vs umbrella `phong` coordination count.
 */
export function buildOrgTreeFromRoster(
  roster: readonly RosterRoleItem[],
  trustRoster: readonly TrustRosterItem[],
  tasks: readonly OfficeTaskItem[],
  includeStandby = false,
): OrgNode[] {
  const sourceRoles = includeStandby ? [...roster] : roster.filter((r) => r.active !== false);
  if (sourceRoles.length === 0) return [];

  const trustBySlug = new Map<string, TrustRosterItem>();
  for (const t of trustRoster) {
    trustBySlug.set(t.agent_slug.toLowerCase(), t);
  }

  // Separate umbrella `phong` tickets (which delegated `con` children) and queued/upstream-waiting tickets from live WIP
  const parentCodesWithChildren = new Set<string>();
  const doneTaskCodes = new Set<string>();
  for (const task of tasks) {
    if (task.parent_task_code) {
      parentCodesWithChildren.add(task.parent_task_code);
    }
    if (task.status === 'done') {
      doneTaskCodes.add(task.task_code);
    }
  }

  const directTaskCountBySlug = new Map<string, number>();
  const queuedTaskCountBySlug = new Map<string, number>();
  const coordTaskCountBySlug = new Map<string, number>();
  for (const task of tasks) {
    const st = (task.status || '').trim().toLowerCase();
    if (FINISHED_TASK_STATUSES.has(st)) continue;
    const slug = (task.assignee_slug ?? '').toLowerCase();
    if (!slug) continue;
    const isUmbrellaPhong =
      task.ticket_type === 'phong' && parentCodesWithChildren.has(task.task_code);
    const isQueuedOrWaiting =
      QUEUED_TASK_STATUSES.has(st) ||
      (!ATTENTION_TASK_STATUSES.has(st) &&
        st !== 'in_progress' &&
        st !== 'working' &&
        Boolean(task.depends_on_code) &&
        !doneTaskCodes.has(task.depends_on_code!));
    if (isUmbrellaPhong) {
      coordTaskCountBySlug.set(slug, (coordTaskCountBySlug.get(slug) ?? 0) + 1);
    } else if (isQueuedOrWaiting) {
      queuedTaskCountBySlug.set(slug, (queuedTaskCountBySlug.get(slug) ?? 0) + 1);
    } else {
      directTaskCountBySlug.set(slug, (directTaskCountBySlug.get(slug) ?? 0) + 1);
    }
  }

  const ceoRole =
    sourceRoles.find((r) => r.slug === 'ceo' || r.slug === 'chief-of-staff') ?? sourceRoles[0];
  const ceoTrust = trustBySlug.get(ceoRole.slug.toLowerCase());

  const deptNames: string[] = [...CANONICAL_SIX_DEPARTMENTS.filter((d) => d !== 'Ban Điều Hành')];
  for (const r of sourceRoles) {
    const dept = (r.department_name || '').trim();
    if (dept && dept !== 'Ban Điều Hành' && !deptNames.includes(dept)) {
      deptNames.push(dept);
    }
  }

  const execMembers = sourceRoles.filter(
    (r) => r.slug !== ceoRole.slug && (r.department_name || '').trim() === 'Ban Điều Hành',
  );

  const tier2Nodes: OrgNode[] = [];

  for (const member of execMembers) {
    const tr = trustBySlug.get(member.slug.toLowerCase());
    const isActive = member.active !== false;
    const directCount = directTaskCountBySlug.get(member.slug.toLowerCase()) ?? 0;
    tier2Nodes.push({
      id: `role:${member.slug}`,
      name: formatRoleDisplayName(member.slug, member.display_name),
      role: 'Ban Điều Hành',
      status: isActive ? 'active' : 'standby',
      meta: {
        slug: member.slug,
        departmentName: 'Ban Điều Hành',
        model: member.model ?? 'opus',
        tierType: 'department_head',
        roleTier: member.tier ?? 'core',
        trustLevel: tr?.trust_level ?? 1,
        trustLabel: tr?.trust_label ?? 'Lv.1',
        activeTaskCount: directCount,
        wipOverloaded: directCount >= WIP_OVERLOAD_THRESHOLD,
        seatUid: readSeatUid(member),
        active: isActive,
      },
      reports: [],
    });
  }

  const buildSpecialistNode = (m: RosterRoleItem, deptName: string): OrgNode => {
    const tr = trustBySlug.get(m.slug.toLowerCase());
    const isActive = m.active !== false;
    const directCount = directTaskCountBySlug.get(m.slug.toLowerCase()) ?? 0;
    const queuedCount = queuedTaskCountBySlug.get(m.slug.toLowerCase()) ?? 0;
    return {
      id: `role:${m.slug}`,
      name: formatRoleDisplayName(m.slug, m.display_name),
      role: m.is_department_head ? 'Trưởng phòng AI (Dự bị)' : 'Chuyên viên thực thi',
      status: !isActive ? 'standby' : directCount > 0 ? 'working' : 'ready',
      meta: {
        slug: m.slug,
        departmentName: deptName,
        model: m.model ?? 'sonnet',
        tierType: 'role',
        roleTier: m.tier ?? 'core',
        trustLevel: tr?.trust_level ?? 1,
        trustLabel: tr?.trust_label ?? 'Lv.1',
        activeTaskCount: directCount,
        queuedTaskCount: queuedCount,
        wipOverloaded: directCount >= WIP_OVERLOAD_THRESHOLD,
        seatUid: readSeatUid(m),
        active: isActive,
      },
      reports: [],
    };
  };

  for (const deptName of deptNames) {
    const members = sourceRoles
      .filter((r) => r.slug !== ceoRole.slug && (r.department_name || '').trim() === deptName)
      .sort((a, b) => {
        const aActive = a.active !== false ? 0 : 1;
        const bActive = b.active !== false ? 0 : 1;
        if (aActive !== bActive) return aActive - bActive;
        const aHead = a.is_department_head ? 0 : 1;
        const bHead = b.is_department_head ? 0 : 1;
        return aHead - bHead;
      });
    if (members.length === 0) continue;

    // Look for an ACTIVE Department Head first (or standby head when includeStandby=true & no active members)
    const activeHead = members.find((m) => m.is_department_head && m.active !== false);
    const standbyHeadInFullRoster = roster.find(
      (r) =>
        r.slug !== ceoRole.slug &&
        (r.department_name || '').trim() === deptName &&
        r.is_department_head &&
        r.active === false,
    );

    if (activeHead) {
      // Option A: Active Department Head sits directly at Tier 2! Never duplicated in `reports`!
      const subordinates = members.filter((m) => m.slug !== activeHead.slug);
      const activeSubCount = subordinates.filter((m) => m.active !== false).length;
      const headTr = trustBySlug.get(activeHead.slug.toLowerCase());
      const headDirectTasks = directTaskCountBySlug.get(activeHead.slug.toLowerCase()) ?? 0;
      const headQueuedTasks = queuedTaskCountBySlug.get(activeHead.slug.toLowerCase()) ?? 0;
      const headCoordTasks = coordTaskCountBySlug.get(activeHead.slug.toLowerCase()) ?? 0;
      const subTasksTotal = subordinates.reduce(
        (acc, m) => acc + (directTaskCountBySlug.get(m.slug.toLowerCase()) ?? 0),
        0,
      );

      const roleSubtitle =
        activeSubCount > 0
          ? `Trưởng phòng · Phân việc & chấm chéo ${activeSubCount} chuyên viên`
          : subordinates.length > 0
            ? `Trưởng phòng · ${subordinates.length} chuyên viên dự bị`
            : 'Trưởng phòng · Phụ trách trực tiếp mảng';

      tier2Nodes.push({
        id: `role:${activeHead.slug}`,
        name: formatRoleDisplayName(activeHead.slug, activeHead.display_name),
        role: roleSubtitle,
        status: headDirectTasks > 0 || subTasksTotal > 0 ? 'working' : 'ready',
        meta: {
          slug: activeHead.slug,
          departmentName: deptName,
          model: activeHead.model ?? 'opus',
          tierType: 'department_head',
          roleTier: activeHead.tier ?? 'core',
          trustLevel: headTr?.trust_level ?? 1,
          trustLabel: headTr?.trust_label ?? 'Lv.1',
          activeTaskCount: headDirectTasks,
          queuedTaskCount: headQueuedTasks,
          coordTaskCount: headCoordTasks,
          subordinateTaskCount: subTasksTotal,
          wipOverloaded: headDirectTasks >= WIP_OVERLOAD_THRESHOLD,
          seatUid: readSeatUid(activeHead),
          active: true,
        },
        reports: subordinates.map((m) => buildSpecialistNode(m, deptName)),
      });
    } else if (members.length === 1 && members[0].is_department_head) {
      // Standby department with only its standby head (when "Hiện vai dự bị" is ON)
      const onlyHead = members[0];
      const headTr = trustBySlug.get(onlyHead.slug.toLowerCase());
      tier2Nodes.push({
        id: `role:${onlyHead.slug}`,
        name: formatRoleDisplayName(onlyHead.slug, onlyHead.display_name),
        role: 'Trưởng phòng AI · Đang tắt dự bị',
        status: 'standby',
        meta: {
          slug: onlyHead.slug,
          departmentName: deptName,
          model: onlyHead.model ?? 'opus',
          tierType: 'department_head',
          roleTier: onlyHead.tier ?? 'module',
          trustLevel: headTr?.trust_level ?? 1,
          trustLabel: headTr?.trust_label ?? 'Lv.1',
          activeTaskCount: 0,
          seatUid: readSeatUid(onlyHead),
          active: false,
        },
        reports: [],
      });
    } else {
      // Headless Department Safe Fallback (e.g. `Kinh doanh` when `11. Sản Phẩm & Đào Tạo` is off):
      // Shows transparent Acting-Supervisor Hub (`CEO giao · Leader chấm`) + 1-click Enable Head button!
      const subTasksTotal = members.reduce(
        (acc, m) => acc + (directTaskCountBySlug.get(m.slug.toLowerCase()) ?? 0),
        0,
      );
      const visibleMembers = standbyHeadInFullRoster
        ? members.filter((m) => m.slug !== standbyHeadInFullRoster.slug)
        : members;

      tier2Nodes.push({
        id: `dept:${deptName}`,
        name: `Phòng ${deptName}`,
        role: 'Chưa bật Trưởng phòng · 01. CEO giao & 02. Leader chấm',
        status: subTasksTotal > 0 ? 'working' : 'ready',
        meta: {
          slug: standbyHeadInFullRoster?.slug ?? deptName,
          departmentName: deptName,
          tierType: 'acting_department',
          activeTaskCount: 0,
          subordinateTaskCount: subTasksTotal,
          standbyHeadSlug: standbyHeadInFullRoster?.slug,
          standbyHeadName: standbyHeadInFullRoster
            ? formatRoleDisplayName(
                standbyHeadInFullRoster.slug,
                standbyHeadInFullRoster.display_name,
              )
            : undefined,
          active: true,
        },
        reports: visibleMembers.map((m) => buildSpecialistNode(m, deptName)),
      });
    }
  }

  const ceoDirectTasks = directTaskCountBySlug.get(ceoRole.slug.toLowerCase()) ?? 0;

  return [
    {
      id: `role:${ceoRole.slug}`,
      name: formatRoleDisplayName(ceoRole.slug, ceoRole.display_name),
      role: 'Cửa nhận mục tiêu 6 dòng · Chia việc cho các Trưởng phòng',
      status: 'active',
      meta: {
        slug: ceoRole.slug,
        departmentName: 'Ban Điều Hành',
        model: ceoRole.model ?? 'opus',
        tierType: 'executive',
        roleTier: ceoRole.tier ?? 'core',
        trustLevel: ceoTrust?.trust_level ?? 5,
        trustLabel: ceoTrust?.trust_label ?? 'Lv.5',
        activeTaskCount: ceoDirectTasks,
        seatUid: readSeatUid(ceoRole),
        active: true,
      },
      reports: tier2Nodes,
    },
  ];
}

// typescript ~5.9 / src/portal-v2/components/org-chart/orgChartLayout.ts / Adapted from paperclipai/paperclip (MIT)
import { CANONICAL_SIX_DEPARTMENTS } from '../../../crm/crmTypes.js';
import type {
  OfficeTaskItem,
  RosterRoleItem,
  TrustRosterItem,
} from '../../../vn/vnOfficeDrawerHelpers.js';

export interface OrgNodeMeta {
  slug: string;
  departmentName: string;
  model?: string;
  tierType?: 'executive' | 'department' | 'role';
  roleTier?: string;
  trustLevel?: number;
  trustLabel?: string;
  activeTaskCount?: number;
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
  leaderWidth: 308,
  leaderHeight: 152,
  managerWidth: 276,
  managerHeight: 144,
  memberWidth: 262,
  memberHeight: 150,
  gap: 32,
  rowGap: 48,
  deptGap: 40,
  levelGap: 68,
  padding: 24,
  fitZoomMax: 0.95,
};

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
 * Hierarchical tree layout (Paperclip MIT adapted):
 * - Top departments sit side-by-side horizontally under Executive Root with `deptGap`.
 * - Leaf roles inside a department pack into a clean 2-column sub-grid with `gap` & `rowGap`
 *   so multi-row connectors travel down the center gutter without crossing any card.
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
    const leader = reports.length > 0 || node.meta.tierType === 'department';
    const tier: 1 | 2 | 3 =
      node.meta.tierType === 'executive' || depth === 0
        ? 1
        : node.meta.tierType === 'department' || leader
          ? 2
          : 3;

    const width = tier === 1 ? g.leaderWidth : tier === 2 ? g.managerWidth : g.memberWidth;
    const height = tier === 1 ? g.leaderHeight : tier === 2 ? g.managerHeight : g.memberHeight;

    const childBlocks = reports.map((child) => build(child, depth + 1));

    let children: Block;
    if (tier === 1) {
      // Departments sit in one clean horizontal row under CEO so no connector crosses a middle block
      children = packGrid(childBlocks, Math.max(1, childBlocks.length), g.deptGap, g.levelGap);
    } else {
      // Leaf AI staff inside a department pack in at most 2 columns so the center gutter stays clear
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

function buildRoundedOrthogonalPath(points: ReadonlyArray<{ x: number; y: number }>, radius = 8): string {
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

/**
 * Orthogonal reporting connectors with rounded corners.
 * Multi-row leaf grids route down the parent's center X (which sits cleanly in the
 * horizontal gutter between the 2 leaf columns) and branch horizontally in the row gap
 * directly above each row, so lines NEVER cut through row-1 cards.
 */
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
        // Deeper row in 2-col leaf grid: travel down parentCenterX (the center gutter
        // between col 0 and col 1), then turn horizontally in the rowGap above this row!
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

function readSeatUid(role: RosterRoleItem): string | undefined {
  const raw = role.visual_profile?.seat_uid;
  return typeof raw === 'string' && raw.length > 0 ? raw : undefined;
}

/** Build VanPhongAI hierarchical AI Organization Tree: Executive Root -> Departments -> AI Roles. */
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

  const openTaskCountBySlug = new Map<string, number>();
  for (const task of tasks) {
    if (task.status === 'done') continue;
    const slug = (task.assignee_slug ?? '').toLowerCase();
    if (slug) {
      openTaskCountBySlug.set(slug, (openTaskCountBySlug.get(slug) ?? 0) + 1);
    }
  }

  const ceoRole =
    sourceRoles.find((r) => r.slug === 'ceo' || r.slug === 'chief-of-staff') ?? sourceRoles[0];
  const ceoTrust = trustBySlug.get(ceoRole.slug.toLowerCase());

  const deptNames: string[] = [
    ...CANONICAL_SIX_DEPARTMENTS.filter((d) => d !== 'Ban Điều Hành'),
  ];
  for (const r of sourceRoles) {
    const dept = (r.department_name || '').trim();
    if (dept && dept !== 'Ban Điều Hành' && !deptNames.includes(dept)) {
      deptNames.push(dept);
    }
  }

  const execMembers = sourceRoles.filter(
    (r) => r.slug !== ceoRole.slug && (r.department_name || '').trim() === 'Ban Điều Hành',
  );

  const deptNodes: OrgNode[] = [];

  for (const member of execMembers) {
    const tr = trustBySlug.get(member.slug.toLowerCase());
    const isActive = member.active !== false;
    deptNodes.push({
      id: `role:${member.slug}`,
      name: member.display_name,
      role: 'Ban Điều Hành',
      status: isActive ? 'active' : 'standby',
      meta: {
        slug: member.slug,
        departmentName: 'Ban Điều Hành',
        model: member.model ?? 'opus',
        tierType: 'role',
        roleTier: member.tier ?? 'core',
        trustLevel: tr?.trust_level ?? 1,
        trustLabel: tr?.trust_label ?? 'Lv.1',
        activeTaskCount: openTaskCountBySlug.get(member.slug.toLowerCase()) ?? 0,
        seatUid: readSeatUid(member),
        active: isActive,
      },
      reports: [],
    });
  }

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

    const head = members.find((m) => m.is_department_head);
    const deptTaskCount = members.reduce(
      (acc, m) => acc + (openTaskCountBySlug.get(m.slug.toLowerCase()) ?? 0),
      0,
    );

    deptNodes.push({
      id: `dept:${deptName}`,
      name: deptName,
      role: head ? `Trưởng khối: ${head.display_name}` : `${members.length} Nhân sự AI`,
      status: 'active',
      meta: {
        slug: head?.slug ?? deptName,
        departmentName: deptName,
        tierType: 'department',
        activeTaskCount: deptTaskCount,
        active: true,
      },
      reports: members.map((m) => {
        const tr = trustBySlug.get(m.slug.toLowerCase());
        const isActive = m.active !== false;
        return {
          id: `role:${m.slug}`,
          name: m.display_name,
          role: m.is_department_head ? 'Trưởng phòng AI' : 'Chuyên viên AI',
          status: !isActive
            ? 'standby'
            : (openTaskCountBySlug.get(m.slug.toLowerCase()) ?? 0) > 0
              ? 'working'
              : 'ready',
          meta: {
            slug: m.slug,
            departmentName: deptName,
            model: m.model ?? 'sonnet',
            tierType: 'role',
            roleTier: m.tier ?? 'core',
            trustLevel: tr?.trust_level ?? 1,
            trustLabel: tr?.trust_label ?? 'Lv.1',
            activeTaskCount: openTaskCountBySlug.get(m.slug.toLowerCase()) ?? 0,
            seatUid: readSeatUid(m),
            active: isActive,
          },
          reports: [],
        };
      }),
    });
  }

  return [
    {
      id: `role:${ceoRole.slug}`,
      name: ceoRole.display_name,
      role: 'Ban Điều Hành · Đứng đầu Hệ thống AI',
      status: 'active',
      meta: {
        slug: ceoRole.slug,
        departmentName: 'Ban Điều Hành',
        model: ceoRole.model ?? 'opus',
        tierType: 'executive',
        roleTier: ceoRole.tier ?? 'core',
        trustLevel: ceoTrust?.trust_level ?? 5,
        trustLabel: ceoTrust?.trust_label ?? 'Lv.5',
        activeTaskCount: openTaskCountBySlug.get(ceoRole.slug.toLowerCase()) ?? 0,
        seatUid: readSeatUid(ceoRole),
        active: true,
      },
      reports: deptNodes,
    },
  ];
}

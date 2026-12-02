// typescript ~5.9 / src/portal-v2/components/org-chart/orgChartLayout.ts / Adapted from paperclipai/paperclip (MIT)
import { extractSeatUid } from '@v2/api/portalApi.js';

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
  levelGap: number;
  padding: number;
  sparsePadding: number;
  fitZoomMax: number;
  sparseFitZoomMax: number;
}

export const DEFAULT_ORG_GEOMETRY: ChartGeometry = {
  leaderWidth: 276,
  leaderHeight: 112,
  managerWidth: 248,
  managerHeight: 96,
  memberWidth: 238,
  memberHeight: 108,
  gap: 24,
  levelGap: 60,
  padding: 40,
  sparsePadding: 48,
  fitZoomMax: 1.0,
  sparseFitZoomMax: 1.05,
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

function pack(blocks: Block[], columns: number, gap: number): Block {
  const rows: Block[][] = [];
  for (let i = 0; i < blocks.length; i += columns) {
    rows.push(blocks.slice(i, i + columns));
  }
  const width = Math.max(
    0,
    ...rows.map((row) => row.reduce((sum, b) => sum + b.width, 0) + (row.length - 1) * gap),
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
      x += block.width + gap;
    }
    y += Math.max(...row.map((b) => b.height)) + gap;
  }
  return { roots, width, height: Math.max(0, y - gap) };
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

/** Pack three fixed card tiers; keep source traversal and packing passes bounded (Paperclip MIT). */
export function layoutOrganization(
  roots: OrgNode[],
  viewport: { width: number; height: number },
  g: ChartGeometry = DEFAULT_ORG_GEOMETRY,
): Block & { maxFitZoom: number } {
  let count = 0;
  const snapshot = (node: OrgNode): OrgNode => {
    count++;
    const { reports, ...fields } = node;
    return { ...fields, reports: reports.map(snapshot) };
  };
  const source = roots.map(snapshot);
  const density = Math.min(1, Math.max(0, (count - 4) / 8));
  const padding = g.sparsePadding + (g.padding - g.sparsePadding) * density;
  const maxFitZoom = g.sparseFitZoomMax + (g.fitZoomMax - g.sparseFitZoomMax) * density;
  if (!source.length) return { roots: [], width: 0, height: 0, maxFitZoom };

  const availableWidth = Math.max(1, viewport.width - g.padding);
  const availableHeight = Math.max(1, viewport.height - g.padding);
  const fitScale = (block: Block) =>
    Math.min(availableWidth / block.width, availableHeight / block.height, maxFitZoom);

  const arrange = (columns: number): Block => {
    const build = (node: OrgNode, depth: number): Block => {
      const reports = node.reports;
      const leader = reports.length > 0;
      const tier: 1 | 2 | 3 = !leader ? 3 : depth === 0 ? 1 : 2;
      const width =
        tier === 1 ? g.leaderWidth : tier === 2 ? g.managerWidth : g.memberWidth;
      const height =
        tier === 1 ? g.leaderHeight : tier === 2 ? g.managerHeight : g.memberHeight;
      const childBlocks = reports.map((child) => build(child, depth + 1));
      const teams = childBlocks.filter((block) => block.roots[0].leader);
      const members = childBlocks.filter((block) => !block.roots[0].leader);
      const branches =
        teams.length && members.length ? [...teams, pack(members, 1, g.gap)] : childBlocks;
      const children = pack(branches, columns, g.gap);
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
    const candidate = pack(
      source.map((root) => build(root, 0)),
      columns,
      g.levelGap,
    );
    return {
      ...candidate,
      width: candidate.width + padding * 2,
      height: candidate.height + padding * 2,
    };
  };

  let best = arrange(1);
  let bestScore = -Infinity;
  for (let columns = 1; columns <= 6; columns++) {
    const candidate = columns === 1 ? best : arrange(columns);
    const scale = fitScale(candidate);
    const coverage =
      (candidate.width * candidate.height * scale * scale) /
      Math.max(1, viewport.width * viewport.height);
    const score = scale * (0.8 + coverage * 0.2);
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  best.roots.forEach((root) => {
    shift(root, padding, padding);
    resolvePositions(root);
  });
  return { ...best, maxFitZoom };
}

export interface ReportingRoute {
  parent: LayoutNode;
  child: LayoutNode;
  points: Array<{ x: number; y: number }>;
  path: string;
}

/** Orthogonal reporting connectors with dedicated horizontal tracks (Paperclip MIT). */
export function routeReportingEdges(roots: LayoutNode[], gap: number): ReportingRoute[] {
  const routes: ReportingRoute[] = [];
  const visit = (parent: LayoutNode) => {
    if (parent.children.length === 0) return;
    const bottom = parent.y + parent.height;
    const firstRow = Math.min(...parent.children.map((child) => child.y));
    const midY = bottom + (firstRow - bottom) / 2;
    const parentCenterX = parent.x + parent.width / 2;

    for (const child of parent.children) {
      const childCenterX = child.x + child.width / 2;
      const points =
        child.y >= firstRow - gap
          ? [
              { x: parentCenterX, y: bottom },
              { x: parentCenterX, y: midY },
              { x: childCenterX, y: midY },
              { x: childCenterX, y: child.y },
            ]
          : [
              { x: parentCenterX, y: bottom },
              { x: childCenterX, y: child.y },
            ];
      routes.push({
        parent,
        child,
        points,
        path: points.map((p, i) => `${i ? 'L' : 'M'} ${p.x} ${p.y}`).join(' '),
      });
    }
    parent.children.forEach(visit);
  };
  roots.forEach(visit);
  return routes;
}

/** Build VanPhongAI hierarchical AI Organization Tree: Executive Root -> Departments -> Active AI Roles. */
export function buildOrgTreeFromRoster(
  roster: readonly RosterRoleItem[],
  trustRoster: readonly TrustRosterItem[],
  tasks: readonly OfficeTaskItem[],
): OrgNode[] {
  const activeRoles = roster.filter((r) => r.active !== false);
  if (activeRoles.length === 0) return [];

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
    activeRoles.find((r) => r.slug === 'ceo' || r.slug === 'chief-of-staff') ?? activeRoles[0];
  const ceoTrust = trustBySlug.get(ceoRole.slug.toLowerCase());

  const deptNames = [
    ...CANONICAL_SIX_DEPARTMENTS.filter((d) => d !== 'Ban Điều Hành'),
  ];
  for (const r of activeRoles) {
    const dept = (r.department_name || '').trim();
    if (dept && dept !== 'Ban Điều Hành' && !deptNames.includes(dept)) {
      deptNames.push(dept);
    }
  }

  const execMembers = activeRoles.filter(
    (r) => r.slug !== ceoRole.slug && (r.department_name || '').trim() === 'Ban Điều Hành',
  );

  const deptNodes: OrgNode[] = [];

  for (const member of execMembers) {
    const tr = trustBySlug.get(member.slug.toLowerCase());
    deptNodes.push({
      id: `role:${member.slug}`,
      name: member.display_name,
      role: 'Ban Điều Hành',
      status: 'active',
      meta: {
        slug: member.slug,
        departmentName: 'Ban Điều Hành',
        model: member.model ?? 'opus',
        tierType: 'role',
        roleTier: member.tier ?? 'core',
        trustLevel: tr?.trust_level ?? 1,
        trustLabel: tr?.trust_label ?? 'Lv.1',
        activeTaskCount: openTaskCountBySlug.get(member.slug.toLowerCase()) ?? 0,
        seatUid: extractSeatUid(member.visual_profile),
      },
      reports: [],
    });
  }

  for (const deptName of deptNames) {
    const members = activeRoles.filter(
      (r) => r.slug !== ceoRole.slug && (r.department_name || '').trim() === deptName,
    );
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
      },
      reports: members.map((m) => {
        const tr = trustBySlug.get(m.slug.toLowerCase());
        return {
          id: `role:${m.slug}`,
          name: m.display_name,
          role: m.is_department_head ? 'Trưởng phòng AI' : 'Chuyên viên AI',
          status: (openTaskCountBySlug.get(m.slug.toLowerCase()) ?? 0) > 0 ? 'working' : 'ready',
          meta: {
            slug: m.slug,
            departmentName: deptName,
            model: m.model ?? 'sonnet',
            tierType: 'role',
            roleTier: m.tier ?? 'core',
            trustLevel: tr?.trust_level ?? 1,
            trustLabel: tr?.trust_label ?? 'Lv.1',
            activeTaskCount: openTaskCountBySlug.get(m.slug.toLowerCase()) ?? 0,
            seatUid: extractSeatUid(m.visual_profile),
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
        seatUid: extractSeatUid(ceoRole.visual_profile),
      },
      reports: deptNodes,
    },
  ];
}

// ── Structured Executive Command Tree (Zero Truncation, Zero Crossing Lines) ──

export interface StructuredRoleMember {
  slug: string;
  code: string | null;
  title: string;
  rawDisplayName: string;
  departmentName: string;
  isDepartmentHead: boolean;
  tier: string;
  model: string;
  active: boolean;
  trustLevel: number;
  trustLabel: string;
  activeTaskCount: number;
  skillsCount: number;
  seatUid?: string;
}

export type DepartmentAccentKey = 'blue' | 'rose' | 'amber' | 'emerald' | 'cyan' | 'violet';

export interface StructuredDepartmentBranch {
  name: string;
  accent: DepartmentAccentKey;
  activeCount: number;
  standbyCount: number;
  activeTaskCount: number;
  members: StructuredRoleMember[];
}

export interface StructuredOrgTree {
  ceo: StructuredRoleMember | null;
  executivePeers: StructuredRoleMember[];
  departments: StructuredDepartmentBranch[];
  totalActiveCount: number;
  totalStandbyCount: number;
}

const DEPT_ACCENTS: Record<string, DepartmentAccentKey> = {
  'Chiến lược & Nội dung': 'blue',
  'Hình ảnh & Video': 'rose',
  'Quảng cáo & Số liệu': 'amber',
  'Kinh doanh': 'emerald',
  'Kỹ thuật': 'cyan',
};

export function splitRoleNumberAndTitle(rawName: string): { code: string | null; title: string } {
  const clean = (rawName || '').trim();
  const m = clean.match(/^(\d{1,2})\.\s*(.+)$/);
  if (m) {
    return { code: m[1].padStart(2, '0'), title: m[2].trim() };
  }
  return { code: null, title: clean };
}

export function buildStructuredOrgTree(
  roster: readonly RosterRoleItem[],
  trustRoster: readonly TrustRosterItem[],
  tasks: readonly OfficeTaskItem[],
): StructuredOrgTree {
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

  const toMember = (r: RosterRoleItem): StructuredRoleMember => {
    const tr = trustBySlug.get(r.slug.toLowerCase());
    const { code, title } = splitRoleNumberAndTitle(r.display_name || r.slug);
    return {
      slug: r.slug,
      code,
      title: title || r.slug,
      rawDisplayName: r.display_name || r.slug,
      departmentName: (r.department_name || 'Chuyên môn').trim(),
      isDepartmentHead: Boolean(r.is_department_head),
      tier: r.tier || 'core',
      model: (r.model || 'sonnet').toLowerCase(),
      active: r.active !== false,
      trustLevel: tr?.trust_level ?? 1,
      trustLabel: tr?.trust_label ?? 'Lv.1',
      activeTaskCount: openTaskCountBySlug.get(r.slug.toLowerCase()) ?? 0,
      skillsCount: Array.isArray(r.default_skills) ? r.default_skills.length : 0,
      seatUid: extractSeatUid(r.visual_profile),
    };
  };

  const allMembers = roster.map(toMember);
  const ceo =
    allMembers.find((m) => m.slug === 'ceo' || m.slug === 'chief-of-staff') ??
    allMembers.find((m) => m.departmentName === 'Ban Điều Hành') ??
    allMembers[0] ??
    null;

  const executivePeers = allMembers.filter(
    (m) => ceo && m.slug !== ceo.slug && m.departmentName === 'Ban Điều Hành',
  );

  const deptOrder: string[] = [
    ...CANONICAL_SIX_DEPARTMENTS.filter((d) => d !== 'Ban Điều Hành'),
  ];
  for (const m of allMembers) {
    if (
      ceo &&
      m.slug !== ceo.slug &&
      m.departmentName !== 'Ban Điều Hành' &&
      !deptOrder.includes(m.departmentName)
    ) {
      deptOrder.push(m.departmentName);
    }
  }

  const sortMembers = (list: StructuredRoleMember[]): StructuredRoleMember[] => {
    return [...list].sort((a, b) => {
      if (a.active !== b.active) return a.active ? -1 : 1;
      if (a.isDepartmentHead !== b.isDepartmentHead) return a.isDepartmentHead ? -1 : 1;
      const numA = a.code ? Number(a.code) : 999;
      const numB = b.code ? Number(b.code) : 999;
      if (numA !== numB) return numA - numB;
      return a.title.localeCompare(b.title, 'vi');
    });
  };

  const departments: StructuredDepartmentBranch[] = deptOrder.map((deptName) => {
    const rawMembers = allMembers.filter(
      (m) => (!ceo || m.slug !== ceo.slug) && m.departmentName === deptName,
    );
    const members = sortMembers(rawMembers);
    const activeCount = members.filter((m) => m.active).length;
    const standbyCount = members.filter((m) => !m.active).length;
    const activeTaskCount = members.reduce((sum, m) => sum + m.activeTaskCount, 0);

    return {
      name: deptName,
      accent: DEPT_ACCENTS[deptName] ?? 'violet',
      activeCount,
      standbyCount,
      activeTaskCount,
      members,
    };
  });

  return {
    ceo,
    executivePeers: sortMembers(executivePeers),
    departments,
    totalActiveCount: allMembers.filter((m) => m.active).length,
    totalStandbyCount: allMembers.filter((m) => !m.active).length,
  };
}

// typescript ~5.9 / pixel-office/webview-ui/test/portalV2DualOrgAndContainers.test.tsx / vitest
import { KanbanBoard } from '@v2/components/kanban/KanbanBoard.js';
import {
  computePinchZoom,
  OrgChartCanvas,
} from '@v2/components/org-chart/OrgChartCanvas.js';
import {
  OrgOutlineTree,
  resolveDefaultOrgDisplayMode,
} from '@v2/components/org-chart/OrgOutlineTree.js';
import { KnowledgeBackupPage } from '@v2/features/knowledge-backup/KnowledgeBackupPage.js';
import { OverviewPage } from '@v2/features/overview/OverviewPage.js';
import type { PortalV2Context } from '@v2/PortalV2App.js';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

const SAMPLE_ROSTER = [
  {
    slug: 'ceo',
    display_name: '01. CEO / Trợ Lý Điều Hành',
    department_name: 'Ban Điều Hành',
    is_department_head: true,
    tier: 'core',
    model: 'opus',
    active: true,
    visual_profile: { seat_uid: 'seat-staff-01' },
  },
  {
    slug: 'leader',
    display_name: '02. Trưởng Phòng Chiến Lược',
    department_name: 'Chiến lược & Nội dung',
    is_department_head: true,
    tier: 'core',
    model: 'opus',
    active: true,
    visual_profile: { seat_uid: 'seat-staff-02' },
  },
  {
    slug: 'facebook-ads',
    display_name: '09. Quảng Cáo Facebook',
    department_name: 'Quảng cáo & Số liệu',
    is_department_head: false,
    tier: 'module',
    model: 'sonnet',
    active: false,
    visual_profile: { seat_uid: 'seat-module-12' },
  },
];

const SAMPLE_TRUST = [
  {
    agent_slug: 'ceo',
    display_name: '01. CEO / Trợ Lý Điều Hành',
    block_name: 'Ban Điều Hành',
    trust_level: 5,
    trust_label: 'Lv.5 · Tự trị',
    consecutive_pass_streak: 12,
    clean_days_streak: 10,
    total_done_tasks: 20,
    total_demotions: 0,
    peer_reviewer: 'ceo',
  },
];

function createStubContext(): PortalV2Context {
  return {
    v4State: {
      roster_preset: 'modular_v5',
      roster: SAMPLE_ROSTER.filter((r) => r.active),
      trust_roster: SAMPLE_TRUST,
      tasks: [
        {
          task_code: 'TSK-301',
          goal_title: 'Chiến dịch Mùa Hè',
          title: 'Thiết kế trang đích ưu đãi combo',
          assignee_slug: 'leader',
          reviewer_slug: 'ceo',
          status: 'in_progress',
        },
      ],
      decisions: [],
      pending_decisions_count: 0,
      wiki_status: [
        {
          page_name: 'ho-so-doanh-nghiep.md',
          owner_role: 'ceo',
          exists: true,
          approval_status: 'VERIFIED',
          missing_data_count: 0,
        },
      ],
    },
    overview: { ok: true, stats: { active_memories: 5 }, handoffs: [] },
    fullRoster: SAMPLE_ROSTER,
    skillsCatalog: [],
    workspaces: [],
    activeCompanySlug: 'vanphong-ai',
    pendingQuestions: [],
    backupStatus: null,
    retrospective: null,
    onRefresh: async () => {},
    onNotifyCeoCommand: vi.fn(),
    onNavigateSection: vi.fn(),
    onJumpToAgentDesk: vi.fn(),
    onAnswerQuestion: async () => {},
  };
}

describe('Stage 4 — Dual-Mode OrgChart (Outline <-> 2D Canvas + MiniMap + Pinch) & @container Pages', () => {
  it('switches OrgChart default mode at 720px container width and clamps 2-finger pinch zoom', () => {
    expect(resolveDefaultOrgDisplayMode(360, null)).toBe('outline');
    expect(resolveDefaultOrgDisplayMode(680, null)).toBe('outline');
    expect(resolveDefaultOrgDisplayMode(720, null)).toBe('canvas');
    expect(resolveDefaultOrgDisplayMode(1280, null)).toBe('canvas');
    expect(resolveDefaultOrgDisplayMode(390, 'canvas')).toBe('canvas');
    expect(resolveDefaultOrgDisplayMode(1280, 'outline')).toBe('outline');

    expect(computePinchZoom(0.8, 100, 150)).toBe(1.2);
    expect(computePinchZoom(1.2, 100, 200)).toBe(1.4);
    expect(computePinchZoom(0.5, 200, 50)).toBe(0.35);
  });

  it('renders 1-thumb collapsible OrgOutlineTree with zero text truncation and renders MiniMap on 2D OrgChartCanvas', () => {
    const outlineHtml = renderToStaticMarkup(
      <OrgOutlineTree
        roster={SAMPLE_ROSTER}
        trustRoster={SAMPLE_TRUST}
        tasks={[]}
        defaultShowStandby
        onJumpToDesk={vi.fn()}
        onToggleRole={vi.fn()}
      />,
    );
    expect(outlineHtml).toContain('data-testid="v2-org-outline-tree"');
    expect(outlineHtml).toContain('01. CEO / Trợ Lý Điều Hành');
    expect(outlineHtml).toContain('02. Trưởng Phòng Chiến Lược');
    expect(outlineHtml).toContain('09. Quảng Cáo Facebook');
    expect(outlineHtml).not.toContain('truncate');

    const canvasHtml = renderToStaticMarkup(
      <OrgChartCanvas
        roster={SAMPLE_ROSTER}
        trustRoster={SAMPLE_TRUST}
        tasks={[]}
        onJumpToDesk={vi.fn()}
      />,
    );
    expect(canvasHtml).toContain('data-testid="org-chart-minimap"');
  });

  it('renders @container grids on OverviewPage, Kanban column quick-jump pills, and compact Wiki file-picker trigger', () => {
    const ctx = createStubContext();
    const overviewHtml = renderToStaticMarkup(<OverviewPage ctx={ctx} />);
    expect(overviewHtml).toContain('@3xl/main:grid-cols-4');

    const kanbanHtml = renderToStaticMarkup(
      <KanbanBoard tasks={ctx.v4State?.tasks ?? []} onSelectTask={vi.fn()} />,
    );
    expect(kanbanHtml).toContain('data-testid="kanban-column-jump-bar"');

    const wikiHtml = renderToStaticMarkup(<KnowledgeBackupPage ctx={ctx} />);
    expect(wikiHtml).toContain('data-testid="wiki-mobile-picker-btn"');
    expect(wikiHtml).toContain('@3xl/main:grid-cols-12');
  });
});

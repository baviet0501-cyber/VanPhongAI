// typescript ~5.9 / pixel-office/webview-ui/test/portalV2CoreComponents.test.tsx / vitest
import { DecisionResolverCard } from '@v2/components/decisions/DecisionResolverCard.js';
import { RedLaneApprovalCard } from '@v2/components/decisions/RedLaneApprovalCard.js';
import {
  buildFileTree,
  parseFrontmatter,
  WorkspaceFileTree,
} from '@v2/components/file-tree/WorkspaceFileTree.js';
import {
  classifyKanbanDropIntent,
  groupTasksIntoKanbanColumns,
  KanbanBoard,
  resolveTaskKanbanColumn,
} from '@v2/components/kanban/KanbanBoard.js';
import { CompanySwitcher } from '@v2/components/layout/CompanySwitcher.js';
import { OrgChartCanvas } from '@v2/components/org-chart/OrgChartCanvas.js';
import {
  buildOrgTreeFromRoster,
  DEFAULT_ORG_GEOMETRY,
  flattenLayout,
  layoutOrganization,
  routeReportingEdges,
} from '@v2/components/org-chart/orgChartLayout.js';
import {
  buildPaginationTokens,
  PaginationBar,
} from '@v2/components/ui/pagination-bar.js';
import { SidebarProvider } from '@v2/components/ui/sidebar.js';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

describe('Portal v2 extracted MIT components (shadcn-admin + paperclip + kaneo)', () => {
  it('computes non-overlapping OrgChart tree & connector edges for 6 departments without human attendance fields', () => {
    const roster = [
      {
        slug: 'ceo',
        display_name: '01. CEO / Điều Hành',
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
        slug: 'content',
        display_name: '04. Content & Đa Kênh',
        department_name: 'Chiến lược & Nội dung',
        is_department_head: false,
        tier: 'core',
        model: 'sonnet',
        active: true,
        visual_profile: { seat_uid: 'seat-staff-03' },
      },
    ];
    const trust = [
      {
        agent_slug: 'ceo',
        display_name: '01. CEO / Điều Hành',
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
    const roots = buildOrgTreeFromRoster(roster, trust, []);
    expect(roots.length).toBeGreaterThan(0);

    const layout = layoutOrganization(roots, { width: 1280, height: 720 }, DEFAULT_ORG_GEOMETRY);
    expect(layout.roots.length).toBeGreaterThan(0);
    const edges = routeReportingEdges(layout.roots, DEFAULT_ORG_GEOMETRY.gap);
    expect(edges.length).toBeGreaterThan(0);
    expect(edges[0].path).toContain('M ');

    const html = renderToStaticMarkup(
      <OrgChartCanvas
        roster={[
          ...roster,
          {
            slug: 'facebook-ads',
            display_name: '09. Quảng Cáo Facebook',
            department_name: 'Quảng cáo & Số liệu',
            is_department_head: true,
            tier: 'module',
            model: 'sonnet',
            active: false,
            visual_profile: { seat_uid: 'seat-module-12' },
          },
        ]}
        trustRoster={trust}
        tasks={[]}
        defaultShowStandby
        onJumpToDesk={vi.fn()}
        onToggleRole={vi.fn()}
      />,
    );
    const fourMemberRoster = [
      ...roster,
      {
        slug: 'research',
        display_name: '03. Nghiên Cứu Thị Trường',
        department_name: 'Chiến lược & Nội dung',
        is_department_head: false,
        tier: 'core',
        model: 'opus',
        active: true,
      },
      {
        slug: 'social-care',
        display_name: '06. Chăm Sóc Mạng Xã Hội',
        department_name: 'Chiến lược & Nội dung',
        is_department_head: false,
        tier: 'core',
        model: 'haiku',
        active: true,
      },
    ];
    const multiRowRoots = buildOrgTreeFromRoster(fourMemberRoster, trust, []);
    const multiRowLayout = layoutOrganization(
      multiRowRoots,
      { width: 1280, height: 760 },
      DEFAULT_ORG_GEOMETRY,
    );
    const nodes = flattenLayout(multiRowLayout.roots);
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i];
        const b = nodes[j];
        const overlapsWithClearance =
          a.x < b.x + b.width + 24 &&
          a.x + a.width + 24 > b.x &&
          a.y < b.y + b.height + 24 &&
          a.y + a.height + 24 > b.y;
        expect(overlapsWithClearance).toBe(false);
      }
    }

    expect(html).not.toContain('truncate');
    expect(html).toContain('01. CEO / Điều Hành');
    expect(html).toContain('02. Trưởng Phòng Chiến Lược');
    expect(html).toContain('04. Content &amp; Đa Kênh');
    expect(html).toContain('09. Quảng Cáo Facebook');
    expect(html).toContain('Quảng cáo &amp; Số liệu');
    expect(html).not.toContain('Chấm công');
    expect(html).not.toContain('Bảng lương');
  });

  it('groups VanPhongAI tasks into 5 Kaneo Kanban columns and moves tasks cleanly', () => {
    const tasks = [
      {
        task_code: 'TSK-01',
        goal_title: 'Mục tiêu Trà',
        title: 'Nghiên cứu đối thủ ngành Trà',
        assignee_slug: 'nghien-cuu',
        assignee_name: '03. Nghiên Cứu',
        reviewer_slug: 'leader',
        status: 'pending',
        review_score: null,
        requires_ceo_approval: 0,
      },
      {
        task_code: 'TSK-02',
        goal_title: 'Mục tiêu Video',
        title: 'Dựng 3 video ngắn 1080x1920',
        assignee_slug: 'san-xuat',
        assignee_name: '08. Sản Xuất',
        reviewer_slug: 'media',
        status: 'awaiting_ceo',
        review_score: 9,
        requires_ceo_approval: 1,
      },
    ];
    const columns = groupTasksIntoKanbanColumns(tasks);
    expect(columns).toHaveLength(5);
    expect(columns[0].tasks.map((t) => t.task_code)).toContain('TSK-01');
    expect(columns[3].tasks.map((t) => t.task_code)).toContain('TSK-02');

    // Guarded AI Pipeline drop intent checks:
    const step2Locked = {
      ...tasks[0],
      task_code: 'TSK-03',
      depends_on_code: 'TSK-01',
    };
    const allTasks = [...tasks, step2Locked];

    // 1. Locked dependency cannot be forced into in_progress before prerequisite is done
    expect(classifyKanbanDropIntent(step2Locked, 'pending', 'in_progress', allTasks).kind).toBe(
      'blocked',
    );
    // 2. Unlocked task can be activated into in_progress
    expect(classifyKanbanDropIntent(tasks[0], 'pending', 'in_progress', allTasks).kind).toBe(
      'direct_move',
    );
    // 3. Skipping AI self-check into peer_reviewed without draft is blocked
    expect(classifyKanbanDropIntent(tasks[0], 'in_progress', 'peer_reviewed', allTasks).kind).toBe(
      'blocked',
    );
    // 4. Pulling back from awaiting_approval / peer_reviewed / done to in_progress triggers CEO revision request
    expect(
      classifyKanbanDropIntent(tasks[1], 'awaiting_approval', 'in_progress', allTasks).kind,
    ).toBe('request_revision');
    // 5. Dropping onto done opens the guarded verification gate modal instead of silent status flip
    expect(classifyKanbanDropIntent(tasks[1], 'awaiting_approval', 'done', allTasks).kind).toBe(
      'open_gate_modal',
    );

    const html = renderToStaticMarkup(
      <KanbanBoard tasks={tasks} onSelectTask={vi.fn()} onGuardedAction={vi.fn()} />,
    );
    expect(resolveTaskKanbanColumn('not_started')).toBe('pending');
    expect(resolveTaskKanbanColumn('needs_revision')).toBe('in_progress');
    expect(resolveTaskKanbanColumn('review')).toBe('peer_reviewed');
    expect(resolveTaskKanbanColumn('awaiting_ops')).toBe('awaiting_approval');
    expect(resolveTaskKanbanColumn('blocked')).toBe('awaiting_approval');
    expect(html).toContain('TSK-01');
    expect(html).toContain('TSK-02');
    expect(html).toContain('Mới giao');
    expect(html).toContain('Chờ CEO / URL Live');
    expect(html).toContain('data-testid="kanban-card-TSK-01"');
    expect(html).toContain('@[920px]/main:grid-cols-5');
  });

  it('renders Paperclip DecisionResolverCard (Claude Cowork AskUserQuestion) and RedLaneApprovalCard', () => {
    const qHtml = renderToStaticMarkup(
      <DecisionResolverCard
        batch={{
          question_id: 'Q-900',
          session_id: 'sess-1',
          role_slug: 'content',
          role_title: '04. Content & Đa Kênh',
          status: 'pending',
          questions: [
            {
              header: 'Giọng văn mở bán',
              question: 'Chọn hướng tiêu đề cho chiến dịch Tết?',
              multiSelect: false,
              options: [
                { label: 'Đi thẳng con số tiết kiệm', description: 'Tăng tỷ lệ đọc 3 giây đầu' },
                { label: 'Kể chuyện khách hàng thật', description: 'Tăng tin cậy dài hạn' },
              ],
            },
          ],
        }}
        onSubmit={vi.fn()}
        onDelegateToClaude={vi.fn()}
      />,
    );
    expect(qHtml).toContain('Chọn hướng tiêu đề cho chiến dịch Tết?');
    expect(qHtml).toContain('Đi thẳng con số tiết kiệm');
    expect(qHtml).toContain('Giao quyền Claude tự quyết');

    const decHtml = renderToStaticMarkup(
      <RedLaneApprovalCard
        decision={{
          id: 'DEC-261202-09',
          department: 'ADS',
          proposal: 'Xin bật ngân sách thử nghiệm 2.000.000đ',
          state: 'pending',
        }}
        onApprove={vi.fn()}
        onReject={vi.fn()}
      />,
    );
    expect(decHtml).toContain('DEC-261202-09');
    expect(decHtml).toContain('Xin bật ngân sách thử nghiệm 2.000.000đ');
  });

  it('builds Paperclip WorkspaceFileTree and renders shadcn-admin CompanySwitcher inside SidebarProvider', () => {
    const nodes = buildFileTree({
      'wiki/ho-so-doanh-nghiep.md': true,
      '.claude/skills/bai-dang-mang-xa-hoi/SKILL.md': true,
      'HO-SO-CAI-TIEN-LUONG.md': true,
    });
    expect(nodes.length).toBe(3);

    const parsed = parseFrontmatter(
      '---\nname: bai-dang\ndescription: Chống văn mẫu\n---\n# Nội dung',
    );
    expect(parsed?.data.name).toBe('bai-dang');

    const treeHtml = renderToStaticMarkup(
      <WorkspaceFileTree
        nodes={nodes}
        selectedFile="wiki/ho-so-doanh-nghiep.md"
        expandedDirs={new Set(['wiki', '.claude', '.claude/skills'])}
        onToggleDir={vi.fn()}
        onSelectFile={vi.fn()}
        fileBadges={{
          'wiki/ho-so-doanh-nghiep.md': { label: 'VERIFIED', status: 'ok' },
        }}
      />,
    );
    expect(treeHtml).toContain('ho-so-doanh-nghiep.md');
    expect(treeHtml).toContain('VERIFIED');

    const switcherHtml = renderToStaticMarkup(
      <SidebarProvider>
        <CompanySwitcher
          workspaces={[
            {
              slug: 'tra-viet',
              display_name: 'Công Ty Trà Việt',
              industry_template: 'an-uong',
              status: 'active',
            },
          ]}
          activeSlug="tra-viet"
          onSwitchCompany={vi.fn()}
        />
      </SidebarProvider>,
    );
    expect(switcherHtml).toContain('Công Ty Trà Việt');
  });

  it('computes ellipsis pagination tokens and prevents Kanban DOM blowout when columns grow large', () => {
    expect(buildPaginationTokens(1, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(buildPaginationTokens(1, 10)).toEqual([1, 2, 'ellipsis-right', 10]);
    expect(buildPaginationTokens(5, 10)).toEqual([
      1,
      'ellipsis-left',
      4,
      5,
      6,
      'ellipsis-right',
      10,
    ]);
    expect(buildPaginationTokens(10, 10)).toEqual([1, 'ellipsis-left', 9, 10]);

    const barHtml = renderToStaticMarkup(
      <PaginationBar
        page={2}
        totalPages={6}
        totalItems={65}
        rangeStart={13}
        rangeEnd={24}
        pageSize={12}
        pageSizeOptions={[12, 24, 48]}
        unitLabel="kỹ năng"
        testId="skills-catalog-pagination"
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
      />,
    );
    expect(barHtml).toContain('data-testid="skills-catalog-pagination"');
    expect(barHtml).toContain('13–24');
    expect(barHtml).toContain('65');
    expect(barHtml).toContain('kỹ năng');

    const manyDoneTasks = Array.from({ length: 22 }, (_, idx) => ({
      task_code: `TSK-DONE-${String(idx + 1).padStart(2, '0')}`,
      goal_title: 'Chiến dịch Q4',
      title: `Bài viết hoàn tất số ${idx + 1}`,
      assignee_slug: 'content',
      assignee_name: '04. Content',
      reviewer_slug: 'leader',
      status: 'done',
      review_score: 9,
      requires_ceo_approval: 0,
    }));

    const highVolumeKanbanHtml = renderToStaticMarkup(
      <KanbanBoard tasks={manyDoneTasks} onSelectTask={vi.fn()} onGuardedAction={vi.fn()} />,
    );
    expect(highVolumeKanbanHtml).toContain('TSK-DONE-01');
    expect(highVolumeKanbanHtml).toContain('TSK-DONE-08');
    // Page 1 caps at 8 cards per column instead of rendering all 22 into DOM
    expect(highVolumeKanbanHtml).not.toContain('TSK-DONE-09');
    expect(highVolumeKanbanHtml).toContain('data-testid="kanban-col-pagination-done"');
    expect(highVolumeKanbanHtml).toContain('1–8');
    expect(highVolumeKanbanHtml).toContain('22');
  });
});

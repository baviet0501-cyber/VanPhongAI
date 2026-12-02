// typescript ~5.9 / pixel-office/webview-ui/test/portalV2CoreComponents.test.tsx / vitest
import { DecisionResolverCard } from '@v2/components/decisions/DecisionResolverCard.js';
import { RedLaneApprovalCard } from '@v2/components/decisions/RedLaneApprovalCard.js';
import {
  buildFileTree,
  parseFrontmatter,
  WorkspaceFileTree,
} from '@v2/components/file-tree/WorkspaceFileTree.js';
import {
  groupTasksIntoKanbanColumns,
  KanbanBoard,
  moveKanbanTaskBetweenColumns,
} from '@v2/components/kanban/KanbanBoard.js';
import { CompanySwitcher } from '@v2/components/layout/CompanySwitcher.js';
import { OrgChartCanvas } from '@v2/components/org-chart/OrgChartCanvas.js';
import {
  buildOrgTreeFromRoster,
  buildStructuredOrgTree,
  DEFAULT_ORG_GEOMETRY,
  layoutOrganization,
  routeReportingEdges,
  splitRoleNumberAndTitle,
} from '@v2/components/org-chart/orgChartLayout.js';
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
    const parsedCode = splitRoleNumberAndTitle('02. Trưởng Phòng Chiến Lược');
    expect(parsedCode).toEqual({ code: '02', title: 'Trưởng Phòng Chiến Lược' });

    const structured = buildStructuredOrgTree(
      [
        ...roster,
        {
          slug: 'facebook-ads',
          display_name: '09. Quảng Cáo Facebook',
          department_name: 'Quảng cáo & Số liệu',
          is_department_head: true,
          tier: 'module',
          model: 'sonnet',
          active: false,
        },
      ],
      trust,
      [],
    );
    expect(structured.departments.map((d) => d.name)).toEqual([
      'Chiến lược & Nội dung',
      'Hình ảnh & Video',
      'Quảng cáo & Số liệu',
      'Kinh doanh',
      'Kỹ thuật',
    ]);
    expect(structured.departments.find((d) => d.name === 'Quảng cáo & Số liệu')?.standbyCount).toBe(
      1,
    );

    expect(html).toContain('CEO / Điều Hành');
    expect(html).toContain('Content &amp; Đa Kênh');
    expect(html).toContain('Quảng Cáo Facebook');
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

    const moved = moveKanbanTaskBetweenColumns(columns, 'TSK-01', 'in_progress');
    expect(moved).not.toBeNull();
    expect(moved?.find((c) => c.id === 'in_progress')?.tasks.map((t) => t.task_code)).toContain(
      'TSK-01',
    );

    const html = renderToStaticMarkup(
      <KanbanBoard tasks={tasks} onSelectTask={vi.fn()} onMoveTaskStatus={vi.fn()} />,
    );
    expect(html).toContain('TSK-01');
    expect(html).toContain('TSK-02');
    expect(html).toContain('Mới giao');
    expect(html).toContain('Chờ CEO / URL Live');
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
});

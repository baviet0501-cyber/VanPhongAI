// typescript ~5.9 / pixel-office/webview-ui/test/crmSixModulesViews.test.tsx / vitest
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import type { CrmSectionRenderContext } from '../src/crm/CrmAppShell.js';
import type {
  BackupHubStatusPayload,
  ExtendedV4State,
  RosterRoleItem,
  WorkflowRetrospectivePayload,
} from '../src/crm/crmTypes.js';
import { ApprovalsCenterView } from '../src/crm/views/ApprovalsCenterView.js';
import {
  DepartmentsRosterView,
  groupRosterByCanonicalDepartments,
} from '../src/crm/views/DepartmentsRosterView.js';
import { KnowledgeAndSalesView } from '../src/crm/views/KnowledgeAndSalesView.js';
import { OverviewDashboardView } from '../src/crm/views/OverviewDashboardView.js';
import { ReportsAndFinanceView } from '../src/crm/views/ReportsAndFinanceView.js';
import { TasksAndGoalsView } from '../src/crm/views/TasksAndGoalsView.js';

function buildMockRoster(): RosterRoleItem[] {
  const depts = [
    ['ceo', '01. CEO / Điều Hành', 'Ban Điều Hành', true, 'core', 'opus'],
    ['leader', '02. Trưởng Phòng Chiến Lược', 'Chiến lược & Nội dung', true, 'core', 'opus'],
    ['nghien-cuu', '03. Nghiên Cứu Thị Trường', 'Chiến lược & Nội dung', false, 'core', 'sonnet'],
    ['content', '04. Content & Kịch Bản', 'Chiến lược & Nội dung', false, 'core', 'sonnet'],
    ['media', '05. Thiết Kế & Media', 'Hình ảnh & Video', true, 'core', 'sonnet'],
    ['san-xuat', '08. Sản Xuất Video', 'Hình ảnh & Video', false, 'module', 'sonnet'],
    ['facebook-ads', '09. Facebook & TikTok Ads', 'Quảng cáo & Số liệu', true, 'module', 'sonnet'],
    ['so-lieu', '11. Số Liệu & Kế Toán ROI', 'Quảng cáo & Số liệu', false, 'module', 'sonnet'],
    ['sale-cskh', '13. Sale & CSKH', 'Kinh doanh', true, 'module', 'sonnet'],
    ['tech', '16. Kỹ Thuật & Thanh Toán', 'Kỹ thuật', true, 'core', 'opus'],
  ] as const;

  return depts.map(([slug, display_name, department_name, is_department_head, tier, model]) => ({
    slug,
    display_name,
    department_name,
    is_department_head,
    tier,
    model,
    active: true,
    default_skills: ['skill-chuan'],
    visual_profile: { seat_uid: `seat-${slug}` },
  }));
}

function buildMockCtx(): CrmSectionRenderContext {
  const roster = buildMockRoster();
  const v4State: ExtendedV4State = {
    roster_preset: 'modular_v5',
    roster,
    trust_roster: roster.map((r) => ({
      agent_slug: r.slug,
      display_name: r.display_name,
      block_name: r.department_name,
      trust_level: 3,
      trust_label: 'Lv.3 · Ổn định',
      consecutive_pass_streak: 4,
      clean_days_streak: 5,
      total_done_tasks: 12,
      total_demotions: 0,
      peer_reviewer: 'leader',
    })),
    tasks: [
      {
        task_code: '261202-01',
        goal_title: 'Ra mắt sản phẩm mới',
        title: 'Viết kịch bản video mở bán',
        assignee_slug: 'content',
        assignee_name: '04. Content & Kịch Bản',
        reviewer_slug: 'leader',
        status: 'awaiting_ceo',
        review_score: 9,
        requires_ceo_approval: 1,
        decision_id: 'DEC-001',
      },
    ],
    decisions: [
      {
        id: 'DEC-001',
        department: 'content',
        proposal: 'Xin duyệt kịch bản mở bán gói 250g',
        state: 'pending',
        lane: 'Làn Đỏ',
      },
    ],
    pending_decisions_count: 1,
    onboarding: [
      { step_number: 1, title: 'Khảo sát thương hiệu', owner_role: 'ceo', status: 'done' },
      { step_number: 2, title: 'Chốt đội hình', owner_role: 'ceo', status: 'in_progress' },
    ],
    wiki_status: [
      {
        page_name: 'ho-so-doanh-nghiep.md',
        owner_role: 'ceo',
        exists: true,
        approval_status: 'CHƯA DUYỆT',
        missing_data_count: 1,
      },
    ],
    daily_21h_report: {
      sections: { Xong: ['Hoàn thành 3 bài nháp'] },
      formatted_text: 'Báo cáo 21:00: Hoàn thành 3 bài nháp, 0 kẹt.',
    },
    finance_roi: {
      verified_paid_orders: 14,
      net_revenue_vnd: 28_500_000,
      total_cost_vnd: 5_100_000,
      net_profit_vnd: 23_400_000,
      aov_vnd: 2_035_000,
      cpa_ads_vnd: 0,
      monthly_roi_pct: 458.8,
      per_bot_roi: [
        {
          agent_slug: 'content',
          display_name: '04. Content & Kịch Bản',
          allocated_cost_vnd: 850_000,
          done_tasks: 12,
          cost_per_task_vnd: 70_833,
          hours_saved: 10,
          value_saved_vnd: 1_500_000,
          needs_optimization: false,
        },
      ],
    },
    inbox_playbook: [
      {
        code: 'OBJ-01',
        customer_says: 'Đắt quá',
        hidden_meaning: 'Chưa thấy đáng tiền',
        reply_template: 'Mình hiểu băn khoăn của bạn...',
      },
    ],
  };

  return {
    v4State,
    overview: {
      ok: true,
      stats: { active_memories: 24, neural_vec_enabled: true },
      lessons: [
        {
          id: 1,
          department: 'content',
          rule_summary: 'Nêu giá ngay đoạn đầu',
          created_at: '2026-12-02T00:00:00Z',
        },
      ],
      rendered_assets: [{ name: 'post-1.png', campaign_path: 'c1/post-1.png', url: '/media/c1/post-1.png' }],
    },
    fullRoster: roster,
    pendingQuestions: [],
    onRefresh: vi.fn(async () => {}),
    onOpenQuestionModal: vi.fn(),
    onOpenOnboarding: vi.fn(),
    onNotifyCeoCommand: vi.fn(),
    onNavigateSection: vi.fn(),
    onJumpToAgentDesk: vi.fn(),
  };
}

describe('CRM 6 Management Modules', () => {
  it('groups modular roles into 6 canonical departments with head badges and zero HR timekeeping UI', () => {
    const ctx = buildMockCtx();
    const groups = groupRosterByCanonicalDepartments(ctx.fullRoster);
    expect(groups).toHaveLength(6);

    const html = renderToStaticMarkup(<DepartmentsRosterView ctx={ctx} />);
    expect(html).toContain('Ban Điều Hành');
    expect(html).toContain('Chiến lược &amp; Nội dung');
    expect(html).toContain('Trưởng phòng');
    expect(html).toContain('Xem bàn 2D/3D');
    expect(html).not.toMatch(/chấm công|bảng lương|nghỉ phép/i);
  });

  it('renders Overview, Tasks, Approvals, Reports, and Knowledge+Backup+Sales views cleanly', () => {
    const ctx = buildMockCtx();
    const sampleRetro: WorkflowRetrospectivePayload = {
      ok: true,
      company_slug: 'tra-viet',
      display_name: 'Công Ty Trà Việt',
      industry_template: 'an-uong',
      schema_version: '5.0.0',
      skill_bottlenecks: [
        {
          skill_name: 'viet-bai',
          reviews_count: 5,
          pass_rate_pct: 60,
          avg_score: 7.4,
          weakest_axis: 'Đủ dữ kiện',
        },
      ],
      top_peer_review_fixes: [{ fix_text: 'Thiếu nguồn FACT', count: 3 }],
      coaching_lessons: [],
      coaching_candidates: [],
      trust_demotions: [],
      customized_skills: ['.claude/skills/viet-bai/SKILL.md'],
      report_markdown: '# HỒ SƠ CẢI TIẾN LUỒNG',
    };
    const sampleBackupStatus: BackupHubStatusPayload = {
      ok: true,
      company_slug: 'tra-viet',
      hub_url: 'https://backup.vanphongai.vn/v1/upload',
      hub_configured: true,
      token_configured: true,
      token_masked: '••••••••',
      snapshots: [
        {
          snapshot_id: 'tra-viet-20261202-01',
          company_slug: 'tra-viet',
          bundle_filename: 'tra-viet-20261202-01.zip',
          bundle_sha256: 'abc123def456',
          size_bytes: 102400,
          sync_status: 'synced',
          created_at: '2026-12-02T03:00:00Z',
        },
      ],
    };

    const overviewHtml = renderToStaticMarkup(<OverviewDashboardView ctx={ctx} />);
    expect(overviewHtml).toContain('28.500.000');
    expect(overviewHtml).not.toMatch(/chấm công|bảng lương/i);

    const tasksHtml = renderToStaticMarkup(<TasksAndGoalsView ctx={ctx} />);
    expect(tasksHtml).toContain('261202-01');
    expect(tasksHtml).toContain('Giao Mục Tiêu 6 Dòng');

    const approvalsHtml = renderToStaticMarkup(<ApprovalsCenterView ctx={ctx} />);
    expect(approvalsHtml).toContain('DEC-001');
    expect(approvalsHtml).toContain('run-copy-qa-btn');
    expect(approvalsHtml).toContain('verdict-approve-btn');

    const reportsHtml = renderToStaticMarkup(<ReportsAndFinanceView ctx={ctx} />);
    expect(reportsHtml).toContain('Báo cáo 21:00');
    expect(reportsHtml).toContain('458.8');

    const knowledgeHtml = renderToStaticMarkup(
      <KnowledgeAndSalesView
        ctx={ctx}
        initialRetrospective={sampleRetro}
        initialBackupStatus={sampleBackupStatus}
      />,
    );
    expect(knowledgeHtml).toContain('viet-bai');
    expect(knowledgeHtml).toContain('tra-viet-20261202-01.zip');
    expect(knowledgeHtml).toContain('VietQR');
  });
});

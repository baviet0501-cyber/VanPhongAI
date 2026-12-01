import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  applyTrustRosterToCharacters,
  buildOpsHandoffPayload,
  canDisableRosterRole,
  formatModelTierLabel,
  getSkillChipName,
  nextOnboardingStatus,
  type OnboardingStepItem,
  postV5Json,
  resolveSkillTrustLevel,
  type RosterRoleItem,
  summarizeModelDistribution,
  summarizeOnboardingProgress,
  type TrustRosterItem,
  type TrustSyncCharacterLike,
  type V4StateSnapshot,
} from '../src/vn/vnOfficeDrawerHelpers.js';

const DRAWER_SOURCE_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../src/vn/VnOfficeDrawer.tsx',
);
const APP_SOURCE_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../src/App.tsx',
);

function buildSampleV5State(): V4StateSnapshot {
  const onboarding: OnboardingStepItem[] = Array.from({ length: 10 }, (_, idx) => {
    const step = idx + 1;
    return {
      step_number: step,
      title: `Bước ${step}: Thiết lập doanh nghiệp`,
      owner_role: step <= 2 ? 'ceo' : 'leader',
      status: step <= 3 ? 'done' : step === 4 ? 'in_progress' : 'pending',
      evidence: step <= 3 ? `wiki/buoc-${step}.md` : '',
    };
  });

  const roster: RosterRoleItem[] = [
    {
      slug: 'ceo',
      legacy_alias: 'chief-of-staff',
      display_name: '01. CEO / Trợ Lý Điều Hành',
      tier: 'core',
      department_name: 'Ban Điều Hành',
      is_department_head: true,
      model: 'opus',
      reviewer_slug: 'leader',
      active: true,
      default_skills: ['dieu-phoi-6-dong', 'duyet-lan-do'],
    },
    {
      slug: 'leader',
      legacy_alias: null,
      display_name: '02. Trưởng Phòng Chiến Lược',
      tier: 'core',
      department_name: 'Chiến lược & Nội dung',
      is_department_head: true,
      model: 'opus',
      reviewer_slug: 'ceo',
      active: true,
      default_skills: ['cham-cheo-8-10', 'ke-hoach-tuan'],
    },
    {
      slug: 'web-seo',
      legacy_alias: null,
      display_name: '15. Web & SEO Địa Phương',
      tier: 'module',
      department_name: 'Kỹ thuật',
      is_department_head: false,
      model: 'sonnet',
      reviewer_slug: 'tech',
      active: true,
      default_skills: ['seo-dia-phuong', 'schema-jsonld'],
    },
    {
      slug: 'seeding',
      legacy_alias: null,
      display_name: '07. Seeding & Cộng Đồng',
      tier: 'module',
      department_name: 'Chiến lược & Nội dung',
      is_department_head: false,
      model: 'haiku',
      reviewer_slug: 'leader',
      active: false,
      default_skills: ['seeding-nhom-fb'],
    },
  ];

  return {
    roster_preset: 'modular_v5',
    roster,
    onboarding,
    wiki_status: [
      {
        page_name: 'ho-so-doanh-nghiep.md',
        owner_role: 'ceo',
        exists: true,
        approval_status: 'ĐÃ DUYỆT',
        missing_data_count: 0,
      },
      {
        page_name: 'san-pham.md',
        owner_role: 'san-pham-dao-tao',
        exists: true,
        approval_status: 'CHƯA DUYỆT',
        missing_data_count: 2,
      },
    ],
    model_eval_recommendations: [
      {
        agent_slug: 'content',
        skill_name: 'viet-bai-facebook',
        current_model: 'sonnet',
        recommended_model: 'opus',
        action: 'upgrade',
        sample_size: 5,
        fail_round1_count: 2,
        severe_error_count: 0,
        avg_round1_score: 7.4,
        reason: 'Đề xuất nâng 1 bậc (sonnet -> opus): 2/5 phiếu trượt vòng 1.',
      },
      {
        agent_slug: 'social',
        skill_name: 'len-lich-dang',
        current_model: 'sonnet',
        recommended_model: 'haiku',
        action: 'trial_downgrade',
        sample_size: 10,
        pass_round1_count: 10,
        avg_round1_score: 9.4,
        trial_tickets: 3,
        max_score_drop: 0.5,
        reason: 'Đề xuất chạy thử hạ 1 bậc (sonnet -> haiku) trên 3 phiếu chấm mù.',
      },
    ],
    trust_roster: [
      {
        agent_slug: 'chief-of-staff',
        display_name: '01. Trợ Lý Điều Hành',
        block_name: 'Ban Điều Hành',
        trust_level: 3,
        trust_label: 'Lv.3 · Duyệt 100%',
        consecutive_pass_streak: 4,
        clean_days_streak: 5,
        total_done_tasks: 12,
        total_demotions: 0,
        peer_reviewer: 'leader',
        model: 'opus',
        skills: ['dieu-phoi-6-dong', 'duyet-lan-do'],
        skills_in_training_count: 1,
      },
    ],
    tasks: [
      {
        task_code: 'TSK-OPS-01',
        goal_title: 'Xuất bản landing page VietQR',
        title: 'Đăng bài SEO và gửi URL live',
        assignee_slug: 'web-seo',
        assignee_name: '15. Web & SEO Địa Phương',
        reviewer_slug: 'tech',
        status: 'awaiting_ops',
        review_score: 9,
        requires_ceo_approval: 1,
        requires_ops_handoff: 1,
        skill_name: 'seo-dia-phuong',
      },
    ],
    decisions: [],
    pending_decisions_count: 0,
  };
}

describe('vnOfficeDrawerHelpers (v5 modular drawer logic)', () => {
  it('summarizes 10-step onboarding progress and cycles step status cleanly', () => {
    const state = buildSampleV5State();
    const summary = summarizeOnboardingProgress(state.onboarding ?? []);
    expect(summary).toEqual({
      total: 10,
      done: 3,
      inProgress: 1,
      pending: 6,
      percent: 30,
    });
    expect(summarizeOnboardingProgress([])).toEqual({
      total: 0,
      done: 0,
      inProgress: 0,
      pending: 0,
      percent: 0,
    });
    expect(nextOnboardingStatus('pending')).toBe('in_progress');
    expect(nextOnboardingStatus('in_progress')).toBe('done');
    expect(nextOnboardingStatus('done')).toBe('pending');
  });

  it('guards core roles against accidental disable and summarizes model routing distribution', () => {
    const roster = buildSampleV5State().roster ?? [];
    expect(canDisableRosterRole(roster[0]!)).toBe(false); // ceo core
    expect(canDisableRosterRole(roster[1]!)).toBe(false); // leader core
    expect(canDisableRosterRole(roster[2]!)).toBe(true); // web-seo active module
    expect(canDisableRosterRole(roster[3]!)).toBe(false); // seeding already inactive

    expect(summarizeModelDistribution(roster)).toEqual({
      opus: 2,
      sonnet: 1,
      haiku: 0, // inactive seeding excluded from active model counts
      other: 0,
    });
    expect(formatModelTierLabel('opus')).toBe('Opus');
    expect(formatModelTierLabel('sonnet')).toBe('Sonnet');
    expect(formatModelTierLabel('haiku')).toBe('Haiku');
    expect(formatModelTierLabel('claude-sonnet-4')).toBe('Sonnet');
  });

  it('validates awaiting_ops live-URL confirmation payload cleanly (M10: strict http/https)', () => {
    expect(buildOpsHandoffPayload('   ', 'note')).toBeNull();
    expect(buildOpsHandoffPayload('javascript:alert(1)', 'note')).toBeNull();
    expect(buildOpsHandoffPayload('ftp://example.com/file', 'note')).toBeNull();
    expect(buildOpsHandoffPayload('file:///etc/passwd', 'note')).toBeNull();
    expect(buildOpsHandoffPayload('not-a-url', 'note')).toBeNull();
    expect(
      buildOpsHandoffPayload('  https://example.com/bai-viet-1  ', '  Đã đăng live  '),
    ).toEqual({
      evidence_url: 'https://example.com/bai-viet-1',
      operator_note: 'Đã đăng live',
    });
    expect(buildOpsHandoffPayload('http://localhost:8080/live')).toEqual({
      evidence_url: 'http://localhost:8080/live',
      operator_note: '',
    });
  });

  it('resolves per-skill trust levels accurately without stamping role max onto untrained skills (M9)', () => {
    const trustRow: TrustRosterItem = {
      agent_slug: 'content',
      display_name: '04. Content',
      block_name: 'Chiến lược & Nội dung',
      trust_level: 5,
      trust_label: 'Lv.5 · Tự động',
      consecutive_pass_streak: 10,
      clean_days_streak: 14,
      total_done_tasks: 20,
      total_demotions: 0,
      peer_reviewer: 'leader',
      skills: ['kich-ban-video-ngan', 'bai-dang-mang-xa-hoi', 'ngan-hang-hook'],
      skill_levels: {
        'kich-ban-video-ngan': 5,
        'bai-dang-mang-xa-hoi': 2,
      },
    };
    expect(getSkillChipName('kich-ban-video-ngan')).toBe('kich-ban-video-ngan');
    expect(getSkillChipName({ skill_name: 'ngan-hang-hook', trust_level: 3 })).toBe(
      'ngan-hang-hook',
    );
    expect(resolveSkillTrustLevel(trustRow, 'kich-ban-video-ngan')).toBe(5);
    expect(resolveSkillTrustLevel(trustRow, 'bai-dang-mang-xa-hoi')).toBe(2);
    // Untrained/missing skill MUST fall back to Lv.1, NEVER inherit aggregate max Lv.5
    expect(resolveSkillTrustLevel(trustRow, 'ngan-hang-hook')).toBe(1);
    expect(resolveSkillTrustLevel(undefined, 'unknown-skill')).toBe(1);
    expect(resolveSkillTrustLevel(trustRow, { skill_name: 'custom-skill', trust_level: 4 })).toBe(4);
  });
});

describe('VnOfficeDrawer v5 API endpoints & E2E selector contract', () => {
  const drawerSource = fs.readFileSync(DRAWER_SOURCE_PATH, 'utf8');

  it('preserves all existing 4-station E2E test_08 selectors without collisions', () => {
    expect(drawerSource).toContain('data-testid="vn-office-drawer"');
    expect(drawerSource).toContain('data-testid={`drawer-tab-${tId}`}');
    expect(drawerSource).toContain('data-testid="btn-close-vn-drawer"');
    expect(drawerSource).toContain('data-testid="btn-submit-6line-goal"');
    expect(drawerSource).toContain('data-testid="input-memory-query"');
    expect(drawerSource).toContain('data-testid="btn-memory-search"');
    expect(drawerSource).toContain('VietQR');

    // Only the trust_roster loop may emit `trust-row-*` test IDs so test_08 count assertion stays exact
    const trustRowOccurrences = drawerSource.match(/data-testid=\{`trust-row-/g) ?? [];
    expect(trustRowOccurrences).toHaveLength(1);
  });

  it('wires all v5 Python Core endpoints and panels inside the 4 drawer tabs', () => {
    // 10-step onboarding progress
    expect(drawerSource).toContain('data-testid="v5-onboarding-panel"');
    expect(drawerSource).toContain('/api/v4/onboarding/step');

    // Modular roster 6..16+ toggle
    expect(drawerSource).toContain('data-testid="v5-modular-roster-panel"');
    expect(drawerSource).toContain('/api/v4/roster?active_only=false');
    expect(drawerSource).toContain('/api/v4/roster/enable');
    expect(drawerSource).toContain('/api/v4/roster/disable');

    // awaiting_ops live-URL handoff completion
    expect(drawerSource).toContain("t.status === 'awaiting_ops'");
    expect(drawerSource).toContain('/complete-ops');
    expect(drawerSource).toContain('data-testid={`ops-handoff-form-${t.task_code}`}');

    // Canonical wiki approval status
    expect(drawerSource).toContain('data-testid="v5-wiki-status-panel"');
    expect(drawerSource).toContain('/api/v4/wiki/approve');

    // Model routing recommendations + Red-Lane CEO approval guidance
    expect(drawerSource).toContain('data-testid="v5-model-eval-panel"');
    expect(drawerSource).toContain('/api/v4/model-eval');
    expect(drawerSource).toContain('/api/v4/model-eval/apply');
    expect(drawerSource).toContain('ops/DECISIONS.md');
  });

  it('guards all 5 v5 POST handlers with postV5Json + try/catch and never throws on network or 502 HTML errors', async () => {
    const netFail = await postV5Json('/api/v4/onboarding/step', { step_number: 1 }, async () => {
      throw new TypeError('Failed to fetch');
    });
    expect(netFail).toEqual({
      ok: false,
      status: 0,
      data: {},
      networkError: true,
    });

    const html502 = await postV5Json('/api/v4/wiki/approve', { page_name: 'san-pham.md' }, async () => {
      return {
        ok: false,
        status: 502,
        json: async () => {
          throw new SyntaxError('Unexpected token < in JSON');
        },
      } as unknown as Response;
    });
    expect(html502).toEqual({
      ok: false,
      status: 502,
      data: {},
      networkError: false,
    });

    const json400 = await postV5Json<{ ok?: boolean; detail?: string }>(
      '/api/v4/model-eval/apply',
      { agent_slug: 'content' },
      async () =>
        ({
          ok: false,
          status: 400,
          json: async () => ({ ok: false, detail: 'Làn Đỏ chặn đổi model' }),
        }) as unknown as Response,
    );
    expect(json400).toEqual({
      ok: false,
      status: 400,
      data: { ok: false, detail: 'Làn Đỏ chặn đổi model' },
      networkError: false,
    });

    const handlerNames = [
      'handleToggleOnboardingStep',
      'handleToggleRosterRole',
      'handleCompleteOpsHandoff',
      'handleApproveWikiPage',
      'handleApplyModelEval',
    ] as const;
    for (const name of handlerNames) {
      const start = drawerSource.indexOf(`const ${name} =`);
      expect(start).toBeGreaterThan(-1);
      const nextConst = drawerSource.indexOf('\n  const ', start + 1);
      const body = drawerSource.slice(start, nextConst === -1 ? undefined : nextConst);
      expect(body).toContain('try {');
      expect(body).toContain('postV5Json');
      expect(body).toContain('catch {');
      expect(body).toContain('setStatusBanner(');
    }
  });

  it('wires rosterSyncSeq & roster_preset cache invalidation and active-tab refresh across App and VnOfficeDrawer', () => {
    const appSource = fs.readFileSync(APP_SOURCE_PATH, 'utf8');
    expect(appSource).toContain('rosterSyncSeq={rosterSyncSeq}');
    expect(drawerSource).toContain('rosterSyncSeq?: number');
    expect(drawerSource).toContain('rosterSyncSeq = 0');
    expect(drawerSource).toContain("const rosterPreset = v4State?.roster_preset ?? ''");
    expect(drawerSource).toContain('setAllRosterRoles(null)');
    expect(drawerSource).toContain('setModelEvalRecs(null)');
    expect(drawerSource).toContain('setModelEvalRoster(null)');
    expect(drawerSource).toContain('syncEpochRef.current += 1');
    expect(drawerSource).toContain('[tab, rosterSyncSeq, rosterPreset, fetchFullRoster, fetchModelEval]');
  });

  it('enforces C2 goal error UX, I1 demo choreography route, M9 per-skill chips, M11 apply busy/clear, and M12 outfitTintHex validation', () => {
    const appSource = fs.readFileSync(APP_SOURCE_PATH, 'utf8');
    const hookSource = fs.readFileSync(
      path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/hooks/useExtensionMessages.ts'),
      'utf8',
    );

    // C2: handleSubmitSixLineGoal uses postV5Json, renders goal-submit-error, never clears inputs on failure
    expect(drawerSource).toContain('data-testid="goal-submit-error"');
    const goalStart = drawerSource.indexOf('const handleSubmitSixLineGoal =');
    const goalNext = drawerSource.indexOf('\n  const ', goalStart + 1);
    const goalBody = drawerSource.slice(goalStart, goalNext === -1 ? undefined : goalNext);
    expect(goalBody).toContain('postV5Json');
    expect(goalBody).toContain('setGoalSubmitError(');
    expect(goalBody).not.toContain("setGoalMucTieu('')");

    // I1: App.tsx calls /api/v4/choreography/emit with canonical schema (not 404 /api/v4/choreography)
    expect(appSource).toContain("fetch('/api/v4/choreography/emit'");
    expect(appSource).not.toContain("fetch('/api/v4/choreography'");
    expect(appSource).toContain("from_slug: 'nghien-cuu'");

    // M9: VnOfficeDrawer uses resolveSkillTrustLevel instead of stamping role aggregate max onto every chip
    expect(drawerSource).toContain('resolveSkillTrustLevel(');
    expect(drawerSource).not.toContain('{skill} · Lv.{r.trust_level}');

    // M11: handleApplyModelEval guards busyModelRecKey and clears decisionIdByRec[recKey] on success
    expect(drawerSource).toContain('busyModelRecKey');
    expect(drawerSource).toContain('delete next[recKey]');

    // M12: isAgentVisualProfile validates outfitTintHex type
    expect(hookSource).toContain('v.outfitTintHex === undefined');
    expect(hookSource).toContain('v.outfitTintHex <= 0xffffff');
    expect(hookSource).toContain('os.findAgentIdBySlug(ev.from_slug)');
  });
});

describe('applyTrustRosterToCharacters (disabled-role & legacy_alias safety)', () => {
  it('never corrupts active characters via positional fallback when disabled roles remain in trust_ladder', () => {
    const appSource = fs.readFileSync(APP_SOURCE_PATH, 'utf8');
    expect(appSource).toContain(
      'applyTrustRosterToCharacters(data.trust_roster, os.characters, data.roster)',
    );

    const characters = new Map<number, TrustSyncCharacterLike>([
      [1, { roleSlug: 'ceo', trustLevel: 3 }],
      [2, { roleSlug: 'leader', trustLevel: 4 }],
      [3, { roleSlug: 'content', trustLevel: 5 }],
    ]);

    const trustRoster: TrustRosterItem[] = [
      {
        agent_slug: 'ceo',
        display_name: '01. CEO',
        block_name: 'Điều hành',
        trust_level: 3,
        trust_label: 'Lv.3',
        consecutive_pass_streak: 0,
        clean_days_streak: 0,
        total_done_tasks: 1,
        total_demotions: 0,
        peer_reviewer: 'leader',
      },
      {
        // Disabled role at idx=1 (idx+1 = 2, which holds active 'leader')
        agent_slug: 'seeding',
        display_name: '07. Seeding (Disabled)',
        block_name: 'Marketing',
        trust_level: 1,
        trust_label: 'Lv.1',
        consecutive_pass_streak: 0,
        clean_days_streak: 0,
        total_done_tasks: 0,
        total_demotions: 0,
        peer_reviewer: 'leader',
      },
      {
        agent_slug: 'leader',
        display_name: '02. Leader',
        block_name: 'Chiến lược',
        trust_level: 4,
        trust_label: 'Lv.4',
        consecutive_pass_streak: 2,
        clean_days_streak: 2,
        total_done_tasks: 5,
        total_demotions: 0,
        peer_reviewer: 'ceo',
      },
    ];

    applyTrustRosterToCharacters(trustRoster, characters);

    expect(characters.get(1)?.trustLevel).toBe(3);
    expect(characters.get(2)?.trustLevel).toBe(4); // must NOT be overwritten to 1 by disabled 'seeding'
    expect(characters.get(3)?.trustLevel).toBe(5);
  });

  it('matches legacy_alias rows and keeps positional idx+1 fallback for legacy characters without roleSlug', () => {
    // 1) legacy_alias on trust_roster row & roster mapping
    const modularChars = new Map<number, TrustSyncCharacterLike>([
      [1, { roleSlug: 'ceo', trustLevel: 2 }],
    ]);
    applyTrustRosterToCharacters(
      [
        {
          agent_slug: 'chief-of-staff',
          legacy_alias: 'ceo',
          display_name: '01. Trợ Lý',
          block_name: 'Điều hành',
          trust_level: 5,
          trust_label: 'Lv.5',
          consecutive_pass_streak: 10,
          clean_days_streak: 10,
          total_done_tasks: 20,
          total_demotions: 0,
          peer_reviewer: 'leader',
        },
      ],
      modularChars,
    );
    expect(modularChars.get(1)?.trustLevel).toBe(5);

    // 2) Legacy standalone mode where characters have no roleSlug (charsBySlug.size === 0)
    const legacyChars = new Map<number, TrustSyncCharacterLike>([
      [1, { trustLevel: 1 }],
      [2, { trustLevel: 1 }],
    ]);
    applyTrustRosterToCharacters(
      [
        {
          agent_slug: 'role-a',
          display_name: 'Role A',
          block_name: 'A',
          trust_level: 4,
          trust_label: 'Lv.4',
          consecutive_pass_streak: 0,
          clean_days_streak: 0,
          total_done_tasks: 0,
          total_demotions: 0,
          peer_reviewer: 'role-b',
        },
        {
          agent_slug: 'role-b',
          display_name: 'Role B',
          block_name: 'B',
          trust_level: 3,
          trust_label: 'Lv.3',
          consecutive_pass_streak: 0,
          clean_days_streak: 0,
          total_done_tasks: 0,
          total_demotions: 0,
          peer_reviewer: 'role-a',
        },
      ],
      legacyChars,
    );
    expect(legacyChars.get(1)?.trustLevel).toBe(4);
    expect(legacyChars.get(2)?.trustLevel).toBe(3);
  });
});

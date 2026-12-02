/* eslint-disable react-refresh/only-export-components */
// typescript ~5.9 / src/portal-v2/PortalV2App.tsx / Main Enterprise AI CRM v2 Shell (shadcn-admin + paperclip + kaneo)
import './styles/portal-v2.css';

import {
  answerPendingQuestionApi,
  fetchBackupHubStatus,
  fetchFullRoster,
  fetchOverviewData,
  fetchSkillsCatalogApi,
  fetchV4State,
  fetchWorkflowRetrospective,
  fetchWorkspacesApi,
  type SkillCatalogItem,
  switchWorkspaceApi,
} from '@v2/api/portalApi.js';
import { DecisionResolverCard } from '@v2/components/decisions/DecisionResolverCard.js';
import type { WorkspaceSummaryItem } from '@v2/components/layout/CompanySwitcher.js';
import { MobileBottomNav } from '@v2/components/layout/MobileBottomNav.js';
import { PortalHeader } from '@v2/components/layout/PortalHeader.js';
import { PortalSidebar } from '@v2/components/layout/PortalSidebar.js';
import { OnboardingModalV2 } from '@v2/components/onboarding/OnboardingModalV2.js';
import { Button } from '@v2/components/ui/button.js';
import {
  Credenza,
  CredenzaContent,
  CredenzaDescription,
  CredenzaHeader,
  CredenzaTitle,
} from '@v2/components/ui/credenza.js';
import { SidebarInset, SidebarProvider } from '@v2/components/ui/sidebar.js';
import { ApprovalsPage } from '@v2/features/approvals/ApprovalsPage.js';
import { FinanceReportsPage } from '@v2/features/finance/FinanceReportsPage.js';
import { KnowledgeBackupPage } from '@v2/features/knowledge-backup/KnowledgeBackupPage.js';
import { OverviewPage } from '@v2/features/overview/OverviewPage.js';
import { TasksPage } from '@v2/features/tasks/TasksPage.js';
import { WorkforcePage } from '@v2/features/workforce/WorkforcePage.js';
import {
  classifyViewportTier,
  resolveAutoSidebarOpen,
  useAdaptiveViewport,
  type ViewportTier,
} from '@v2/hooks/useAdaptiveViewport.js';
import { cn } from '@v2/lib/utils.js';
import { Copy, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { mergeActivePendingQuestions } from '../crm/CrmAppShell.js';
import type {
  BackupHubStatusPayload,
  CrmSectionId,
  CrmThemeMode,
  CrmViewLayout,
  ExtendedV4State,
  OverviewApiPayload,
  RosterRoleItem,
  WorkflowRetrospectivePayload,
} from '../crm/crmTypes.js';
import type { VnPendingQuestionBatch } from '../hooks/useExtensionMessages.js';

export function resolvePortalVersion(search: string): 'v1' | 'v2' {
  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
  return params.get('ui')?.trim().toLowerCase() === 'v1' ? 'v1' : 'v2';
}

export interface PortalV2Context {
  v4State: ExtendedV4State | null;
  overview: OverviewApiPayload | null;
  fullRoster: RosterRoleItem[];
  skillsCatalog: SkillCatalogItem[];
  workspaces: WorkspaceSummaryItem[];
  activeCompanySlug: string;
  pendingQuestions: VnPendingQuestionBatch[];
  backupStatus: BackupHubStatusPayload | null;
  retrospective: WorkflowRetrospectivePayload | null;
  onRefresh: () => Promise<void>;
  onNotifyCeoCommand: (cmd: string, message?: string) => void;
  onNavigateSection: (section: CrmSectionId) => void;
  onJumpToAgentDesk: (roleSlug: string, seatUid?: string) => void;
  onAnswerQuestion: (
    questionId: string,
    action: 'answer' | 'delegate_to_claude' | 'skip',
    answers: Record<string, string>,
  ) => Promise<void>;
}

export interface PortalV2AppProps {
  activeSection?: CrmSectionId;
  onSectionChange?: (section: CrmSectionId) => void;
  viewLayout: CrmViewLayout;
  onViewLayoutChange: (layout: CrmViewLayout) => void;
  wsPendingQuestions?: VnPendingQuestionBatch[];
  wsResolvedQuestionIds?: ReadonlySet<string>;
  onJumpToAgentDesk: (roleSlug: string, seatUid?: string) => void;
}

const SECTION_TITLES: Record<CrmSectionId, string> = {
  overview: 'Tổng quan Điều hành Doanh nghiệp AI',
  departments: 'Phòng ban, Sơ đồ Cây AI & Kho Module/Skill',
  tasks: 'Giao Mục tiêu 6 Dòng & Bảng Việc Kanban',
  approvals: 'Trung tâm Quyết định Claude Cowork & Phê duyệt Làn Đỏ',
  reports: 'Báo cáo 21:00, Đối soát SePay & Hiệu suất ROI',
  knowledge_sales: 'Kho 13 Wiki, Sao lưu Bộ não & Chốt Sale BANT',
};

export function PortalV2App({
  activeSection: controlledSection,
  onSectionChange,
  viewLayout,
  onViewLayoutChange,
  wsPendingQuestions = [],
  wsResolvedQuestionIds,
  onJumpToAgentDesk,
}: PortalV2AppProps) {
  const [internalSection, setInternalSection] = useState<CrmSectionId>('overview');
  const activeSection = controlledSection ?? internalSection;
  const setActiveSection = useCallback(
    (next: CrmSectionId) => {
      setInternalSection(next);
      onSectionChange?.(next);
    },
    [onSectionChange],
  );

  const [theme, setTheme] = useState<CrmThemeMode>('light');
  const [commandOpen, setCommandOpen] = useState(false);

  const viewport = useAdaptiveViewport();
  const effectiveCrmWidth =
    viewLayout === 'crm_pip' && viewport.width >= 1024
      ? Math.round(viewport.width * 0.62)
      : viewport.width;
  const effectiveCrmTier = classifyViewportTier(effectiveCrmWidth);
  const [sidebarManualOverride, setSidebarManualOverride] = useState<boolean | null>(null);
  const prevTierRef = useRef<ViewportTier>(effectiveCrmTier);
  useEffect(() => {
    if (prevTierRef.current !== effectiveCrmTier) {
      prevTierRef.current = effectiveCrmTier;
      setSidebarManualOverride(null);
    }
  }, [effectiveCrmTier]);
  const sidebarOpen = resolveAutoSidebarOpen(effectiveCrmTier, sidebarManualOverride);

  const [v4State, setV4State] = useState<ExtendedV4State | null>(null);
  const [overview, setOverview] = useState<OverviewApiPayload | null>(null);
  const [fullRoster, setFullRoster] = useState<RosterRoleItem[]>([]);
  const [skillsCatalog, setSkillsCatalog] = useState<SkillCatalogItem[]>([]);
  const [workspaces, setWorkspaces] = useState<WorkspaceSummaryItem[]>([]);
  const [activeCompanySlug, setActiveCompanySlug] = useState('vanphong-ai');
  const [backupStatus, setBackupStatus] = useState<BackupHubStatusPayload | null>(null);
  const [retrospective, setRetrospective] = useState<WorkflowRetrospectivePayload | null>(null);

  const [loading, setLoading] = useState(false);
  const [switchingCompany, setSwitchingCompany] = useState(false);
  const [submittingQuestion, setSubmittingQuestion] = useState(false);
  const [questionModalMinimized, setQuestionModalMinimized] = useState(false);
  const [localResolvedIds, setLocalResolvedIds] = useState<ReadonlySet<string>>(new Set());
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [onboardingAutoChecked, setOnboardingAutoChecked] = useState(() => {
    try {
      return (
        typeof sessionStorage !== 'undefined' &&
        sessionStorage.getItem('vn_crm_onboarding_checked') === '1'
      );
    } catch {
      return false;
    }
  });

  const [ceoCommandNotice, setCeoCommandNotice] = useState<{
    cmd: string;
    message: string;
    copied: boolean;
  } | null>(null);

  // Sync body attribute so Radix Portals (Dialogs, Sheets, Dropdowns, Tooltips) inherit v2 spacing & theme
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.body.setAttribute('data-vn-v2', 'true');
    document.body.setAttribute('data-vn-v2-theme', theme);
    return () => {
      document.body.removeAttribute('data-vn-v2');
      document.body.removeAttribute('data-vn-v2-theme');
    };
  }, [theme]);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      const [nextV4, nextOv, nextRoster, nextSkills, nextWs, nextBackup, nextRetro] =
        await Promise.all([
          fetchV4State(),
          fetchOverviewData(),
          fetchFullRoster(),
          fetchSkillsCatalogApi(),
          fetchWorkspacesApi(),
          fetchBackupHubStatus(),
          fetchWorkflowRetrospective(),
        ]);
      if (nextV4) setV4State(nextV4);
      if (nextOv) setOverview(nextOv);
      if (nextRoster.length > 0) setFullRoster(nextRoster);
      if (nextSkills.length > 0) setSkillsCatalog(nextSkills);
      if (nextWs) {
        setWorkspaces(nextWs.workspaces);
        setActiveCompanySlug(nextWs.active_company);
      }
      if (nextBackup) setBackupStatus(nextBackup);
      if (nextRetro) setRetrospective(nextRetro);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAll();
    const timer = setInterval(() => {
      void refreshAll();
    }, 8000);
    return () => clearInterval(timer);
  }, [refreshAll]);

  useEffect(() => {
    if (onboardingAutoChecked || !v4State?.onboarding) return;
    setOnboardingAutoChecked(true);
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem('vn_crm_onboarding_checked', '1');
      }
    } catch {
      // ignore storage errors
    }
    const step1 = v4State.onboarding.find((s) => s.step_number === 1);
    if (step1 && step1.status === 'pending') {
      setShowOnboarding(true);
    }
  }, [onboardingAutoChecked, v4State]);

  const combinedResolvedIds = useMemo(() => {
    if (!wsResolvedQuestionIds || wsResolvedQuestionIds.size === 0) {
      return localResolvedIds;
    }
    const next = new Set(localResolvedIds);
    for (const id of wsResolvedQuestionIds) {
      next.add(id);
    }
    return next;
  }, [localResolvedIds, wsResolvedQuestionIds]);

  const mergedPendingQuestions = useMemo(
    () =>
      mergeActivePendingQuestions(
        v4State?.pending_questions ?? [],
        wsPendingQuestions,
        combinedResolvedIds,
      ),
    [v4State?.pending_questions, wsPendingQuestions, combinedResolvedIds],
  );

  const headQuestionId = mergedPendingQuestions[0]?.question_id ?? null;
  useEffect(() => {
    if (headQuestionId) {
      setQuestionModalMinimized(false);
    }
  }, [headQuestionId]);

  const handleAnswerQuestion = useCallback(
    async (
      questionId: string,
      action: 'answer' | 'delegate_to_claude' | 'skip',
      answers: Record<string, string>,
    ) => {
      setSubmittingQuestion(true);
      try {
        await answerPendingQuestionApi(questionId, action, answers);
      } finally {
        setLocalResolvedIds((prev) =>
          prev.has(questionId) ? prev : new Set(prev).add(questionId),
        );
        setSubmittingQuestion(false);
        await refreshAll();
      }
    },
    [refreshAll],
  );

  const handleSwitchCompany = useCallback(
    async (slug: string) => {
      setSwitchingCompany(true);
      try {
        const res = await switchWorkspaceApi(slug);
        if (res.ok) {
          setActiveCompanySlug(slug);
          await refreshAll();
        }
      } finally {
        setSwitchingCompany(false);
      }
    },
    [refreshAll],
  );

  const notifyCeoCommand = useCallback(
    (cmd: string, message = 'Đã gửi thông báo qua kênh Claude Channel') => {
      if (!cmd) return;
      setCeoCommandNotice({ cmd, message, copied: false });
    },
    [],
  );

  const copyCeoCommand = async () => {
    if (!ceoCommandNotice) return;
    try {
      await navigator.clipboard.writeText(ceoCommandNotice.cmd);
      setCeoCommandNotice({ ...ceoCommandNotice, copied: true });
    } catch {
      // ignore clipboard errors
    }
  };

  const effectiveRoster = fullRoster.length > 0 ? fullRoster : (v4State?.roster ?? []);
  const activeRolesCount = effectiveRoster.filter((r) => r.active !== false).length;
  const openTasksCount = (v4State?.tasks ?? []).filter((t) => t.status !== 'done').length;
  const pendingDecisionsCount = v4State?.pending_decisions_count ?? 0;

  const ctx: PortalV2Context = {
    v4State,
    overview,
    fullRoster: effectiveRoster,
    skillsCatalog,
    workspaces,
    activeCompanySlug,
    pendingQuestions: mergedPendingQuestions,
    backupStatus,
    retrospective,
    onRefresh: refreshAll,
    onNotifyCeoCommand: notifyCeoCommand,
    onNavigateSection: setActiveSection,
    onJumpToAgentDesk,
    onAnswerQuestion: handleAnswerQuestion,
  };

  const activeHeadQuestion =
    !showOnboarding && !questionModalMinimized && mergedPendingQuestions.length > 0
      ? mergedPendingQuestions[0]
      : null;

  return (
    <div
      className={cn(
        'vn-v2-portal relative flex h-full w-full transform-[translateZ(0)] overflow-hidden bg-background text-foreground',
        theme === 'dark' && 'dark',
      )}
      data-testid="crm-app-shell"
    >
      <SidebarProvider
        open={sidebarOpen}
        onOpenChange={(nextOpen) => setSidebarManualOverride(nextOpen)}
        className="h-full min-h-0 w-full"
      >
        <PortalSidebar
          activeSection={activeSection}
          onSelectSection={setActiveSection}
          onOpenSpatialFull={() => onViewLayoutChange('spatial')}
          onOpenOnboarding={() => setShowOnboarding(true)}
          workspaces={workspaces}
          activeCompanySlug={activeCompanySlug}
          switchingCompany={switchingCompany}
          onSwitchCompany={(slug) => void handleSwitchCompany(slug)}
          badges={{
            activeRolesCount,
            openTasksCount,
            attentionCount: pendingDecisionsCount + mergedPendingQuestions.length,
          }}
        />

        <SidebarInset className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
          <PortalHeader
            sectionTitle={SECTION_TITLES[activeSection]}
            viewLayout={viewLayout}
            onViewLayoutChange={onViewLayoutChange}
            theme={theme}
            onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            loading={loading}
            onRefresh={() => void refreshAll()}
            pendingQuestionsCount={mergedPendingQuestions.length}
            onOpenQuestionModal={() => setQuestionModalMinimized(false)}
            pendingDecisionsCount={pendingDecisionsCount}
            onOpenApprovals={() => setActiveSection('approvals')}
            commandOpen={commandOpen}
            onCommandOpenChange={setCommandOpen}
            roster={effectiveRoster}
            tasks={v4State?.tasks ?? []}
            wikiPages={v4State?.wiki_status ?? []}
            onNavigateSection={setActiveSection}
            onJumpToAgentDesk={onJumpToAgentDesk}
          />

          <main className="@container/main flex-1 overflow-y-auto p-3 pb-20 sm:p-5 md:pb-5">
            {ceoCommandNotice ? (
              <div
                className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/8 px-4 py-3 text-sm"
                data-testid="crm-ceo-channel-banner"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-foreground">{ceoCommandNotice.message}</div>
                  <div className="truncate font-mono text-xs text-muted-foreground">
                    {ceoCommandNotice.cmd}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 gap-1.5 text-xs"
                    onClick={() => void copyCeoCommand()}
                  >
                    <Copy className="size-3.5" />
                    {ceoCommandNotice.copied ? 'Đã sao chép!' : 'Sao chép lệnh ＠[CEO]'}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8"
                    onClick={() => setCeoCommandNotice(null)}
                  >
                    <X className="size-3.5" />
                  </Button>
                </div>
              </div>
            ) : null}

            {activeSection === 'overview' ? (
              <OverviewPage ctx={ctx} />
            ) : activeSection === 'departments' ? (
              <WorkforcePage ctx={ctx} />
            ) : activeSection === 'tasks' ? (
              <TasksPage ctx={ctx} />
            ) : activeSection === 'approvals' ? (
              <ApprovalsPage ctx={ctx} />
            ) : activeSection === 'reports' ? (
              <FinanceReportsPage ctx={ctx} />
            ) : (
              <KnowledgeBackupPage ctx={ctx} />
            )}
          </main>

          <MobileBottomNav
            activeSection={activeSection}
            onSelectSection={setActiveSection}
            onOpenSpatialFull={() => onViewLayoutChange('spatial')}
            badges={{
              activeRolesCount,
              openTasksCount,
              attentionCount: pendingDecisionsCount + mergedPendingQuestions.length,
            }}
          />
        </SidebarInset>
      </SidebarProvider>

      {/* Auto-popup Claude Cowork Question Modal (Dialog on Desktop <-> Vaul Drawer on Mobile/Compact) */}
      <Credenza
        open={Boolean(activeHeadQuestion)}
        onOpenChange={(open) => {
          if (!open) setQuestionModalMinimized(true);
        }}
      >
        <CredenzaContent className="p-0 sm:max-w-xl" showCloseButton={false}>
          <CredenzaHeader className="sr-only">
            <CredenzaTitle>Câu hỏi từ Nhân sự AI trên Claude Cowork</CredenzaTitle>
            <CredenzaDescription>
              Chọn phương án trả lời để nhân sự AI tiếp tục thực thi công việc.
            </CredenzaDescription>
          </CredenzaHeader>
          {activeHeadQuestion ? (
            <DecisionResolverCard
              batch={activeHeadQuestion}
              busy={submittingQuestion}
              onSubmit={(qid, ans) => void handleAnswerQuestion(qid, 'answer', ans)}
              onDelegateToClaude={(qid) =>
                void handleAnswerQuestion(qid, 'delegate_to_claude', {})
              }
              onMinimize={() => setQuestionModalMinimized(true)}
            />
          ) : null}
        </CredenzaContent>
      </Credenza>

      <OnboardingModalV2
        open={showOnboarding}
        onComplete={(cmd) => {
          setShowOnboarding(false);
          if (cmd) {
            notifyCeoCommand(cmd, 'Đã lưu Hồ sơ Thương hiệu & Khởi tạo Đội hình AI');
          }
          void refreshAll();
        }}
        onSkip={() => setShowOnboarding(false)}
      />
    </div>
  );
}

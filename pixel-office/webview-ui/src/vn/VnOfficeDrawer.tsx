import { useCallback, useEffect, useRef, useState } from 'react';

import { VN_BADGE_COLORS } from '../constants.js';
import type { StationDrawerTab } from '../office/diorama/DioramaCanvas.js';
import {
  type BotRoiRow,
  buildOpsHandoffPayload,
  canDisableRosterRole,
  type DecisionItem,
  formatModelTierLabel,
  getSkillChipName,
  type ModelEvalRecommendation,
  nextOnboardingStatus,
  type OfficeTaskItem,
  type OnboardingStepItem,
  postV5Json,
  resolveSkillTrustLevel,
  type RosterRoleItem,
  summarizeModelDistribution,
  summarizeOnboardingProgress,
  type TrustRosterItem,
  type V4StateSnapshot,
  type WikiPageStatusItem,
} from './vnOfficeDrawerHelpers.js';

export type {
  BotRoiRow,
  DecisionItem,
  ModelEvalRecommendation,
  OfficeTaskItem,
  OnboardingStepItem,
  RosterRoleItem,
  TrustRosterItem,
  V4StateSnapshot,
  WikiPageStatusItem,
};

export interface VnOfficeDrawerProps {
  tab: StationDrawerTab;
  onTabChange: (tab: StationDrawerTab) => void;
  onClose: () => void;
  v4State: V4StateSnapshot | null;
  onRefreshState: () => Promise<void>;
  rosterSyncSeq?: number;
}

function trustBadgeColor(level: number): string {
  if (level <= 1) return VN_BADGE_COLORS.trustLv1;
  if (level === 2) return VN_BADGE_COLORS.trustLv2;
  if (level === 3) return VN_BADGE_COLORS.trustLv3;
  if (level === 4) return VN_BADGE_COLORS.trustLv4;
  return VN_BADGE_COLORS.trustLv5;
}

function onboardingToneColor(status: string): string {
  const clean = status.trim().toLowerCase();
  if (clean === 'done') return VN_BADGE_COLORS.successBorder;
  if (clean === 'in_progress') return VN_BADGE_COLORS.warningBorder;
  return VN_BADGE_COLORS.trustLv1;
}

function onboardingNextLabel(status: string): string {
  const clean = status.trim().toLowerCase();
  if (clean === 'pending') return 'Bắt đầu';
  if (clean === 'in_progress') return 'Đánh dấu xong';
  return 'Đặt lại';
}

const QUICK_COMMANDS = [
  'Báo cáo nhanh',
  'Ai đang kẹt?',
  'Duyệt gì hôm nay?',
  'Tổng kết tuần',
] as const;

export function VnOfficeDrawer({
  tab,
  onTabChange,
  onClose,
  v4State,
  onRefreshState,
  rosterSyncSeq = 0,
}: VnOfficeDrawerProps) {
  const [statusBanner, setStatusBanner] = useState<string>('');
  const [quickCmdResult, setQuickCmdResult] = useState<string>('');

  // 6-Line Goal state
  const [goalMucTieu, setGoalMucTieu] = useState(
    'Ra 3 video ngắn về 3 nỗi đau lớn nhất của khách tuần này',
  );
  const [goalHan, setGoalHan] = useState('3 ngày');
  const [goalBudget, setGoalBudget] = useState('0');
  const [goalRangBuoc, setGoalRangBuoc] = useState('Video faceless 1080x1920, đúng bộ nhận diện');
  const [goalXongKhi, setGoalXongKhi] = useState('Đạt >= 8/10 điểm chấm chéo, lên Content Calendar');
  const [goalCanDuyet, setGoalCanDuyet] = useState('Kịch bản và video cuối cùng');
  const [goalSubmitError, setGoalSubmitError] = useState<string>('');

  // Memory recall/remember state
  const [memQuery, setMemQuery] = useState('bang gia goi Growth Da Nang');
  const [verifiedOnly, setVerifiedOnly] = useState(true);
  const [memResults, setMemResults] = useState<
    Array<{ id: number; title: string; content: string; department: string; confidence_tier?: string }>
  >([]);
  const [newFactTitle, setNewFactTitle] = useState('');
  const [newFactContent, setNewFactContent] = useState('');

  // Order / SePay demo state
  const [orderCode, setOrderCode] = useState('DH8899');
  const [orderAmount, setOrderAmount] = useState('490000');
  const [createdQrUrl, setCreatedQrUrl] = useState<string>('');

  // v5 Modular Roster (active + inactive), awaiting_ops live URL inputs, & Model Routing state
  const [allRosterRoles, setAllRosterRoles] = useState<RosterRoleItem[] | null>(null);
  const [opsUrlByTask, setOpsUrlByTask] = useState<Record<string, string>>({});
  const [opsNoteByTask, setOpsNoteByTask] = useState<Record<string, string>>({});
  const [modelEvalRecs, setModelEvalRecs] = useState<ModelEvalRecommendation[] | null>(null);
  const [modelEvalRoster, setModelEvalRoster] = useState<RosterRoleItem[] | null>(null);
  const [decisionIdByRec, setDecisionIdByRec] = useState<Record<string, string>>({});
  const [busyModelRecKey, setBusyModelRecKey] = useState<string | null>(null);

  const rosterPreset = v4State?.roster_preset ?? '';
  const syncEpochRef = useRef(0);
  const prevSyncKeyRef = useRef(`${rosterSyncSeq}:${rosterPreset}`);

  useEffect(() => {
    const nextKey = `${rosterSyncSeq}:${rosterPreset}`;
    if (prevSyncKeyRef.current !== nextKey) {
      prevSyncKeyRef.current = nextKey;
      syncEpochRef.current += 1;
      setAllRosterRoles(null);
      setModelEvalRecs(null);
      setModelEvalRoster(null);
      setOpsUrlByTask({});
      setOpsNoteByTask({});
      setDecisionIdByRec({});
      setBusyModelRecKey(null);
      setGoalSubmitError('');
      setQuickCmdResult('');
      setMemResults([]);
    }
  }, [rosterSyncSeq, rosterPreset]);

  const fetchFullRoster = useCallback(async () => {
    const reqEpoch = syncEpochRef.current;
    try {
      const res = await fetch('/api/v4/roster?active_only=false');
      if (!res.ok) return;
      const data = (await res.json().catch(() => ({}))) as { roster?: RosterRoleItem[] };
      if (reqEpoch === syncEpochRef.current && Array.isArray(data.roster)) {
        setAllRosterRoles(data.roster);
      }
    } catch {
      // Fall back to v4State.roster when standalone without Python Core
    }
  }, []);

  const fetchModelEval = useCallback(async () => {
    const reqEpoch = syncEpochRef.current;
    try {
      const res = await fetch('/api/v4/model-eval');
      if (!res.ok) return;
      const data = (await res.json().catch(() => ({}))) as {
        recommendations?: ModelEvalRecommendation[];
        roster?: RosterRoleItem[];
      };
      if (reqEpoch !== syncEpochRef.current) return;
      if (Array.isArray(data.recommendations)) {
        setModelEvalRecs(data.recommendations);
      }
      if (Array.isArray(data.roster)) {
        setModelEvalRoster(data.roster);
      }
    } catch {
      // Fall back to v4State.model_eval_recommendations
    }
  }, []);

  useEffect(() => {
    if (tab === 'ceo') {
      void fetchFullRoster();
    } else if (tab === 'finance') {
      void fetchModelEval();
    }
  }, [tab, rosterSyncSeq, rosterPreset, fetchFullRoster, fetchModelEval]);

  const handleDecisionVerdict = async (decisionId: string, action: 'approve' | 'reject') => {
    const res = await fetch('/api/decisions/verdict', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision_id: decisionId, action, actor_name: 'CEO' }),
    });
    if (res.ok) {
      setStatusBanner(`Đã cập nhật quyết định ${decisionId} -> ${action.toUpperCase()}`);
      await onRefreshState();
    }
  };

  const handlePromoteTrust = async (slug: string, nextLevel: number) => {
    const res = await fetch('/api/v4/trust/promote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agent_slug: slug,
        target_level: Math.min(5, nextLevel),
        ceo_override: true,
      }),
    });
    const data = (await res.json()) as { ok?: boolean; detail?: string; error?: string };
    if (res.ok && data.ok) {
      setStatusBanner(`Đã nâng quyền ${slug} lên Lv.${Math.min(5, nextLevel)}`);
      await onRefreshState();
    } else {
      setStatusBanner(data.detail ?? data.error ?? 'Không thể nâng quyền');
    }
  };

  const handleTriggerIncident = async (slug: string) => {
    const res = await fetch('/api/v4/trust/incident', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agent_slug: slug,
        incident_summary: 'Phát hiện lệch thông tin ca đêm -> kích hoạt cầu chì tự ngắt',
      }),
    });
    if (res.ok) {
      setStatusBanner(`Cầu chì tự ngắt: đã hạ ${slug} về Lv.3 (Duyệt 100%) và ghi Sổ bài học!`);
      await onRefreshState();
    }
  };

  const handleToggleOnboardingStep = async (step: OnboardingStepItem) => {
    const nextStatus = nextOnboardingStatus(step.status);
    try {
      const result = await postV5Json<{
        ok?: boolean;
        status_label?: string;
        detail?: string;
        error?: string;
      }>('/api/v4/onboarding/step', {
        step_number: step.step_number,
        status: nextStatus,
        evidence: step.evidence ?? '',
      });
      if (result.networkError) {
        setStatusBanner(
          `Không kết nối được Python Core (:8080) khi cập nhật Onboarding Bước ${step.step_number}.`,
        );
        return;
      }
      if (result.ok && result.data.ok) {
        setStatusBanner(
          `Onboarding Bước ${step.step_number} -> ${result.data.status_label ?? nextStatus.toUpperCase()}`,
        );
        await onRefreshState();
      } else {
        setStatusBanner(
          result.data.detail ??
            result.data.error ??
            `Không thể cập nhật tiến độ Onboarding (HTTP ${result.status})`,
        );
      }
    } catch {
      setStatusBanner(
        `Lỗi kết nối Python Core (:8080) khi cập nhật Onboarding Bước ${step.step_number}.`,
      );
    }
  };

  const handleToggleRosterRole = async (role: RosterRoleItem) => {
    const endpoint = role.active ? '/api/v4/roster/disable' : '/api/v4/roster/enable';
    try {
      const result = await postV5Json<{ ok?: boolean; detail?: string; error?: string }>(endpoint, {
        slug: role.slug,
      });
      if (result.networkError) {
        setStatusBanner(
          `Không kết nối được Python Core (:8080) khi cập nhật vai [${role.slug}].`,
        );
        return;
      }
      if (result.ok && result.data.ok) {
        setStatusBanner(
          role.active
            ? `Đã tắt vai [${role.slug}] khỏi đội hình hoạt động`
            : `Đã bật vai [${role.slug}] vào đội hình & đồng bộ bàn làm việc!`,
        );
        await fetchFullRoster();
        await onRefreshState();
      } else {
        setStatusBanner(
          result.data.detail ??
            result.data.error ??
            `Không thể cập nhật đội hình modular (HTTP ${result.status})`,
        );
      }
    } catch {
      setStatusBanner(
        `Lỗi kết nối Python Core (:8080) khi cập nhật vai [${role.slug}].`,
      );
    }
  };

  const handleRunQuickCmd = async (cmdText: string) => {
    const res = await fetch('/api/v4/commands/quick', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ command_text: cmdText }),
    });
    const data = (await res.json()) as Record<string, unknown>;
    setQuickCmdResult(JSON.stringify(data, null, 2));
  };

  const handleSubmitSixLineGoal = async () => {
    setGoalSubmitError('');
    try {
      const result = await postV5Json<{
        ok?: boolean;
        premortem_top_risk?: string;
        detail?: string;
        error?: string;
      }>('/api/v4/goals/submit', {
        muc_tieu: goalMucTieu,
        han: goalHan,
        ngan_sach_vnd: Number(goalBudget) || 0,
        rang_buoc: goalRangBuoc,
        xong_khi: goalXongKhi,
        can_toi_duyet: goalCanDuyet,
      });
      if (result.networkError) {
        const errMsg = 'Không kết nối được Python Core (:8080) khi gửi mục tiêu 6 dòng.';
        setGoalSubmitError(errMsg);
        setStatusBanner(errMsg);
        return;
      }
      if (!result.ok || !result.data.ok) {
        const errMsg =
          result.data.detail ??
          result.data.error ??
          `Không thể tạo chuỗi việc từ mục tiêu 6 dòng (HTTP ${result.status})`;
        setGoalSubmitError(errMsg);
        setStatusBanner(errMsg);
        return;
      }
      setGoalSubmitError('');
      setStatusBanner(
        `Đã họp 1 vòng & tạo chuỗi việc! Rủi ro cần canh: ${result.data.premortem_top_risk ?? ''}`,
      );
      await onRefreshState();
    } catch {
      const errMsg = 'Lỗi kết nối Python Core (:8080) khi gửi mục tiêu 6 dòng.';
      setGoalSubmitError(errMsg);
      setStatusBanner(errMsg);
    }
  };

  const handleQuickPeerPass = async (taskCode: string) => {
    await fetch('/api/v4/tasks/submit-draft', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        task_code: taskCode,
        draft_text: '3 giây đầu gọi thẳng nỗi đau quên việc của chủ doanh nghiệp kèm 3 bước xử lý.',
      }),
    });
    const rev = await fetch('/api/v4/tasks/peer-review', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        task_code: taskCode,
        yeu_cau: 2,
        du_kien: 2,
        thuong_hieu: 2,
        dung_duoc_ngay: 2,
        trong_quyen_han: 1,
      }),
    });
    if (rev.ok) {
      setStatusBanner(`Nhiệm vụ ${taskCode} đạt 9/10 điểm chấm chéo ngược chiều!`);
      await onRefreshState();
    }
  };

  const handleCompleteOpsHandoff = async (taskCode: string) => {
    const payload = buildOpsHandoffPayload(
      opsUrlByTask[taskCode] ?? '',
      opsNoteByTask[taskCode] ?? '',
    );
    if (!payload) {
      setStatusBanner(
        `Vui lòng nhập URL xuất bản hợp lệ (bắt đầu bằng http:// hoặc https://) trước khi hoàn tất Ops [${taskCode}]!`,
      );
      return;
    }
    try {
      const result = await postV5Json<{
        ok?: boolean;
        unlocked_next_tasks?: number;
        detail?: string;
        error?: string;
      }>(`/api/v4/tasks/${encodeURIComponent(taskCode)}/complete-ops`, payload);
      if (result.networkError) {
        setStatusBanner(
          `Không kết nối được Python Core (:8080) khi hoàn tất Ops [${taskCode}].`,
        );
        return;
      }
      if (result.ok && result.data.ok) {
        setOpsUrlByTask((prev) => {
          const next = { ...prev };
          delete next[taskCode];
          return next;
        });
        setOpsNoteByTask((prev) => {
          const next = { ...prev };
          delete next[taskCode];
          return next;
        });
        setStatusBanner(
          `Đã hoàn tất Ops [${taskCode}] với link live (mở khóa ${result.data.unlocked_next_tasks ?? 0} việc tiếp theo)!`,
        );
        await onRefreshState();
      } else {
        setStatusBanner(
          result.data.detail ??
            result.data.error ??
            `Không thể xác nhận hoàn tất Ops (HTTP ${result.status})`,
        );
      }
    } catch {
      setStatusBanner(
        `Lỗi kết nối Python Core (:8080) khi xác nhận hoàn tất Ops [${taskCode}].`,
      );
    }
  };

  const runMemorySearch = useCallback(async () => {
    if (!memQuery.trim()) return;
    const reqEpoch = syncEpochRef.current;
    try {
      const res = await fetch('/api/memory/recall', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: memQuery, verified_only: verifiedOnly, limit: 6 }),
      });
      if (res.ok) {
        const data = (await res.json().catch(() => ({}))) as {
          results?: Array<{
            id: number;
            title: string;
            content: string;
            department: string;
            confidence_tier?: string;
          }>;
        };
        if (reqEpoch === syncEpochRef.current) {
          setMemResults(data.results ?? []);
        }
      }
    } catch {
      // Python Core (:8080) optional when running standalone UI only
    }
  }, [memQuery, verifiedOnly]);

  useEffect(() => {
    if (tab === 'memory') {
      void runMemorySearch();
    }
  }, [tab, rosterSyncSeq, rosterPreset, runMemorySearch]);

  const handleSaveMemory = async () => {
    if (!newFactTitle.trim() || !newFactContent.trim()) return;
    const res = await fetch('/api/memory/remember', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: newFactTitle,
        content: newFactContent,
        department: 'global',
        confidence_tier: 'VERIFIED',
        pinned: true,
      }),
    });
    if (res.ok) {
      setNewFactTitle('');
      setNewFactContent('');
      setStatusBanner('Đã lưu sự thật VERIFIED vào office_brain.db và đồng bộ wiki/!');
      await runMemorySearch();
      await onRefreshState();
    }
  };

  const handleApproveWikiPage = async (pageName: string) => {
    try {
      const result = await postV5Json<{ ok?: boolean; detail?: string; error?: string }>(
        '/api/v4/wiki/approve',
        { page_name: pageName, approver: 'CEO' },
      );
      if (result.networkError) {
        setStatusBanner(
          `Không kết nối được Python Core (:8080) khi duyệt wiki/${pageName}.`,
        );
        return;
      }
      if (result.ok && result.data.ok) {
        setStatusBanner(`Đã duyệt trang chuẩn wiki/${pageName} -> VERIFIED!`);
        await onRefreshState();
      } else {
        setStatusBanner(
          result.data.detail ??
            result.data.error ??
            `Không thể duyệt wiki/${pageName} (HTTP ${result.status})`,
        );
      }
    } catch {
      setStatusBanner(
        `Lỗi kết nối Python Core (:8080) khi duyệt trang wiki/${pageName}.`,
      );
    }
  };

  const handleCreateVietQrOrder = async () => {
    const res = await fetch('/api/v4/orders/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        order_code: orderCode,
        product_name: 'Gói Văn Phòng AI Tinh Gọn',
        amount_vnd: Number(orderAmount) || 490000,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { qr_image_url?: string; order_code?: string };
      setCreatedQrUrl(data.qr_image_url ?? '');
      setStatusBanner(
        `Đã tạo đơn ${data.order_code ?? orderCode} (chờ chuyển khoản -> Luật Kế toán chưa tính doanh thu!)`,
      );
      await onRefreshState();
    }
  };

  const handleApplyModelEval = async (rec: ModelEvalRecommendation) => {
    const recKey = `${rec.agent_slug}:${rec.skill_name}`;
    if (busyModelRecKey === recKey) return;
    const decisionId = (decisionIdByRec[recKey] ?? '').trim().toUpperCase();
    if (!decisionId) {
      setStatusBanner(
        `Làn Đỏ: Nhập mã quyết định CEO đã duyệt (VD: DEC-001) để áp dụng đổi model cho ${rec.agent_slug}.`,
      );
      return;
    }
    setBusyModelRecKey(recKey);
    try {
      const result = await postV5Json<{ ok?: boolean; detail?: string; error?: string }>(
        '/api/v4/model-eval/apply',
        {
          agent_slug: rec.agent_slug,
          new_model: rec.recommended_model,
          decision_id: decisionId,
          skill_name: rec.skill_name,
        },
      );
      if (result.networkError) {
        setStatusBanner(
          `Không kết nối được Python Core (:8080) khi áp dụng đổi model cho ${rec.agent_slug}.`,
        );
        return;
      }
      if (result.ok && result.data.ok) {
        setDecisionIdByRec((prev) => {
          const next = { ...prev };
          delete next[recKey];
          return next;
        });
        setStatusBanner(
          `Đã đổi model vai [${rec.agent_slug}] -> ${formatModelTierLabel(rec.recommended_model)} theo ${decisionId}!`,
        );
        await fetchModelEval();
        await onRefreshState();
      } else {
        setStatusBanner(
          result.data.detail ??
            result.data.error ??
            `Làn Đỏ chặn đổi model chưa có CEO duyệt (HTTP ${result.status})`,
        );
      }
    } catch {
      setStatusBanner(
        `Lỗi kết nối Python Core (:8080) khi áp dụng đổi model cho ${rec.agent_slug}.`,
      );
    } finally {
      setBusyModelRecKey((prev) => (prev === recKey ? null : prev));
    }
  };

  const onboardingSteps = v4State?.onboarding ?? [];
  const onboardingSummary = summarizeOnboardingProgress(onboardingSteps);
  const effectiveRoster = allRosterRoles ?? v4State?.roster ?? [];
  const activeRosterCount = effectiveRoster.filter((r) => r.active).length;
  const trustBySlug = new Map<string, TrustRosterItem>();
  for (const row of v4State?.trust_roster ?? []) {
    trustBySlug.set(row.agent_slug, row);
  }
  const effectiveModelRecs = modelEvalRecs ?? v4State?.model_eval_recommendations ?? [];
  const effectiveModelRoster = modelEvalRoster ?? v4State?.roster ?? [];
  const modelDist = summarizeModelDistribution(effectiveModelRoster);
  const wikiPages = v4State?.wiki_status ?? [];
  const approvedWikiCount = wikiPages.filter((w) => w.approval_status === 'ĐÃ DUYỆT').length;

  return (
    <div
      data-testid="vn-office-drawer"
      className="absolute top-68 right-80 bottom-16 z-30 flex flex-col pixel-panel border-2 border-border bg-surface text-text overflow-hidden"
      style={{ width: 'min(448px, 92vw)' }}
    >
      {/* Header & Tabs */}
      <div className="flex items-center justify-between px-8 py-5 border-b-2 border-border bg-bg">
        <div className="flex items-center gap-3 flex-wrap">
          {(
            [
              ['ceo', 'Bàn CEO & Lv.1-5'],
              ['tasks', 'Trợ Lý & Tasks'],
              ['memory', 'Tủ Hồ Sơ VN'],
              ['finance', 'Kế Toán & ROI'],
            ] as const
          ).map(([tId, label]) => (
            <button
              key={tId}
              type="button"
              data-testid={`drawer-tab-${tId}`}
              onClick={() => onTabChange(tId)}
              className={`px-4 py-2 text-2xs border cursor-pointer ${
                tab === tId
                  ? 'bg-accent text-white border-accent font-bold'
                  : 'border-border text-text-muted hover:text-text'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          data-testid="btn-close-vn-drawer"
          onClick={onClose}
          className="px-4 py-1 text-sm border border-border hover:border-accent cursor-pointer"
        >
          ×
        </button>
      </div>

      {statusBanner && (
        <div
          className="px-8 py-3 text-2xs border-b border-border"
          style={{ background: VN_BADGE_COLORS.infoBg, color: VN_BADGE_COLORS.infoBorder }}
        >
          {statusBanner}
        </div>
      )}

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-8 flex flex-col gap-8 text-xs">
        {tab === 'ceo' && (
          <>
            <div>
              <h3 className="font-bold text-sm mb-3">
                1. Hàng Đợi Phê Duyệt Làn Đỏ (Bot đề xuất — CEO chốt tiền)
              </h3>
              <div className="flex flex-col gap-3">
                {(v4State?.decisions ?? []).length === 0 && (
                  <p className="text-text-muted">Hiện không có tờ trình Làn Đỏ nào chờ duyệt.</p>
                )}
                {(v4State?.decisions ?? []).map((d) => (
                  <div key={d.id} className="p-5 border border-border bg-bg flex flex-col gap-3">
                    <div className="flex justify-between items-center">
                      <span className="font-bold">
                        [{d.id}] · {d.department.toUpperCase()}
                      </span>
                      <span className="text-2xs uppercase px-3 py-0.5 border border-border">
                        {d.state}
                      </span>
                    </div>
                    <p>{d.proposal}</p>
                    {d.state === 'pending' && (
                      <div className="flex gap-3">
                        <button
                          type="button"
                          data-testid={`approve-${d.id}`}
                          onClick={() => void handleDecisionVerdict(d.id, 'approve')}
                          className="px-5 py-2 text-2xs border cursor-pointer font-bold"
                          style={{
                            background: VN_BADGE_COLORS.successBg,
                            borderColor: VN_BADGE_COLORS.successBorder,
                          }}
                        >
                          DUYỆT NGAY
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDecisionVerdict(d.id, 'reject')}
                          className="px-5 py-2 text-2xs border cursor-pointer"
                          style={{
                            background: VN_BADGE_COLORS.dangerBg,
                            borderColor: VN_BADGE_COLORS.dangerBorder,
                          }}
                        >
                          BÁC BỎ
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h3 className="font-bold text-sm mb-3">
                2. Thang Tin Cậy 5 Nấc & Cầu Chì Tự Ngắt Ban Đêm (
                {(v4State?.trust_roster ?? []).length || 9} Nhân Sự)
              </h3>
              <div className="flex flex-col gap-3">
                {(v4State?.trust_roster ?? []).map((r) => (
                  <div
                    key={r.agent_slug}
                    data-testid={`trust-row-${r.agent_slug}`}
                    className="p-5 border border-border bg-bg flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold">{r.display_name}</span>
                      <div className="flex items-center gap-2">
                        {r.model && (
                          <span className="px-2 py-0.5 text-2xs border border-border text-text-muted">
                            {formatModelTierLabel(r.model)}
                          </span>
                        )}
                        <span
                          className="px-3 py-0.5 text-2xs font-bold border"
                          style={{
                            borderColor: trustBadgeColor(r.trust_level),
                            color: trustBadgeColor(r.trust_level),
                          }}
                        >
                          {r.trust_label}
                        </span>
                      </div>
                    </div>
                    <div className="text-2xs text-text-muted flex justify-between">
                      <span>Chuỗi &gt;=8/10: {r.consecutive_pass_streak}/10</span>
                      <span>Chấm chéo bởi: {r.peer_reviewer}</span>
                    </div>
                    {((r.skills && r.skills.length > 0) ||
                      (r.skills_in_training_count ?? 0) > 0) && (
                      <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                        {(r.skills ?? []).slice(0, 4).map((skill) => {
                          const skillName = getSkillChipName(skill);
                          const skillLevel = resolveSkillTrustLevel(r, skill);
                          return (
                            <span
                              key={skillName}
                              className="px-2 py-0.5 text-2xs border border-border text-text-muted"
                            >
                              {skillName} · Lv.{skillLevel}
                            </span>
                          );
                        })}
                        {(r.skills_in_training_count ?? 0) > 0 && (
                          <span
                            className="px-2 py-0.5 text-2xs border"
                            style={{
                              borderColor: VN_BADGE_COLORS.warningBorder,
                              color: VN_BADGE_COLORS.warningBorder,
                            }}
                          >
                            {r.skills_in_training_count} kỹ năng luyện Lv.1–2
                          </span>
                        )}
                      </div>
                    )}
                    <div className="flex gap-2 mt-1">
                      {r.trust_level < 5 && (
                        <button
                          type="button"
                          data-testid={`btn-promote-${r.agent_slug}`}
                          onClick={() => void handlePromoteTrust(r.agent_slug, r.trust_level + 1)}
                          className="px-4 py-1 text-2xs border border-border hover:border-accent cursor-pointer"
                        >
                          Nâng lên Lv.{r.trust_level + 1}
                        </button>
                      )}
                      {r.trust_level >= 4 && (
                        <button
                          type="button"
                          data-testid={`btn-demote-${r.agent_slug}`}
                          onClick={() => void handleTriggerIncident(r.agent_slug)}
                          className="px-4 py-1 text-2xs border cursor-pointer"
                          style={{ borderColor: VN_BADGE_COLORS.dangerBorder }}
                        >
                          Test Cầu Chì Hạ Lv.3
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {onboardingSteps.length > 0 && (
              <div data-testid="v5-onboarding-panel">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="font-bold text-sm">3. Tiến Độ Onboarding 10 Bước</h3>
                  <span className="text-2xs font-bold text-accent">
                    {onboardingSummary.done}/{onboardingSummary.total} ({onboardingSummary.percent}
                    %)
                  </span>
                </div>
                <div className="w-full h-2.5 bg-bg border border-border mb-3 overflow-hidden">
                  <div
                    data-testid="v5-onboarding-progress-fill"
                    className="h-full transition-all"
                    style={{
                      width: `${onboardingSummary.percent}%`,
                      background: VN_BADGE_COLORS.successBorder,
                    }}
                  />
                </div>
                <div className="flex flex-col gap-2">
                  {onboardingSteps.map((step) => (
                    <div
                      key={step.step_number}
                      data-testid={`onboarding-step-${step.step_number}`}
                      className="p-3 border border-border bg-bg flex items-center justify-between gap-2 text-2xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-bold truncate">
                          B{step.step_number}. {step.title}
                        </div>
                        <div className="text-text-muted flex items-center gap-2">
                          <span>Phụ trách: {step.owner_role}</span>
                          <span
                            className="px-1.5 py-0.25 border uppercase"
                            style={{
                              borderColor: onboardingToneColor(step.status),
                              color: onboardingToneColor(step.status),
                            }}
                          >
                            {step.status_label ?? step.status}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        data-testid={`btn-onboarding-step-${step.step_number}`}
                        onClick={() => void handleToggleOnboardingStep(step)}
                        className="px-3 py-1 border border-border hover:border-accent cursor-pointer shrink-0"
                      >
                        {onboardingNextLabel(step.status)}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {effectiveRoster.length > 0 && (
              <div data-testid="v5-modular-roster-panel">
                <div className="flex items-center justify-between mb-3 gap-2">
                  <h3 className="font-bold text-sm">
                    4. Đội Hình Modular ({activeRosterCount}/{effectiveRoster.length} Vai)
                  </h3>
                  {v4State?.roster_preset && (
                    <span className="px-2 py-0.5 text-2xs border border-border text-text-muted">
                      {v4State.roster_preset}
                    </span>
                  )}
                </div>
                <div className="flex flex-col gap-2">
                  {effectiveRoster.map((role) => {
                    const matchedTrust =
                      trustBySlug.get(role.slug) ??
                      (role.legacy_alias ? trustBySlug.get(role.legacy_alias) : undefined);
                    const disableAllowed = canDisableRosterRole(role);
                    const isLockedCore = role.active && !disableAllowed;
                    return (
                      <div
                        key={role.slug}
                        data-testid={`roster-role-${role.slug}`}
                        className="p-3 border border-border bg-bg flex flex-col gap-1.5 text-2xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-bold block truncate">{role.display_name}</span>
                            <span className="text-text-muted">
                              {role.department_name} · {role.tier} ·{' '}
                              {formatModelTierLabel(role.model)}
                            </span>
                          </div>
                          <button
                            type="button"
                            data-testid={`btn-toggle-role-${role.slug}`}
                            disabled={isLockedCore}
                            title={
                              isLockedCore
                                ? 'Vai lõi mặc định luôn bật'
                                : role.active
                                  ? 'Tắt vai khỏi đội hình'
                                  : 'Bật vai vào đội hình'
                            }
                            onClick={() => void handleToggleRosterRole(role)}
                            className={`px-3 py-1 border shrink-0 ${
                              isLockedCore
                                ? 'border-border text-text-muted cursor-not-allowed opacity-60'
                                : 'cursor-pointer hover:border-accent'
                            }`}
                            style={
                              !isLockedCore
                                ? {
                                    background: role.active
                                      ? VN_BADGE_COLORS.successBg
                                      : VN_BADGE_COLORS.infoBg,
                                    borderColor: role.active
                                      ? VN_BADGE_COLORS.successBorder
                                      : VN_BADGE_COLORS.infoBorder,
                                  }
                                : undefined
                            }
                          >
                            {isLockedCore ? 'Lõi (BẬT)' : role.active ? 'ĐANG BẬT · Tắt' : 'Bật vai'}
                          </button>
                        </div>
                        {(role.default_skills ?? []).length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {(role.default_skills ?? []).slice(0, 4).map((skill) => (
                              <span
                                key={skill}
                                className="px-2 py-0.5 border border-border text-text-muted"
                              >
                                {skill} · Lv.{resolveSkillTrustLevel(matchedTrust, skill)}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}

        {tab === 'tasks' && (
          <>
            <div>
              <h3 className="font-bold text-sm mb-3">1. Sáu Lệnh Nhanh Hằng Ngày (1 Chạm)</h3>
              <div className="flex flex-wrap gap-2">
                {QUICK_COMMANDS.map((cmd) => (
                  <button
                    key={cmd}
                    type="button"
                    onClick={() => void handleRunQuickCmd(cmd)}
                    className="px-4 py-2 text-2xs border border-border bg-bg hover:border-accent cursor-pointer"
                  >
                    {cmd}
                  </button>
                ))}
              </div>
              {quickCmdResult && (
                <pre className="mt-3 p-4 bg-bg border border-border text-2xs overflow-x-auto whitespace-pre-wrap">
                  {quickCmdResult}
                </pre>
              )}
            </div>

            <div>
              <h3 className="font-bold text-sm mb-3">
                2. Giao Mục Tiêu Chuẩn 6 Dòng (Trợ Lý Họp 1 Vòng & Chia Việc)
              </h3>
              <div className="flex flex-col gap-2 bg-bg p-5 border border-border">
                <input
                  value={goalMucTieu}
                  onChange={(e) => setGoalMucTieu(e.target.value)}
                  placeholder="1. MỤC TIÊU"
                  className="px-4 py-2 bg-surface border border-border text-text text-xs"
                />
                <div className="flex gap-2">
                  <input
                    value={goalHan}
                    onChange={(e) => setGoalHan(e.target.value)}
                    placeholder="2. HẠN"
                    className="flex-1 px-4 py-2 bg-surface border border-border text-text text-xs"
                  />
                  <input
                    value={goalBudget}
                    onChange={(e) => setGoalBudget(e.target.value)}
                    placeholder="3. NGÂN SÁCH (đ)"
                    className="flex-1 px-4 py-2 bg-surface border border-border text-text text-xs"
                  />
                </div>
                <input
                  value={goalRangBuoc}
                  onChange={(e) => setGoalRangBuoc(e.target.value)}
                  placeholder="4. RÀNG BUỘC"
                  className="px-4 py-2 bg-surface border border-border text-text text-xs"
                />
                <input
                  value={goalXongKhi}
                  onChange={(e) => setGoalXongKhi(e.target.value)}
                  placeholder="5. XONG KHI"
                  className="px-4 py-2 bg-surface border border-border text-text text-xs"
                />
                <input
                  value={goalCanDuyet}
                  onChange={(e) => setGoalCanDuyet(e.target.value)}
                  placeholder="6. CẦN TÔI DUYỆT"
                  className="px-4 py-2 bg-surface border border-border text-text text-xs"
                />
                {goalSubmitError && (
                  <div
                    data-testid="goal-submit-error"
                    className="p-3 border text-2xs"
                    style={{
                      background: VN_BADGE_COLORS.dangerBg,
                      borderColor: VN_BADGE_COLORS.dangerBorder,
                      color: VN_BADGE_COLORS.dangerBorder,
                    }}
                  >
                    {goalSubmitError}
                  </div>
                )}
                <button
                  type="button"
                  data-testid="btn-submit-6line-goal"
                  onClick={() => void handleSubmitSixLineGoal()}
                  className="mt-2 px-6 py-3 bg-accent text-white font-bold text-xs cursor-pointer"
                >
                  Họp 1 Vòng & Phân Việc Cho Phòng Ban
                </button>
              </div>
            </div>

            <div>
              <h3 className="font-bold text-sm mb-3">
                3. Bảng Tasks Nội Bộ & Chấm Chéo Ngược Chiều (&gt;= 8/10)
              </h3>
              <div className="flex flex-col gap-3">
                {(v4State?.tasks ?? []).slice(0, 12).map((t) => (
                  <div
                    key={t.task_code}
                    className="p-4 border border-border bg-bg flex flex-col gap-2"
                  >
                    <div className="flex justify-between gap-2">
                      <span className="font-bold">
                        [{t.task_code}] {t.title}
                      </span>
                      <span
                        className="text-2xs uppercase px-2 border shrink-0 self-start"
                        style={
                          t.status === 'awaiting_ops'
                            ? {
                                borderColor: VN_BADGE_COLORS.warningBorder,
                                color: VN_BADGE_COLORS.warningBorder,
                              }
                            : undefined
                        }
                      >
                        {t.status}
                      </span>
                    </div>
                    <div className="text-2xs text-text-muted flex justify-between flex-wrap gap-1">
                      <span>
                        Làm: {t.assignee_name}
                        {t.skill_name ? ` · [${t.skill_name}]` : ''}
                      </span>
                      <span>
                        Chấm: {t.reviewer_slug} ({t.review_score ?? '—'}/10)
                      </span>
                    </div>
                    {t.ops_evidence_url && (
                      <div
                        className="text-2xs break-all"
                        style={{ color: VN_BADGE_COLORS.successBorder }}
                      >
                        Bằng chứng Ops: {t.ops_evidence_url}
                      </div>
                    )}
                    {t.status === 'awaiting_ops' ? (
                      <div
                        data-testid={`ops-handoff-form-${t.task_code}`}
                        className="mt-1 p-3 border flex flex-col gap-2"
                        style={{
                          background: VN_BADGE_COLORS.warningBg,
                          borderColor: VN_BADGE_COLORS.warningBorder,
                        }}
                      >
                        <span
                          className="text-2xs font-bold"
                          style={{ color: VN_BADGE_COLORS.warningBorder }}
                        >
                          Chờ vận hành xác nhận URL xuất bản thực tế (Bàn giao Ops)
                        </span>
                        <input
                          data-testid={`input-ops-url-${t.task_code}`}
                          value={opsUrlByTask[t.task_code] ?? ''}
                          onChange={(e) =>
                            setOpsUrlByTask((prev) => ({
                              ...prev,
                              [t.task_code]: e.target.value,
                            }))
                          }
                          placeholder="https://... (Link bài/video/trang đã lên sóng)"
                          className="px-3 py-1.5 bg-surface border border-border text-text text-2xs"
                        />
                        <input
                          data-testid={`input-ops-note-${t.task_code}`}
                          value={opsNoteByTask[t.task_code] ?? ''}
                          onChange={(e) =>
                            setOpsNoteByTask((prev) => ({
                              ...prev,
                              [t.task_code]: e.target.value,
                            }))
                          }
                          placeholder="Ghi chú vận hành (tùy chọn)"
                          className="px-3 py-1.5 bg-surface border border-border text-text text-2xs"
                        />
                        <button
                          type="button"
                          data-testid={`btn-complete-ops-${t.task_code}`}
                          onClick={() => void handleCompleteOpsHandoff(t.task_code)}
                          className="self-start px-4 py-1.5 text-2xs font-bold border cursor-pointer"
                          style={{
                            background: VN_BADGE_COLORS.successBg,
                            borderColor: VN_BADGE_COLORS.successBorder,
                          }}
                        >
                          Xác nhận URL Live & Hoàn tất Ops
                        </button>
                      </div>
                    ) : (
                      t.status !== 'done' && (
                        <button
                          type="button"
                          onClick={() => void handleQuickPeerPass(t.task_code)}
                          className="self-start px-4 py-1 text-2xs border border-border hover:border-accent cursor-pointer"
                        >
                          Nộp & Chấm Chéo (9/10)
                        </button>
                      )
                    )}
                  </div>
                ))}
              </div>
            </div>

            {v4State?.daily_21h_report && (
              <div className="p-5 bg-bg border border-border">
                <h4 className="font-bold mb-2">Báo Cáo Tối 21:00 (Vừa 1 Màn Hình Điện Thoại)</h4>
                <pre className="text-2xs whitespace-pre-wrap">
                  {v4State.daily_21h_report.formatted_text}
                </pre>
              </div>
            )}
          </>
        )}

        {tab === 'memory' && (
          <>
            {v4State?.knowledge_audit && (
              <div className="p-4 bg-bg border border-border text-2xs">
                <strong>Kiểm toán Dòng 6 (SOP 1):</strong>{' '}
                {v4State.knowledge_audit.line_6_diagnosis} (Tổng ký ức đang hiệu lực:{' '}
                {v4State.knowledge_audit.total_active_memories})
              </div>
            )}

            <div>
              <h3 className="font-bold text-sm mb-3">
                1. Tra Cứu Bộ Nhớ Đa Thời Gian Tiếng Việt (Có dấu / Không dấu đ/Đ)
              </h3>
              <div className="flex gap-2 mb-2">
                <input
                  data-testid="input-memory-query"
                  value={memQuery}
                  onChange={(e) => setMemQuery(e.target.value)}
                  className="flex-1 px-4 py-2 bg-bg border border-border text-text text-xs"
                  placeholder="Nhập từ khóa có dấu hoặc không dấu..."
                />
                <button
                  type="button"
                  data-testid="btn-memory-search"
                  onClick={() => void runMemorySearch()}
                  className="px-5 py-2 bg-accent text-white font-bold text-xs cursor-pointer"
                >
                  Tìm
                </button>
              </div>
              <label className="flex items-center gap-2 text-2xs text-text-muted mb-4 cursor-pointer">
                <input
                  type="checkbox"
                  checked={verifiedOnly}
                  onChange={(e) => setVerifiedOnly(e.target.checked)}
                />
                Chỉ lấy sự thật đã kiểm chứng (VERIFIED — chống bịa khuyến mãi/giá)
              </label>

              <div className="flex flex-col gap-3">
                {memResults.map((m) => (
                  <div key={m.id} className="p-4 bg-bg border border-border flex flex-col gap-1">
                    <div className="flex justify-between font-bold">
                      <span>
                        #{m.id} {m.title}
                      </span>
                      <span className="text-2xs text-accent">
                        {m.confidence_tier ?? 'VERIFIED'}
                      </span>
                    </div>
                    <p className="text-text-muted">{m.content}</p>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h3 className="font-bold text-sm mb-3">
                2. Ghi Nhớ Sự Thật Mới (Tự động xuất ra wiki/*.md)
              </h3>
              <div className="flex flex-col gap-2 bg-bg p-5 border border-border">
                <input
                  value={newFactTitle}
                  onChange={(e) => setNewFactTitle(e.target.value)}
                  placeholder="Tiêu đề sự thật / chính sách..."
                  className="px-4 py-2 bg-surface border border-border text-text text-xs"
                />
                <textarea
                  value={newFactContent}
                  onChange={(e) => setNewFactContent(e.target.value)}
                  rows={3}
                  placeholder="Nội dung chi tiết đã chốt..."
                  className="px-4 py-2 bg-surface border border-border text-text text-xs"
                />
                <button
                  type="button"
                  onClick={() => void handleSaveMemory()}
                  className="px-5 py-2 bg-accent text-white font-bold text-xs cursor-pointer"
                >
                  Lưu Vào Kho VERIFIED
                </button>
              </div>
            </div>

            {wikiPages.length > 0 && (
              <div data-testid="v5-wiki-status-panel">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-bold text-sm">3. 13 Trang Wiki Chuẩn (Single-Writer)</h3>
                  <span className="text-2xs text-accent font-bold">
                    {approvedWikiCount}/{wikiPages.length} ĐÃ DUYỆT
                  </span>
                </div>
                <div className="flex flex-col gap-2">
                  {wikiPages.map((w) => {
                    const isApproved = w.approval_status === 'ĐÃ DUYỆT';
                    return (
                      <div
                        key={w.page_name}
                        data-testid={`wiki-status-row-${w.page_name}`}
                        className="p-3 bg-bg border border-border flex items-center justify-between gap-2 text-2xs"
                      >
                        <div className="min-w-0">
                          <span className="font-bold block truncate">wiki/{w.page_name}</span>
                          <span className="text-text-muted">
                            Chủ trang: {w.owner_role}
                            {w.missing_data_count > 0
                              ? ` · Thiếu ${w.missing_data_count} mục`
                              : ''}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className="px-2 py-0.5 border"
                            style={{
                              borderColor: isApproved
                                ? VN_BADGE_COLORS.successBorder
                                : VN_BADGE_COLORS.warningBorder,
                              color: isApproved
                                ? VN_BADGE_COLORS.successBorder
                                : VN_BADGE_COLORS.warningBorder,
                            }}
                          >
                            {w.approval_status}
                          </span>
                          {w.exists && !isApproved && (
                            <button
                              type="button"
                              data-testid={`btn-approve-wiki-${w.page_name}`}
                              onClick={() => void handleApproveWikiPage(w.page_name)}
                              className="px-2.5 py-0.5 border border-border hover:border-accent cursor-pointer"
                            >
                              Duyệt
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}

        {tab === 'finance' && (
          <>
            <div>
              <h3 className="font-bold text-sm mb-3">
                1. Đối Soát 22:00 Theo 3 Luật Thép Kế Toán (VietQR / SePay)
              </h3>
              <div className="grid grid-cols-2 gap-3 bg-bg p-5 border border-border">
                <div>
                  <span className="text-2xs text-text-muted block">Đơn Đã Vào Tiền Thật</span>
                  <strong className="text-base">
                    {v4State?.finance_roi?.verified_paid_orders ?? 0} đơn
                  </strong>
                </div>
                <div>
                  <span className="text-2xs text-text-muted block">Doanh Thu Thuần</span>
                  <strong className="text-base">
                    {(v4State?.finance_roi?.net_revenue_vnd ?? 0).toLocaleString('vi-VN')} đ
                  </strong>
                </div>
                <div>
                  <span className="text-2xs text-text-muted block">Tổng Chi Phí Tháng</span>
                  <strong>
                    {(v4State?.finance_roi?.total_cost_vnd ?? 0).toLocaleString('vi-VN')} đ
                  </strong>
                </div>
                <div>
                  <span className="text-2xs text-text-muted block">ROI Tháng (Luật Thép #3)</span>
                  <strong>{String(v4State?.finance_roi?.monthly_roi_pct ?? '—')}</strong>
                </div>
              </div>
            </div>

            <div>
              <h3 className="font-bold text-sm mb-3">2. Tạo Mã Thanh Toán Tự Động VietQR 24/7</h3>
              <div className="flex gap-2 bg-bg p-4 border border-border items-center">
                <input
                  value={orderCode}
                  onChange={(e) => setOrderCode(e.target.value)}
                  className="w-28 px-3 py-2 bg-surface border border-border text-xs"
                  placeholder="Mã DH..."
                />
                <input
                  value={orderAmount}
                  onChange={(e) => setOrderAmount(e.target.value)}
                  className="flex-1 px-3 py-2 bg-surface border border-border text-xs"
                  placeholder="Số tiền (đ)"
                />
                <button
                  type="button"
                  onClick={() => void handleCreateVietQrOrder()}
                  className="px-4 py-2 bg-accent text-white font-bold text-2xs cursor-pointer"
                >
                  Tạo QR
                </button>
              </div>
              {createdQrUrl && (
                <p className="text-2xs text-text-muted mt-2 break-all">
                  Link VietQR tự động: {createdQrUrl}
                </p>
              )}
            </div>

            <div>
              <h3 className="font-bold text-sm mb-3">
                3. Bảng Chi Phí Phân Bổ & Giờ Tiết Kiệm Từng Nhân Sự AI
              </h3>
              <div className="flex flex-col gap-2">
                {(v4State?.finance_roi?.per_bot_roi ?? []).map((b) => (
                  <div
                    key={b.agent_slug}
                    className="p-3 bg-bg border border-border flex justify-between items-center text-2xs"
                  >
                    <div>
                      <strong className="block">{b.display_name}</strong>
                      <span className="text-text-muted">
                        Xong: {b.done_tasks} việc · Tiết kiệm: {b.hours_saved}h
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="block">
                        Phân bổ: {b.allocated_cost_vnd.toLocaleString('vi-VN')} đ
                      </span>
                      <span className="text-text-muted">Chi phí/việc: {b.cost_per_task_vnd}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div data-testid="v5-model-eval-panel">
              <div className="flex items-center justify-between mb-2 gap-2">
                <h3 className="font-bold text-sm">
                  4. Định Tuyến Model (Opus / Sonnet / Haiku) & Đề Xuất Chấm Mù
                </h3>
                <button
                  type="button"
                  data-testid="btn-refresh-model-eval"
                  onClick={() => void fetchModelEval()}
                  className="px-3 py-1 text-2xs border border-border hover:border-accent cursor-pointer shrink-0"
                >
                  Cập nhật
                </button>
              </div>

              <div
                className="p-3 mb-3 border text-2xs"
                style={{
                  background: VN_BADGE_COLORS.dangerBg,
                  borderColor: VN_BADGE_COLORS.dangerBorder,
                }}
              >
                <strong>Cổng Làn Đỏ CEO:</strong> Đổi model vai/kỹ năng chỉ được áp dụng khi có mã
                phê duyệt đã DUYỆT trong <code>ops/DECISIONS.md</code>.
              </div>

              <div className="grid grid-cols-3 gap-2 mb-3 text-2xs text-center">
                <div className="p-2 bg-bg border border-border">
                  <span className="text-text-muted block">Opus</span>
                  <strong>{modelDist.opus} vai</strong>
                </div>
                <div className="p-2 bg-bg border border-border">
                  <span className="text-text-muted block">Sonnet</span>
                  <strong>{modelDist.sonnet} vai</strong>
                </div>
                <div className="p-2 bg-bg border border-border">
                  <span className="text-text-muted block">Haiku</span>
                  <strong>{modelDist.haiku} vai</strong>
                </div>
              </div>

              <div data-testid="v5-model-eval-table" className="flex flex-col gap-2">
                {effectiveModelRecs.length === 0 ? (
                  <p className="text-2xs text-text-muted p-3 bg-bg border border-border">
                    Chưa có đề xuất điều chỉnh model (cần &gt;= 5 phiếu chấm mù/kỹ năng để đề xuất
                    nâng bậc hoặc &gt;= 10 phiếu đạt &gt;= 9/10 để chạy thử hạ bậc).
                  </p>
                ) : (
                  effectiveModelRecs.map((rec) => {
                    const recKey = `${rec.agent_slug}:${rec.skill_name}`;
                    const isUpgrade = rec.action === 'upgrade';
                    return (
                      <div
                        key={recKey}
                        data-testid={`model-eval-row-${rec.agent_slug}-${rec.skill_name}`}
                        className="p-3 bg-bg border border-border flex flex-col gap-1.5 text-2xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <strong className="truncate">
                            {rec.agent_slug} · {rec.skill_name}
                          </strong>
                          <span
                            className="px-2 py-0.5 border font-bold shrink-0"
                            style={{
                              borderColor: isUpgrade
                                ? VN_BADGE_COLORS.warningBorder
                                : VN_BADGE_COLORS.successBorder,
                              color: isUpgrade
                                ? VN_BADGE_COLORS.warningBorder
                                : VN_BADGE_COLORS.successBorder,
                            }}
                          >
                            {isUpgrade ? 'Nâng bậc' : 'Thử hạ bậc'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-text-muted">
                          <span>
                            {formatModelTierLabel(rec.current_model)} -&gt;{' '}
                            <strong>{formatModelTierLabel(rec.recommended_model)}</strong>
                          </span>
                          <span>
                            Mẫu: {rec.sample_size} phiếu
                            {rec.avg_round1_score !== undefined
                              ? ` · TB ${rec.avg_round1_score}/10`
                              : ''}
                          </span>
                        </div>
                        <p className="text-text-muted">{rec.reason}</p>
                        <div className="flex gap-2 mt-1">
                          <input
                            data-testid={`input-model-dec-${rec.agent_slug}-${rec.skill_name}`}
                            value={decisionIdByRec[recKey] ?? ''}
                            onChange={(e) =>
                              setDecisionIdByRec((prev) => ({
                                ...prev,
                                [recKey]: e.target.value,
                              }))
                            }
                            placeholder="Mã DEC đã duyệt (VD: DEC-001)"
                            className="flex-1 px-2.5 py-1 bg-surface border border-border text-text text-2xs"
                          />
                          <button
                            type="button"
                            data-testid={`btn-apply-model-${rec.agent_slug}-${rec.skill_name}`}
                            disabled={busyModelRecKey === recKey}
                            onClick={() => void handleApplyModelEval(rec)}
                            className={`px-3 py-1 border border-border shrink-0 ${
                              busyModelRecKey === recKey
                                ? 'opacity-60 cursor-not-allowed text-text-muted'
                                : 'hover:border-accent cursor-pointer'
                            }`}
                          >
                            {busyModelRecKey === recKey ? 'Đang áp dụng...' : 'Áp dụng'}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

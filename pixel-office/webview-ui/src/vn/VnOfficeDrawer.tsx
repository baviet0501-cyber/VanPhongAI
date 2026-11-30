import { useCallback, useEffect, useState } from 'react';

import { VN_BADGE_COLORS } from '../constants.js';
import type { StationDrawerTab } from '../office/diorama/DioramaCanvas.js';

export interface TrustRosterItem {
  agent_slug: string;
  display_name: string;
  block_name: string;
  trust_level: number;
  trust_label: string;
  consecutive_pass_streak: number;
  clean_days_streak: number;
  total_done_tasks: number;
  total_demotions: number;
  last_demotion_reason?: string | null;
  eligible_promotion_to?: number | null;
  peer_reviewer: string;
}

export interface OfficeTaskItem {
  task_code: string;
  goal_title: string;
  title: string;
  assignee_slug: string;
  assignee_name: string;
  reviewer_slug: string;
  status: string;
  review_score?: number | null;
  requires_ceo_approval: number;
}

export interface DecisionItem {
  id: string;
  department: string;
  proposal: string;
  state: string;
  lane?: string;
}

export interface BotRoiRow {
  agent_slug: string;
  display_name: string;
  allocated_cost_vnd: number;
  done_tasks: number;
  cost_per_task_vnd: number | string;
  hours_saved: number;
  value_saved_vnd: number;
  needs_optimization: boolean;
}

export interface V4StateSnapshot {
  trust_roster: TrustRosterItem[];
  tasks: OfficeTaskItem[];
  decisions: DecisionItem[];
  pending_decisions_count: number;
  daily_21h_report?: {
    sections: Record<string, string[]>;
    formatted_text: string;
  };
  finance_roi?: {
    verified_paid_orders: number;
    net_revenue_vnd: number;
    total_cost_vnd: number;
    net_profit_vnd: number;
    aov_vnd: number | string;
    cpa_ads_vnd: number | string;
    monthly_roi_pct: number | string;
    per_bot_roi: BotRoiRow[];
  };
  knowledge_audit?: {
    line_6_diagnosis: string;
    total_active_memories: number;
  };
}

export interface VnOfficeDrawerProps {
  tab: StationDrawerTab;
  onTabChange: (tab: StationDrawerTab) => void;
  onClose: () => void;
  v4State: V4StateSnapshot | null;
  onRefreshState: () => Promise<void>;
}

function trustBadgeColor(level: number): string {
  if (level <= 1) return VN_BADGE_COLORS.trustLv1;
  if (level === 2) return VN_BADGE_COLORS.trustLv2;
  if (level === 3) return VN_BADGE_COLORS.trustLv3;
  if (level === 4) return VN_BADGE_COLORS.trustLv4;
  return VN_BADGE_COLORS.trustLv5;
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
    const res = await fetch('/api/v4/goals/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        muc_tieu: goalMucTieu,
        han: goalHan,
        ngan_sach_vnd: Number(goalBudget) || 0,
        rang_buoc: goalRangBuoc,
        xong_khi: goalXongKhi,
        can_toi_duyet: goalCanDuyet,
      }),
    });
    const data = (await res.json()) as { ok?: boolean; premortem_top_risk?: string };
    if (res.ok && data.ok) {
      setStatusBanner(`Đã họp 1 vòng & tạo chuỗi việc! Rủi ro cần canh: ${data.premortem_top_risk ?? ''}`);
      await onRefreshState();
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

  const runMemorySearch = useCallback(async () => {
    if (!memQuery.trim()) return;
    const res = await fetch('/api/memory/recall', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: memQuery, verified_only: verifiedOnly, limit: 6 }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        results?: Array<{
          id: number;
          title: string;
          content: string;
          department: string;
          confidence_tier?: string;
        }>;
      };
      setMemResults(data.results ?? []);
    }
  }, [memQuery, verifiedOnly]);

  useEffect(() => {
    if (tab === 'memory') {
      void runMemorySearch();
    }
  }, [tab, runMemorySearch]);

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
                2. Thang Tin Cậy 5 Nấc & Cầu Chì Tự Ngắt Ban Đêm (9 Nhân Sự)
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
                    <div className="text-2xs text-text-muted flex justify-between">
                      <span>Chuỗi &gt;=8/10: {r.consecutive_pass_streak}/10</span>
                      <span>Chấm chéo bởi: {r.peer_reviewer}</span>
                    </div>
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
                {(v4State?.tasks ?? []).slice(0, 10).map((t) => (
                  <div key={t.task_code} className="p-4 border border-border bg-bg flex flex-col gap-2">
                    <div className="flex justify-between">
                      <span className="font-bold">
                        [{t.task_code}] {t.title}
                      </span>
                      <span className="text-2xs uppercase px-2 border border-border">{t.status}</span>
                    </div>
                    <div className="text-2xs text-text-muted flex justify-between">
                      <span>Làm: {t.assignee_name}</span>
                      <span>
                        Chấm: {t.reviewer_slug} ({t.review_score ?? '—'}/10)
                      </span>
                    </div>
                    {t.status !== 'done' && (
                      <button
                        type="button"
                        onClick={() => void handleQuickPeerPass(t.task_code)}
                        className="self-start px-4 py-1 text-2xs border border-border hover:border-accent cursor-pointer"
                      >
                        Nộp & Chấm Chéo (9/10)
                      </button>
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
          </>
        )}
      </div>
    </div>
  );
}

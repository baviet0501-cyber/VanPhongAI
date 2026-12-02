// typescript ~5.9 / pixel-office/webview-ui/src/crm/views/OverviewDashboardView.tsx / Module 1: Dashboard
import { useState } from 'react';

import {
  nextOnboardingStatus,
  summarizeOnboardingProgress,
} from '../../vn/vnOfficeDrawerHelpers.js';
import { normalizeNfc, postJson } from '../crmApi.js';
import type { CrmSectionRenderContext } from '../CrmAppShell.js';

const SIX_QUICK_COMMANDS: readonly string[] = [
  'Báo cáo 21:00 tối nay',
  'Quét việc kẹt quá 3h',
  'Khám sức khỏe thanh toán 07:30',
  'Đối soát 3 luật thép 22:00',
  'Kiểm tra 3 bài nghiệm thu đội hình',
  'Rà mâu thuẫn kho tri thức',
];

function formatVnd(amount: number | string | undefined): string {
  const num = typeof amount === 'number' ? amount : Number(amount ?? 0);
  if (!Number.isFinite(num)) return '0đ';
  return `${num.toLocaleString('vi-VN')}đ`;
}

export function OverviewDashboardView({ ctx }: { ctx: CrmSectionRenderContext }) {
  const [quickCmdOutput, setQuickCmdOutput] = useState<string>('');
  const [checkoutStatus, setCheckoutStatus] = useState<string>('');
  const [busy, setBusy] = useState(false);

  const tasks = ctx.v4State?.tasks ?? [];
  const openTasks = tasks.filter((t) => t.status !== 'done').length;
  const pendingDecisions = ctx.v4State?.pending_decisions_count ?? 0;
  const netRevenue = ctx.v4State?.finance_roi?.net_revenue_vnd ?? 0;
  const verifiedMemories =
    ctx.overview?.stats?.active_memories ??
    ctx.v4State?.knowledge_audit?.total_active_memories ??
    0;
  const onboardingSteps = ctx.v4State?.onboarding ?? [];
  const onboardingSummary = summarizeOnboardingProgress(onboardingSteps);

  const runQuickCommand = async (cmdText: string) => {
    setBusy(true);
    const res = await postJson<{ summary?: string; formatted_text?: string }>(
      '/api/v4/commands/quick',
      { command_text: normalizeNfc(cmdText) },
    );
    setBusy(false);
    setQuickCmdOutput(
      String(res.data.summary ?? res.data.formatted_text ?? JSON.stringify(res.data, null, 2)),
    );
    await ctx.onRefresh();
  };

  const toggleOnboardingStep = async (stepNumber: number, currentStatus: string) => {
    const nextStatus = nextOnboardingStatus(currentStatus);
    await postJson('/api/v4/onboarding/step', {
      step_number: stepNumber,
      status: nextStatus,
      evidence: 'Cập nhật trên Trang Quản Trị CRM',
    });
    await ctx.onRefresh();
  };

  const checkPaymentHealth = async () => {
    try {
      const res = await fetch('/api/v4/health-checkout');
      const data = (await res.json()) as { healthy?: boolean; passed_signals?: number };
      setCheckoutStatus(
        data.healthy
          ? `Khỏe mạnh (${data.passed_signals ?? 4}/4 tín hiệu VietQR + SePay xanh)`
          : 'Cần kiểm tra lại đường thanh toán!',
      );
    } catch {
      setCheckoutStatus('Không kết nối được cổng kiểm tra 07:30');
    }
  };

  return (
    <div data-testid="crm-overview-view">
      <h2 className="crm-page-title">Tổng quan Điều hành Doanh nghiệp AI</h2>
      <p className="crm-page-desc">
        Bàn điều khiển trung tâm theo thời gian thực dành cho chủ doanh nghiệp — giám sát kết quả
        đầu ra, cổng duyệt Làn Đỏ và doanh thu tiền thật.
      </p>

      {ctx.pendingQuestions.length > 0 ? (
        <div className="crm-banner">
          <div>
            <strong>
              Đang có {ctx.pendingQuestions.length} câu hỏi trực tiếp từ Claude Desktop App chờ bạn
              chọn phương án!
            </strong>
            <div style={{ fontSize: 12.5 }}>
              Vai hỏi: {ctx.pendingQuestions[0].role_title} —{' '}
              {ctx.pendingQuestions[0].questions[0]?.question}
            </div>
          </div>
          <button
            type="button"
            className="crm-btn"
            data-variant="primary"
            onClick={ctx.onOpenQuestionModal}
          >
            Mở Hộp Trả Lời Ngay
          </button>
        </div>
      ) : null}

      <div className="crm-grid-4">
        <div className="crm-card">
          <div className="crm-card-title">Phiếu việc đang mở</div>
          <div className="crm-kpi-value">{openTasks}</div>
          <div className="crm-kpi-sub">Tổng số phiếu: {tasks.length}</div>
        </div>

        <div className="crm-card">
          <div className="crm-card-title">Tờ trình Làn Đỏ chờ duyệt</div>
          <div className="crm-kpi-value">{pendingDecisions}</div>
          <div className="crm-kpi-sub">
            <button
              type="button"
              className="crm-btn crm-btn-sm"
              onClick={() => ctx.onNavigateSection('approvals')}
            >
              Mở Cổng Phê Duyệt
            </button>
          </div>
        </div>

        <div className="crm-card">
          <div className="crm-card-title">Doanh thu tiền thật SePay</div>
          <div className="crm-kpi-value">{formatVnd(netRevenue)}</div>
          <div className="crm-kpi-sub">
            Đơn thanh toán xác thực: {ctx.v4State?.finance_roi?.verified_paid_orders ?? 0}
          </div>
        </div>

        <div className="crm-card">
          <div className="crm-card-title">Sự thật &amp; Quy tắc hiệu lực</div>
          <div className="crm-kpi-value">{verifiedMemories}</div>
          <div className="crm-kpi-sub">
            Vector ngữ nghĩa: {ctx.overview?.stats?.neural_vec_enabled ? 'Bật (ONNX)' : 'VN-FTS5'}
          </div>
        </div>
      </div>

      <div className="crm-grid-2">
        <div className="crm-card">
          <div className="crm-card-header">
            <h3 className="crm-card-title">
              Tiến độ Triển khai 10 Bước ({onboardingSummary.done}/{onboardingSummary.total} ·{' '}
              {onboardingSummary.percent}%)
            </h3>
            <button type="button" className="crm-btn crm-btn-sm" onClick={ctx.onOpenOnboarding}>
              Khảo sát lại
            </button>
          </div>
          <div className="crm-table-wrap">
            <table className="crm-table">
              <thead>
                <tr>
                  <th>Bước</th>
                  <th>Hạng mục</th>
                  <th>Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {onboardingSteps.map((step) => {
                  const tone =
                    step.status === 'done'
                      ? 'success'
                      : step.status === 'in_progress'
                        ? 'warning'
                        : 'primary';
                  return (
                    <tr key={step.step_number}>
                      <td>{step.step_number}</td>
                      <td>{step.title}</td>
                      <td>
                        <button
                          type="button"
                          className="crm-badge"
                          data-tone={tone}
                          style={{ border: 'none', cursor: 'pointer' }}
                          onClick={() => void toggleOnboardingStep(step.step_number, step.status)}
                        >
                          {step.status}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="crm-card">
          <div className="crm-card-header">
            <h3 className="crm-card-title">6 Lệnh Điều Hành Nhanh &amp; Khám Thanh Toán 07:30</h3>
            <button
              type="button"
              className="crm-btn crm-btn-sm"
              onClick={() => void checkPaymentHealth()}
            >
              Khám 07:30
            </button>
          </div>

          {checkoutStatus ? (
            <div className="crm-banner" style={{ marginBottom: 10 }}>
              <span>{checkoutStatus}</span>
            </div>
          ) : null}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
            {SIX_QUICK_COMMANDS.map((cmd) => (
              <button
                key={cmd}
                type="button"
                className="crm-btn crm-btn-sm"
                disabled={busy}
                onClick={() => void runQuickCommand(cmd)}
              >
                {cmd}
              </button>
            ))}
          </div>

          {quickCmdOutput ? <pre className="crm-pre">{quickCmdOutput}</pre> : null}

          {ctx.overview?.handoffs && ctx.overview.handoffs.length > 0 ? (
            <div style={{ marginTop: 14 }}>
              <div style={{ fontWeight: 600, marginBottom: 6 }}>Bàn giao mới nhất giữa các phòng:</div>
              {ctx.overview.handoffs.slice(0, 4).map((h) => (
                <div
                  key={h.department}
                  style={{
                    padding: '6px 0',
                    borderBottom: '1px solid var(--crm-border)',
                    fontSize: 12.5,
                  }}
                >
                  <strong>[{h.department}]</strong> {h.working_on} → <em>{h.next_steps}</em>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

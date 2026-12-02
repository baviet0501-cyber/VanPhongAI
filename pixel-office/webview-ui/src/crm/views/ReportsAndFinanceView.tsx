// typescript ~5.9 / pixel-office/webview-ui/src/crm/views/ReportsAndFinanceView.tsx / Module 5: Reports & SePay ROI
import { useState } from 'react';

import { summarizeModelDistribution } from '../../vn/vnOfficeDrawerHelpers.js';
import { normalizeNfc, postJson } from '../crmApi.js';
import type { CrmSectionRenderContext } from '../CrmAppShell.js';

function formatVnd(val: number | string | undefined): string {
  const num = typeof val === 'number' ? val : Number(val ?? 0);
  if (!Number.isFinite(num)) return String(val ?? '0đ');
  return `${num.toLocaleString('vi-VN')}đ`;
}

export function ReportsAndFinanceView({ ctx }: { ctx: CrmSectionRenderContext }) {
  const [costTitle, setCostTitle] = useState('');
  const [costAmount, setCostAmount] = useState('500000');
  const [costGroup, setCostGroup] = useState('Bộ não AI');
  const [costAgent, setCostAgent] = useState('shared');
  const [safetyReport, setSafetyReport] = useState<string>('');

  const fin = ctx.v4State?.finance_roi;
  const report21h = ctx.v4State?.daily_21h_report;
  const modelDist = summarizeModelDistribution(ctx.fullRoster);

  const handleAddCost = async () => {
    if (!costTitle.trim()) return;
    await postJson('/api/v4/finance/cost', {
      title: normalizeNfc(costTitle),
      cost_group: normalizeNfc(costGroup),
      amount_vnd: Number.parseInt(costAmount, 10) || 0,
      agent_slug: normalizeNfc(costAgent),
      cost_type: 'fixed',
      note: 'Nhập từ Trang Quản Trị CRM',
    });
    setCostTitle('');
    await ctx.onRefresh();
  };

  const runSafetyAudit = async () => {
    try {
      const res = await fetch('/api/v4/audit/safety');
      const data = (await res.json()) as { ok?: boolean; findings?: unknown[] };
      setSafetyReport(
        data.ok
          ? 'Kiểm toán an toàn ĐẠT 100%: 0 lộ khóa bí mật, 0 SĐT thô trong Wiki, 0 giả định treo.'
          : `Phát hiện ${(data.findings ?? []).length} cảnh báo cần xử lý: ${JSON.stringify(data.findings, null, 2)}`,
      );
    } catch {
      setSafetyReport('Không gọi được API kiểm toán an toàn.');
    }
  };

  return (
    <div data-testid="crm-reports-view">
      <h2 className="crm-page-title">Báo cáo Ngày 21:00, Tài chính SePay &amp; ROI Nhân sự AI</h2>
      <p className="crm-page-desc">
        Đối soát theo 3 Luật Thép Kế Toán (chỉ tính tiền thật khớp webhook SePay), đo giờ tiết kiệm
        và chi phí phân bổ trên từng đầu việc của đội ngũ AI.
      </p>

      <div className="crm-grid-4">
        <div className="crm-card">
          <div className="crm-card-title">Doanh thu ròng xác thực</div>
          <div className="crm-kpi-value">{formatVnd(fin?.net_revenue_vnd)}</div>
          <div className="crm-kpi-sub">Đơn tiền thật: {fin?.verified_paid_orders ?? 0}</div>
        </div>
        <div className="crm-card">
          <div className="crm-card-title">Tổng chi phí vận hành</div>
          <div className="crm-kpi-value">{formatVnd(fin?.total_cost_vnd)}</div>
          <div className="crm-kpi-sub">Gồm thuê bao AI &amp; quảng cáo</div>
        </div>
        <div className="crm-card">
          <div className="crm-card-title">Lợi nhuận ròng</div>
          <div className="crm-kpi-value">{formatVnd(fin?.net_profit_vnd)}</div>
          <div className="crm-kpi-sub">ROI tháng: {fin?.monthly_roi_pct ?? 0}%</div>
        </div>
        <div className="crm-card">
          <div className="crm-card-title">Phân bổ Bậc Model đang bật</div>
          <div className="crm-kpi-value">
            {modelDist.opus} / {modelDist.sonnet} / {modelDist.haiku}
          </div>
          <div className="crm-kpi-sub">Opus / Sonnet / Haiku</div>
        </div>
      </div>

      <div className="crm-grid-2">
        <div className="crm-card">
          <div className="crm-card-header">
            <h3 className="crm-card-title">Báo cáo Tối 21:00 dành cho Chủ doanh nghiệp</h3>
            <button type="button" className="crm-btn crm-btn-sm" onClick={() => void runSafetyAudit()}>
              Kiểm toán An toàn Workspace
            </button>
          </div>
          {safetyReport ? <div className="crm-banner">{safetyReport}</div> : null}
          <pre className="crm-pre">
            {report21h?.formatted_text ?? 'Chưa có dữ liệu tổng kết 21:00 hôm nay.'}
          </pre>
        </div>

        <div className="crm-card">
          <h3 className="crm-card-title" style={{ marginBottom: 10 }}>
            Ghi nhận Khoản Chi phí mới (Đối soát 22:00)
          </h3>
          <div className="crm-grid-2">
            <div>
              <label style={{ fontSize: 12, fontWeight: 600 }}>Tên khoản chi</label>
              <input
                type="text"
                className="crm-input"
                placeholder="VD: Ngân sách chạy thử bài 01"
                value={costTitle}
                onChange={(ev) => setCostTitle(ev.target.value)}
              />
            </div>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600 }}>Số tiền (VNĐ)</label>
              <input
                type="number"
                className="crm-input"
                value={costAmount}
                onChange={(ev) => setCostAmount(ev.target.value)}
              />
            </div>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600 }}>Nhóm chi phí</label>
              <select
                className="crm-select"
                value={costGroup}
                onChange={(ev) => setCostGroup(ev.target.value)}
              >
                <option value="Bộ não AI">Bộ não AI</option>
                <option value="Quảng cáo">Quảng cáo</option>
                <option value="Hạ tầng & Công cụ">Hạ tầng &amp; Công cụ</option>
              </select>
            </div>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600 }}>Gắn cho vai AI</label>
              <input
                type="text"
                className="crm-input"
                value={costAgent}
                onChange={(ev) => setCostAgent(ev.target.value)}
              />
            </div>
          </div>
          <button
            type="button"
            className="crm-btn"
            data-variant="primary"
            onClick={() => void handleAddCost()}
          >
            Lưu Khoản Chi &amp; Tính Lại ROI
          </button>
        </div>
      </div>

      <div className="crm-card">
        <h3 className="crm-card-title" style={{ marginBottom: 10 }}>
          Bảng Hiệu suất &amp; Giờ tiết kiệm từng Nhân sự AI (Đo theo sản phẩm đầu ra)
        </h3>
        <div className="crm-table-wrap">
          <table className="crm-table">
            <thead>
              <tr>
                <th>Nhân sự AI</th>
                <th>Việc hoàn tất</th>
                <th>Giờ tiết kiệm</th>
                <th>Chi phí phân bổ</th>
                <th>Chi phí / Việc</th>
                <th>Giá trị quy đổi</th>
                <th>Đánh giá</th>
              </tr>
            </thead>
            <tbody>
              {(fin?.per_bot_roi ?? []).map((row) => (
                <tr key={row.agent_slug}>
                  <td>
                    <strong>{row.display_name}</strong>
                  </td>
                  <td>{row.done_tasks}</td>
                  <td>{row.hours_saved} giờ</td>
                  <td>{formatVnd(row.allocated_cost_vnd)}</td>
                  <td>{formatVnd(row.cost_per_task_vnd)}</td>
                  <td>{formatVnd(row.value_saved_vnd)}</td>
                  <td>
                    <span
                      className="crm-badge"
                      data-tone={row.needs_optimization ? 'warning' : 'success'}
                    >
                      {row.needs_optimization ? 'Cần tối ưu luồng' : 'Hiệu quả tốt'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

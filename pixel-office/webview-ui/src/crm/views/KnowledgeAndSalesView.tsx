// typescript ~5.9 / pixel-office/webview-ui/src/crm/views/KnowledgeAndSalesView.tsx / Module 6: Memory, Backup Hub & Sales
import { useCallback, useEffect, useState } from 'react';

import {
  fetchBackupHubStatus,
  fetchWorkflowRetrospective,
  normalizeNfc,
  postJson,
  recallMemoriesApi,
} from '../crmApi.js';
import type { CrmSectionRenderContext } from '../CrmAppShell.js';
import type {
  BackupHubStatusPayload,
  MemoryRecallItem,
  WorkflowRetrospectivePayload,
} from '../crmTypes.js';

export interface KnowledgeAndSalesViewProps {
  ctx: CrmSectionRenderContext;
  initialRetrospective?: WorkflowRetrospectivePayload | null;
  initialBackupStatus?: BackupHubStatusPayload | null;
}

export function KnowledgeAndSalesView({
  ctx,
  initialRetrospective = null,
  initialBackupStatus = null,
}: KnowledgeAndSalesViewProps) {
  // Memory search & remember
  const [query, setQuery] = useState('');
  const [asOf, setAsOf] = useState('');
  const [verifiedOnly, setVerifiedOnly] = useState(true);
  const [results, setResults] = useState<MemoryRecallItem[]>([]);
  const [memTitle, setMemTitle] = useState('');
  const [memContent, setMemContent] = useState('');
  const [memDept, setMemDept] = useState('global');

  // Retrospective & Backup Hub
  const [retro, setRetro] = useState<WorkflowRetrospectivePayload | null>(initialRetrospective);
  const [backupStatus, setBackupStatus] = useState<BackupHubStatusPayload | null>(
    initialBackupStatus,
  );
  const [hubUrlInput, setHubUrlInput] = useState(initialBackupStatus?.hub_url ?? '');
  const [hubTokenInput, setHubTokenInput] = useState('');
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupNotice, setBackupNotice] = useState('');
  const [showMarkdownDigest, setShowMarkdownDigest] = useState(false);

  // Sales tools (VietQR, Lead Score, Inbox Drafter)
  const [orderCode, setOrderCode] = useState('DH261202');
  const [productName, setProductName] = useState('Gói Chuẩn Doanh Nghiệp');
  const [orderAmount, setOrderAmount] = useState('4900000');
  const [qrResult, setQrResult] = useState<{ qr_image_url?: string; transfer_content?: string } | null>(
    null,
  );
  const [customerInbox, setCustomerInbox] = useState('');
  const [draftedReply, setDraftedReply] = useState('');
  const [leadScoreOut, setLeadScoreOut] = useState<string>('');

  const loadBackupAndRetro = useCallback(async () => {
    const [r, b] = await Promise.all([fetchWorkflowRetrospective(), fetchBackupHubStatus()]);
    if (r) setRetro(r);
    if (b) {
      setBackupStatus(b);
      setHubUrlInput((prev) => prev || b.hub_url || '');
    }
  }, []);

  useEffect(() => {
    if (!initialRetrospective || !initialBackupStatus) {
      void loadBackupAndRetro();
    }
  }, [initialBackupStatus, initialRetrospective, loadBackupAndRetro]);

  const handleRecall = async () => {
    if (!query.trim()) return;
    const items = await recallMemoriesApi({
      query,
      as_of: asOf || undefined,
      verified_only: verifiedOnly,
    });
    setResults(items);
  };

  const handleRemember = async () => {
    if (!memTitle.trim() || !memContent.trim()) return;
    await postJson('/api/memory/remember', {
      title: normalizeNfc(memTitle),
      content: normalizeNfc(memContent),
      department: memDept,
      confidence_tier: 'VERIFIED',
    });
    setMemTitle('');
    setMemContent('');
    await ctx.onRefresh();
  };

  const handleSaveHubConfig = async () => {
    setBackupBusy(true);
    const res = await postJson<{ detail?: string; hub_configured?: boolean }>(
      '/api/v4/backup/config',
      {
        hub_url: normalizeNfc(hubUrlInput),
        hub_token: hubTokenInput.trim() ? normalizeNfc(hubTokenInput) : null,
      },
    );
    setBackupBusy(false);
    setHubTokenInput('');
    setBackupNotice(
      res.ok
        ? 'Đã lưu cấu hình Hub Backup vào kho khóa ngoài workspace (secrets/<slug>.env).'
        : `Lỗi cấu hình Hub: ${String(res.data.detail ?? 'URL không hợp lệ')}`,
    );
    await loadBackupAndRetro();
  };

  const handleCreateBackup = async (syncNow: boolean) => {
    setBackupBusy(true);
    const res = await postJson<{
      snapshot?: { snapshot_id?: string; sync_status?: string };
      sync?: { synced_count?: number };
    }>('/api/v4/backup/create', { sync_now: syncNow });
    setBackupBusy(false);
    if (res.ok) {
      setBackupNotice(
        syncNow && (res.data.sync?.synced_count ?? 0) > 0
          ? `Đã tạo bản chụp ${res.data.snapshot?.snapshot_id} và đẩy thành công về Hub công ty mẹ!`
          : `Đã đóng gói bản chụp ${res.data.snapshot?.snapshot_id} an toàn trên máy (local_only).`,
      );
      await loadBackupAndRetro();
    }
  };

  const handleSyncPendingBackups = async () => {
    setBackupBusy(true);
    const res = await postJson<{ synced_count?: number; message?: string }>(
      '/api/v4/backup/sync',
      {},
    );
    setBackupBusy(false);
    setBackupNotice(
      res.data.message ?? `Đã đồng bộ ${res.data.synced_count ?? 0} gói backup về Hub trung tâm.`,
    );
    await loadBackupAndRetro();
  };

  const handleCreateOrderQr = async () => {
    const res = await postJson<{ qr_image_url?: string; transfer_content?: string }>(
      '/api/v4/orders/create',
      {
        order_code: normalizeNfc(orderCode),
        product_name: normalizeNfc(productName),
        amount_vnd: Number.parseInt(orderAmount, 10) || 0,
      },
    );
    if (res.ok) {
      setQrResult(res.data);
      await ctx.onRefresh();
    }
  };

  const handleDraftReply = async () => {
    if (!customerInbox.trim()) return;
    const res = await postJson<{ reply_draft?: string; action?: string }>(
      '/api/v4/sales/draft-reply',
      { customer_message: normalizeNfc(customerInbox) },
    );
    setDraftedReply(`[${res.data.action ?? 'safe'}] ${res.data.reply_draft ?? ''}`);
  };

  const handleScoreLead = async () => {
    const res = await postJson<{ total_score?: number; tier?: string; next_action?: string }>(
      '/api/sales/score-lead',
      {
        has_specific_operational_pain: true,
        urgency_days: 7,
        buyer_role: 'ceo',
        budget_fit_confirmed: true,
        vat_invoice_required: true,
      },
    );
    setLeadScoreOut(
      `Điểm VN-CHAMP-BANT: ${res.data.total_score ?? 0}/100 (${res.data.tier ?? ''}) — ${res.data.next_action ?? ''}`,
    );
  };

  return (
    <div data-testid="crm-knowledge-sales-view">
      <h2 className="crm-page-title">
        Kho Tri thức Doanh nghiệp, Hồ sơ Cải tiến Luồng &amp; Backup Hub
      </h2>
      <p className="crm-page-desc">
        Đọc chẩn đoán điểm nghẽn để cải tiến quy trình, sao lưu bộ não doanh nghiệp đẩy về Hub công
        ty mẹ, tra cứu ký ức đa thời gian và công cụ bán hàng VietQR.
      </p>

      {/* Section A: Company Brain Backup & Upstream Hub Sync + Workflow Retrospective */}
      <div className="crm-grid-2">
        <div className="crm-card">
          <div className="crm-card-header">
            <div>
              <h3 className="crm-card-title">
                Đọc Chẩn Đoán Cải Tiến Luồng ({retro?.display_name || 'Doanh nghiệp hiện tại'})
              </h3>
              <div style={{ fontSize: 12, opacity: 0.78 }}>
                Rút trích từ lịch sử chấm chéo, bài Sếp sửa và các SKILL.md đã tùy biến
              </div>
            </div>
            <button
              type="button"
              className="crm-btn crm-btn-sm"
              onClick={() => setShowMarkdownDigest((v) => !v)}
            >
              {showMarkdownDigest ? 'Ẩn Markdown' : 'Đọc HO-SO-CAI-TIEN-LUONG.md'}
            </button>
          </div>

          {showMarkdownDigest && retro?.report_markdown ? (
            <pre className="crm-pre" style={{ marginBottom: 12 }}>
              {retro.report_markdown}
            </pre>
          ) : null}

          <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>
            Điểm nghẽn theo Kỹ năng (`SKILL.md` × Chấm chéo):
          </div>
          {(retro?.skill_bottlenecks ?? []).length === 0 ? (
            <div style={{ fontSize: 12.5, opacity: 0.75, marginBottom: 10 }}>
              Chưa có dữ liệu chấm chéo tích lũy.
            </div>
          ) : (
            <div className="crm-table-wrap" style={{ marginBottom: 10 }}>
              <table className="crm-table">
                <thead>
                  <tr>
                    <th>Skill</th>
                    <th>Tỷ lệ đậu</th>
                    <th>Điểm TB</th>
                    <th>Tiêu chí hay hụt</th>
                  </tr>
                </thead>
                <tbody>
                  {(retro?.skill_bottlenecks ?? []).map((sb) => (
                    <tr key={sb.skill_name}>
                      <td>
                        <code>{sb.skill_name}</code>
                      </td>
                      <td>{sb.pass_rate_pct}%</td>
                      <td>{sb.avg_score}/10</td>
                      <td>{sb.weakest_axis}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {(retro?.top_peer_review_fixes ?? []).length > 0 ? (
            <div style={{ marginBottom: 10 }}>
              <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 4 }}>
                Lỗi bị bắt lặp lại nhiều nhất:
              </div>
              {(retro?.top_peer_review_fixes ?? []).slice(0, 5).map((fx) => (
                <div key={fx.fix_text} style={{ fontSize: 12.5 }}>
                  • ({fx.count} lần) {fx.fix_text}
                </div>
              ))}
            </div>
          ) : null}

          <div>
            <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 4 }}>
              Quy trình `.claude/skills` đã tùy biến riêng ({retro?.customized_skills.length ?? 0}):
            </div>
            {(retro?.customized_skills ?? []).map((rel) => (
              <span key={rel} className="crm-badge" style={{ marginRight: 6, marginBottom: 4 }}>
                {rel}
              </span>
            ))}
          </div>
        </div>

        <div className="crm-card">
          <div className="crm-card-header">
            <div>
              <h3 className="crm-card-title">Sao lưu Bộ não &amp; Cổng Đẩy Về Hub Trung Tâm</h3>
              <div style={{ fontSize: 12, opacity: 0.78 }}>
                Chụp nguyên tử `office_brain.db` + Wiki + Hồ sơ cải tiến (không lộ `.env`)
              </div>
            </div>
            <span
              className="crm-badge"
              data-tone={backupStatus?.hub_configured ? 'success' : 'warning'}
            >
              {backupStatus?.hub_configured ? 'Đã nối Hub' : 'Lưu nội bộ (Chờ nối Hub)'}
            </span>
          </div>

          {backupNotice ? <div className="crm-banner">{backupNotice}</div> : null}

          <div className="crm-grid-2" style={{ marginBottom: 10 }}>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600 }}>
                URL Hub Backup Công ty mẹ (`https://...`)
              </label>
              <input
                type="url"
                className="crm-input"
                placeholder="https://backup.congtyban.vn/v1/company-backups/upload"
                value={hubUrlInput}
                onChange={(ev) => setHubUrlInput(ev.target.value)}
              />
            </div>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600 }}>
                Hub Token máy khách ({backupStatus?.token_configured ? 'Đã cài khóa' : 'Chưa cài'})
              </label>
              <input
                type="password"
                className="crm-input"
                placeholder={backupStatus?.token_masked || 'Nhập Bearer token...'}
                value={hubTokenInput}
                onChange={(ev) => setHubTokenInput(ev.target.value)}
              />
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
            <button
              type="button"
              className="crm-btn crm-btn-sm"
              disabled={backupBusy}
              onClick={() => void handleSaveHubConfig()}
            >
              Lưu Cấu Hình Hub
            </button>
            <button
              type="button"
              className="crm-btn crm-btn-sm"
              data-variant="primary"
              disabled={backupBusy}
              onClick={() => void handleCreateBackup(true)}
            >
              Chụp Backup &amp; Đẩy Về Hub
            </button>
            <button
              type="button"
              className="crm-btn crm-btn-sm"
              disabled={backupBusy}
              onClick={() => void handleSyncPendingBackups()}
            >
              Đồng Bộ Bản Chờ
            </button>
          </div>

          <div className="crm-table-wrap">
            <table className="crm-table">
              <thead>
                <tr>
                  <th>Gói Backup</th>
                  <th>Dung lượng</th>
                  <th>Trạng thái</th>
                  <th>Tải về</th>
                </tr>
              </thead>
              <tbody>
                {(backupStatus?.snapshots ?? []).map((snap) => (
                  <tr key={snap.snapshot_id}>
                    <td>
                      <code>{snap.bundle_filename}</code>
                    </td>
                    <td>{Math.round(snap.size_bytes / 1024)} KB</td>
                    <td>
                      <span
                        className="crm-badge"
                        data-tone={
                          snap.sync_status === 'synced'
                            ? 'success'
                            : snap.sync_status === 'failed_retry'
                              ? 'danger'
                              : 'primary'
                        }
                      >
                        {snap.sync_status}
                      </span>
                    </td>
                    <td>
                      <a
                        className="crm-btn crm-btn-sm"
                        href={`/api/v4/backup/download/${encodeURIComponent(snap.snapshot_id)}`}
                      >
                        Tải .zip
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Section B: Bi-temporal Memory Search & Add Fact */}
      <div className="crm-grid-2">
        <div className="crm-card">
          <h3 className="crm-card-title" style={{ marginBottom: 10 }}>
            Tra cứu Bộ nhớ Đa thời gian (Hỗ trợ không dấu đ/Đ &amp; mốc ngày `as_of`)
          </h3>
          <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
            <input
              type="text"
              className="crm-input"
              placeholder="Tìm bảng giá, quy chuẩn giọng văn, chiến dịch..."
              value={query}
              onChange={(ev) => setQuery(ev.target.value)}
            />
            <input
              type="date"
              className="crm-input"
              style={{ width: 155 }}
              value={asOf}
              onChange={(ev) => setAsOf(ev.target.value)}
            />
            <button
              type="button"
              className="crm-btn"
              data-variant="primary"
              onClick={() => void handleRecall()}
            >
              Tìm
            </button>
          </div>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
            <input
              type="checkbox"
              checked={verifiedOnly}
              onChange={(ev) => setVerifiedOnly(ev.target.checked)}
            />
            Chỉ lấy dữ liệu ĐÃ DUYỆT (VERIFIED)
          </label>
          <div style={{ marginTop: 10 }}>
            {results.map((item) => (
              <div
                key={item.id}
                style={{ padding: '8px 0', borderTop: '1px solid var(--crm-border)' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <strong>{item.title}</strong>
                  <span className="crm-badge" data-tone="success">
                    {item.department} · {item.valid_from}
                  </span>
                </div>
                <div style={{ fontSize: 13, marginTop: 3 }}>{item.content}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="crm-card">
          <h3 className="crm-card-title" style={{ marginBottom: 10 }}>
            Ghi Sự thật Mới vào Bộ nhớ Chuẩn (VERIFIED)
          </h3>
          <input
            type="text"
            className="crm-input"
            style={{ marginBottom: 8 }}
            placeholder="Tiêu đề sự thật / chính sách mới"
            value={memTitle}
            onChange={(ev) => setMemTitle(ev.target.value)}
          />
          <textarea
            className="crm-textarea"
            style={{ marginBottom: 8 }}
            placeholder="Nội dung chi tiết đã kiểm chứng..."
            value={memContent}
            onChange={(ev) => setMemContent(ev.target.value)}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <select
              className="crm-select"
              style={{ width: 180 }}
              value={memDept}
              onChange={(ev) => setMemDept(ev.target.value)}
            >
              <option value="global">Toàn công ty (global)</option>
              <option value="sales">Kinh doanh (sales)</option>
              <option value="marketing">Tiếp thị (marketing)</option>
              <option value="content">Nội dung (content)</option>
            </select>
            <button
              type="button"
              className="crm-btn"
              data-variant="primary"
              onClick={() => void handleRemember()}
            >
              Lưu Sự Thật VERIFIED
            </button>
          </div>
        </div>
      </div>

      {/* Section C: VietQR, VN-CHAMP-BANT & Safe Inbox Reply */}
      <div className="crm-grid-2">
        <div className="crm-card">
          <div className="crm-card-header">
            <h3 className="crm-card-title">Tạo Đơn &amp; Mã Thanh Toán VietQR Tức Thì</h3>
            <button type="button" className="crm-btn crm-btn-sm" onClick={() => void handleScoreLead()}>
              Chấm mẫu VN-CHAMP-BANT
            </button>
          </div>
          {leadScoreOut ? <div className="crm-banner">{leadScoreOut}</div> : null}
          <div className="crm-grid-3">
            <input
              type="text"
              className="crm-input"
              value={orderCode}
              onChange={(ev) => setOrderCode(ev.target.value)}
            />
            <input
              type="text"
              className="crm-input"
              value={productName}
              onChange={(ev) => setProductName(ev.target.value)}
            />
            <input
              type="number"
              className="crm-input"
              value={orderAmount}
              onChange={(ev) => setOrderAmount(ev.target.value)}
            />
          </div>
          <button
            type="button"
            className="crm-btn"
            data-variant="primary"
            onClick={() => void handleCreateOrderQr()}
          >
            Sinh Mã VietQR
          </button>
          {qrResult?.qr_image_url ? (
            <div style={{ marginTop: 12, display: 'flex', gap: 12, alignItems: 'center' }}>
              <img
                src={qrResult.qr_image_url}
                alt="VietQR"
                style={{ width: 132, borderRadius: 8 }}
              />
              <div style={{ fontSize: 12.5 }}>
                Nội dung chuyển khoản: <strong>{qrResult.transfer_content}</strong>
              </div>
            </div>
          ) : null}
        </div>

        <div className="crm-card">
          <h3 className="crm-card-title" style={{ marginBottom: 10 }}>
            Soạn Câu Trả Lời Inbox An Toàn (Chống hứa ẩu &amp; 8 Kịch bản Từ chối)
          </h3>
          <textarea
            className="crm-textarea"
            style={{ marginBottom: 8 }}
            placeholder="Dán tin nhắn khách hỏi (VD: Đắt quá / Có mã giảm 50% không?)..."
            value={customerInbox}
            onChange={(ev) => setCustomerInbox(ev.target.value)}
          />
          <button type="button" className="crm-btn" onClick={() => void handleDraftReply()}>
            Soạn Câu Trả Lời Chuẩn
          </button>
          {draftedReply ? (
            <pre className="crm-pre" style={{ marginTop: 10 }}>
              {draftedReply}
            </pre>
          ) : null}
        </div>
      </div>
    </div>
  );
}

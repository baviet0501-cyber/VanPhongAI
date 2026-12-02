// typescript ~5.9 / pixel-office/webview-ui/src/crm/views/TasksAndGoalsView.tsx / Module 3: 6-Line Goals & Kanban/Table
import { useState } from 'react';

import { buildOpsHandoffPayload } from '../../vn/vnOfficeDrawerHelpers.js';
import { normalizeNfc, postJson } from '../crmApi.js';
import type { CrmSectionRenderContext } from '../CrmAppShell.js';
import type { OfficeTaskItem } from '../crmTypes.js';

const KANBAN_COLUMNS: ReadonlyArray<{ key: string; label: string; statuses: string[] }> = [
  { key: 'todo', label: 'Mới giao / Đang làm', statuses: ['not_started', 'in_progress'] },
  { key: 'review', label: 'Chờ chấm chéo', statuses: ['in_review', 'needs_revision'] },
  { key: 'gate', label: 'Chờ CEO / Xuất bản thật', statuses: ['awaiting_ceo', 'awaiting_ops'] },
  { key: 'done', label: 'Hoàn tất (Xong)', statuses: ['done'] },
];

export function TasksAndGoalsView({ ctx }: { ctx: CrmSectionRenderContext }) {
  const [displayMode, setDisplayMode] = useState<'kanban' | 'table'>('kanban');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selectedTask, setSelectedTask] = useState<OfficeTaskItem | null>(null);

  // 6-line goal intake form
  const [mucTieu, setMucTieu] = useState('');
  const [han, setHan] = useState('3 ngày');
  const [nganSach, setNganSach] = useState('0');
  const [rangBuoc, setRangBuoc] = useState('Đúng bộ nhận diện, không hứa thu nhập');
  const [xongKhi, setXongKhi] = useState('Đạt >= 8/10 điểm chấm chéo, lên lịch đăng');
  const [canDuyet, setCanDuyet] = useState('Bản cuối và ngân sách trước khi xuất bản');
  const [submittingGoal, setSubmittingGoal] = useState(false);

  // Task inspector forms
  const [draftText, setDraftText] = useState('');
  const [evidenceRef, setEvidenceRef] = useState('wiki/ho-so-doanh-nghiep.md');
  const [prScores, setPrScores] = useState({
    yeu_cau: 2,
    du_kien: 2,
    thuong_hieu: 2,
    dung_duoc_ngay: 2,
    trong_quyen_han: 2,
  });
  const [fix1, setFix1] = useState('');
  const [fix2, setFix2] = useState('');
  const [fix3, setFix3] = useState('');
  const [opsUrl, setOpsUrl] = useState('');
  const [opsNote, setOpsNote] = useState('');
  const [scanMessage, setScanMessage] = useState('');

  const tasks = ctx.v4State?.tasks ?? [];
  const filteredTasks =
    statusFilter === 'all' ? tasks : tasks.filter((t) => t.status === statusFilter);

  const handleSubmitGoal = async () => {
    if (!mucTieu.trim()) return;
    setSubmittingGoal(true);
    const res = await postJson<{ ok?: boolean; ceo_copy_command?: string }>(
      '/api/v4/goals/submit',
      {
        muc_tieu: normalizeNfc(mucTieu),
        han: normalizeNfc(han),
        ngan_sach_vnd: Number.parseInt(nganSach, 10) || 0,
        rang_buoc: normalizeNfc(rangBuoc),
        xong_khi: normalizeNfc(xongKhi),
        can_toi_duyet: normalizeNfc(canDuyet),
      },
    );
    setSubmittingGoal(false);
    if (res.ok) {
      setMucTieu('');
      if (res.data.ceo_copy_command) {
        ctx.onNotifyCeoCommand(
          res.data.ceo_copy_command,
          'Đã giao Mục tiêu 6 Dòng & gửi tín hiệu sang Claude Desktop App',
        );
      }
      await ctx.onRefresh();
    }
  };

  const handleSubmitDraft = async () => {
    if (!selectedTask || !draftText.trim()) return;
    await postJson('/api/v4/tasks/submit-draft', {
      task_code: selectedTask.task_code,
      draft_text: normalizeNfc(draftText),
      evidence_ref: normalizeNfc(evidenceRef),
    });
    setDraftText('');
    await ctx.onRefresh();
  };

  const handlePeerReview = async () => {
    if (!selectedTask) return;
    const fixes = [fix1, fix2, fix3].map((f) => normalizeNfc(f).trim()).filter(Boolean);
    await postJson('/api/v4/tasks/peer-review', {
      task_code: selectedTask.task_code,
      ...prScores,
      three_fixes: fixes,
    });
    await ctx.onRefresh();
  };

  const handleCompleteOps = async () => {
    if (!selectedTask) return;
    const payload = buildOpsHandoffPayload(opsUrl, opsNote);
    if (!payload) return;
    const res = await postJson<{ ceo_copy_command?: string }>(
      `/api/v4/tasks/${encodeURIComponent(selectedTask.task_code)}/complete-ops`,
      payload,
    );
    if (res.ok) {
      setOpsUrl('');
      if (res.data.ceo_copy_command) {
        ctx.onNotifyCeoCommand(res.data.ceo_copy_command, 'Đã xác nhận URL xuất bản thực tế');
      }
      await ctx.onRefresh();
    }
  };

  const runStuckScan = async () => {
    const res = await postJson<{ stuck_count?: number; summary?: string }>(
      '/api/v4/tasks/scan-3h',
      {},
    );
    setScanMessage(
      res.data.summary ?? `Quét xong: ${res.data.stuck_count ?? 0} phiếu việc kẹt quá 3 giờ.`,
    );
    await ctx.onRefresh();
  };

  const assets = ctx.overview?.rendered_assets ?? [];

  return (
    <div data-testid="crm-tasks-view">
      <h2 className="crm-page-title">Giao Mục Tiêu 6 Dòng &amp; Bảng Việc</h2>
      <p className="crm-page-desc">
        Mọi mục tiêu giao xuống tự động phân rã thành phiếu việc chuẩn, qua cổng chấm chéo 5×2=10
        điểm và xác thực bằng chứng URL xuất bản thật.
      </p>

      <div className="crm-card" style={{ marginBottom: 18 }}>
        <div className="crm-card-header">
          <h3 className="crm-card-title">Biểu mẫu Giao Mục Tiêu 6 Dòng</h3>
          <span className="crm-badge" data-tone="primary">
            Tự động báo ＠[CEO] qua Claude Channel
          </span>
        </div>
        <div className="crm-grid-3">
          <div>
            <label style={{ fontSize: 12, fontWeight: 600 }}>1. Mục tiêu cần đạt *</label>
            <input
              type="text"
              className="crm-input"
              placeholder="VD: Ra 3 video ngắn giới thiệu sản phẩm chủ lực"
              value={mucTieu}
              onChange={(ev) => setMucTieu(ev.target.value)}
            />
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600 }}>2. Thời hạn</label>
            <input
              type="text"
              className="crm-input"
              value={han}
              onChange={(ev) => setHan(ev.target.value)}
            />
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600 }}>3. Ngân sách (VNĐ)</label>
            <input
              type="number"
              className="crm-input"
              value={nganSach}
              onChange={(ev) => setNganSach(ev.target.value)}
            />
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600 }}>4. Ràng buộc cứng</label>
            <input
              type="text"
              className="crm-input"
              value={rangBuoc}
              onChange={(ev) => setRangBuoc(ev.target.value)}
            />
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600 }}>5. Tiêu chuẩn Xong khi</label>
            <input
              type="text"
              className="crm-input"
              value={xongKhi}
              onChange={(ev) => setXongKhi(ev.target.value)}
            />
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600 }}>6. Điểm cần chủ duyệt</label>
            <input
              type="text"
              className="crm-input"
              value={canDuyet}
              onChange={(ev) => setCanDuyet(ev.target.value)}
            />
          </div>
        </div>
        <button
          type="button"
          className="crm-btn"
          data-variant="primary"
          disabled={submittingGoal || !mucTieu.trim()}
          onClick={() => void handleSubmitGoal()}
        >
          {submittingGoal ? 'Đang tạo chuỗi phiếu...' : 'Giao Mục Tiêu Cho Ban Điều Hành'}
        </button>
      </div>

      <div className="crm-card-header">
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <div className="crm-segmented">
            <button
              type="button"
              className="crm-segmented-btn"
              data-active={displayMode === 'kanban' ? 'true' : 'false'}
              onClick={() => setDisplayMode('kanban')}
            >
              Bảng Kanban
            </button>
            <button
              type="button"
              className="crm-segmented-btn"
              data-active={displayMode === 'table' ? 'true' : 'false'}
              onClick={() => setDisplayMode('table')}
            >
              Bảng Danh sách
            </button>
          </div>
          <select
            className="crm-select"
            style={{ width: 190 }}
            value={statusFilter}
            onChange={(ev) => setStatusFilter(ev.target.value)}
          >
            <option value="all">Tất cả trạng thái ({tasks.length})</option>
            <option value="not_started">Mới giao</option>
            <option value="in_review">Chờ chấm chéo</option>
            <option value="awaiting_ceo">Chờ CEO duyệt</option>
            <option value="awaiting_ops">Chờ URL xuất bản</option>
            <option value="done">Hoàn tất</option>
          </select>
        </div>

        <button type="button" className="crm-btn crm-btn-sm" onClick={() => void runStuckScan()}>
          Quét việc kẹt &gt; 3h
        </button>
      </div>

      {scanMessage ? <div className="crm-banner">{scanMessage}</div> : null}

      {displayMode === 'kanban' ? (
        <div className="crm-grid-4">
          {KANBAN_COLUMNS.map((col) => {
            const colTasks = filteredTasks.filter((t) => col.statuses.includes(t.status));
            return (
              <div key={col.key} className="crm-card">
                <div className="crm-card-header">
                  <h4 className="crm-card-title">{col.label}</h4>
                  <span className="crm-badge">{colTasks.length}</span>
                </div>
                {colTasks.map((t) => (
                  <button
                    key={t.task_code}
                    type="button"
                    className="crm-option-row"
                    data-selected={selectedTask?.task_code === t.task_code ? 'true' : 'false'}
                    onClick={() => setSelectedTask(t)}
                  >
                    <div style={{ width: '100%' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                        <span className="crm-badge" data-tone="primary">
                          {t.task_code}
                        </span>
                        {t.review_score != null ? (
                          <span className="crm-badge" data-tone="success">
                            {t.review_score}/10đ
                          </span>
                        ) : null}
                      </div>
                      <div style={{ fontWeight: 600, marginTop: 6 }}>{t.title}</div>
                      <div style={{ fontSize: 12, opacity: 0.76, marginTop: 3 }}>
                        Phụ trách: {t.assignee_name || t.assignee_slug}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="crm-card" style={{ marginBottom: 18 }}>
          <div className="crm-table-wrap">
            <table className="crm-table">
              <thead>
                <tr>
                  <th>Mã phiếu</th>
                  <th>Đầu việc</th>
                  <th>Nhân sự AI</th>
                  <th>Người chấm</th>
                  <th>Điểm</th>
                  <th>Trạng thái</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filteredTasks.map((t) => (
                  <tr key={t.task_code}>
                    <td>
                      <code>{t.task_code}</code>
                    </td>
                    <td>{t.title}</td>
                    <td>{t.assignee_name || t.assignee_slug}</td>
                    <td>{t.reviewer_slug}</td>
                    <td>{t.review_score != null ? `${t.review_score}/10` : '—'}</td>
                    <td>
                      <span className="crm-badge">{t.status}</span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="crm-btn crm-btn-sm"
                        onClick={() => setSelectedTask(t)}
                      >
                        Chi tiết
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {selectedTask ? (
        <div className="crm-card" style={{ marginBottom: 18 }}>
          <div className="crm-card-header">
            <h3 className="crm-card-title">
              Xử lý Phiếu việc {selectedTask.task_code} — {selectedTask.title}
            </h3>
            <button
              type="button"
              className="crm-btn crm-btn-sm"
              onClick={() => setSelectedTask(null)}
            >
              Đóng
            </button>
          </div>
          <div className="crm-grid-3">
            <div>
              <div style={{ fontWeight: 600, marginBottom: 6 }}>Nộp bản nháp &amp; Tự kiểm</div>
              <textarea
                className="crm-textarea"
                placeholder="Nội dung bản nháp kèm mã dẫn chứng [FACT-001]..."
                value={draftText}
                onChange={(ev) => setDraftText(ev.target.value)}
              />
              <input
                type="text"
                className="crm-input"
                style={{ marginTop: 6, marginBottom: 6 }}
                value={evidenceRef}
                onChange={(ev) => setEvidenceRef(ev.target.value)}
              />
              <button type="button" className="crm-btn crm-btn-sm" onClick={() => void handleSubmitDraft()}>
                Nộp Bản Nháp
              </button>
            </div>

            <div>
              <div style={{ fontWeight: 600, marginBottom: 6 }}>
                Chấm chéo 5 tiêu chí × 2đ = 10đ (Đậu &gt;= 8/10)
              </div>
              {(
                [
                  ['yeu_cau', 'Đúng yêu cầu (0-2)'],
                  ['du_kien', 'Đủ dữ kiện (0-2)'],
                  ['thuong_hieu', 'Đúng thương hiệu (0-2)'],
                  ['dung_duoc_ngay', 'Dùng được ngay (0-2)'],
                  ['trong_quyen_han', 'Trong quyền hạn (0-2)'],
                ] as const
              ).map(([key, label]) => (
                <div
                  key={key}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 4,
                  }}
                >
                  <span style={{ fontSize: 12.5 }}>{label}</span>
                  <input
                    type="number"
                    min={0}
                    max={2}
                    className="crm-input"
                    style={{ width: 64 }}
                    value={prScores[key]}
                    onChange={(ev) =>
                      setPrScores((prev) => ({
                        ...prev,
                        [key]: Math.max(0, Math.min(2, Number(ev.target.value) || 0)),
                      }))
                    }
                  />
                </div>
              ))}
              <input
                type="text"
                className="crm-input"
                style={{ marginTop: 4 }}
                placeholder="Ý sửa 1 (nếu dưới 8 điểm)"
                value={fix1}
                onChange={(ev) => setFix1(ev.target.value)}
              />
              <input
                type="text"
                className="crm-input"
                style={{ marginTop: 4 }}
                placeholder="Ý sửa 2"
                value={fix2}
                onChange={(ev) => setFix2(ev.target.value)}
              />
              <input
                type="text"
                className="crm-input"
                style={{ marginTop: 4, marginBottom: 6 }}
                placeholder="Ý sửa 3"
                value={fix3}
                onChange={(ev) => setFix3(ev.target.value)}
              />
              <button type="button" className="crm-btn crm-btn-sm" onClick={() => void handlePeerReview()}>
                Gửi Điểm Chấm Chéo
              </button>
            </div>

            <div>
              <div style={{ fontWeight: 600, marginBottom: 6 }}>
                Bàn giao Vận hành (URL xuất bản thật)
              </div>
              <input
                type="url"
                className="crm-input"
                placeholder="https://facebook.com/... hoặc link bài đã đăng"
                value={opsUrl}
                onChange={(ev) => setOpsUrl(ev.target.value)}
              />
              <input
                type="text"
                className="crm-input"
                style={{ marginTop: 6, marginBottom: 6 }}
                placeholder="Ghi chú người vận hành"
                value={opsNote}
                onChange={(ev) => setOpsNote(ev.target.value)}
              />
              <button
                type="button"
                className="crm-btn crm-btn-sm"
                data-variant="success"
                onClick={() => void handleCompleteOps()}
              >
                Xác nhận Đã Xuất Bản
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {assets.length > 0 ? (
        <div className="crm-card">
          <h3 className="crm-card-title" style={{ marginBottom: 10 }}>
            Ấn phẩm Chiến dịch đã kết xuất ({assets.length})
          </h3>
          <div className="crm-grid-4">
            {assets.map((asset) => (
              <div key={asset.campaign_path} className="crm-card" style={{ padding: 10 }}>
                <img
                  src={asset.url}
                  alt={asset.name}
                  style={{ width: '100%', borderRadius: 8, display: 'block' }}
                />
                <div style={{ fontSize: 12, marginTop: 6, fontWeight: 600 }}>{asset.name}</div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

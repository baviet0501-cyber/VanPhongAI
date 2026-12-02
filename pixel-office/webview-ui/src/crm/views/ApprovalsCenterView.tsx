// typescript ~5.9 / pixel-office/webview-ui/src/crm/views/ApprovalsCenterView.tsx / Module 4: Master-Detail Approvals
import { useState } from 'react';

import { fetchWikiPageContent, normalizeNfc, postJson } from '../crmApi.js';
import type { CrmSectionRenderContext } from '../CrmAppShell.js';
import type { DecisionItem, ModelEvalRecommendation, WikiPageStatusItem } from '../crmTypes.js';

export function ApprovalsCenterView({ ctx }: { ctx: CrmSectionRenderContext }) {
  const decisions = ctx.v4State?.decisions ?? [];
  const wikiPages = ctx.v4State?.wiki_status ?? [];
  const modelRecs = ctx.v4State?.model_eval_recommendations ?? [];

  const [activeGate, setActiveGate] = useState<'red_lane' | 'wiki' | 'model_eval'>('red_lane');
  const [selectedDecisionId, setSelectedDecisionId] = useState<string>(decisions[0]?.id ?? '');
  const selectedDecision: DecisionItem | undefined =
    decisions.find((d) => d.id === selectedDecisionId) ?? decisions[0];

  // Copy QA & Diff-Coaching state
  const [copyDraft, setCopyDraft] = useState<string>(selectedDecision?.proposal ?? '');
  const [ceoEditedFinal, setCeoEditedFinal] = useState<string>('');
  const [coachingRule, setCoachingRule] = useState<string>('');
  const [qaResult, setQaResult] = useState<{ score?: number; passed?: boolean; issues?: unknown[] } | null>(null);
  const [verdictNote, setVerdictNote] = useState<string>('');
  const [coachingMessage, setCoachingMessage] = useState<string>('');

  // Wiki reader state
  const [selectedWiki, setSelectedWiki] = useState<WikiPageStatusItem | null>(wikiPages[0] ?? null);
  const [wikiContent, setWikiContent] = useState<string>('');
  const [wikiApproverNote, setWikiApproverNote] = useState<string>('Chủ đã đọc và xác nhận thông số');

  // Model eval apply state
  const [modelDecisionCode, setModelDecisionCode] = useState<string>('DEC-001');
  const [modelApplyMsg, setModelApplyMsg] = useState<string>('');

  const selectDecision = (item: DecisionItem) => {
    setSelectedDecisionId(item.id);
    setCopyDraft(item.proposal);
    setCeoEditedFinal(item.proposal);
    setQaResult(null);
  };

  const runCopyQa = async () => {
    const textToCheck = normalizeNfc(copyDraft || selectedDecision?.proposal || '');
    if (!textToCheck.trim()) return;
    const res = await postJson<{ score?: number; passed?: boolean; violations?: unknown[] }>(
      '/api/qa/verify-copy',
      {
        text: textToCheck,
        content_format: 'general',
        require_citations_for_numbers: true,
      },
    );
    setQaResult({
      score: res.data.score,
      passed: res.data.passed,
      issues: res.data.violations,
    });
  };

  const submitDiffCoaching = async () => {
    if (!coachingRule.trim()) return;
    const res = await postJson<{ message?: string }>('/api/coaching/learn', {
      department: selectedDecision?.department || 'content',
      rule_summary: normalizeNfc(coachingRule),
      ai_draft: normalizeNfc(copyDraft),
      ceo_final: normalizeNfc(ceoEditedFinal || copyDraft),
      force_promote: false,
    });
    setCoachingMessage(res.data.message ?? 'Đã ghi nhận bài học sửa bài cho AI.');
    setCoachingRule('');
    await ctx.onRefresh();
  };

  const submitVerdict = async (action: 'approve' | 'revise' | 'reject') => {
    if (!selectedDecision) return;
    const res = await postJson<{ ceo_copy_command?: string }>('/api/decisions/verdict', {
      decision_id: selectedDecision.id,
      action,
      actor_name: 'CEO',
      note: normalizeNfc(verdictNote),
    });
    if (res.ok) {
      setVerdictNote('');
      if (res.data.ceo_copy_command) {
        ctx.onNotifyCeoCommand(
          res.data.ceo_copy_command,
          `Đã ban hành phán quyết ${selectedDecision.id} (${action.toUpperCase()})`,
        );
      }
      await ctx.onRefresh();
    }
  };

  const loadWikiPage = async (page: WikiPageStatusItem) => {
    setSelectedWiki(page);
    const loaded = await fetchWikiPageContent(page.page_name);
    setWikiContent(loaded?.content ?? 'Chưa có nội dung trên đĩa.');
  };

  const approveWiki = async (pageName: string) => {
    const res = await postJson<{ ceo_copy_command?: string }>('/api/v4/wiki/approve', {
      page_name: pageName,
      approver: 'CEO',
      note: normalizeNfc(wikiApproverNote),
    });
    if (res.ok) {
      if (res.data.ceo_copy_command) {
        ctx.onNotifyCeoCommand(res.data.ceo_copy_command, `Đã duyệt trang wiki ${pageName}`);
      }
      await ctx.onRefresh();
    }
  };

  const applyModelRec = async (rec: ModelEvalRecommendation) => {
    const res = await postJson<{ detail?: string; new_model?: string }>(
      '/api/v4/model-eval/apply',
      {
        agent_slug: rec.agent_slug,
        new_model: rec.recommended_model,
        decision_id: normalizeNfc(modelDecisionCode),
        skill_name: rec.skill_name,
      },
    );
    setModelApplyMsg(
      res.ok
        ? `Đã đổi model cho ${rec.agent_slug} sang ${res.data.new_model ?? rec.recommended_model}`
        : `Từ chối: ${String(res.data.detail ?? 'Cần mã DEC-xxx đã DUYỆT trong ops/DECISIONS.md')}`,
    );
    await ctx.onRefresh();
  };

  return (
    <div data-testid="crm-approvals-view">
      <div className="crm-card-header">
        <div>
          <h2 className="crm-page-title">Trung tâm Phê duyệt Chi tiết (Cổng Làn Đỏ)</h2>
          <p className="crm-page-desc" style={{ marginBottom: 0 }}>
            Đọc toàn văn tờ trình, chấm chống văn mẫu tiếng Việt, sửa bài dạy AI (Diff-Coaching) và
            duyệt 13 trang Wiki chuẩn.
          </p>
        </div>

        <div className="crm-segmented">
          <button
            type="button"
            className="crm-segmented-btn"
            data-active={activeGate === 'red_lane' ? 'true' : 'false'}
            onClick={() => setActiveGate('red_lane')}
          >
            Tờ trình Làn Đỏ ({decisions.length})
          </button>
          <button
            type="button"
            className="crm-segmented-btn"
            data-active={activeGate === 'wiki' ? 'true' : 'false'}
            onClick={() => setActiveGate('wiki')}
          >
            13 Trang Wiki ({wikiPages.length})
          </button>
          <button
            type="button"
            className="crm-segmented-btn"
            data-active={activeGate === 'model_eval' ? 'true' : 'false'}
            onClick={() => setActiveGate('model_eval')}
          >
            Đổi Bậc Model ({modelRecs.length})
          </button>
        </div>
      </div>

      {activeGate === 'red_lane' ? (
        <div className="crm-master-detail">
          <div className="crm-card">
            <h3 className="crm-card-title" style={{ marginBottom: 10 }}>
              Hàng đợi Tờ trình (`ops/DECISIONS.md`)
            </h3>
            {decisions.length === 0 ? (
              <div style={{ fontSize: 13, opacity: 0.75 }}>Không có tờ trình nào trong sổ.</div>
            ) : (
              decisions.map((d) => {
                const isSelected = selectedDecision?.id === d.id;
                const tone =
                  d.state === 'approved'
                    ? 'success'
                    : d.state === 'pending'
                      ? 'danger'
                      : 'warning';
                return (
                  <button
                    key={d.id}
                    type="button"
                    className="crm-option-row"
                    data-selected={isSelected ? 'true' : 'false'}
                    onClick={() => selectDecision(d)}
                  >
                    <div style={{ width: '100%' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                        <strong>{d.id}</strong>
                        <span className="crm-badge" data-tone={tone}>
                          {d.state}
                        </span>
                      </div>
                      <div style={{ fontSize: 12.5, marginTop: 4 }}>{d.proposal}</div>
                      <div style={{ fontSize: 11.5, opacity: 0.7, marginTop: 3 }}>
                        Phòng: {d.department}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="crm-card">
            {selectedDecision ? (
              <div>
                <div className="crm-card-header">
                  <div>
                    <span className="crm-badge" data-tone="danger">
                      {selectedDecision.lane || 'Làn Đỏ'} · {selectedDecision.department}
                    </span>
                    <h3 className="crm-card-title" style={{ marginTop: 6 }}>
                      Tờ trình {selectedDecision.id}: {selectedDecision.proposal}
                    </h3>
                  </div>
                  <button
                    type="button"
                    className="crm-btn crm-btn-sm"
                    data-testid="run-copy-qa-btn"
                    onClick={() => void runCopyQa()}
                  >
                    Chấm QA Tiếng Việt
                  </button>
                </div>

                {qaResult ? (
                  <div className="crm-banner">
                    <div>
                      <strong>
                        Điểm kiểm định văn bản: {qaResult.score ?? 0}/100 (
                        {qaResult.passed ? 'ĐẠT CHUẨN' : 'CẦN SỬA'})
                      </strong>
                    </div>
                  </div>
                ) : null}

                <div className="crm-grid-2">
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600 }}>
                      Bản nháp AI trình duyệt (có thể dán toàn văn để kiểm QA)
                    </label>
                    <textarea
                      className="crm-textarea"
                      value={copyDraft}
                      onChange={(ev) => setCopyDraft(ev.target.value)}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600 }}>
                      Bản Chủ sửa lại (Diff-Coaching — dạy AI rút kinh nghiệm)
                    </label>
                    <textarea
                      className="crm-textarea"
                      placeholder="Sửa lại câu chữ theo ý bạn để AI tự học sự khác biệt..."
                      value={ceoEditedFinal}
                      onChange={(ev) => setCeoEditedFinal(ev.target.value)}
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
                  <input
                    type="text"
                    className="crm-input"
                    placeholder="Tóm tắt quy tắc dạy AI (gắn [LUẬT CỨNG] nếu muốn áp dụng vĩnh viễn ngay)"
                    value={coachingRule}
                    onChange={(ev) => setCoachingRule(ev.target.value)}
                  />
                  <button
                    type="button"
                    className="crm-btn"
                    onClick={() => void submitDiffCoaching()}
                  >
                    Dạy AI Từ Bản Sửa
                  </button>
                </div>

                {coachingMessage ? <div className="crm-banner">{coachingMessage}</div> : null}

                <div style={{ borderTop: '1px solid var(--crm-border)', paddingTop: 14 }}>
                  <label style={{ fontSize: 12, fontWeight: 600 }}>
                    Ghi chú chỉ đạo của Chủ doanh nghiệp
                  </label>
                  <input
                    type="text"
                    className="crm-input"
                    style={{ marginTop: 4, marginBottom: 10 }}
                    placeholder="Nhập lý do duyệt, yêu cầu chỉnh sửa hoặc bác bỏ..."
                    value={verdictNote}
                    onChange={(ev) => setVerdictNote(ev.target.value)}
                  />
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="crm-btn"
                      data-variant="success"
                      data-testid="verdict-approve-btn"
                      onClick={() => void submitVerdict('approve')}
                    >
                      Duyệt (Cho phép thực thi)
                    </button>
                    <button
                      type="button"
                      className="crm-btn"
                      onClick={() => void submitVerdict('revise')}
                    >
                      Yêu cầu sửa lại
                    </button>
                    <button
                      type="button"
                      className="crm-btn"
                      data-variant="danger"
                      onClick={() => void submitVerdict('reject')}
                    >
                      Bác bỏ
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div>Chọn một tờ trình bên cột trái để xem chi tiết và ra phán quyết.</div>
            )}
          </div>
        </div>
      ) : null}

      {activeGate === 'wiki' ? (
        <div className="crm-master-detail">
          <div className="crm-card">
            <h3 className="crm-card-title" style={{ marginBottom: 10 }}>
              13 Trang Wiki Doanh nghiệp Chuẩn
            </h3>
            {wikiPages.map((wp) => (
              <button
                key={wp.page_name}
                type="button"
                className="crm-option-row"
                data-selected={selectedWiki?.page_name === wp.page_name ? 'true' : 'false'}
                onClick={() => void loadWikiPage(wp)}
              >
                <div style={{ width: '100%' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                    <strong>{wp.page_name}</strong>
                    <span
                      className="crm-badge"
                      data-tone={wp.approval_status === 'ĐÃ DUYỆT' ? 'success' : 'warning'}
                    >
                      {wp.approval_status}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, opacity: 0.78, marginTop: 3 }}>
                    Chủ trang: {wp.owner_role} · Mục thiếu dữ liệu: {wp.missing_data_count}
                  </div>
                </div>
              </button>
            ))}
          </div>

          <div className="crm-card">
            {selectedWiki ? (
              <div>
                <div className="crm-card-header">
                  <h3 className="crm-card-title">Nội dung `wiki/{selectedWiki.page_name}`</h3>
                  <button
                    type="button"
                    className="crm-btn crm-btn-sm"
                    data-variant="success"
                    onClick={() => void approveWiki(selectedWiki.page_name)}
                  >
                    Duyệt sang ĐÃ DUYỆT (VERIFIED)
                  </button>
                </div>
                <input
                  type="text"
                  className="crm-input"
                  style={{ marginBottom: 10 }}
                  value={wikiApproverNote}
                  onChange={(ev) => setWikiApproverNote(ev.target.value)}
                />
                <pre className="crm-pre">
                  {wikiContent || 'Bấm vào tên trang bên trái để tải toàn văn nội dung Markdown.'}
                </pre>
              </div>
            ) : (
              <div>Chọn một trang wiki để đọc và phê duyệt.</div>
            )}
          </div>
        </div>
      ) : null}

      {activeGate === 'model_eval' ? (
        <div className="crm-card">
          <div className="crm-card-header">
            <h3 className="crm-card-title">
              Đề xuất Đổi Bậc Model từ Sổ Chấm Mù (`Opus / Sonnet / Haiku`)
            </h3>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <span style={{ fontSize: 12.5 }}>Mã DEC đã duyệt:</span>
              <input
                type="text"
                className="crm-input"
                style={{ width: 130 }}
                value={modelDecisionCode}
                onChange={(ev) => setModelDecisionCode(ev.target.value)}
              />
            </div>
          </div>
          {modelApplyMsg ? <div className="crm-banner">{modelApplyMsg}</div> : null}
          {modelRecs.length === 0 ? (
            <div style={{ fontSize: 13, opacity: 0.75 }}>
              Chưa có đề xuất nâng/hạ bậc model mới (cần đủ mẫu chấm chéo vòng 1).
            </div>
          ) : (
            <div className="crm-table-wrap">
              <table className="crm-table">
                <thead>
                  <tr>
                    <th>Nhân sự</th>
                    <th>Kỹ năng</th>
                    <th>Hiện tại → Đề xuất</th>
                    <th>Lý do thực nghiệm</th>
                    <th>Áp dụng</th>
                  </tr>
                </thead>
                <tbody>
                  {modelRecs.map((rec) => (
                    <tr key={`${rec.agent_slug}-${rec.skill_name}`}>
                      <td>{rec.agent_slug}</td>
                      <td>{rec.skill_name}</td>
                      <td>
                        {rec.current_model} → <strong>{rec.recommended_model}</strong>
                      </td>
                      <td>{rec.reason}</td>
                      <td>
                        <button
                          type="button"
                          className="crm-btn crm-btn-sm"
                          data-variant="primary"
                          onClick={() => void applyModelRec(rec)}
                        >
                          Áp dụng
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

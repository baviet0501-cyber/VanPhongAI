// typescript ~5.9 / src/portal-v2/features/approvals/ApprovalsPage.tsx / Paperclip DecisionResolver + RedLaneApprovalCard + Copy QA
import { normalizeNfc, postJson } from '@v2/api/portalApi.js';
import { DecisionResolverCard } from '@v2/components/decisions/DecisionResolverCard.js';
import { RedLaneApprovalCard } from '@v2/components/decisions/RedLaneApprovalCard.js';
import { Badge } from '@v2/components/ui/badge.js';
import { Button } from '@v2/components/ui/button.js';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@v2/components/ui/card.js';
import { Input } from '@v2/components/ui/input.js';
import { Label } from '@v2/components/ui/label.js';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@v2/components/ui/tabs.js';
import { Textarea } from '@v2/components/ui/textarea.js';
import type { PortalV2Context } from '@v2/PortalV2App.js';
import { CheckCircle2, GraduationCap, ShieldCheck, Sparkles } from 'lucide-react';
import { useState } from 'react';

export function ApprovalsPage({ ctx }: { ctx: PortalV2Context }) {
  const [busy, setBusy] = useState(false);

  // Copy QA state
  const [copyDraft, setCopyDraft] = useState('');
  const [qaResult, setQaResult] = useState<{
    score?: number;
    passed?: boolean;
    violations?: string[];
  } | null>(null);

  // Diff-Coaching state
  const [coachDept, setCoachDept] = useState('content');
  const [wrongText, setWrongText] = useState('');
  const [rightText, setRightText] = useState('');
  const [coachMsg, setCoachMsg] = useState('');

  const decisions = ctx.v4State?.decisions ?? [];
  const pendingDecisions = decisions.filter((d) => (d.state || 'pending') === 'pending');
  const historyDecisions = decisions.filter((d) => (d.state || 'pending') !== 'pending');

  const handleVerdict = async (decisionId: string, action: 'approve' | 'reject', note: string) => {
    setBusy(true);
    try {
      const res = await postJson<{ ok?: boolean; ceo_command?: string }>(
        '/api/decisions/verdict',
        {
          decision_id: decisionId,
          action,
          actor_name: 'CEO',
          note: normalizeNfc(note),
        },
      );
      if (action === 'approve') {
        ctx.onNotifyCeoCommand(
          res.data.ceo_command || `＠[CEO] Đã phê duyệt Làn Đỏ [${decisionId}] ${note}`.trim(),
          `Đã duyệt tờ trình ${decisionId}`,
        );
      }
      await ctx.onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyCopy = async () => {
    if (!copyDraft.trim()) return;
    setBusy(true);
    try {
      const res = await postJson<{
        score?: number;
        passed?: boolean;
        violations?: string[];
      }>('/api/qa/verify-copy', {
        text: normalizeNfc(copyDraft),
      });
      setQaResult(res.data);
    } finally {
      setBusy(false);
    }
  };

  const handleLearnCoaching = async () => {
    if (!wrongText.trim() || !rightText.trim()) return;
    setBusy(true);
    try {
      const res = await postJson<{ promoted?: boolean; rule_summary?: string }>(
        '/api/coaching/learn',
        {
          department: coachDept,
          original_draft: normalizeNfc(wrongText),
          ceo_edited: normalizeNfc(rightText),
        },
      );
      setCoachMsg(
        res.data.promoted
          ? `Đã thăng cấp thành Luật Cứng phòng ${coachDept}: ${res.data.rule_summary ?? ''}`
          : 'Đã lưu mẫu sửa bài (lặp N >= 2 lần sẽ tự thăng cấp thành Luật Cứng)',
      );
      setWrongText('');
      setRightText('');
      await ctx.onRefresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4" data-testid="v2-approvals-page">
      <Tabs defaultValue="needs_you" className="space-y-4">
        <TabsList>
          <TabsTrigger value="needs_you" className="gap-1.5 text-xs">
            <Sparkles className="size-3.5" />
            Cần Chủ Quyết Định ({ctx.pendingQuestions.length + pendingDecisions.length})
          </TabsTrigger>
          <TabsTrigger value="copy_qa" className="gap-1.5 text-xs">
            <ShieldCheck className="size-3.5" />
            Cổng Chống Văn Mẫu & Huấn Luyện Sửa Bài
          </TabsTrigger>
          <TabsTrigger value="history" className="gap-1.5 text-xs">
            <CheckCircle2 className="size-3.5" />
            Lịch sử Tờ trình ({historyDecisions.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="needs_you" className="space-y-5">
          {/* 1. Claude Cowork AskUserQuestion Queue */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-foreground">
                1. Câu hỏi từ Nhân sự AI trên Claude Cowork ({ctx.pendingQuestions.length})
              </h2>
              <Badge variant="secondary" className="text-xs">
                Đồng bộ trực tiếp qua PreToolUse(AskUserQuestion)
              </Badge>
            </div>

            {ctx.pendingQuestions.length === 0 ? (
              <Card className="border-dashed py-6 text-center text-xs text-muted-foreground">
                Hiện không có câu hỏi nào từ Claude Desktop App đang chờ trả lời.
              </Card>
            ) : (
              ctx.pendingQuestions.map((batch) => (
                <DecisionResolverCard
                  key={batch.question_id}
                  batch={batch}
                  busy={busy}
                  onSubmit={(qid, ans) => void ctx.onAnswerQuestion(qid, 'answer', ans)}
                  onDelegateToClaude={(qid) =>
                    void ctx.onAnswerQuestion(qid, 'delegate_to_claude', {})
                  }
                />
              ))
            )}
          </div>

          {/* 2. Red-Lane Proposals */}
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-foreground">
              2. Hàng Đợi Tờ Trình Làn Đỏ — Chi Tiêu & Xuất Bản ({pendingDecisions.length})
            </h2>

            {pendingDecisions.length === 0 ? (
              <Card className="border-dashed py-6 text-center text-xs text-muted-foreground">
                Không có tờ trình Làn Đỏ nào đang chờ duyệt.
              </Card>
            ) : (
              <div className="space-y-3">
                {pendingDecisions.map((dec) => (
                  <RedLaneApprovalCard
                    key={dec.id}
                    decision={dec}
                    busy={busy}
                    onApprove={(id, note) => void handleVerdict(id, 'approve', note)}
                    onReject={(id, note) => void handleVerdict(id, 'reject', note)}
                  />
                ))}
              </div>
            )}
          </div>
        </TabsContent>

        <TabsContent value="copy_qa" className="grid gap-4 lg:grid-cols-2">
          <Card className="py-4">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold">
                Cổng Soát Văn Mẫu Tiếng Việt (Ngưỡng ≥ 85/100)
              </CardTitle>
              <CardDescription className="text-xs">
                Quét tự động mở bài sáo rỗng, dấu gạch ngang dài AI và thiếu con số thực tế trong
                30% đầu bài.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Textarea
                value={copyDraft}
                onChange={(e) => setCopyDraft(e.target.value)}
                placeholder="Dán bài nháp tiếng Việt vào đây để chấm điểm chống văn mẫu..."
                className="min-h-32 text-sm"
              />
              <Button
                type="button"
                size="sm"
                disabled={busy || !copyDraft.trim()}
                onClick={() => void handleVerifyCopy()}
              >
                Chấm điểm Copy QA
              </Button>

              {qaResult ? (
                <div className="rounded-lg border bg-muted/30 p-3 text-xs">
                  <div className="flex items-center gap-2 font-semibold">
                    <span>Điểm số: {qaResult.score ?? 0}/100</span>
                    <Badge variant={qaResult.passed ? 'default' : 'destructive'}>
                      {qaResult.passed ? 'ĐẠT CỔNG' : 'CẦN VIẾT LẠI'}
                    </Badge>
                  </div>
                  {(qaResult.violations ?? []).length > 0 ? (
                    <ul className="mt-2 list-disc space-y-1 ps-4 text-muted-foreground">
                      {qaResult.violations?.map((v, i) => (
                        <li key={i}>{v}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card className="py-4">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-1.5 text-sm font-semibold">
                <GraduationCap className="size-4 text-primary" />
                Huấn Luyện Sửa Bài Tự Nhớ (Diff-Coaching N ≥ 2)
              </CardTitle>
              <CardDescription className="text-xs">
                So sánh bản nháp của AI và bản Chủ sửa tay; lỗi lặp từ lần 2 tự khắc vào Bộ nhớ &
                Gói Backup.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              <div className="space-y-1">
                <Label className="text-xs">Phòng ban áp dụng</Label>
                <Input
                  value={coachDept}
                  onChange={(e) => setCoachDept(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Câu nháp chưa đạt của AI</Label>
                <Textarea
                  value={wrongText}
                  onChange={(e) => setWrongText(e.target.value)}
                  placeholder="Trong bối cảnh hiện nay, sản phẩm của chúng tôi..."
                  className="min-h-16 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Bản sửa chuẩn của Chủ doanh nghiệp</Label>
                <Textarea
                  value={rightText}
                  onChange={(e) => setRightText(e.target.value)}
                  placeholder="Hộp 250g Ô Long Cầu Đất pha được 45 ấm, giá 390.000đ..."
                  className="min-h-16 text-xs"
                />
              </div>
              <Button
                type="button"
                size="sm"
                disabled={busy || !wrongText.trim() || !rightText.trim()}
                onClick={() => void handleLearnCoaching()}
              >
                Ghi bài học sửa bài
              </Button>
              {coachMsg ? <p className="text-xs text-emerald-600">{coachMsg}</p> : null}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="history" className="space-y-2.5">
          {historyDecisions.length === 0 ? (
            <Card className="border-dashed py-6 text-center text-xs text-muted-foreground">
              Chưa có tờ trình nào đã xử lý.
            </Card>
          ) : (
            historyDecisions.map((dec) => (
              <RedLaneApprovalCard
                key={dec.id}
                decision={dec}
                onApprove={() => undefined}
                onReject={() => undefined}
              />
            ))
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}

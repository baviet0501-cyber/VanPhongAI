// typescript ~5.9 / src/portal-v2/components/decisions/DecisionResolverCard.tsx / Adapted from paperclipai/paperclip (MIT)
import { Badge } from '@v2/components/ui/badge.js';
import { Button } from '@v2/components/ui/button.js';
import { Card } from '@v2/components/ui/card.js';
import { Textarea } from '@v2/components/ui/textarea.js';
import { formatRoleDisplayName } from '@v2/lib/humanizeBusinessText.js';
import { cn } from '@v2/lib/utils.js';
import { Bot, Check, Loader2, Sparkles } from 'lucide-react';
import { useState } from 'react';

import type { VnPendingQuestionBatch } from '../../../hooks/useExtensionMessages.js';

export interface DecisionResolverCardProps {
  batch: VnPendingQuestionBatch;
  busy?: boolean;
  onSubmit: (questionId: string, answers: Record<string, string>) => void;
  onDelegateToClaude: (questionId: string) => void;
  onMinimize?: () => void;
}

/**
 * Paperclip "Needs You / Make a Choice" card adapted for Claude Cowork `PreToolUse(AskUserQuestion)`.
 */
export function DecisionResolverCard({
  batch,
  busy = false,
  onSubmit,
  onDelegateToClaude,
  onMinimize,
}: DecisionResolverCardProps) {
  const [selectedByIdx, setSelectedByIdx] = useState<Record<number, string[]>>(() => {
    const init: Record<number, string[]> = {};
    batch.questions.forEach((q, idx) => {
      if (q.options.length > 0) {
        init[idx] = [q.options[0].label];
      }
    });
    return init;
  });
  const [customNotes, setCustomNotes] = useState<Record<number, string>>({});

  const toggleChoice = (qIdx: number, label: string, multiSelect?: boolean) => {
    setSelectedByIdx((prev) => {
      const current = prev[qIdx] ?? [];
      if (multiSelect) {
        return {
          ...prev,
          [qIdx]: current.includes(label)
            ? current.filter((item) => item !== label)
            : [...current, label],
        };
      }
      return { ...prev, [qIdx]: [label] };
    });
  };

  const handleConfirm = () => {
    const answers: Record<string, string> = {};
    batch.questions.forEach((q, idx) => {
      const chosen = selectedByIdx[idx] ?? [];
      const extra = (customNotes[idx] ?? '').trim();
      const baseText = chosen.join(', ');
      const key = q.question || q.header || `q_${idx + 1}`;
      answers[key] = extra ? (baseText ? `${baseText} — Ghi chú: ${extra}` : extra) : baseText;
    });
    onSubmit(batch.question_id, answers);
  };

  return (
    <Card
      className="border-primary/30 bg-card p-5 shadow-sm"
      data-decision-state="pending"
      data-testid="v2-decision-resolver-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
        <div className="flex items-center gap-2">
          <span className="flex size-8 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Bot className="size-4" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-foreground">
                {batch.role_title || formatRoleDisplayName(batch.role_slug)}
              </span>
              <Badge variant="default" className="text-[11px]">
                Xin ý kiến Chủ doanh nghiệp
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Nhân sự AI đang tạm dừng bước này để chờ bạn chọn phương án · Mã: {batch.question_id}
            </p>
          </div>
        </div>
        {onMinimize ? (
          <Button type="button" variant="ghost" size="sm" onClick={onMinimize}>
            Thu gọn
          </Button>
        ) : null}
      </div>

      <div className="mt-4 space-y-4">
        {batch.questions.map((q, qIdx) => {
          const selected = selectedByIdx[qIdx] ?? [];
          return (
            <div
              key={`${batch.question_id}-${qIdx}`}
              className="space-y-2.5 rounded-lg border bg-muted/30 p-3.5"
              data-needs-you-panel
            >
              {q.header ? (
                <Badge variant="outline" className="text-[11px] uppercase">
                  {q.header}
                </Badge>
              ) : null}
              <h4 className="text-sm font-semibold text-foreground">{q.question}</h4>

              <div
                role={q.multiSelect ? 'group' : 'radiogroup'}
                aria-label={q.question}
                className="flex flex-col gap-1.5"
              >
                {q.options.map((opt) => {
                  const isChecked = selected.includes(opt.label);
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      disabled={busy}
                      onClick={() => toggleChoice(qIdx, opt.label, q.multiSelect)}
                      className={cn(
                        'flex w-full items-start gap-2.5 rounded-md border px-3 py-2 text-start transition-colors',
                        isChecked
                          ? 'border-primary bg-primary/8 text-foreground'
                          : 'border-border/70 bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground',
                      )}
                    >
                      <span
                        className={cn(
                          'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border',
                          isChecked
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-muted-foreground/50',
                        )}
                      >
                        {isChecked ? <Check className="size-2.5" /> : null}
                      </span>
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <span className="text-sm font-medium">{opt.label}</span>
                        {opt.description ? (
                          <span className="text-xs text-muted-foreground">{opt.description}</span>
                        ) : null}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="pt-1">
                <Textarea
                  value={customNotes[qIdx] ?? ''}
                  onChange={(e) =>
                    setCustomNotes((prev) => ({ ...prev, [qIdx]: e.target.value }))
                  }
                  placeholder="Nhập chỉ đạo riêng hoặc điều kiện bổ sung (không bắt buộc)..."
                  className="min-h-14 bg-card text-xs"
                />
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => onDelegateToClaude(batch.question_id)}
          className="gap-1.5"
        >
          <Sparkles className="size-3.5 text-primary" />
          Giao quyền Claude tự quyết
        </Button>

        <Button
          type="button"
          size="sm"
          disabled={busy}
          onClick={handleConfirm}
          data-testid="v2-submit-question-answer"
        >
          {busy ? (
            <>
              <Loader2 className="size-3.5 animate-spin" />
              Đang gửi...
            </>
          ) : (
            'Gửi trả lời cho Nhân sự AI'
          )}
        </Button>
      </div>
    </Card>
  );
}

// typescript ~5.9 / src/portal-v2/components/decisions/RedLaneApprovalCard.tsx / Adapted from paperclipai/paperclip ApprovalCard (MIT)
import { Badge } from '@v2/components/ui/badge.js';
import { Button } from '@v2/components/ui/button.js';
import { Card } from '@v2/components/ui/card.js';
import { Input } from '@v2/components/ui/input.js';
import { CheckCircle2, Clock, ShieldAlert, XCircle } from 'lucide-react';
import { useState } from 'react';

import type { DecisionItem } from '../../../vn/vnOfficeDrawerHelpers.js';

export interface RedLaneApprovalCardProps {
  decision: DecisionItem;
  busy?: boolean;
  onApprove: (decisionId: string, note: string) => void;
  onReject: (decisionId: string, note: string) => void;
}

export function RedLaneApprovalCard({
  decision,
  busy = false,
  onApprove,
  onReject,
}: RedLaneApprovalCardProps) {
  const [note, setNote] = useState('');
  const state = (decision.state || 'pending').toLowerCase();
  const isPending = state === 'pending';

  return (
    <Card className="border-border/80 p-4 shadow-xs" data-testid={`red-lane-card-${decision.decision_id}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-full border border-destructive/30 bg-destructive/10 text-destructive">
            <ShieldAlert className="size-4" />
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold text-primary">
                {decision.decision_id}
              </span>
              <Badge variant="outline" className="text-[11px] uppercase">
                {decision.department || 'BAN ĐIỀU HÀNH'}
              </Badge>
              {decision.lane ? (
                <Badge variant="destructive" className="text-[11px]">
                  {decision.lane}
                </Badge>
              ) : null}
            </div>
            <h3 className="text-sm font-semibold leading-snug text-foreground">
              {decision.proposal}
            </h3>
          </div>
        </div>

        <div className="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs">
          {state === 'approved' ? (
            <CheckCircle2 className="size-3.5 text-emerald-600" />
          ) : state === 'rejected' ? (
            <XCircle className="size-3.5 text-destructive" />
          ) : (
            <Clock className="size-3.5 text-amber-500" />
          )}
          <span className="font-medium capitalize">
            {state === 'pending' ? 'Chờ duyệt' : state === 'approved' ? 'Đã duyệt' : 'Đã bác bỏ'}
          </span>
        </div>
      </div>

      {isPending ? (
        <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t pt-3">
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ghi chú chỉ đạo của Chủ doanh nghiệp (tùy chọn)..."
            className="h-8 min-w-52 flex-1 text-xs"
          />
          <Button
            type="button"
            size="sm"
            disabled={busy}
            className="bg-emerald-600 text-white hover:bg-emerald-700"
            onClick={() => onApprove(decision.decision_id, note)}
          >
            Duyệt ngay
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            disabled={busy}
            onClick={() => onReject(decision.decision_id, note)}
          >
            Bác bỏ
          </Button>
        </div>
      ) : null}
    </Card>
  );
}

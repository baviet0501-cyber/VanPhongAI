// typescript ~5.9 / src/portal-v2/features/tasks/TasksPage.tsx / 6-Line Goal Intake + Guarded AI Pipeline Kanban
import type { ColumnDef } from '@tanstack/react-table';
import { normalizeNfc, postJson } from '@v2/api/portalApi.js';
import { EnterpriseDataTable } from '@v2/components/data-table/EnterpriseDataTable.js';
import {
  KanbanBoard,
  type KanbanDropIntent,
} from '@v2/components/kanban/KanbanBoard.js';
import { Badge } from '@v2/components/ui/badge.js';
import { Button } from '@v2/components/ui/button.js';
import {
  Credenza,
  CredenzaBody,
  CredenzaContent,
  CredenzaDescription,
  CredenzaFooter,
  CredenzaHeader,
  CredenzaTitle,
} from '@v2/components/ui/credenza.js';
import { Input } from '@v2/components/ui/input.js';
import { Label } from '@v2/components/ui/label.js';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@v2/components/ui/tabs.js';
import { Textarea } from '@v2/components/ui/textarea.js';
import type { PortalV2Context } from '@v2/PortalV2App.js';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileText,
  KanbanSquare,
  ListFilter,
  Plus,
  Radar,
  RotateCcw,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useState } from 'react';

import type { OfficeTaskItem } from '../../../vn/vnOfficeDrawerHelpers.js';

const QUICK_REVISION_CHIPS = [
  'Bổ sung dẫn chứng & số liệu thật từ Wiki VERIFIED',
  'Viết lại 3 giây đầu đi thẳng vào nỗi đau, bỏ từ sáo rỗng',
  'Đối chiếu đúng bảng giá & quy chuẩn nhận diện thương hiệu',
] as const;

export function TasksPage({ ctx }: { ctx: PortalV2Context }) {
  const [goalDrawerOpen, setGoalDrawerOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<OfficeTaskItem | null>(null);
  const [gateFocus, setGateFocus] = useState<'inspect' | 'ops_url' | 'ceo_verdict' | 'ceo_override'>(
    'inspect',
  );
  const [revisionTarget, setRevisionTarget] = useState<OfficeTaskItem | null>(null);
  const [revisionNote, setRevisionNote] = useState('');
  const [guardBanner, setGuardBanner] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // 6-line Goal Intake state
  const [mucTieu, setMucTieu] = useState('');
  const [han, setHan] = useState('3 ngày');
  const [nganSach, setNganSach] = useState('1000000');
  const [rangBuoc, setRangBuoc] = useState('Đúng sự thật bảng giá Wiki, không dùng từ sáo rỗng');
  const [xongKhi, setXongKhi] = useState('Đạt >= 8/10 điểm chấm chéo và có link nghiệm thu thật');
  const [canDuyet, setCanDuyet] = useState('Bài chốt cuối và ngân sách chạy thử');

  // Task inspection & gate state
  const [liveUrl, setLiveUrl] = useState('');
  const [ceoNote, setCeoNote] = useState('');
  const [peerNote, setPeerNote] = useState('');

  const tasks = ctx.v4State?.tasks ?? [];

  const openTaskInspection = (
    task: OfficeTaskItem,
    focus: 'inspect' | 'ops_url' | 'ceo_verdict' | 'ceo_override' = 'inspect',
  ) => {
    setSelectedTask(task);
    setGateFocus(focus);
    setLiveUrl(task.ops_evidence_url || '');
    setCeoNote('');
  };

  const handleSubmitSixLineGoal = async () => {
    if (!mucTieu.trim()) return;
    setSubmitting(true);
    try {
      const res = await postJson<{ ok?: boolean; ceo_copy_command?: string }>(
        '/api/v4/goals/submit',
        {
          muc_tieu: normalizeNfc(mucTieu),
          han: normalizeNfc(han),
          ngan_sach_vnd: Number(nganSach) || 0,
          rang_buoc: normalizeNfc(rangBuoc),
          xong_khi: normalizeNfc(xongKhi),
          can_toi_duyet: normalizeNfc(canDuyet),
        },
      );
      setGoalDrawerOpen(false);
      setMucTieu('');
      ctx.onNotifyCeoCommand(
        res.data.ceo_copy_command || `＠[CEO] Triển khai mục tiêu 6 dòng: ${mucTieu}`,
        '01. CEO đã tách chuỗi phiếu việc phụ thuộc tự động & thông báo đội AI',
      );
      await ctx.onRefresh();
    } finally {
      setSubmitting(false);
    }
  };

  const handleCeoVerdict = async (
    task: OfficeTaskItem,
    verdict: 'DUYỆT' | 'SỬA',
    noteText: string,
  ) => {
    setSubmitting(true);
    try {
      const res = await postJson<{
        ok?: boolean;
        unlocked_next_tasks?: number;
        ceo_copy_command?: string;
        detail?: string;
      }>(`/api/v4/tasks/${encodeURIComponent(task.task_code)}/ceo-verdict`, {
        verdict,
        note: normalizeNfc(noteText.trim()),
      });
      if (!res.ok) {
        setGuardBanner(res.data.detail || 'Không thể cập nhật phán quyết cho phiếu này.');
        return;
      }
      setSelectedTask(null);
      setRevisionTarget(null);
      setRevisionNote('');
      setCeoNote('');
      if (res.data.ceo_copy_command) {
        const unlockedCount = res.data.unlocked_next_tasks ?? 0;
        ctx.onNotifyCeoCommand(
          res.data.ceo_copy_command,
          verdict === 'DUYỆT'
            ? unlockedCount > 0
              ? `Đã duyệt đóng phiếu ${task.task_code} & tự động mở khóa ${unlockedCount} bước kế tiếp`
              : `Đã duyệt đóng phiếu ${task.task_code}`
            : `Đã trả phiếu ${task.task_code} về cột Đang làm để Nhân sự AI sửa lại`,
        );
      }
      await ctx.onRefresh();
    } finally {
      setSubmitting(false);
    }
  };

  const handlePeerReviewPass = async (task: OfficeTaskItem) => {
    setSubmitting(true);
    try {
      await postJson('/api/v4/tasks/peer-review', {
        task_code: task.task_code,
        yeu_cau: 2,
        du_kien: 2,
        thuong_hieu: 2,
        dung_duoc_ngay: 2,
        trong_quyen_han: 1,
        three_fixes: peerNote.trim() ? [normalizeNfc(peerNote.trim())] : [],
      });
      setSelectedTask(null);
      setPeerNote('');
      await ctx.onRefresh();
    } finally {
      setSubmitting(false);
    }
  };

  const handleCompleteOpsUrl = async (task: OfficeTaskItem) => {
    if (!liveUrl.trim()) return;
    setSubmitting(true);
    try {
      if (task.status !== 'awaiting_ops') {
        await postJson(`/api/v4/tasks/${encodeURIComponent(task.task_code)}/ceo-verdict`, {
          verdict: 'DUYỆT',
          note: normalizeNfc(ceoNote || 'Chủ xác nhận chuyển sang nghiệm thu URL thật'),
        });
      }
      const res = await postJson<{ detail?: string; ceo_copy_command?: string }>(
        `/api/v4/tasks/${encodeURIComponent(task.task_code)}/complete-ops`,
        {
          evidence_url: liveUrl.trim(),
          operator_note: normalizeNfc(ceoNote || 'Đã nghiệm thu link thật từ Web CRM'),
        },
      );
      if (!res.ok) {
        setGuardBanner(
          res.data.detail ||
            'Phiếu cần ở trạng thái Chờ vận hành (awaiting_ops) trước khi xác nhận link xuất bản.',
        );
        return;
      }
      setSelectedTask(null);
      setLiveUrl('');
      setCeoNote('');
      if (res.data.ceo_copy_command) {
        ctx.onNotifyCeoCommand(
          res.data.ceo_copy_command,
          `Đã lưu bằng chứng URL thật & đóng phiếu ${task.task_code}`,
        );
      }
      await ctx.onRefresh();
    } finally {
      setSubmitting(false);
    }
  };

  const handleScanStuck3h = async () => {
    setSubmitting(true);
    try {
      await postJson('/api/v4/tasks/scan-3h', {});
      await ctx.onRefresh();
    } finally {
      setSubmitting(false);
    }
  };

  const handleGuardedKanbanAction = async (intent: KanbanDropIntent) => {
    if (intent.kind === 'noop') return;

    if (intent.kind === 'blocked') {
      setGuardBanner(intent.reason);
      return;
    }

    if (intent.kind === 'direct_move') {
      await handleDirectQueueMove(intent.taskCode, intent.targetColumn);
      return;
    }

    if (intent.kind === 'request_revision') {
      setGuardBanner(null);
      setRevisionTarget(intent.task);
      setRevisionNote('');
      return;
    }

    if (intent.kind === 'open_gate_modal') {
      setGuardBanner(null);
      openTaskInspection(intent.task, intent.gateMode);
    }
  };

  const handleDirectQueueMove = async (taskCode: string, targetColumn: 'pending' | 'in_progress') => {
    const res = await postJson<{ ok?: boolean; detail?: string }>(
      `/api/v4/tasks/${encodeURIComponent(taskCode)}/move-status`,
      { target_column: targetColumn },
    );
    if (!res.ok) {
      setGuardBanner(res.data.detail || 'Không thể chuyển trạng thái hàng đợi cho phiếu này.');
    } else {
      setGuardBanner(null);
    }
    await ctx.onRefresh();
  };

  const columns: ColumnDef<OfficeTaskItem>[] = [
    {
      accessorKey: 'task_code',
      header: 'Mã phiếu',
      cell: ({ row }) => (
        <span className="font-mono text-xs font-semibold text-primary">
          {row.original.task_code}
        </span>
      ),
    },
    {
      accessorKey: 'title',
      header: 'Đầu việc',
      cell: ({ row }) => (
        <button
          type="button"
          className="text-start font-medium hover:text-primary"
          onClick={() => openTaskInspection(row.original)}
        >
          {row.original.title}
        </button>
      ),
    },
    {
      accessorKey: 'assignee_slug',
      header: 'Phụ trách → Chấm chéo',
      cell: ({ row }) => (
        <span className="text-xs text-muted-foreground">
          {row.original.assignee_slug} → {row.original.reviewer_slug || 'leader'}
        </span>
      ),
    },
    {
      accessorKey: 'status',
      header: 'Trạng thái',
      filterFn: (row, id, val: string[]) => val.includes(String(row.getValue(id))),
      cell: ({ row }) => <Badge variant="outline">{row.original.status}</Badge>,
    },
    {
      accessorKey: 'review_score',
      header: 'Điểm 5×2',
      cell: ({ row }) =>
        typeof row.original.review_score === 'number' ? (
          <Badge variant={row.original.review_score >= 8 ? 'default' : 'secondary'}>
            {row.original.review_score}/10
          </Badge>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        ),
    },
    {
      id: 'open',
      header: 'Nghiệm thu',
      cell: ({ row }) => (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-7 px-2 text-xs"
          onClick={() => openTaskInspection(row.original)}
        >
          Mở phiếu
        </Button>
      ),
    },
  ];

  const selectedHasDraft = Boolean(
    selectedTask?.draft_output && selectedTask.draft_output.trim().length > 0,
  );
  const selectedIsOverride =
    gateFocus === 'ceo_override' ||
    (selectedTask &&
      !selectedHasDraft &&
      selectedTask.status !== 'awaiting_ceo' &&
      selectedTask.status !== 'review');

  return (
    <div className="space-y-4" data-testid="v2-tasks-page">
      {guardBanner ? (
        <div
          role="status"
          data-testid="kanban-guard-banner"
          className="flex items-start justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-950 dark:text-amber-200"
        >
          <div className="flex items-start gap-2">
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span className="leading-relaxed">{guardBanner}</span>
          </div>
          <button
            type="button"
            aria-label="Đóng thông báo cổng kiểm định"
            onClick={() => setGuardBanner(null)}
            className="rounded p-0.5 text-amber-800 hover:bg-amber-500/20 dark:text-amber-300"
          >
            <X className="size-3.5" />
          </button>
        </div>
      ) : null}

      <Tabs defaultValue="kanban" className="space-y-4">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <TabsList className="min-w-0">
            <TabsTrigger value="kanban" className="gap-1.5 text-xs">
              <KanbanSquare className="size-3.5" />
              Dây Chuyền AI Kanban (5 chặng)
            </TabsTrigger>
            <TabsTrigger value="table" className="gap-1.5 text-xs">
              <ListFilter className="size-3.5" />
              Bảng Lọc Đa Chiều ({tasks.length})
            </TabsTrigger>
          </TabsList>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 text-xs"
              disabled={submitting}
              onClick={() => void handleScanStuck3h()}
            >
              <Radar className="size-3.5" />
              Quét mở khóa &amp; nghẽn &gt; 3h
            </Button>

            <Button
              type="button"
              size="sm"
              className="h-8 gap-1.5 text-xs"
              onClick={() => setGoalDrawerOpen(true)}
            >
              <Plus className="size-3.5" />
              Giao mục tiêu 6 dòng cho 01. CEO
            </Button>
          </div>
        </div>

        <TabsContent value="kanban">
          <KanbanBoard
            tasks={tasks}
            onSelectTask={(task) => openTaskInspection(task, 'inspect')}
            onGuardedAction={(intent) => void handleGuardedKanbanAction(intent)}
          />
        </TabsContent>

        <TabsContent value="table">
          <EnterpriseDataTable
            data={tasks}
            columns={columns}
            searchPlaceholder="Tìm tên đầu việc hoặc mã phiếu..."
            renderCompactRow={(t) => (
              <div className="space-y-2" data-testid={`task-compact-row-${t.task_code}`}>
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    className="min-w-0 flex-1 text-start"
                    onClick={() => openTaskInspection(t)}
                  >
                    <div className="font-mono text-[11px] font-semibold text-primary">
                      {t.task_code}
                    </div>
                    <div className="mt-0.5 text-sm font-medium leading-snug wrap-break-word text-foreground">
                      {t.title}
                    </div>
                  </button>
                  <Badge variant="outline" className="shrink-0 text-[10px]">
                    {t.status}
                  </Badge>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5 text-muted-foreground">
                    <span>
                      {t.assignee_slug} → {t.reviewer_slug || 'leader'}
                    </span>
                    {typeof t.review_score === 'number' ? (
                      <Badge
                        variant={t.review_score >= 8 ? 'default' : 'secondary'}
                        className="text-[10px]"
                      >
                        {t.review_score}/10
                      </Badge>
                    ) : null}
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 px-2.5 text-xs"
                    onClick={() => openTaskInspection(t)}
                  >
                    Mở phiếu
                  </Button>
                </div>
              </div>
            )}
          />
        </TabsContent>
      </Tabs>

      {/* 1. 6-Line Goal Intake -> 01. CEO Auto-Delegation */}
      <Credenza desktopVariant="sheet" open={goalDrawerOpen} onOpenChange={setGoalDrawerOpen}>
        <CredenzaContent className="sm:max-w-lg">
          <CredenzaHeader>
            <CredenzaTitle>Giao Mục Tiêu 6 Dòng cho 01. CEO Tự Chia Việc</CredenzaTitle>
            <CredenzaDescription>
              Bạn chỉ cần chốt đầu bài 6 dòng — 01. CEO tự họp 1 vòng Pre-Mortem, tách chuỗi phiếu
              phụ thuộc và phân cho đúng chuyên viên + Trưởng phòng AI chấm chéo.
            </CredenzaDescription>
          </CredenzaHeader>

          <CredenzaBody className="space-y-3 px-4">
            <div className="space-y-1">
              <Label className="text-xs">1. Mục tiêu cụ thể</Label>
              <Textarea
                value={mucTieu}
                onChange={(e) => setMucTieu(e.target.value)}
                placeholder="VD: Ra mắt chiến dịch Hộp Quà Tết Doanh Nghiệp, 5 bài đa kênh + 1 trang đích VietQR"
                className="min-h-18 text-sm"
              />
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs">2. Thời hạn</Label>
                <Input value={han} onChange={(e) => setHan(e.target.value)} className="h-9 text-sm" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">3. Ngân sách trần (VNĐ)</Label>
                <Input
                  type="number"
                  value={nganSach}
                  onChange={(e) => setNganSach(e.target.value)}
                  className="h-9 text-sm"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">4. Ràng buộc cứng (Luật &amp; Thương hiệu)</Label>
              <Input
                value={rangBuoc}
                onChange={(e) => setRangBuoc(e.target.value)}
                className="h-9 text-sm"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">5. Tiêu chuẩn hoàn thành (Xong khi)</Label>
              <Input
                value={xongKhi}
                onChange={(e) => setXongKhi(e.target.value)}
                className="h-9 text-sm"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">6. Mốc cần Chủ duyệt Làn Đỏ</Label>
              <Input
                value={canDuyet}
                onChange={(e) => setCanDuyet(e.target.value)}
                className="h-9 text-sm"
              />
            </div>
          </CredenzaBody>

          <CredenzaFooter>
            <Button
              type="button"
              className="min-h-10 w-full sm:w-auto"
              disabled={submitting || !mucTieu.trim()}
              onClick={() => void handleSubmitSixLineGoal()}
            >
              Giao 01. CEO tự tách chuỗi việc &amp; Chạy
            </Button>
          </CredenzaFooter>
        </CredenzaContent>
      </Credenza>

      {/* 2. Controlled CEO Pullback Modal ("Trả bài bắt AI sửa lại") */}
      <Credenza
        open={Boolean(revisionTarget)}
        onOpenChange={(open) => {
          if (!open) setRevisionTarget(null);
        }}
      >
        <CredenzaContent className="sm:max-w-md" data-testid="ceo-revision-modal">
          {revisionTarget ? (
            <>
              <CredenzaHeader>
                <CredenzaTitle className="flex items-center gap-2 text-amber-700 dark:text-amber-300">
                  <RotateCcw className="size-4" />
                  Trả phiếu {revisionTarget.task_code} cho AI sửa lại
                </CredenzaTitle>
                <CredenzaDescription>
                  Phiếu sẽ lùi về cột <strong>Đang làm &amp; Nháp</strong> kèm chỉ đạo cụ thể để{' '}
                  <strong>{revisionTarget.assignee_slug}</strong> làm lại trên Claude Cowork.
                </CredenzaDescription>
              </CredenzaHeader>

              <CredenzaBody className="space-y-3 px-4 text-xs">
                <div className="space-y-1.5">
                  <div className="font-medium text-muted-foreground">Chọn nhanh điểm cần sửa:</div>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_REVISION_CHIPS.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => setRevisionNote(chip)}
                        className="rounded-md border bg-muted/40 px-2 py-1 text-start text-[11px] text-foreground transition-colors hover:border-amber-500/50 hover:bg-amber-500/10"
                      >
                        + {chip}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Chỉ đạo chỉnh sửa của Chủ (bắt buộc)</Label>
                  <Textarea
                    data-testid="ceo-revision-note-input"
                    value={revisionNote}
                    onChange={(e) => setRevisionNote(e.target.value)}
                    placeholder="Ghi rõ điểm chưa ưng để nhân sự AI sửa trúng đích..."
                    className="min-h-20 text-xs"
                  />
                </div>
              </CredenzaBody>

              <CredenzaFooter className="gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setRevisionTarget(null)}
                >
                  Huỷ
                </Button>
                <Button
                  type="button"
                  data-testid="ceo-revision-submit-btn"
                  disabled={submitting || !revisionNote.trim()}
                  onClick={() => void handleCeoVerdict(revisionTarget, 'SỬA', revisionNote)}
                >
                  Trả về Đang làm &amp; Báo AI sửa
                </Button>
              </CredenzaFooter>
            </>
          ) : null}
        </CredenzaContent>
      </Credenza>

      {/* 3. Guarded Task Inspection, CEO Approval & Ops URL Proof Drawer */}
      <Credenza
        desktopVariant="sheet"
        open={Boolean(selectedTask)}
        onOpenChange={(open) => !open && setSelectedTask(null)}
      >
        <CredenzaContent className="sm:max-w-md" data-testid="task-gate-drawer">
          {selectedTask ? (
            <>
              <CredenzaHeader>
                <CredenzaTitle className="font-mono text-primary">
                  {selectedTask.task_code}
                </CredenzaTitle>
                <CredenzaDescription>{selectedTask.title}</CredenzaDescription>
              </CredenzaHeader>

              <CredenzaBody className="space-y-3.5 px-4 text-xs">
                <div className="flex flex-wrap items-center gap-1.5 rounded-lg border bg-muted/30 p-2.5">
                  <Badge variant="outline">AI làm: {selectedTask.assignee_slug}</Badge>
                  <Badge variant="secondary">
                    Chấm chéo: {selectedTask.reviewer_slug || 'leader'}
                  </Badge>
                  <Badge>{selectedTask.status}</Badge>
                  {selectedTask.depends_on_code ? (
                    <Badge variant="outline">Phụ thuộc: {selectedTask.depends_on_code}</Badge>
                  ) : null}
                </div>

                {/* AI Draft Preview */}
                <div className="space-y-1.5 rounded-lg border bg-card p-3">
                  <div className="flex items-center justify-between font-semibold text-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      <FileText className="size-3.5 text-primary" />
                      Bản nháp của Nhân sự AI
                    </span>
                    {typeof selectedTask.review_score === 'number' ? (
                      <Badge variant={selectedTask.review_score >= 8 ? 'default' : 'secondary'}>
                        Chấm chéo {selectedTask.review_score}/10
                      </Badge>
                    ) : null}
                  </div>
                  {selectedHasDraft ? (
                    <div className="max-h-36 overflow-y-auto rounded bg-muted/40 p-2.5 text-xs leading-relaxed whitespace-pre-wrap text-foreground">
                      {selectedTask.draft_output}
                    </div>
                  ) : (
                    <div className="rounded border border-dashed p-2.5 text-muted-foreground">
                      Nhân sự AI chưa nộp bản nháp lên phiếu này.
                    </div>
                  )}
                </div>

                {/* Gate A: CEO Verdict (Approve or Special Override) */}
                {selectedTask.status !== 'done' &&
                (!selectedTask.requires_ops_handoff || Boolean(selectedTask.ops_evidence_url)) ? (
                  <div
                    className={
                      selectedIsOverride
                        ? 'space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/8 p-3'
                        : 'space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-3'
                    }
                  >
                    <div className="flex items-center gap-1.5 font-semibold text-foreground">
                      {selectedIsOverride ? (
                        <>
                          <AlertTriangle className="size-3.5 text-amber-600" />
                          <span>Duyệt đặc cách của Chủ (Bỏ qua bước nháp AI)</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="size-3.5 text-primary" />
                          <span>Phán quyết Cổng Chủ Duyệt (Mở khóa bước kế tiếp)</span>
                        </>
                      )}
                    </div>
                    {selectedIsOverride ? (
                      <p className="text-[11px] leading-relaxed text-muted-foreground">
                        Phiếu này chưa có bản nháp AI đạt chấm chéo. Nếu bạn đã tự xử lý bên ngoài,
                        nhập lý do đặc cách bên dưới để ghi biên bản vào sổ quyết định và mở khóa
                        bước tiếp theo.
                      </p>
                    ) : null}
                    <Input
                      data-testid="ceo-approve-note-input"
                      value={ceoNote}
                      onChange={(e) => setCeoNote(e.target.value)}
                      placeholder={
                        selectedIsOverride
                          ? 'Lý do duyệt đặc cách (bắt buộc)...'
                          : 'Ghi chú duyệt của Chủ (không bắt buộc)...'
                      }
                      className="h-9 text-xs"
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        data-testid="ceo-approve-submit-btn"
                        className="min-h-9 flex-1"
                        disabled={submitting || Boolean(selectedIsOverride && !ceoNote.trim())}
                        onClick={() =>
                          void handleCeoVerdict(
                            selectedTask,
                            'DUYỆT',
                            selectedIsOverride ? `[ĐẶC CÁCH CHỦ] ${ceoNote}` : ceoNote,
                          )
                        }
                      >
                        {selectedIsOverride
                          ? 'Xác nhận Duyệt đặc cách & Hoàn tất'
                          : 'Chủ Duyệt & Hoàn tất phiếu'}
                      </Button>
                      {selectedHasDraft ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="min-h-9"
                          onClick={() => {
                            const target = selectedTask;
                            setSelectedTask(null);
                            setRevisionTarget(target);
                          }}
                        >
                          Trả AI sửa
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {/* Gate B: Verified Live URL (Ops Proof) */}
                {selectedTask.status === 'awaiting_ops' || Boolean(selectedTask.requires_ops_handoff) ? (
                  <div className="space-y-2 rounded-lg border border-indigo-500/35 bg-indigo-500/6 p-3">
                    <div className="flex items-center gap-1.5 font-semibold text-foreground">
                      <Clock className="size-3.5 text-indigo-600" />
                      Cổng Bằng chứng URL Thật (Ops Proof bắt buộc)
                    </div>
                    <Input
                      data-testid="ops-live-url-input"
                      value={liveUrl}
                      onChange={(e) => setLiveUrl(e.target.value)}
                      placeholder="https://facebook.com/... hoặc link bài/trang thật đã lên"
                      className="h-9 text-xs"
                    />
                    <Button
                      type="button"
                      size="sm"
                      data-testid="ops-live-url-submit-btn"
                      className="min-h-9 w-full"
                      disabled={submitting || !liveUrl.trim()}
                      onClick={() => void handleCompleteOpsUrl(selectedTask)}
                    >
                      Lưu URL thật &amp; Đóng Hoàn tất
                    </Button>
                  </div>
                ) : null}

                {/* Secondary Manual Peer Review Simulator */}
                {selectedTask.status === 'review' ? (
                  <div className="space-y-2 rounded-lg border p-3">
                    <div className="font-semibold text-foreground">
                      Chấm chéo 5 trục thay Trưởng phòng AI (≥ 8/10 qua cổng)
                    </div>
                    <Textarea
                      value={peerNote}
                      onChange={(e) => setPeerNote(e.target.value)}
                      placeholder="Nhận xét chấm chéo..."
                      className="min-h-14 text-xs"
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="min-h-9 w-full sm:w-auto"
                      disabled={submitting}
                      onClick={() => void handlePeerReviewPass(selectedTask)}
                    >
                      Xác nhận Đạt Chấm Chéo (9/10)
                    </Button>
                  </div>
                ) : null}
              </CredenzaBody>
            </>
          ) : null}
        </CredenzaContent>
      </Credenza>
    </div>
  );
}

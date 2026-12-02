// typescript ~5.9 / src/portal-v2/features/tasks/TasksPage.tsx / 6-Line Goal Intake + Kaneo Kanban + shadcn-admin Drawer
import type { ColumnDef } from '@tanstack/react-table';
import { normalizeNfc, postJson } from '@v2/api/portalApi.js';
import { EnterpriseDataTable } from '@v2/components/data-table/EnterpriseDataTable.js';
import { KanbanBoard, type KanbanColumnId } from '@v2/components/kanban/KanbanBoard.js';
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
  Clock,
  KanbanSquare,
  ListFilter,
  Plus,
  Radar,
} from 'lucide-react';
import { useState } from 'react';

import type { OfficeTaskItem } from '../../../vn/vnOfficeDrawerHelpers.js';

export function TasksPage({ ctx }: { ctx: PortalV2Context }) {
  const [goalDrawerOpen, setGoalDrawerOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<OfficeTaskItem | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // 6-line Goal Intake state
  const [mucTieu, setMucTieu] = useState('');
  const [han, setHan] = useState('3 ngày');
  const [nganSach, setNganSach] = useState('1000000');
  const [rangBuoc, setRangBuoc] = useState('Đúng sự thật bảng giá Wiki, không dùng từ sáo rỗng');
  const [xongKhi, setXongKhi] = useState('Đạt >= 8/10 điểm chấm chéo và có link nghiệm thu thật');
  const [canDuyet, setCanDuyet] = useState('Bài chốt cuối và ngân sách chạy thử');

  // Task inspection & peer review / live URL state
  const [liveUrl, setLiveUrl] = useState('');
  const [peerNote, setPeerNote] = useState('');

  const tasks = ctx.v4State?.tasks ?? [];

  const handleSubmitSixLineGoal = async () => {
    if (!mucTieu.trim()) return;
    setSubmitting(true);
    try {
      const res = await postJson<{ ok?: boolean; ceo_command?: string }>('/api/v4/goals/submit', {
        muc_tieu: normalizeNfc(mucTieu),
        han: normalizeNfc(han),
        ngan_sach_vnd: Number(nganSach) || 0,
        rang_buoc: normalizeNfc(rangBuoc),
        xong_khi: normalizeNfc(xongKhi),
        can_toi_duyet: normalizeNfc(canDuyet),
      });
      setGoalDrawerOpen(false);
      setMucTieu('');
      ctx.onNotifyCeoCommand(
        res.data.ceo_command || `＠[CEO] Triển khai mục tiêu 6 dòng: ${mucTieu}`,
        'Đã tách chuỗi phiếu việc tự động & thông báo Ban Điều Hành',
      );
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
        reviewer_slug: task.reviewer_slug || 'leader',
        axis_scores: {
          dung_su_that: 2,
          dung_giong_thuong_hieu: 2,
          ro_hanh_dong: 2,
          khong_van_mau: 2,
          an_toan_phap_ly: 1,
        },
        feedback_notes: normalizeNfc(peerNote || 'Đạt chuẩn chấm chéo 9/10'),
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
      await postJson(`/api/v4/tasks/${encodeURIComponent(task.task_code)}/complete-ops`, {
        live_url: liveUrl.trim(),
        actor_slug: 'ceo',
      });
      setSelectedTask(null);
      setLiveUrl('');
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

  const handleKanbanDropStatus = async (taskCode: string, targetCol: KanbanColumnId) => {
    const task = tasks.find((t) => t.task_code === taskCode);
    if (!task) return;
    if (targetCol === 'in_progress') {
      await postJson('/api/v4/tasks/submit-draft', {
        task_code: taskCode,
        draft_summary: `Cập nhật trạng thái đang thực hiện cho ${taskCode}`,
      });
      await ctx.onRefresh();
    } else if (targetCol === 'peer_reviewed') {
      setSelectedTask(task);
    } else if (targetCol === 'done') {
      setSelectedTask(task);
    }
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
          onClick={() => setSelectedTask(row.original)}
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
          onClick={() => setSelectedTask(row.original)}
        >
          Mở phiếu
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-4" data-testid="v2-tasks-page">
      <Tabs defaultValue="kanban" className="space-y-4">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <TabsList className="min-w-0">
            <TabsTrigger value="kanban" className="gap-1.5 text-xs">
              <KanbanSquare className="size-3.5" />
              Bảng Kéo-Thả Kanban (5 cột)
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
              Quét việc nghẽn &gt; 3h
            </Button>

            <Button
              type="button"
              size="sm"
              className="h-8 gap-1.5 text-xs"
              onClick={() => setGoalDrawerOpen(true)}
            >
              <Plus className="size-3.5" />
              Giao mục tiêu 6 dòng
            </Button>
          </div>
        </div>

        <TabsContent value="kanban">
          <KanbanBoard
            tasks={tasks}
            onSelectTask={(task) => setSelectedTask(task)}
            onMoveTaskStatus={(code, col) => void handleKanbanDropStatus(code, col)}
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
                    onClick={() => setSelectedTask(t)}
                  >
                    <div className="font-mono text-[11px] font-semibold text-primary">
                      {t.task_code}
                    </div>
                    <div className="mt-0.5 text-sm font-medium leading-snug text-foreground break-words">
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
                      <Badge variant={t.review_score >= 8 ? 'default' : 'secondary'} className="text-[10px]">
                        {t.review_score}/10
                      </Badge>
                    ) : null}
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 px-2.5 text-xs"
                    onClick={() => setSelectedTask(t)}
                  >
                    Mở phiếu
                  </Button>
                </div>
              </div>
            )}
          />
        </TabsContent>
      </Tabs>

      {/* 6-Line Goal Intake (Desktop Side Sheet <-> Mobile/Compact Vaul Bottom Drawer via Credenza) */}
      <Credenza desktopVariant="sheet" open={goalDrawerOpen} onOpenChange={setGoalDrawerOpen}>
        <CredenzaContent className="sm:max-w-lg">
          <CredenzaHeader>
            <CredenzaTitle>Giao Mục Tiêu 6 Dòng Chuẩn Điều Hành</CredenzaTitle>
            <CredenzaDescription>
              Hệ thống tự động bẻ mục tiêu thành chuỗi phiếu việc gắn người làm và người chấm chéo
              5×2=10.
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
              <Label className="text-xs">4. Ràng buộc cứng (Luật & Thương hiệu)</Label>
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
              Tạo chuỗi phiếu việc & Báo ＠[CEO]
            </Button>
          </CredenzaFooter>
        </CredenzaContent>
      </Credenza>

      {/* Task Detail, Peer Review & Live URL Completion (Desktop Sheet <-> Mobile Bottom Drawer) */}
      <Credenza
        desktopVariant="sheet"
        open={Boolean(selectedTask)}
        onOpenChange={(open) => !open && setSelectedTask(null)}
      >
        <CredenzaContent className="sm:max-w-md">
          {selectedTask ? (
            <>
              <CredenzaHeader>
                <CredenzaTitle className="font-mono text-primary">
                  {selectedTask.task_code}
                </CredenzaTitle>
                <CredenzaDescription>{selectedTask.title}</CredenzaDescription>
              </CredenzaHeader>

              <CredenzaBody className="space-y-4 px-4 text-xs">
                <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/30 p-3">
                  <Badge variant="outline">Phụ trách: {selectedTask.assignee_slug}</Badge>
                  <Badge variant="secondary">
                    Chấm chéo: {selectedTask.reviewer_slug || 'leader'}
                  </Badge>
                  <Badge>{selectedTask.status}</Badge>
                </div>

                <div className="space-y-2 rounded-lg border p-3">
                  <div className="font-semibold text-foreground">
                    1. Chấm chéo nội bộ 5 trục (≥ 8/10 mới qua cổng)
                  </div>
                  <Textarea
                    value={peerNote}
                    onChange={(e) => setPeerNote(e.target.value)}
                    placeholder="Nhận xét chấm chéo hoặc điểm cần chỉnh..."
                    className="min-h-16 text-xs"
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

                <div className="space-y-2 rounded-lg border p-3">
                  <div className="flex items-center gap-1.5 font-semibold text-foreground">
                    <Clock className="size-3.5 text-emerald-600" />
                    2. Đóng phiếu bằng Bằng chứng URL Thật (Ops Proof)
                  </div>
                  <Input
                    value={liveUrl}
                    onChange={(e) => setLiveUrl(e.target.value)}
                    placeholder="https://facebook.com/... hoặc link bài/trang thật"
                    className="h-9 text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    className="min-h-9 w-full sm:w-auto"
                    disabled={submitting || !liveUrl.trim()}
                    onClick={() => void handleCompleteOpsUrl(selectedTask)}
                  >
                    Lưu URL thật & Hoàn tất phiếu
                  </Button>
                </div>
              </CredenzaBody>
            </>
          ) : null}
        </CredenzaContent>
      </Credenza>
    </div>
  );
}

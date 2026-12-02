/* eslint-disable react-refresh/only-export-components */
// typescript ~5.9 / src/portal-v2/components/kanban/KanbanBoard.tsx / Whole-Card DragOverlay + 5-Col Desktop Fit + 1-Tap Quick Move
import {
  closestCenter,
  type CollisionDetection,
  DndContext,
  type DragEndEvent,
  type DragOverEvent,
  DragOverlay,
  type DragStartEvent,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Badge } from '@v2/components/ui/badge.js';
import { Button } from '@v2/components/ui/button.js';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@v2/components/ui/dropdown-menu.js';
import { cn } from '@v2/lib/utils.js';
import {
  ArrowRightLeft,
  Award,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  GripVertical,
  UserCheck,
} from 'lucide-react';
import { useEffect, useState } from 'react';

import type { OfficeTaskItem } from '../../../vn/vnOfficeDrawerHelpers.js';

export type KanbanColumnId =
  | 'pending'
  | 'in_progress'
  | 'peer_reviewed'
  | 'awaiting_approval'
  | 'done';

export interface KanbanColumnDef {
  id: KanbanColumnId;
  title: string;
  targetStatus: string;
  accentClass: string;
  tasks: OfficeTaskItem[];
}

export const KANBAN_COLUMN_META: ReadonlyArray<{
  id: KanbanColumnId;
  title: string;
  targetStatus: string;
  accentClass: string;
}> = [
  {
    id: 'pending',
    title: 'Mới giao',
    targetStatus: 'not_started',
    accentClass: 'bg-slate-500',
  },
  {
    id: 'in_progress',
    title: 'Đang làm & Nháp',
    targetStatus: 'in_progress',
    accentClass: 'bg-blue-500',
  },
  {
    id: 'peer_reviewed',
    title: 'Đã chấm chéo 5×2',
    targetStatus: 'review',
    accentClass: 'bg-indigo-500',
  },
  {
    id: 'awaiting_approval',
    title: 'Chờ CEO / URL Live',
    targetStatus: 'awaiting_ceo',
    accentClass: 'bg-amber-500',
  },
  {
    id: 'done',
    title: 'Hoàn tất',
    targetStatus: 'done',
    accentClass: 'bg-emerald-500',
  },
];

export function resolveTaskKanbanColumn(status: string): KanbanColumnId {
  const s = (status || '').trim().toLowerCase();
  if (s === 'done' || s === 'completed') return 'done';
  if (
    s === 'awaiting_ceo' ||
    s === 'awaiting_ops' ||
    s === 'blocked' ||
    s === 'red_lane_pending' ||
    s === 'awaiting_ops_url' ||
    s === 'waiting_ops_url'
  ) {
    return 'awaiting_approval';
  }
  if (s === 'review' || s === 'peer_reviewed' || s === 'approved_internal') {
    return 'peer_reviewed';
  }
  if (
    s === 'in_progress' ||
    s === 'needs_revision' ||
    s === 'draft_submitted' ||
    s === 'draft_ready' ||
    s === 'working'
  ) {
    return 'in_progress';
  }
  return 'pending';
}

export function groupTasksIntoKanbanColumns(
  tasks: readonly OfficeTaskItem[],
): KanbanColumnDef[] {
  const buckets = new Map<KanbanColumnId, OfficeTaskItem[]>();
  for (const col of KANBAN_COLUMN_META) {
    buckets.set(col.id, []);
  }
  for (const task of tasks) {
    const colId = resolveTaskKanbanColumn(task.status);
    buckets.get(colId)?.push(task);
  }
  return KANBAN_COLUMN_META.map((col) => ({
    ...col,
    tasks: buckets.get(col.id) ?? [],
  }));
}

export function moveKanbanTaskBetweenColumns(
  columns: readonly KanbanColumnDef[],
  taskCode: string,
  targetColumnId: KanbanColumnId,
): KanbanColumnDef[] | null {
  let movedTask: OfficeTaskItem | undefined;
  let sourceColId: KanbanColumnId | undefined;
  for (const col of columns) {
    const found = col.tasks.find((t) => t.task_code === taskCode);
    if (found) {
      movedTask = found;
      sourceColId = col.id;
      break;
    }
  }
  if (!movedTask || !sourceColId || sourceColId === targetColumnId) {
    return null;
  }
  const targetCol = columns.find((c) => c.id === targetColumnId);
  if (!targetCol) return null;

  const updatedTask: OfficeTaskItem = {
    ...movedTask,
    status: targetCol.targetStatus,
  };
  return columns.map((col) => {
    if (col.id === sourceColId) {
      return { ...col, tasks: col.tasks.filter((t) => t.task_code !== taskCode) };
    }
    if (col.id === targetColumnId) {
      return { ...col, tasks: [updatedTask, ...col.tasks] };
    }
    return col;
  });
}

/** Pointer-first collision strategy so tall empty Kanban columns register drops reliably. */
const kanbanCollisionDetection: CollisionDetection = (args) => {
  const pointerHits = pointerWithin(args);
  if (pointerHits.length > 0) {
    return pointerHits;
  }
  const rectHits = rectIntersection(args);
  if (rectHits.length > 0) {
    return rectHits;
  }
  return closestCenter(args);
};

function TaskCardVisual({
  task,
  overlay = false,
}: {
  task: OfficeTaskItem;
  overlay?: boolean;
}) {
  return (
    <div
      className={cn(
        'rounded-lg border bg-card p-3 shadow-xs',
        overlay && 'w-56 rotate-1 border-primary shadow-2xl ring-2 ring-primary/40',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-1">
        <div className="flex items-center gap-1">
          <GripVertical className="size-3.5 shrink-0 text-primary" />
          <span className="font-mono text-[11px] font-semibold text-primary">{task.task_code}</span>
        </div>
        {typeof task.review_score === 'number' ? (
          <Badge
            variant={task.review_score >= 8 ? 'default' : 'secondary'}
            className="shrink-0 gap-0.5 px-1.5 py-0 text-[10px]"
          >
            <Award className="size-2.5" />
            {task.review_score}/10
          </Badge>
        ) : null}
      </div>
      <div className="mt-1.5 text-sm font-medium leading-snug wrap-break-word text-foreground">
        {task.title}
      </div>
      <div className="mt-2 flex items-center gap-1 border-t pt-2 text-xs text-muted-foreground">
        <UserCheck className="size-3" />
        <span>
          {task.assignee_slug}
          {task.reviewer_slug ? ` → ${task.reviewer_slug}` : ''}
        </span>
      </div>
    </div>
  );
}

function SortableTaskCard({
  task,
  currentColumnId,
  onSelect,
  onQuickMoveColumn,
}: {
  task: OfficeTaskItem;
  currentColumnId: KanbanColumnId;
  onSelect: (task: OfficeTaskItem) => void;
  onQuickMoveColumn: (taskCode: string, targetColId: KanbanColumnId) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.task_code,
    data: { type: 'task', task, columnId: currentColumnId },
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-testid={`kanban-card-${task.task_code}`}
      {...attributes}
      {...listeners}
      onClick={() => {
        if (!isDragging) {
          onSelect(task);
        }
      }}
      className={cn(
        'group cursor-grab touch-manipulation rounded-lg border bg-card p-3 shadow-xs transition-all select-none hover:border-primary/50 hover:shadow-sm active:cursor-grabbing',
        isDragging && 'opacity-35 ring-2 ring-dashed ring-primary/50',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-1">
        <div className="flex items-center gap-1">
          <GripVertical className="size-3.5 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" />
          <span className="font-mono text-[11px] font-semibold text-primary">{task.task_code}</span>
        </div>
        {typeof task.review_score === 'number' ? (
          <Badge
            variant={task.review_score >= 8 ? 'default' : 'secondary'}
            className="shrink-0 gap-0.5 px-1.5 py-0 text-[10px]"
          >
            <Award className="size-2.5" />
            {task.review_score}/10
          </Badge>
        ) : null}
      </div>

      <div className="mt-1.5 text-start text-sm font-medium leading-snug wrap-break-word text-foreground group-hover:text-primary">
        {task.title}
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5 border-t pt-2 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <UserCheck className="size-3" />
          {task.assignee_slug}
          {task.reviewer_slug ? ` → ${task.reviewer_slug}` : ''}
        </span>

        <div
          className="flex items-center gap-1.5"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          {task.ops_evidence_url ? (
            <a
              href={task.ops_evidence_url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-0.5 text-emerald-600 hover:underline dark:text-emerald-400"
            >
              Live <ExternalLink className="size-3" />
            </a>
          ) : task.status === 'done' ? (
            <CheckCircle2 className="size-3.5 text-emerald-500" />
          ) : (
            <Clock className="size-3 text-muted-foreground" />
          )}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                data-testid={`kanban-quick-move-${task.task_code}`}
                title="Đổi nhanh cột trạng thái (không cần kéo)"
                className="inline-flex h-6 items-center gap-1 rounded-md border bg-muted/40 px-1.5 text-[11px] font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
              >
                <ArrowRightLeft className="size-3" />
                <span>Đổi cột</span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuLabel className="text-xs">
                Chuyển phiếu {task.task_code} sang:
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              {KANBAN_COLUMN_META.map((col) => {
                const isCurrent = col.id === currentColumnId;
                return (
                  <DropdownMenuItem
                    key={col.id}
                    disabled={isCurrent}
                    onSelect={() => onQuickMoveColumn(task.task_code, col.id)}
                    className="gap-2 text-xs"
                  >
                    <span className={cn('size-2 rounded-full', col.accentClass)} />
                    <span className="flex-1">{col.title}</span>
                    {isCurrent ? <Check className="size-3.5 text-primary" /> : null}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </div>
  );
}

function DroppableKanbanColumn({
  column,
  isDropTarget,
  onSelectTask,
  onQuickMoveColumn,
}: {
  column: KanbanColumnDef;
  isDropTarget: boolean;
  onSelectTask: (task: OfficeTaskItem) => void;
  onQuickMoveColumn: (taskCode: string, targetColId: KanbanColumnId) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: column.id,
    data: { type: 'column', columnId: column.id },
  });

  const highlighted = isOver || isDropTarget;

  return (
    <div
      id={`kanban-col-dom-${column.id}`}
      ref={setNodeRef}
      data-testid={`kanban-col-${column.id}`}
      className={cn(
        'flex min-h-104 w-68 shrink-0 snap-start flex-col overflow-hidden rounded-xl border bg-muted/35 p-2.5 transition-all @[920px]/main:w-auto @[920px]/main:min-w-0 @[920px]/main:shrink',
        highlighted && 'border-primary bg-primary/8 ring-2 ring-primary/25',
      )}
    >
      <div className="mb-2.5 flex items-center justify-between gap-1.5 px-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className={cn('size-2.5 shrink-0 rounded-full', column.accentClass)} />
          <h3 className="text-xs font-semibold wrap-break-word text-foreground @[1120px]/main:text-sm">
            {column.title}
          </h3>
        </div>
        <Badge variant="secondary" className="shrink-0 px-1.5 py-0 font-mono text-xs">
          {column.tasks.length}
        </Badge>
      </div>

      <SortableContext
        items={column.tasks.map((t) => t.task_code)}
        strategy={verticalListSortingStrategy}
      >
        <div className="flex flex-1 flex-col gap-2">
          {column.tasks.length === 0 ? (
            <div
              className={cn(
                'flex flex-1 items-center justify-center rounded-lg border border-dashed p-4 text-center text-xs transition-colors',
                highlighted
                  ? 'border-primary bg-primary/10 font-medium text-primary'
                  : 'text-muted-foreground',
              )}
            >
              {highlighted ? `Thả vào đây → ${column.title}` : 'Giữ chuột kéo thẻ phiếu thả vào đây'}
            </div>
          ) : (
            column.tasks.map((task) => (
              <SortableTaskCard
                key={task.task_code}
                task={task}
                currentColumnId={column.id}
                onSelect={onSelectTask}
                onQuickMoveColumn={onQuickMoveColumn}
              />
            ))
          )}
        </div>
      </SortableContext>

      {column.tasks.length > 0 ? (
        <div className="mt-2 pt-1 text-center">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 w-full px-2 text-xs whitespace-normal text-muted-foreground"
            onClick={() => onSelectTask(column.tasks[0])}
          >
            Mở phiếu đầu cột
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export interface KanbanBoardProps {
  tasks: readonly OfficeTaskItem[];
  onSelectTask: (task: OfficeTaskItem) => void;
  onMoveTaskStatus?: (taskCode: string, targetColumnId: KanbanColumnId) => void;
}

export function KanbanBoard({ tasks, onSelectTask, onMoveTaskStatus }: KanbanBoardProps) {
  const [columns, setColumns] = useState<KanbanColumnDef[]>(() =>
    groupTasksIntoKanbanColumns(tasks),
  );
  const [activeTask, setActiveTask] = useState<OfficeTaskItem | null>(null);
  const [overColId, setOverColId] = useState<KanbanColumnId | null>(null);

  useEffect(() => {
    setColumns(groupTasksIntoKanbanColumns(tasks));
  }, [tasks]);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 160, tolerance: 8 },
    }),
  );

  const resolveColumnFromOverId = (overId: string): KanbanColumnId | undefined => {
    const directCol = columns.find((c) => c.id === overId);
    if (directCol) return directCol.id;
    const ownerCol = columns.find((c) => c.tasks.some((t) => t.task_code === overId));
    return ownerCol?.id;
  };

  const applyMoveToColumn = (taskCode: string, targetColId: KanbanColumnId) => {
    const nextCols = moveKanbanTaskBetweenColumns(columns, taskCode, targetColId);
    if (nextCols) {
      setColumns(nextCols);
      onMoveTaskStatus?.(taskCode, targetColId);
    }
  };

  const handleDragStart = (event: DragStartEvent) => {
    const code = String(event.active.id);
    for (const col of columns) {
      const found = col.tasks.find((t) => t.task_code === code);
      if (found) {
        setActiveTask(found);
        setOverColId(col.id);
        break;
      }
    }
  };

  const handleDragOver = (event: DragOverEvent) => {
    if (!event.over) {
      setOverColId(null);
      return;
    }
    const targetCol = resolveColumnFromOverId(String(event.over.id));
    setOverColId(targetCol ?? null);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveTask(null);
    setOverColId(null);
    if (!over) return;
    const targetColId = resolveColumnFromOverId(String(over.id));
    if (!targetColId) return;
    applyMoveToColumn(String(active.id), targetColId);
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/25 px-3 py-1.5 text-xs text-muted-foreground">
        <span>
          <strong>Cách kéo thả:</strong> Nhấn giữ chuột vào <strong>bất kỳ vị trí nào trên thẻ phiếu</strong>{' '}
          rồi kéo thả sang cột muốn chuyển (hoặc bấm nút <strong>Đổi cột</strong> ngay góc thẻ; bấm 1 lần
          vào thẻ để chấm điểm / dán link thật).
        </span>
      </div>

      {/* Quick-Jump Column Pills for Mobile & Split Windows (< 920px container width) */}
      <div
        className="flex items-center gap-1.5 overflow-x-auto pb-1 @[920px]/main:hidden"
        data-testid="kanban-column-jump-bar"
      >
        {columns.map((col) => (
          <Button
            key={col.id}
            type="button"
            variant="outline"
            size="sm"
            className="h-7 shrink-0 gap-1.5 rounded-full px-2.5 text-xs"
            onClick={() => {
              if (typeof document === 'undefined') return;
              const target = document.getElementById(`kanban-col-dom-${col.id}`);
              target?.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' });
            }}
          >
            <span className={cn('size-2 rounded-full', col.accentClass)} />
            <span>{col.title}</span>
            <Badge variant="secondary" className="px-1 py-0 font-mono text-[10px]">
              {col.tasks.length}
            </Badge>
          </Button>
        ))}
      </div>

      <DndContext
        sensors={sensors}
        collisionDetection={kanbanCollisionDetection}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragCancel={() => {
          setActiveTask(null);
          setOverColId(null);
        }}
        onDragEnd={handleDragEnd}
      >
        <div
          className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-3 @[920px]/main:grid @[920px]/main:grid-cols-5 @[920px]/main:gap-2.5 @[920px]/main:overflow-x-visible @[920px]/main:pb-0"
          data-testid="v2-kanban-board"
        >
          {columns.map((col) => (
            <DroppableKanbanColumn
              key={col.id}
              column={col}
              isDropTarget={Boolean(activeTask && overColId === col.id)}
              onSelectTask={onSelectTask}
              onQuickMoveColumn={applyMoveToColumn}
            />
          ))}
        </div>

        <DragOverlay dropAnimation={null}>
          {activeTask ? <TaskCardVisual task={activeTask} overlay /> : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
}

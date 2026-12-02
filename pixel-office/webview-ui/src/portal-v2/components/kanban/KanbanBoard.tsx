/* eslint-disable react-refresh/only-export-components */
// typescript ~5.9 / src/portal-v2/components/kanban/KanbanBoard.tsx / Adapted from usekaneo/kaneo (MIT)
import {
  closestCorners,
  DndContext,
  type DragEndEvent,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Badge } from '@v2/components/ui/badge.js';
import { Button } from '@v2/components/ui/button.js';
import { cn } from '@v2/lib/utils.js';
import { Award, CheckCircle2, Clock, ExternalLink, GripVertical, UserCheck } from 'lucide-react';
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

const KANBAN_COLUMN_META: ReadonlyArray<{
  id: KanbanColumnId;
  title: string;
  targetStatus: string;
  accentClass: string;
}> = [
  {
    id: 'pending',
    title: 'Mới giao',
    targetStatus: 'pending',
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
    targetStatus: 'peer_reviewed',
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
    s === 'red_lane_pending' ||
    s === 'awaiting_ops_url' ||
    s === 'waiting_ops_url'
  ) {
    return 'awaiting_approval';
  }
  if (s === 'peer_reviewed' || s === 'approved_internal') return 'peer_reviewed';
  if (s === 'in_progress' || s === 'draft_submitted' || s === 'draft_ready' || s === 'working') {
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

function SortableTaskCard({
  task,
  onSelect,
}: {
  task: OfficeTaskItem;
  onSelect: (task: OfficeTaskItem) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.task_code,
    data: { type: 'task', task },
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        'group rounded-lg border bg-card p-3 shadow-xs transition-all hover:border-primary/40 hover:shadow-sm',
        isDragging && 'z-20 opacity-60 ring-2 ring-primary',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            className="cursor-grab text-muted-foreground hover:text-foreground active:cursor-grabbing"
            aria-label={`Kéo phiếu ${task.task_code}`}
            {...attributes}
            {...listeners}
          >
            <GripVertical className="size-3.5" />
          </button>
          <span className="font-mono text-xs font-semibold text-primary">{task.task_code}</span>
        </div>
        {typeof task.review_score === 'number' ? (
          <Badge
            variant={task.review_score >= 8 ? 'default' : 'secondary'}
            className="gap-1 px-1.5 py-0 text-[11px]"
          >
            <Award className="size-3" />
            {task.review_score}/10
          </Badge>
        ) : null}
      </div>

      <button
        type="button"
        onClick={() => onSelect(task)}
        className="mt-1.5 block w-full text-start text-sm font-medium text-foreground hover:text-primary"
      >
        {task.title}
      </button>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5 border-t pt-2 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <UserCheck className="size-3" />
          {task.assignee_slug}
          {task.reviewer_slug ? ` → ${task.reviewer_slug}` : ''}
        </span>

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
      </div>
    </div>
  );
}

function DroppableKanbanColumn({
  column,
  onSelectTask,
}: {
  column: KanbanColumnDef;
  onSelectTask: (task: OfficeTaskItem) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: column.id,
    data: { type: 'column', columnId: column.id },
  });

  return (
    <div
      id={`kanban-col-dom-${column.id}`}
      ref={setNodeRef}
      data-testid={`kanban-col-${column.id}`}
      className={cn(
        'flex min-h-112 w-72 shrink-0 snap-start flex-col rounded-xl border bg-muted/35 p-2.5 transition-colors',
        isOver && 'border-primary/60 bg-primary/5',
      )}
    >
      <div className="mb-2.5 flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <span className={cn('size-2.5 rounded-full', column.accentClass)} />
          <h3 className="text-sm font-semibold text-foreground">{column.title}</h3>
        </div>
        <Badge variant="secondary" className="px-1.5 py-0 font-mono text-xs">
          {column.tasks.length}
        </Badge>
      </div>

      <SortableContext
        items={column.tasks.map((t) => t.task_code)}
        strategy={verticalListSortingStrategy}
      >
        <div className="flex flex-1 flex-col gap-2">
          {column.tasks.length === 0 ? (
            <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
              Kéo phiếu việc vào cột này
            </div>
          ) : (
            column.tasks.map((task) => (
              <SortableTaskCard key={task.task_code} task={task} onSelect={onSelectTask} />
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
            className="h-7 w-full text-xs text-muted-foreground"
            onClick={() => onSelectTask(column.tasks[0])}
          >
            Thao tác phiếu đầu cột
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

  useEffect(() => {
    setColumns(groupTasksIntoKanbanColumns(tasks));
  }, [tasks]);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over) return;
    const activeCode = String(active.id);
    const overId = String(over.id);

    let targetColId: KanbanColumnId | undefined;
    const directCol = columns.find((c) => c.id === overId);
    if (directCol) {
      targetColId = directCol.id;
    } else {
      const ownerCol = columns.find((c) => c.tasks.some((t) => t.task_code === overId));
      targetColId = ownerCol?.id;
    }
    if (!targetColId) return;

    const nextCols = moveKanbanTaskBetweenColumns(columns, activeCode, targetColId);
    if (nextCols) {
      setColumns(nextCols);
      onMoveTaskStatus?.(activeCode, targetColId);
    }
  };

  return (
    <div className="space-y-2.5">
      {/* Quick-Jump Column Pills for Mobile & Split Windows (< 5 columns visible) */}
      <div
        className="flex items-center gap-1.5 overflow-x-auto pb-1 @7xl/main:hidden"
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

      <DndContext sensors={sensors} collisionDetection={closestCorners} onDragEnd={handleDragEnd}>
        <div
          className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-3 md:snap-none"
          data-testid="v2-kanban-board"
        >
          {columns.map((col) => (
            <DroppableKanbanColumn key={col.id} column={col} onSelectTask={onSelectTask} />
          ))}
        </div>
      </DndContext>
    </div>
  );
}

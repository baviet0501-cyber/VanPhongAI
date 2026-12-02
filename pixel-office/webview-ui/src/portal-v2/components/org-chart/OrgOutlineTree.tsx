/* eslint-disable react-refresh/only-export-components */
// typescript ~5.9 / src/portal-v2/components/org-chart/OrgOutlineTree.tsx / Adapted from paperclipai/paperclip OrgTreeNode (MIT)
import { Badge } from '@v2/components/ui/badge.js';
import { Button } from '@v2/components/ui/button.js';
import { cn } from '@v2/lib/utils.js';
import {
  Bot,
  ChevronDown,
  ChevronRight,
  Compass,
  FolderKanban,
  Plus,
  ShieldCheck,
} from 'lucide-react';
import { useMemo, useState } from 'react';

import type {
  OfficeTaskItem,
  RosterRoleItem,
  TrustRosterItem,
} from '../../../vn/vnOfficeDrawerHelpers.js';
import { buildOrgTreeFromRoster, type OrgNode } from './orgChartLayout.js';

export type OrgDisplayMode = 'outline' | 'canvas';

export function resolveDefaultOrgDisplayMode(
  containerWidth: number,
  manualMode: OrgDisplayMode | null,
): OrgDisplayMode {
  if (manualMode !== null) {
    return manualMode;
  }
  return containerWidth < 720 ? 'outline' : 'canvas';
}

export interface OrgOutlineTreeProps {
  roster: readonly RosterRoleItem[];
  trustRoster: readonly TrustRosterItem[];
  tasks: readonly OfficeTaskItem[];
  showStandby?: boolean;
  defaultShowStandby?: boolean;
  busySlug?: string | null;
  onJumpToDesk?: (roleSlug: string, seatUid?: string) => void;
  onSelectRole?: (roleSlug: string) => void;
  onToggleRole?: (roleSlug: string, nextActive: boolean) => void;
}

export function OrgOutlineTree({
  roster,
  trustRoster,
  tasks,
  showStandby,
  defaultShowStandby = false,
  busySlug = null,
  onJumpToDesk,
  onSelectRole,
  onToggleRole,
}: OrgOutlineTreeProps) {
  const effectiveShowStandby = showStandby ?? defaultShowStandby;
  const roots = useMemo(
    () => buildOrgTreeFromRoster(roster, trustRoster, tasks, effectiveShowStandby),
    [roster, trustRoster, tasks, effectiveShowStandby],
  );

  const [collapsedDepts, setCollapsedDepts] = useState<Set<string>>(() => new Set());

  const toggleDept = (deptId: string) => {
    setCollapsedDepts((prev) => {
      const next = new Set(prev);
      if (next.has(deptId)) next.delete(deptId);
      else next.add(deptId);
      return next;
    });
  };

  const renderStaffItem = (node: OrgNode, isExecutive = false) => {
    const isActive = node.meta.active !== false;
    const isBusy = busySlug === node.meta.slug;

    return (
      <div
        key={node.id}
        className={cn(
          'flex flex-col gap-2 rounded-xl border bg-card p-3 transition-colors',
          isExecutive && 'border-primary/60 bg-primary/5 ring-1 ring-primary/20',
          !isActive && 'border-dashed bg-muted/25 opacity-85',
        )}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-start gap-2">
            <Bot className="mt-0.5 size-4 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold leading-snug wrap-break-word text-foreground">
                {node.name}
              </div>
              <div className="mt-0.5 text-xs leading-snug wrap-break-word text-muted-foreground">
                {node.role}
              </div>
            </div>
          </div>

          {node.meta.model ? (
            <Badge variant="secondary" className="shrink-0 px-1.5 py-0 text-[10px] uppercase">
              {node.meta.model}
            </Badge>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {isActive && node.meta.trustLevel !== undefined ? (
              <Badge variant="outline" className="gap-1 px-1.5 py-0 text-[11px]">
                <ShieldCheck className="size-3 text-primary" />
                Lv.{node.meta.trustLevel}
              </Badge>
            ) : null}

            {!isActive ? (
              <span className="text-[11px] text-muted-foreground">Dự bị</span>
            ) : (node.meta.activeTaskCount ?? 0) > 0 ? (
              <Badge variant="default" className="px-1.5 py-0 text-[11px]">
                {node.meta.activeTaskCount} việc
              </Badge>
            ) : (
              <span className="text-[11px] text-muted-foreground">Sẵn sàng</span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {isActive ? (
              <>
                {onSelectRole ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    onClick={() => onSelectRole(node.meta.slug)}
                  >
                    Chi tiết
                  </Button>
                ) : null}
                {onJumpToDesk ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1 px-2.5 text-xs"
                    onClick={() => onJumpToDesk(node.meta.slug, node.meta.seatUid)}
                  >
                    <Compass className="size-3" />
                    Bàn 2D/3D
                  </Button>
                ) : null}
              </>
            ) : onToggleRole ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isBusy}
                className="h-7 gap-1 border-primary/40 px-2.5 text-xs text-primary"
                onClick={() => onToggleRole(node.meta.slug, true)}
              >
                <Plus className="size-3" />
                Bật vai
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3 p-3" data-testid="v2-org-outline-tree">
      {roots.map((root) => (
        <div key={root.id} className="space-y-2.5">
          {renderStaffItem(root, true)}

          {root.reports.length > 0 ? (
            <div className="space-y-2.5 pl-2 sm:pl-4">
              {root.reports.map((child) => {
                if (child.meta.tierType !== 'department') {
                  return renderStaffItem(child);
                }

                const isCollapsed = collapsedDepts.has(child.id);
                const activeMembers = child.reports.filter((m) => m.meta.active !== false).length;
                const standbyMembers = child.reports.length - activeMembers;

                return (
                  <div key={child.id} className="overflow-hidden rounded-xl border bg-muted/15">
                    <button
                      type="button"
                      className="flex w-full items-center justify-between gap-2 bg-secondary/40 px-3 py-2.5 text-start transition-colors hover:bg-secondary/65"
                      onClick={() => toggleDept(child.id)}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        {isCollapsed ? (
                          <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                        ) : (
                          <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
                        )}
                        <FolderKanban className="size-4 shrink-0 text-primary" />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold wrap-break-word text-foreground">
                            {child.name}
                          </div>
                          <div className="text-xs wrap-break-word text-muted-foreground">
                            {child.role}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <Badge variant="secondary" className="px-1.5 py-0 text-[11px]">
                          {activeMembers} bật
                        </Badge>
                        {standbyMembers > 0 ? (
                          <Badge variant="outline" className="px-1.5 py-0 text-[11px]">
                            +{standbyMembers} dự bị
                          </Badge>
                        ) : null}
                      </div>
                    </button>

                    {!isCollapsed && child.reports.length > 0 ? (
                      <div className="grid gap-2 p-2.5 @2xl/main:grid-cols-2">
                        {child.reports.map((member) => renderStaffItem(member))}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

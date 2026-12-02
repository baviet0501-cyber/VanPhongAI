// typescript ~5.9 / src/portal-v2/components/org-chart/OrgChartCanvas.tsx / 5-Branch Single-Tier Executive Command Tree (Zero Truncation)
import { Badge } from '@v2/components/ui/badge.js';
import { Button } from '@v2/components/ui/button.js';
import { Input } from '@v2/components/ui/input.js';
import { Label } from '@v2/components/ui/label.js';
import { Switch } from '@v2/components/ui/switch.js';
import { cn } from '@v2/lib/utils.js';
import {
  Compass,
  Crown,
  Layers,
  Network,
  Plus,
  Search,
  ShieldCheck,
  Star,
} from 'lucide-react';
import { useMemo, useState } from 'react';

import type {
  OfficeTaskItem,
  RosterRoleItem,
  TrustRosterItem,
} from '../../../vn/vnOfficeDrawerHelpers.js';
import {
  buildStructuredOrgTree,
  type DepartmentAccentKey,
  type StructuredRoleMember,
} from './orgChartLayout.js';

export interface OrgChartCanvasProps {
  roster: readonly RosterRoleItem[];
  trustRoster: readonly TrustRosterItem[];
  tasks: readonly OfficeTaskItem[];
  defaultShowStandby?: boolean;
  busySlug?: string | null;
  onJumpToDesk?: (roleSlug: string, seatUid?: string) => void;
  onSelectRole?: (roleSlug: string) => void;
  onToggleRole?: (roleSlug: string, nextActive: boolean) => void;
}

const ACCENT_STYLES: Record<
  DepartmentAccentKey,
  {
    topBar: string;
    headerBg: string;
    dot: string;
    rail: string;
    countBadge: string;
    headBorder: string;
    codePill: string;
  }
> = {
  blue: {
    topBar: 'bg-blue-600',
    headerBg: 'bg-blue-500/7 dark:bg-blue-500/14',
    dot: 'bg-blue-600 ring-blue-500/20',
    rail: 'border-blue-500/35',
    countBadge: 'border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300',
    headBorder: 'border-blue-500/45 bg-blue-500/[0.04]',
    codePill: 'bg-blue-500/12 text-blue-800 dark:text-blue-200',
  },
  rose: {
    topBar: 'bg-rose-600',
    headerBg: 'bg-rose-500/7 dark:bg-rose-500/14',
    dot: 'bg-rose-600 ring-rose-500/20',
    rail: 'border-rose-500/35',
    countBadge: 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',
    headBorder: 'border-rose-500/45 bg-rose-500/[0.04]',
    codePill: 'bg-rose-500/12 text-rose-800 dark:text-rose-200',
  },
  amber: {
    topBar: 'bg-amber-500',
    headerBg: 'bg-amber-500/8 dark:bg-amber-500/14',
    dot: 'bg-amber-500 ring-amber-500/20',
    rail: 'border-amber-500/40',
    countBadge: 'border-amber-500/35 bg-amber-500/12 text-amber-800 dark:text-amber-300',
    headBorder: 'border-amber-500/45 bg-amber-500/[0.04]',
    codePill: 'bg-amber-500/15 text-amber-900 dark:text-amber-200',
  },
  emerald: {
    topBar: 'bg-emerald-600',
    headerBg: 'bg-emerald-500/7 dark:bg-emerald-500/14',
    dot: 'bg-emerald-600 ring-emerald-500/20',
    rail: 'border-emerald-500/35',
    countBadge: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    headBorder: 'border-emerald-500/45 bg-emerald-500/[0.04]',
    codePill: 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-200',
  },
  cyan: {
    topBar: 'bg-cyan-600',
    headerBg: 'bg-cyan-500/7 dark:bg-cyan-500/14',
    dot: 'bg-cyan-600 ring-cyan-500/20',
    rail: 'border-cyan-500/35',
    countBadge: 'border-cyan-500/30 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300',
    headBorder: 'border-cyan-500/45 bg-cyan-500/[0.04]',
    codePill: 'bg-cyan-500/12 text-cyan-800 dark:text-cyan-200',
  },
  violet: {
    topBar: 'bg-violet-600',
    headerBg: 'bg-violet-500/7 dark:bg-violet-500/14',
    dot: 'bg-violet-600 ring-violet-500/20',
    rail: 'border-violet-500/35',
    countBadge: 'border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300',
    headBorder: 'border-violet-500/45 bg-violet-500/[0.04]',
    codePill: 'bg-violet-500/12 text-violet-800 dark:text-violet-200',
  },
};

function modelBadgeClass(model: string): string {
  const m = model.toLowerCase();
  if (m.includes('opus')) {
    return 'border-indigo-500/35 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300';
  }
  if (m.includes('sonnet')) {
    return 'border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300';
  }
  return 'border-border bg-muted/80 text-muted-foreground';
}

function RoleTreeNodeCard({
  member,
  isLast,
  railClass,
  headBorderClass,
  codePillClass,
  busy,
  onJumpToDesk,
  onSelectRole,
  onToggleRole,
}: {
  member: StructuredRoleMember;
  isLast: boolean;
  railClass: string;
  headBorderClass: string;
  codePillClass: string;
  busy: boolean;
  onJumpToDesk?: (roleSlug: string, seatUid?: string) => void;
  onSelectRole?: (roleSlug: string) => void;
  onToggleRole?: (roleSlug: string, nextActive: boolean) => void;
}) {
  return (
    <div className="relative flex items-stretch pl-3.5">
      {/* Vertical Tree Spine + Curved Horizontal Elbow (├─ / └─) */}
      <div
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute left-1 top-0 w-2.5 border-l-2',
          railClass,
          isLast ? 'h-5 rounded-bl-md border-b-2' : 'bottom-0',
        )}
      />
      {!isLast ? (
        <div
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute left-1 top-5 h-0 w-2.5 border-b-2',
            railClass,
          )}
        />
      ) : null}

      <div
        className={cn(
          'my-1 flex w-full min-w-0 flex-col gap-1.5 rounded-xl border bg-card p-2 transition-all',
          member.active
            ? 'shadow-2xs hover:border-primary/45 hover:shadow-sm'
            : 'border-dashed bg-muted/25 opacity-75 hover:opacity-100',
          member.active && member.isDepartmentHead && headBorderClass,
        )}
      >
        {/* Row 1: Code + Full Vietnamese Role Title (Zero Truncation) */}
        <div className="flex items-start gap-1.5">
          {member.code ? (
            <span
              className={cn(
                'mt-0.5 inline-flex h-4.5 shrink-0 items-center rounded px-1.5 font-mono text-[10px] font-bold',
                member.active ? codePillClass : 'bg-muted text-muted-foreground',
              )}
            >
              {member.code}
            </span>
          ) : null}

          {onSelectRole ? (
            <button
              type="button"
              onClick={() => onSelectRole(member.slug)}
              className="text-left text-[13px] font-semibold leading-snug text-foreground hover:text-primary"
            >
              {member.title}
            </button>
          ) : (
            <span className="text-[13px] font-semibold leading-snug text-foreground">
              {member.title}
            </span>
          )}
        </div>

        {/* Row 2: Role Tier + Model Pill + Trust Level */}
        <div className="flex flex-wrap items-center gap-1 text-[10px]">
          {member.isDepartmentHead ? (
            <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/12 px-1.5 py-0.5 font-semibold text-amber-800 dark:text-amber-300">
              <Star className="size-2.5 fill-amber-400 text-amber-500" />
              Trưởng khối
            </span>
          ) : null}

          <span
            className={cn(
              'inline-flex items-center rounded border px-1.5 py-0 font-mono text-[10px] font-semibold uppercase',
              modelBadgeClass(member.model),
            )}
          >
            {member.model}
          </span>

          {member.active ? (
            <span className="inline-flex items-center gap-0.5 rounded border border-border/80 bg-muted/40 px-1.5 py-0 font-medium text-foreground">
              <ShieldCheck className="size-2.5 text-primary" />
              Lv.{member.trustLevel}
            </span>
          ) : null}
        </div>

        {/* Row 3: Live Status + Desk / Enable Action */}
        <div className="flex items-center justify-between gap-1 border-t border-border/50 pt-1.5">
          {member.active ? (
            member.activeTaskCount > 0 ? (
              <Badge variant="default" className="h-5 shrink-0 whitespace-nowrap px-1.5 text-[10px]">
                {member.activeTaskCount} việc
              </Badge>
            ) : (
              <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                <span className="size-1.5 rounded-full bg-emerald-500" />
                Sẵn sàng
              </span>
            )
          ) : (
            <span className="shrink-0 whitespace-nowrap text-[10px] text-muted-foreground">
              Dự bị
            </span>
          )}

          {member.active ? (
            onJumpToDesk ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                title="Xem bàn làm việc 2D/3D"
                className="h-6 shrink-0 gap-1 px-1.5 text-[10px]"
                onClick={() => onJumpToDesk(member.slug, member.seatUid)}
              >
                <Compass className="size-3 text-primary" />
                2D/3D
              </Button>
            ) : null
          ) : onToggleRole ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              className="h-6 shrink-0 gap-0.5 border-primary/40 px-1.5 text-[10px] text-primary hover:bg-primary/10"
              onClick={() => onToggleRole(member.slug, true)}
            >
              <Plus className="size-3" />
              Bật vai
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function OrgChartCanvas({
  roster,
  trustRoster,
  tasks,
  defaultShowStandby = false,
  busySlug = null,
  onJumpToDesk,
  onSelectRole,
  onToggleRole,
}: OrgChartCanvasProps) {
  const [showStandby, setShowStandby] = useState(defaultShowStandby);
  const [searchQuery, setSearchQuery] = useState('');

  const tree = useMemo(
    () => buildStructuredOrgTree(roster, trustRoster, tasks),
    [roster, trustRoster, tasks],
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const visibleDepartments = useMemo(() => {
    return tree.departments.map((dept) => {
      const filtered = dept.members.filter((m) => {
        if (!showStandby && !m.active && !normalizedQuery) return false;
        if (!normalizedQuery) return true;
        return (
          m.rawDisplayName.toLowerCase().includes(normalizedQuery) ||
          m.slug.toLowerCase().includes(normalizedQuery) ||
          dept.name.toLowerCase().includes(normalizedQuery)
        );
      });
      return { ...dept, visibleMembers: filtered };
    });
  }, [tree.departments, showStandby, normalizedQuery]);

  if (!tree.ceo && roster.length === 0) {
    return (
      <div className="flex min-h-80 flex-col items-center justify-center rounded-xl border border-dashed bg-card p-8 text-center">
        <Network className="mb-2 size-8 text-muted-foreground" />
        <p className="text-sm font-medium">Chưa có nhân sự AI nào được kích hoạt</p>
      </div>
    );
  }

  const totalDepts = visibleDepartments.length;

  return (
    <div className="space-y-3" data-testid="v2-org-chart-canvas">
      {/* Control & Legend Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card px-3.5 py-2 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Badge variant="default" className="gap-1">
            <Layers className="size-3" />
            {tree.totalActiveCount} vai đang trực
          </Badge>
          {tree.totalStandbyCount > 0 ? (
            <Badge variant="secondary">{tree.totalStandbyCount} vai dự bị</Badge>
          ) : null}
          <span className="hidden text-muted-foreground 2xl:inline">
            · 1 Ban Điều Hành → 5 Khối Chuyên Môn
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-52">
            <Search className="pointer-events-none absolute top-2 left-2.5 size-3.5 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm vai hoặc phòng..."
              className="h-7 pl-8 text-xs"
            />
          </div>

          {tree.totalStandbyCount > 0 ? (
            <div className="flex items-center gap-2">
              <Switch
                id="org-show-standby"
                checked={showStandby}
                onCheckedChange={setShowStandby}
              />
              <Label htmlFor="org-show-standby" className="cursor-pointer text-xs font-medium">
                Hiện cả vai dự bị ({tree.totalStandbyCount})
              </Label>
            </div>
          ) : null}
        </div>
      </div>

      {/* Tree Canvas Container */}
      <div className="rounded-2xl border bg-muted/20 p-3.5">
        {/* LEVEL 1: Executive Root Node (CEO / Ban Điều Hành) */}
        {tree.ceo ? (
          <div className="flex flex-col items-center">
            <div className="flex w-full max-w-3xl flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-amber-500/50 bg-card px-4 py-2.5 shadow-xs xl:flex-nowrap">
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/12 px-2 py-0.5 text-[10px] font-bold tracking-wide text-amber-800 dark:text-amber-300">
                    <Crown className="size-3 text-amber-500" />
                    BAN ĐIỀU HÀNH
                  </span>
                  <Badge
                    variant="outline"
                    className={cn(
                      'px-1.5 py-0 font-mono text-[10px] font-bold uppercase',
                      modelBadgeClass(tree.ceo.model),
                    )}
                  >
                    {tree.ceo.model}
                  </Badge>
                  <Badge variant="outline" className="gap-1 px-1.5 py-0 text-[10px]">
                    <ShieldCheck className="size-3 text-amber-600" />
                    Lv.{tree.ceo.trustLevel}
                  </Badge>
                </div>

                <div className="flex items-center gap-2 pt-0.5">
                  {tree.ceo.code ? (
                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-xs font-bold text-amber-900 dark:text-amber-200">
                      {tree.ceo.code}
                    </span>
                  ) : null}
                  <h3 className="text-[15px] font-bold text-foreground">{tree.ceo.title}</h3>
                </div>
                <p className="text-xs text-muted-foreground">
                  Điều phối mục tiêu 6 dòng, phân việc liên phòng &amp; gác cổng Làn Đỏ
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {tree.ceo.activeTaskCount > 0 ? (
                  <Badge>{tree.ceo.activeTaskCount} việc điều phối</Badge>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    <span className="size-2 rounded-full bg-emerald-500" />
                    Đang trực chỉ huy
                  </span>
                )}

                {onJumpToDesk ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 gap-1.5 text-xs"
                    onClick={() => onJumpToDesk(tree.ceo!.slug, tree.ceo!.seatUid)}
                  >
                    <Compass className="size-3.5 text-primary" />
                    Bàn CEO 2D/3D
                  </Button>
                ) : null}
              </div>
            </div>

            {/* Vertical Trunk from CEO down to the 5-Column Horizontal Bus */}
            <div className="hidden flex-col items-center xl:flex" aria-hidden="true">
              <div className="h-3.5 w-0.5 bg-slate-300 dark:bg-slate-600" />
              <div className="size-2.5 rounded-full bg-primary ring-4 ring-primary/15" />
              <div className="h-2.5 w-0.5 bg-slate-300 dark:bg-slate-600" />
            </div>
          </div>
        ) : null}

        {/* LEVEL 2 & 3: All 5 Operational Departments Side-by-Side on Desktop */}
        <div className="mt-3 grid gap-2.5 md:grid-cols-2 xl:mt-0 xl:grid-cols-5">
          {visibleDepartments.map((dept, colIdx) => {
            const style = ACCENT_STYLES[dept.accent];
            const isFirstCol = colIdx === 0;
            const isLastCol = colIdx === totalDepts - 1;

            return (
              <div key={dept.name} className="flex flex-col">
                {/* Exact Per-Column T-Junction Connector to CEO Bus (Desktop 5-col) */}
                {totalDepts > 1 ? (
                  <div aria-hidden="true" className="relative hidden h-4 xl:block">
                    <div
                      className={cn(
                        'absolute top-0 h-0.5 bg-slate-300 dark:bg-slate-600',
                        isFirstCol
                          ? 'left-1/2 -right-[6px]'
                          : isLastCol
                            ? '-left-[6px] right-1/2'
                            : '-left-[6px] -right-[6px]',
                      )}
                    />
                    <div className="mx-auto h-full w-0.5 bg-slate-300 dark:bg-slate-600" />
                  </div>
                ) : null}

                <div className="flex flex-1 flex-col overflow-hidden rounded-xl border bg-card shadow-2xs">
                  {/* Color-coded Top Accent Bar */}
                  <div className={cn('h-1.5 w-full', style.topBar)} />

                  {/* Department Header */}
                  <div
                    className={cn(
                      'flex flex-col gap-1 border-b px-3 py-2.5',
                      style.headerBg,
                    )}
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className={cn('size-2 shrink-0 rounded-full ring-3', style.dot)}
                      />
                      <h4 className="text-[13px] font-bold leading-tight text-foreground">
                        {dept.name}
                      </h4>
                    </div>

                    <div className="flex items-center justify-between gap-1 pl-3.5">
                      <Badge
                        variant="outline"
                        className={cn('px-1.5 py-0 text-[10px] font-semibold', style.countBadge)}
                      >
                        {dept.activeCount} bật
                        {dept.standbyCount > 0 ? ` · ${dept.standbyCount} dự bị` : ''}
                      </Badge>
                    </div>
                  </div>

                  {/* Department Tree Members */}
                  <div className="flex-1 px-1.5 py-2">
                    {dept.visibleMembers.length === 0 ? (
                      <div className="flex flex-col items-center justify-center rounded-lg border border-dashed bg-muted/20 px-2.5 py-4 text-center">
                        <p className="text-[11px] leading-relaxed text-muted-foreground">
                          {dept.standbyCount > 0
                            ? `${dept.standbyCount} vai module đang ở chế độ dự bị.`
                            : 'Chưa gắn vai AI nào.'}
                        </p>
                        {dept.standbyCount > 0 && !showStandby ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="mt-1 h-6 px-2 text-[11px] font-semibold text-primary"
                            onClick={() => setShowStandby(true)}
                          >
                            + Hiện {dept.standbyCount} vai dự bị
                          </Button>
                        ) : null}
                      </div>
                    ) : (
                      <div>
                        {dept.visibleMembers.map((member, idx) => (
                          <RoleTreeNodeCard
                            key={member.slug}
                            member={member}
                            isLast={idx === dept.visibleMembers.length - 1}
                            railClass={style.rail}
                            headBorderClass={style.headBorder}
                            codePillClass={style.codePill}
                            busy={busySlug === member.slug}
                            onJumpToDesk={onJumpToDesk}
                            onSelectRole={onSelectRole}
                            onToggleRole={onToggleRole}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

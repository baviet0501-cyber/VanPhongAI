// typescript ~5.9 / src/portal-v2/features/workforce/WorkforcePage.tsx / AI Workforce CRM (Paperclip OrgChart + shadcn-admin Users/Apps)
import type { ColumnDef } from '@tanstack/react-table';
import { extractSeatUid, postJson } from '@v2/api/portalApi.js';
import { EnterpriseDataTable } from '@v2/components/data-table/EnterpriseDataTable.js';
import { OrgChartCanvas } from '@v2/components/org-chart/OrgChartCanvas.js';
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
import { Switch } from '@v2/components/ui/switch.js';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@v2/components/ui/tabs.js';
import type { PortalV2Context } from '@v2/PortalV2App.js';
import {
  ArrowUpCircle,
  Bot,
  Compass,
  Flame,
  Network,
  Puzzle,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useMemo, useState } from 'react';

import { CANONICAL_SIX_DEPARTMENTS } from '../../../crm/crmTypes.js';
import type { RosterRoleItem, TrustRosterItem } from '../../../vn/vnOfficeDrawerHelpers.js';

interface StaffTableRow {
  slug: string;
  displayName: string;
  departmentName: string;
  tier: string;
  model: string;
  active: boolean;
  trustLevel: number;
  trustLabel: string;
  passStreak: number;
  seatUid?: string;
}

export function WorkforcePage({ ctx }: { ctx: PortalV2Context }) {
  const [busySlug, setBusySlug] = useState<string | null>(null);
  const [skillFilter, setSkillFilter] = useState('');

  const trustMap = useMemo(() => {
    const map = new Map<string, TrustRosterItem>();
    for (const item of ctx.v4State?.trust_roster ?? []) {
      map.set(item.agent_slug.toLowerCase(), item);
    }
    return map;
  }, [ctx.v4State?.trust_roster]);

  const tableRows: StaffTableRow[] = useMemo(() => {
    return ctx.fullRoster.map((r: RosterRoleItem) => {
      const tr = trustMap.get(r.slug.toLowerCase());
      return {
        slug: r.slug,
        displayName: r.display_name,
        departmentName: r.department_name || 'Chuyên môn',
        tier: r.tier || 'core',
        model: (r.model || 'sonnet').toLowerCase(),
        active: r.active !== false,
        trustLevel: tr?.trust_level ?? 1,
        trustLabel: tr?.trust_label ?? 'Lv.1 · Giám sát',
        passStreak: tr?.consecutive_pass_streak ?? 0,
        seatUid: extractSeatUid(r.visual_profile),
      };
    });
  }, [ctx.fullRoster, trustMap]);

  const handleToggleModuleRole = async (role: RosterRoleItem, nextActive: boolean) => {
    setBusySlug(role.slug);
    try {
      const endpoint = nextActive ? '/api/v4/roster/enable' : '/api/v4/roster/disable';
      await postJson(endpoint, { slug: role.slug });
      await ctx.onRefresh();
    } finally {
      setBusySlug(null);
    }
  };

  const handlePromoteTrust = async (slug: string, currentLevel: number) => {
    setBusySlug(slug);
    try {
      await postJson('/api/v4/trust/promote', {
        agent_slug: slug,
        target_level: Math.min(5, currentLevel + 1),
      });
      await ctx.onRefresh();
    } finally {
      setBusySlug(null);
    }
  };

  const handleTriggerIncident = async (slug: string) => {
    setBusySlug(slug);
    try {
      await postJson('/api/v4/trust/incident', {
        agent_slug: slug,
        reason: 'Hạ bậc kiểm tra từ trang Quản trị Nhân sự AI v2',
      });
      await ctx.onRefresh();
    } finally {
      setBusySlug(null);
    }
  };

  const columns: ColumnDef<StaffTableRow>[] = [
    {
      accessorKey: 'displayName',
      header: 'Nhân sự AI',
      cell: ({ row }) => (
        <div className="flex items-center gap-2">
          <Bot className="size-4 shrink-0 text-primary" />
          <div>
            <div className="font-medium text-foreground">{row.original.displayName}</div>
            <div className="font-mono text-[11px] text-muted-foreground">{row.original.slug}</div>
          </div>
        </div>
      ),
    },
    {
      accessorKey: 'departmentName',
      header: 'Phòng ban',
      filterFn: (row, id, val: string[]) => val.includes(String(row.getValue(id))),
      cell: ({ row }) => <Badge variant="outline">{row.original.departmentName}</Badge>,
    },
    {
      accessorKey: 'tier',
      header: 'Phân nhóm',
      filterFn: (row, id, val: string[]) => val.includes(String(row.getValue(id))),
      cell: ({ row }) => (
        <Badge variant={row.original.tier === 'core' ? 'default' : 'secondary'}>
          {row.original.tier === 'core' ? 'Lõi 6 vai' : 'Module mở rộng'}
        </Badge>
      ),
    },
    {
      accessorKey: 'model',
      header: 'Model AI',
      filterFn: (row, id, val: string[]) => val.includes(String(row.getValue(id))),
      cell: ({ row }) => (
        <span className="rounded bg-muted px-2 py-0.5 font-mono text-xs uppercase">
          {row.original.model}
        </span>
      ),
    },
    {
      accessorKey: 'trustLevel',
      header: 'Thang Tin Cậy (Lv.1–5)',
      cell: ({ row }) => (
        <div className="flex items-center gap-1.5">
          <Badge variant="outline" className="gap-1">
            <ShieldCheck className="size-3 text-primary" />
            Lv.{row.original.trustLevel}
          </Badge>
          <span className="text-xs text-muted-foreground">
            Chuỗi đạt: {row.original.passStreak}/10
          </span>
        </div>
      ),
    },
    {
      id: 'actions',
      header: 'Điều hành & Bàn 2D/3D',
      cell: ({ row }) => {
        const r = row.original;
        const disabled = busySlug === r.slug;
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            {r.trustLevel < 5 ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 gap-1 px-2 text-xs"
                disabled={disabled}
                onClick={() => void handlePromoteTrust(r.slug, r.trustLevel)}
              >
                <ArrowUpCircle className="size-3" />
                Lên Lv.{r.trustLevel + 1}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 gap-1 px-2 text-xs text-destructive"
              disabled={disabled}
              onClick={() => void handleTriggerIncident(r.slug)}
              title="Kích hoạt cầu chì hạ về Lv.1"
            >
              <Flame className="size-3" />
              Hạ Lv.1
            </Button>
            {r.active ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="h-7 gap-1 px-2 text-xs"
                onClick={() => ctx.onJumpToAgentDesk(r.slug, r.seatUid)}
              >
                <Compass className="size-3" />
                Bàn 2D/3D
              </Button>
            ) : null}
          </div>
        );
      },
    },
  ];

  const moduleRoles = ctx.fullRoster.filter((r) => r.tier === 'module');
  const filteredSkills = ctx.skillsCatalog.filter((s) => {
    const q = skillFilter.trim().toLowerCase();
    if (!q) return true;
    return (
      s.slug.toLowerCase().includes(q) ||
      s.name.toLowerCase().includes(q) ||
      s.description.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4" data-testid="v2-workforce-page">
      <Tabs defaultValue="org_chart" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <TabsList>
            <TabsTrigger value="org_chart" className="gap-1.5 text-xs">
              <Network className="size-3.5" />
              Sơ đồ Cây Tổ chức AI
            </TabsTrigger>
            <TabsTrigger value="roster_table" className="gap-1.5 text-xs">
              <Users className="size-3.5" />
              Danh bạ & Thang Tin cậy ({tableRows.length})
            </TabsTrigger>
            <TabsTrigger value="modules_skills" className="gap-1.5 text-xs">
              <Puzzle className="size-3.5" />
              Kho Module & Kỹ năng SKILL.md ({ctx.skillsCatalog.length})
            </TabsTrigger>
          </TabsList>

          <Badge variant="outline" className="hidden text-xs 2xl:inline-flex">
            Chế độ Quản trị Nhân sự AI · Không chấm công người thật
          </Badge>
        </div>

        <TabsContent value="org_chart">
          <OrgChartCanvas
            roster={ctx.fullRoster}
            trustRoster={ctx.v4State?.trust_roster ?? []}
            tasks={ctx.v4State?.tasks ?? []}
            busySlug={busySlug}
            onJumpToDesk={ctx.onJumpToAgentDesk}
            onToggleRole={(slug, nextActive) => {
              const found = ctx.fullRoster.find((r) => r.slug === slug);
              if (found) void handleToggleModuleRole(found, nextActive);
            }}
          />
        </TabsContent>

        <TabsContent value="roster_table">
          <EnterpriseDataTable
            data={tableRows}
            columns={columns}
            searchPlaceholder="Tìm theo tên hoặc mã vai AI..."
            renderCompactRow={(r) => {
              const disabled = busySlug === r.slug;
              return (
                <div className="space-y-2.5" data-testid={`staff-compact-row-${r.slug}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-start gap-2">
                      <Bot className="mt-0.5 size-4 shrink-0 text-primary" />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold leading-snug text-foreground break-words">
                          {r.displayName}
                        </div>
                        <div className="mt-0.5 text-xs text-muted-foreground">
                          {r.departmentName} · <span className="font-mono">{r.slug}</span>
                        </div>
                      </div>
                    </div>
                    <Badge variant={r.tier === 'core' ? 'default' : 'secondary'} className="shrink-0 text-[10px]">
                      {r.tier === 'core' ? 'Lõi' : 'Module'}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] uppercase">
                        {r.model}
                      </span>
                      <Badge variant="outline" className="gap-1 text-[11px]">
                        <ShieldCheck className="size-3 text-primary" />
                        Lv.{r.trustLevel} ({r.passStreak}/10)
                      </Badge>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {r.trustLevel < 5 ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 gap-1 px-2 text-xs"
                          disabled={disabled}
                          onClick={() => void handlePromoteTrust(r.slug, r.trustLevel)}
                        >
                          <ArrowUpCircle className="size-3" />
                          Lên Lv.{r.trustLevel + 1}
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-8 px-2 text-xs text-destructive"
                        disabled={disabled}
                        onClick={() => void handleTriggerIncident(r.slug)}
                      >
                        <Flame className="size-3" />
                        Hạ
                      </Button>
                      {r.active ? (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          className="h-8 gap-1 px-2.5 text-xs"
                          onClick={() => ctx.onJumpToAgentDesk(r.slug, r.seatUid)}
                        >
                          <Compass className="size-3" />
                          Bàn 2D/3D
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            }}
            facets={[
              {
                columnId: 'departmentName',
                title: 'Phòng ban',
                options: CANONICAL_SIX_DEPARTMENTS.map((d) => ({ label: d, value: d })),
              },
              {
                columnId: 'tier',
                title: 'Phân nhóm',
                options: [
                  { label: 'Lõi 6 vai', value: 'core' },
                  { label: 'Module mở rộng', value: 'module' },
                ],
              },
              {
                columnId: 'model',
                title: 'Model',
                options: [
                  { label: 'Opus', value: 'opus' },
                  { label: 'Sonnet', value: 'sonnet' },
                  { label: 'Haiku', value: 'haiku' },
                ],
              },
            ]}
          />
        </TabsContent>

        <TabsContent value="modules_skills" className="space-y-5">
          <Card className="py-4">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold">
                Bật / Tắt Chuyên Viên Mở Rộng (#7..#16+ · Đồng bộ ghế ngồi 2D/3D tức thì)
              </CardTitle>
              <CardDescription className="text-xs">
                6 vai lõi luôn bật cố định; bật thêm các vai chuyên biệt khi doanh nghiệp mở kênh
                mới.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {moduleRoles.map((mod) => {
                const isOn = mod.active !== false;
                return (
                  <div
                    key={mod.slug}
                    className="flex items-start justify-between gap-3 rounded-xl border bg-muted/20 p-3.5"
                  >
                    <div className="space-y-1">
                      <div className="text-sm font-semibold">{mod.display_name}</div>
                      <div className="text-xs text-muted-foreground">{mod.department_name}</div>
                      <Badge variant="outline" className="font-mono text-[10px] uppercase">
                        {mod.model || 'sonnet'}
                      </Badge>
                    </div>
                    <Switch
                      checked={isOn}
                      disabled={busySlug === mod.slug}
                      onCheckedChange={(checked) => void handleToggleModuleRole(mod, checked)}
                      aria-label={`Bật tắt ${mod.display_name}`}
                    />
                  </div>
                );
              })}
            </CardContent>
          </Card>

          <Card className="py-4">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
              <div>
                <CardTitle className="text-sm font-semibold">
                  Thư viện Kỹ năng Nghiệp vụ (.claude/skills/*/SKILL.md)
                </CardTitle>
                <CardDescription className="text-xs">
                  Các kỹ năng đã tùy biến riêng cho doanh nghiệp được tự động đưa vào gói Sao lưu
                  Backup Hub.
                </CardDescription>
              </div>
              <div className="relative w-64">
                <Search className="pointer-events-none absolute top-2.5 left-2.5 size-3.5 text-muted-foreground" />
                <Input
                  value={skillFilter}
                  onChange={(e) => setSkillFilter(e.target.value)}
                  placeholder="Lọc tên hoặc mô tả skill..."
                  className="h-8 pl-8 text-xs"
                />
              </div>
            </CardHeader>
            <CardContent className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {filteredSkills.slice(0, 24).map((skill) => (
                <div key={skill.slug} className="rounded-lg border bg-card p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-primary">{skill.slug}</span>
                    {skill.customized ? (
                      <Badge variant="default" className="text-[10px]">
                        Đã tùy biến
                      </Badge>
                    ) : (
                      <Badge variant="secondary" className="text-[10px]">
                        Khuôn gốc
                      </Badge>
                    )}
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-muted-foreground">{skill.description}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

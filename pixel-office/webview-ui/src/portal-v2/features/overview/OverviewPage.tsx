// typescript ~5.9 / src/portal-v2/features/overview/OverviewPage.tsx / Executive Overview (shadcn-admin + Recharts)
import { formatRoiPct, formatVnd, normalizeNfc, postJson } from '@v2/api/portalApi.js';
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
import type { PortalV2Context } from '@v2/PortalV2App.js';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Database,
  Send,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { CANONICAL_SIX_DEPARTMENTS } from '../../../crm/crmTypes.js';

export function OverviewPage({ ctx }: { ctx: PortalV2Context }) {
  const [quickCmd, setQuickCmd] = useState('');
  const [sendingCmd, setSendingCmd] = useState(false);

  const activeRoles = useMemo(
    () => ctx.fullRoster.filter((r) => r.active !== false),
    [ctx.fullRoster],
  );
  const tasks = useMemo(() => ctx.v4State?.tasks ?? [], [ctx.v4State?.tasks]);
  const openTasks = tasks.filter((t) => t.status !== 'done');
  const doneTasks = tasks.filter((t) => t.status === 'done');
  const pendingDecisions = ctx.v4State?.pending_decisions_count ?? 0;
  const pendingQuestions = ctx.pendingQuestions.length;
  const attentionTotal = pendingDecisions + pendingQuestions;

  const roi = ctx.v4State?.finance_roi;
  const totalRevenue = roi?.net_revenue_vnd ?? 0;
  const totalCost = roi?.total_cost_vnd ?? 0;
  const roiPct = roi?.monthly_roi_pct ?? 0;

  const deptChartData = useMemo(() => {
    return CANONICAL_SIX_DEPARTMENTS.map((dept) => {
      const staffInDept = activeRoles.filter((r) => r.department_name === dept);
      const slugs = new Set(staffInDept.map((r) => r.slug.toLowerCase()));
      const taskCount = tasks.filter((t) =>
        slugs.has((t.assignee_slug ?? '').toLowerCase()),
      ).length;
      const shortName = dept.replace('Chiến lược & Nội dung', 'Chiến lược').replace('Quảng cáo & Số liệu', 'Ads & Số');
      return {
        name: shortName,
        nhanSuAi: staffInDept.length,
        phieuViec: taskCount,
      };
    });
  }, [activeRoles, tasks]);

  const handoffs = ctx.overview?.handoffs ?? [];
  const assets = ctx.overview?.rendered_assets ?? [];
  const reportText = ctx.v4State?.daily_21h_report?.formatted_text ?? '';
  const reportLines: string[] = reportText
    ? reportText.split('\n').filter((l) => l.trim().length > 0)
    : [];

  const handleSendQuickCommand = async () => {
    const clean = normalizeNfc(quickCmd.trim());
    if (!clean) return;
    setSendingCmd(true);
    try {
      const res = await postJson<{ ok?: boolean; ceo_command?: string }>(
        '/api/v4/commands/quick',
        { command_text: clean },
      );
      const cmd = res.data.ceo_command || `＠[CEO] Chỉ đạo mới từ trang Quản trị: ${clean}`;
      ctx.onNotifyCeoCommand(cmd, 'Đã ghi nhận chỉ đạo nhanh & đẩy qua Claude Channel');
      setQuickCmd('');
      await ctx.onRefresh();
    } finally {
      setSendingCmd(false);
    }
  };

  return (
    <div className="space-y-5" data-testid="v2-overview-page">
      {/* 4 Executive KPI Cards (@container/main responsive 2x2 <-> 4-col) */}
      <div className="grid grid-cols-2 gap-3 @3xl/main:grid-cols-4 @3xl/main:gap-4">
        <Card className="py-3.5 @xl/main:py-4">
          <CardHeader className="flex flex-row items-center justify-between px-4 pb-1 @xl/main:px-6">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Đội hình Nhân sự AI Active
            </CardTitle>
            <Bot className="size-4 shrink-0 text-primary" />
          </CardHeader>
          <CardContent className="px-4 @xl/main:px-6">
            <div className="text-lg font-bold @xl/main:text-2xl">{activeRoles.length} vai</div>
            <p className="mt-1 text-xs text-muted-foreground">
              6 phòng ban chuẩn · {ctx.skillsCatalog.length} kỹ năng SKILL.md
            </p>
          </CardContent>
        </Card>

        <Card className="py-3.5 @xl/main:py-4">
          <CardHeader className="flex flex-row items-center justify-between px-4 pb-1 @xl/main:px-6">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Tiến độ Bảng việc AI
            </CardTitle>
            <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
          </CardHeader>
          <CardContent className="px-4 @xl/main:px-6">
            <div className="text-lg font-bold @xl/main:text-2xl">
              {openTasks.length} đang chạy / {doneTasks.length} xong
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Chấm chéo ngược 5×2=10 trước khi trình chủ
            </p>
          </CardContent>
        </Card>

        <Card className="py-3.5 @xl/main:py-4">
          <CardHeader className="flex flex-row items-center justify-between px-4 pb-1 @xl/main:px-6">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Việc Cần Chủ Quyết Định Ngay
            </CardTitle>
            <ShieldAlert className="size-4 shrink-0 text-destructive" />
          </CardHeader>
          <CardContent className="px-4 @xl/main:px-6">
            <div className="text-lg font-bold @xl/main:text-2xl">{attentionTotal} mục</div>
            <p className="mt-1 text-xs text-muted-foreground">
              {pendingQuestions} câu hỏi Cowork · {pendingDecisions} tờ trình Làn Đỏ
            </p>
          </CardContent>
        </Card>

        <Card className="py-3.5 @xl/main:py-4">
          <CardHeader className="flex flex-row items-center justify-between px-4 pb-1 @xl/main:px-6">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Doanh thu SePay & Hiệu suất ROI
            </CardTitle>
            <TrendingUp className="size-4 shrink-0 text-emerald-600" />
          </CardHeader>
          <CardContent className="px-4 @xl/main:px-6">
            <div className="text-lg font-bold @xl/main:text-2xl">{formatVnd(totalRevenue)}</div>
            <p className="mt-1 text-xs text-muted-foreground">
              Chi phí: {formatVnd(totalCost)} · ROI tháng: {formatRoiPct(roiPct)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Quick CEO Directive Bar */}
      <Card className="py-4">
        <CardContent className="flex flex-wrap items-center gap-2.5">
          <Badge variant="default" className="shrink-0">
            Lệnh Nhanh CEO
          </Badge>
          <Input
            value={quickCmd}
            onChange={(e) => setQuickCmd(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleSendQuickCommand();
            }}
            placeholder="Giao chỉ đạo nóng cho Ban Điều Hành trên Claude Cowork (VD: Dồn lực 3 bài mở bán cuối tuần)..."
            className="h-9 min-w-64 flex-1 text-sm"
          />
          <Button
            type="button"
            size="sm"
            disabled={sendingCmd || !quickCmd.trim()}
            onClick={() => void handleSendQuickCommand()}
            className="gap-1.5"
          >
            <Send className="size-3.5" />
            Phát lệnh
          </Button>
        </CardContent>
      </Card>

      {/* Main Analytics + Blackboard Grid */}
      <div className="grid gap-4 @4xl/main:grid-cols-7">
        <Card className="py-4 @4xl/main:col-span-4">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">
              Phân bổ Nhân sự AI & Khối lượng Phiếu việc theo 6 Phòng ban
            </CardTitle>
            <CardDescription className="text-xs">
              Dữ liệu thời gian thực từ SQLite office_brain.db (0% chấm công người thật)
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-60 w-full">
              <ResponsiveContainer
                width="100%"
                height="100%"
                initialDimension={{ width: 520, height: 230 }}
              >
                <BarChart data={deptChartData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} opacity={0.25} />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={28} />
                  <Tooltip />
                  <Bar
                    dataKey="nhanSuAi"
                    name="Nhân sự AI"
                    fill="var(--chart-1)"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="phieuViec"
                    name="Phiếu việc"
                    fill="var(--chart-2)"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card className="py-4 @4xl/main:col-span-3">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <div>
              <CardTitle className="text-sm font-semibold">
                Sổ Bàn Giao Liên Phòng Ban (STATE.md)
              </CardTitle>
              <CardDescription className="text-xs">
                {ctx.overview?.stats?.active_memories ?? 0} ký ức VERIFIED đang hoạt động
              </CardDescription>
            </div>
            <Database className="size-4 text-muted-foreground" />
          </CardHeader>
          <CardContent className="space-y-2.5">
            {handoffs.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                Chưa có bản ghi bàn giao nào.
              </p>
            ) : (
              handoffs.slice(0, 4).map((h) => (
                <div key={h.department} className="rounded-lg border bg-muted/25 p-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="outline" className="text-[10px] uppercase">
                      {h.department}
                    </Badge>
                    <span className="text-[11px] text-muted-foreground">
                      {h.updated_at?.slice(0, 10)}
                    </span>
                  </div>
                  <p className="mt-1 font-medium text-foreground">{h.working_on}</p>
                  <p className="mt-0.5 text-muted-foreground">Bước tiếp: {h.next_steps}</p>
                </div>
              ))
            )}

            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-full justify-between text-xs"
              onClick={() => ctx.onNavigateSection('departments')}
            >
              <span>Xem toàn bộ sơ đồ 6 phòng ban</span>
              <ArrowRight className="size-3.5" />
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* 21:00 Executive Digest & Campaign Assets */}
      {(reportLines.length > 0 || assets.length > 0) && (
        <div className="grid gap-4 @3xl/main:grid-cols-2">
          <Card className="py-4">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold">Bản tin Điều hành 21:00</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5 text-xs text-muted-foreground">
              {reportLines.length === 0 ? (
                <p>Hệ thống đang vận hành bình thường.</p>
              ) : (
                reportLines.map((line, idx) => (
                  <div key={idx} className="rounded-md border bg-muted/20 px-3 py-2 text-foreground">
                    {line}
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card className="py-4">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold">
                Ấn phẩm Chiến dịch đã kết xuất ({assets.length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              {assets.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Khi vai Thiết Kế & Sản Xuất kết xuất banner/video vào thư mục campaigns/, ảnh xem
                  trước hiển thị trực tiếp tại đây.
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {assets.slice(0, 6).map((a) => (
                    <a
                      key={a.campaign_path}
                      href={a.url}
                      target="_blank"
                      rel="noreferrer"
                      className="group overflow-hidden rounded-lg border bg-muted/30 p-1.5 text-xs hover:border-primary"
                    >
                      <div className="truncate font-medium group-hover:text-primary">{a.name}</div>
                    </a>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

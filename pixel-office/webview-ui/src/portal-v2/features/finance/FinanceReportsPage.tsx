// typescript ~5.9 / src/portal-v2/features/finance/FinanceReportsPage.tsx / SePay 22:00 + AI ROI + Model Router + Safety Audit
import {
  fetchSafetyAuditApi,
  formatRoiPct,
  formatVnd,
  normalizeNfc,
  postJson,
  type SafetyAuditPayload,
} from '@v2/api/portalApi.js';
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
import { Label } from '@v2/components/ui/label.js';
import type { PortalV2Context } from '@v2/PortalV2App.js';
import { Cpu, QrCode, Receipt, ShieldCheck, Wallet } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export function FinanceReportsPage({ ctx }: { ctx: PortalV2Context }) {
  const [busy, setBusy] = useState(false);
  const [safetyAudit, setSafetyAudit] = useState<SafetyAuditPayload | null>(null);

  // VietQR / SePay Order Form
  const [customerName, setCustomerName] = useState('');
  const [productName, setProductName] = useState('Gói Khởi Động');
  const [orderAmount, setOrderAmount] = useState('4900000');
  const [qrCreatedInfo, setQrCreatedInfo] = useState<string | null>(null);

  // AI / Ads Cost Form
  const [costTitle, setCostTitle] = useState('');
  const [costAmount, setCostAmount] = useState('500000');
  const [costGroup, setCostGroup] = useState('Quảng cáo');

  useEffect(() => {
    void fetchSafetyAuditApi().then((res) => {
      if (res) setSafetyAudit(res);
    });
  }, []);

  const roi = ctx.v4State?.finance_roi;
  const revenue = roi?.net_revenue_vnd ?? 0;
  const cost = roi?.total_cost_vnd ?? 0;
  const profit = roi?.net_profit_vnd ?? revenue - cost;
  const roiPct = roi?.monthly_roi_pct ?? 0;

  const financeBars = [
    { label: 'Doanh thu SePay', soTien: revenue },
    { label: 'Chi phí AI & Ads', soTien: cost },
    { label: 'Lãi ròng', soTien: Math.max(0, profit) },
  ];

  const modelRecs = ctx.v4State?.model_eval_recommendations ?? [];

  const handleCreateVietQrOrder = async () => {
    if (!customerName.trim()) return;
    setBusy(true);
    try {
      const res = await postJson<{ order_code?: string; transfer_content?: string }>(
        '/api/v4/orders/create',
        {
          customer_name: normalizeNfc(customerName),
          product_name: normalizeNfc(productName),
          amount_vnd: Number(orderAmount) || 0,
        },
      );
      setQrCreatedInfo(
        `Đã tạo mã đơn ${res.data.order_code ?? ''} · Nội dung CK: ${res.data.transfer_content ?? ''}`,
      );
      setCustomerName('');
      await ctx.onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleRecordCost = async () => {
    if (!costTitle.trim()) return;
    setBusy(true);
    try {
      await postJson('/api/v4/finance/cost', {
        title: normalizeNfc(costTitle),
        cost_group: normalizeNfc(costGroup),
        amount_vnd: Number(costAmount) || 0,
        agent_slug: 'so-lieu',
      });
      setCostTitle('');
      await ctx.onRefresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5" data-testid="v2-finance-page">
      {/* Summary KPI Row (@container/main responsive 2x2 -> 4-col) */}
      <div className="grid grid-cols-2 gap-3 @3xl/main:grid-cols-4 @3xl/main:gap-4">
        <Card className="py-3.5 @xl/main:py-4">
          <CardHeader className="flex flex-row items-center justify-between px-3.5 pb-1 @xl/main:px-6">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Tổng Doanh Thu Tiền Thật (SePay)
            </CardTitle>
            <Wallet className="size-4 shrink-0 text-emerald-600" />
          </CardHeader>
          <CardContent className="px-3.5 @xl/main:px-6">
            <div className="text-lg font-bold @xl/main:text-2xl">{formatVnd(revenue)}</div>
          </CardContent>
        </Card>

        <Card className="py-3.5 @xl/main:py-4">
          <CardHeader className="flex flex-row items-center justify-between px-3.5 pb-1 @xl/main:px-6">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Tổng Chi Phí (Bộ Não AI + Ads)
            </CardTitle>
            <Receipt className="size-4 shrink-0 text-amber-500" />
          </CardHeader>
          <CardContent className="px-3.5 @xl/main:px-6">
            <div className="text-lg font-bold @xl/main:text-2xl">{formatVnd(cost)}</div>
          </CardContent>
        </Card>

        <Card className="py-3.5 @xl/main:py-4">
          <CardHeader className="flex flex-row items-center justify-between px-3.5 pb-1 @xl/main:px-6">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Lợi Nhuận Ròng Ước Tính
            </CardTitle>
            <QrCode className="size-4 shrink-0 text-primary" />
          </CardHeader>
          <CardContent className="px-3.5 @xl/main:px-6">
            <div className="text-lg font-bold @xl/main:text-2xl">{formatVnd(profit)}</div>
          </CardContent>
        </Card>

        <Card className="py-3.5 @xl/main:py-4">
          <CardHeader className="flex flex-row items-center justify-between px-3.5 pb-1 @xl/main:px-6">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Hệ Số Sinh Lời Đội Ngũ AI
            </CardTitle>
            <Cpu className="size-4 shrink-0 text-primary" />
          </CardHeader>
          <CardContent className="px-3.5 @xl/main:px-6">
            <div className="text-lg font-bold @xl/main:text-2xl">{formatRoiPct(roiPct)}</div>
          </CardContent>
        </Card>
      </div>

      {/* Chart + Order/Cost Actions */}
      <div className="grid gap-4 @4xl/main:grid-cols-7">
        <Card className="py-4 @4xl/main:col-span-4">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">
              Đối Soát Dòng Tiền 22:00 (Không Bảng Lương / Không Chấm Công)
            </CardTitle>
            <CardDescription className="text-xs">
              Chỉ ghi nhận tiền thực nhận qua Webhook SePay và chi phí hạ tầng AI / ngân sách Ads.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-56 w-full">
              <ResponsiveContainer
                width="100%"
                height="100%"
                initialDimension={{ width: 520, height: 220 }}
              >
                <BarChart data={financeBars}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} opacity={0.25} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} width={70} />
                  <Tooltip />
                  <Bar dataKey="soTien" name="VNĐ" fill="var(--chart-2)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-4 @4xl/main:col-span-3">
          <Card className="py-4">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold">
                Tạo Đơn Hàng VietQR & Đối Soát SePay
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs">Tên khách hàng</Label>
                  <Input
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Anh Minh - Đà Nẵng"
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Số tiền (VNĐ)</Label>
                  <Input
                    type="number"
                    value={orderAmount}
                    onChange={(e) => setOrderAmount(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
              </div>
              <Input
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder="Tên sản phẩm / gói dịch vụ"
                className="h-8 text-xs"
              />
              <Button
                type="button"
                size="sm"
                className="w-full"
                disabled={busy || !customerName.trim()}
                onClick={() => void handleCreateVietQrOrder()}
              >
                Khởi tạo mã VietQR
              </Button>
              {qrCreatedInfo ? <p className="text-xs text-emerald-600">{qrCreatedInfo}</p> : null}
            </CardContent>
          </Card>

          <Card className="py-4">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold">Ghi Nhận Chi Phí AI / Ads</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <Input
                  value={costGroup}
                  onChange={(e) => setCostGroup(e.target.value)}
                  placeholder="Nhóm chi phí"
                  className="h-8 text-xs"
                />
                <Input
                  type="number"
                  value={costAmount}
                  onChange={(e) => setCostAmount(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <Input
                value={costTitle}
                onChange={(e) => setCostTitle(e.target.value)}
                placeholder="Nội dung chi (VD: Ngân sách test Ads tuần 1)"
                className="h-8 text-xs"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full"
                disabled={busy || !costTitle.trim()}
                onClick={() => void handleRecordCost()}
              >
                Lưu bút toán chi phí
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Model Routing & Safety Audit */}
      <div className="grid gap-4 @2xl/main:grid-cols-2">
        <Card className="py-4">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">
              Đề Xuất Tối Ưu Định Tuyến Model (Opus / Sonnet / Haiku)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {modelRecs.length === 0 ? (
              <p className="text-muted-foreground">
                Cấu hình Model hiện tại của các vai đang tối ưu.
              </p>
            ) : (
              modelRecs.map((rec) => (
                <div
                  key={rec.agent_slug}
                  className="flex items-center justify-between gap-2 rounded-lg border bg-muted/20 p-2.5"
                >
                  <div>
                    <div className="font-semibold text-foreground">{rec.agent_slug}</div>
                    <div className="text-muted-foreground">{rec.reason}</div>
                  </div>
                  <Badge variant="outline" className="uppercase">
                    {rec.current_model} → {rec.recommended_model}
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="py-4">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-semibold">
              Kiểm Toán An Toàn Không Gian Làm Việc
            </CardTitle>
            <ShieldCheck className="size-4 text-emerald-600" />
          </CardHeader>
          <CardContent className="space-y-1.5 text-xs">
            <p className="text-muted-foreground">
              Secrets luôn nằm ngoài thư mục công ty (`%LOCALAPPDATA%/ai-office/secrets/*.env`),
              không bao giờ lọt vào gói Backup `.zip`.
            </p>
            {(safetyAudit?.checks ?? []).slice(0, 4).map((c, idx) => (
              <div key={idx} className="flex items-center justify-between rounded border px-2.5 py-1.5">
                <span>{c.name || c.check_id}</span>
                <Badge variant={c.passed ? 'default' : 'destructive'}>
                  {c.passed ? 'AN TOÀN' : 'CẢNH BÁO'}
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

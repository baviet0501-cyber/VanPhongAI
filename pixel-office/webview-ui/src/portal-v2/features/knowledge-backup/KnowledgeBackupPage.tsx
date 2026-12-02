// typescript ~5.9 / src/portal-v2/features/knowledge-backup/KnowledgeBackupPage.tsx / Paperclip FileTree + Hot Backup Hub + VN-CHAMP-BANT
import {
  fetchWikiPageContent,
  normalizeNfc,
  postJson,
  recallMemoriesApi,
} from '@v2/api/portalApi.js';
import {
  buildFileTree,
  type FileTreeBadge,
  WorkspaceFileTree,
} from '@v2/components/file-tree/WorkspaceFileTree.js';
import { Badge } from '@v2/components/ui/badge.js';
import { Button } from '@v2/components/ui/button.js';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@v2/components/ui/card.js';
import {
  Credenza,
  CredenzaBody,
  CredenzaContent,
  CredenzaDescription,
  CredenzaHeader,
  CredenzaTitle,
} from '@v2/components/ui/credenza.js';
import { Input } from '@v2/components/ui/input.js';
import { Label } from '@v2/components/ui/label.js';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@v2/components/ui/tabs.js';
import { Textarea } from '@v2/components/ui/textarea.js';
import type { PortalV2Context } from '@v2/PortalV2App.js';
import {
  Archive,
  BookOpenCheck,
  CheckCircle2,
  CloudUpload,
  Download,
  FileSearch,
  FolderTree,
  MessageSquareQuote,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import type { MemoryRecallItem } from '../../../crm/crmTypes.js';

export function KnowledgeBackupPage({
  ctx,
  defaultTab = 'wiki_tree',
}: {
  ctx: PortalV2Context;
  defaultTab?: 'wiki_tree' | 'backup_hub' | 'memory_sales';
}) {
  const wikiPages = useMemo(
    () => ctx.v4State?.wiki_status ?? [],
    [ctx.v4State?.wiki_status],
  );
  const [selectedPath, setSelectedPath] = useState<string>(() =>
    wikiPages[0] ? `wiki/${wikiPages[0].page_name}` : 'HO-SO-CAI-TIEN-LUONG.md',
  );
  const [expandedDirs, setExpandedDirs] = useState<Set<string>>(() => new Set(['wiki']));
  const [wikiContent, setWikiContent] = useState<string>('');
  const [filePickerOpen, setFilePickerOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // Bi-temporal memory recall
  const [recallQuery, setRecallQuery] = useState('');
  const [recallAsOf, setRecallAsOf] = useState('');
  const [recallResults, setRecallResults] = useState<MemoryRecallItem[]>([]);

  // Backup Hub config
  const [hubUrl, setHubUrl] = useState(ctx.backupStatus?.hub_url ?? '');
  const [hubToken, setHubToken] = useState('');
  const [backupNotice, setBackupNotice] = useState('');

  // Sales BANT
  const [leadSummary, setLeadSummary] = useState('');
  const [leadResult, setLeadResult] = useState<{
    tier?: string;
    total_score?: number;
    next_action?: string;
  } | null>(null);

  useEffect(() => {
    if (ctx.backupStatus?.hub_url && !hubUrl) {
      setHubUrl(ctx.backupStatus.hub_url);
    }
  }, [ctx.backupStatus?.hub_url, hubUrl]);

  useEffect(() => {
    if (!selectedPath.startsWith('wiki/')) return;
    const pageName = selectedPath.slice('wiki/'.length);
    void fetchWikiPageContent(pageName).then((res) => {
      if (res?.content) setWikiContent(res.content);
    });
  }, [selectedPath]);

  const { treeNodes, treeBadges } = useMemo(() => {
    const files: Record<string, boolean> = {
      'HO-SO-CAI-TIEN-LUONG.md': true,
    };
    const badges: Record<string, FileTreeBadge> = {
      'HO-SO-CAI-TIEN-LUONG.md': { label: 'HẬU KIỂM', status: 'info' },
    };
    for (const w of wikiPages) {
      const p = `wiki/${w.page_name}`;
      files[p] = true;
      badges[p] = {
        label: w.approval_status === 'VERIFIED' ? 'VERIFIED' : 'CHỜ DUYỆT',
        status: w.approval_status === 'VERIFIED' ? 'ok' : 'warning',
      };
    }
    for (const s of ctx.skillsCatalog.slice(0, 30)) {
      const p = `.claude/skills/${s.slug}/SKILL.md`;
      files[p] = true;
      if (s.customized) {
        badges[p] = { label: 'TÙY BIẾN', status: 'info' };
      }
    }
    return { treeNodes: buildFileTree(files), treeBadges: badges };
  }, [wikiPages, ctx.skillsCatalog]);

  const toggleDir = (dirPath: string) => {
    setExpandedDirs((prev) => {
      const next = new Set(prev);
      if (next.has(dirPath)) next.delete(dirPath);
      else next.add(dirPath);
      return next;
    });
  };

  const handleApproveWiki = async () => {
    if (!selectedPath.startsWith('wiki/')) return;
    const pageName = selectedPath.slice('wiki/'.length);
    setBusy(true);
    try {
      await postJson('/api/v4/wiki/approve', { page_name: pageName, approver: 'CEO' });
      await ctx.onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleRecallMemory = async () => {
    if (!recallQuery.trim()) return;
    setBusy(true);
    try {
      const items = await recallMemoriesApi({
        query: recallQuery,
        as_of: recallAsOf || undefined,
        verified_only: false,
      });
      setRecallResults(items);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveBackupConfig = async () => {
    setBusy(true);
    try {
      await postJson('/api/v4/backup/config', {
        hub_url: hubUrl.trim(),
        hub_token: hubToken.trim() || null,
      });
      setHubToken('');
      setBackupNotice('Đã lưu cấu hình kết nối Backup Hub an toàn (ngoài workspace).');
      await ctx.onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSnapshot = async (syncNow: boolean) => {
    setBusy(true);
    try {
      const res = await postJson<{
        snapshot?: { bundle_filename?: string };
      }>('/api/v4/backup/create', { sync_now: syncNow });
      setBackupNotice(
        `Đã đóng gói thành công ${res.data.snapshot?.bundle_filename ?? 'gói sao lưu .zip'}!`,
      );
      await ctx.onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleScoreLead = async () => {
    if (!leadSummary.trim()) return;
    setBusy(true);
    try {
      const res = await postJson<{
        tier?: string;
        total_score?: number;
        next_action?: string;
      }>('/api/sales/score-lead', {
        inquiry_text: normalizeNfc(leadSummary),
        budget_fit_confirmed: true,
        buyer_role: 'owner',
      });
      setLeadResult(res.data);
    } finally {
      setBusy(false);
    }
  };

  const snapshots = ctx.backupStatus?.snapshots ?? [];
  const selectedSkill = selectedPath.startsWith('.claude/skills/')
    ? ctx.skillsCatalog.find((s) => `.claude/skills/${s.slug}/SKILL.md` === selectedPath)
    : undefined;

  return (
    <div className="space-y-4" data-testid="v2-knowledge-backup-page">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2">
          <Archive className="size-4 text-primary" />
          <span className="font-medium text-foreground">
            Bộ nhớ Doanh nghiệp: {wikiPages.length} trang Wiki · {snapshots.length} gói sao lưu .zip
          </span>
        </div>
        {snapshots[0] ? (
          <Badge variant={snapshots[0].sync_status === 'synced' ? 'default' : 'secondary'}>
            Bản gần nhất: {snapshots[0].bundle_filename}
          </Badge>
        ) : (
          <span className="text-muted-foreground">Chưa tạo gói sao lưu đầu tiên</span>
        )}
      </div>

      <Tabs defaultValue={defaultTab} className="space-y-4">
        <TabsList>
          <TabsTrigger value="wiki_tree" className="gap-1.5 text-xs">
            <FolderTree className="size-3.5" />
            13 Trang Wiki & Cây Hồ Sơ
          </TabsTrigger>
          <TabsTrigger value="backup_hub" className="gap-1.5 text-xs">
            <Archive className="size-3.5" />
            Sao Lưu Bộ Não (.zip) & Backup Hub ({snapshots.length})
          </TabsTrigger>
          <TabsTrigger value="memory_sales" className="gap-1.5 text-xs">
            <MessageSquareQuote className="size-3.5" />
            Tra Cứu VN-FTS5 & Chốt Sale BANT
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Paperclip FileTree + Markdown Inspector (@container/main responsive!) */}
        <TabsContent value="wiki_tree" className="space-y-3 @3xl/main:space-y-0">
          {/* Narrow Container (< 768px): 1-Tap File Picker Bar freeing 100% reading width */}
          <div className="flex items-center justify-between gap-2 rounded-xl border bg-card p-2.5 @3xl/main:hidden">
            <div className="flex min-w-0 flex-1 items-center gap-2 text-xs">
              <BookOpenCheck className="size-4 shrink-0 text-primary" />
              <span className="font-mono font-medium wrap-break-word text-foreground">
                {selectedPath}
              </span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 shrink-0 gap-1.5 text-xs"
              data-testid="wiki-mobile-picker-btn"
              onClick={() => setFilePickerOpen(true)}
            >
              <FolderTree className="size-3.5" />
              <span>Đổi trang</span>
            </Button>
          </div>

          <div className="grid gap-4 @3xl/main:grid-cols-12">
            <Card className="hidden py-3 @3xl/main:col-span-4 @3xl/main:flex">
              <CardHeader className="px-4 pb-2">
                <CardTitle className="flex items-center gap-1.5 text-sm font-semibold">
                  <BookOpenCheck className="size-4 text-primary" />
                  Cây Tri Thức Doanh Nghiệp
                </CardTitle>
                <CardDescription className="text-xs">
                  Chọn trang Wiki hoặc Hồ sơ cải tiến luồng để đọc & duyệt VERIFIED.
                </CardDescription>
              </CardHeader>
              <CardContent className="max-h-116 overflow-y-auto px-2">
                <WorkspaceFileTree
                  nodes={treeNodes}
                  selectedFile={selectedPath}
                  expandedDirs={expandedDirs}
                  onToggleDir={toggleDir}
                  onSelectFile={setSelectedPath}
                  fileBadges={treeBadges}
                />
              </CardContent>
            </Card>

            <Card className="py-4 @3xl/main:col-span-8">
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
                <div>
                  <CardTitle className="font-mono text-sm wrap-break-word text-primary">
                    {selectedPath}
                  </CardTitle>
                  <CardDescription className="text-xs">
                    {selectedPath === 'HO-SO-CAI-TIEN-LUONG.md'
                      ? 'Hồ sơ chẩn đoán điểm nghẽn kỹ năng & bài học huấn luyện của riêng doanh nghiệp'
                      : selectedSkill
                        ? `Kỹ năng nghiệp vụ · ${selectedSkill.customized ? 'Đã tùy biến riêng' : 'Khuôn gốc'}`
                        : 'Trang tri thức chuẩn trong wiki/ của doanh nghiệp'}
                  </CardDescription>
                </div>
                {selectedPath.startsWith('wiki/') ? (
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={() => void handleApproveWiki()}
                    className="gap-1.5"
                  >
                    <CheckCircle2 className="size-3.5" />
                    Duyệt VERIFIED nạp vào SQLite
                  </Button>
                ) : null}
              </CardHeader>
              <CardContent>
                <pre className="max-h-104 overflow-auto rounded-lg border bg-muted/30 p-3.5 text-xs leading-relaxed whitespace-pre-wrap text-foreground">
                  {selectedPath === 'HO-SO-CAI-TIEN-LUONG.md'
                    ? ctx.retrospective?.report_markdown ||
                      '# Hồ sơ cải tiến luồng sẽ tự tổng hợp khi doanh nghiệp vận hành.'
                    : selectedSkill
                      ? `# ${selectedSkill.name}\n\n${selectedSkill.description}`
                      : wikiContent || 'Chọn một trang Wiki ở cây bên trái để xem nội dung chi tiết.'}
                </pre>
              </CardContent>
            </Card>
          </div>

          <Credenza open={filePickerOpen} onOpenChange={setFilePickerOpen}>
            <CredenzaContent className="sm:max-w-md">
              <CredenzaHeader>
                <CredenzaTitle>Chọn trang Wiki / Hồ sơ</CredenzaTitle>
                <CredenzaDescription>
                  Chạm vào tệp bất kỳ để đọc toàn màn hình nội dung Markdown.
                </CredenzaDescription>
              </CredenzaHeader>
              <CredenzaBody className="max-h-[65dvh] overflow-y-auto px-2">
                <WorkspaceFileTree
                  nodes={treeNodes}
                  selectedFile={selectedPath}
                  expandedDirs={expandedDirs}
                  onToggleDir={toggleDir}
                  onSelectFile={(path) => {
                    setSelectedPath(path);
                    setFilePickerOpen(false);
                  }}
                  fileBadges={treeBadges}
                />
              </CredenzaBody>
            </CredenzaContent>
          </Credenza>
        </TabsContent>

        {/* Tab 2: Hot Backup .zip + Upstream Backup Hub */}
        <TabsContent value="backup_hub" className="grid gap-4 @3xl/main:grid-cols-12">
          <Card className="py-4 @3xl/main:col-span-5">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold">
                Cổng Đẩy Gói Sao Lưu Về Backup Hub Công Ty Mẹ
              </CardTitle>
              <CardDescription className="text-xs">
                Chụp nóng SQLite `sqlite3.backup()`, `wiki/`, `ops/`, `.claude/skills/` và báo cáo
                `HO-SO-CAI-TIEN-LUONG.md` (tự động loại trừ mọi khóa API nhạy cảm).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1">
                <Label className="text-xs">URL Backup Hub trung tâm</Label>
                <Input
                  value={hubUrl}
                  onChange={(e) => setHubUrl(e.target.value)}
                  placeholder="https://backup.congtycuaban.vn/v1/company-backups/upload"
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">
                  Khóa xác thực Hub Token{' '}
                  {ctx.backupStatus?.token_configured
                    ? `(Đang lưu: ${ctx.backupStatus.token_masked})`
                    : '(Chưa cấu hình)'}
                </Label>
                <Input
                  type="password"
                  value={hubToken}
                  onChange={(e) => setHubToken(e.target.value)}
                  placeholder="Nhập token mới nếu muốn cập nhật..."
                  className="h-8 text-xs"
                />
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => void handleSaveBackupConfig()}
                >
                  Lưu cấu hình Hub
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy}
                  onClick={() => void handleCreateSnapshot(true)}
                  className="gap-1.5"
                >
                  <CloudUpload className="size-3.5" />
                  Tạo gói .zip & Đồng bộ ngay
                </Button>
              </div>
              {backupNotice ? <p className="text-xs text-emerald-600">{backupNotice}</p> : null}
            </CardContent>
          </Card>

          <Card className="py-4 @3xl/main:col-span-7">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold">
                Danh Sách Bản Sao Lưu Bộ Nhớ Doanh Nghiệp ({snapshots.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {snapshots.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  Chưa có gói sao lưu nào. Bấm &quot;Tạo gói .zip &amp; Đồng bộ ngay&quot; để chụp
                  bộ nhớ hiện tại.
                </p>
              ) : (
                snapshots.map((snap) => (
                  <div
                    key={snap.snapshot_id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/20 p-3 text-xs"
                  >
                    <div>
                      <div className="font-mono font-semibold text-foreground">
                        {snap.bundle_filename}
                      </div>
                      <div className="text-muted-foreground">
                        {(snap.size_bytes / 1024).toFixed(1)} KB · {snap.created_at.slice(0, 19)} ·
                        SHA256: {snap.bundle_sha256.slice(0, 10)}...
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={snap.sync_status === 'synced' ? 'default' : 'secondary'}>
                        {snap.sync_status === 'synced' ? 'Đã đẩy về Hub' : 'Lưu tại máy'}
                      </Badge>
                      <a
                        href={`/api/v4/backup/download/${encodeURIComponent(snap.snapshot_id)}`}
                        className="inline-flex h-7 items-center gap-1 rounded-md border bg-background px-2.5 font-medium hover:bg-accent"
                      >
                        <Download className="size-3" />
                        Tải .zip
                      </a>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 3: Bi-temporal VN-FTS5 Recall + Sales BANT */}
        <TabsContent value="memory_sales" className="grid gap-4 @3xl/main:grid-cols-2">
          <Card className="py-4">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-1.5 text-sm font-semibold">
                <FileSearch className="size-4 text-primary" />
                Tra Cứu Bộ Nhớ Đa Thời Gian (VN-FTS5 + Neural INT8)
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex gap-2">
                <Input
                  value={recallQuery}
                  onChange={(e) => setRecallQuery(e.target.value)}
                  placeholder="Tìm bảng giá, quy định thương hiệu, chiến dịch..."
                  className="h-8 flex-1 text-xs"
                />
                <Input
                  type="date"
                  value={recallAsOf}
                  onChange={(e) => setRecallAsOf(e.target.value)}
                  className="h-8 w-36 text-xs"
                  title="Mốc hiệu lực as_of (tùy chọn)"
                />
                <Button
                  type="button"
                  size="sm"
                  className="h-8"
                  disabled={busy || !recallQuery.trim()}
                  onClick={() => void handleRecallMemory()}
                >
                  Tìm
                </Button>
              </div>

              <div className="space-y-2 text-xs">
                {recallResults.map((m) => (
                  <div key={m.id} className="rounded-lg border bg-muted/25 p-2.5">
                    <div className="flex items-center justify-between gap-2 font-semibold">
                      <span>{m.title}</span>
                      <Badge variant="outline" className="text-[10px]">
                        {m.confidence_tier || 'VERIFIED'}
                      </Badge>
                    </div>
                    <p className="mt-1 text-muted-foreground">{m.content}</p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card className="py-4">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold">
                Chấm Điểm Khách Tiềm Năng (VN-CHAMP-BANT) & Kịch Bản Xử Lý Từ Chối
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <Textarea
                value={leadSummary}
                onChange={(e) => setLeadSummary(e.target.value)}
                placeholder="Nhập tin nhắn khách hỏi mua để phân hạng độ nóng & gợi ý kịch bản chốt..."
                className="min-h-20 text-xs"
              />
              <Button
                type="button"
                size="sm"
                disabled={busy || !leadSummary.trim()}
                onClick={() => void handleScoreLead()}
              >
                Phân hạng Lead BANT
              </Button>

              {leadResult ? (
                <div className="rounded-lg border bg-primary/5 p-3 text-xs">
                  <div className="font-semibold">
                    Hạng khách: {leadResult.tier} ({leadResult.total_score ?? 0} điểm)
                  </div>
                  <p className="mt-1 text-muted-foreground">{leadResult.next_action}</p>
                </div>
              ) : null}

              <div className="space-y-2 pt-1 text-xs">
                {(ctx.v4State?.inbox_playbook ?? []).slice(0, 3).map((item) => (
                  <div key={item.code} className="rounded-lg border bg-muted/20 p-2.5">
                    <div className="font-medium text-foreground">
                      Khách nói: &ldquo;{item.customer_says}&rdquo;
                    </div>
                    <div className="mt-1 text-muted-foreground">
                      Mẫu đáp chuẩn: {item.reply_template}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

// typescript ~5.9 / src/portal-v2/components/layout/PortalHeader.tsx / Adapted from satnaing/shadcn-admin Header & CommandMenu (MIT)
import { extractSeatUid } from '@v2/api/portalApi.js';
import { Badge } from '@v2/components/ui/badge.js';
import { Button } from '@v2/components/ui/button.js';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@v2/components/ui/command.js';
import { Separator } from '@v2/components/ui/separator.js';
import { SidebarTrigger } from '@v2/components/ui/sidebar.js';
import {
  formatRoleDisplayName,
  formatWikiDocMeta,
} from '@v2/lib/humanizeBusinessText.js';
import {
  BellRing,
  Bot,
  Boxes,
  FileText,
  KanbanSquare,
  Moon,
  PictureInPicture2,
  RefreshCw,
  Search,
  ShieldAlert,
  Sun,
} from 'lucide-react';
import { useEffect } from 'react';

import type { CrmSectionId, CrmThemeMode, CrmViewLayout } from '../../../crm/crmTypes.js';
import type {
  OfficeTaskItem,
  RosterRoleItem,
  WikiPageStatusItem,
} from '../../../vn/vnOfficeDrawerHelpers.js';

export interface PortalHeaderProps {
  sectionTitle: string;
  viewLayout: CrmViewLayout;
  onViewLayoutChange: (next: CrmViewLayout) => void;
  theme: CrmThemeMode;
  onToggleTheme: () => void;
  loading: boolean;
  onRefresh: () => void;
  pendingQuestionsCount: number;
  onOpenQuestionModal: () => void;
  pendingDecisionsCount: number;
  onOpenApprovals: () => void;
  commandOpen: boolean;
  onCommandOpenChange: (open: boolean) => void;
  roster: readonly RosterRoleItem[];
  tasks: readonly OfficeTaskItem[];
  wikiPages: readonly WikiPageStatusItem[];
  onNavigateSection: (section: CrmSectionId) => void;
  onJumpToAgentDesk: (roleSlug: string, seatUid?: string) => void;
}

export function PortalHeader({
  sectionTitle,
  viewLayout,
  onViewLayoutChange,
  theme,
  onToggleTheme,
  loading,
  onRefresh,
  pendingQuestionsCount,
  onOpenQuestionModal,
  pendingDecisionsCount,
  onOpenApprovals,
  commandOpen,
  onCommandOpenChange,
  roster,
  tasks,
  wikiPages,
  onNavigateSection,
  onJumpToAgentDesk,
}: PortalHeaderProps) {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        onCommandOpenChange(!commandOpen);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commandOpen, onCommandOpenChange]);

  return (
    <>
      <header className="@container/header sticky top-0 z-30 flex h-13 shrink-0 items-center justify-between gap-2 border-b bg-background/95 px-3 backdrop-blur sm:h-13.5 sm:gap-2.5 sm:px-6">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
          <SidebarTrigger className="size-8 shrink-0" />
          <Separator orientation="vertical" className="hidden h-4 shrink-0 @md/header:block" />
          <h1 className="hidden min-w-0 truncate text-sm font-semibold text-foreground @md/header:block">
            {sectionTitle}
          </h1>
          <Badge variant="secondary" className="hidden shrink-0 text-[11px] @6xl/header:inline-flex">
            Claude Cowork
          </Badge>
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="icon"
            title="Tìm nhanh (Ctrl+K)"
            onClick={() => onCommandOpenChange(true)}
            className="size-7 sm:size-8 @5xl/header:hidden"
          >
            <Search className="size-3.5" />
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onCommandOpenChange(true)}
            className="hidden h-8 w-44 justify-between px-2.5 text-xs text-muted-foreground @5xl/header:inline-flex"
          >
            <span className="inline-flex items-center gap-1.5">
              <Search className="size-3.5" />
              Tìm nhanh...
            </span>
            <kbd className="rounded border bg-muted px-1.5 py-0.5 text-[10px]">Ctrl+K</kbd>
          </Button>

          {pendingQuestionsCount > 0 ? (
            <Button
              type="button"
              size="sm"
              className="h-7 gap-1 px-2 text-[11px] sm:h-8 sm:gap-1.5 sm:px-2.5 sm:text-xs"
              data-testid="crm-pending-questions-btn"
              onClick={onOpenQuestionModal}
            >
              <BellRing className="size-3.5 shrink-0" />
              <span className="hidden @3xl/header:inline">Câu hỏi AI</span>
              <span>{pendingQuestionsCount}</span>
            </Button>
          ) : null}

          {pendingDecisionsCount > 0 ? (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="h-7 gap-1 px-2 text-[11px] sm:h-8 sm:gap-1.5 sm:px-2.5 sm:text-xs"
              onClick={onOpenApprovals}
            >
              <ShieldAlert className="size-3.5 shrink-0" />
              <span className="hidden @3xl/header:inline">Làn Đỏ</span>
              <span>{pendingDecisionsCount}</span>
            </Button>
          ) : null}

          {/* Mobile Compact Mini 2D/3D Toggle (< sm) */}
          <Button
            type="button"
            variant={viewLayout === 'crm_pip' ? 'default' : 'outline'}
            size="sm"
            className="h-7 gap-1 px-2 text-[11px] @xl/header:hidden"
            data-testid="crm-mobile-pip-toggle"
            onClick={() => onViewLayoutChange(viewLayout === 'crm_pip' ? 'crm' : 'crm_pip')}
          >
            <PictureInPicture2 className="size-3.5" />
            <span>2D/3D</span>
          </Button>

          {/* Compact & Desktop Segmented Layout Switcher (@xl/header+) */}
          <div
            role="group"
            aria-label="Chế độ không gian"
            className="hidden items-center rounded-lg border bg-muted/50 p-0.5 @xl/header:inline-flex"
          >
            <Button
              type="button"
              variant={viewLayout === 'crm' ? 'default' : 'ghost'}
              size="sm"
              className="h-7 px-2 text-xs @4xl/header:px-2.5"
              data-testid="crm-layout-pure-btn"
              onClick={() => onViewLayoutChange('crm')}
            >
              <span className="@4xl/header:hidden">CRM</span>
              <span className="hidden @4xl/header:inline">CRM thuần</span>
            </Button>
            <Button
              type="button"
              variant={viewLayout === 'crm_pip' ? 'default' : 'ghost'}
              size="sm"
              className="h-7 gap-1 px-2 text-xs @4xl/header:px-2.5"
              data-testid="crm-layout-pip-btn"
              onClick={() => onViewLayoutChange('crm_pip')}
            >
              <PictureInPicture2 className="size-3.5 shrink-0" />
              <span className="@4xl/header:hidden">Chia 2D/3D</span>
              <span className="hidden @4xl/header:inline">Mini 2D/3D</span>
            </Button>
            <Button
              type="button"
              variant={viewLayout === 'spatial' ? 'default' : 'ghost'}
              size="sm"
              className="h-7 gap-1 px-2 text-xs @4xl/header:px-2.5"
              data-testid="crm-layout-spatial-btn"
              onClick={() => onViewLayoutChange('spatial')}
            >
              <Boxes className="size-3.5 shrink-0" />
              <span className="@4xl/header:hidden">Full</span>
              <span className="hidden @4xl/header:inline">2D/3D Full</span>
            </Button>
          </div>

          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-7 sm:size-8"
            title={theme === 'light' ? 'Chuyển sang Giao diện Tối' : 'Chuyển sang Giao diện Sáng'}
            onClick={onToggleTheme}
          >
            {theme === 'light' ? <Moon className="size-3.5" /> : <Sun className="size-3.5" />}
          </Button>

          <Button
            type="button"
            variant="outline"
            size="icon"
            className="hidden size-8 sm:inline-flex"
            title="Làm mới dữ liệu"
            onClick={onRefresh}
          >
            <RefreshCw className={loading ? 'size-3.5 animate-spin' : 'size-3.5'} />
          </Button>
        </div>
      </header>

      <CommandDialog
        open={commandOpen}
        onOpenChange={onCommandOpenChange}
        title="Bảng điều khiển nhanh VanPhongAI"
        description="Tìm nhân sự AI, phiếu việc, trang Wiki hoặc chuyển phân hệ"
      >
        <CommandInput placeholder="Gõ tên nhân sự AI, mã phiếu việc, trang Wiki..." />
        <CommandList>
          <CommandEmpty>Không tìm thấy kết quả phù hợp.</CommandEmpty>
          <CommandGroup heading="Phân hệ Quản trị">
            <CommandItem
              onSelect={() => {
                onNavigateSection('overview');
                onCommandOpenChange(false);
              }}
            >
              <span>01. Tổng quan Điều hành</span>
            </CommandItem>
            <CommandItem
              onSelect={() => {
                onNavigateSection('departments');
                onCommandOpenChange(false);
              }}
            >
              <span>02. Phòng ban, Cây OrgChart & Kho Module/Skill</span>
            </CommandItem>
            <CommandItem
              onSelect={() => {
                onNavigateSection('tasks');
                onCommandOpenChange(false);
              }}
            >
              <span>03. Giao Mục tiêu 6 dòng & Kanban</span>
            </CommandItem>
            <CommandItem
              onSelect={() => {
                onNavigateSection('approvals');
                onCommandOpenChange(false);
              }}
            >
              <span>04. Quyết định Claude Cowork & Phê duyệt Làn Đỏ</span>
            </CommandItem>
            <CommandItem
              onSelect={() => {
                onNavigateSection('reports');
                onCommandOpenChange(false);
              }}
            >
              <span>05. Báo cáo 21:00, Đối soát SePay & ROI</span>
            </CommandItem>
            <CommandItem
              onSelect={() => {
                onNavigateSection('knowledge_sales');
                onCommandOpenChange(false);
              }}
            >
              <span>06. Kho 13 Wiki, Sao lưu Backup Hub & Sale</span>
            </CommandItem>
          </CommandGroup>

          <CommandSeparator />

          <CommandGroup heading="Nhân sự AI (Nhảy tới bàn 2D/3D)">
            {roster.slice(0, 16).map((role) => (
              <CommandItem
                key={role.slug}
                onSelect={() => {
                  onJumpToAgentDesk(role.slug, extractSeatUid(role.visual_profile));
                  onCommandOpenChange(false);
                }}
              >
                <Bot className="size-4 text-primary" />
                <span>
                  {formatRoleDisplayName(role.slug, role.display_name)} ({role.department_name})
                </span>
              </CommandItem>
            ))}
          </CommandGroup>

          {tasks.length > 0 ? (
            <>
              <CommandSeparator />
              <CommandGroup heading="Phiếu việc gần đây">
                {tasks.slice(0, 8).map((task) => (
                  <CommandItem
                    key={task.task_code}
                    onSelect={() => {
                      onNavigateSection('tasks');
                      onCommandOpenChange(false);
                    }}
                  >
                    <KanbanSquare className="size-4" />
                    <span>
                      {task.task_code} · {task.title}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </>
          ) : null}

          {wikiPages.length > 0 ? (
            <>
              <CommandSeparator />
              <CommandGroup heading="Kho Tri thức Wiki">
                {wikiPages.slice(0, 8).map((w) => (
                  <CommandItem
                    key={w.page_name}
                    onSelect={() => {
                      onNavigateSection('knowledge_sales');
                      onCommandOpenChange(false);
                    }}
                  >
                    <FileText className="size-4" />
                    <span>{formatWikiDocMeta(w.page_name).title}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </>
          ) : null}
        </CommandList>
      </CommandDialog>
    </>
  );
}

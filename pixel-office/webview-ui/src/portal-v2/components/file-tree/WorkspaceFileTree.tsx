/* eslint-disable react-refresh/only-export-components */
// typescript ~5.9 / src/portal-v2/components/file-tree/WorkspaceFileTree.tsx / Adapted from paperclipai/paperclip FileTree (MIT)
import { Badge } from '@v2/components/ui/badge.js';
import { Skeleton } from '@v2/components/ui/skeleton.js';
import { cn } from '@v2/lib/utils.js';
import {
  ChevronDown,
  ChevronRight,
  FileCode2,
  FileText,
  Folder,
  FolderOpen,
} from 'lucide-react';
import { type KeyboardEvent, useMemo, useRef, useState } from 'react';

export interface FileTreeNode {
  name: string;
  path: string;
  kind: 'dir' | 'file';
  children: FileTreeNode[];
}

export type FileTreeBadgeStatus = 'ok' | 'warning' | 'error' | 'info' | 'pending';

export interface FileTreeBadge {
  label: string;
  status: FileTreeBadgeStatus;
}

export type FrontmatterData = Record<string, string | string[]>;

export function buildFileTree(files: Record<string, unknown>): FileTreeNode[] {
  const root: FileTreeNode = { name: '', path: '', kind: 'dir', children: [] };

  for (const filePath of Object.keys(files)) {
    const segments = filePath.split('/').filter(Boolean);
    let current = root;
    let currentPath = '';
    for (let i = 0; i < segments.length; i++) {
      const segment = segments[i];
      currentPath = currentPath ? `${currentPath}/${segment}` : segment;
      const isLeaf = i === segments.length - 1;
      let next = current.children.find((c) => c.name === segment);
      if (!next) {
        next = {
          name: segment,
          path: currentPath,
          kind: isLeaf ? 'file' : 'dir',
          children: [],
        };
        current.children.push(next);
      }
      current = next;
    }
  }

  const sortNode = (node: FileTreeNode) => {
    node.children.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'file' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    node.children.forEach(sortNode);
  };
  sortNode(root);
  return root.children;
}

export function parseFrontmatter(
  content: string,
): { data: FrontmatterData; body: string } | null {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) return null;

  const data: FrontmatterData = {};
  const rawYaml = match[1];
  const body = match[2];

  for (const line of rawYaml.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const kvMatch = trimmed.match(/^([a-zA-Z_][\w-]*)\s*:\s*(.*)$/);
    if (kvMatch) {
      const key = kvMatch[1];
      const val = kvMatch[2].trim().replace(/^["']|["']$/g, '');
      if (val && val !== 'null') {
        data[key] = val;
      }
    }
  }

  return Object.keys(data).length > 0 ? { data, body } : null;
}

function flattenVisible(
  nodes: readonly FileTreeNode[],
  expandedDirs: ReadonlySet<string>,
  depth = 0,
): Array<{ node: FileTreeNode; depth: number }> {
  const out: Array<{ node: FileTreeNode; depth: number }> = [];
  for (const node of nodes) {
    out.push({ node, depth });
    if (node.kind === 'dir' && expandedDirs.has(node.path)) {
      out.push(...flattenVisible(node.children, expandedDirs, depth + 1));
    }
  }
  return out;
}

const BADGE_STYLE: Record<FileTreeBadgeStatus, string> = {
  ok: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  warning: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  error: 'border-destructive/40 bg-destructive/10 text-destructive',
  info: 'border-primary/40 bg-primary/10 text-primary',
  pending: 'border-border bg-muted text-muted-foreground',
};

export interface WorkspaceFileTreeProps {
  nodes: readonly FileTreeNode[];
  selectedFile: string | null;
  expandedDirs: ReadonlySet<string>;
  onToggleDir: (path: string) => void;
  onSelectFile: (path: string) => void;
  fileBadges?: Record<string, FileTreeBadge | undefined>;
  nodeLabels?: Record<string, string | undefined>;
  loading?: boolean;
  ariaLabel?: string;
}

export function WorkspaceFileTree({
  nodes,
  selectedFile,
  expandedDirs,
  onToggleDir,
  onSelectFile,
  fileBadges,
  nodeLabels,
  loading = false,
  ariaLabel = 'Cây hồ sơ doanh nghiệp',
}: WorkspaceFileTreeProps) {
  const visibleNodes = useMemo(
    () => flattenVisible(nodes, expandedDirs),
    [nodes, expandedDirs],
  );
  const [focusedPath, setFocusedPath] = useState<string | null>(null);
  const rowRefs = useRef(new Map<string, HTMLDivElement>());

  const focusPath = (targetPath: string) => {
    setFocusedPath(targetPath);
    if (typeof window !== 'undefined') {
      window.requestAnimationFrame(() => rowRefs.current.get(targetPath)?.focus());
    }
  };

  const handleKeyDown = (
    event: KeyboardEvent<HTMLDivElement>,
    index: number,
    node: FileTreeNode,
  ) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const next = visibleNodes[Math.min(index + 1, visibleNodes.length - 1)];
      if (next) focusPath(next.node.path);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      const prev = visibleNodes[Math.max(index - 1, 0)];
      if (prev) focusPath(prev.node.path);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (node.kind === 'dir') onToggleDir(node.path);
      else onSelectFile(node.path);
    }
  };

  if (loading) {
    return (
      <div role="tree" aria-busy="true" aria-label={ariaLabel} className="space-y-1.5 p-2">
        {[0, 1, 2, 3].map((row) => (
          <Skeleton key={row} className="h-7 w-full rounded-md" />
        ))}
      </div>
    );
  }

  return (
    <div role="tree" aria-label={ariaLabel} className="space-y-1 py-1.5">
      {visibleNodes.map(({ node, depth }, idx) => {
        const expanded = node.kind === 'dir' && expandedDirs.has(node.path);
        const selected = node.kind === 'file' && node.path === selectedFile;
        const badge = fileBadges?.[node.path];
        const FileIcon =
          node.name.endsWith('.yaml') || node.name.endsWith('.json') ? FileCode2 : FileText;

        return (
          <div
            key={node.path}
            ref={(el) => {
              if (el) rowRefs.current.set(node.path, el);
              else rowRefs.current.delete(node.path);
            }}
            role="treeitem"
            aria-level={depth + 1}
            aria-expanded={node.kind === 'dir' ? expanded : undefined}
            aria-selected={node.kind === 'file' ? selected : undefined}
            tabIndex={(focusedPath ?? visibleNodes[0]?.node.path) === node.path ? 0 : -1}
            style={{ paddingLeft: `${depth * 14 + 8}px` }}
            onClick={() => (node.kind === 'dir' ? onToggleDir(node.path) : onSelectFile(node.path))}
            onKeyDown={(e) => handleKeyDown(e, idx, node)}
            className={cn(
              'flex min-h-9.5 cursor-pointer items-center justify-between gap-2.5 rounded-lg py-1.5 pr-2.5 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
              selected
                ? 'bg-primary/12 font-medium text-primary'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground',
            )}
          >
            <span className="flex min-w-0 items-center gap-1.5">
              {node.kind === 'dir' ? (
                <>
                  {expanded ? (
                    <ChevronDown className="size-3.5 shrink-0" />
                  ) : (
                    <ChevronRight className="size-3.5 shrink-0" />
                  )}
                  {expanded ? (
                    <FolderOpen className="size-3.5 shrink-0 text-primary" />
                  ) : (
                    <Folder className="size-3.5 shrink-0 text-muted-foreground" />
                  )}
                </>
              ) : (
                <>
                  <span className="size-3.5 shrink-0" />
                  <FileIcon className="size-3.5 shrink-0" />
                </>
              )}
              <span className="truncate">{nodeLabels?.[node.path] ?? node.name}</span>
            </span>

            {badge ? (
              <Badge
                variant="outline"
                className={cn('px-1.5 py-0 text-[10px] font-medium uppercase', BADGE_STYLE[badge.status])}
              >
                {badge.label}
              </Badge>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

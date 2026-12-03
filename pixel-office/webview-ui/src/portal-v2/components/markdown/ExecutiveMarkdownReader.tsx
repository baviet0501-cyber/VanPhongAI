// typescript ~5.9 / src/portal-v2/components/markdown/ExecutiveMarkdownReader.tsx / Non-Tech Executive Document Reader for Company Wiki & Skills
import { Badge } from '@v2/components/ui/badge.js';
import {
  formatRoleDisplayName,
  formatSkillDisplayName,
  formatWikiDocMeta,
  stripEmojisAndControlNoise,
} from '@v2/lib/humanizeBusinessText.js';
import { cn } from '@v2/lib/utils.js';
import { ArrowUpRight, CheckCircle2, Clock, FileText, UserCheck } from 'lucide-react';
import { Fragment, type ReactNode, useEffect, useMemo, useRef } from 'react';

export interface ExecutiveMarkdownReaderProps {
  markdown: string;
  /** Optional current document path (e.g. `wiki/ho-so-doanh-nghiep.md`) to suppress duplicate H1 */
  documentPath?: string;
  /** Callback when user clicks an inline reference to another `wiki/*.md` or `.claude/skills/*` doc */
  onNavigatePath?: (targetPath: string) => void;
  /** Known skill slugs in catalog so inline backtick skill refs can become clickable */
  knownSkillSlugs?: ReadonlySet<string>;
  className?: string;
}

interface ExtractedDocMeta {
  ownerLabel: string | null;
  approvalStatus: 'approved' | 'pending' | null;
  approvalRaw: string | null;
  updatedAt: string | null;
  summaryDescription: string | null;
  versionLabel: string | null;
}

type DocBlock =
  | { kind: 'h2'; numberPrefix: string | null; title: string }
  | { kind: 'h3'; title: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'kv_list'; items: Array<{ label: string; value: string }> }
  | { kind: 'bullet_list'; items: Array<{ text: string; subItems: string[] }> }
  | { kind: 'ordered_list'; items: Array<{ num: string; text: string; subItems: string[] }> }
  | { kind: 'table'; headers: string[]; rows: string[][] }
  | { kind: 'quote_box'; title: string | null; content: string };

const MISSING_DATA_EXACT_RE = /^chưa có dữ liệu\.?$/i;
const MISSING_DATA_WITH_REF_RE = /^chưa có dữ liệu\.\s*(.+)$/i;

function isPlaceholderValue(raw: string): boolean {
  const trimmed = raw.trim();
  return !trimmed || MISSING_DATA_EXACT_RE.test(trimmed) || trimmed === '—' || trimmed === '-';
}

function cleanOwnerRoleValue(raw: string): string {
  // Prefer canonical role slug first so long fallback notes never overflow the metadata bar
  const slugMatch = /`([a-z0-9-]+)`/i.exec(raw);
  if (slugMatch) {
    return formatRoleDisplayName(slugMatch[1]!);
  }
  const parenMatch = /\(([^—)]+)/.exec(raw);
  if (parenMatch) {
    return parenMatch[1]!.trim();
  }
  return raw.replace(/`/g, '').trim();
}

function parseMarkdownDocument(rawMarkdown: string): {
  meta: ExtractedDocMeta;
  blocks: DocBlock[];
} {
  const normalized = stripEmojisAndControlNoisePreserveLines(rawMarkdown);
  const lines = normalized.split('\n');

  const meta: ExtractedDocMeta = {
    ownerLabel: null,
    approvalStatus: null,
    approvalRaw: null,
    updatedAt: null,
    summaryDescription: null,
    versionLabel: null,
  };

  let idx = 0;
  // 1. Strip YAML frontmatter `--- ... ---` if present (used in SKILL.md & rieng-cong-ty.md)
  if (lines[0]?.trim() === '---') {
    idx = 1;
    while (idx < lines.length && lines[idx]!.trim() !== '---') {
      const fmLine = lines[idx]!.trim();
      const descMatch = /^description:\s*"?(.+?)"?$/i.exec(fmLine);
      if (descMatch) {
        meta.summaryDescription = descMatch[1]!.trim();
      }
      const verMatch = /^version:\s*(\d+)/i.exec(fmLine);
      if (verMatch) {
        meta.versionLabel = `Phiên bản v${verMatch[1]}`;
      }
      const updatedMatch = /^updated_at:\s*"?([^"]+)"?$/i.exec(fmLine);
      if (updatedMatch) {
        meta.updatedAt = updatedMatch[1]!.slice(0, 16).replace('T', ' ');
      }
      idx += 1;
    }
    if (idx < lines.length && lines[idx]!.trim() === '---') {
      idx += 1;
    }
  }

  // Skip leading blank lines and top `# H1` (already displayed in CardHeader)
  while (idx < lines.length && !lines[idx]!.trim()) idx += 1;
  if (idx < lines.length && /^#\s+/.test(lines[idx]!.trim())) {
    idx += 1;
  }
  while (idx < lines.length && !lines[idx]!.trim()) idx += 1;

  // 2. Extract top Wiki metadata bullets (`Chủ trang`, `Trạng thái`, `Cập nhật`)
  let scannedMetaBullets = 0;
  while (idx < lines.length && scannedMetaBullets < 4) {
    const trimmed = lines[idx]!.trim();
    const ownerMatch = /^-\s*Chủ trang(?:\s*\(`?owner_role`?\))?\s*:\s*(.+)$/i.exec(trimmed);
    if (ownerMatch) {
      meta.ownerLabel = cleanOwnerRoleValue(ownerMatch[1]!);
      idx += 1;
      scannedMetaBullets += 1;
      continue;
    }
    const statusMatch = /^-\s*Trạng thái\s*:\s*(.+)$/i.exec(trimmed);
    if (statusMatch) {
      const st = statusMatch[1]!.trim();
      meta.approvalRaw = st;
      meta.approvalStatus = /đã\s*duyệt/i.test(st) && !/chưa\s*duyệt/i.test(st) ? 'approved' : 'pending';
      idx += 1;
      scannedMetaBullets += 1;
      continue;
    }
    const updateMatch = /^-\s*Cập nhật\s*:\s*(.+)$/i.exec(trimmed);
    if (updateMatch) {
      const up = updateMatch[1]!.trim();
      meta.updatedAt = isPlaceholderValue(up) ? null : up;
      idx += 1;
      scannedMetaBullets += 1;
      continue;
    }
    break;
  }

  const blocks: DocBlock[] = [];

  while (idx < lines.length) {
    const line = lines[idx]!;
    const trimmed = line.trim();

    if (!trimmed) {
      idx += 1;
      continue;
    }

    // Fenced code / example block ```...```
    if (trimmed.startsWith('```')) {
      idx += 1;
      const buf: string[] = [];
      while (idx < lines.length && !lines[idx]!.trim().startsWith('```')) {
        buf.push(lines[idx]!);
        idx += 1;
      }
      if (idx < lines.length && lines[idx]!.trim().startsWith('```')) {
        idx += 1;
      }
      const content = buf.join('\n').trim();
      if (content) {
        blocks.push({ kind: 'quote_box', title: 'Mẫu tham khảo chuẩn', content });
      }
      continue;
    }

    // Heading ## or ###
    const h3Match = /^###\s+(.+)$/.exec(trimmed);
    if (h3Match) {
      blocks.push({ kind: 'h3', title: cleanHeadingText(h3Match[1]!) });
      idx += 1;
      continue;
    }
    const h2Match = /^##\s+(.+)$/.exec(trimmed);
    if (h2Match) {
      const rawTitle = cleanHeadingText(h2Match[1]!);
      const numSplit = /^(\d+)\.\s*(.+)$/.exec(rawTitle);
      if (numSplit) {
        blocks.push({ kind: 'h2', numberPrefix: numSplit[1]!, title: numSplit[2]!.trim() });
      } else {
        blocks.push({ kind: 'h2', numberPrefix: null, title: rawTitle });
      }
      idx += 1;
      continue;
    }

    // Pipe Table `| ... |`
    if (
      trimmed.startsWith('|') &&
      idx + 1 < lines.length &&
      /^\|\s*[-:| ]+\|\s*$/.test(lines[idx + 1]!.trim())
    ) {
      const headers = splitPipeRow(trimmed);
      idx += 2; // skip header + separator
      const rows: string[][] = [];
      while (idx < lines.length && lines[idx]!.trim().startsWith('|')) {
        rows.push(splitPipeRow(lines[idx]!.trim()));
        idx += 1;
      }
      blocks.push({ kind: 'table', headers, rows });
      continue;
    }

    // Ordered list `1. ...`
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: Array<{ num: string; text: string; subItems: string[] }> = [];
      while (idx < lines.length) {
        const cur = lines[idx]!;
        const curTrim = cur.trim();
        const olMatch = /^(\d+)\.\s+(.+)$/.exec(curTrim);
        if (olMatch && !/^\s{2,}/.test(cur)) {
          items.push({ num: olMatch[1]!, text: olMatch[2]!.trim(), subItems: [] });
          idx += 1;
          // Collect indented sub-items (`   - ...` or `   1. ...`)
          while (idx < lines.length && /^\s{2,}(?:[-*]|\d+\.)\s+/.test(lines[idx]!)) {
            const subClean = lines[idx]!.trim().replace(/^(?:[-*]|\d+\.)\s+/, '');
            items[items.length - 1]!.subItems.push(subClean);
            idx += 1;
          }
          continue;
        }
        break;
      }
      blocks.push({ kind: 'ordered_list', items });
      continue;
    }

    // Unordered bullet list `- ...` or `* ...`
    if (/^[-*]\s+/.test(trimmed)) {
      const rawItems: Array<{ text: string; subItems: string[] }> = [];
      while (idx < lines.length) {
        const cur = lines[idx]!;
        const curTrim = cur.trim();
        const ulMatch = /^[-*]\s+(.+)$/.exec(curTrim);
        if (ulMatch && !/^\s{2,}/.test(cur)) {
          rawItems.push({ text: ulMatch[1]!.trim(), subItems: [] });
          idx += 1;
          while (idx < lines.length && /^\s{2,}(?:[-*]|\d+\.)\s+/.test(lines[idx]!)) {
            const subClean = lines[idx]!.trim().replace(/^(?:[-*]|\d+\.)\s+/, '');
            rawItems[rawItems.length - 1]!.subItems.push(subClean);
            idx += 1;
          }
          continue;
        }
        break;
      }

      // Check if this bullet list is a clean Key-Value property list (like `Hồ sơ doanh nghiệp` §1, §6, §9)
      const kvCandidates = rawItems.map((item) => {
        if (item.subItems.length > 0) return null;
        const kvMatch = /^([^:]{2,95}):\s*(.+)$/.exec(item.text);
        if (!kvMatch) return null;
        return { label: kvMatch[1]!.trim(), value: kvMatch[2]!.trim() };
      });

      const allAreKv =
        rawItems.length >= 2 && kvCandidates.every((c): c is { label: string; value: string } => c !== null);

      if (allAreKv) {
        blocks.push({
          kind: 'kv_list',
          items: kvCandidates as Array<{ label: string; value: string }>,
        });
      } else {
        blocks.push({ kind: 'bullet_list', items: rawItems });
      }
      continue;
    }

    // Regular paragraph (merge consecutive plain lines)
    const paraLines: string[] = [trimmed];
    idx += 1;
    while (idx < lines.length) {
      const nxt = lines[idx]!.trim();
      if (
        !nxt ||
        nxt.startsWith('#') ||
        nxt.startsWith('|') ||
        nxt.startsWith('```') ||
        /^[-*]\s+/.test(nxt) ||
        /^\d+\.\s+/.test(nxt)
      ) {
        break;
      }
      paraLines.push(nxt);
      idx += 1;
    }
    blocks.push({ kind: 'paragraph', text: paraLines.join(' ') });
  }

  return { meta, blocks };
}

function stripEmojisAndControlNoisePreserveLines(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.replace(/(?:[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]|\uFE0F|\u200D)+/gu, ''))
    .join('\n');
}

function cleanHeadingText(raw: string): string {
  return stripEmojisAndControlNoise(raw)
    .replace(/\(`?[a-z0-9_-]+`?\)/gi, '')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitPipeRow(line: string): string[] {
  const inner = line.replace(/^\|/, '').replace(/\|$/, '');
  return inner.split('|').map((c) => c.trim());
}

function isTemplatePlaceholderTableRow(cells: readonly string[]): boolean {
  if (cells.length === 0) return true;
  const nonEmpty = cells.filter((c) => c.trim().length > 0);
  if (nonEmpty.length === 0) return true;
  if (nonEmpty.length === 1 && isPlaceholderValue(nonEmpty[0]!)) return true;
  return false;
}

function renderInlineRichText(
  rawText: string,
  onNavigatePath?: (targetPath: string) => void,
  knownSkillSlugs?: ReadonlySet<string>,
): ReactNode {
  // Clean ugly inline technical parentheticals like "(`owner_role`)" first
  const cleaned = rawText.replace(/\s*\(`[a-z0-9_]+`\)/gi, '');

  // Tokenize `**bold**`, `~~strike~~`, and `` `code` ``
  const tokenRe = /(\*\*[^*]+\*\*|~~[^~]+~~|`[^`]+`)/g;
  const parts = cleaned.split(tokenRe);

  return parts.map((part, i) => {
    if (!part) return null;

    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={i} className="font-semibold text-foreground">
          {part.slice(2, -2)}
        </strong>
      );
    }

    if (part.startsWith('~~') && part.endsWith('~~') && part.length > 4) {
      return (
        <del key={i} className="text-muted-foreground line-through">
          {part.slice(2, -2)}
        </del>
      );
    }

    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      const codeVal = part.slice(1, -1).trim();

      // 1. Direct reference to a Wiki document (`wiki/san-pham.md`)
      if (/^wiki\/[a-z0-9_-]+\.md$/i.test(codeVal)) {
        const docTitle = formatWikiDocMeta(codeVal).title;
        if (onNavigatePath) {
          return (
            <button
              key={i}
              type="button"
              onClick={() => onNavigatePath(codeVal)}
              className="mx-0.5 inline-flex items-center gap-1 rounded-md border border-primary/30 bg-primary/8 px-2 py-0.5 text-xs font-medium text-primary transition-colors hover:bg-primary/15"
            >
              <span>{docTitle}</span>
              <ArrowUpRight className="size-3" aria-hidden="true" />
            </button>
          );
        }
        return (
          <span
            key={i}
            className="mx-0.5 inline-flex items-center rounded-md border bg-muted/50 px-1.5 py-0.5 text-xs font-medium text-foreground"
          >
            {docTitle}
          </span>
        );
      }

      // 2. Folder shorthand (`wiki/`, `.claude/skills/`, etc.) -> humanize into Vietnamese noun
      if (codeVal === 'wiki/' || codeVal === 'wiki') {
        return (
          <span key={i} className="font-medium text-foreground">
            Sổ tay doanh nghiệp
          </span>
        );
      }
      if (codeVal === '.claude/skills/' || codeVal === '.claude/skills') {
        return (
          <span key={i} className="font-medium text-foreground">
            Thư viện kỹ năng
          </span>
        );
      }
      if (codeVal === '.claude/agents/' || codeVal === '.claude/agents') {
        return (
          <span key={i} className="font-medium text-foreground">
            Hồ sơ nhân sự AI
          </span>
        );
      }
      if (codeVal === 'CLAUDE.md' || codeVal === 'LUAT-CHUNG.md') {
        return (
          <span key={i} className="font-medium text-foreground">
            Nội quy vận hành chung
          </span>
        );
      }

      // 3. Skill slug reference (`vong-doi-skill`, `.claude/skills/vong-doi-skill`)
      const normalizedSkillSlug = codeVal
        .replace(/^\.claude\/skills\//, '')
        .replace(/\/SKILL\.md$/i, '');
      if (
        /^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(normalizedSkillSlug) &&
        (knownSkillSlugs?.has(normalizedSkillSlug) || codeVal.startsWith('.claude/skills/'))
      ) {
        const skillTitle = formatSkillDisplayName(normalizedSkillSlug);
        const targetSkillPath = `.claude/skills/${normalizedSkillSlug}/SKILL.md`;
        if (onNavigatePath && knownSkillSlugs?.has(normalizedSkillSlug)) {
          return (
            <button
              key={i}
              type="button"
              onClick={() => onNavigatePath(targetSkillPath)}
              className="mx-0.5 inline-flex items-center gap-1 rounded-md border border-primary/25 bg-primary/8 px-2 py-0.5 text-xs font-medium text-primary transition-colors hover:bg-primary/15"
            >
              <span>Kỹ năng: {skillTitle}</span>
              <ArrowUpRight className="size-3" aria-hidden="true" />
            </button>
          );
        }
        return (
          <span
            key={i}
            className="mx-0.5 inline-flex items-center rounded-md border bg-muted/50 px-1.5 py-0.5 text-xs font-medium text-foreground"
          >
            {skillTitle}
          </span>
        );
      }

      // 4. Default clean chip (no monospace raw backticks)
      return (
        <span
          key={i}
          className="mx-0.5 rounded bg-muted px-1.5 py-0.5 text-xs font-medium text-foreground"
        >
          {codeVal}
        </span>
      );
    }

    return <Fragment key={i}>{part}</Fragment>;
  });
}

function PlaceholderPill({ label = 'Chưa cập nhật' }: { label?: string }) {
  return (
    <span className="inline-flex items-center rounded-md border border-dashed border-muted-foreground/30 bg-muted/30 px-2 py-0.5 text-[11px] text-muted-foreground">
      {label}
    </span>
  );
}

function renderValueOrPlaceholder(
  rawVal: string,
  onNavigatePath?: (targetPath: string) => void,
  knownSkillSlugs?: ReadonlySet<string>,
): ReactNode {
  const trimmed = rawVal.trim();
  if (isPlaceholderValue(trimmed)) {
    return <PlaceholderPill />;
  }
  const withRef = MISSING_DATA_WITH_REF_RE.exec(trimmed);
  if (withRef) {
    return (
      <span className="inline-flex flex-wrap items-center gap-2">
        <PlaceholderPill />
        <span className="text-xs text-muted-foreground">
          {renderInlineRichText(withRef[1]!, onNavigatePath, knownSkillSlugs)}
        </span>
      </span>
    );
  }
  return renderInlineRichText(trimmed, onNavigatePath, knownSkillSlugs);
}

export function ExecutiveMarkdownReader({
  markdown,
  documentPath,
  onNavigatePath,
  knownSkillSlugs,
  className,
}: ExecutiveMarkdownReaderProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const { meta, blocks } = useMemo(() => parseMarkdownDocument(markdown || ''), [markdown]);

  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = 0;
    }
  }, [documentPath, markdown]);

  const hasMetaStrip =
    Boolean(meta.ownerLabel) ||
    Boolean(meta.approvalStatus) ||
    Boolean(meta.updatedAt) ||
    Boolean(meta.versionLabel);

  return (
    <div
      ref={containerRef}
      className={cn(
        'max-h-136 overflow-y-auto rounded-xl border bg-card/60 p-4 sm:p-5 text-sm leading-relaxed text-foreground space-y-4 @3xl/main:max-h-none',
        className,
      )}
      data-testid="executive-markdown-reader"
    >
      {/* Top Executive Metadata Strip */}
      {hasMetaStrip ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-muted/25 px-4 py-2.5 text-xs">
          {meta.ownerLabel ? (
            <div className="inline-flex items-center gap-1.5 text-foreground">
              <UserCheck className="size-4 text-primary" aria-hidden="true" />
              <span className="text-muted-foreground">Phụ trách:</span>
              <span className="font-medium">{meta.ownerLabel}</span>
            </div>
          ) : null}

          {meta.approvalStatus ? (
            <Badge
              variant="outline"
              className={cn(
                'gap-1 px-2.5 py-0.5 text-xs',
                meta.approvalStatus === 'approved'
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-amber-500/45 bg-amber-500/10 text-amber-700 dark:text-amber-300',
              )}
            >
              {meta.approvalStatus === 'approved' ? (
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
              ) : (
                <Clock className="size-3.5" aria-hidden="true" />
              )}
              {meta.approvalStatus === 'approved' ? 'Đã xác nhận chuẩn' : 'Chờ chủ xác nhận'}
            </Badge>
          ) : null}

          {meta.versionLabel ? (
            <Badge variant="secondary" className="text-xs">
              {meta.versionLabel}
            </Badge>
          ) : null}

          <div className="ms-auto inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <span>Cập nhật:</span>
            <span className="font-medium text-foreground/85">
              {meta.updatedAt ?? 'Chưa có bản ghi'}
            </span>
          </div>
        </div>
      ) : null}

      {/* Frontmatter summary description (for SKILL.md) */}
      {meta.summaryDescription ? (
        <div className="flex items-start gap-3 rounded-lg border border-primary/20 bg-primary/5 px-4 py-3 text-sm leading-relaxed text-foreground">
          <FileText className="mt-1 size-4 shrink-0 text-primary" aria-hidden="true" />
          <div>
            <span className="font-semibold text-foreground">Mục đích sử dụng: </span>
            {renderInlineRichText(meta.summaryDescription, onNavigatePath, knownSkillSlugs)}
          </div>
        </div>
      ) : null}

      {/* Document Body Blocks */}
      {blocks.map((block, idx) => {
        switch (block.kind) {
          case 'h2':
            return (
              <div
                key={idx}
                className={cn(
                  'flex items-center gap-2.5 border-b border-border/70 pb-2',
                  idx > 0 ? 'pt-3' : '',
                )}
              >
                {block.numberPrefix ? (
                  <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-md bg-primary/12 text-xs font-bold text-primary">
                    {block.numberPrefix}
                  </span>
                ) : null}
                <h3 className="text-base font-semibold tracking-tight text-foreground">
                  {block.title}
                </h3>
              </div>
            );

          case 'h3':
            return (
              <h4 key={idx} className="pt-2 text-xs font-semibold uppercase tracking-wider text-primary/90">
                {block.title}
              </h4>
            );

          case 'kv_list':
            return (
              <div
                key={idx}
                className="divide-y divide-border/60 overflow-hidden rounded-xl border bg-muted/15"
              >
                {block.items.map((item, rIdx) => (
                  <div
                    key={rIdx}
                    className="grid grid-cols-1 gap-1.5 px-4 py-3.5 text-sm sm:grid-cols-12 sm:items-baseline sm:gap-4"
                  >
                    <div className="font-medium text-muted-foreground sm:col-span-5">
                      {renderInlineRichText(item.label, onNavigatePath, knownSkillSlugs)}
                    </div>
                    <div className="text-foreground sm:col-span-7">
                      {renderValueOrPlaceholder(item.value, onNavigatePath, knownSkillSlugs)}
                    </div>
                  </div>
                ))}
              </div>
            );

          case 'table': {
            const nonPlaceholderRows = block.rows.filter((r) => !isTemplatePlaceholderTableRow(r));
            return (
              <div key={idx} className="overflow-x-auto rounded-xl border">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b bg-muted/35">
                      {block.headers.map((header, hIdx) => (
                        <th
                          key={hIdx}
                          className="px-4 py-3 text-xs font-semibold whitespace-nowrap text-foreground"
                        >
                          {renderInlineRichText(header, onNavigatePath, knownSkillSlugs)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60 bg-card/40">
                    {nonPlaceholderRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={Math.max(block.headers.length, 1)}
                          className="px-4 py-4 text-center text-sm text-muted-foreground"
                        >
                          Chưa có dữ liệu — các mục sẽ hiển thị tại bảng này sau khi cập nhật.
                        </td>
                      </tr>
                    ) : (
                      nonPlaceholderRows.map((row, rIdx) => (
                        <tr key={rIdx} className="hover:bg-muted/20">
                          {block.headers.map((_, cIdx) => {
                            const cell = row[cIdx] ?? '';
                            return (
                              <td key={cIdx} className="px-4 py-3 align-top text-foreground">
                                {renderValueOrPlaceholder(cell, onNavigatePath, knownSkillSlugs)}
                              </td>
                            );
                          })}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            );
          }

          case 'ordered_list':
            return (
              <ol key={idx} className="space-y-3 text-sm leading-relaxed">
                {block.items.map((item, iIdx) => (
                  <li key={iIdx} className="flex items-start gap-3">
                    <span className="mt-0.5 inline-flex size-5.5 shrink-0 items-center justify-center rounded-full border bg-muted/40 text-xs font-semibold text-foreground">
                      {item.num}
                    </span>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="text-foreground">
                        {renderInlineRichText(item.text, onNavigatePath, knownSkillSlugs)}
                      </div>
                      {item.subItems.length > 0 ? (
                        <ul className="space-y-1.5 ps-3 text-muted-foreground">
                          {item.subItems.map((sub, sIdx) => (
                            <li key={sIdx} className="flex items-start gap-2">
                              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary/60" />
                              <span>
                                {renderInlineRichText(sub, onNavigatePath, knownSkillSlugs)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ol>
            );

          case 'bullet_list':
            if (
              block.items.length === 1 &&
              block.items[0]!.subItems.length === 0 &&
              isPlaceholderValue(block.items[0]!.text)
            ) {
              return (
                <div key={idx} className="py-1">
                  <PlaceholderPill />
                </div>
              );
            }
            return (
              <ul key={idx} className="space-y-2.5 text-sm leading-relaxed">
                {block.items.map((item, iIdx) => (
                  <li key={iIdx} className="flex items-start gap-2.5">
                    <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-primary/70" />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="text-foreground">
                        {renderValueOrPlaceholder(item.text, onNavigatePath, knownSkillSlugs)}
                      </div>
                      {item.subItems.length > 0 ? (
                        <ul className="space-y-1.5 ps-3 text-muted-foreground">
                          {item.subItems.map((sub, sIdx) => (
                            <li key={sIdx} className="flex items-start gap-2">
                              <span className="mt-2 size-1 shrink-0 rounded-full bg-muted-foreground/60" />
                              <span>
                                {renderInlineRichText(sub, onNavigatePath, knownSkillSlugs)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            );

          case 'quote_box':
            return (
              <div key={idx} className="rounded-xl border bg-muted/25 p-4 text-sm">
                {block.title ? (
                  <div className="mb-1.5 text-xs font-semibold text-muted-foreground">
                    {block.title}
                  </div>
                ) : null}
                <div className="whitespace-pre-wrap leading-relaxed text-foreground">
                  {block.content}
                </div>
              </div>
            );

          case 'paragraph':
          default:
            return (
              <p key={idx} className="text-sm leading-relaxed text-foreground/90">
                {renderValueOrPlaceholder(block.text, onNavigatePath, knownSkillSlugs)}
              </p>
            );
        }
      })}
    </div>
  );
}

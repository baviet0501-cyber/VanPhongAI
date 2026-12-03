/* eslint-disable react-refresh/only-export-components */
// typescript ~5.9 / src/portal-v2/components/ui/pagination-bar.tsx / Responsive Enterprise Pagination Bar & Safe Slice Hook
import { Button } from '@v2/components/ui/button.js';
import { cn } from '@v2/lib/utils.js';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from 'lucide-react';
import { useMemo, useState } from 'react';

export interface PaginationSliceResult<T> {
  pageItems: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  rangeStart: number;
  rangeEnd: number;
  setPage: (nextPage: number) => void;
  setPageSize: (nextSize: number) => void;
}

/**
 * Pure render-safe pagination hook:
 * - Automatically clamps `page` into `[1, totalPages]` whenever filters or data length change
 *   without needing an effect re-render cycle.
 */
export function useClientPagination<T>(
  items: readonly T[],
  defaultPageSize = 10,
): PaginationSliceResult<T> {
  const [rawPage, setRawPage] = useState(1);
  const [pageSize, setRawPageSize] = useState(defaultPageSize);

  const totalItems = items.length;
  const safeSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const safePage = Math.min(Math.max(1, rawPage), totalPages);

  const rangeStart = totalItems === 0 ? 0 : (safePage - 1) * safeSize + 1;
  const rangeEnd = totalItems === 0 ? 0 : Math.min(totalItems, safePage * safeSize);

  const pageItems = useMemo(
    () => items.slice((safePage - 1) * safeSize, safePage * safeSize),
    [items, safePage, safeSize],
  );

  const setPage = (nextPage: number) => {
    setRawPage(Math.min(Math.max(1, nextPage), totalPages));
  };

  const setPageSize = (nextSize: number) => {
    setRawPageSize(Math.max(1, nextSize));
    setRawPage(1);
  };

  return {
    pageItems,
    page: safePage,
    pageSize: safeSize,
    totalItems,
    totalPages,
    rangeStart,
    rangeEnd,
    setPage,
    setPageSize,
  };
}

export function buildPaginationTokens(
  currentPage: number,
  totalPages: number,
): Array<number | 'ellipsis-left' | 'ellipsis-right'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, idx) => idx + 1);
  }
  const tokens: Array<number | 'ellipsis-left' | 'ellipsis-right'> = [1];
  const left = Math.max(2, currentPage - 1);
  const right = Math.min(totalPages - 1, currentPage + 1);

  if (left > 2) {
    tokens.push('ellipsis-left');
  }
  for (let p = left; p <= right; p++) {
    tokens.push(p);
  }
  if (right < totalPages - 1) {
    tokens.push('ellipsis-right');
  }
  tokens.push(totalPages);
  return tokens;
}

export interface PaginationBarProps {
  page: number;
  totalPages: number;
  totalItems: number;
  rangeStart: number;
  rangeEnd: number;
  pageSize?: number;
  pageSizeOptions?: readonly number[];
  unitLabel?: string;
  compact?: boolean;
  hideWhenSinglePage?: boolean;
  className?: string;
  testId?: string;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange?: (nextSize: number) => void;
}

export function PaginationBar({
  page,
  totalPages,
  totalItems,
  rangeStart,
  rangeEnd,
  pageSize,
  pageSizeOptions,
  unitLabel = 'mục',
  compact = false,
  hideWhenSinglePage = true,
  className,
  testId = 'v2-pagination-bar',
  onPageChange,
  onPageSizeChange,
}: PaginationBarProps) {
  if (totalItems === 0) return null;
  if (hideWhenSinglePage && totalPages <= 1 && (!pageSizeOptions || totalItems <= (pageSizeOptions[0] ?? 10))) {
    return null;
  }

  const tokens = buildPaginationTokens(page, totalPages);

  return (
    <div
      data-testid={testId}
      className={cn(
        'flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card/70 px-2.5 py-1.5 text-xs text-muted-foreground',
        compact && 'px-2 py-1 text-[11px]',
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="tabular-nums">
          Hiển thị <strong className="text-foreground">{rangeStart}–{rangeEnd}</strong> /{' '}
          <strong className="text-foreground">{totalItems}</strong> {unitLabel}
        </span>

        {!compact && pageSize && pageSizeOptions && onPageSizeChange ? (
          <label className="inline-flex items-center gap-1.5">
            <span className="hidden sm:inline">· Mỗi trang:</span>
            <select
              aria-label="Số dòng mỗi trang"
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="h-7 rounded-md border bg-background px-1.5 text-xs font-medium text-foreground outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              {pageSizeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>

      {totalPages > 1 ? (
        <div className="flex items-center gap-1">
          {!compact ? (
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="hidden size-7 sm:inline-flex"
              disabled={page <= 1}
              title="Trang đầu"
              onClick={() => onPageChange(1)}
            >
              <ChevronsLeft className="size-3.5" />
            </Button>
          ) : null}

          <Button
            type="button"
            variant="outline"
            size="sm"
            className={cn('h-7 gap-0.5 px-2 text-xs', compact && 'h-6 px-1.5 text-[11px]')}
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
          >
            <ChevronLeft className="size-3.5" />
            <span>Trước</span>
          </Button>

          {/* Compact / Mobile page indicator */}
          <span
            className={cn(
              'px-1.5 font-medium tabular-nums text-foreground',
              !compact && 'sm:hidden',
            )}
          >
            {page}/{totalPages}
          </span>

          {/* Desktop Numbered Buttons with Ellipses */}
          {!compact ? (
            <div className="hidden items-center gap-1 sm:flex">
              {tokens.map((tok) =>
                typeof tok === 'number' ? (
                  <Button
                    key={tok}
                    type="button"
                    variant={tok === page ? 'default' : 'outline'}
                    size="sm"
                    className="h-7 min-w-7 px-2 text-xs tabular-nums"
                    onClick={() => onPageChange(tok)}
                  >
                    {tok}
                  </Button>
                ) : (
                  <span key={tok} className="px-1 text-muted-foreground">
                    …
                  </span>
                ),
              )}
            </div>
          ) : null}

          <Button
            type="button"
            variant="outline"
            size="sm"
            className={cn('h-7 gap-0.5 px-2 text-xs', compact && 'h-6 px-1.5 text-[11px]')}
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
          >
            <span>Sau</span>
            <ChevronRight className="size-3.5" />
          </Button>

          {!compact ? (
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="hidden size-7 sm:inline-flex"
              disabled={page >= totalPages}
              title="Trang cuối"
              onClick={() => onPageChange(totalPages)}
            >
              <ChevronsRight className="size-3.5" />
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

// typescript ~5.9 / src/portal-v2/components/data-table/EnterpriseDataTable.tsx / Adaptive Table <-> Linear Compact Cards (MIT)
import {
  type ColumnDef,
  type ColumnFiltersState,
  flexRender,
  getCoreRowModel,
  getFacetedRowModel,
  getFacetedUniqueValues,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  type SortingState,
  useReactTable,
} from '@tanstack/react-table';
import { Badge } from '@v2/components/ui/badge.js';
import { Button } from '@v2/components/ui/button.js';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@v2/components/ui/command.js';
import {
  Credenza,
  CredenzaBody,
  CredenzaContent,
  CredenzaDescription,
  CredenzaFooter,
  CredenzaHeader,
  CredenzaTitle,
} from '@v2/components/ui/credenza.js';
import { Input } from '@v2/components/ui/input.js';
import { Popover, PopoverContent, PopoverTrigger } from '@v2/components/ui/popover.js';
import { Separator } from '@v2/components/ui/separator.js';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@v2/components/ui/table.js';
import { cn } from '@v2/lib/utils.js';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  PlusCircle,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';

export interface FacetFilterOption {
  label: string;
  value: string;
}

export interface FacetFilterConfig {
  columnId: string;
  title: string;
  options: readonly FacetFilterOption[];
}

export interface EnterpriseDataTableProps<TData> {
  data: TData[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  columns: ColumnDef<TData, any>[];
  searchPlaceholder?: string;
  searchColumnId?: string;
  facets?: readonly FacetFilterConfig[];
  emptyText?: string;
  pageSize?: number;
  /** Optional Linear/Circle-style 2-line compact row card when container width < 672px. */
  renderCompactRow?: (row: TData) => ReactNode;
}

export function EnterpriseDataTable<TData>({
  data,
  columns,
  searchPlaceholder = 'Tìm kiếm nhanh...',
  searchColumnId,
  facets = [],
  emptyText = 'Không có dữ liệu phù hợp.',
  pageSize = 10,
  renderCompactRow,
}: EnterpriseDataTableProps<TData>) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [globalFilter, setGlobalFilter] = useState('');
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);

  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data,
    columns,
    state: {
      sorting,
      columnFilters,
      globalFilter,
    },
    initialState: {
      pagination: { pageSize },
    },
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFacetedRowModel: getFacetedRowModel(),
    getFacetedUniqueValues: getFacetedUniqueValues(),
  });

  const isFiltered = columnFilters.length > 0 || globalFilter.trim().length > 0;
  const searchCol = searchColumnId ? table.getColumn(searchColumnId) : undefined;
  const searchVal = searchCol
    ? ((searchCol.getFilterValue() as string | undefined) ?? '')
    : globalFilter;

  const activeFacetCount = columnFilters.reduce((acc, cf) => {
    if (Array.isArray(cf.value)) return acc + cf.value.length;
    return cf.value ? acc + 1 : acc;
  }, 0);

  const visibleRows = table.getRowModel().rows;

  return (
    <div className="@container/table space-y-3" data-testid="enterprise-data-table">
      {/* Single-row Compact Search + Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <div className="relative min-w-0 max-w-xs flex-1">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 size-3.5 text-muted-foreground" />
            <Input
              value={searchVal}
              onChange={(e) => {
                if (searchCol) {
                  searchCol.setFilterValue(e.target.value);
                } else {
                  setGlobalFilter(e.target.value);
                }
              }}
              placeholder={searchPlaceholder}
              className="h-8 pl-8 text-xs"
            />
          </div>

          {/* Narrow Container (< 672px): Single Unified Filter Trigger (`tablecn` pattern) */}
          {facets.length > 0 ? (
            <Button
              type="button"
              variant={activeFacetCount > 0 ? 'default' : 'outline'}
              size="sm"
              className="h-8 shrink-0 gap-1.5 px-2.5 text-xs @2xl/table:hidden"
              data-testid="data-table-compact-filter-btn"
              onClick={() => setFilterDrawerOpen(true)}
            >
              <SlidersHorizontal className="size-3.5" />
              <span>Lọc</span>
              {activeFacetCount > 0 ? (
                <Badge variant="secondary" className="rounded-sm px-1 py-0 text-[10px]">
                  {activeFacetCount}
                </Badge>
              ) : null}
            </Button>
          ) : null}

          {/* Wide Container (>= 672px): Inline Faceted Popovers */}
          <div className="hidden @2xl/table:flex @2xl/table:flex-wrap @2xl/table:items-center @2xl/table:gap-2">
            {facets.map((facet) => {
              const col = table.getColumn(facet.columnId);
              if (!col) return null;
              const rawVal = col.getFilterValue();
              const selectedSet = new Set<string>(
                Array.isArray(rawVal)
                  ? (rawVal as string[])
                  : typeof rawVal === 'string' && rawVal
                    ? [rawVal]
                    : [],
              );
              const uniqueCounts = col.getFacetedUniqueValues();

              return (
                <Popover key={facet.columnId}>
                  <PopoverTrigger asChild>
                    <Button variant="outline" size="sm" className="h-8 border-dashed text-xs">
                      <PlusCircle className="size-3.5" />
                      {facet.title}
                      {selectedSet.size > 0 ? (
                        <>
                          <Separator orientation="vertical" className="mx-1.5 h-3.5" />
                          <Badge variant="secondary" className="rounded-sm px-1 text-[11px]">
                            {selectedSet.size}
                          </Badge>
                        </>
                      ) : null}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-56 p-0" align="start">
                    <Command>
                      <CommandInput placeholder={facet.title} />
                      <CommandList>
                        <CommandEmpty>Không tìm thấy</CommandEmpty>
                        <CommandGroup>
                          {facet.options.map((opt) => {
                            const checked = selectedSet.has(opt.value);
                            return (
                              <CommandItem
                                key={opt.value}
                                onSelect={() => {
                                  const next = new Set(selectedSet);
                                  if (checked) next.delete(opt.value);
                                  else next.add(opt.value);
                                  const arr = [...next];
                                  col.setFilterValue(arr.length ? arr : undefined);
                                }}
                              >
                                <div
                                  className={cn(
                                    'flex size-4 items-center justify-center rounded-sm border border-primary',
                                    checked
                                      ? 'bg-primary text-primary-foreground'
                                      : 'opacity-50 [&_svg]:invisible',
                                  )}
                                >
                                  <Check className="size-3" />
                                </div>
                                <span className="truncate text-xs">{opt.label}</span>
                                {uniqueCounts.get(opt.value) ? (
                                  <span className="ms-auto font-mono text-[11px] text-muted-foreground">
                                    {uniqueCounts.get(opt.value)}
                                  </span>
                                ) : null}
                              </CommandItem>
                            );
                          })}
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
              );
            })}
          </div>

          {isFiltered ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 shrink-0 px-2 text-xs"
              onClick={() => {
                table.resetColumnFilters();
                setGlobalFilter('');
              }}
            >
              Xóa lọc <X className="size-3.5" />
            </Button>
          ) : null}
        </div>

        <span className="shrink-0 text-xs text-muted-foreground">
          {table.getFilteredRowModel().rows.length} dòng
        </span>
      </div>

      {/* Phase A (< 672px Container): Linear/Circle-style 2-Line Compact Card Stack (0px horizontal scroll) */}
      <div className="space-y-2 @2xl/table:hidden" data-testid="data-table-compact-list">
        {visibleRows.length ? (
          visibleRows.map((row) => {
            if (renderCompactRow) {
              return (
                <div
                  key={row.id}
                  className="rounded-xl border bg-card p-3 text-card-foreground shadow-2xs"
                >
                  {renderCompactRow(row.original)}
                </div>
              );
            }

            const cells = row.getVisibleCells();
            const primaryCell = cells[0];
            const secondaryCell = cells[1];
            const restCells = cells.slice(2);

            return (
              <div
                key={row.id}
                className="space-y-2 rounded-xl border bg-card p-3 text-card-foreground shadow-2xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  {primaryCell ? (
                    <div className="min-w-0 flex-1 text-sm font-medium">
                      {flexRender(primaryCell.column.columnDef.cell, primaryCell.getContext())}
                    </div>
                  ) : null}
                  {secondaryCell ? (
                    <div className="shrink-0 text-xs">
                      {flexRender(secondaryCell.column.columnDef.cell, secondaryCell.getContext())}
                    </div>
                  ) : null}
                </div>

                {restCells.length > 0 ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-xs">
                    {restCells.map((cell) => {
                      const rawHeader = cell.column.columnDef.header;
                      const headerLabel = typeof rawHeader === 'string' ? rawHeader : null;
                      return (
                        <div key={cell.id} className="flex items-center gap-1.5">
                          {headerLabel ? (
                            <span className="text-[11px] text-muted-foreground">
                              {headerLabel}:
                            </span>
                          ) : null}
                          <div>{flexRender(cell.column.columnDef.cell, cell.getContext())}</div>
                        </div>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            );
          })
        ) : (
          <div className="rounded-xl border border-dashed bg-card py-8 text-center text-sm text-muted-foreground">
            {emptyText}
          </div>
        )}
      </div>

      {/* Phase B (>= 672px Container): Full Enterprise Table */}
      <div
        className="hidden overflow-hidden rounded-xl border bg-card @2xl/table:block"
        data-testid="data-table-desktop-grid"
      >
        <Table>
          <TableHeader className="bg-muted/40">
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <TableHead key={header.id} className="text-xs font-semibold">
                    {header.isPlaceholder
                      ? null
                      : flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {visibleRows.length ? (
              visibleRows.map((row) => (
                <TableRow key={row.id}>
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id} className="py-2.5 text-sm">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell
                  colSpan={columns.length}
                  className="h-20 text-center text-sm text-muted-foreground"
                >
                  {emptyText}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {table.getPageCount() > 1 ? (
        <div className="flex items-center justify-between px-1 text-xs text-muted-foreground">
          <span>
            Trang {table.getState().pagination.pageIndex + 1} / {table.getPageCount()}
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2"
              disabled={!table.getCanPreviousPage()}
              onClick={() => table.previousPage()}
            >
              <ChevronLeft className="size-3.5" /> Trước
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2"
              disabled={!table.getCanNextPage()}
              onClick={() => table.nextPage()}
            >
              Sau <ChevronRight className="size-3.5" />
            </Button>
          </div>
        </div>
      ) : null}

      {/* Credenza Filter Drawer for Mobile & Compact Windows */}
      {facets.length > 0 ? (
        <Credenza open={filterDrawerOpen} onOpenChange={setFilterDrawerOpen}>
          <CredenzaContent className="sm:max-w-md">
            <CredenzaHeader>
              <CredenzaTitle>Bộ lọc dữ liệu nhanh</CredenzaTitle>
              <CredenzaDescription>
                Chọn một hoặc nhiều tiêu chí để thu hẹp danh sách.
              </CredenzaDescription>
            </CredenzaHeader>
            <CredenzaBody className="space-y-4">
              {facets.map((facet) => {
                const col = table.getColumn(facet.columnId);
                if (!col) return null;
                const rawVal = col.getFilterValue();
                const selectedSet = new Set<string>(
                  Array.isArray(rawVal)
                    ? (rawVal as string[])
                    : typeof rawVal === 'string' && rawVal
                      ? [rawVal]
                      : [],
                );

                return (
                  <div key={facet.columnId} className="space-y-2">
                    <div className="text-xs font-semibold text-foreground">{facet.title}</div>
                    <div className="flex flex-wrap gap-1.5">
                      {facet.options.map((opt) => {
                        const checked = selectedSet.has(opt.value);
                        return (
                          <Button
                            key={opt.value}
                            type="button"
                            size="sm"
                            variant={checked ? 'default' : 'outline'}
                            className="h-8 gap-1.5 text-xs"
                            onClick={() => {
                              const next = new Set(selectedSet);
                              if (checked) next.delete(opt.value);
                              else next.add(opt.value);
                              const arr = [...next];
                              col.setFilterValue(arr.length ? arr : undefined);
                            }}
                          >
                            {checked ? <Check className="size-3" /> : null}
                            {opt.label}
                          </Button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </CredenzaBody>
            <CredenzaFooter className="flex-row justify-between gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  table.resetColumnFilters();
                  setFilterDrawerOpen(false);
                }}
              >
                Xóa bộ lọc
              </Button>
              <Button type="button" size="sm" onClick={() => setFilterDrawerOpen(false)}>
                Áp dụng ({table.getFilteredRowModel().rows.length} dòng)
              </Button>
            </CredenzaFooter>
          </CredenzaContent>
        </Credenza>
      ) : null}
    </div>
  );
}

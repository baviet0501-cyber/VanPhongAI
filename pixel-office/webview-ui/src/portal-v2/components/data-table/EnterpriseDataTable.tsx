// typescript ~5.9 / src/portal-v2/components/data-table/EnterpriseDataTable.tsx / Adapted from satnaing/shadcn-admin (MIT)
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
  X,
} from 'lucide-react';
import { useState } from 'react';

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
}

export function EnterpriseDataTable<TData>({
  data,
  columns,
  searchPlaceholder = 'Tìm kiếm nhanh...',
  searchColumnId,
  facets = [],
  emptyText = 'Không có dữ liệu phù hợp.',
  pageSize = 10,
}: EnterpriseDataTableProps<TData>) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [globalFilter, setGlobalFilter] = useState('');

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

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-56 max-w-xs flex-1">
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

          {isFiltered ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 px-2 text-xs"
              onClick={() => {
                table.resetColumnFilters();
                setGlobalFilter('');
              }}
            >
              Xóa lọc <X className="size-3.5" />
            </Button>
          ) : null}
        </div>

        <span className="text-xs text-muted-foreground">
          {table.getFilteredRowModel().rows.length} dòng
        </span>
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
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
            {table.getRowModel().rows.length ? (
              table.getRowModel().rows.map((row) => (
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
                <TableCell colSpan={columns.length} className="h-20 text-center text-sm text-muted-foreground">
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
    </div>
  );
}

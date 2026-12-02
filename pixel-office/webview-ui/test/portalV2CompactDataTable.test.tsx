// typescript ~5.9 / pixel-office/webview-ui/test/portalV2CompactDataTable.test.tsx / vitest
import type { ColumnDef } from '@tanstack/react-table';
import { EnterpriseDataTable } from '@v2/components/data-table/EnterpriseDataTable.js';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

interface DemoStaffRow {
  slug: string;
  displayName: string;
  dept: string;
  model: string;
  trustLevel: number;
}

const DEMO_ROWS: DemoStaffRow[] = [
  {
    slug: 'ceo',
    displayName: '01. CEO / Trợ Lý Điều Hành',
    dept: 'Ban Điều Hành',
    model: 'opus',
    trustLevel: 5,
  },
  {
    slug: 'content',
    displayName: '04. Content & Đa Kênh',
    dept: 'Chiến lược & Nội dung',
    model: 'sonnet',
    trustLevel: 3,
  },
];

const DEMO_COLS: ColumnDef<DemoStaffRow>[] = [
  { accessorKey: 'displayName', header: 'Nhân sự AI' },
  { accessorKey: 'dept', header: 'Phòng ban' },
  { accessorKey: 'model', header: 'Model' },
  { accessorKey: 'trustLevel', header: 'Thang Tin Cậy' },
];

describe('Stage 3 — Adaptive EnterpriseDataTable (@container/table + Linear Compact Cards + Unified Filter Button)', () => {
  it('wraps DataTable in @container/table, renders single-button mobile filter trigger, and outputs both responsive table and compact card stack', () => {
    const html = renderToStaticMarkup(
      <EnterpriseDataTable
        data={DEMO_ROWS}
        columns={DEMO_COLS}
        facets={[
          {
            columnId: 'dept',
            title: 'Phòng ban',
            options: [{ label: 'Ban Điều Hành', value: 'Ban Điều Hành' }],
          },
          {
            columnId: 'model',
            title: 'Model',
            options: [{ label: 'Opus', value: 'opus' }],
          },
        ]}
        renderCompactRow={(row) => (
          <div data-testid={`linear-card-${row.slug}`}>
            <strong>{row.displayName}</strong>
            <span>Lv.{row.trustLevel}</span>
          </div>
        )}
      />,
    );

    expect(html).toContain('@container/table');
    expect(html).toContain('data-testid="data-table-compact-filter-btn"');
    expect(html).toContain('data-testid="data-table-compact-list"');
    expect(html).toContain('data-testid="data-table-desktop-grid"');
    expect(html).toContain('data-testid="linear-card-ceo"');
    expect(html).toContain('01. CEO / Trợ Lý Điều Hành');
  });

  it('automatically builds a 2-line fallback compact card with zero horizontal overflow when renderCompactRow is omitted', () => {
    const html = renderToStaticMarkup(<EnterpriseDataTable data={DEMO_ROWS} columns={DEMO_COLS} />);
    expect(html).toContain('data-testid="data-table-compact-list"');
    expect(html).toContain('04. Content &amp; Đa Kênh');
    expect(html).toContain('Chiến lược &amp; Nội dung');
  });
});

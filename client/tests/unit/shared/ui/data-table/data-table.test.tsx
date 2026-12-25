import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { DataTable } from '@/shared/ui/data-table/data-table';

describe('DataTable', () => {
  it('draws a named table with a row per item', () => {
    render(
      <DataTable
        label="Tracks"
        columns={[
          { id: 'title', header: 'Title', cell: (row) => row.title },
          { id: 'length', header: 'Length', align: 'end', fit: true, cell: () => '6:41' },
        ]}
        rows={[{ id: 1, title: 'Great Escape' }]}
        rowKey={(row) => row.id}
      />,
    );

    const table = screen.getByRole('table', { name: 'Tracks' });
    expect(within(table).getAllByRole('columnheader')).toHaveLength(2);
    expect(within(table).getByRole('row', { name: 'Great Escape 6:41' })).toBeInTheDocument();
  });
});

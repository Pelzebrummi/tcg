import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, test } from 'vitest';
import { router, usePlace } from '../../app/router.ts';
import { DataTable } from './DataTable.tsx';

/** A report as in the app: gone while another screen lies above it. */
const Report = () => {
  const { key, path } = usePlace();
  const columns = [{ id: 'name', label: 'Name', width: [900, 1], cell: (name: string) => name }] as const;
  return (
    path === '/bericht' && (
      <DataTable
        key={key}
        label="Karten"
        columns={columns}
        rows={['Glurak', 'Mew']}
        keyOf={(name) => name}
        sort={[]}
        onSort={() => {}}
        onOpen={() => {}}
      />
    )
  );
};

const parts = () => [...screen.getByRole('table').children];
const places = () => parts().map(({ scrollLeft }) => scrollLeft);

test('columns grow with the letters at once, so that no amount is cut off in large text either', () => {
  act(() => router.replace('/bericht'));
  render(<Report />);
  const { style } = screen.getByRole('table');
  // For letters of 15 pixels, with 9 more for the margin of the card.
  expect(style.getPropertyValue('--columns')).toBe('minmax(60.6rem, 1fr)');
  expect(style.getPropertyValue('--least')).toBe('60.6rem');
});

test('head, rows and totals move sideways together, and are like that again after coming back', async () => {
  act(() => router.replace('/bericht'));
  render(<Report />);
  parts()[1]!.scrollLeft = 300;
  fireEvent.scroll(parts()[1]!);
  expect(places()).toEqual([300, 300, 300]);

  act(() => router.push('/sammlung/1'));
  act(() => router.back('/'));
  await waitFor(() => expect(places()).toEqual([300, 300, 300]));

  // The same report opened anew begins at its left edge.
  act(() => router.push('/bericht'));
  expect(places()).toEqual([0, 0, 0]);
});

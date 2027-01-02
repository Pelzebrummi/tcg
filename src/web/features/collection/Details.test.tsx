import { screen, waitFor } from '@testing-library/react';
import { expect, test } from 'vitest';
import { sampleProduct, sampleRow } from '#shared/report/sample.ts';
import { fakeServer, show } from '../../testing.tsx';
import { GRADED_NOTE } from '../../ui/Price.tsx';
import { Details } from './Details.tsx';

const PRINT = 'GET /api/catalog/print';
const open = (row = sampleRow()) => show(<Details row={row} onEdit={() => {}} onClose={() => {}} />);

test('the panel says that the price of a graded card is that of an ungraded one, unless it is the own price', () => {
  fakeServer();
  const graded = sampleRow({ grader: 'PSA', grade: '9' });
  const { unmount } = open(graded);
  expect(screen.getByText(GRADED_NOTE)).toBeTruthy();
  unmount();
  open({ ...graded, ownPrice: 9000, price: { ...graded.price, value: 9000, origin: 'own' } }).unmount();
  open({ ...graded, price: { ...graded.price, value: null, origin: null } }).unmount();
  open();
  expect(screen.queryByText(GRADED_NOTE)).toBe(null);
});

test('the panel shows a product whole, and says of an opened one why it has no price', () => {
  fakeServer();
  const { unmount } = open(sampleProduct());
  expect(document.querySelectorAll('[data-product]')).toHaveLength(1);
  expect(screen.queryByText(/versiegelte Ware/)).toBe(null);
  unmount();
  const price = { value: null, origin: null, day: null, flags: [] };
  open(sampleProduct({ condition: 'OPENED', price }));
  expect(screen.getByText('Der Marktpreis gilt nur für versiegelte Ware.')).toBeTruthy();
});

test('what the form will ask about the card is fetched as soon as the card is chosen', async () => {
  const server = fakeServer();
  const row = sampleRow({ printKey: 'pokemon/german/testset/777' });
  open(row);
  await waitFor(() => expect(server.sent(PRINT)).toHaveLength(1));
  expect(server.sent(PRINT)[0]!.url).toContain(encodeURIComponent(row.printKey));
  // Nobody knows more about this one.
  open(sampleRow({ printKey: 'manual/abc' }));
  expect(server.sent(PRINT)).toHaveLength(1);
});

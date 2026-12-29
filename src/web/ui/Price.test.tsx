import { render } from '@testing-library/react';
import { expect, test } from 'vitest';
import type { PriceInfo } from '#shared/card.ts';
import { PriceNote } from './Price.tsx';

test.each<[Omit<PriceInfo, 'value'>, string]>([
  [{ origin: 'own', day: null, flags: [] }, 'Eigener Preis'],
  [{ origin: 'cardmarket', day: '2026-12-29', flags: ['estimate'] }, 'Cardmarket vom 29.12.2026. Schätzung'],
  [
    { origin: 'tcgplayer', day: '2026-10-01', flags: ['old', 'thin'] },
    'TCGplayer vom 01.10.2026. Älterer Preis. Schwankt stark',
  ],
  [{ origin: null, day: null, flags: ['offer'] }, 'Nur Angebote'],
])('says where a price comes from: %o', (price, text) => {
  const { container } = render(<PriceNote price={{ value: 1200, ...price }} />);
  expect(container.textContent).toBe(text);
});

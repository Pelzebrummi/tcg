import type { CollectionRow } from '../card.ts';
import { formatMoney } from '../money.ts';
import type { Kind } from '../products.ts';
import type { Totals } from './field.ts';

/** Collects an amount and the number of pieces it is known for. */
class Sum {
  amount = 0;
  pieces = 0;
  add(each: number | null, quantity: number): void {
    if (each === null) return;
    this.amount += each * quantity;
    this.pieces += quantity;
  }
}

/** Figures of some rows, each of which must appear only once. */
export const totalsOf = (rows: readonly CollectionRow[]): Totals => {
  let pieces = 0;
  let products = 0;
  let estimated = 0;
  let gainPaid = 0;
  const value = new Sum();
  const paid = new Sum();
  const gain = new Sum();
  const change7 = new Sum();
  const change30 = new Sum();
  // Two levels instead of joined keys, because this runs for every group.
  const different = new Map<string, Set<string>>();
  for (const row of rows) {
    const { quantity, price } = row;
    pieces += quantity;
    if (row.product) products += quantity;
    value.add(price.value, quantity);
    paid.add(row.paid, quantity);
    change7.add(row.change7, quantity);
    change30.add(row.change30, quantity);
    if (price.value !== null) {
      if (price.flags.includes('estimate')) estimated += price.value * quantity;
      if (row.paid !== null) {
        gain.add(price.value - row.paid, quantity);
        gainPaid += row.paid * quantity;
      }
    }
    const prints = different.get(row.lang);
    if (prints) prints.add(row.printKey);
    else different.set(row.lang, new Set([row.printKey]));
  }
  let distinct = 0;
  for (const prints of different.values()) distinct += prints.size;
  const known = (sum: Sum) => (sum.pieces === 0 && pieces > 0 ? null : sum.amount);
  return {
    pieces,
    cards: pieces - products,
    products,
    distinct,
    value: known(value),
    withoutPrice: pieces - value.pieces,
    estimated,
    paid: known(paid),
    paidPieces: paid.pieces,
    gain: known(gain),
    gainPieces: gain.pieces,
    gainPercent: gainPaid > 0 ? Math.round((gain.amount / gainPaid) * 1000) / 10 : null,
    change7: known(change7),
    change30: known(change30),
  };
};

/** The same figures for the cards and for the sealed products among the rows. */
export const totalsByKind = (rows: readonly CollectionRow[]): Record<Kind, Totals> => ({
  card: totalsOf(rows.filter(({ product }) => !product)),
  product: totalsOf(rows.filter(({ product }) => product)),
});

/** Says beside the large total of the overview and of a report how much of it is estimated. */
export const estimateText = ({ estimated, value }: Totals): string | null => {
  if (estimated === 0) return null;
  return estimated === value ? 'Alle Preise sind geschätzt' : `${formatMoney(estimated)} davon sind geschätzt`;
};

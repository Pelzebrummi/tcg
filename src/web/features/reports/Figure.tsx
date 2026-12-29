import type { CollectionRow } from '#shared/card.ts';
import { isNumeric, type NumberField, type ReportField } from '#shared/report/field.ts';
import { LangBadge } from '../../ui/LangBadge.tsx';
import { Change } from '../../ui/Price.tsx';
import { isChange } from './columns.ts';
import css from './Figure.module.css';

/** A missing price is worth a word, everything else that is missing only a dash. */
const PRICES: ReadonlySet<string> = new Set(['price', 'value']);

/** A figure of a card or a total. */
export const Figure = ({ field, value }: { field: NumberField; value: number | null }) => {
  if (value === null) return <span className={css.none}>{PRICES.has(field.id) ? 'kein Preis' : '–'}</span>;
  if (isChange(field)) return <Change cents={value} />;
  return <span className={css.figure}>{field.format(value)}</span>;
};

/** What a column shows of a card. */
export const Cell = ({ field, row }: { field: ReportField; row: CollectionRow }) => {
  if (isNumeric(field)) return <Figure field={field} value={field.read(row)} />;
  if (field.id === 'lang') return <LangBadge game={row.game} lang={row.lang} />;
  return field.show(row);
};

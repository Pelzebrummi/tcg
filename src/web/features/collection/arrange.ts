import { useCallback, useMemo } from 'react';
import type { FieldId, ReportConfig } from '#shared/report/config.ts';
import type { ReportField } from '#shared/report/field.ts';
import { usePreference } from '../../app/screen.ts';

export type Sort = ReportConfig['sort'][number];

/** How the collection is laid out on this device. */
export interface Arrangement {
  view: 'list' | 'pictures';
  /** What the dividers stand for. Null leaves the collection undivided. */
  groupBy: FieldId | null;
  sort: Sort;
  /** Columns of the table. The name always stands in front of them. */
  columns: readonly FieldId[];
}

/** The figures come early. The details of a card cover the end of the table, and they repeat what stands there. */
export const USUAL_COLUMNS: readonly FieldId[] = [
  'set',
  'number',
  'lang',
  'quantity',
  'price',
  'value',
  'change30',
  'rarity',
  'variant',
  'condition',
  'location',
];

const USUAL: Arrangement = {
  view: 'list',
  groupBy: 'set',
  sort: { field: 'value', dir: 'desc' },
  columns: USUAL_COLUMNS,
};

export const useArrangement = () => {
  const [saved, save] = usePreference<Partial<Arrangement>>('collection', {});
  const arrangement = useMemo((): Arrangement => ({ ...USUAL, ...saved }), [saved]);
  const arrange = useCallback((changes: Partial<Arrangement>) => save({ ...saved, ...changes }), [saved, save]);
  return [arrangement, arrange] as const;
};

export const DIVISIONS: readonly { id: FieldId; label: string }[] = [
  { id: 'set', label: 'Set' },
  { id: 'game', label: 'Spiel' },
  { id: 'lang', label: 'Sprache' },
  { id: 'rarity', label: 'Seltenheit' },
  { id: 'condition', label: 'Zustand' },
  { id: 'location', label: 'Lagerort' },
];

interface Order {
  id: FieldId;
  label: string;
  desc: string;
  asc: string;
}

/** Orders on offer, each with the names of both directions. */
const ORDERS: readonly Order[] = [
  { id: 'value', label: 'Wert', desc: 'Höchster zuerst', asc: 'Niedrigster zuerst' },
  { id: 'price', label: 'Preis je Karte', desc: 'Höchster zuerst', asc: 'Niedrigster zuerst' },
  { id: 'name', label: 'Name', desc: 'Z bis A', asc: 'A bis Z' },
  { id: 'number', label: 'Nummer', desc: 'Höchste zuerst', asc: 'Niedrigste zuerst' },
  { id: 'addedAt', label: 'Datum', desc: 'Zuletzt hinzugefügt', asc: 'Zuerst hinzugefügt' },
  { id: 'change30', label: 'Änderung in 30 Tagen', desc: 'Gewinner zuerst', asc: 'Verlierer zuerst' },
];

/** In a collection with products not every piece is a card. */
const WITH_PRODUCTS = ORDERS.map((order) => (order.id === 'price' ? { ...order, label: 'Preis je Stück' } : order));

export const ordersFor = (hasProducts: boolean): readonly Order[] => (hasProducts ? WITH_PRODUCTS : ORDERS);

/** Texts start with A, amounts with the highest and days with the latest. */
export const usualSort = ({ id, kind }: Pick<ReportField, 'id' | 'kind'>): Sort => ({
  field: id,
  dir: kind === 'number' || kind === 'money' || kind === 'day' ? 'desc' : 'asc',
});

/** The order after a click on the head of a column. A second click turns it round. */
export const sortBy = (current: Sort, field: Pick<ReportField, 'id' | 'kind'>): Sort =>
  current.field === field.id ? { ...current, dir: current.dir === 'asc' ? 'desc' : 'asc' } : usualSort(field);

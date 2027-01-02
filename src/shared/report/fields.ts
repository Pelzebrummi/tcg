import type { CollectionRow } from '../card.ts';
import { ALL_CONDITIONS, CONDITION_NAMES, isCondition } from '../conditions.ts';
import { type Day, dayOf, formatDay } from '../days.ts';
import type { FacetMeta, GameMeta } from '../game.ts';
import { formatChange, formatMoney, formatPlain } from '../money.ts';
import { cardName, fullCardName, fullSetName } from '../names.ts';
import { type Kind, kindWord, PRODUCT_NAMES, PRODUCTS } from '../products.ts';
import { PRICE_FLAGS, type PriceFlag } from '../valuation.ts';
import { exactly, month, priceBand, year } from './buckets.ts';
import type { DayField, FlagField, NumberField, OptionsField, ReportField, TextField } from './field.ts';

const DASH = '–';
const NO_PRICE = 'kein Preis';
const EVERYTHING = { filter: true, sort: true, group: true, column: true };

const count = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });
const decimal = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2, useGrouping: false });
const signed = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1, signDisplay: 'exceptZero' });

const filled = (text: string | null | undefined): string | null => text?.trim() || null;
const listed = (labels: Record<string, string>) => (value: string) => labels[value] ?? value;
const itself = (value: string): string => value;

// ---- One maker per kind --------------------------------------------------------------------------------------------

type Extras<T extends ReportField> = Partial<Omit<T, 'id' | 'label' | 'kind' | 'read'>>;

const base = (id: string, label: string) => ({
  id,
  label,
  game: null,
  can: EVERYTHING,
  align: 'start' as const,
  missing: `Ohne ${label}`,
  present: `Mit ${label}`,
});

const list = (
  kind: TextField['kind'],
  id: string,
  label: string,
  read: TextField['read'],
  extras: Extras<TextField> = {},
): TextField => {
  const nameOf = extras.nameOf ?? itself;
  const text = (row: CollectionRow, none: string) => {
    const value = read(row);
    return value === null ? none : nameOf(value, row);
  };
  return {
    ...base(id, label),
    kind,
    read,
    nameOf,
    show: (row) => text(row, DASH),
    raw: (row) => text(row, ''),
    ...extras,
  };
};

const options = (
  id: string,
  label: string,
  read: OptionsField['read'],
  nameOf: (value: string) => string,
  extras: Extras<OptionsField> = {},
): OptionsField => {
  const text = (row: CollectionRow) => read(row).map(nameOf).join(', ');
  return { ...base(id, label), kind: 'options', read, nameOf, show: (row) => text(row) || DASH, raw: text, ...extras };
};

const flag = (id: string, label: string, read: FlagField['read'], extras: Extras<FlagField> = {}): FlagField => {
  const word = (value: boolean | null, none: string) => (value === null ? none : value ? 'ja' : 'nein');
  return {
    ...base(id, label),
    kind: 'flag',
    missing: `${label}: keine Angabe`,
    present: `${label}: bekannt`,
    read,
    nameOf: (value) => `${label}: ${value === 'true' ? 'ja' : 'nein'}`,
    order: (value) => (value === 'true' ? 0 : 1),
    show: (row) => word(read(row), DASH),
    raw: (row) => word(read(row), ''),
    ...extras,
  };
};

const number = (
  id: string,
  label: string,
  read: NumberField['read'],
  extras: Extras<NumberField> = {},
): NumberField => {
  const format = extras.format ?? count.format;
  return {
    ...base(id, label),
    kind: 'number',
    align: 'end',
    read,
    format,
    bucket: exactly(id, label, format),
    total: null,
    show: (row) => {
      const value = read(row);
      return value === null ? DASH : format(value);
    },
    raw: (row) => {
      const value = read(row);
      return value === null ? '' : decimal.format(value);
    },
    ...extras,
  };
};

const money = (
  id: string,
  label: string,
  read: NumberField['read'],
  extras: Extras<NumberField> = {},
): NumberField => ({
  ...number(id, label, read, {
    format: formatMoney,
    bucket: priceBand(id),
    raw: (row) => {
      const value = read(row);
      return value === null ? '' : formatPlain(value);
    },
    ...extras,
  }),
  kind: 'money',
});

const price = (id: string, label: string, read: NumberField['read'], total: NumberField['total']): NumberField =>
  money(id, label, read, {
    total,
    missing: 'Ohne Preis',
    present: 'Mit Preis',
    show: (row) => {
      const value = read(row);
      return value === null ? NO_PRICE : formatMoney(value);
    },
  });

/** Gains and changes can be negative, so price bands would say nothing. */
const difference = (id: string, label: string, read: NumberField['read'], total: NumberField['total']): NumberField =>
  money(id, label, read, {
    total,
    format: formatChange,
    can: { ...EVERYTHING, group: false },
    missing: `${label} unbekannt`,
    present: `${label} bekannt`,
  });

const day = (id: string, label: string, read: DayField['read'], extras: Extras<DayField> = {}): DayField => {
  const text = (row: CollectionRow, none: string) => {
    const value = read(row);
    return value === null ? none : formatDay(value);
  };
  return {
    ...base(id, label),
    kind: 'day',
    read,
    base: id,
    bucket: month(id),
    show: (row) => text(row, DASH),
    raw: (row) => text(row, ''),
    ...extras,
  };
};

// ---- Values --------------------------------------------------------------------------------------------------------

const ORIGINS = { own: 'Eigener Preis', cardmarket: 'Cardmarket', tcgplayer: 'TCGplayer' };
const KINDS: Record<Kind, string> = { card: 'Karten', product: 'Produkte' };

/** Asking Intl for 10,000 rows is slow. Berlin is one or two hours ahead of UTC, so only late hours need it. */
const lateHours = new Map<string, Day>();
const berlinDay = (moment: string): Day => {
  if (moment.slice(11, 13) < '22') return moment.slice(0, 10);
  const hour = moment.slice(0, 13);
  let day = lateHours.get(hour);
  if (day === undefined) {
    day = dayOf(new Date(moment));
    lateHours.set(hour, day);
  }
  return day;
};

const times = (each: number | null, row: CollectionRow): number | null => (each === null ? null : each * row.quantity);
const gainOf = ({ price: { value }, paid }: CollectionRow): number | null =>
  value === null || paid === null ? null : value - paid;
/** Rounded as it is shown, so that a filter and the screen agree. */
const gainPercentOf = (row: CollectionRow): number | null => {
  const gain = gainOf(row);
  return gain === null || !row.paid ? null : Math.round((gain / row.paid) * 1000) / 10;
};

// ---- Fields --------------------------------------------------------------------------------------------------------

const facetField = (game: GameMeta, facet: FacetMeta): ReportField => {
  const id = `${game.id}.${facet.id}`;
  const own = { game: game.id };
  const stored = (row: CollectionRow) => (row.game === game.id ? row.attrs[facet.id] : undefined);
  const values = facet.values ?? {};
  const known = Object.keys(values);
  const nameOf = listed(values);
  /** The order the game declares, then everything it does not know. */
  const order = (value: string) => (known.includes(value) ? known.indexOf(value) : known.length);
  const texts = (row: CollectionRow): string[] => {
    const value = stored(row);
    return (Array.isArray(value) ? value : value === undefined ? [] : [String(value)]).filter((v) => filled(v));
  };
  switch (facet.kind) {
    case 'option':
      return list('option', id, facet.label, (row) => texts(row)[0] ?? null, { ...own, nameOf, order });
    case 'options':
      return options(id, facet.label, texts, nameOf, { ...own, order });
    case 'number':
      return number(
        id,
        facet.label,
        (row) => {
          const value = stored(row);
          return typeof value === 'number' ? value : null;
        },
        own,
      );
    case 'flag':
      return flag(
        id,
        facet.label,
        (row) => {
          const value = stored(row);
          return typeof value === 'boolean' ? value : null;
        },
        own,
      );
  }
};

/** Everything a report can filter, sort, group and show. Build it once per list of games and keep it. */
export const reportFields = (games: readonly GameMeta[]): ReportField[] => {
  const gameNames = Object.fromEntries(games.map((g) => [g.id, g.name]));
  // The first game that knows a language names it, so that a further one renames nothing.
  const languages = Object.fromEntries(games.toReversed().flatMap((g) => g.languages.map((l) => [l.code, l.name])));
  const categories = new Map(games.map((g) => [g.id, g.categories]));
  const gameOrder = games.map((g) => g.id);
  const languageOf = (row: CollectionRow) => languages[row.lang] ?? row.lang;
  /** The name and not the key is the value, because two games may use one key for different kinds of cards. */
  const categoryOf = (row: CollectionRow) => {
    const key = filled(row.category);
    return key && (categories.get(row.game)?.[key] ?? key);
  };
  const onlyGroup = { filter: false, sort: false, group: true, column: false };
  const paidOn = (row: CollectionRow) => row.paidOn;
  const addedAt = (row: CollectionRow) => berlinDay(row.addedAt);

  return [
    list('option', 'game', 'Spiel', (row) => row.game, {
      nameOf: listed(gameNames),
      order: (id) => (gameOrder.includes(id) ? gameOrder.indexOf(id) : gameOrder.length),
    }),
    list('option', 'kind', 'Karte oder Produkt', (row) => (row.product ? 'product' : 'card'), {
      nameOf: listed(KINDS),
      order: (value) => Object.keys(KINDS).indexOf(value),
      show: kindWord,
      raw: kindWord,
      speaks: true,
    }),
    list('option', 'product', 'Produktart', (row) => row.product ?? null, {
      nameOf: listed(PRODUCT_NAMES),
      order: (value) => (PRODUCTS as readonly string[]).indexOf(value),
      missing: KINDS.card,
      present: KINDS.product,
    }),
    list('option', 'lang', 'Sprache', (row) => filled(row.lang), { nameOf: listed(languages) }),
    list('option', 'set', 'Set', (row) => filled(row.set.key) ?? filled(row.set.name), {
      nameOf: (_, row) => (row ? fullSetName(row.set) : 'nicht mehr vorhanden'),
      details: (row) => [languageOf(row), row.set.series, row.set.code],
    }),
    list('option', 'series', 'Serie', (row) => filled(row.set.series)),
    list('text', 'name', 'Name', cardName, {
      show: fullCardName,
      raw: fullCardName,
    }),
    list('text', 'number', 'Nummer', (row) => filled(row.number), {
      order: (_, row) => row.numberSort,
      can: { ...EVERYTHING, group: false },
    }),
    list('option', 'rarity', 'Seltenheit', (row) => filled(row.rarity), { order: (_, row) => row.rarityRank }),
    list('option', 'category', 'Kartenart', categoryOf),
    list('option', 'artist', 'Illustration', (row) => filled(row.artist), {
      missing: 'Illustration unbekannt',
      present: 'Illustration bekannt',
    }),
    list('option', 'variant', 'Variante', (row) => filled(row.variant)),
    list('option', 'finish', 'Folierung', (row) => filled(row.finish)),
    list('option', 'edition', 'Edition', (row) => filled(row.edition)),
    list('option', 'condition', 'Zustand', (row) => row.condition, {
      nameOf: (value) => (isCondition(value) ? CONDITION_NAMES[value] : value),
      order: (value) => (ALL_CONDITIONS as readonly string[]).indexOf(value),
    }),
    list('option', 'grading', 'Grading', (row) => filled([row.grader, row.grade].filter(Boolean).join(' ')), {
      missing: 'Ungegradet',
      present: 'Gegradet',
    }),
    list('option', 'location', 'Lagerort', (row) => filled(row.location)),
    number('quantity', 'Stückzahl', (row) => row.quantity, { total: (t) => t.pieces }),
    price('price', 'Preis', (row) => row.price.value, null),
    price(
      'value',
      'Wert',
      (row) => times(row.price.value, row),
      (t) => t.value,
    ),
    money('paid', 'Kaufpreis', (row) => row.paid),
    money('paidTotal', 'Kaufpreis gesamt', (row) => times(row.paid, row), {
      total: (t) => t.paid,
      missing: 'Ohne Kaufpreis',
      present: 'Mit Kaufpreis',
    }),
    difference(
      'gain',
      'Gewinn',
      (row) => times(gainOf(row), row),
      (t) => t.gain,
    ),
    number('gainPercent', 'Rendite', gainPercentOf, {
      format: (value) => `${signed.format(value)}\u00a0%`,
      total: (t) => t.gainPercent,
      can: { ...EVERYTHING, group: false },
      missing: 'Rendite unbekannt',
      present: 'Rendite bekannt',
    }),
    difference(
      'change7',
      'Änderung in 7 Tagen',
      (row) => times(row.change7, row),
      (t) => t.change7,
    ),
    difference(
      'change30',
      'Änderung in 30 Tagen',
      (row) => times(row.change30, row),
      (t) => t.change30,
    ),
    list('option', 'priceOrigin', 'Preisquelle', (row) => (row.price.value === null ? null : row.price.origin), {
      nameOf: listed(ORIGINS),
      missing: 'Ohne Preis',
      present: 'Mit Preis',
    }),
    options(
      'priceFlag',
      'Preishinweis',
      (row) => row.price.flags,
      (flag) => PRICE_FLAGS[flag as PriceFlag]?.label ?? flag,
    ),
    day('priceDay', 'Preisstand', (row) => row.price.day),
    day('released', 'Erschienen', (row) => row.set.released, {
      bucket: year('released'),
      missing: 'Ohne Erscheinungsdatum',
      present: 'Mit Erscheinungsdatum',
    }),
    day('addedAt', 'Hinzugefügt', addedAt, { time: (row) => Date.parse(row.addedAt) }),
    day('addedYear', 'Jahr hinzugefügt', addedAt, { base: 'addedAt', bucket: year('addedAt'), can: onlyGroup }),
    day('paidOn', 'Kaufdatum', paidOn),
    day('paidYear', 'Kaufjahr', paidOn, {
      base: 'paidOn',
      bucket: year('paidOn'),
      can: onlyGroup,
      missing: 'Ohne Kaufdatum',
    }),
    list('text', 'note', 'Notiz', (row) => filled(row.note), { can: { ...EVERYTHING, group: false } }),
    flag('photo', 'Eigenes Foto', (row) => row.photo !== null),
    money('ownPrice', 'Eigener Preis', (row) => row.ownPrice, {
      missing: 'Ohne eigenen Preis',
      present: 'Mit eigenem Preis',
    }),
    ...games.flatMap((game) => game.facets.map((facet) => facetField(game, facet))),
  ];
};

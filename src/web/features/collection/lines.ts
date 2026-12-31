import type { CollectionRow } from '#shared/card.ts';
import type { Totals } from '#shared/report/field.ts';
import type { ReportResult } from '#shared/report/run.ts';

/** The cards behind one divider. */
export interface CardGroup {
  /** The same for the same divider whatever the filters are, so that folded groups stay folded. */
  id: string;
  /** Null when the collection is not divided. */
  label: string | null;
  totals: Totals;
  rows: readonly CollectionRow[];
}

/** What stands on one line of the screen: a divider, or one card or several next to each other. */
export type Line =
  | { kind: 'divider'; key: string; group: CardGroup }
  | { kind: 'cards'; key: string; group: CardGroup; rows: readonly CollectionRow[] };

export const groupsOf = ({ rows, totals, groups, levels }: ReportResult): CardGroup[] => {
  if (levels.length === 0) return rows.length === 0 ? [] : [{ id: '', label: null, totals, rows }];
  return groups.map((group) => ({
    id: `${group.field.id} ${group.key}`,
    label: group.label,
    totals: group.totals,
    rows: group.rows,
  }));
};

export const linesOf = (groups: readonly CardGroup[], folded: ReadonlySet<string>, perLine: number): Line[] =>
  groups.flatMap((group) => {
    const lines: Line[] = group.label === null ? [] : [{ kind: 'divider', key: group.id, group }];
    if (folded.has(group.id)) return lines;
    for (let at = 0; at < group.rows.length; at += perLine) {
      const rows = group.rows.slice(at, at + perLine);
      lines.push({ kind: 'cards', key: String(rows[0]!.id), group, rows });
    }
    return lines;
  });

/** A card by its number, or a divider by its key. */
export type Item = number | string;

export const itemsOf = (line: Line): readonly Item[] =>
  line.kind === 'cards' ? line.rows.map(({ id }) => id) : [line.key];
const holds = (line: Line, item: Item | null): boolean =>
  line.kind === 'cards' ? line.rows.some(({ id }) => id === item) : line.key === item;

/** Index of the line on which something stands, -1 while it is folded away. */
export const lineOf = (lines: readonly Line[], item: Item | null): number =>
  lines.findIndex((line) => holds(line, item));

/** A line the way it is drawn. */
export interface DrawnLine {
  line: Line;
  /** Its place among all lines. */
  index: number;
  /** Where it begins and ends on the page. */
  start: number;
  end: number;
}

/** What one can see between two edges of the page. Lines of which the upper half is covered do not count. */
export const linesBetween = (drawn: readonly DrawnLine[], top: number, bottom: number): DrawnLine[] =>
  drawn.filter(({ start, end }) => (start + end) / 2 > top && start < bottom);

/** The line on which something stands, if it is one of these. */
export const lineWith = (drawn: readonly DrawnLine[], item: Item | null): DrawnLine | undefined =>
  drawn.find(({ line }) => holds(line, item));
export const isAmong = (drawn: readonly DrawnLine[], item: Item | null): boolean => lineWith(drawn, item) !== undefined;

/** Something in the list, and how far below the pinned part its line begins. */
export interface Spot<T = Item> {
  item: T;
  below: number;
}

/**
 * The first card one can see as a whole between two edges of the page. In a low window there may be none that is not
 * partly covered, and behind the last card there is none at all: then the last one before it.
 */
export const firstInSight = (around: readonly DrawnLine[], top: number, bottom: number): Spot<number> | null => {
  const cards = around.flatMap(({ line, start, end }) =>
    line.kind === 'cards' ? [{ item: line.rows[0]!.id, start, middle: (start + end) / 2 }] : [],
  );
  const whole = cards.find(({ start }) => start > top - 1);
  const isSeen = whole && whole.middle <= bottom;
  const first = isSeen ? whole : (cards.find(({ middle }) => middle > top - 1) ?? cards.at(-1));
  return first ? { item: first.item, below: first.start - top } : null;
};

/** What to hold when lines get another width: the first card in sight, or a divider where there are only dividers. */
export const firstToHold = (around: readonly DrawnLine[], top: number, bottom: number): Spot | null => {
  const inSight = linesBetween(around, top, bottom);
  const [first] = inSight;
  return first && inSight.every(({ line }) => line.kind === 'divider')
    ? { item: first.line.key, below: first.start - top }
    : firstInSight(around, top, bottom);
};

/**
 * What to hold when cards have come or gone: of all cards in sight the one that has moved the least, or a divider where
 * there are only dividers. Nothing at the start of the list, where one wants to see what has come.
 */
export const steadySpot = (
  inSight: readonly DrawnLine[],
  top: number,
  /** Where the line of a card or a divider begins now, if there still is one. */
  startOf: (item: Item) => number | undefined,
): Spot | null => {
  const [first] = inSight;
  // The divider of the first cards belongs to the start.
  if (!first || first.index <= (first.line.kind === 'cards' && first.line.group.label !== null ? 1 : 0)) return null;
  const stayed = inSight.flatMap(({ line, start }) =>
    itemsOf(line).flatMap((item) => {
      const now = startOf(item);
      return now === undefined ? [] : [{ item, below: start - top, moved: Math.abs(now - start) }];
    }),
  );
  const cards = stayed.filter(({ item }) => typeof item === 'number');
  const [steady] = (cards.length > 0 ? cards : stayed).sort((a, b) => a.moved - b.moved);
  return steady ? { item: steady.item, below: steady.below } : null;
};

const cardLines = (lines: readonly Line[]) => lines.flatMap((line) => (line.kind === 'cards' ? [line.rows] : []));
const within = (at: number, length: number) => Math.max(0, Math.min(length - 1, at));

/** The card so many lines further down or cards further right. Stops at both ends, and starts with the first card. */
export const cardFrom = (
  lines: readonly Line[],
  from: number | null,
  { down = 0, right = 0 }: { down?: number; right?: number },
): number | null => {
  const rows = cardLines(lines);
  const line = rows.findIndex((cards) => cards.some(({ id }) => id === from));
  if (line < 0) return rows[0]?.[0]?.id ?? null;
  const column = rows[line]!.findIndex(({ id }) => id === from);
  if (right !== 0) {
    const all = rows.flat();
    return all[within(all.findIndex(({ id }) => id === from) + right, all.length)]!.id;
  }
  const target = rows[within(line + down, rows.length)]!;
  return target[within(column, target.length)]!.id;
};

/** The cards on screen in their order. */
export const cardsIn = (lines: readonly Line[]): number[] =>
  cardLines(lines).flatMap((cards) => cards.map(({ id }) => id));

/** All cards from one to the other in the order on screen. */
export const cardsBetween = (lines: readonly Line[], from: number, to: number): number[] => {
  const ids = cardsIn(lines);
  const end = ids.indexOf(to);
  const start = ids.indexOf(from);
  if (start < 0 || end < 0) return [to];
  return ids.slice(Math.min(start, end), Math.max(start, end) + 1);
};

/** The card that takes the place of a deleted one: the next that stays, or the one before. */
export const cardInstead = (lines: readonly Line[], from: number, gone: ReadonlySet<number>): number | null => {
  const ids = cardsIn(lines);
  const at = ids.indexOf(from);
  const stays = (id: number) => !gone.has(id);
  return ids.slice(at + 1).find(stays) ?? ids.slice(0, at).findLast(stays) ?? null;
};

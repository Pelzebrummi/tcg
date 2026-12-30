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

/** Lines the way they are drawn. */
export interface Drawn {
  lines: readonly Line[];
  /** Where each of them begins and ends on the page. */
  measures: readonly { start: number; end: number }[];
}

/** A card, and how far below the pinned part its line begins. */
export interface Spot {
  id: number;
  below: number;
}

/**
 * The card to hold when others have come or gone: of all between two edges of the page the one that has moved the
 * least. None at the start of the list, where one wants to see what has come.
 */
export const steadyCard = (before: Drawn, after: Drawn, top: number, bottom: number): Spot | null => {
  const startOf = new Map(
    after.lines.flatMap((line, index) =>
      line.kind === 'cards' ? line.rows.map(({ id }) => [id, after.measures[index]!.start] as const) : [],
    ),
  );
  const cards = before.lines.flatMap((line, index) =>
    line.kind === 'cards' ? [{ rows: line.rows, ...before.measures[index]! }] : [],
  );
  const first = cards.findIndex(({ start, end }) => (start + end) / 2 > top);
  if (first <= 0) return null;
  const inSight = cards.slice(first).filter(({ start }) => start < bottom);
  const stayed = inSight.flatMap(({ rows, start }) =>
    rows.flatMap(({ id }) => {
      const now = startOf.get(id);
      return now === undefined ? [] : [{ id, below: start - top, moved: Math.abs(now - start) }];
    }),
  );
  const [steady] = stayed.sort((a, b) => a.moved - b.moved);
  return steady ? { id: steady.id, below: steady.below } : null;
};

/** Index of the line a card stands on, -1 while it is folded away. */
export const lineOf = (lines: readonly Line[], id: number | null): number =>
  lines.findIndex((line) => line.kind === 'cards' && line.rows.some((row) => row.id === id));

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

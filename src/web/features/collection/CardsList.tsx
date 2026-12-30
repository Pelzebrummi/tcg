import { type ReactNode, type RefObject, useMemo, useRef } from 'react';
import type { CollectionRow } from '#shared/card.ts';
import { cx } from '../../ui/cx.ts';
import css from './CardsList.module.css';
import { Divider } from './Divider.tsx';
import type { CardGroup, Line } from './lines.ts';
import { useListWindow } from './listWindow.ts';
import type { Sight } from './sight.ts';

const DIVIDER = 58;

/** Heights of lines that have been on screen, so that going back finds every card where it was. */
const heights = new Map<string, number>();

export interface CardsListProps {
  lines: readonly Line[];
  view: unknown;
  folded: ReadonlySet<string>;
  onFold: (id: string) => void;
  /** Height of a line that has not been on screen yet. */
  usualHeight: number;
  active: number | null;
  sight: RefObject<Sight | null>;
  /** Draws the cards of a line. */
  children: (rows: readonly CollectionRow[]) => ReactNode;
}

/** First and last line of every group. */
const edgesOf = (lines: readonly Line[]) => {
  const edges = new Map<CardGroup, { first: number; last: number }>();
  for (const [index, { group }] of lines.entries())
    edges.set(group, { first: edges.get(group)?.first ?? index, last: index });
  return edges;
};

/**
 * Cards behind their dividers. Every group is a box of its full height, so the browser itself keeps its divider in
 * sight while the cards pass by.
 */
export const CardsList = ({ lines, view, folded, onFold, usualHeight, active, sight, children }: CardsListProps) => {
  const box = useRef<HTMLDivElement>(null);
  const edges = useMemo(() => edgesOf(lines), [lines]);
  const keyOf = (line: Line) => `${innerWidth} ${usualHeight} ${line.key}`;
  const heightOf = (line: Line) => heights.get(keyOf(line)) ?? (line.kind === 'divider' ? DIVIDER : usualHeight);
  const { virtualizer, margin } = useListWindow({
    lines,
    view,
    box,
    heightOf,
    measure: (element, line) => {
      const { height } = element.getBoundingClientRect();
      if (height === 0) return heightOf(line);
      heights.set(keyOf(line), height);
      return height;
    },
    active,
    sight,
  });

  const fold = (id: string, button: HTMLElement) => {
    const section = button.closest('section')!;
    const isHeld = section.firstElementChild!.getBoundingClientRect().top > section.getBoundingClientRect().top + 1;
    // A divider that is held at the top of the window stays there when the cards behind it disappear.
    if (isHeld) section.scrollIntoView();
    onFold(id);
  };

  const items = virtualizer.getVirtualItems();
  const all = virtualizer.measurementsCache;
  // During a momentum scroll the virtualizer may hold back a correction, and items stand apart from their measure.
  const held = items[0] ? all[items[0].index]!.start - items[0].start : 0;
  return (
    <div ref={box} className={css.box} style={{ height: virtualizer.getTotalSize() }}>
      {[...Map.groupBy(items, ({ index }) => lines[index]!.group)].map(([group, inside]) => {
        const { first, last } = edges.get(group)!;
        const isDivided = group.label !== null;
        const isFolded = folded.has(group.id);
        const top = all[first]!.start - held - margin;
        const cards = inside.filter(({ index }) => lines[index]!.kind === 'cards');
        const start = isDivided ? all[first]!.end : all[first]!.start;
        return (
          <section key={group.id} className={css.group} style={{ top, height: all[last]!.end - held - margin - top }}>
            {isDivided && (
              <div ref={virtualizer.measureElement} data-index={first} className={css.divider}>
                <Divider group={group} isFolded={isFolded} onFold={(button) => fold(group.id, button)} />
              </div>
            )}
            {!isFolded && (
              <ul
                className={cx(css.sheet, isDivided && css.behind)}
                style={{ paddingTop: cards[0] && cards[0].start - (start - held) }}
              >
                {cards.map(({ key, index }) => {
                  const line = lines[index]!;
                  return (
                    <li key={key} ref={virtualizer.measureElement} data-index={index}>
                      {line.kind === 'cards' && children(line.rows)}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
};

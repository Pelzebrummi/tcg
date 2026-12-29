import { type RefObject, useLayoutEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import type { TableColumn } from './columns.ts';
import type { CardGroup, Line } from './lines.ts';
import { HeldRow } from './TableParts.tsx';

export interface HeldDividerProps {
  lines: readonly Line[];
  /** Where a line begins on the page. */
  startOf: (index: number) => number;
  /** Height of a divider. */
  height: number;
  head: HTMLElement;
  body: RefObject<HTMLElement | null>;
  columns: readonly TableColumn[];
  folded: ReadonlySet<string>;
  onFold: (id: string) => void;
}

/**
 * The divider of the cards right below the head of the table. The rows scroll sideways in a box of their own, where
 * position: sticky cannot hold it. As on the phone, the next divider pushes it away.
 */
export const HeldDivider = ({ lines, startOf, height, head, body, columns, folded, onFold }: HeldDividerProps) => {
  const [group, setGroup] = useState<CardGroup | null>(null);
  const [shift, setShift] = useState(0);
  useLayoutEffect(() => {
    const dividers = lines.flatMap((line, index) => (line.kind === 'divider' ? [{ index, group: line.group }] : []));
    const look = () => {
      const edge = head.getBoundingClientRect().bottom + scrollY;
      const at = dividers.findLastIndex(({ index }) => startOf(index) < edge - 1);
      const next = dividers[at + 1];
      setGroup(dividers[at]?.group ?? null);
      setShift(next ? Math.min(0, startOf(next.index) - edge - height) : 0);
    };
    look();
    // In the same picture as the rows, or both would be seen apart.
    const follow = () => flushSync(look);
    addEventListener('scroll', follow, { passive: true });
    return () => removeEventListener('scroll', follow);
  }, [lines, startOf, height, head]);

  // A folded group has nothing that scrolls past its divider.
  if (!group || folded.has(group.id)) return null;
  return (
    <HeldRow
      ref={(row) => {
        if (row) row.scrollLeft = body.current!.scrollLeft;
      }}
      group={group}
      columns={columns}
      onFold={onFold}
      shift={shift}
    />
  );
};

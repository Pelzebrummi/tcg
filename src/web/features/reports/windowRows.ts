import type { VirtualItem } from '@tanstack/react-virtual';
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { router, usePlace } from '../../app/router.ts';
import { useLongList } from '../../ui/longList.ts';

/** Heights of rows that were on screen, by history entry. With them going back ends at the same row. */
const measured = new Map<string, VirtualItem[]>();

export interface WindowRowsOptions {
  /** Tells apart the lists of one screen. */
  name: string;
  count: number;
  /** Usual height of a row. The real one is measured. */
  size: number;
  keyOf: (index: number) => string | number;
}

export interface WindowRows<E> {
  /** Belongs to the element whose children are the visible rows, without anything else between them. */
  box: RefObject<E | null>;
  /** Positions of the rows to render, in the order of the list. */
  visible: number[];
  /** Stands in for the rows above and below. */
  style: { paddingTop: number; paddingBottom: number };
}

/** A long list in the scrolling page of which only the visible rows exist. */
export const useWindowRows = <E extends HTMLElement>({
  name,
  count,
  size,
  keyOf,
}: WindowRowsOptions): WindowRows<E> => {
  const place = usePlace();
  const [id] = useState(() => `${place.key}/${name}`);
  const box = useRef<E>(null);
  const [top, setTop] = useState(0);
  const rows = useLongList({
    count,
    getItemKey: keyOf,
    estimateSize: () => size,
    // Something that is not displayed has no height, and must not lose the one it had.
    measureElement: (row) => row.getBoundingClientRect().height || size,
    scrollMargin: top,
    overscan: 10,
    initialOffset: () => router.scrollOf(place),
    initialMeasurementsCache: measured.get(id),
  });
  const items = rows.getVirtualItems();

  useLayoutEffect(() => {
    // The rows are made elsewhere and do not know their place in the list, so they are numbered here.
    items.forEach(({ index }, at) => {
      const row = box.current?.children[at];
      row?.setAttribute('data-index', String(index));
      if (row) rows.measureElement(row);
    });
  });
  useLayoutEffect(() => {
    // What stands above the list can change its height at any time, for example when filters wrap into a second line.
    const locate = () => {
      if (box.current) setTop(Math.round(box.current.getBoundingClientRect().top + window.scrollY));
    };
    locate();
    const observer = new ResizeObserver(locate);
    observer.observe(document.body);
    return () => observer.disconnect();
  }, []);
  useEffect(
    () => () => {
      measured.set(id, rows.takeSnapshot());
    },
    [id, rows],
  );

  const first = items[0]?.start ?? top;
  const last = items.at(-1)?.end ?? top;
  return {
    box,
    visible: items.map(({ index }) => index),
    style: { paddingTop: Math.max(0, first - top), paddingBottom: Math.max(0, rows.getTotalSize() - (last - top)) },
  };
};

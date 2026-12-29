import { useWindowVirtualizer } from '@tanstack/react-virtual';
import { useLayoutEffect, useRef, useState } from 'react';
import type { SetInfo } from '#shared/api.ts';
import { formatDay } from '#shared/days.ts';
import { setName } from '#shared/names.ts';
import { router, setPath } from '../../app/router.ts';
import { useWide } from '../../app/screen.ts';
import { List, Row } from '../../ui/List.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { Progress } from '../../ui/Progress.tsx';
import { cardsText } from '../collection/texts.ts';
import css from './SeriesList.module.css';

const SetRow = ({ set }: { set: SetInfo }) => {
  const { key, code, released, prints, ownedPrints } = set;
  return (
    <Row
      title={setName(set)}
      detail={[code, released && formatDay(released)].filter(Boolean).join(', ')}
      value={
        <span className={css.count}>
          {ownedPrints > 0 ? `${ownedPrints} von ${prints}` : cardsText(prints)}
          {ownedPrints > 0 && <Progress value={ownedPrints / prints} />}
        </span>
      }
      to={setPath(key)}
    />
  );
};

export interface Series {
  name: string;
  sets: SetInfo[];
}

/** Heights of index cards that were on screen, so that going back finds every set where it was. */
const heights = new Map<string, number>();
const keyOf = ({ sets }: Series) => `${innerWidth} ${sets[0]!.key} ${sets.length}`;

/** An index card for every series. Only those near the window exist, because some languages have 450 sets. */
export const SeriesList = ({ series }: { series: readonly Series[] }) => {
  const box = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  const rowHeight = useWide() ? 53 : 62;
  const cards = useWindowVirtualizer({
    count: series.length,
    getItemKey: (index) => keyOf(series[index]!),
    estimateSize: (index) => heights.get(keyOf(series[index]!)) ?? 48 + rowHeight * series[index]!.sets.length,
    measureElement: (element, _entry, { indexFromElement }) => {
      const { height } = element.getBoundingClientRect();
      heights.set(keyOf(series[indexFromElement(element)]!), height);
      return height;
    },
    gap: 22,
    overscan: 1,
    scrollMargin: top,
    initialOffset: () => router.scrollOf(router.place()),
  });
  useLayoutEffect(() => setTop(Math.round(box.current!.getBoundingClientRect().top + scrollY)));

  return (
    <div ref={box} className={css.list} style={{ height: cards.getTotalSize() }}>
      {cards.getVirtualItems().map(({ key, index, start }) => {
        const { name, sets } = series[index]!;
        return (
          <div
            key={key}
            ref={cards.measureElement}
            data-index={index}
            className={css.series}
            style={{ transform: `translateY(${start - top}px)` }}
          >
            <Paper title={name} aside={sets.length === 1 ? '1 Set' : `${sets.length} Sets`}>
              <List>
                {sets.map((set) => (
                  <SetRow key={set.key} set={set} />
                ))}
              </List>
            </Paper>
          </div>
        );
      })}
    </div>
  );
};

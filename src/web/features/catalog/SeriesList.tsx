import { useLayoutEffect, useRef, useState } from 'react';
import type { SetInfo } from '#shared/api.ts';
import { cardsText, productsText } from '#shared/counts.ts';
import { formatDay } from '#shared/days.ts';
import { setName } from '#shared/names.ts';
import { router, setPath } from '../../app/router.ts';
import { useWide } from '../../app/screen.ts';
import { List, Row } from '../../ui/List.tsx';
import { rememberHeights, useLongList } from '../../ui/longList.ts';
import { Paper } from '../../ui/Paper.tsx';
import { Progress } from '../../ui/Progress.tsx';
import css from './SeriesList.module.css';

const SetRow = ({ set }: { set: SetInfo }) => {
  const { key, code, released, prints, ownedPrints, products, ownedProducts } = set;
  const own = ownedProducts > 0 && `${ownedProducts} von ${productsText(products)}${products === 1 ? '' : 'n'}`;
  // A set that has only products, such as one that is announced, counts them where others count cards.
  const all = prints > 0 ? cardsText(prints) : own || productsText(products);
  return (
    <Row
      title={setName(set)}
      detail={[code, released && formatDay(released), prints > 0 && own].filter(Boolean).join(', ')}
      value={
        <span className={css.count}>
          {ownedPrints > 0 ? `${ownedPrints} von ${prints}` : all}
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

const heights = rememberHeights('series');
const keyOf = ({ sets }: Series) => `${innerWidth} ${sets[0]!.key} ${sets.length}`;

/** An index card for every series. Only those near the window exist, because some languages have 450 sets. */
export const SeriesList = ({ series }: { series: readonly Series[] }) => {
  const box = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  const rowHeight = useWide() ? 53 : 62;
  const cards = useLongList({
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

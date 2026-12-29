import { useWindowVirtualizer } from '@tanstack/react-virtual';
import { useLayoutEffect, useState } from 'react';
import type { PrintSummary } from '#shared/card.ts';
import { cardName } from '#shared/names.ts';
import { cardPath, router } from '../../app/router.ts';
import { CardPicture } from '../../ui/CardPicture.tsx';
import { cx } from '../../ui/cx.ts';
import { Link } from '../../ui/Link.tsx';
import { usePictureGrid } from '../../ui/usePictureGrid.ts';
import css from './CardGrid.module.css';

/** Height of the line below a picture, with the distance to the next one. */
const CAPTION = 38;

const Tile = ({ print, pieces, width }: { print: PrintSummary; pieces: number; width: number }) => {
  const { key, game, image, number } = print;
  const name = cardName(print);
  return (
    <Link
      to={cardPath(key)}
      className={cx(css.tile, pieces === 0 && css.missing)}
      aria-label={[name, number, pieces > 0 ? `${pieces} vorhanden` : 'fehlt'].filter(Boolean).join(', ')}
    >
      <CardPicture game={game} image={image} name={name} width={width} />
      <span className={css.caption}>
        <span>{number?.split('/')[0] ?? name}</span>
        {pieces > 0 && <strong>{`${pieces} ×`}</strong>}
      </span>
    </Link>
  );
};

export interface CardGridProps {
  prints: readonly PrintSummary[];
  /** Number of own pieces by key of the print. */
  pieces: ReadonlyMap<string, number>;
}

/** Cards side by side. Only the lines near the window exist, because sets have up to 900 cards. */
export const CardGrid = ({ prints, pieces }: CardGridProps) => {
  const [box, setBox] = useState<HTMLElement | null>(null);
  const { perLine, width } = usePictureGrid(box);
  const height = Math.round((width * 88) / 63) + CAPTION;
  const [top, setTop] = useState(0);
  const lines = useWindowVirtualizer({
    count: Math.ceil(prints.length / perLine),
    estimateSize: () => height,
    overscan: 4,
    scrollMargin: top,
    initialOffset: () => router.scrollOf(router.place()),
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: all lines have another height now
  useLayoutEffect(() => lines.measure(), [lines, height]);
  useLayoutEffect(() => {
    if (box) setTop(Math.round(box.getBoundingClientRect().top + scrollY));
  });

  return (
    <div className={css.grid}>
      <div ref={setBox} style={{ height: lines.getTotalSize() }}>
        {lines.getVirtualItems().map(({ key, index, start }) => (
          <div key={key} className={css.line} style={{ transform: `translateY(${start - top}px)` }}>
            {prints.slice(index * perLine, (index + 1) * perLine).map((print) => (
              <Tile key={print.key} print={print} pieces={pieces.get(print.key) ?? 0} width={width} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
};

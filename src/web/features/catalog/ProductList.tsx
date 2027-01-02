import type { Ref } from 'react';
import type { PrintSummary } from '#shared/card.ts';
import { productsText } from '#shared/counts.ts';
import { numberWord } from '#shared/products.ts';
import { cardPath } from '../../app/router.ts';
import { CardRow } from '../../ui/CardRow.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { WorthOf } from '../collection/Worth.tsx';
import { useWindowRows } from '../reports/windowRows.ts';
import css from './ProductList.module.css';

export interface ProductListProps {
  prints: readonly PrintSummary[];
  /** The language the page is about, when the products exist in several. */
  lang: string | null;
  /** Number of own pieces by key of the print. */
  pieces: ReadonlyMap<string, number>;
  ref?: Ref<HTMLDivElement>;
}

/** The sealed products of a set. Only the rows near the window exist, because some sets have hundreds of them. */
export const ProductList = ({ prints, lang, pieces, ref }: ProductListProps) => {
  const { box, visible, style } = useWindowRows<HTMLUListElement>({
    name: 'products',
    count: prints.length,
    size: 84,
    keyOf: (index) => prints[index]!.key,
  });
  return (
    <div ref={ref} className={css.products}>
      <Paper title={productsText(prints.length)}>
        <ul ref={box} style={style}>
          {visible.map((index) => {
            const print = prints[index]!;
            const variant = print.variants.find(({ isDefault }) => isDefault) ?? print.variants[0]!;
            const owned = pieces.get(print.key) ?? 0;
            return (
              <CardRow
                key={print.key}
                card={{ ...print, lang: lang ?? print.lang }}
                detail={owned > 0 && <strong className={css.owned}>{`${numberWord(owned, print)} im Besitz`}</strong>}
                value={<WorthOf price={variant.price} />}
                to={cardPath(print.key)}
              />
            );
          })}
        </ul>
      </Paper>
    </div>
  );
};

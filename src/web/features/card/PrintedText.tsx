import type { CardTextBlock, PrintDetail, VariantInfo } from '#shared/card.ts';
import { useGame } from '../../app/queries.ts';
import { Paper } from '../../ui/Paper.tsx';
import { Facts } from './Facts.tsx';
import { cardFacts } from './facts.ts';
import css from './PrintedText.module.css';

const Block = ({ kind, title, cost, value, text }: CardTextBlock) => (
  <div className={css.block} data-kind={kind}>
    {(title || value) && (
      <h3>
        <span>{title}</span>
        {value && <span className={css.value}>{value}</span>}
      </h3>
    )}
    {cost && <p className={css.note}>{cost}</p>}
    {text && <p className={css.text}>{text}</p>}
  </div>
);

export interface PrintedTextProps {
  print: PrintDetail;
  variant: VariantInfo;
}

/** What is printed on the card, in its language, and what is known about it. Of a product there is only the latter. */
export const PrintedText = ({ print, variant }: PrintedTextProps) => {
  const game = useGame(print.game);
  const facts = cardFacts(print, game);
  // With several variants the choice names it already.
  if (print.variants.length === 1 && !print.product) facts.push({ label: 'Variante', value: variant.label });
  const blocks = print.text?.blocks ?? [];
  return (
    <Paper title={print.product ? 'Über das Produkt' : 'Auf der Karte'}>
      {blocks.length > 0 && (
        <div className={css.blocks} lang={print.lang}>
          {blocks.map((block, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the text of a card never changes its order
            <Block key={i} {...block} />
          ))}
        </div>
      )}
      <Facts facts={facts} />
    </Paper>
  );
};

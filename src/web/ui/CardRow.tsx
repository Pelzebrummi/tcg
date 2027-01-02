import type { ReactNode } from 'react';
import type { CardFacts } from '#shared/card.ts';
import { cardName } from '#shared/names.ts';
import { CardPicture } from './CardPicture.tsx';
import css from './CardRow.module.css';
import { LangBadge } from './LangBadge.tsx';
import { Row, type RowProps } from './List.tsx';

export interface CardRowProps extends Pick<RowProps, 'to' | 'onClick' | 'value' | 'caret' | 'action' | 'as'> {
  card: Pick<CardFacts, 'game' | 'product' | 'lang' | 'name' | 'nameAlt' | 'number' | 'image'>;
  /** Picture of the variant when it has its own. */
  image?: string | null;
  /** After the language and the number, for example the variant and condition. */
  detail?: ReactNode;
}

/** A card or a product in a list: picture, name, language, number. */
export const CardRow = ({ card, image = card.image, detail, caret = false, ...rest }: CardRowProps) => (
  <Row
    {...rest}
    caret={caret}
    leading={<CardPicture game={card.game} product={card.product} image={image} name={cardName(card)} width={46} />}
    title={cardName(card)}
    detail={
      <span className={css.detail}>
        <LangBadge game={card.game} lang={card.lang} />
        <span>
          {card.number}
          {card.number && detail && ', '}
          {detail}
        </span>
      </span>
    }
  />
);

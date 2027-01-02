import type { Ref } from 'react';
import type { PrintSummary } from '#shared/card.ts';
import { cardName } from '#shared/names.ts';
import { numberWord } from '#shared/products.ts';
import { CardPicture } from '../../ui/CardPicture.tsx';
import { LangBadge } from '../../ui/LangBadge.tsx';
import css from './CardHead.module.css';
import { placeOf } from './draft.ts';

export interface CardHeadProps {
  card: Pick<PrintSummary, 'game' | 'product' | 'name' | 'nameAlt' | 'set' | 'number' | 'rarity' | 'image'>;
  lang: string;
  image?: string | null;
  /** Copies the owner already has. */
  owned?: number;
  pictureRef?: Ref<HTMLDivElement>;
}

export const ownedNote = (owned: number, card: Pick<PrintSummary, 'product'>): string =>
  `Du hast schon ${numberWord(owned, card)} davon`;

/** Everything that is printed on a card to tell it from others. */
export const CardLines = ({ card, lang, owned = 0 }: Pick<CardHeadProps, 'card' | 'lang' | 'owned'>) => (
  <div className={css.text}>
    <h3>{cardName(card)}</h3>
    {card.nameAlt && <p>{card.name}</p>}
    <p>
      <LangBadge game={card.game} lang={lang} /> {placeOf(card)}
    </p>
    {card.rarity && <p>{card.rarity}</p>}
    {owned > 0 && <p className={css.owned}>{ownedNote(owned, card)}</p>}
  </div>
);

/** The card a form is about, with everything needed to compare it with the one in the hand. */
export const CardHead = ({ card, lang, image, owned, pictureRef }: CardHeadProps) => (
  <div className={css.head}>
    <div ref={pictureRef}>
      <CardPicture
        game={card.game}
        product={card.product}
        image={image ?? card.image}
        name={cardName(card)}
        width={96}
        eager
      />
    </div>
    <CardLines card={card} lang={lang} owned={owned} />
  </div>
);

import type { ReactNode } from 'react';
import type { CardFacts } from '#shared/card.ts';
import { fullSetName } from '#shared/names.ts';
import { PRODUCT_NAMES } from '#shared/products.ts';
import { useGame } from '../../app/queries.ts';
import { setPath } from '../../app/router.ts';
import { Link } from '../../ui/Link.tsx';
import css from './Caption.module.css';

export interface CaptionProps {
  card: Pick<CardFacts, 'game' | 'product' | 'set' | 'number' | 'rarity'>;
  langs: readonly string[];
  /** A card entered by hand belongs to no set of the catalogue. */
  isManual?: boolean;
  /** More lines about the card, for example how many one has. */
  children?: ReactNode;
}

/** The label below the picture: from which set the card is and how to find it there. */
export const Caption = ({ card, langs, isManual, children }: CaptionProps) => {
  const { game, product, set, number, rarity } = card;
  const { languages } = useGame(game);
  const names = langs.map((lang) => languages.find(({ code }) => code === lang)?.name ?? lang);
  return (
    <div className={css.caption}>
      <p className={css.set}>
        {isManual ? fullSetName(set) : <Link to={setPath(set.key)}>{fullSetName(set)}</Link>}
        {number && `, ${number}`}
      </p>
      <p>{[...names, product ? PRODUCT_NAMES[product] : rarity].filter(Boolean).join(', ')}</p>
      {children}
    </div>
  );
};

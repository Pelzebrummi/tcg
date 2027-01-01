import type { ScanCandidate } from '#shared/api.ts';
import { cardName, setName } from '#shared/names.ts';
import { useWide } from '../../app/screen.ts';
import { CardPicture } from '../../ui/CardPicture.tsx';
import { LangBadge } from '../../ui/LangBadge.tsx';
import type { AddRequest } from '../entry/draft.ts';
import css from './Candidates.module.css';

export interface CandidatesProps {
  candidates: readonly ScanCandidate[];
  /** Language read from the card. */
  lang: string | null;
  onPick: (card: AddRequest) => void;
}

/** Cards that look like the photo, most similar first. */
export const Candidates = ({ candidates, lang, onPick }: CandidatesProps) => {
  const wide = useWide();
  return (
    <ul className={css.grid}>
      {candidates.map(({ print, variantKey }) => {
        const variant = print.variants.find(({ key }) => key === variantKey);
        const isRead = lang !== null && print.langs.includes(lang);
        return (
          <li key={print.key}>
            <button type="button" onClick={() => onPick({ printKey: print.key, variantKey, lang })}>
              <CardPicture
                game={print.game}
                image={variant?.image ?? print.image}
                name={cardName(print)}
                width={wide ? 240 : 128}
                eager
              />
              <strong>{cardName(print)}</strong>
              <span>
                <LangBadge game={print.game} lang={isRead ? lang : print.lang} /> {print.number}
              </span>
              <span className={css.set}>{setName(print.set)}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
};

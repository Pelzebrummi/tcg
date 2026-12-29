import { useEffect, useRef } from 'react';
import type { PrintSummary } from '#shared/card.ts';
import { useKept, useWide } from '../../app/screen.ts';
import { Button } from '../../ui/Button.tsx';
import { SearchBox } from '../catalog/SearchBox.tsx';
import { SearchResults } from '../catalog/SearchResults.tsx';
import { type SearchWish, useCardSearch } from '../catalog/search.ts';
import type { AddRequest } from '../entry/draft.ts';
import css from './SearchPage.module.css';

export interface SearchPageProps {
  /** The photo. */
  id: string;
  onPick: (card: AddRequest) => void;
  onManual: () => void;
}

/** Finds the card of a photo by its name, set or number. */
export const SearchPage = ({ id, onPick, onManual }: SearchPageProps) => {
  const wide = useWide();
  // Whoever comes back from a card that was not the right one goes on with the same results.
  const [typed, setTyped] = useKept<Partial<SearchWish>>(`search-${id}`, {});
  const search = useCardSearch(typed);
  useEffect(() => setTyped(search.wish), [search.wish, setTyped]);
  const box = useRef<HTMLElement>(null);
  /** The keyboard of the phone covers half of the sheet. The photo makes way, so that some results stay visible. */
  const makeRoom = () => {
    const isCalm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!wide) box.current!.scrollIntoView({ behavior: isCalm ? 'auto' : 'smooth' });
  };
  const pick = ({ key }: PrintSummary) => onPick({ printKey: key, lang: search.wish.lang || null });
  const manual = <Button onClick={onManual}>Selbst eintragen</Button>;
  return (
    <>
      <search ref={box} className={css.box} onFocus={makeRoom}>
        <SearchBox search={search} autoFocus={wide} />
      </search>
      <div className={css.below}>
        {search.wish.q.trim() === '' ? (
          <div className={css.otherwise}>
            <p>Die Karte steht nicht im Katalog?</p>
            {manual}
          </div>
        ) : (
          <SearchResults search={search} onPick={pick} otherwise={manual} />
        )}
      </div>
    </>
  );
};

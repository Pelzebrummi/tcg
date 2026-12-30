import type { ReactNode, RefObject } from 'react';
import { useWide } from '../../app/screen.ts';
import { Screen, type ScreenProps } from '../../ui/Screen.tsx';
import { startOver } from '../../ui/startOver.ts';
import { useResultKeys } from './keys.ts';
import { SearchBox } from './SearchBox.tsx';
import css from './SearchFrame.module.css';
import { SearchResults, type SearchResultsProps } from './SearchResults.tsx';

export interface SearchFrameProps extends SearchResultsProps, Pick<ScreenProps, 'title' | 'back'> {
  field: RefObject<HTMLInputElement | null>;
  /** Shown instead of the results as long as nothing is typed. */
  start: ReactNode;
  /** Above the results. */
  before?: ReactNode;
  /** Sheets of the screen. */
  children: ReactNode;
}

/** A screen that searches for cards. The search stays in view, and the arrow keys lead through the results. */
export const SearchFrame = ({
  title,
  back,
  search,
  field,
  start,
  before,
  onPick,
  pathOf,
  onAdd,
  otherwise,
  children,
}: SearchFrameProps) => {
  const wide = useWide();
  const { ref, onKeyDown } = useResultKeys(field, (index) => onAdd?.(search.prints![index]!));
  const change: typeof search.change = (changes) => {
    startOver(ref.current);
    search.change(changes);
  };
  return (
    <Screen
      title={title}
      back={back}
      width="reading"
      pinned={
        // biome-ignore lint/a11y/noStaticElementInteractions: passes on the arrow keys of the field inside
        <div onKeyDown={onKeyDown}>
          <SearchBox ref={field} search={{ ...search, change }} autoFocus={wide} />
        </div>
      }
    >
      {before}
      {search.wish.q.trim() === '' ? (
        start
      ) : (
        // biome-ignore lint/a11y/noStaticElementInteractions: passes on the arrow keys of the rows inside
        <div ref={ref} className={css.results} onKeyDown={onKeyDown}>
          <SearchResults search={search} onPick={onPick} pathOf={pathOf} onAdd={onAdd} otherwise={otherwise} />
        </div>
      )}
      {children}
    </Screen>
  );
};

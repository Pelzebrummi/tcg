import { type ReactNode, useEffect, useRef } from 'react';
import type { PrintSummary } from '#shared/card.ts';
import { setName } from '#shared/names.ts';
import { CardRow } from '../../ui/CardRow.tsx';
import { cx } from '../../ui/cx.ts';
import { List } from '../../ui/List.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { Amount } from '../../ui/Price.tsx';
import { EmptyState, ErrorState, Waiting } from '../../ui/states.tsx';
import css from './SearchResults.module.css';
import type { CardSearch } from './search.ts';

/** Calls `more` shortly before the end of the list comes into view. */
const End = ({ more }: { more: () => void }) => {
  const place = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const watcher = new IntersectionObserver(([entry]) => entry!.isIntersecting && more(), { rootMargin: '900px' });
    watcher.observe(place.current!);
    return () => watcher.disconnect();
  }, [more]);
  return <div ref={place} />;
};

const ownedText = (owned: number) => (owned === 1 ? 'eine im Besitz' : `${owned} im Besitz`);

export interface SearchResultsProps {
  search: CardSearch;
  onPick: (print: PrintSummary) => void;
  /** Shown below the text when nothing was found, for example a button to enter the card by hand. */
  otherwise?: ReactNode;
}

/** Results of a card search. A tap picks a card. */
export const SearchResults = ({ search, onPick, otherwise }: SearchResultsProps) => {
  const { wish, prints, isStale, error, retry, more } = search;
  if (error && !prints) return <ErrorState error={error} onRetry={retry} />;
  if (!prints) return <Waiting />;
  if (prints.length === 0) {
    return (
      <EmptyState
        title="Nichts gefunden"
        text={
          wish.q.trim()
            ? `Zu „${wish.q.trim()}“ gibt es im Katalog keine Karte. Oft hilft ein kürzerer Name oder nur die Nummer.`
            : 'Dafür gibt es im Katalog noch keine Karten.'
        }
        action={otherwise}
      />
    );
  }
  return (
    <div className={cx(isStale && css.stale)} aria-busy={isStale}>
      <Paper>
        <List>
          {prints.map((print) => {
            const variant = print.variants.find(({ isDefault }) => isDefault) ?? print.variants[0];
            return (
              <CardRow
                key={print.key}
                card={print}
                detail={
                  <>
                    {setName(print.set)}
                    {print.owned > 0 && <strong className={css.owned}>{`, ${ownedText(print.owned)}`}</strong>}
                  </>
                }
                value={<Amount cents={variant?.price.value ?? null} />}
                onClick={() => onPick(print)}
              />
            );
          })}
        </List>
      </Paper>
      {more && <End more={more} />}
    </div>
  );
};

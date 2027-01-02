import { PlusIcon } from '@phosphor-icons/react/Plus';
import { type ReactNode, useEffect, useRef } from 'react';
import type { PrintSummary } from '#shared/card.ts';
import { cardName, setName } from '#shared/names.ts';
import { numberWord } from '#shared/products.ts';
import { IconButton } from '../../ui/Button.tsx';
import { CardRow } from '../../ui/CardRow.tsx';
import { cx } from '../../ui/cx.ts';
import { List } from '../../ui/List.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { ErrorState, Waiting } from '../../ui/states.tsx';
import { WorthOf } from '../collection/Worth.tsx';
import { NoCards } from './NoCards.tsx';
import css from './SearchResults.module.css';
import type { CardSearch, SearchWish } from './search.ts';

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

const NOTHING: Record<SearchWish['kind'], [missing: string, hint: string, kind: string]> = {
  '': ['nichts', 'ein kürzerer Name oder nur die Nummer', 'Karten'],
  card: ['keine Karte', 'ein kürzerer Name oder nur die Nummer', 'Karten'],
  product: ['kein Produkt', 'ein kürzerer Name', 'Produkte'],
};

/** Why there are no results, and what to do about it. */
const nothingText = ({ q, kind }: SearchWish): string => {
  const [missing, hint, all] = NOTHING[kind];
  return q.trim()
    ? `Zu „${q.trim()}“ gibt es im Katalog ${missing}. Oft hilft ${hint}.`
    : `Dafür gibt es im Katalog noch keine ${all}.`;
};

export interface SearchResultsProps {
  search: CardSearch;
  onPick: (print: PrintSummary) => void;
  /** The screen a hit leads to. It is a link then, which also opens in a new tab. */
  pathOf?: (print: PrintSummary) => string;
  /** Puts a plus at the end of every row that adds the card without opening it. */
  onAdd?: (print: PrintSummary) => void;
  /** Shown below the text when nothing was found, for example a button to enter the card by hand. */
  otherwise?: ReactNode;
}

/** Results of a card search. A tap picks a card. */
export const SearchResults = ({ search, onPick, pathOf, onAdd, otherwise }: SearchResultsProps) => {
  const { wish, prints, isStale, error, retry, more, moreError } = search;
  if (error && !prints) return <ErrorState error={error} onRetry={retry} />;
  // An empty result of the text before says nothing about this one.
  if (!prints || (prints.length === 0 && isStale)) return <Waiting />;
  if (prints.length === 0) {
    return <NoCards game={wish.game} title="Nichts gefunden" text={nothingText(wish)} action={otherwise} />;
  }
  return (
    <div className={cx(isStale && css.stale)} aria-busy={isStale}>
      <Paper>
        <List>
          {prints.map((print) => {
            const variant = print.variants.find(({ isDefault }) => isDefault) ?? print.variants[0]!;
            return (
              <CardRow
                key={print.key}
                // With the language that was asked for, when the card is printed in several.
                card={{ ...print, lang: print.langs.includes(wish.lang) ? wish.lang : print.lang }}
                detail={
                  <>
                    {setName(print.set)}
                    {print.owned > 0 && (
                      <strong className={css.owned}>{`, ${numberWord(print.owned, print)} im Besitz`}</strong>
                    )}
                  </>
                }
                value={<WorthOf price={variant.price} />}
                to={pathOf?.(print)}
                onClick={() => onPick(print)}
                action={
                  onAdd && (
                    <IconButton
                      label={`${cardName(print)} hinzufügen`}
                      icon={<PlusIcon size={20} weight="bold" aria-hidden />}
                      onClick={() => onAdd(print)}
                    />
                  )
                }
              />
            );
          })}
        </List>
      </Paper>
      {more && (moreError ? <ErrorState error={moreError} onRetry={more} /> : <End more={more} />)}
    </div>
  );
};

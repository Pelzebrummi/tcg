import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import type { SearchResult } from '#shared/api.ts';
import type { PrintSummary } from '#shared/card.ts';
import type { Kind } from '#shared/products.ts';
import { api } from '../../app/api.ts';
import { useKept } from '../../app/screen.ts';

/** What someone is looking for. Empty strings do not narrow anything down. */
export interface SearchWish {
  /** Name in any language, set, set code and number in any mix: "glurak 151", "POR 12". */
  q: string;
  kind: Kind | '';
  game: string;
  lang: string;
  /** Key of a set. */
  set: string;
}

export interface CardSearch {
  wish: SearchWish;
  change: (changes: Partial<SearchWish>) => void;
  /** All results so far. Undefined until the first answer. */
  prints: PrintSummary[] | undefined;
  /** The results belong to an earlier wish, because the answer is still on its way. */
  isStale: boolean;
  error: Error | null;
  retry: () => void;
  /** Fetches the next results. Undefined when there are no more, and while they are on their way. */
  more: (() => void) | undefined;
  /** Why the next results did not arrive. */
  moreError: Error | null;
}

/** Waits until the value has not changed for a moment. */
const useSettled = <T>(value: T, ms: number): T => {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
};

const ANYTHING: SearchWish = { q: '', kind: '', game: '', lang: '', set: '' };

const useResults = (wish: SearchWish, setWish: (change: (current: SearchWish) => SearchWish) => void): CardSearch => {
  const text = useSettled(wish.q.trim(), 140);
  const asked = { ...wish, q: text };
  const { data, error, isPlaceholderData, refetch, ...next } = useInfiniteQuery({
    queryKey: ['search', asked],
    queryFn: ({ pageParam, signal }) => {
      const query = new URLSearchParams({ offset: String(pageParam) });
      for (const [name, value] of Object.entries(asked)) if (value) query.set(name, value);
      return api.get<SearchResult>(`/api/catalog/search?${query}`, { signal });
    },
    initialPageParam: 0,
    getNextPageParam: ({ next }) => next,
    placeholderData: keepPreviousData,
  });
  const prints = useMemo(() => data?.pages.flatMap((page) => page.prints), [data]);
  return {
    wish,
    change: (changes) => setWish((current) => ({ ...current, ...changes })),
    prints,
    isStale: isPlaceholderData || text !== wish.q.trim(),
    error,
    retry: () => void refetch(),
    more: next.hasNextPage && !next.isFetchingNextPage ? () => void next.fetchNextPage() : undefined,
    moreError: next.isFetchNextPageError ? error : null,
  };
};

/** Searches the catalogue while typing. */
export const useCardSearch = (start: Partial<SearchWish> = {}): CardSearch =>
  useResults(...useState<SearchWish>({ ...ANYTHING, ...start }));

/** The same for a screen of its own: what was typed is still there after going back to it. */
export const useKeptCardSearch = (start: Partial<SearchWish> = {}): CardSearch => {
  const [kept, setWish] = useKept<SearchWish>('search', { ...ANYTHING, ...start });
  // The version before an update may have kept it, without what has been added since.
  return useResults({ ...ANYTHING, ...kept }, setWish);
};

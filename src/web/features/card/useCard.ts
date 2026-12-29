import { type InfiniteData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { SearchResult, SetAnswer } from '#shared/api.ts';
import type { PrintSummary } from '#shared/card.ts';
import { printQuery, queryClient } from '../../app/queries.ts';

/** What the search results or the set that led here already said about the card. */
const known = (printKey: string): PrintSummary | undefined => {
  const searches = queryClient.getQueriesData<InfiniteData<SearchResult>>({ queryKey: ['search'] });
  const sets = queryClient.getQueriesData<SetAnswer>({ queryKey: ['sets', 'cards'] });
  const lists = [
    ...searches.flatMap(([, found]) => found?.pages.map(({ prints }) => prints) ?? []),
    ...sets.map(([, prints]) => prints ?? []),
  ];
  for (const prints of lists) {
    const print = prints.find(({ key }) => key === printKey);
    if (print) return print;
  }
};

/** A card of the catalogue. Its picture, name and price are often there at once, `detail` follows. */
export const useCard = (printKey: string) => {
  const { data: detail, error, refetch } = useQuery(printQuery(printKey));
  const [summary] = useState(() => known(printKey));
  return { print: detail ?? summary, detail, error, reload: () => void refetch() };
};

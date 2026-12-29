import { queryOptions } from '@tanstack/react-query';
import type { SetAnswer, SetInfo } from '#shared/api.ts';
import type { PrintDetail, SetRef } from '#shared/card.ts';
import { fold } from '#shared/text.ts';
import { api, withQuery } from '../../app/api.ts';
import { queryClient, useSettings } from '../../app/queries.ts';
import { usePreference } from '../../app/screen.ts';

// Changes of the collection reload every query whose key starts with 'sets'.

/** Sets of a game with cards in this language, newest first. */
export const setsQuery = (game: string, lang: string) =>
  queryOptions({
    queryKey: ['sets', 'list', game, lang],
    queryFn: ({ signal }) => api.get<SetInfo[]>(withQuery('/api/catalog/sets', { game, lang }), { signal }),
  });

/** All cards of a set by number. */
export const setCardsQuery = (key: string) =>
  queryOptions({
    queryKey: ['sets', 'cards', key],
    queryFn: ({ signal }) => api.get<SetAnswer>(withQuery('/api/catalog/set', { key }), { signal }),
  });

/** The language of the sets of a game. Their list and the page of a set share the choice, so both count the same cards. */
export const useSetLang = (game: string): [lang: string | undefined, choose: (lang: string) => void] => {
  const { preferredLang } = useSettings();
  const [langs, setLangs] = usePreference<Record<string, string>>('sets-lang', {});
  return [langs[game] ?? preferredLang[game], (lang) => setLangs({ ...langs, [game]: lang })];
};

/** What a screen before has already loaded about a set, so that its page has a name from the start. */
export const knownSet = (key: string): SetRef | undefined => {
  const lists = queryClient.getQueriesData<SetInfo[]>({ queryKey: ['sets', 'list'] });
  const prints = queryClient.getQueriesData<PrintDetail>({ queryKey: ['print'] });
  return [...lists.flatMap(([, sets]) => sets ?? []), ...prints.flatMap(([, print]) => print?.set ?? [])].find(
    (set) => set.key === key,
  );
};

/** Sets whose names, code or series contain every word of the text. */
export const searchSets = (sets: readonly SetInfo[], text: string): readonly SetInfo[] => {
  const words = fold(text).split(' ');
  return sets.filter(({ name, nameAlt, code, series }) => {
    const about = fold([name, nameAlt, code, series].join(' '));
    return words.every((word) => about.includes(word));
  });
};

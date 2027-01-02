import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useMemo, useRef } from 'react';
import type { SetInfo } from '#shared/api.ts';
import { useGames } from '../../app/queries.ts';
import { useKept, usePreference } from '../../app/screen.ts';
import { useBack } from '../../app/useBack.ts';
import { Chip } from '../../ui/Chip.tsx';
import { cx } from '../../ui/cx.ts';
import { SearchField, Select } from '../../ui/fields.tsx';
import { Screen } from '../../ui/Screen.tsx';
import { startOver } from '../../ui/startOver.ts';
import { EmptyState, ErrorState, Waiting } from '../../ui/states.tsx';
import { NoCards } from './NoCards.tsx';
import { SeriesList } from './SeriesList.tsx';
import css from './SetsScreen.module.css';
import { searchSets, setsQuery, useSetLang } from './sets.ts';

/** All sets of a game in one language, and how far the own collection has got with them. */
export default function SetsScreen() {
  const back = useBack();
  const games = useGames();
  const [gameId, setGame] = usePreference('sets-game', games[0]!.id);
  const [text, setText] = useKept('search', '');
  const [onlyStarted, setOnlyStarted] = useKept('started', false);
  const list = useRef<HTMLDivElement>(null);
  /** Every choice shows its sets from the newest one. */
  const choose =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      startOver(list.current);
      set(value);
    };

  const game = games.find(({ id }) => id === gameId) ?? games[0]!;
  const { languages } = game;
  const [wanted, setLang] = useSetLang(game.id);
  const { code: lang, name: langName } = languages.find(({ code }) => code === wanted) ?? languages[0]!;
  const { data, error, refetch, isPlaceholderData } = useQuery({
    ...setsQuery(game.id, lang),
    placeholderData: keepPreviousData,
  });
  const series = useMemo(() => {
    const isShown = ({ ownedPrints, ownedProducts }: SetInfo) => !onlyStarted || ownedPrints + ownedProducts > 0;
    const started = data?.filter(isShown) ?? [];
    const bySeries = Map.groupBy(searchSets(started, text), (set) => set.series ?? 'Weitere Sets');
    return [...bySeries].map(([name, sets]) => ({ name, sets }));
  }, [data, onlyStarted, text]);

  return (
    <Screen
      title="Sets"
      back={back}
      width="reading"
      pinned={
        <>
          <SearchField value={text} onChange={choose(setText)} placeholder="Set suchen" />
          <div className={css.choices}>
            <div>
              {games.length > 1 && (
                <Select
                  label="Spiel"
                  value={game.id}
                  onChange={choose(setGame)}
                  options={games.map(({ id, name }) => ({ value: id, label: name }))}
                />
              )}
              <Select
                label="Sprache"
                value={lang}
                onChange={choose(setLang)}
                options={languages.map(({ code, name }) => ({ value: code, label: name }))}
              />
            </div>
            <Chip active={onlyStarted} onClick={() => choose(setOnlyStarted)(!onlyStarted)}>
              Nur angefangene
            </Chip>
          </div>
        </>
      }
    >
      {!data ? (
        error ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : (
          <Waiting />
        )
      ) : series.length > 0 ? (
        <div ref={list} className={cx(css.list, isPlaceholderData && css.stale)} aria-busy={isPlaceholderData}>
          <SeriesList series={series} />
        </div>
      ) : text.trim() ? (
        <EmptyState
          title="Kein Set gefunden"
          text={`Zu „${text.trim()}“ passt kein Set. Vielleicht gibt es das Set in einer anderen Sprache.`}
        />
      ) : onlyStarted ? (
        <EmptyState
          title="Noch kein Set angefangen"
          text={`Sobald du eine Karte oder ein Produkt auf ${langName} hast, steht das Set hier.`}
        />
      ) : (
        <NoCards game={game.id} title="Noch keine Sets" text="Für diese Sprache gibt es im Katalog noch keine Sets." />
      )}
    </Screen>
  );
}

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useMemo, useRef } from 'react';
import { useGames, useSettings } from '../../app/queries.ts';
import { useKept, usePreference } from '../../app/screen.ts';
import { useBack } from '../../app/useBack.ts';
import { Chip } from '../../ui/Chip.tsx';
import { cx } from '../../ui/cx.ts';
import { SearchField, Select } from '../../ui/fields.tsx';
import { Screen } from '../../ui/Screen.tsx';
import { EmptyState, ErrorState, Waiting } from '../../ui/states.tsx';
import { SeriesList } from './SeriesList.tsx';
import css from './SetsScreen.module.css';
import { searchSets, setsQuery } from './sets.ts';
import { startOver } from './startOver.ts';

/** All sets of a game in one language, and how far the own collection has got with them. */
export default function SetsScreen() {
  const back = useBack();
  const games = useGames();
  const { preferredLang } = useSettings();
  const [gameId, setGame] = usePreference('sets-game', games[0]!.id);
  const [langs, setLangs] = usePreference<Record<string, string>>('sets-lang', {});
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
  const wanted = langs[game.id] ?? preferredLang[game.id];
  const { code: lang, name: langName } = languages.find(({ code }) => code === wanted) ?? languages[0]!;
  const { data, error, refetch, isPlaceholderData } = useQuery({
    ...setsQuery(game.id, lang),
    placeholderData: keepPreviousData,
  });
  const series = useMemo(() => {
    const started = data?.filter(({ ownedPrints }) => !onlyStarted || ownedPrints > 0) ?? [];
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
                onChange={choose((code) => setLangs({ ...langs, [game.id]: code }))}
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
          text={`Sobald du eine Karte auf ${langName} hast, steht ihr Set hier.`}
        />
      ) : (
        <EmptyState title="Noch keine Sets" text="Für diese Sprache gibt es im Katalog noch keine Karten." />
      )}
    </Screen>
  );
}

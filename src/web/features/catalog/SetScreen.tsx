import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import type { PrintSummary } from '#shared/card.ts';
import { setName } from '#shared/names.ts';
import { ApiFailure } from '../../app/api.ts';
import { useCollection, useGame } from '../../app/queries.ts';
import { router, usePlace } from '../../app/router.ts';
import { useKept } from '../../app/screen.ts';
import { Button } from '../../ui/Button.tsx';
import { Select } from '../../ui/fields.tsx';
import { TabbedPaper } from '../../ui/Paper.tsx';
import { Screen } from '../../ui/Screen.tsx';
import { EmptyState, ErrorState, Waiting } from '../../ui/states.tsx';
import { CardGrid } from './CardGrid.tsx';
import { SetHead } from './SetHead.tsx';
import css from './SetScreen.module.css';
import { knownSet, setCardsQuery, useSetLang } from './sets.ts';

const CHOICES = [
  { id: 'all', label: 'Alle' },
  { id: 'owned', label: 'Vorhandene' },
  { id: 'missing', label: 'Fehlende' },
] as const;
type Choice = (typeof CHOICES)[number]['id'];

const SetCards = ({ setKey, cards: all }: { setKey: string; cards: readonly PrintSummary[] }) => {
  const { rows } = useCollection();
  const [choice, setChoice] = useKept<Choice>('choice', 'all');
  const { game } = all[0]!;
  const [wanted, setLang] = useSetLang(game);
  const languages = useGame(game).languages.filter(({ code }) => all.some(({ langs }) => langs.includes(code)));
  // In Cyberpunk the same print exists in several languages. Then the page shows one of them, like the list before it.
  const lang = languages.length > 1 ? (languages.find(({ code }) => code === wanted) ?? languages[0]!).code : null;
  const cards = lang ? all.filter(({ langs }) => langs.includes(lang)) : all;
  const own = useMemo(
    () => rows.filter((row) => row.set.key === setKey && (!lang || row.lang === lang)),
    [rows, setKey, lang],
  );
  const pieces = useMemo(() => {
    const byPrint = new Map<string, number>();
    for (const { printKey, quantity } of own) byPrint.set(printKey, (byPrint.get(printKey) ?? 0) + quantity);
    return byPrint;
  }, [own]);
  const owned = cards.filter(({ key }) => pieces.has(key));
  const shown = { all: cards, owned, missing: cards.filter(({ key }) => !pieces.has(key)) }[choice];
  return (
    <div className={css.set}>
      <SetHead
        cards={cards}
        owned={owned.length}
        rows={own}
        languages={languages}
        choice={
          lang && (
            <Select
              label="Sprache"
              value={lang}
              onChange={setLang}
              options={languages.map(({ code, name }) => ({ value: code, label: name }))}
            />
          )
        }
      />
      <TabbedPaper tabs={CHOICES} active={choice} onSelect={setChoice} label="Welche Karten">
        {shown.length > 0 ? (
          <CardGrid prints={shown} pieces={pieces} />
        ) : (
          <p className={css.none}>
            {choice === 'owned'
              ? 'Aus diesem Set hast du noch keine Karte.'
              : 'Dir fehlt keine Karte mehr. Das Set ist vollständig.'}
          </p>
        )}
      </TabbedPaper>
    </div>
  );
};

/** One set like a page of an album: all its cards in order, the missing ones pale. */
export default function SetScreen({ setKey }: { setKey: string }) {
  const { data: cards, error, refetch } = useQuery(setCardsQuery(setKey));
  const set = cards?.[0]?.set ?? knownSet(setKey);
  const { below } = usePlace();
  return (
    <Screen title={set ? setName(set) : 'Set'} back={{ to: '/sets', label: below.length > 0 ? 'Zurück' : 'Sets' }}>
      {cards ? (
        <SetCards setKey={setKey} cards={cards} />
      ) : !error ? (
        <Waiting />
      ) : error instanceof ApiFailure && error.status === 404 ? (
        <EmptyState
          title="Dieses Set gibt es nicht"
          text="Es steht nicht im Katalog. Vielleicht findest du es unter einem anderen Namen."
          action={<Button onClick={() => router.push('/sets')}>Alle Sets</Button>}
        />
      ) : (
        <ErrorState error={error} onRetry={() => void refetch()} />
      )}
    </Screen>
  );
}

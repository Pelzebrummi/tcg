import { useQuery } from '@tanstack/react-query';
import { useMemo, useRef } from 'react';
import type { PrintSummary } from '#shared/card.ts';
import { setName } from '#shared/names.ts';
import { ApiFailure } from '../../app/api.ts';
import { useCollection, useGame } from '../../app/queries.ts';
import { router, usePlace } from '../../app/router.ts';
import { useKept } from '../../app/screen.ts';
import { Button } from '../../ui/Button.tsx';
import { cx } from '../../ui/cx.ts';
import { Select } from '../../ui/fields.tsx';
import { bringIntoView } from '../../ui/intoView.ts';
import { TabbedPaper } from '../../ui/Paper.tsx';
import { Screen } from '../../ui/Screen.tsx';
import { EmptyState, ErrorState, Waiting } from '../../ui/states.tsx';
import { CardGrid } from './CardGrid.tsx';
import { ProductList } from './ProductList.tsx';
import { SetHead } from './SetHead.tsx';
import css from './SetScreen.module.css';
import { knownSet, setCardsQuery, useSetLang } from './sets.ts';

const CHOICES = [
  { id: 'all', label: 'Alle' },
  { id: 'owned', label: 'Vorhandene' },
  { id: 'missing', label: 'Fehlende' },
] as const;
type Choice = (typeof CHOICES)[number]['id'];

const SetCards = ({ setKey, prints: all }: { setKey: string; prints: readonly PrintSummary[] }) => {
  const { rows } = useCollection();
  const [choice, setChoice] = useKept<Choice>('choice', 'all');
  const productList = useRef<HTMLDivElement>(null);
  const { game, set } = all[0]!;
  const [wanted, setLang] = useSetLang(game);
  const languages = useGame(game).languages.filter(({ code }) => all.some(({ langs }) => langs.includes(code)));
  // In Cyberpunk the same print exists in several languages. Then the page shows one of them, like the list before it.
  const lang = languages.length > 1 ? (languages.find(({ code }) => code === wanted) ?? languages[0]!).code : null;
  const prints = lang ? all.filter(({ langs }) => langs.includes(lang)) : all;
  const cards = prints.filter(({ product }) => !product);
  const products = prints.filter(({ product }) => product);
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
    <div className={cx(css.set, cards.length > 0 && css.withTabs)}>
      <SetHead
        set={set}
        cards={cards.length}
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
        // Nobody would find them below hundreds of cards.
        onProducts={
          cards.length > 0 && products.length > 0 ? () => bringIntoView(productList.current!, 'start') : undefined
        }
      />
      <div className={css.content}>
        {cards.length > 0 && (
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
        )}
        {products.length > 0 && <ProductList ref={productList} prints={products} lang={lang} pieces={pieces} />}
      </div>
    </div>
  );
};

/** One set like a page of an album: all its cards in order, the missing ones pale. Its products follow below. */
export default function SetScreen({ setKey }: { setKey: string }) {
  const { data: prints, error, refetch } = useQuery(setCardsQuery(setKey));
  const set = prints?.[0]?.set ?? knownSet(setKey);
  const { below } = usePlace();
  return (
    <Screen title={set ? setName(set) : 'Set'} back={{ to: '/sets', label: below.length > 0 ? 'Zurück' : 'Sets' }}>
      {prints ? (
        <SetCards setKey={setKey} prints={prints} />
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

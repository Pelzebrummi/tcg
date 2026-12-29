import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { PrintDetail, PrintSummary } from '#shared/card.ts';
import { dayOf } from '#shared/days.ts';
import { cardName, fullCardName } from '#shared/names.ts';
import { ApiFailure } from '../../app/api.ts';
import { priceHistoryQuery, useCollection } from '../../app/queries.ts';
import { router, useSheet } from '../../app/router.ts';
import { useKept } from '../../app/screen.ts';
import { Button } from '../../ui/Button.tsx';
import { Screen } from '../../ui/Screen.tsx';
import { EmptyState, ErrorState, Waiting } from '../../ui/states.tsx';
import { AddSheet } from '../entry/AddSheet.tsx';
import type { AddRequest } from '../entry/draft.ts';
import { SaveBar } from '../entry/SaveBar.tsx';
import { Caption } from './Caption.tsx';
import { CardPage } from './CardPage.tsx';
import css from './CardScreen.module.css';
import { HeroPicture } from './HeroPicture.tsx';
import { HistoryPaper } from './HistoryPaper.tsx';
import { OwnEntries } from './OwnEntries.tsx';
import { PricePaper } from './PricePaper.tsx';
import { PrintedText } from './PrintedText.tsx';
import { Siblings } from './Siblings.tsx';
import { useBack } from './useBack.ts';
import { useCard } from './useCard.ts';
import { Variants } from './Variants.tsx';

/** Cheaper cards have no history, because the server does not record their prices. */
const RECORDED_FROM = 50;

interface CardProps {
  print: PrintSummary;
  detail: PrintDetail | undefined;
  error: unknown;
  reload: () => void;
  isMoved: boolean;
}

const Card = ({ print, detail, error, reload, isMoved }: CardProps) => {
  const back = useBack();
  const add = useSheet<AddRequest>('add');
  const [chosen, setChosen] = useKept<string | null>('variant', null);
  const usual = print.variants.find(({ isDefault }) => isDefault) ?? print.variants[0]!;
  const variant = print.variants.find(({ key }) => key === chosen) ?? usual;
  const { value } = variant.price;
  const { rows } = useCollection();
  const entries = rows.filter(({ printKey }) => printKey === print.key);
  const owned = entries.reduce((sum, { quantity }) => sum + quantity, 0);
  const history = useQuery({ ...priceHistoryQuery(print.key, variant.key), placeholderData: keepPreviousData });
  // A failed history is missing below, everything else about the card is still worth showing.
  const isComplete = detail && !history.isPending;
  const isTooCheap = history.data?.length === 1 && value !== null && value < RECORDED_FROM;

  return (
    <Screen title={fullCardName(print)} back={back}>
      <CardPage
        picture={
          <HeroPicture
            game={print.game}
            name={cardName(print)}
            image={variant.image ?? print.image}
            foil={variant.foil}
          />
        }
        actions={
          <SaveBar each={value} quantity={1}>
            <Button kind="primary" wide onClick={() => add.open({ printKey: print.key, variantKey: variant.key })}>
              In die Sammlung
            </Button>
          </SaveBar>
        }
      >
        <Caption card={print} langs={print.langs}>
          {owned > 0 && <p className={css.owned}>{`Du hast ${owned === 1 ? 'eine' : owned} davon`}</p>}
          {isMoved && (
            <p className={css.moved}>
              Diese Karte steht im Katalog inzwischen unter einer neuen Adresse. Dein Link führt weiter hierher.
            </p>
          )}
        </Caption>
        <Variants variants={print.variants} value={variant.key} onChange={setChosen} />
        <PricePaper variant={variant} detail={detail} />
        {isComplete ? (
          <>
            {!isTooCheap && (
              <HistoryPaper
                title="Preisverlauf"
                points={history.data ?? []}
                shape="steps"
                until={value === null ? undefined : dayOf(new Date())}
              />
            )}
            <OwnEntries print={print} entries={entries} />
            <Siblings print={detail} />
            <PrintedText print={detail} variant={variant} />
          </>
        ) : error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : (
          <Waiting />
        )}
      </CardPage>
      <AddSheet sheet={add} />
    </Screen>
  );
};

/** A card of the catalogue: what it looks like, what it is worth, and where it is in the collection. */
export default function CardScreen({ printKey }: { printKey: string }) {
  const { print, detail, error, reload } = useCard(printKey);
  const back = useBack();
  if (print) {
    const isMoved = print.key !== printKey;
    return <Card print={print} detail={detail} error={error} reload={reload} isMoved={isMoved} />;
  }
  return (
    <Screen title="Karte" back={back}>
      {error instanceof ApiFailure && error.status === 404 ? (
        <EmptyState
          title="Diese Karte steht nicht im Katalog"
          text="Der Link ist unvollständig, oder die Karte wurde aus dem Katalog genommen."
          action={<Button onClick={() => router.push('/suchen')}>Karte suchen</Button>}
        />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : (
        <Waiting />
      )}
    </Screen>
  );
}

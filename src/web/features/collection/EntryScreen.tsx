import { ArrowsLeftRightIcon } from '@phosphor-icons/react/ArrowsLeftRight';
import { IdentificationCardIcon } from '@phosphor-icons/react/IdentificationCard';
import { PencilSimpleIcon } from '@phosphor-icons/react/PencilSimple';
import { PlusIcon } from '@phosphor-icons/react/Plus';
import { TrashIcon } from '@phosphor-icons/react/Trash';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import type { ChangeResult } from '#shared/api.ts';
import type { CollectionRow } from '#shared/card.ts';
import { cardName, fullCardName } from '#shared/names.ts';
import { kindWord } from '#shared/products.ts';
import { useAction } from '../../app/action.ts';
import { removeEntries, toastWithUndo } from '../../app/changes.ts';
import { historyQuery, printQuery, useCollection } from '../../app/queries.ts';
import { cardPath, router, useSheet } from '../../app/router.ts';
import { useKept } from '../../app/screen.ts';
import { useBack } from '../../app/useBack.ts';
import { Button } from '../../ui/Button.tsx';
import { Segmented, Stepper } from '../../ui/fields.tsx';
import { List, Row } from '../../ui/List.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { Screen } from '../../ui/Screen.tsx';
import type { SheetControl } from '../../ui/Sheet.tsx';
import { EmptyState, ErrorState, Waiting } from '../../ui/states.tsx';
import { Caption } from '../card/Caption.tsx';
import { CardPage } from '../card/CardPage.tsx';
import { EntryPaper } from '../card/EntryPaper.tsx';
import { HeroPicture } from '../card/HeroPicture.tsx';
import { HistoryPaper } from '../card/HistoryPaper.tsx';
import { useQuantity } from '../card/useQuantity.ts';
import { ManualCardSheet } from '../catalog/ManualCardSheet.tsx';
import { AddSheet } from '../entry/AddSheet.tsx';
import type { AddRequest } from '../entry/draft.ts';
import { type EditRequest, EditSheet } from '../entry/EditSheet.tsx';
import css from './EntryScreen.module.css';

const VIEWS = [
  { value: 'catalog', label: 'Katalog' },
  { value: 'photo', label: 'Dein Foto' },
] as const;

const pathOf = (id: number) => `/sammlung/${id}`;
const isOnScreen = (id: number) => router.place().path === pathOf(id);

interface EntryProps {
  row: CollectionRow;
  edit: SheetControl<EditRequest>;
  add: SheetControl<AddRequest>;
  /** Called with the entry when it is about to be deleted, and with null when that did not work. */
  onLeave: (row: CollectionRow | null) => void;
}

const Entry = ({ row, edit, add, onLeave }: EntryProps) => {
  const { id, printKey, variantKey, product, lang, image, photo } = row;
  const kind = kindWord(row);
  const isManual = printKey.startsWith('manual/');
  const back = useBack();
  const { data: print } = useQuery({ ...printQuery(printKey), enabled: !isManual });
  const variant = print?.variants.find(({ key }) => key === variantKey);
  const { quantity, change, save } = useQuantity(row);
  const [view, setView] = useKept<(typeof VIEWS)[number]['value']>('picture', 'catalog');
  const { data: history, isError } = useQuery(historyQuery([id]));
  // A day without a price is a gap and not worth 0 €.
  const points = useMemo(() => history?.filter((point) => point.withoutPrice < point.quantity), [history]);
  const none = isError ? [] : undefined;
  const [isRemoving, run] = useAction();
  const correct = useSheet('correct');

  const remove = async () => {
    onLeave(row);
    try {
      const result = await removeEntries([id]);
      if (isOnScreen(id)) router.backTo((path) => path !== pathOf(id), '/sammlung');
      toastWithUndo(`${cardName(row)} gelöscht`, result);
    } catch (error) {
      onLeave(null);
      throw error;
    }
  };

  return (
    <Screen title={fullCardName(row)} back={back}>
      <CardPage
        picture={
          <>
            <HeroPicture
              game={row.game}
              product={product}
              name={cardName(row)}
              image={image}
              foil={variant?.foil}
              photo={view === 'photo' || image === null ? photo : null}
            />
            {photo && image && <Segmented label="Bild" value={view} onChange={setView} options={VIEWS} />}
          </>
        }
        actions={
          <div className={css.bar}>
            <Stepper value={quantity} max={9999} onChange={change} />
            <Button
              kind="primary"
              wide
              onClick={() => {
                save();
                edit.open({ id });
              }}
            >
              Bearbeiten
            </Button>
          </div>
        }
      >
        <Caption card={row} langs={[lang]} isManual={isManual} />
        <EntryPaper row={row} quantity={quantity} market={variant?.price.value ?? null} />
        {row.price.value !== null && <HistoryPaper title="Wertverlauf" points={points ?? none} shape="line" />}
        <Paper>
          <List>
            {isManual ? (
              <Row
                leading={<PencilSimpleIcon size={21} aria-hidden />}
                title={`Angaben ${product ? 'zum' : 'zur'} ${kind} ändern`}
                detail={product ? 'Name, Set, Art und Sprache' : 'Name, Set, Nummer, Seltenheit und Sprache'}
                onClick={() => {
                  save();
                  correct.open(undefined);
                }}
              />
            ) : (
              <Row
                leading={<PlusIcon size={21} aria-hidden />}
                title="Noch ein Exemplar"
                detail="Zum Beispiel in einem anderen Zustand"
                onClick={() => {
                  save();
                  add.open({ printKey, variantKey, lang });
                }}
              />
            )}
            <Row
              leading={<ArrowsLeftRightIcon size={21} aria-hidden />}
              title={product ? 'Anderes Produkt zuordnen' : 'Andere Karte zuordnen'}
              detail={
                isManual
                  ? 'Aus dem Katalog, mit Bild und Marktpreis'
                  : `Wenn es nicht ${product ? 'dieses' : 'diese'} ${kind} ist`
              }
              to={`/suchen/fuer/${id}`}
            />
            {!isManual && (
              <Row
                leading={<IdentificationCardIcon size={21} aria-hidden />}
                title={`Seite ${product ? 'des Produkts' : 'der Karte'}`}
                detail={product ? 'Alle Preise und Sprachen' : 'Alle Varianten, Preise und Sprachen'}
                to={cardPath(printKey)}
              />
            )}
            <Row
              leading={<TrashIcon className={css.danger} size={21} aria-hidden />}
              title={<span className={css.danger}>Löschen</span>}
              disabled={isRemoving}
              onClick={() => run(remove)}
            />
          </List>
        </Paper>
      </CardPage>
      <ManualCardSheet sheet={correct} entry={row} />
    </Screen>
  );
};

/** One entry of the collection: the copies one has, their value and everything one can do with them. */
export default function EntryScreen({ id }: { id: string }) {
  const { rows, isLoaded, error, reload } = useCollection();
  const back = useBack();
  const edit = useSheet<EditRequest>('edit');
  const add = useSheet<AddRequest>('add');
  // A deleted entry is gone from the collection a moment before the page is.
  const [leaving, setLeaving] = useState<CollectionRow | null>(null);
  const row = leaving ?? rows.find((entry) => String(entry.id) === id);

  const follow = ({ rows: [twin], removed }: ChangeResult) => {
    if (twin && removed.includes(Number(id)) && isOnScreen(Number(id))) router.rename(pathOf(twin.id));
  };
  return (
    <>
      {row ? (
        <Entry key={row.id} row={row} edit={edit} add={add} onLeave={setLeaving} />
      ) : (
        <Screen title="Eintrag" back={back}>
          {isLoaded ? (
            <EmptyState
              title="Diesen Eintrag gibt es nicht mehr"
              text="Er wurde inzwischen gelöscht oder mit einem anderen zusammengelegt."
              action={<Button onClick={() => router.tab('/sammlung')}>Zur Sammlung</Button>}
            />
          ) : error ? (
            <ErrorState error={error} onRetry={reload} />
          ) : (
            <Waiting />
          )}
        </Screen>
      )}
      <EditSheet sheet={edit} onSaved={follow} />
      <AddSheet sheet={add} />
    </>
  );
}

import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { ChangeResult, EntryFields } from '#shared/api.ts';
import type { CollectionRow, PriceInfo } from '#shared/card.ts';
import { cardName } from '#shared/names.ts';
import { hasMarketPrice } from '#shared/valuation.ts';
import { ApiFailure } from '../../app/api.ts';
import { type About, sendOnce, takeBackLost } from '../../app/attempts.ts';
import { changeEntry, type EntryChange, isDeleted, rowOf, storedRowOf, toastWithUndo } from '../../app/changes.ts';
import { printQuery, useCollection } from '../../app/queries.ts';
import { useReturned, useUnsaved } from '../../app/unsaved.ts';
import { Button } from '../../ui/Button.tsx';
import { Field, Fields, Stepper } from '../../ui/fields.tsx';
import { Sheet, type SheetControl, SheetFooter, useCloseSheet } from '../../ui/Sheet.tsx';
import { EmptyState, Waiting } from '../../ui/states.tsx';
import { toast } from '../../ui/Toaster.tsx';
import { CardHead } from './CardHead.tsx';
import css from './EditSheet.module.css';
import { EntryForm } from './EntryForm.tsx';
import { SaveBar } from './SaveBar.tsx';

export interface EditRequest {
  /** CollectionRow.id */
  id: number;
}

const FIELDS = [
  'variantKey',
  'lang',
  'condition',
  'grader',
  'grade',
  'quantity',
  'location',
  'note',
  'paid',
  'paidOn',
  'ownPrice',
] as const satisfies readonly (keyof EntryFields)[];

const NO_PRICE: PriceInfo = { value: null, origin: null, day: null, flags: [] };

const fieldsOf = (row: CollectionRow): EntryFields =>
  Object.fromEntries(FIELDS.map((field) => [field, row[field]])) as unknown as EntryFields;

/** What a change for only some of the pieces means for the rest of them. */
const othersStay = (count: number, { product }: CollectionRow): string => {
  if (count > 1) return `Die anderen ${count} bleiben, wie sie sind.`;
  return product ? 'Das andere bleibt, wie es ist.' : 'Die andere bleibt, wie sie ist.';
};

interface Entered {
  /** The entry the form is about. */
  row: CollectionRow;
  draft: EntryFields;
  /** Number of pieces the change is for. */
  count: number;
}

interface EditFormProps extends Pick<EditSheetProps, 'onSaved'> {
  /** The entry as it was when the sheet was opened. */
  start: CollectionRow;
}

/** The details of the card. Its variants would push the form down when they come later, so it waits a moment for them. */
const useDetails = ({ printKey }: CollectionRow) => {
  const { data: print, isLoading } = useQuery({ ...printQuery(printKey), enabled: !printKey.startsWith('manual/') });
  const [isLate, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), 1500);
    return () => clearTimeout(timer);
  }, []);
  return { print, isAwaited: isLoading && !isLate };
};

const EditForm = ({ start, onSaved }: EditFormProps) => {
  const again = useReturned<Entered>('edit');
  // The form stays with the entry it shows, also when another device changes it or prices are updated behind it.
  const [row, setRow] = useState(again?.row ?? start);
  const before = fieldsOf(row);
  const [draft, setDraft] = useState(again?.draft ?? before);
  const [count, setCount] = useState(again?.count ?? before.quantity);
  const [isValid, setValid] = useState(true);
  const close = useCloseSheet();
  const { print, isAwaited } = useDetails(row);
  const variants = print?.variants ?? [
    { key: row.variantKey, label: row.variant, stamp: null, tell: null, price: NO_PRICE },
  ];
  const isPart = count < before.quantity;
  const changed = FIELDS.filter((field) => draft[field] !== before[field] && !(isPart && field === 'quantity'));
  const about: About = { card: `edit/${row.id}`, stand: row.updatedAt };
  const [isSaving, run] = useUnsaved('edit', {
    entered: { row, draft, count } satisfies Entered,
    isChanged: changed.length > 0,
    name: cardName(row),
    message: 'Änderungen nicht gespeichert',
    about,
    isOver: () => isDeleted(row.id),
  });
  // An entry may still know a price the catalogue has lost. An opened product knows none.
  const market =
    draft.variantKey === row.variantKey && row.ownPrice === null && hasMarketPrice(row.condition)
      ? { ...row.price, value: row.price.full ?? row.price.value }
      : variants.find(({ key }) => key === draft.variantKey)?.price;

  const send = (change: EntryChange, requestId: string) => changeEntry(row.id, change, requestId);
  const save = async () => {
    const stored = storedRowOf(row.id);
    // The form may have started with something that was only shown in advance, and saving that may have failed.
    const isStored = (field: keyof EntryFields) =>
      stored?.updatedAt !== row.updatedAt || draft[field] === stored[field];
    const fields = FIELDS.filter(
      (field) => changed.includes(field) || !(isStored(field) || (isPart && field === 'quantity')),
    );
    const patch = Object.fromEntries(fields.map((field) => [field, draft[field]])) as Partial<EntryFields>;
    if (fields.length === 0) {
      // A number that is right again may have been stored wrong before, and only the answer got lost.
      await takeBackLost(about, send);
      close();
      return;
    }
    try {
      const change = { ...patch, ...(isPart && { count }), seen: row.updatedAt };
      const result = await sendOnce(about, change, send);
      onSaved?.(result);
      close();
      if (!isDeleted(row.id)) toastWithUndo(isPart ? `${count} von ${before.quantity} geändert` : 'Geändert', result);
    } catch (error) {
      const now = rowOf(row.id);
      if (!now || !(error instanceof ApiFailure && error.code === 'conflict')) throw error;
      const theirs = fieldsOf(now);
      if (!isPart && fields.every((field) => draft[field] === theirs[field])) {
        // An earlier attempt has arrived after all, only its answer got lost.
        close();
        toast('Geändert');
        return;
      }
      setRow(now);
      setDraft({ ...theirs, ...patch });
      setCount(isPart ? Math.min(count, now.quantity) : now.quantity);
      const { status, code } = error;
      const text =
        'Dieser Eintrag wurde inzwischen auf einem anderen Gerät geändert. Prüfe deine Angaben und speichere noch einmal.';
      throw new ApiFailure(status, code, text);
    }
  };
  if (isAwaited) return <Waiting />;
  return (
    <>
      <CardHead card={row} lang={row.lang} image={print?.variants.find(({ key }) => key === draft.variantKey)?.image} />
      <div className={css.form} inert={isSaving}>
        {/* Anew with another state of the entry, so that a closed section opens when something has been added in it. */}
        <EntryForm
          key={row.updatedAt}
          product={row.product}
          variants={variants}
          value={draft}
          onChange={(changes) => setDraft((current) => ({ ...current, ...changes }))}
          onValid={setValid}
          withoutQuantity={isPart}
        />
        {before.quantity > 1 && (
          <Fields>
            <Field
              label="Gilt für"
              note={isPart ? othersStay(before.quantity - count, row) : 'Für alle. Weniger teilt den Eintrag.'}
            >
              <Stepper label="Anzahl der geänderten Stücke" value={count} max={before.quantity} onChange={setCount} />
            </Field>
          </Fields>
        )}
      </div>
      <SheetFooter>
        <SaveBar market={market} entry={isPart ? { ...draft, quantity: count } : draft}>
          <Button kind="primary" wide busy={isSaving} disabled={!isValid} onClick={() => run(save)}>
            Speichern
          </Button>
        </SaveBar>
      </SheetFooter>
    </>
  );
};

export interface EditSheetProps {
  /** const edit = useSheet<EditRequest>('edit'); edit.open({ id }) */
  sheet: SheetControl<EditRequest>;
  /** Called once the server has saved the change. An entry that became the same as another one is merged into that. */
  onSaved?: (result: ChangeResult) => void;
}

const EditPage = ({ id, onSaved }: Omit<EditFormProps, 'start'> & EditRequest) => {
  const { rows } = useCollection();
  // The entry may already be merged into another one while the sheet slides out.
  const [start] = useState(() => rows.find((entry) => entry.id === id));
  if (!start) return <EmptyState title="Diesen Eintrag gibt es nicht mehr" />;
  return <EditForm start={start} onSaved={onSaved} />;
};

/** Changes an entry of the collection, or only some of its pieces. */
export const EditSheet = ({ sheet, onSaved }: EditSheetProps) => (
  <Sheet sheet={sheet} title="Bearbeiten" tall>
    {({ id }) => <EditPage key={id} id={id} onSaved={onSaved} />}
  </Sheet>
);

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { ChangeResult, EntryFields } from '#shared/api.ts';
import type { CollectionRow } from '#shared/card.ts';
import { messageOf } from '../../app/api.ts';
import { changeEntry, toastWithUndo } from '../../app/changes.ts';
import { printQuery, useCollection } from '../../app/queries.ts';
import { Button } from '../../ui/Button.tsx';
import { Field, Fields, Stepper } from '../../ui/fields.tsx';
import { Sheet, type SheetControl, SheetFooter } from '../../ui/Sheet.tsx';
import { EmptyState } from '../../ui/states.tsx';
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

const fieldsOf = (row: CollectionRow): EntryFields =>
  Object.fromEntries(FIELDS.map((field) => [field, row[field]])) as unknown as EntryFields;

interface EditFormProps extends Pick<EditSheetProps, 'onSaved'> {
  row: CollectionRow;
  onClose: () => void;
}

const EditForm = ({ row, onClose, onSaved }: EditFormProps) => {
  // The form keeps what it started with, even when prices are updated behind it.
  const [before] = useState(() => fieldsOf(row));
  const [draft, setDraft] = useState(before);
  const [count, setCount] = useState(before.quantity);
  const [isValid, setValid] = useState(true);
  const { data: print } = useQuery({ ...printQuery(row.printKey), enabled: !row.printKey.startsWith('manual/') });
  const variants = print?.variants ?? [
    { key: row.variantKey, label: row.variant, stamp: null, tell: null, price: { value: row.price.value } },
  ];
  const isPart = count < before.quantity;
  const changed = FIELDS.filter((field) => draft[field] !== before[field] && !(isPart && field === 'quantity'));
  const variant = variants.find(({ key }) => key === draft.variantKey);
  const market = draft.variantKey === before.variantKey && before.ownPrice === null ? row.price : variant?.price;
  const each = draft.ownPrice ?? market?.value ?? null;

  const save = () => {
    onClose();
    if (changed.length === 0) return;
    const patch = Object.fromEntries(changed.map((field) => [field, draft[field]])) as Partial<EntryFields>;
    changeEntry(row.id, isPart ? { ...patch, count } : patch).then(
      (result) => {
        toastWithUndo(isPart ? `${count} von ${before.quantity} geändert` : 'Geändert', result);
        onSaved?.(result);
      },
      (error: unknown) => toast(messageOf(error), { kind: 'error' }),
    );
  };
  return (
    <>
      <CardHead card={row} lang={row.lang} image={print?.variants.find(({ key }) => key === draft.variantKey)?.image} />
      <EntryForm
        variants={variants}
        value={draft}
        onChange={(changes) => setDraft((current) => ({ ...current, ...changes }))}
        onValid={setValid}
        withoutQuantity={isPart}
      />
      {before.quantity > 1 && (
        <div className={css.part}>
          <Fields>
            <Field
              label="Gilt für"
              note={
                isPart
                  ? `Die anderen ${before.quantity - count} bleiben, wie sie sind.`
                  : 'Für alle. Weniger teilt den Eintrag.'
              }
            >
              <Stepper label="Anzahl der geänderten Stücke" value={count} max={before.quantity} onChange={setCount} />
            </Field>
          </Fields>
        </div>
      )}
      <SheetFooter>
        <SaveBar each={each} quantity={isPart ? count : draft.quantity}>
          <Button kind="primary" wide disabled={!isValid} onClick={save}>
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

const EditPage = ({ id, onClose, onSaved }: Omit<EditFormProps, 'row'> & EditRequest) => {
  const { rows } = useCollection();
  // The entry may already be merged into another one while the sheet slides out.
  const [row] = useState(() => rows.find((entry) => entry.id === id));
  if (!row) return <EmptyState title="Diesen Eintrag gibt es nicht mehr" />;
  return <EditForm row={row} onClose={onClose} onSaved={onSaved} />;
};

/** Changes an entry of the collection, or only some of its pieces. */
export const EditSheet = ({ sheet, onSaved }: EditSheetProps) => (
  <Sheet sheet={sheet} title="Bearbeiten" tall>
    {({ id }) => <EditPage key={id} id={id} onClose={sheet.close} onSaved={onSaved} />}
  </Sheet>
);

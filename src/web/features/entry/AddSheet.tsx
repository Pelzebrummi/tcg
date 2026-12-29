import { useRef, useState } from 'react';
import type { ChangeResult } from '#shared/api.ts';
import { cardName } from '#shared/names.ts';
import { useAction } from '../../app/action.ts';
import { addEntry, newRequestId, toastWithUndo } from '../../app/changes.ts';
import { Button } from '../../ui/Button.tsx';
import { Field, Fields, Select } from '../../ui/fields.tsx';
import { fileAway } from '../../ui/fileAway.ts';
import { Sheet, type SheetControl, SheetFooter } from '../../ui/Sheet.tsx';
import { ErrorState, Waiting } from '../../ui/states.tsx';
import css from './AddSheet.module.css';
import { CardHead } from './CardHead.tsx';
import { type AddRequest, useDraft } from './draft.ts';
import { EntryForm } from './EntryForm.tsx';
import { SaveBar } from './SaveBar.tsx';

interface AddFormProps {
  request: AddRequest;
  onAdded: (result: ChangeResult) => void;
}

const AddForm = ({ request, onAdded }: AddFormProps) => {
  const { print, error, isExchanging, reload, editions, draft, change, exchange } = useDraft(request);
  const [isValid, setValid] = useState(true);
  const [isSaving, run] = useAction();
  // One id per intention: trying again after a lost connection cannot add the card twice.
  const [requestId] = useState(newRequestId);
  const picture = useRef<HTMLDivElement>(null);
  if (!print || !draft) return error ? <ErrorState error={error} onRetry={reload} /> : <Waiting />;

  const variant = print.variants.find(({ key }) => key === draft.variantKey);
  const each = draft.ownPrice ?? variant?.price.value ?? null;
  const edition = editions.find(({ printKey, lang }) => printKey === print.key && lang === draft.lang);
  const save = async () => {
    const result = await addEntry({ ...draft, printKey: print.key, requestId });
    fileAway(picture.current);
    onAdded(result);
    toastWithUndo(`${draft.quantity} × ${cardName(print)} hinzugefügt`, result);
  };
  return (
    <>
      <CardHead card={print} lang={draft.lang} image={variant?.image} owned={print.owned} pictureRef={picture} />
      {editions.length > 1 && (
        <div className={css.language}>
          <Fields>
            <Field label="Sprache">
              <Select
                value={edition?.id ?? ''}
                onChange={(id) => exchange(editions.find((entry) => entry.id === id)!)}
                options={editions.map(({ id, label }) => ({ value: id, label }))}
              />
            </Field>
          </Fields>
        </div>
      )}
      <EntryForm variants={print.variants} value={draft} onChange={change} onValid={setValid} />
      <SheetFooter>
        <SaveBar each={each} quantity={draft.quantity}>
          <Button kind="primary" wide busy={isSaving} disabled={!isValid || isExchanging} onClick={() => run(save)}>
            In die Sammlung
          </Button>
        </SaveBar>
      </SheetFooter>
    </>
  );
};

export interface AddSheetProps {
  /** const add = useSheet<AddRequest>('add'); add.open({ printKey }) */
  sheet: SheetControl<AddRequest>;
}

/** Adds a card of the catalogue to the collection. */
export const AddSheet = ({ sheet }: AddSheetProps) => (
  <Sheet sheet={sheet} title="Hinzufügen" tall>
    {(request) => <AddForm request={request} onAdded={sheet.close} />}
  </Sheet>
);

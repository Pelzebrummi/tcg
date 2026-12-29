import { useRef, useState } from 'react';
import type { ChangeResult } from '#shared/api.ts';
import type { PrintSummary } from '#shared/card.ts';
import { cardName } from '#shared/names.ts';
import { useAction } from '../../app/action.ts';
import { addEntry, newRequestId, toastWithUndo } from '../../app/changes.ts';
import { Button } from '../../ui/Button.tsx';
import { fileAway } from '../../ui/fileAway.ts';
import { Sheet, type SheetControl, SheetFooter } from '../../ui/Sheet.tsx';
import { ErrorState, Waiting } from '../../ui/states.tsx';
import css from './AddSheet.module.css';
import { CardHead } from './CardHead.tsx';
import { type AddRequest, useDraft } from './draft.ts';
import { EditionField } from './EditionField.tsx';
import { EntryForm } from './EntryForm.tsx';
import { SaveBar } from './SaveBar.tsx';

interface AddFormProps extends Pick<AddSheetProps, 'known' | 'autoFocus'> {
  request: AddRequest;
  onAdded: (result: ChangeResult) => void;
}

const AddForm = ({ request, known, onAdded, autoFocus }: AddFormProps) => {
  // The list forgets which card it was as soon as the sheet slides out.
  const [start] = useState(known);
  const { print, error, isExchanging, reload, editions, draft, change, exchange } = useDraft(request, start);
  const [isValid, setValid] = useState(true);
  const [isSaving, run] = useAction();
  // One id per intention: trying again after a lost connection cannot add the card twice.
  const [requestId] = useState(newRequestId);
  const picture = useRef<HTMLDivElement>(null);
  if (!print || !draft) return error ? <ErrorState error={error} onRetry={reload} /> : <Waiting />;

  const variant = print.variants.find(({ key }) => key === draft.variantKey);
  const each = draft.ownPrice ?? variant?.price.value ?? null;
  const save = async () => {
    const result = await addEntry({ ...draft, printKey: print.key, requestId });
    fileAway(picture.current);
    onAdded(result);
    toastWithUndo(`${draft.quantity} × ${cardName(print)} hinzugefügt`, result);
  };
  return (
    <>
      <CardHead card={print} lang={draft.lang} image={variant?.image} owned={print.owned} pictureRef={picture} />
      <div className={css.language}>
        <EditionField editions={editions} printKey={print.key} lang={draft.lang} onChange={exchange} />
      </div>
      <EntryForm variants={print.variants} value={draft} onChange={change} onValid={setValid} />
      <SheetFooter>
        <SaveBar each={each} quantity={draft.quantity}>
          <Button
            kind="primary"
            wide
            busy={isSaving}
            disabled={!isValid || isExchanging}
            autoFocus={autoFocus}
            onClick={() => run(save)}
          >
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
  /** The card as a list already shows it, so that the form does not have to wait for its details. */
  known?: PrintSummary;
  /** Called after the card was added, just before the sheet closes. */
  onAdded?: () => void;
  /** Starts on the main button, so that Enter adds the card as it is. */
  autoFocus?: boolean;
}

/** Adds a card of the catalogue to the collection. */
export const AddSheet = ({ sheet, known, onAdded, autoFocus }: AddSheetProps) => (
  <Sheet sheet={sheet} title="Hinzufügen" tall>
    {(request) => (
      <AddForm
        request={request}
        known={known}
        autoFocus={autoFocus}
        onAdded={() => {
          onAdded?.();
          sheet.close();
        }}
      />
    )}
  </Sheet>
);

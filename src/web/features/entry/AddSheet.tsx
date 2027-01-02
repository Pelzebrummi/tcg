import { useRef, useState } from 'react';
import type { PrintSummary } from '#shared/card.ts';
import { cardName } from '#shared/names.ts';
import { kindWord } from '#shared/products.ts';
import { type About, addCard, collectionStand } from '../../app/attempts.ts';
import { useReturned, useUnsaved } from '../../app/unsaved.ts';
import { Button } from '../../ui/Button.tsx';
import { fileAway } from '../../ui/fileAway.ts';
import { Sheet, type SheetControl, SheetFooter, useCloseSheet } from '../../ui/Sheet.tsx';
import { ErrorState, Waiting } from '../../ui/states.tsx';
import css from './AddSheet.module.css';
import { CardHead } from './CardHead.tsx';
import { type AddRequest, type Chosen, chosenIn, useDraft } from './draft.ts';
import { EditionField } from './EditionField.tsx';
import { EntryForm } from './EntryForm.tsx';
import { SaveBar } from './SaveBar.tsx';

interface AddFormProps extends Omit<AddSheetProps, 'sheet'> {
  request: AddRequest;
}

const AddForm = ({ request, known, onAdded, autoFocus }: AddFormProps) => {
  // The list forgets which card it was as soon as the sheet slides out.
  const [start] = useState(known);
  const again = useReturned<Chosen>('add');
  const [chosen, setChosen] = useState(() => again ?? chosenIn(request));
  const [stand] = useState(collectionStand);
  const form = useDraft(request, start, [chosen, setChosen]);
  const { print, error, isExchanging, reload, editions, draft, isChanged, change, exchange } = form;
  const [isValid, setValid] = useState(true);
  const about: About = { card: `add/${request.printKey}`, stand };
  const [isSaving, run] = useUnsaved('add', {
    entered: { printKey: chosen.printKey, fields: draft ?? chosen.fields } satisfies Chosen,
    isNew: true,
    isChanged,
    name: print ? cardName(print) : '',
    message: `${kindWord(print ?? {})} nicht hinzugefügt`,
    about,
  });
  const close = useCloseSheet();
  const picture = useRef<HTMLDivElement>(null);
  if (!print || !draft) return error ? <ErrorState error={error} onRetry={reload} /> : <Waiting />;

  const variant = print.variants.find(({ key }) => key === draft.variantKey);
  const save = async () => {
    const { tell } = await addCard(about, { ...draft, printKey: print.key });
    fileAway(picture.current);
    close(onAdded);
    tell(cardName(print));
  };
  return (
    <>
      <CardHead card={print} lang={draft.lang} image={variant?.image} owned={print.owned} pictureRef={picture} />
      <div className={css.form} inert={isSaving}>
        <EditionField editions={editions} printKey={print.key} lang={draft.lang} onChange={exchange} />
        <EntryForm
          product={print.product}
          variants={print.variants}
          value={draft}
          onChange={change}
          onValid={setValid}
        />
      </div>
      <SheetFooter>
        <SaveBar market={variant?.price} entry={draft}>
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

/** Adds a card or a product of the catalogue to the collection. */
export const AddSheet = ({ sheet, ...rest }: AddSheetProps) => (
  <Sheet sheet={sheet} title="Hinzufügen" tall>
    {(request) => <AddForm request={request} {...rest} />}
  </Sheet>
);

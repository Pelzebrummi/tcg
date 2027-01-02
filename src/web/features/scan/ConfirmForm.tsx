import { type ReactNode, useRef, useState } from 'react';
import type { PrintSummary } from '#shared/card.ts';
import { cardName } from '#shared/names.ts';
import { useAction } from '../../app/action.ts';
import { useKept, useWide } from '../../app/screen.ts';
import { Button } from '../../ui/Button.tsx';
import { SheetFooter } from '../../ui/Sheet.tsx';
import { ErrorState, Waiting } from '../../ui/states.tsx';
import { CardLines } from '../entry/CardHead.tsx';
import { type AddRequest, type Chosen, chosenIn, useDraft } from '../entry/draft.ts';
import { EditionField } from '../entry/EditionField.tsx';
import { EntryForm } from '../entry/EntryForm.tsx';
import { SaveBar } from '../entry/SaveBar.tsx';
import { Compare } from './Compare.tsx';
import css from './ConfirmForm.module.css';
import { CALM_MS, confirmPhoto } from './confirm.ts';
import { useEnter } from './enter.ts';
import { isOnServer, type WaitingPhoto } from './waiting.ts';

export interface ConfirmFormProps {
  photo: WaitingPhoto;
  request: AddRequest;
  /** What the recognition already tells about the card. */
  known: PrintSummary | undefined;
  /** Took the place of a photo that was just confirmed. */
  isNext: boolean;
  discard: ReactNode;
  /** Leads to other cards. */
  onWrong?: () => void;
}

/** The recognised card beside the own photo, with everything there is to say about the copy. */
export const ConfirmForm = ({ photo, request, known, isNext, discard, onWrong }: ConfirmFormProps) => {
  // The photo waits, and so does what was already said about its card.
  const chosen = useKept<Chosen>(request.printKey, () => chosenIn(request), photo.id);
  const { print, error, isExchanging, reload, editions, draft, change, exchange } = useDraft(request, known, chosen);
  const [isValid, setValid] = useState(true);
  const [isSaving, run] = useAction();
  const picture = useRef<HTMLDivElement>(null);
  const [shownAt] = useState(() => performance.now());
  /** The form stays visible for a moment after the card was added. */
  const isDone = useRef(false);
  const wide = useWide();

  const isReady = isValid && !isExchanging && isOnServer(photo);
  const save = () => {
    if (!print || !draft || !isReady || isDone.current) return;
    if (isNext && performance.now() - shownAt < CALM_MS) return;
    void run(async () => {
      await confirmPhoto(photo.id, { ...draft, printKey: print.key }, picture.current);
      isDone.current = true;
    });
  };
  useEnter(wide, save);
  if (!print || !draft) return error ? <ErrorState error={error} onRetry={reload} /> : <Waiting />;

  const variant = print.variants.find(({ key }) => key === draft.variantKey);
  return (
    <>
      <div className={css.form} inert={isSaving}>
        <Compare
          photo={photo}
          card={{ game: print.game, product: print.product, image: variant?.image ?? print.image }}
          name={cardName(print)}
          cardRef={picture}
          belowPhoto={discard}
          belowCard={
            onWrong && (
              <Button kind="plain" onClick={onWrong}>
                Nicht die richtige?
              </Button>
            )
          }
        />
        <div className={css.details}>
          <CardLines card={print} lang={draft.lang} owned={print.owned} />
          <EditionField editions={editions} printKey={print.key} lang={draft.lang} onChange={exchange} />
          <EntryForm
            product={print.product}
            variants={print.variants}
            value={draft}
            onChange={change}
            onValid={setValid}
          />
        </div>
      </div>
      <SheetFooter>
        <SaveBar market={variant?.price} entry={draft}>
          <Button kind="primary" wide busy={isSaving} disabled={!isReady} autoFocus={wide} onClick={save}>
            In die Sammlung
          </Button>
        </SaveBar>
      </SheetFooter>
    </>
  );
};

import { type ReactNode, useState } from 'react';
import type { CardFacts, CollectionRow, PrintSummary } from '#shared/card.ts';
import { usualCondition } from '#shared/conditions.ts';
import { cardName } from '#shared/names.ts';
import { kindWord } from '#shared/products.ts';
import { useAction } from '../../app/action.ts';
import { type About, sendOnce } from '../../app/attempts.ts';
import { changeEntry, toastWithUndo } from '../../app/changes.ts';
import { useSettings } from '../../app/queries.ts';
import { router } from '../../app/router.ts';
import { Button } from '../../ui/Button.tsx';
import { CardPicture } from '../../ui/CardPicture.tsx';
import { LangBadge } from '../../ui/LangBadge.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { Sheet, type SheetControl, SheetFooter } from '../../ui/Sheet.tsx';
import { ErrorState, Waiting } from '../../ui/states.tsx';
import { type AddRequest, chosenIn, placeOf, useDraft, variantTitle } from '../entry/draft.ts';
import { EditionField } from '../entry/EditionField.tsx';
import { VariantChoice } from '../entry/EntryForm.tsx';
import { SaveBar } from '../entry/SaveBar.tsx';
import { StateNote } from '../entry/StateNote.tsx';
import css from './AssignSheet.module.css';

interface SideProps {
  label: string;
  card: Pick<CardFacts, 'game' | 'product' | 'name' | 'nameAlt' | 'set' | 'number' | 'image'>;
  lang: string;
  image?: string | null;
  variant: ReactNode;
}

const Side = ({ label, card, lang, image, variant }: SideProps) => (
  <div className={css.side}>
    <h3>{label}</h3>
    <CardPicture
      game={card.game}
      product={card.product}
      image={image ?? card.image}
      name={cardName(card)}
      width={124}
      eager
    />
    <p>
      <strong>{cardName(card)}</strong>
    </p>
    <p>
      <LangBadge game={card.game} lang={lang} /> {placeOf(card)}
    </p>
    {!card.product && <p>{variant}</p>}
  </div>
);

interface AssignFormProps extends Pick<AssignSheetProps, 'entry' | 'known'> {
  request: AddRequest;
}

const AssignForm = ({ entry, known, request }: AssignFormProps) => {
  // The results forget which card it was as soon as the sheet slides out.
  const [start] = useState(known);
  const form = useDraft(
    request,
    start,
    useState(() => chosenIn(request)),
  );
  const { print, error, isExchanging, reload, editions, draft, change, exchange } = form;
  const [isSaving, run] = useAction();
  const settings = useSettings();
  if (!print || !draft) return error ? <ErrorState error={error} onRetry={reload} /> : <Waiting />;

  // A card that turns out to be a product does not keep the condition of a card.
  const isOtherKind = Boolean(print.product) !== Boolean(entry.product);
  const state = isOtherKind ? { condition: usualCondition(print.product, settings), grader: null } : {};
  const variant = print.variants.find(({ key }) => key === draft.variantKey);
  const target = { printKey: print.key, variantKey: draft.variantKey, lang: draft.lang };
  const isSame =
    target.printKey === entry.printKey && target.variantKey === entry.variantKey && target.lang === entry.lang;
  const about: About = { card: `assign/${entry.id}`, stand: entry.updatedAt };
  const save = async () => {
    const { key } = router.place();
    const result = await sendOnce(about, target, (content, id) => changeEntry(entry.id, content, id));
    const { id } = result.rows[0]!;
    // Someone who has gone on in the meantime is not called back.
    if (router.place().key === key) router.finish(`/sammlung/${id}`, `/sammlung/${entry.id}`);
    const done = `${kindWord(print)} zugeordnet`;
    toastWithUndo(id === entry.id ? done : 'Zugeordnet und mit demselben Eintrag zusammengelegt', result);
  };
  return (
    <>
      <div className={css.form} inert={isSaving}>
        <Paper>
          <div className={css.sides}>
            <Side label="Bisher" card={entry} lang={entry.lang} variant={entry.variant} />
            <Side
              label="Neu"
              card={print}
              lang={draft.lang}
              image={variant?.image}
              variant={variant && variantTitle(variant)}
            />
          </div>
        </Paper>
        <EditionField editions={editions} printKey={print.key} lang={draft.lang} onChange={exchange} />
        {print.variants.length > 1 && (
          <VariantChoice
            variants={print.variants}
            value={draft.variantKey}
            onChange={(variantKey) => change({ variantKey })}
          />
        )}
        <StateNote from={entry} to={print} />
      </div>
      <SheetFooter>
        <SaveBar market={variant?.price} entry={{ ...entry, ...state }}>
          <Button kind="primary" wide busy={isSaving} disabled={isSame || isExchanging} onClick={() => run(save)}>
            Zuordnen
          </Button>
        </SaveBar>
      </SheetFooter>
    </>
  );
};

export interface AssignSheetProps {
  /** Opened with the new print, and the variant and language it is likely to have. */
  sheet: SheetControl<AddRequest>;
  entry: CollectionRow;
  /** The new print as the results show it, so that the sheet does not have to wait for its details. */
  known: PrintSummary | undefined;
}

/** Puts the old and the new card or product of an entry side by side before anything changes. */
export const AssignSheet = ({ sheet, entry, known }: AssignSheetProps) => (
  <Sheet sheet={sheet} title={`${kindWord(entry)} zuordnen`} tall>
    {(request) => <AssignForm entry={entry} known={known} request={request} />}
  </Sheet>
);

import { type ReactNode, useState } from 'react';
import type { CardFacts, CollectionRow, PrintSummary } from '#shared/card.ts';
import { cardName } from '#shared/names.ts';
import { useAction } from '../../app/action.ts';
import { changeEntry, toastWithUndo } from '../../app/changes.ts';
import { router } from '../../app/router.ts';
import { Button } from '../../ui/Button.tsx';
import { CardPicture } from '../../ui/CardPicture.tsx';
import { LangBadge } from '../../ui/LangBadge.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { Sheet, type SheetControl, SheetFooter } from '../../ui/Sheet.tsx';
import { ErrorState, Waiting } from '../../ui/states.tsx';
import { chosenIn, placeOf, useDraft, variantTitle } from '../entry/draft.ts';
import { EditionField } from '../entry/EditionField.tsx';
import { VariantChoice } from '../entry/EntryForm.tsx';
import { SaveBar } from '../entry/SaveBar.tsx';
import css from './AssignSheet.module.css';

interface SideProps {
  label: string;
  card: Pick<CardFacts, 'game' | 'name' | 'nameAlt' | 'set' | 'number' | 'image'>;
  lang: string;
  image?: string | null;
  variant: ReactNode;
}

const Side = ({ label, card, lang, image, variant }: SideProps) => (
  <div className={css.side}>
    <h3>{label}</h3>
    <CardPicture game={card.game} image={image ?? card.image} name={cardName(card)} width={124} eager />
    <p>
      <strong>{cardName(card)}</strong>
    </p>
    <p>
      <LangBadge game={card.game} lang={lang} /> {placeOf(card)}
    </p>
    <p>{variant}</p>
  </div>
);

interface AssignFormProps extends Pick<AssignSheetProps, 'entry' | 'known'> {
  printKey: string;
}

const AssignForm = ({ entry, known, printKey }: AssignFormProps) => {
  // The results forget which card it was as soon as the sheet slides out.
  const [start] = useState(known);
  const request = { printKey, variantKey: entry.variantKey, lang: entry.lang };
  const form = useDraft(
    request,
    start,
    useState(() => chosenIn(request)),
  );
  const { print, error, isExchanging, reload, editions, draft, change, exchange } = form;
  const [isSaving, run] = useAction();
  if (!print || !draft) return error ? <ErrorState error={error} onRetry={reload} /> : <Waiting />;

  const variant = print.variants.find(({ key }) => key === draft.variantKey);
  const target = { printKey: print.key, variantKey: draft.variantKey, lang: draft.lang };
  const isSame =
    target.printKey === entry.printKey && target.variantKey === entry.variantKey && target.lang === entry.lang;
  const save = async () => {
    const { key } = router.place();
    const result = await changeEntry(entry.id, target);
    const { id } = result.rows[0]!;
    // Someone who has gone on in the meantime is not called back.
    if (router.place().key === key) router.finish(`/sammlung/${id}`, `/sammlung/${entry.id}`);
    toastWithUndo(id === entry.id ? 'Karte zugeordnet' : 'Zugeordnet und mit demselben Eintrag zusammengelegt', result);
  };
  return (
    <div className={css.form}>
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
      <SheetFooter>
        <SaveBar market={variant?.price.value} entry={entry}>
          <Button kind="primary" wide busy={isSaving} disabled={isSame || isExchanging} onClick={() => run(save)}>
            Zuordnen
          </Button>
        </SaveBar>
      </SheetFooter>
    </div>
  );
};

export interface AssignSheetProps {
  /** Opened with the key of the new print. */
  sheet: SheetControl<string>;
  entry: CollectionRow;
  /** The new print as the results show it, so that the sheet does not have to wait for its details. */
  known: PrintSummary | undefined;
}

/** Puts the old and the new card of an entry side by side before anything changes. */
export const AssignSheet = ({ sheet, entry, known }: AssignSheetProps) => (
  <Sheet sheet={sheet} title="Karte zuordnen" tall>
    {(printKey) => <AssignForm entry={entry} known={known} printKey={printKey} />}
  </Sheet>
);

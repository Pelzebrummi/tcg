import { useState } from 'react';
import type { ManualCard } from '#shared/api.ts';
import type { CollectionRow } from '#shared/card.ts';
import { cardName } from '#shared/names.ts';
import { kindWord } from '#shared/products.ts';
import { isRefused } from '../../app/api.ts';
import { type About, sendOnce } from '../../app/attempts.ts';
import { changeEntry, isDeleted, rowOf, toastWithUndo } from '../../app/changes.ts';
import { useCollection, useGame, useSettings } from '../../app/queries.ts';
import { useReturned, useUnsaved } from '../../app/unsaved.ts';
import { Button } from '../../ui/Button.tsx';
import { Field, Select } from '../../ui/fields.tsx';
import { Sheet, type SheetControl, SheetFooter, useCloseSheet } from '../../ui/Sheet.tsx';
import { draftOf } from '../entry/draft.ts';
import { StateNote } from '../entry/StateNote.tsx';
import { ManualCardForm } from './ManualCardForm.tsx';
import css from './ManualCardSheet.module.css';
import { savedFacts } from './manual.ts';

const typedFacts = ({ game, product, name, set, number, rarity }: CollectionRow): ManualCard => ({
  ...{ game, product, name, number, rarity },
  // Without the name of a set the key ends here, and the server calls it "Ohne Set".
  setName: set.key.endsWith('/') ? '' : set.name,
});

interface Entered {
  card: ManualCard;
  chosen: string;
  /** The state of the entry that the form is about. */
  seen: string;
}

const CorrectionForm = ({ entry }: { entry: CollectionRow }) => {
  const again = useReturned<Entered>('correction');
  const [card, setCard] = useState(() => again?.card ?? typedFacts(entry));
  const [chosen, setChosen] = useState(again?.chosen ?? entry.lang);
  const [seen, setSeen] = useState(again?.seen ?? entry.updatedAt);
  const [isNamed, setNamed] = useState(true);
  const close = useCloseSheet();
  const about: About = { card: `correction/${entry.id}`, stand: seen };
  const [isSaving, run] = useUnsaved('correction', {
    entered: { card, chosen, seen } satisfies Entered,
    isChanged: chosen !== entry.lang || JSON.stringify(card) !== JSON.stringify(typedFacts(entry)),
    name: cardName(entry),
    message: 'Änderungen nicht gespeichert',
    about,
    isOver: () => isDeleted(entry.id),
  });
  const { rows } = useCollection();
  const { languages } = useGame(card.game);
  const langs = languages.map(({ code }) => code);
  const print = { game: card.game, product: card.product ?? null, langs, variants: [] };
  const { lang } = draftOf(print, useSettings(), { lang: chosen });
  const ofThis = entry.product ? 'dieses Produkts' : 'dieser Karte';
  const save = async () => {
    try {
      const change = { manual: savedFacts(card), lang, seen };
      const result = await sendOnce(about, change, (content, requestId) => changeEntry(entry.id, content, requestId));
      close();
      toastWithUndo('Geändert', result);
    } catch (error) {
      // After the message about a change on another device, saving again is a decision.
      if (isRefused(error)) setSeen(rowOf(entry.id)?.updatedAt ?? seen);
      throw error;
    }
  };
  return (
    <div className={css.form} inert={isSaving}>
      <ManualCardForm value={card} onChange={setCard} onValid={setNamed}>
        <Field label="Sprache">
          <Select
            value={lang}
            onChange={setChosen}
            options={languages.map(({ code, name }) => ({ value: code, label: name }))}
          />
        </Field>
      </ManualCardForm>
      {rows.some(({ id, printKey }) => id !== entry.id && printKey === entry.printKey) && (
        <p className={css.note}>{`Gilt auch für deine anderen Einträge ${ofThis}.`}</p>
      )}
      <StateNote from={entry} to={print} />
      <SheetFooter>
        <Button kind="primary" wide busy={isSaving} disabled={!isNamed} onClick={() => run(save)}>
          Speichern
        </Button>
      </SheetFooter>
    </div>
  );
};

export interface ManualCardSheetProps {
  sheet: SheetControl<undefined>;
  /** An entry with it. */
  entry: CollectionRow;
}

/** Corrects what was typed about a card or a product the catalogue does not know. */
export const ManualCardSheet = ({ sheet, entry }: ManualCardSheetProps) => (
  <Sheet sheet={sheet} title={`Angaben ${entry.product ? 'zum' : 'zur'} ${kindWord(entry)}`} tall>
    <CorrectionForm entry={entry} />
  </Sheet>
);

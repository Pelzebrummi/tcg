import { useState } from 'react';
import type { ManualCard } from '#shared/api.ts';
import type { CollectionRow } from '#shared/card.ts';
import { useAction } from '../../app/action.ts';
import { changeEntry, rowOf, toastWithUndo } from '../../app/changes.ts';
import { useCollection, useGame, useSettings } from '../../app/queries.ts';
import { useReturned, useUnsaved } from '../../app/unsaved.ts';
import { Button } from '../../ui/Button.tsx';
import { Field, Select } from '../../ui/fields.tsx';
import { Sheet, type SheetControl, SheetFooter, useCloseSheet } from '../../ui/Sheet.tsx';
import { draftOf } from '../entry/draft.ts';
import { ManualCardForm } from './ManualCardForm.tsx';
import css from './ManualCardSheet.module.css';

const typedFacts = ({ game, name, set, number, rarity }: CollectionRow): ManualCard => ({
  ...{ game, name, number, rarity },
  // Without the name of a set the key ends here, and the server calls it "Ohne Set".
  setName: set.key.endsWith('/') ? '' : set.name,
});

interface Entered {
  card: ManualCard;
  chosen: string;
}

const CorrectionForm = ({ entry }: { entry: CollectionRow }) => {
  const again = useReturned<Entered>('correction');
  const [card, setCard] = useState(() => again?.card ?? typedFacts(entry));
  const [chosen, setChosen] = useState(again?.chosen ?? entry.lang);
  /** The state of the entry that the form is about. */
  const [seen, setSeen] = useState(entry.updatedAt);
  const [isNamed, setNamed] = useState(true);
  const [isSaving, run] = useAction();
  const close = useCloseSheet();
  const isChanged = chosen !== entry.lang || JSON.stringify(card) !== JSON.stringify(typedFacts(entry));
  const entered: Entered | null = isChanged && !isSaving ? { card, chosen } : null;
  const settle = useUnsaved('correction', entered, 'Änderungen nicht gespeichert');
  const { rows } = useCollection();
  const { languages } = useGame(card.game);
  const langs = languages.map(({ code }) => code);
  const { lang } = draftOf({ game: card.game, langs, variants: [] }, useSettings(), { lang: chosen });
  const save = async () => {
    try {
      const result = await changeEntry(entry.id, { manual: card, lang, seen });
      settle();
      close();
      toastWithUndo('Geändert', result);
    } catch (error) {
      // After the message about a change on another device, saving again is a decision.
      setSeen(rowOf(entry.id)?.updatedAt ?? seen);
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
        <p className={css.note}>Gilt auch für deine anderen Einträge dieser Karte.</p>
      )}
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
  /** An entry with the card. */
  entry: CollectionRow;
}

/** Corrects what was typed about a card the catalogue does not know. */
export const ManualCardSheet = ({ sheet, entry }: ManualCardSheetProps) => (
  <Sheet sheet={sheet} title="Angaben zur Karte" tall>
    <CorrectionForm entry={entry} />
  </Sheet>
);

import { useState } from 'react';
import type { EntryFields } from '#shared/api.ts';
import { useAction } from '../../app/action.ts';
import { useGame, useGames, useSettings } from '../../app/queries.ts';
import { useKept } from '../../app/screen.ts';
import { Button } from '../../ui/Button.tsx';
import { Field, Fields, MoneyField, Select } from '../../ui/fields.tsx';
import { SheetFooter } from '../../ui/Sheet.tsx';
import { emptyManualCard, ManualCardForm } from '../catalog/ManualCardForm.tsx';
import { savedFacts } from '../catalog/manual.ts';
import { draftOf } from '../entry/draft.ts';
import { EntryForm } from '../entry/EntryForm.tsx';
import { SaveBar } from '../entry/SaveBar.tsx';
import { confirmPhoto } from './confirm.ts';
import css from './ManualPage.module.css';

/** Describes what is on a photo by hand, when the catalogue does not have it. */
export const ManualPage = ({ id }: { id: string }) => {
  const [first] = useGames();
  // The photo waits, and so does what was already typed.
  const [card, setCard] = useKept('manual', () => emptyManualCard(first!.id), id);
  const { languages } = useGame(card.game);
  const [chosen, setChosen] = useKept<Partial<EntryFields>>('manual-entry', {}, id);
  const [isNamed, setNamed] = useState(card.name.trim() !== '');
  const [isPrice, setPrice] = useState(true);
  const [isValid, setValid] = useState(true);
  const [isSaving, run] = useAction();

  const langs = languages.map(({ code }) => code);
  const print = { game: card.game, product: card.product ?? null, langs, variants: [] };
  const { variantKey: _none, ...entry } = draftOf(print, useSettings(), chosen);
  const change = (changes: Partial<EntryFields>) => setChosen((current) => ({ ...current, ...changes }));
  return (
    <>
      <div className={css.form} inert={isSaving}>
        <ManualCardForm value={card} onChange={setCard} onValid={setNamed}>
          <Field label="Sprache">
            <Select
              value={entry.lang}
              onChange={(lang) => change({ lang })}
              options={languages.map(({ code, name }) => ({ value: code, label: name }))}
            />
          </Field>
        </ManualCardForm>
        <Fields>
          <Field label="Eigener Preis" note="Für ein Stück. Einen Marktpreis gibt es dafür nicht.">
            <MoneyField
              withoutZero
              value={entry.ownPrice}
              onChange={(ownPrice) => change({ ownPrice })}
              onValid={setPrice}
            />
          </Field>
        </Fields>
        <EntryForm
          product={print.product}
          variants={[]}
          value={{ ...entry, variantKey: '' }}
          onChange={change}
          onValid={setValid}
          withoutOwnPrice
        />
      </div>
      <SheetFooter>
        <SaveBar entry={entry}>
          <Button
            kind="primary"
            wide
            busy={isSaving}
            disabled={!isNamed || !isPrice || !isValid}
            onClick={() => run(() => confirmPhoto(id, { ...entry, manual: savedFacts(card) }))}
          >
            In die Sammlung
          </Button>
        </SaveBar>
      </SheetFooter>
    </>
  );
};

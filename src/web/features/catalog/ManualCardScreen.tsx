import { useEffect, useState } from 'react';
import type { EntryFields } from '#shared/api.ts';
import { useAction } from '../../app/action.ts';
import { addEntry, newRequestId, toastWithUndo } from '../../app/changes.ts';
import { useGame, useGames, useSettings } from '../../app/queries.ts';
import { router } from '../../app/router.ts';
import { useKept } from '../../app/screen.ts';
import { holdUpdates } from '../../app/update.ts';
import { Button } from '../../ui/Button.tsx';
import { Field, Fields, MoneyField, Select } from '../../ui/fields.tsx';
import { Screen } from '../../ui/Screen.tsx';
import { draftOf } from '../entry/draft.ts';
import { EntryForm } from '../entry/EntryForm.tsx';
import { SaveBar } from '../entry/SaveBar.tsx';
import { emptyManualCard, ManualCardForm } from './ManualCardForm.tsx';
import css from './ManualCardScreen.module.css';
import { knownFacts } from './manual.ts';

/** Adds a card the catalogue does not know. */
export default function ManualCardScreen() {
  const [first] = useGames();
  const [card, setCard] = useKept('card', () => ({ ...emptyManualCard(first!.id), ...knownFacts() }));
  const { languages } = useGame(card.game);
  const [chosen, setChosen] = useKept<Partial<EntryFields>>('entry', {});
  const [isNamed, setNamed] = useState(false);
  const [isPrice, setPrice] = useState(true);
  const [isValid, setValid] = useState(true);
  const [isSaving, run] = useAction();
  const [requestId] = useState(newRequestId);
  useEffect(holdUpdates, []);

  const langs = languages.map(({ code }) => code);
  const { variantKey: _none, ...entry } = draftOf({ game: card.game, langs, variants: [] }, useSettings(), chosen);
  const change = (changes: Partial<EntryFields>) => setChosen((current) => ({ ...current, ...changes }));
  const save = async () => {
    const { key } = router.place();
    const result = await addEntry({ ...entry, manual: card, requestId });
    // Someone who has gone on in the meantime is not called back.
    if (router.place().key === key) router.replace(`/sammlung/${result.rows[0]!.id}`);
    toastWithUndo(`${entry.quantity} × ${card.name.trim()} hinzugefügt`, result);
  };
  return (
    <Screen title="Selbst eintragen" back={{ to: '/suchen', label: 'Suche' }} width="reading">
      <div className={css.form}>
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
          <Field label="Eigener Preis" note="Für ein Stück. Einen Marktpreis gibt es für diese Karte nicht.">
            <MoneyField
              value={entry.ownPrice}
              onChange={(ownPrice) => change({ ownPrice: ownPrice || null })}
              onValid={setPrice}
            />
          </Field>
        </Fields>
        <EntryForm
          variants={[]}
          value={{ ...entry, variantKey: '' }}
          onChange={change}
          onValid={setValid}
          withoutOwnPrice
        />
      </div>
      <div className={css.save}>
        <SaveBar each={entry.ownPrice} quantity={entry.quantity}>
          <Button
            kind="primary"
            wide
            busy={isSaving}
            disabled={!isNamed || !isPrice || !isValid}
            onClick={() => run(save)}
          >
            In die Sammlung
          </Button>
        </SaveBar>
      </div>
    </Screen>
  );
}

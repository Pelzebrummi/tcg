import { useEffect, useState } from 'react';
import type { EntryFields } from '#shared/api.ts';
import { kindWord } from '#shared/products.ts';
import { type About, addCard, collectionStand } from '../../app/attempts.ts';
import { useGame, useGames, useSettings } from '../../app/queries.ts';
import { router } from '../../app/router.ts';
import { useKept } from '../../app/screen.ts';
import { useUnsaved } from '../../app/unsaved.ts';
import { holdUpdates } from '../../app/update.ts';
import { Button } from '../../ui/Button.tsx';
import { Field, Fields, MoneyField, Select } from '../../ui/fields.tsx';
import { Screen } from '../../ui/Screen.tsx';
import { draftOf } from '../entry/draft.ts';
import { EntryForm } from '../entry/EntryForm.tsx';
import { SaveBar } from '../entry/SaveBar.tsx';
import { emptyManualCard, ManualCardForm } from './ManualCardForm.tsx';
import css from './ManualCardScreen.module.css';
import { knownFacts, savedFacts } from './manual.ts';

/** Adds a card or a product the catalogue does not know. */
export default function ManualCardScreen() {
  const [first] = useGames();
  const [{ key }] = useState(router.place);
  const [start, setStart] = useKept('start', () => ({ ...emptyManualCard(first!.id), ...knownFacts() }));
  const [card, setCard] = useKept('card', start);
  const { languages } = useGame(card.game);
  const [chosen, setChosen] = useKept<Partial<EntryFields>>('entry', {});
  const [isNamed, setNamed] = useState(false);
  const [isPrice, setPrice] = useState(true);
  const [isValid, setValid] = useState(true);
  useEffect(holdUpdates, []);
  const [stand] = useState(() => `${key}/${collectionStand()}`);
  const about: About = { card: 'manual', stand };
  const name = card.name.trim();
  const [isSaving, run] = useUnsaved('manual', {
    isChanged: Object.keys(chosen).length > 0 || JSON.stringify(card) !== JSON.stringify(start),
    name,
    message: `${kindWord(card)} nicht hinzugefügt`,
    about,
  });

  const langs = languages.map(({ code }) => code);
  const print = { game: card.game, product: card.product ?? null, langs, variants: [] };
  const { variantKey: _none, ...entry } = draftOf(print, useSettings(), chosen);
  const change = (changes: Partial<EntryFields>) => setChosen((current) => ({ ...current, ...changes }));
  const save = async () => {
    const { rows, tell } = await addCard(about, { ...entry, manual: savedFacts(card) });
    if (router.place().key === key) router.replace(`/sammlung/${rows[0]!.id}`);
    else {
      // Someone who has gone on in the meantime is not called back. What stays in the tab is for the next card.
      const next = emptyManualCard(card.game);
      setStart(next);
      setCard(next);
      setChosen({});
    }
    tell(name);
  };
  return (
    <Screen title="Selbst eintragen" back={{ to: '/suchen', label: 'Suche' }} width="reading">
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
      <div className={css.save}>
        <SaveBar entry={entry}>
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

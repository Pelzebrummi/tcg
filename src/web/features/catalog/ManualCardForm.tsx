import { useEffect } from 'react';
import type { ManualCard } from '#shared/api.ts';
import { useGames } from '../../app/queries.ts';
import { Field, Fields, Select, TextField } from '../../ui/fields.tsx';

export const emptyManualCard = (game: string): ManualCard => ({
  game,
  name: '',
  setName: '',
  number: null,
  rarity: null,
});

export interface ManualCardFormProps {
  value: ManualCard;
  onChange: (card: ManualCard) => void;
  /** False as long as the card has no name. */
  onValid: (valid: boolean) => void;
}

/** Facts of a card the catalogue does not know. */
export const ManualCardForm = ({ value, onChange, onValid }: ManualCardFormProps) => {
  const games = useGames();
  const isValid = value.name.trim() !== '';
  useEffect(() => onValid(isValid), [isValid, onValid]);
  const set = (changes: Partial<ManualCard>) => onChange({ ...value, ...changes });
  return (
    <Fields>
      {games.length > 1 && (
        <Field label="Spiel">
          <Select
            label="Spiel"
            value={value.game}
            onChange={(game) => set({ game })}
            options={games.map(({ id, name }) => ({ value: id, label: name }))}
          />
        </Field>
      )}
      <Field label="Name">
        <TextField value={value.name} onChange={(name) => set({ name })} placeholder="Wie auf der Karte" />
      </Field>
      <Field label="Set">
        <TextField value={value.setName} onChange={(setName) => set({ setName })} placeholder="freiwillig" />
      </Field>
      <Field label="Nummer">
        <TextField
          value={value.number ?? ''}
          onChange={(number) => set({ number: number || null })}
          placeholder="freiwillig"
        />
      </Field>
      <Field label="Seltenheit">
        <TextField
          value={value.rarity ?? ''}
          onChange={(rarity) => set({ rarity: rarity || null })}
          placeholder="freiwillig"
        />
      </Field>
    </Fields>
  );
};

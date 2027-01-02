import { type ReactNode, useEffect } from 'react';
import type { ManualCard } from '#shared/api.ts';
import { type Kind, PRODUCT_NAMES, PRODUCTS } from '#shared/products.ts';
import { useGames } from '../../app/queries.ts';
import { Field, Fields, Segmented, Select, TextField } from '../../ui/fields.tsx';
import { ASSUMED_TYPE } from './manual.ts';

const KINDS: { value: Kind; label: string }[] = [
  { value: 'card', label: 'Karte' },
  { value: 'product', label: 'Produkt' },
];
const TYPES = PRODUCTS.map((type) => ({ value: type, label: PRODUCT_NAMES[type] }));

export const emptyManualCard = (game: string): ManualCard => ({
  game,
  product: null,
  name: '',
  setName: '',
  number: null,
  rarity: null,
});

export interface ManualCardFormProps {
  value: ManualCard;
  onChange: (card: ManualCard) => void;
  /** False as long as there is no name. */
  onValid: (valid: boolean) => void;
  /** Further lines on the same card, for example the language. */
  children?: ReactNode;
}

/** Facts of a card or a product the catalogue does not know. */
export const ManualCardForm = ({ value, onChange, onValid, children }: ManualCardFormProps) => {
  const games = useGames();
  const isValid = value.name.trim() !== '';
  useEffect(() => onValid(isValid), [isValid, onValid]);
  const set = (changes: Partial<ManualCard>) => onChange({ ...value, ...changes });
  const { product } = value;
  return (
    <Fields>
      <Field label="Was ist es?">
        <Segmented
          label="Was ist es?"
          value={product ? 'product' : 'card'}
          onChange={(kind) => set({ product: kind === 'product' ? ASSUMED_TYPE : null })}
          options={KINDS}
        />
      </Field>
      {product && (
        <Field label="Produktart">
          <Select value={product} onChange={(type) => set({ product: type })} options={TYPES} />
        </Field>
      )}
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
        <TextField
          value={value.name}
          onChange={(name) => set({ name })}
          placeholder={product ? 'Wie auf der Packung' : 'Wie auf der Karte'}
          size={40}
          maxLength={200}
        />
      </Field>
      <Field label="Set">
        <TextField
          value={value.setName}
          onChange={(setName) => set({ setName })}
          placeholder="freiwillig"
          size={40}
          maxLength={200}
        />
      </Field>
      {!product && (
        <>
          <Field label="Nummer">
            <TextField
              value={value.number ?? ''}
              onChange={(number) => set({ number: number || null })}
              placeholder="freiwillig"
              maxLength={50}
            />
          </Field>
          <Field label="Seltenheit">
            <TextField
              value={value.rarity ?? ''}
              onChange={(rarity) => set({ rarity: rarity || null })}
              placeholder="freiwillig"
              maxLength={100}
            />
          </Field>
        </>
      )}
      {children}
    </Fields>
  );
};

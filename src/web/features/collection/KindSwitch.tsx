import type { Kind } from '#shared/products.ts';
import { Segmented } from '../../ui/fields.tsx';
import css from './KindSwitch.module.css';

const BOTH = 'both';
const OPTIONS = [
  { value: BOTH, label: 'Alle' },
  { value: 'card', label: 'Karten' },
  { value: 'product', label: 'Produkte' },
] as const;

export interface KindSwitchProps {
  /** Null shows cards and products. */
  kind: Kind | null;
  onChange: (kind: Kind | null) => void;
}

/** Shows only the cards or only the products of a collection that has both. */
export const KindSwitch = ({ kind, onChange }: KindSwitchProps) => (
  <div className={css.switch}>
    <Segmented
      label="Karten oder Produkte"
      value={kind ?? BOTH}
      onChange={(next) => onChange(next === BOTH ? null : next)}
      options={OPTIONS}
    />
  </div>
);

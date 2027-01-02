import { useId } from 'react';
import { CONDITION_NAMES, type Condition, PRODUCT_CONDITIONS, type ProductCondition } from '#shared/conditions.ts';
import { hasMarketPrice, shareOf } from '#shared/valuation.ts';
import { useSettings } from '../../app/queries.ts';
import { Choice, Choices } from '../../ui/Choice.tsx';

const HINTS: Record<ProductCondition, string> = {
  SEALED: 'Folie und Karton heil',
  DAMAGED: 'Folie gerissen oder Karton eingedrückt',
  OPENED: 'nicht mehr original verpackt',
};

export interface ProductConditionsProps {
  value: Condition;
  onChange: (condition: ProductCondition) => void;
  /** Whether there is a market price at all. What was typed by hand has none. */
  hasMarket: boolean;
}

/** The state a product is in, and what each of them means for its value. */
export const ProductConditions = ({ value, onChange, hasMarket }: ProductConditionsProps) => {
  const { factors } = useSettings();
  const name = useId();
  const effectOf = (condition: ProductCondition) => {
    if (!hasMarketPrice(condition)) return 'zählt nur mit einem eigenen Preis';
    if (!hasMarket) return null;
    const percent = shareOf({ condition, grader: null, ownPrice: null }, factors);
    return percent < 100 ? `zählt mit ${100 - percent} % Abschlag` : 'zählt zum Marktpreis';
  };
  return (
    <Choices label="Zustand">
      {PRODUCT_CONDITIONS.map((condition) => (
        <Choice
          key={condition}
          name={name}
          title={CONDITION_NAMES[condition]}
          detail={[HINTS[condition], effectOf(condition)].filter(Boolean).join(', ')}
          checked={condition === value}
          onChange={() => onChange(condition)}
        />
      ))}
    </Choices>
  );
};

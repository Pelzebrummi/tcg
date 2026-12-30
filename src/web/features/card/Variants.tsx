import type { VariantInfo } from '#shared/card.ts';
import { useKept } from '../../app/screen.ts';
import { Button } from '../../ui/Button.tsx';
import { VariantChoice } from '../entry/EntryForm.tsx';
import css from './Variants.module.css';

/** Few cards have more, but some have dozens of stamps. Those must not push the price off the screen. */
const FEW = 4;

export interface VariantsProps {
  variants: readonly VariantInfo[];
  value: string;
  onChange: (key: string) => void;
}

/** The versions of the card to choose from. The page shows the chosen one. */
export const Variants = ({ variants, value, onChange }: VariantsProps) => {
  const [isAll, setAll] = useKept('all-variants', false);
  if (variants.length < 2) return null;
  const isLong = variants.length > FEW + 1;
  const shown = isLong && !isAll ? variants.filter(({ key }, i) => i < FEW || key === value) : variants;
  return (
    <div className={css.variants}>
      {/* The price right below explains itself. */}
      <VariantChoice variants={shown} value={value} onChange={onChange} withoutNote />
      {isLong && (
        <Button kind="plain" onClick={() => setAll(!isAll)}>
          {isAll ? 'Weniger zeigen' : `Alle ${variants.length} Varianten zeigen`}
        </Button>
      )}
    </div>
  );
};

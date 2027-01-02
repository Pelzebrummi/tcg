import { CaretDownIcon } from '@phosphor-icons/react/CaretDown';
import { shortPiecesText } from '#shared/counts.ts';
import { cx } from '../../ui/cx.ts';
import { Amount } from '../../ui/Price.tsx';
import css from './Divider.module.css';
import type { CardGroup } from './lines.ts';

/** The tab of a divider with the name of the group. */
export const DividerTab = ({ label, isFolded }: { label: string | null; isFolded: boolean }) => (
  <span className={css.tab}>
    <CaretDownIcon className={cx(css.caret, isFolded && css.closed)} size={13} weight="bold" aria-hidden />
    <span className={css.label}>{label}</span>
  </span>
);

export interface DividerProps {
  group: CardGroup;
  isFolded: boolean;
  onFold: (button: HTMLElement) => void;
}

/** The divider in front of a group of cards, as in a filing cabinet. A tap folds the cards away. */
export const Divider = ({ group: { label, totals }, isFolded, onFold }: DividerProps) => (
  <h2 className={cx(css.divider, isFolded && css.folded)}>
    <button type="button" aria-expanded={!isFolded} onClick={(event) => onFold(event.currentTarget)}>
      <DividerTab label={label} isFolded={isFolded} />
      <span className={css.sums}>
        <Amount cents={totals.value} />
        <span className={css.count}>{shortPiecesText(totals)}</span>
      </span>
    </button>
  </h2>
);

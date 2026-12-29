import { XIcon } from '@phosphor-icons/react/X';
import type { CollectionRow } from '#shared/card.ts';
import { CONDITION_NAMES } from '#shared/conditions.ts';
import { dayOf, formatDay } from '#shared/days.ts';
import { formatMoney } from '#shared/money.ts';
import { cardName } from '#shared/names.ts';
import { router } from '../../app/router.ts';
import { Button, IconButton } from '../../ui/Button.tsx';
import { CardPicture } from '../../ui/CardPicture.tsx';
import { Stepper } from '../../ui/fields.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { PriceNote } from '../../ui/Price.tsx';
import { Caption } from '../card/Caption.tsx';
import { useQuantity } from '../card/useQuantity.ts';
import { ValueHead } from '../card/ValueHead.tsx';
import css from './Details.module.css';
import { gradeOf } from './texts.ts';

export interface DetailsProps {
  row: CollectionRow;
  onEdit: () => void;
  onClose: () => void;
}

/** The chosen card beside the table. */
export const Details = ({ row, onEdit, onClose }: DetailsProps) => {
  const { quantity, change, save } = useQuantity(row);
  const { price, paid } = row;
  const facts: [label: string, value: string | null][] = [
    ['Variante', row.variant],
    ['Zustand', CONDITION_NAMES[row.condition]],
    ['Bewertung', gradeOf(row)],
    ['Lagerort', row.location],
    ['Bezahlt', paid === null ? null : `${formatMoney(paid)}${quantity > 1 ? ' je Stück' : ''}`],
    ['Gekauft am', row.paidOn && formatDay(row.paidOn)],
    ['Hinzugefügt am', formatDay(dayOf(new Date(row.addedAt)))],
    ['Notiz', row.note],
  ];
  return (
    <aside className={css.details} aria-label="Einzelheiten">
      <div className={css.close}>
        <IconButton label="Schließen" icon={<XIcon size={15} weight="bold" />} filled onClick={onClose} />
      </div>
      <div className={css.picture}>
        <CardPicture game={row.game} image={row.image} name={cardName(row)} width={300} eager />
      </div>
      <h2>{cardName(row)}</h2>
      <Caption card={row} langs={[row.lang]} isManual={row.printKey.startsWith('manual/')} />
      <Paper>
        <ValueHead cents={price.value === null ? null : price.value * quantity} flags={[]}>
          {price.value !== null && quantity > 1 && <span>{`${quantity} × ${formatMoney(price.value)}`}</span>}
          {price.value !== null && <PriceNote price={price} />}
        </ValueHead>
        <dl className={css.facts}>
          {facts.map(
            ([label, value]) =>
              value && (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ),
          )}
        </dl>
      </Paper>
      <div className={css.actions}>
        <Stepper value={quantity} max={9999} onChange={change} />
        <Button
          kind="primary"
          onClick={() => {
            save();
            onEdit();
          }}
        >
          Bearbeiten
        </Button>
      </div>
      <Button onClick={() => router.push(`/sammlung/${row.id}`)}>Ganze Seite</Button>
    </aside>
  );
};

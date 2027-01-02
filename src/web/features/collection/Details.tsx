import { XIcon } from '@phosphor-icons/react/X';
import { useQuery } from '@tanstack/react-query';
import type { CollectionRow } from '#shared/card.ts';
import { formatMoney } from '#shared/money.ts';
import { cardName } from '#shared/names.ts';
import { hasMarketPrice } from '#shared/valuation.ts';
import { printQuery } from '../../app/queries.ts';
import { router } from '../../app/router.ts';
import { Button, IconButton } from '../../ui/Button.tsx';
import { CardPicture } from '../../ui/CardPicture.tsx';
import { Stepper } from '../../ui/fields.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { GRADED_NOTE, PriceNote } from '../../ui/Price.tsx';
import { Caption } from '../card/Caption.tsx';
import { copyFacts } from '../card/facts.ts';
import { useQuantity } from '../card/useQuantity.ts';
import { ValueHead } from '../card/ValueHead.tsx';
import css from './Details.module.css';

export interface DetailsProps {
  row: CollectionRow;
  onEdit: () => void;
  onClose: () => void;
}

/** The chosen card beside the table. */
export const Details = ({ row, onEdit, onClose }: DetailsProps) => {
  const { quantity, change, save } = useQuantity(row);
  const { price, printKey } = row;
  const isManual = printKey.startsWith('manual/');
  // The form asks for it as well, and would have to wait on a slow connection.
  useQuery({ ...printQuery(printKey), enabled: !isManual });
  return (
    <aside className={css.details} aria-label="Einzelheiten">
      <div className={css.close}>
        <IconButton label="Schließen" icon={<XIcon size={15} weight="bold" />} filled onClick={onClose} />
      </div>
      <div className={css.picture}>
        <CardPicture game={row.game} product={row.product} image={row.image} name={cardName(row)} width={300} eager />
      </div>
      <h2>{cardName(row)}</h2>
      <Caption card={row} langs={[row.lang]} isManual={isManual} />
      <Paper>
        <ValueHead cents={price.value === null ? null : price.value * quantity} flags={[]}>
          {price.value !== null && quantity > 1 && <span>{`${quantity} × ${formatMoney(price.value)}`}</span>}
          {price.value !== null && <PriceNote price={price} />}
          {row.grader && price.value !== null && price.origin !== 'own' && <span>{GRADED_NOTE}</span>}
          {price.value === null && !hasMarketPrice(row.condition) && (
            <span>Der Marktpreis gilt nur für versiegelte Ware.</span>
          )}
        </ValueHead>
        <dl className={css.facts}>
          {copyFacts(row, quantity).map(
            ({ label, value }) =>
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

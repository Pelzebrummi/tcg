import { useMemo } from 'react';
import type { CollectionRow } from '#shared/card.ts';
import { CONDITION_NAMES } from '#shared/conditions.ts';
import { useWide } from '../../app/screen.ts';
import { CardRow } from '../../ui/CardRow.tsx';
import { List } from '../../ui/List.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { Change } from '../../ui/Price.tsx';

/** The name of a product says already what it is. */
const detailOf = ({ quantity, product, condition, variant }: CollectionRow): string => {
  if (quantity > 1) return `${quantity} Stück`;
  return product ? CONDITION_NAMES[condition] : variant;
};

/** The entries whose value has moved most in 30 days, up or down. */
export const Movers = ({ rows }: { rows: readonly CollectionRow[] }) => {
  const wide = useWide();
  const movers = useMemo(
    () =>
      rows
        .flatMap((row) =>
          row.change30 && row.price.value !== null ? [{ row, change: row.change30 * row.quantity }] : [],
        )
        .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
        .slice(0, wide ? 8 : 5),
    [rows, wide],
  );
  if (movers.length === 0) return null;
  return (
    <Paper title="Größte Veränderungen" aside="in 30 Tagen">
      <List>
        {movers.map(({ row, change }) => (
          <CardRow
            key={row.id}
            card={row}
            detail={detailOf(row)}
            value={<Change stacked cents={change} percent={row.change30! / (row.price.value! - row.change30!)} />}
            to={`/sammlung/${row.id}`}
          />
        ))}
      </List>
    </Paper>
  );
};

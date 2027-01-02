import { PlusIcon } from '@phosphor-icons/react/Plus';
import { TrashIcon } from '@phosphor-icons/react/Trash';
import { memo } from 'react';
import type { CollectionRow } from '#shared/card.ts';
import type { ReportField } from '#shared/report/field.ts';
import { useSettings } from '../../app/queries.ts';
import { CardRow, type CardRowProps } from '../../ui/CardRow.tsx';
import { cx } from '../../ui/cx.ts';
import { SwipeRow } from '../../ui/SwipeRow.tsx';
import type { CardActions } from './actions.ts';
import css from './ListRow.module.css';
import { Tick, Tickable } from './Tickable.tsx';
import { copyText } from './texts.ts';
import { Worth } from './Worth.tsx';

export interface ListRowProps {
  row: CollectionRow;
  /** Names the set, for a list whose dividers do not. */
  withSet: boolean;
  /** What the cards are sorted by, if one would not see it otherwise. */
  figure: ReportField | null;
  isChoosing: boolean;
  isChosen: boolean;
  actions: CardActions;
}

/** An entry of the collection in the list. Pushed to the left it offers one more copy and deleting. */
export const ListRow = memo(({ row, withSet, figure, isChoosing, isChosen, actions }: ListRowProps) => {
  const { defaultCondition } = useSettings();
  const content: CardRowProps = {
    as: 'div',
    card: row,
    detail: copyText(row, defaultCondition, withSet),
    value: <Worth row={row} figure={figure} />,
  };
  return (
    <div className={cx(css.row, isChosen && css.chosen)}>
      {isChoosing ? (
        <Tickable isChosen={isChosen} onToggle={() => actions.toggle(row.id)}>
          <div className={css.ticked}>
            <Tick isChosen={isChosen} />
            <CardRow {...content} />
          </div>
        </Tickable>
      ) : (
        <SwipeRow
          actions={[
            {
              label: row.product ? 'Noch eins' : 'Noch eine',
              icon: <PlusIcon size={20} weight="bold" />,
              run: () => actions.addOne(row),
            },
            { label: 'Löschen', icon: <TrashIcon size={20} />, kind: 'danger', run: () => actions.remove([row]) },
          ]}
        >
          <CardRow {...content} to={`/sammlung/${row.id}`} />
        </SwipeRow>
      )}
    </div>
  );
});

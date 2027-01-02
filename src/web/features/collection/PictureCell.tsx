import { memo } from 'react';
import type { CollectionRow } from '#shared/card.ts';
import { cardName } from '#shared/names.ts';
import type { ReportField } from '#shared/report/field.ts';
import { CardPicture } from '../../ui/CardPicture.tsx';
import { cx } from '../../ui/cx.ts';
import { Link } from '../../ui/Link.tsx';
import { Amount } from '../../ui/Price.tsx';
import { Cell } from '../reports/Figure.tsx';
import css from './PictureCell.module.css';
import { pressLink, type RowActions } from './rowActions.ts';
import { Tick, Tickable } from './Tickable.tsx';
import { doubtOf } from './Worth.tsx';

export interface PictureCellProps {
  row: CollectionRow;
  /** Width of the picture on screen. */
  width: number;
  /** What the cards are sorted by, if one would not see it otherwise. */
  figure: ReportField | null;
  isActive: boolean;
  isChoosing: boolean;
  isChosen: boolean;
  actions: RowActions;
}

/** An entry of the collection as a picture, with what all its pieces are worth. */
export const PictureCell = memo((props: PictureCellProps) => {
  const { row, width, figure, isActive, isChoosing, isChosen, actions } = props;
  const { quantity, price } = row;
  const doubt = doubtOf(row);
  const className = cx(css.cell, isActive && css.active, isChosen && css.chosen);
  const content = (
    <>
      <span className={css.picture}>
        <CardPicture game={row.game} product={row.product} image={row.image} name={cardName(row)} width={width} />
        {quantity > 1 && <span className={css.count}>{`${quantity}×`}</span>}
        {isChoosing && (
          <span className={css.tick}>
            <Tick isChosen={isChosen} />
          </span>
        )}
      </span>
      <span className="visually-hidden">{cardName(row)}</span>
      <span className={css.worth}>
        <Amount cents={price.value === null ? null : price.value * quantity} />
      </span>
      {figure && (
        <small className={css.note}>
          <Cell field={figure} row={row} />
        </small>
      )}
      {doubt && <small className={css.note}>{doubt}</small>}
    </>
  );
  return isChoosing ? (
    <Tickable isChosen={isChosen} onToggle={(keys) => actions.tick(row, keys)}>
      <span className={className}>{content}</span>
    </Tickable>
  ) : (
    <Link to={`/sammlung/${row.id}`} className={className} onClick={(event) => pressLink(event, row, actions)}>
      {content}
    </Link>
  );
});

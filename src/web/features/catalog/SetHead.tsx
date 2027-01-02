import type { ReactNode } from 'react';
import type { CollectionRow, SetRef } from '#shared/card.ts';
import { piecesText } from '#shared/counts.ts';
import { dayOf, formatDay } from '#shared/days.ts';
import type { LanguageMeta } from '#shared/game.ts';
import { formatMoney } from '#shared/money.ts';
import { setName } from '#shared/names.ts';
import { totalsOf } from '#shared/report/totals.ts';
import { Button } from '../../ui/Button.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { Progress } from '../../ui/Progress.tsx';
import css from './SetHead.module.css';

export interface SetHeadProps {
  set: SetRef;
  /** How many different cards it has in the chosen language. Products are none. */
  cards: number;
  /** How many of them the person has, however many pieces. */
  owned: number;
  /** The entries of the collection from this set, products included. */
  rows: readonly CollectionRow[];
  /** All languages of the set. */
  languages: readonly LanguageMeta[];
  /** Chooses one of them. */
  choice: ReactNode;
  /** Leads to the products further down. */
  onProducts?: (() => void) | undefined;
}

/** How far the collection has got with a set, what it is worth, and what is printed on the pack. */
export const SetHead = ({ set, cards, owned, rows, languages, choice, onProducts }: SetHeadProps) => {
  const { value, pieces, withoutPrice } = totalsOf(rows);
  const priced = value === null ? rows : rows.filter(({ price }) => price.value !== null);
  const { code, released, series } = set;
  const isOut = released !== null && released <= dayOf(new Date());
  const facts = [
    [setName(set) !== set.name && set.name],
    [code, released && `${isOut ? 'erschienen' : 'erscheint'} am ${formatDay(released)}`],
    [series, !choice && languages[0]?.name],
  ].map((parts) => parts.filter(Boolean).join(', '));
  return (
    <Paper>
      {(cards > 0 || pieces > 0) && (
        <div className={css.progress}>
          {cards > 0 && (
            <p>
              <strong>{`${owned} von ${cards}`}</strong>
              verschiedenen Karten
            </p>
          )}
          {pieces > 0 && (
            <p>
              <strong>{value === null ? 'kein Preis' : formatMoney(value)}</strong>
              {`für ${piecesText(totalsOf(priced))}`}
              {value !== null && withoutPrice > 0 && `, ${withoutPrice} ohne Preis`}
            </p>
          )}
          {cards > 0 && <Progress value={owned / cards} />}
        </div>
      )}
      <div className={css.facts}>
        <div>
          {facts.filter(Boolean).map((text) => (
            <p key={text}>{text}</p>
          ))}
        </div>
        {choice}
      </div>
      {onProducts && (
        <div className={css.more}>
          <Button kind="plain" onClick={onProducts}>
            Zu den Produkten
          </Button>
        </div>
      )}
    </Paper>
  );
};

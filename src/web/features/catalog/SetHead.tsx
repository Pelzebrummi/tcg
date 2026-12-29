import type { CollectionRow, PrintSummary } from '#shared/card.ts';
import { dayOf, formatDay } from '#shared/days.ts';
import { formatMoney } from '#shared/money.ts';
import { setName } from '#shared/names.ts';
import { totalsOf } from '#shared/report/totals.ts';
import { useGame } from '../../app/queries.ts';
import { Paper } from '../../ui/Paper.tsx';
import { Progress } from '../../ui/Progress.tsx';
import { cardsText } from '../collection/texts.ts';
import css from './SetHead.module.css';

export interface SetHeadProps {
  /** All cards of the set. */
  cards: readonly PrintSummary[];
  /** How many of them the person has, however many pieces. */
  owned: number;
  /** The entries of the collection from this set. */
  rows: readonly CollectionRow[];
}

/** How far the collection has got with a set, what it is worth, and what is printed on the pack. */
export const SetHead = ({ cards, owned, rows }: SetHeadProps) => {
  const { set, game } = cards[0]!;
  const languages = useGame(game).languages.filter(({ code }) => cards.some(({ langs }) => langs.includes(code)));
  const { value, pieces, withoutPrice } = totalsOf(rows);
  const { code, released, series } = set;
  const isOut = released !== null && released <= dayOf(new Date());
  const facts = [
    [setName(set) !== set.name && set.name],
    [code, released && `${isOut ? 'erschienen' : 'erscheint'} am ${formatDay(released)}`],
    [series, ...languages.map(({ name }) => name)],
  ].map((parts) => parts.filter(Boolean).join(', '));
  return (
    <Paper>
      <div className={css.progress}>
        <p>
          <strong>{`${owned} von ${cards.length}`}</strong>
          verschiedenen Karten
        </p>
        {pieces > 0 && (
          <p>
            <strong>{value === null ? 'kein Preis' : formatMoney(value)}</strong>
            {value === null || withoutPrice === 0
              ? `für ${cardsText(pieces)}`
              : `für ${cardsText(pieces - withoutPrice)}, ${withoutPrice} ohne Preis`}
          </p>
        )}
        <Progress value={owned / cards.length} />
      </div>
      <div className={css.facts}>
        {facts.filter(Boolean).map((text) => (
          <p key={text}>{text}</p>
        ))}
      </div>
    </Paper>
  );
};

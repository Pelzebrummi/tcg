import type { CollectionRow, PrintSummary } from '#shared/card.ts';
import { ALL_CONDITIONS, CONDITION_NAMES } from '#shared/conditions.ts';
import { useGame } from '../../app/queries.ts';
import { List, Row } from '../../ui/List.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { gradeOf } from '../collection/texts.ts';
import { WorthOf } from '../collection/Worth.tsx';

export interface OwnEntriesProps {
  print: Pick<PrintSummary, 'game' | 'langs' | 'variants'>;
  /** Entries of this card. */
  entries: readonly CollectionRow[];
}

/** The copies one has of this card, best condition first. Every line leads to the entry. */
export const OwnEntries = ({ print, entries }: OwnEntriesProps) => {
  const { languages } = useGame(print.game);
  if (entries.length === 0) return null;
  const place = (variantKey: string) => print.variants.findIndex(({ key }) => key === variantKey);
  const sorted = entries.toSorted(
    (a, b) =>
      place(a.variantKey) - place(b.variantKey) ||
      ALL_CONDITIONS.indexOf(a.condition) - ALL_CONDITIONS.indexOf(b.condition),
  );
  return (
    <Paper title="In deiner Sammlung">
      <List>
        {sorted.map((entry) => {
          const { id, quantity, variant, condition, lang, location, price } = entry;
          return (
            <Row
              key={id}
              to={`/sammlung/${id}`}
              title={`${quantity} × ${variant}`}
              detail={[
                CONDITION_NAMES[condition],
                gradeOf(entry),
                print.langs.length > 1 && (languages.find(({ code }) => code === lang)?.name ?? lang),
                location,
              ]
                .filter(Boolean)
                .join(', ')}
              value={<WorthOf price={price} quantity={quantity} />}
            />
          );
        })}
      </List>
    </Paper>
  );
};

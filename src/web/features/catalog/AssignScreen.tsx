import { useRef, useState } from 'react';
import type { CollectionRow } from '#shared/card.ts';
import { conditionText } from '#shared/conditions.ts';
import { cardName, setName } from '#shared/names.ts';
import { useCollection } from '../../app/queries.ts';
import { router, useSheet } from '../../app/router.ts';
import { Button } from '../../ui/Button.tsx';
import { CardRow } from '../../ui/CardRow.tsx';
import { List } from '../../ui/List.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { Screen } from '../../ui/Screen.tsx';
import { EmptyState, ErrorState, Waiting } from '../../ui/states.tsx';
import type { AddRequest } from '../entry/draft.ts';
import { AssignSheet } from './AssignSheet.tsx';
import { SearchFrame } from './SearchFrame.tsx';
import { type SearchWish, useKeptCardSearch } from './search.ts';

const titleOf = (entry: Pick<CollectionRow, 'product'> | undefined): string =>
  entry?.product ? 'Anderes Produkt zuordnen' : 'Andere Karte zuordnen';

/** What was typed in as a card may be a product, because at first there was no other way to enter one. */
const kindFor = ({ product, printKey }: CollectionRow): SearchWish['kind'] =>
  product ? 'product' : printKey.startsWith('manual/') ? '' : 'card';

const Assign = ({ entry }: { entry: CollectionRow }) => {
  const { set, product, variant, variantKey, condition, quantity } = entry;
  const search = useKeptCardSearch({ q: cardName(entry), kind: kindFor(entry), game: entry.game, lang: entry.lang });
  const assign = useSheet<AddRequest>('assign');
  const field = useRef<HTMLInputElement>(null);
  const copy = [setName(set), !product && variant, conditionText(condition), quantity > 1 && `${quantity} Stück`];
  return (
    <SearchFrame
      title={titleOf(entry)}
      back={{ to: `/sammlung/${entry.id}`, label: 'Eintrag' }}
      search={search}
      field={field}
      before={
        <Paper title="Dieser Eintrag">
          <List>
            <CardRow card={entry} detail={copy.filter(Boolean).join(', ')} />
          </List>
        </Paper>
      }
      start={
        product ? (
          <EmptyState title="Welches Produkt ist es?" text="Suche nach dem Namen oder dem Set." />
        ) : (
          <EmptyState title="Welche Karte ist es?" text="Suche nach dem Namen, dem Set oder der Nummer." />
        )
      }
      onPick={({ key }) => assign.open({ printKey: key, variantKey, lang: search.wish.lang || entry.lang })}
    >
      <AssignSheet
        sheet={assign}
        entry={entry}
        known={search.prints?.find(({ key }) => key === assign.data?.printKey)}
      />
    </SearchFrame>
  );
};

/** Corrects what an entry is about: after a wrong scan, or when the catalogue has learned about what was typed by hand. */
export default function AssignScreen({ entryId }: { entryId: string }) {
  const { rows, isLoaded, error, reload } = useCollection();
  const found = rows.find(({ id }) => id === Number(entryId));
  // An entry that merges with another one is gone a moment before the next screen is there.
  const [entry, setEntry] = useState(found);
  if (found && found !== entry) setEntry(found);
  if (entry) return <Assign entry={entry} />;
  return (
    <Screen title={titleOf(entry)} back={{ to: '/sammlung', label: 'Sammlung' }}>
      {isLoaded ? (
        <EmptyState
          title="Diesen Eintrag gibt es nicht mehr"
          text="Er wurde inzwischen gelöscht oder mit einem anderen zusammengelegt."
          action={<Button onClick={() => router.tab('/sammlung')}>Zur Sammlung</Button>}
        />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : (
        <Waiting />
      )}
    </Screen>
  );
}

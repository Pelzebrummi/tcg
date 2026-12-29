import { cardPath, router } from '../../app/router.ts';
import { Screen } from '../../ui/Screen.tsx';
import { SearchBox } from './SearchBox.tsx';
import { SearchResults } from './SearchResults.tsx';
import { useCardSearch } from './search.ts';

/** Finds a card of the catalogue by name, set or number. */
export default function SearchScreen() {
  const search = useCardSearch();
  return (
    <Screen
      title="Karte suchen"
      back={{ to: '/sammlung', label: 'Sammlung' }}
      pinned={<SearchBox search={search} autoFocus />}
    >
      <SearchResults search={search} onPick={({ key }) => router.push(cardPath(key))} />
    </Screen>
  );
}

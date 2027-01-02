import type { Ref } from 'react';
import { useGames } from '../../app/queries.ts';
import { SearchField, Select } from '../../ui/fields.tsx';
import css from './SearchBox.module.css';
import type { CardSearch } from './search.ts';

const KINDS = [
  { value: '', label: 'Alle Arten' },
  { value: 'card', label: 'Karten' },
  { value: 'product', label: 'Produkte' },
] as const;

export interface SearchBoxProps {
  search: CardSearch;
  autoFocus?: boolean;
  ref?: Ref<HTMLInputElement>;
}

/** Search text, kind, game and language of a card search. */
export const SearchBox = ({ search: { wish, change }, autoFocus, ref }: SearchBoxProps) => {
  const games = useGames();
  const chosen = games.filter(({ id }) => wish.game === '' || id === wish.game);
  // The first game that knows a language gives it its name.
  const languages = new Map<string, string>();
  for (const { code, name } of chosen.flatMap((game) => game.languages)) {
    if (!languages.has(code)) languages.set(code, name);
  }
  return (
    <div className={css.box}>
      <SearchField
        ref={ref}
        value={wish.q}
        onChange={(q) => change({ q })}
        placeholder="Name, Set oder Nummer"
        autoFocus={autoFocus}
      />
      <div className={css.choices}>
        <Select label="Art" value={wish.kind} onChange={(kind) => change({ kind })} options={KINDS} />
        {games.length > 1 && (
          <Select
            label="Spiel"
            value={wish.game}
            onChange={(game) => change({ game, lang: '' })}
            options={[
              { value: '', label: 'Alle Spiele' },
              ...games.map(({ id, name }) => ({ value: id, label: name })),
            ]}
          />
        )}
        <Select
          label="Sprache"
          value={wish.lang}
          onChange={(lang) => change({ lang })}
          options={[
            { value: '', label: 'Alle Sprachen' },
            ...[...languages].map(([value, label]) => ({ value, label })),
          ]}
        />
      </div>
    </div>
  );
};

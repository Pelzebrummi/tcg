import type { Ref } from 'react';
import { useGames } from '../../app/queries.ts';
import { SearchField, Select } from '../../ui/fields.tsx';
import css from './SearchBox.module.css';
import type { CardSearch } from './search.ts';

export interface SearchBoxProps {
  search: CardSearch;
  autoFocus?: boolean;
  ref?: Ref<HTMLInputElement>;
}

/** Search text, game and language of a card search. */
export const SearchBox = ({ search: { wish, change }, autoFocus, ref }: SearchBoxProps) => {
  const games = useGames();
  const chosen = games.filter(({ id }) => wish.game === '' || id === wish.game);
  const languages = new Map(chosen.flatMap((game) => game.languages.map(({ code, name }) => [code, name])));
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

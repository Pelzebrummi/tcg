import { useGame } from '../app/queries.ts';
import css from './LangBadge.module.css';

/** Language of a card in two letters, with the full name for screen readers and as a tooltip. */
export const LangBadge = ({ game, lang }: { game: string; lang: string }) => {
  const language = useGame(game).languages.find(({ code }) => code === lang);
  const name = language?.name ?? lang;
  return (
    <span className={css.badge} title={name}>
      <span aria-hidden>{language?.short ?? lang.toUpperCase()}</span>
      <span className="visually-hidden">{name}</span>
    </span>
  );
};

import { useQueries } from '@tanstack/react-query';
import type { PrintDetail } from '#shared/card.ts';
import { printQuery, useGame } from '../../app/queries.ts';
import { cardPath } from '../../app/router.ts';
import { useKept } from '../../app/screen.ts';
import { CardPicture } from '../../ui/CardPicture.tsx';
import { List, Row } from '../../ui/List.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { WorthOf } from '../collection/Worth.tsx';
import css from './Siblings.module.css';

type Sibling = PrintDetail['siblings'][number];

const FEW = 5;

interface SiblingListProps {
  title: string;
  game: string;
  siblings: readonly Sibling[];
  titleOf: (sibling: Sibling) => string;
  detailOf: (sibling: Sibling) => string;
}

/** The price of a sibling comes with its page, which is then there at once when someone opens it. */
const SiblingList = ({ title, game, siblings, titleOf, detailOf }: SiblingListProps) => {
  const [isAll, setAll] = useKept(title, false);
  const shown = isAll || siblings.length <= FEW + 1 ? siblings : siblings.slice(0, FEW);
  const prints = useQueries({ queries: shown.map(({ key }) => printQuery(key)) });
  if (siblings.length === 0) return null;
  return (
    <Paper title={title}>
      <List>
        {shown.map((sibling, i) => {
          const print = prints[i]?.data;
          const variant = print?.variants.find(({ isDefault }) => isDefault) ?? print?.variants[0];
          return (
            <Row
              key={sibling.key}
              to={cardPath(sibling.key)}
              leading={
                <CardPicture
                  game={game}
                  product={print?.product}
                  image={print?.image ?? null}
                  name={titleOf(sibling)}
                  width={46}
                />
              }
              title={titleOf(sibling)}
              detail={detailOf(sibling)}
              value={<span className={css.price}>{variant && <WorthOf price={variant.price} />}</span>}
            />
          );
        })}
        {shown.length < siblings.length && (
          <Row
            title={<span className={css.more}>{`Alle ${siblings.length} zeigen`}</span>}
            onClick={() => setAll(true)}
          />
        )}
      </List>
    </Paper>
  );
};

/** The same card in other languages and in other print runs of this one. */
export const Siblings = ({ print: { game, langs, siblings } }: { print: PrintDetail }) => {
  const { languages } = useGame(game);
  const order = (lang: string) => languages.findIndex(({ code }) => code === lang);
  const nameOf = (lang: string) => languages.find(({ code }) => code === lang)?.name ?? lang;
  const placeOf = ({ setName, number }: Sibling) => [setName, number].filter(Boolean).join(', ');

  // The server sends the closest release of every language first, then the second. That order stays.
  const count = new Map<string, number>();
  const foreign = siblings
    .filter(({ lang }) => !langs.includes(lang))
    .map((sibling) => {
      const round = count.get(sibling.lang) ?? 0;
      count.set(sibling.lang, round + 1);
      return { sibling, round };
    })
    .sort((a, b) => a.round - b.round || order(a.sibling.lang) - order(b.sibling.lang))
    .map(({ sibling }) => sibling);
  return (
    <>
      <SiblingList
        title="In anderen Sprachen"
        game={game}
        siblings={foreign}
        titleOf={({ lang }) => nameOf(lang)}
        detailOf={placeOf}
      />
      <SiblingList
        title="Weitere Ausgaben"
        game={game}
        siblings={siblings.filter(({ lang }) => langs.includes(lang))}
        titleOf={({ setName }) => setName}
        detailOf={({ number }) => number ?? ''}
      />
    </>
  );
};

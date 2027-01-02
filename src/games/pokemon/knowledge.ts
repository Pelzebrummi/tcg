import type { z } from 'zod';
import { cardmarketSingles } from '../lib/cardmarket.ts';
import type { SourceIo } from '../types.ts';
import type { Archive } from './archive.ts';
import { cardList, erasFile, setList, speciesFile, tcgdexFile, vocabularyFile } from './dataset.ts';
import { type CardLinks, readLinks } from './links.ts';
import { type GermanNames, germanNames } from './names.ts';
import { CARDMARKET, type ColumnChoice, columnChoice } from './prices.ts';
import type { GermanSets } from './sets.ts';
import { type VariantLabels, variantLabels } from './variants.ts';

/** What the import knows before it reads the first card. */
export interface Knowledge {
  names: GermanNames;
  labels: VariantLabels;
  german: GermanSets;
  /** By set and card. */
  links: Map<string, Map<string, CardLinks>>;
  /** Id at TCGdex by set and card. */
  tcgdex: Map<string, Map<string, string>>;
  column: ColumnChoice;
  /** Cardmarket's number of the set by the number of a card. */
  expansions: Map<number, number>;
  tierOf(rarity: string): string | undefined;
  rankOf(rarity: string | null | undefined): number;
}

export const readFile = async <T>(archive: Archive, name: string, schema: z.ZodType<T>): Promise<T> => {
  const parsed = schema.safeParse(await archive.json(name));
  if (!parsed.success) throw new Error(`Die Datei ${name} im Datensatz von CardCorpus hat ein unerwartetes Format.`);
  return parsed.data;
};

const tcgdexIds = ({ cards }: z.infer<typeof tcgdexFile>): Knowledge['tcgdex'] => {
  const ids: Knowledge['tcgdex'] = new Map();
  for (const byId of Object.values(cards)) {
    for (const [id, card] of Object.entries(byId)) {
      const ofSet = ids.get(card.set) ?? new Map<string, string>();
      ids.set(card.set, ofSet.set(card.id, id));
    }
  }
  return ids;
};

export const gather = async (archive: Archive, io: SourceIo): Promise<Knowledge> => {
  const singles = await cardmarketSingles(io, CARDMARKET);
  const vocabulary = await readFile(archive, 'vocabulary.json', vocabularyFile);
  const species = await readFile(archive, 'pokemon.json', speciesFile);
  const { eras } = await readFile(archive, 'eras.json', erasFile);
  const { sets } = await readFile(archive, 'sets/german.json', setList);
  const inGerman = new Map(species.species.map((s) => [s.name, s.names.de ?? s.name]));
  const tierOf = (rarity: string) => vocabulary.rarity[rarity]?.tier;
  return {
    names: germanNames(species, await readFile(archive, 'cards/german.json', cardList)),
    labels: variantLabels(vocabulary, (english) => inGerman.get(english) ?? english),
    german: {
      names: new Map(sets.map((s) => [s.id, s.name])),
      eras: new Map(eras.filter((e) => e.id.startsWith('german/')).map((e) => [e.id.slice('german/'.length), e.name])),
    },
    tcgdex: tcgdexIds(await readFile(archive, 'ids/tcgdex.json', tcgdexFile)),
    column: columnChoice(singles),
    expansions: new Map(singles.map(({ id, expansion }) => [id, expansion])),
    tierOf,
    rankOf: (rarity) => vocabulary.rarityTier[tierOf(rarity ?? '') ?? '']?.rank ?? 0,
    links: await readLinks(archive, (part) => {
      io.signal.throwIfAborted();
      io.progress(0.1 + part * 0.2, 'Zusammenhänge werden gelesen');
    }),
  };
};

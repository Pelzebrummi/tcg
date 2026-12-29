import { z } from 'zod';
import { isAround } from './labels.ts';

// The parts of the CardCorpus dataset (version 2) the import relies on. Everything else is ignored, so new fields in
// the dataset do no harm, while a changed shape is noticed.

const reference = z.object({ set: z.string(), id: z.string() });
const picture = z.object({ front: z.object({ image: z.string(), of: z.unknown().optional() }).optional() }).optional();
const text = z.object({ text: z.string().nullish() }).optional();

export const indexFile = z.object({ version: z.string() });

const variant = z.object({
  id: z.string().min(1),
  name: z.string(),
  role: z.string().optional(),
  finish: z.string().optional(),
  edition: z.string().optional(),
  stamp: z.string().optional(),
  material: z.string().optional(),
  errorState: z.string().optional(),
  serialCode: z.string().optional(),
  tell: text,
  picture,
  foil: z.object({ effect: z.string(), image: z.string().optional(), mask: z.string().optional() }).optional(),
});
export type RawVariant = z.infer<typeof variant>;

const nameFields = {
  name: z.string().min(1),
  englishName: z.string().optional(),
  subtitle: z.string().optional(),
  englishSubtitle: z.string().optional(),
};

const cardFields = z.object({
  id: z.string().min(1),
  ...nameFields,
  number: z.object({ printed: z.string().optional(), short: z.string().optional() }).optional(),
  rarity: z.string().nullish(),
  regulationMark: z.string().optional(),
  cardType: z.string().optional(),
  language: z.string().min(2),
  credit: z.string().optional(),
  species: z.array(z.object({ id: z.number(), name: z.string() })).optional(),
  picture,
  variants: z.array(variant).min(1),
  defaultVariant: z.string(),
});

/** The version most copies of a card are. For some the dataset names a rare pattern although there is a plain version. */
const usualVariant = ({ variants, defaultVariant }: z.infer<typeof cardFields>): string => {
  const named = variants.find((v) => v.id === defaultVariant);
  const isPlain = (v: RawVariant) =>
    v.finish !== undefined && !isAround(v) && !v.stamp && !v.edition && !v.material && !v.errorState;
  return (named && isAround(named) && variants.find(isPlain)?.id) || defaultVariant;
};

export const card = cardFields.transform((one) => ({ ...one, defaultVariant: usualVariant(one) }));
export type RawCard = z.infer<typeof card>;

const setFields = {
  id: z.string().regex(/^[^/]+\/[^/]+$/),
  name: z.string().min(1),
  englishName: z.string().optional(),
};

export const setFile = z.object({
  ...setFields,
  era: z.object({ id: z.string(), name: z.string(), englishName: z.string().optional() }).optional(),
  type: z.string().optional(),
  language: z.string().min(2),
  code: z.string().nullish(),
  printedCode: z.string().nullish(),
  printedTotal: z.number().optional(),
  released: z.object({ date: z.string().optional() }).optional(),
  links: z.array(z.object({ id: z.string(), catalog: z.string().optional(), relation: z.string() })).optional(),
  /** Checked one by one, so that an odd card does not cost the whole set. */
  cards: z.array(z.unknown()),
});
export type RawSet = z.infer<typeof setFile>;

export const setList = z.object({ sets: z.array(z.object(setFields)) });

export const cardList = z.object({ cards: z.array(z.object({ ...nameFields, language: z.string() })) });

export const speciesFile = z.object({
  species: z.array(z.object({ dex: z.number(), name: z.string(), names: z.record(z.string(), z.string()) })).min(1),
});

const vocabularyGroup = z.record(z.string(), z.object({ label: z.string() }));
export const vocabularyFile = z.object({
  finish: vocabularyGroup,
  edition: vocabularyGroup,
  stamp: vocabularyGroup,
  material: vocabularyGroup,
  errorState: vocabularyGroup,
  rarity: z.record(z.string(), z.object({ tier: z.string().optional() })),
  rarityTier: z.record(z.string(), z.object({ rank: z.number() })),
});
export type Vocabulary = z.infer<typeof vocabularyFile>;

export const erasFile = z.object({
  eras: z.array(z.object({ id: z.string(), name: z.string(), englishName: z.string().optional() })),
});

/** An address of the dataset. A card names its set, a set and a catalogue only have an id. */
const address = z.object({ $kind: z.string(), set: z.string().optional(), id: z.string() });
export const movedFile = z.object({
  moved: z.array(z.object({ from: address, moved: address.optional(), merged: address.optional() })),
});

export const tcgdexFile = z.object({ cards: z.record(z.string(), z.record(z.string(), reference)) });

export const paintingFile = z.object({
  id: z.string(),
  cards: z.array(z.array(reference)),
  prints: z.record(
    z.string(),
    z.record(
      z.string(),
      z.object({
        name: z.string(),
        subtitle: z.string().optional(),
        painting: z.object({ id: z.string() }).optional(),
        links: z
          .object({ counterparts: z.record(z.string(), reference.extend({ via: z.string().optional() })).optional() })
          .optional(),
      }),
    ),
  ),
});

export const marketplaceFile = z.object({
  cards: z.record(
    z.string(),
    z.object({
      cardmarket: z.array(z.number()).optional(),
      variants: z
        .record(
          z.string(),
          z.object({
            cardmarket: z.object({ product: z.number(), reverseHolo: z.boolean().optional() }).optional(),
            tcgplayer: z.object({ product: z.number(), subtype: z.string() }).optional(),
          }),
        )
        .optional(),
    }),
  ),
});
export type MarketplaceCard = z.infer<typeof marketplaceFile>['cards'][string];

const symbolValue = z.object({ type: z.string(), value: z.string().nullish() });
const cardText = z.object({
  level: z.union([z.number(), z.string()]).nullish(),
  subtype: z.string().nullish(),
  stage: z.string().nullish(),
  evolvesFrom: z.string().nullish(),
  hp: z.number().nullish(),
  types: z.array(z.string()).nullish(),
  abilities: z
    .array(z.object({ label: z.string().nullish(), name: z.string().nullish(), text: z.string().nullish() }))
    .nullish(),
  attacks: z
    .array(
      z.object({
        label: z.string().nullish(),
        cost: z.array(z.string()).nullish(),
        name: z.string().nullish(),
        damage: z.string().nullish(),
        text: z.string().nullish(),
      }),
    )
    .nullish(),
  effect: z.array(z.string()).nullish(),
  rules: z.array(z.object({ label: z.string().nullish(), text: z.string().nullish() })).nullish(),
  weakness: z.array(symbolValue).nullish(),
  resistance: z.array(symbolValue).nullish(),
  retreat: z.number().nullish(),
  flavor: z.string().nullish(),
});
export type RawText = z.infer<typeof cardText>;

/** The text of a card is an extra: one that does not fit is left out, the card itself stays. */
export const textFile = z.object({
  cards: z.array(z.object({ id: z.string(), text: cardText.nullish().catch(null) })),
});

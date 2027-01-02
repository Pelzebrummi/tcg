import { randomBytes } from 'node:crypto';
import type { Settings } from '#shared/api.ts';
import type { CardFacts, PrintSummary, VariantInfo } from '#shared/card.ts';
import { dayOf } from '#shared/days.ts';
import { PRODUCT_NAMES, type ProductType, productSort } from '#shared/products.ts';
import { fold, numberSort } from '#shared/text.ts';
import { printIds, readSummaries } from '../catalog/read.ts';
import type { AppContext } from '../context.ts';
import { badRequest } from '../http.ts';
import type { EntryRow } from './entries.ts';
import type { EntryChange, ManualInput } from './input.ts';
import { type StoredFacts, withPast } from './value.ts';

/** Which card an entry is about. */
export type Target = Pick<EntryRow, 'game' | 'print_key' | 'variant_key' | 'lang' | 'facts'>;

/** The kind of product an entry is about, null for a card. Facts stored before there were products have none. */
export const productOf = ({ facts }: Pick<EntryRow, 'facts'>): ProductType | null =>
  (JSON.parse(facts) as Partial<StoredFacts>).product ?? null;

const MANUAL = 'manual/';
const MANUAL_VARIANT = 'standard';

const factsText = (card: CardFacts, variant: { label: string; finish: string | null; edition: string | null }) =>
  JSON.stringify({
    ...card,
    variant: variant.label,
    finish: variant.finish,
    edition: variant.edition,
    market: null,
    basis: null,
    piece: null,
  } satisfies StoredFacts);

const findPrint = (ctx: AppContext, userId: number, key: string): PrintSummary | undefined =>
  readSummaries(ctx.db, [...printIds(ctx.db, [key]).values()], userId, dayOf(ctx.now()))[0];

const printTarget = (print: PrintSummary, variant: VariantInfo, lang: string): Target => {
  const { key, langs: _langs, variants: _variants, owned: _owned, ...card } = print;
  return {
    game: print.game,
    print_key: key,
    variant_key: variant.key,
    lang,
    facts: factsText({ ...card, lang }, variant),
  };
};

const unknownPrint = () => badRequest('Diese Karte gibt es im Katalog nicht.');
const unknownVariant = (product: ProductType | null) =>
  badRequest(`Diese Variante gibt es von ${product ? 'dem Produkt' : 'der Karte'} nicht.`);
const unknownLang = (product: ProductType | null) =>
  badRequest(`In dieser Sprache gibt es ${product ? 'das Produkt' : 'die Karte'} nicht.`);

const defaultVariant = (print: PrintSummary): VariantInfo =>
  print.variants.find((variant) => variant.isDefault) ?? print.variants[0]!;

const defaultLang = (langs: readonly string[], preferred: string | undefined): string =>
  preferred !== undefined && langs.includes(preferred) ? preferred : langs[0]!;

/** A card of the catalogue, for a new entry. */
export const catalogTarget = (
  ctx: AppContext,
  userId: number,
  wanted: { printKey: string; variantKey?: string; lang?: string },
  settings: Settings,
): Target => {
  const print = findPrint(ctx, userId, wanted.printKey);
  if (!print) throw unknownPrint();
  const variant =
    wanted.variantKey === undefined ? defaultVariant(print) : print.variants.find((v) => v.key === wanted.variantKey);
  if (!variant) throw unknownVariant(print.product);
  const lang = wanted.lang ?? defaultLang(print.langs, settings.preferredLang[print.game]);
  if (!print.langs.includes(lang)) throw unknownLang(print.product);
  return printTarget(print, variant, lang);
};

const gameLangs = (ctx: AppContext, id: string): string[] | undefined =>
  ctx.games.find((game) => game.meta.id === id)?.meta.languages.map((language) => language.code);

/** A card or product typed by hand. */
export const manualTarget = (
  ctx: AppContext,
  manual: ManualInput,
  wanted: { variantKey?: string; lang?: string },
  settings: Settings,
): Target => {
  const langs = gameLangs(ctx, manual.game);
  if (!langs) throw badRequest('Dieses Spiel kennt die App nicht.');
  const { product } = manual;
  if (wanted.variantKey !== undefined && wanted.variantKey !== MANUAL_VARIANT) throw unknownVariant(product);
  const lang = wanted.lang ?? defaultLang(langs, settings.preferredLang[manual.game]);
  if (!langs.includes(lang)) throw unknownLang(product);
  const number = product ? null : manual.number;
  const card: CardFacts = {
    game: manual.game,
    lang,
    product,
    name: manual.name,
    nameAlt: null,
    number,
    numberSort: product ? productSort(product) : numberSort(number),
    set: {
      // The same for every card with this set name, so they form one group.
      key: `${MANUAL}${manual.game}/${fold(manual.setName)}`,
      name: manual.setName || 'Ohne Set',
      nameAlt: null,
      code: null,
      series: null,
      released: null,
    },
    rarity: product ? null : manual.rarity,
    rarityRank: 0,
    category: null,
    artist: null,
    image: null,
    attrs: {},
  };
  return {
    game: manual.game,
    print_key: `${MANUAL}${randomBytes(9).toString('base64url')}`,
    variant_key: MANUAL_VARIANT,
    lang,
    facts: factsText(card, { label: product ? PRODUCT_NAMES[product] : 'Standard', finish: null, edition: null }),
  };
};

/** The same card, typed by hand, with other facts. */
export const correctedTarget = (
  ctx: AppContext,
  { print_key, lang, facts }: EntryRow,
  manual: ManualInput,
  wantedLang: string | undefined,
  settings: Settings,
): Target => {
  if (!print_key.startsWith(MANUAL)) {
    const which = productOf({ facts }) ? 'ein von Hand eingetragenes Produkt' : 'eine von Hand eingetragene Karte';
    throw badRequest(`Nur ${which} lässt sich so ändern.`);
  }
  const target = manualTarget(ctx, manual, { lang: wantedLang ?? lang }, settings);
  // It is worth what it was, so the values recorded so far stay comparable.
  return { ...target, print_key, facts: withPast(target.facts, facts) };
};

/** The card an entry is about after a change. What stays the same is accepted even if the catalogue lost it. */
export const changedTarget = (
  ctx: AppContext,
  userId: number,
  entry: EntryRow,
  change: EntryChange,
  settings: Settings,
): Target => {
  const { game, print_key, variant_key, facts } = entry;
  if (change.manual) return correctedTarget(ctx, entry, change.manual, change.lang, settings);
  const moves = change.printKey !== undefined && change.printKey !== print_key;
  const wantedVariant = change.variantKey ?? variant_key;
  const newVariant = wantedVariant !== variant_key;
  const newLang = change.lang !== undefined && change.lang !== entry.lang;
  if (!moves && !newVariant && !newLang) return { game, print_key, variant_key, lang: entry.lang, facts };

  if (!moves && print_key.startsWith(MANUAL)) {
    if (newVariant) throw unknownVariant(productOf(entry));
    if (!gameLangs(ctx, game)?.includes(change.lang!)) throw unknownLang(productOf(entry));
    return { game, print_key, variant_key, lang: change.lang!, facts };
  }

  const print = findPrint(ctx, userId, change.printKey ?? print_key);
  if (!print) throw unknownPrint();
  const kept = print.langs.includes(entry.lang) || !moves ? entry.lang : undefined;
  const lang = change.lang ?? kept ?? defaultLang(print.langs, settings.preferredLang[print.game]);
  if ((moves || lang !== entry.lang) && !print.langs.includes(lang)) throw unknownLang(print.product);
  if (!moves && !newVariant) return { game, print_key, variant_key, lang, facts };

  const variant = print.variants.find((v) => v.key === wantedVariant) ?? (moves ? defaultVariant(print) : undefined);
  if (!variant) throw unknownVariant(print.product);
  const target = printTarget(print, variant, lang);
  // What it was before is needed when it turns out to be right after all.
  return { ...target, facts: withPast(target.facts, facts) };
};

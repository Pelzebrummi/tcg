import type { CatalogWriter, PrintInput } from '#games/types.ts';
import { PRODUCT_NAMES } from '#shared/products.ts';
import { importCatalog } from '../db/catalog-writer.ts';
import { openCatalogDb } from '../db/open.ts';
import { cyberpunkProducts, cyberpunkSample, pokemonProducts, pokemonSample, type TestContext } from '../testing.ts';

// Shared by the tests of this folder. Not imported by the app.

const card = (setKey: string, lang: string, id: string, name: string, more: Partial<PrintInput> = {}): PrintInput => ({
  key: `${setKey}/${id}`,
  setKey,
  langs: [lang],
  name,
  number: id,
  variants: [{ key: 'holo', label: 'Holo' }],
  ...more,
});

/** Made-up cards on top of the common sample: short names, promos, reprints, tins and a set of more than one page. */
const moreCards = async (out: CatalogWriter): Promise<void> => {
  await pokemonSample(out);
  await pokemonProducts(out);
  const set = (key: string, lang: string, name: string, code: string | null, released: string | null) => {
    out.set({ key: `pokemon/${key}`, lang, name, code, released });
    return `pokemon/${key}`;
  };
  const mew = set('german/151', 'de', '151', 'MEW', '2023-09-22');
  const mewEn = set('english/151', 'en', '151', 'MEW', '2023-09-22');
  const ja = set('japanese/card-151', 'ja', 'ポケモンカード151', 'SV2a', '2023-06-16');
  const classic = set('german/base-set', 'de', 'Grundset', 'BS+', '1999-12-01');
  const promo = set('german/promos', 'de', 'EX-Promokarten', 'PR-SV', '2023-03-31');
  const later = set('german/reprints', 'de', 'Nachdrucke', null, '2023-06-20');
  const big = set('german/big', 'de', 'Riesenset', 'S-M', null);
  const coded = set('english/coded', 'en', 'Numbers of other games', 'OP01', '2022-12-02');
  const joined = set('english/joined', 'en', 'Numbers without a hyphen', '7K', '2022-12-01');
  const slashed = set('english/slashed', 'en', 'Codes with a slash', 'BD/W54', '2022-11-30');
  const zard = { group: 'charizard-1', aka: ['Charizard ex', 'Glurak'], rarityRank: 9 };

  out.print(card(mew, 'de', '199', 'Glurak ex', { ...zard, number: '199/165' }));
  out.print(card(mew, 'de', '006', 'Glurak ex', { ...zard, number: '006/165', rarityRank: 5 }));
  out.print(card(mew, 'de', '151', 'Mew ex', { number: '151/165' }));
  out.print(card(mewEn, 'en', '199', 'Charizard ex', { ...zard, nameAlt: 'Glurak ex', number: '199/165' }));
  for (const [product, id, setKey, name] of [
    ['etb', 6001, mew, '151 Pokémon-Center-Top-Trainer-Box'],
    ['etb', 6002, mew, '151 Top-Trainer-Box'],
    // One in the set it is called after, one elsewhere. In Spanish there is a tin in the name of that set.
    ['tin', 6003, later, 'Nachdrucke: Ditto Mini-Tin'],
    ['tin', 6004, classic, 'Nachdrucke & Grundset: Ditto Tin'],
  ] as const) {
    const variants = [{ key: 'product', label: PRODUCT_NAMES[product] }];
    out.print({ product, key: `pokemon/products/${id}/de`, setKey, langs: ['de'], name, variants });
  }
  const spanish = { key: 'pokemon/spanish/reprints', lang: 'es', name: 'Destinos Repetidos', nameAlt: 'Nachdrucke' };
  out.set({ ...spanish, released: '2023-06-20' });
  out.print(card(spanish.key, 'es', '8', 'Ditto'));
  out.print(card(spanish.key, 'es', '151', 'Zauberbox'));
  out.print(card(later, 'de', '8', 'Ditto'));
  out.print(card(ja, 'ja', '201', 'リザードンex', { ...zard, nameAlt: 'Glurak ex', number: '201/165' }));
  out.print(card(ja, 'ja', '150', 'R団のミュウツー', { nameAlt: 'Team Rockets Mewtu', number: '150/165' }));
  out.print(card(later, 'de', '7', 'Glurak ex', { ...zard, reprint: true }));
  out.print(card(classic, 'de', '4', 'Glurak', { aka: ['Charizard'], number: '4/102', image: 'dd04' }));
  out.print(card(promo, 'de', 'TG05', 'Evoli', { number: 'TG05/TG30' }));
  out.print(card(promo, 'de', '500', 'Évoli', { number: 'No. 500' }));
  out.print(card(promo, 'de', '105', 'N', { number: '105/124' }));
  out.print(card(promo, 'de', '100', 'Nidoran ♀', { number: '100%"*' }));
  for (const id of ['OP01-120', 'OP01-004', 'OP01-024']) out.print(card(coded, 'en', id, 'Usopp'));
  for (const id of ['7K120', '7K004', '7K024']) out.print(card(joined, 'en', id, 'Vivi'));
  for (const id of ['120', '004', '024']) out.print(card(slashed, 'en', id, 'Saya', { number: `BD/W54-${id}` }));
  for (let i = 1; i <= 130; i++) out.print(card(big, 'de', String(i).padStart(3, '0'), `Testmon ${i % 7}`));
};

/** Replaces everything there is of Pokémon. Without forgetting the numbers a much smaller catalogue would be refused. */
export const importInstead = async (
  { paths }: Pick<TestContext, 'paths'>,
  load: (out: CatalogWriter) => Promise<void>,
): Promise<void> => {
  const db = openCatalogDb(paths.catalogDb);
  try {
    db.exec(`UPDATE card_set SET prints = 0, products = 0 WHERE game = 'pokemon'`);
    await importCatalog(db, 'pokemon', 1, load);
  } finally {
    db.close();
  }
};

export const importMoreCards = async (ctx: TestContext): Promise<void> => {
  const db = openCatalogDb(ctx.paths.catalogDb);
  try {
    await importCatalog(db, 'pokemon', 1, moreCards);
    await importCatalog(db, 'cyberpunk', 1, async (out) => {
      await cyberpunkSample(out);
      await cyberpunkProducts(out);
    });
  } finally {
    db.close();
  }
};

/** Puts a card into a user's collection without the collection feature. */
export const own = (
  ctx: TestContext,
  userId: number,
  printKey: string,
  { variantKey = 'holo', lang = 'de', quantity = 1, removed = false } = {},
): number => {
  const { lastInsertRowid } = ctx.db
    .prepare(
      `INSERT INTO main.entry (user_id, game, print_key, variant_key, lang, condition, quantity, facts, added_at,
         updated_at, removed_at)
       VALUES (?, ?, ?, ?, ?, 'NM', ?, '{}', '', ?, ?)`,
    )
    .run(userId, printKey.split('/')[0], printKey, variantKey, lang, quantity, '', removed ? 'x' : null);
  return Number(lastInsertRowid);
};

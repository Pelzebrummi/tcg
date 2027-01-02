import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { openCatalogDb } from '../db/open.ts';
import { GUEST, OWNER, pokemonSample, type TestContext, testContext } from '../testing.ts';
import { importInstead, importMoreCards, own } from './sample.ts';
import { type SearchQuery, searchPrints } from './search.ts';
import { listSetCards } from './sets.ts';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await testContext();
  await importMoreCards(ctx);
});
afterAll(() => ctx.close());

const search = (q: string, more: Omit<SearchQuery, 'q'> = {}) => searchPrints(ctx, OWNER.id, { q, ...more });
/** Keys without the game, best first. */
const found = (q: string, more: Omit<SearchQuery, 'q'> = {}) =>
  search(q, more).prints.map((print) => print.key.replace('pokemon/', ''));

describe('finds cards the way people type them', () => {
  test('by name and number', () => {
    expect(found('glurak 199')).toEqual(['german/151/199', 'english/151/199']);
  });
  test('by set code and printed number', () => {
    expect(found('MEW 199/165')).toEqual(['german/151/199', 'english/151/199']);
    expect(found('mew 199 / 165')).toEqual(['german/151/199', 'english/151/199']);
    expect(found('por 12')).toEqual(['german/perfect-order/012']);
    expect(found('POR 012/088')).toEqual(['german/perfect-order/012']);
    expect(found('mew 199/88')).toEqual([]);
    expect(found('bs 4')).toEqual(['german/base-set/4']);
    expect(found('BS+ 4')).toEqual(['german/base-set/4']);
  });
  test('by the code with the language, as it stands on the card', () => {
    expect(found('MEW DE 199/165')).toEqual(['german/151/199', 'english/151/199']);
    expect(found('MEW EN 199/165')).toEqual(['english/151/199', 'german/151/199']);
    expect(found('de 199')).toEqual([]);
  });
  test('by the code with the language, also when another game means something else by the same letters', () => {
    const [game] = ctx.games;
    const meta = { ...game!.meta, id: 'other', languages: [{ code: 'en-GB', name: 'Britisch', short: 'EN' }] };
    const games = [...ctx.games, { ...game!, meta }];
    expect(searchPrints({ ...ctx, games }, OWNER.id, { q: 'MEW EN 199/165' }).prints[0]!.lang).toBe('en');
  });
  test('with and without hyphens', () => {
    expect(found('Glurak-ex')).toEqual(found('Glurak ex'));
    expect(found('Glurak-ex 199/165')).toEqual(['german/151/199', 'english/151/199']);
    expect(found('team-rockets-mewtu')).toEqual(['japanese/card-151/150']);
    expect(found('glurak-gx')).toEqual([]);
  });
  test('by a code with a hyphen, which is not the end of one word and the start of the next', () => {
    expect(found('S-M 105')).toEqual(['german/big/105']);
    expect(found('S-M 150')).toEqual([]);
  });
  test('by name in any language', () => {
    expect(found('リザードン')).toEqual(['japanese/card-151/201']);
    expect(found('Decidueye')).toHaveLength(3);
    expect(found('silvarro')).toHaveLength(3);
    expect(found('모크나이퍼')).toEqual(['korean/nullifying-zero/012']);
  });
  test('by parts of words, short ones from their beginning', () => {
    expect(found('zard ex')).toEqual([
      'german/151/006',
      'german/151/199',
      'german/reprints/7',
      'english/151/199',
      'japanese/card-151/201',
    ]);
    expect(found('zard x')).toEqual([]);
    expect(found('団の')).toEqual(['japanese/card-151/150']);
    expect(found('♀')).toEqual(['german/promos/100']);
  });
  test('by a promo number with letters, and by the digits alone', () => {
    expect(found('TG05')).toEqual(['german/promos/TG05']);
    expect(found('tg5/tg30')).toEqual(['german/promos/TG05']);
    expect(found('500')).toEqual(['german/promos/500']);
    expect(search('johnny 11').prints.map((print) => print.number)).toEqual(['011', 'β011']);
  });
  test('by a number with the beta sign, which no German keyboard has', () => {
    for (const typed of ['β011', 'B011', 'ß011', 'johnny b011']) {
      expect(
        search(typed).prints.map((print) => print.number),
        typed,
      ).toEqual(['β011']);
    }
    expect(found('b11')).toEqual([]);
  });
  test.each([
    ['as One Piece prints it', 'coded', ['OP01-004', 'OP01-024', 'OP01-120'], ['op01-4', 'usopp 004', 'usopp 4']],
    ['without a hyphen', 'joined', ['7K004', '7K024', '7K120'], ['7k004', '7k 004', '7K 4', 'vivi 004', 'vivi 4']],
    ['with a slash', 'slashed', ['BD/W54-004', 'BD/W54-024', 'BD/W54-120'], ['bd/w54-4', 'saya 004', 'saya 4']],
  ])('by a number behind the code of the set, %s', (_, set, numbers, spellings) => {
    const { prints } = search('', { set: `pokemon/english/${set}` });
    expect(prints.map(({ number }) => number)).toEqual(numbers);
    for (const typed of [numbers[0]!, ...spellings])
      expect(
        search(typed).prints.map(({ key }) => key),
        typed,
      ).toEqual([prints[0]!.key]);
  });
  test('by the name of the set', () => {
    expect(found('optimale 86')).toEqual(['german/perfect-order/086']);
    expect(found('perfect order webarak')).toEqual(['german/perfect-order/001']);
  });
  test('while a word is still being typed', () => {
    for (const typed of ['g', 'gl', 'glu', 'glurak', 'glurak 199/', 'glurak 199/1', 'glurak 199/16'])
      expect(found(typed), typed).toContain('german/151/199');
  });
  test('without accents and in any case', () => {
    expect(found('EVOLI').sort()).toEqual(['german/promos/500', 'german/promos/TG05']);
    expect(found('évoli').sort()).toEqual(['german/promos/500', 'german/promos/TG05']);
  });
});

describe('order', () => {
  test('puts exact names and numbers first', () => {
    expect(found('glurak')[0]).toBe('german/base-set/4');
    expect(found('ジュナイパーex', { lang: 'ja' })[0]).toBe('japanese/nihil-zero/012');
    expect(found('n')[0]).toBe('german/promos/105');
    expect(found('5')[0]).toBe('german/big/005');
    expect(found('5')).toContain('german/promos/TG05');
    expect(found('151')[0]).toBe('german/151/151');
  });
  test('puts matches in the name of the set last', () => {
    expect(found('ex').slice(-3)).toEqual(['german/promos/105', 'german/promos/500', 'german/promos/TG05']);
  });
  test("then prefers the user's language and the newest set", () => {
    expect(found('silvarro ex')).toEqual([
      'german/perfect-order/012',
      'korean/nullifying-zero/012',
      'japanese/nihil-zero/012',
    ]);
    ctx.db.prepare('UPDATE user SET settings = ? WHERE id = ?').run('{"preferredLang":{"pokemon":"ja"}}', GUEST.id);
    expect(searchPrints(ctx, GUEST.id, { q: 'silvarro ex' }).prints[0]!.lang).toBe('ja');
    expect(found('silvarro ex')[0]).toBe('german/perfect-order/012');
  });
});

describe('filters', () => {
  test('by game, language and set', () => {
    expect(found('ex', { lang: 'ja' })).toEqual(['japanese/nihil-zero/012', 'japanese/card-151/201']);
    expect(found('glurak', { set: 'pokemon/german/base-set' })).toEqual(['german/base-set/4']);
    expect(found('johnny', { game: 'pokemon' })).toEqual([]);
  });
  test('find prints that exist in several languages in each of them', () => {
    expect(found('johnny', { game: 'cyberpunk', lang: 'fr' })).toEqual([
      'cyberpunk/MS01-WNC/retail/011',
      'cyberpunk/MS01-WNC/retail/168',
    ]);
    expect(found('johnny', { game: 'cyberpunk', lang: 'en' })).toHaveLength(3);
  });
});

describe('sealed products', () => {
  const [BOX, ENGLISH_BOX, DISPLAY] = ['products/5001/de', 'products/5001/en', 'products/5002/de'];

  test('are found by the set and what they are, in both languages and as people call them', () => {
    expect(found('optimale ordnung display')).toEqual([DISPLAY]);
    expect(found('perfect order booster box')).toEqual([DISPLAY]);
    expect(found('etb')).toEqual([BOX, ENGLISH_BOX]);
    expect(found('optimale top trainer box')).toEqual([BOX, ENGLISH_BOX]);
    expect(found('por etb', { lang: 'en' })).toEqual([ENGLISH_BOX]);
  });
  test('come after the cards that fit as well as they do', () => {
    const cards = ['001', '012', '086', '120'].map((number) => `german/perfect-order/${number}`);
    expect(found('optimale ordnung')).toEqual([...cards, DISPLAY, BOX, ENGLISH_BOX]);
    expect(found('por')).toEqual([...cards, DISPLAY, BOX, ENGLISH_BOX]);
  });
  test('stay behind the cards of a set they are called after, also in another set', () => {
    const [own, other] = ['products/6003/de', 'products/6004/de'];
    const cards = ['german/reprints/8', 'spanish/reprints/8'];
    expect(found('nachdrucke')).toEqual(['german/reprints/7', ...cards, 'spanish/reprints/151', own, other]);
    expect(found('nachdrucke ditto')).toEqual([...cards, own, other]);
  });
  test('come first when a word says that one is wanted', () => {
    const [own, other] = ['products/6003/de', 'products/6004/de'];
    expect(found('nachdrucke tin')).toEqual([own, other]);
    expect(found('nachdrucke mini-tin')).toEqual([own]);
    // Without the word a card comes first, and a product that needs no name of a set before the cards that do.
    expect(found('ditto')).toEqual(['german/reprints/8', 'spanish/reprints/8', own, other]);
    expect(found('por box')).toEqual(['products/5002/de', 'products/5001/de', 'products/5001/en']);
    // 151 is a set then, not the number of a card.
    expect(found('151 box')).toEqual(['products/6002/de', 'products/6001/de', 'spanish/reprints/151']);
  });
  test('come first when the text is exactly their name', () => {
    expect(found('Optimale Ordnung Top-Trainer-Box')[0]).toBe(BOX);
    expect(found('Perfect Order Elite Trainer Box')[0]).toBe(ENGLISH_BOX);
  });
  test('begin with the plain one, while a set lists them by name', () => {
    const [special, plain] = ['products/6001/de', 'products/6002/de'];
    expect(found('top trainer box 151')).toEqual([plain, special]);
    const listed = listSetCards(ctx, OWNER.id, 'pokemon/german/151')!.filter(({ product }) => product);
    expect(listed.map(({ key }) => key)).toEqual([`pokemon/${special}`, `pokemon/${plain}`]);
  });
  test('can be all that is wanted, or be left out', () => {
    expect(found('optimale', { kind: 'product' })).toEqual([DISPLAY, BOX, ENGLISH_BOX]);
    expect(found('optimale', { kind: 'card' })).toHaveLength(4);
    expect(found('', { set: 'pokemon/german/perfect-order', kind: 'product' })).toEqual([DISPLAY, BOX]);
  });
  test('have no number anyone could hit by accident', () => {
    for (const typed of ['5001', '0', '70', '72', '0a']) expect(found(typed, { kind: 'product' }), typed).toEqual([]);
  });
  test('say what they are', () => {
    const [box] = search('etb').prints;
    expect(box).toMatchObject({ product: 'etb', number: null, variants: [{ label: 'Top-Trainer-Box' }] });
    expect(search('silvarro').prints.every((print) => print.product === null)).toBe(true);
  });
});

test('lists a whole set by number, page by page without gaps or repetitions', () => {
  const pages = [];
  let offset: number | null = 0;
  while (offset !== null) {
    const page = search('', { set: 'pokemon/german/big', offset });
    pages.push(page.prints.map((print) => print.number));
    offset = page.next;
  }
  expect(pages.map((page) => page.length)).toEqual([60, 60, 10]);
  expect(pages.flat()).toEqual(Array.from({ length: 130 }, (_, i) => String(i + 1).padStart(3, '0')));
});

test('pages through matches without repetitions', () => {
  const first = search('testmon');
  const second = search('testmon', { offset: first.next! });
  const third = search('testmon', { offset: second.next! });
  expect(new Set([...first.prints, ...second.prints, ...third.prints].map((print) => print.key)).size).toBe(130);
  expect(third.next).toBeNull();
  expect(search('testmon', { offset: 5000 })).toEqual({ prints: [], next: null });
});

test('finds nothing without a question', () => {
  for (const q of ['', '   ', '"', '%', '*', '-', '„“', '\u0000', '\u200b']) expect(found(q), q).toEqual([]);
  expect(found('', { set: 'pokemon/unknown' })).toEqual([]);
});

test('takes special characters as they are', () => {
  for (const q of [
    '"glurak" 199',
    'glurak* 199',
    "'glurak' (199)",
    'glurak, 199!',
    'glurak\u0000 199',
    'ｇｌｕｒａｋ １９９',
  ])
    expect(found(q), q).toEqual(['german/151/199', 'english/151/199']);
  for (const q of [
    'glurak AND 199',
    'names:glurak',
    'a"b',
    '%_%',
    'glurak OR',
    "x'; DROP TABLE print; --",
    '\ud800',
    '199/',
    '/',
    '😀',
  ])
    expect(() => found(q), q).not.toThrow();
  expect(found('gl%k')).toEqual([]);
  expect(found('gl_rak')).toEqual([]);
});

test('needs every word, however many there are', () => {
  expect(found('glurak pikachu')).toEqual([]);
  expect(found('glurak ex mew 199/165 charizard 151 glurak ex')).toEqual(['german/151/199', 'english/151/199']);
  expect(found('glurak ex mew 199/165 charizard 151 pikachu')).toEqual([]);
});

test('counts what the user owns, also under a renamed key', () => {
  own(ctx, OWNER.id, 'pokemon/german/perfect-order/012', { quantity: 2 });
  own(ctx, OWNER.id, 'pokemon/german/perfect-order-old/012');
  own(ctx, OWNER.id, 'pokemon/german/perfect-order/012', { removed: true });
  own(ctx, GUEST.id, 'pokemon/german/perfect-order-old/012', { quantity: 9 });
  expect(search('por 12').prints[0]!.owned).toBe(3);
});

test('sees a new import at once', async () => {
  expect(found('glurak')).not.toEqual([]);
  await importInstead(ctx, pokemonSample);
  expect(found('glurak')).toEqual([]);
  expect(found('por 12')).toEqual(['german/perfect-order/012']);
});

test('answers without a catalogue', () => {
  const db = openCatalogDb(ctx.paths.catalogDb);
  db.exec(`DELETE FROM print; DELETE FROM card_set; DELETE FROM search; DELETE FROM search_short;
    UPDATE meta SET value = 'empty' WHERE key = 'cards-revision'`);
  db.close();
  expect(found('glurak 199')).toEqual([]);
});

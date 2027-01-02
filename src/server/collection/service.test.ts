import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { BulkPatch, EntryPatch, JobState, NewEntry } from '#shared/api.ts';
import type { HttpError } from '../http.ts';
import { GUEST, NOW, OWNER, setPrice, type TestContext, TODAY, testContext } from '../testing.ts';
import { undoChange } from './changes.ts';
import { addEntry, listCollection, patchEntries, patchEntry, removeEntries } from './service.ts';

const DE = 'pokemon/german/perfect-order';
const SPINARAK = `${DE}/001`;
const DECIDUEYE = `${DE}/012`;
const JOHNNY = 'cyberpunk/MS01-WNC/retail/011';
const BOX = 'pokemon/products/5001/de';
const OTHER_BOX = 'pokemon/products/5002/de';

let ctx: TestContext;
beforeEach(async () => {
  ctx = await testContext();
});
afterEach(() => ctx.close());

let requests = 0;
const add = (input: Partial<NewEntry>, photo?: string | null, user = OWNER.id) =>
  addEntry(
    ctx,
    user,
    { requestId: `r${++requests}`, ...(input.manual ? {} : { printKey: DECIDUEYE }), ...input },
    photo,
  );
const added = (input: Partial<NewEntry> = {}, photo?: string | null) => add(input, photo).rows[0]!;
const list = (user = OWNER.id) => listCollection(ctx, user);
const row = (id: number) => list().find((r) => r.id === id)!;
const patch = (id: number, change: Omit<EntryPatch, 'seen'>) =>
  patchEntry(ctx, OWNER.id, id, { ...change, seen: row(id).updatedAt });
const settings = (value: object, user = OWNER.id) =>
  ctx.db.prepare('UPDATE main.user SET settings = ? WHERE id = ?').run(JSON.stringify(value), user);
const failure = (work: () => unknown): HttpError => {
  const before = [list(), list(GUEST.id), ctx.db.prepare('SELECT * FROM main.change').all()];
  try {
    work();
  } catch (error) {
    expect([list(), list(GUEST.id), ctx.db.prepare('SELECT * FROM main.change').all()]).toEqual(before);
    return error as HttpError;
  }
  throw new Error('expected a failure');
};

describe('adding', () => {
  test('fills in what was not said', () => {
    const { rows, removed } = add({ printKey: SPINARAK });
    expect(removed).toEqual([]);
    expect(rows).toEqual(list());
    expect(rows[0]).toEqual({
      id: expect.any(Number),
      printKey: SPINARAK,
      game: 'pokemon',
      lang: 'de',
      product: null,
      name: 'Webarak',
      nameAlt: null,
      number: '001/088',
      numberSort: expect.any(Number),
      set: {
        key: DE,
        name: 'Optimale Ordnung',
        nameAlt: 'Perfect Order',
        code: 'POR',
        series: 'Mega-Entwicklung',
        released: '2026-03-27',
      },
      rarity: 'Common',
      rarityRank: 1,
      category: 'pokemon',
      artist: 'Mina Nakai',
      image: 'aa01',
      attrs: { types: ['Grass'], hp: 60, stage: 'Basis', species: ['Webarak'] },
      variantKey: 'non-holo',
      variant: 'Normal',
      finish: 'non_holo',
      edition: null,
      condition: 'NM',
      grader: null,
      grade: null,
      quantity: 1,
      location: null,
      note: null,
      paid: null,
      paidOn: null,
      ownPrice: null,
      price: { value: 5, origin: 'cardmarket', day: TODAY, flags: [] },
      change7: null,
      change30: null,
      photo: null,
      addedAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    });
  });

  test('uses the preferred language and condition, or the main language of the print', () => {
    settings({ preferredLang: { cyberpunk: 'fr', pokemon: 'ko' }, defaultCondition: 'EX' });
    expect(added({ printKey: JOHNNY })).toMatchObject({ lang: 'fr', condition: 'EX' });
    expect(added({ printKey: DECIDUEYE })).toMatchObject({ lang: 'de', condition: 'EX' });
  });

  test('keeps everything that was said, trimmed', () => {
    const said = {
      variantKey: 'reverse-holo',
      lang: 'de',
      condition: 'GD' as const,
      quantity: 3,
      paid: 0,
      paidOn: '2026-12-24',
      ownPrice: 1200,
    };
    expect(
      added({ printKey: SPINARAK, ...said, grader: ' PSA ', grade: '9', location: '  Ordner 1 ', note: ' ' }),
    ).toMatchObject({ ...said, grader: 'PSA', grade: '9', location: 'Ordner 1', note: null });
  });

  test('counts equal cards on one line', () => {
    const first = added({ quantity: 2, location: 'Ordner 1' });
    const again = added({ location: ' Ordner 1 ' });
    expect(again).toMatchObject({ id: first.id, quantity: 3, addedAt: first.addedAt });
    expect(again.updatedAt > first.updatedAt).toBe(true);
    expect(list()).toHaveLength(1);
  });

  test.each<Partial<NewEntry>>([
    { printKey: DE.concat('/120') },
    { variantKey: 'reverse-holo' },
    { condition: 'LP' },
    { grader: 'PSA' },
    { grade: '10' },
    { location: 'Vitrine' },
    { note: 'signiert' },
    { paid: 100 },
    { paid: 0 },
    { paidOn: '2026-01-01' },
    { ownPrice: 300 },
  ])('keeps a separate line for %o', (difference) => {
    added({ printKey: SPINARAK });
    added({ printKey: SPINARAK, ...difference });
    expect(list().map((r) => r.quantity)).toEqual([1, 1]);
  });

  test('keeps a separate line per language', () => {
    added({ printKey: JOHNNY, lang: 'en' });
    added({ printKey: JOHNNY, lang: 'fr' });
    expect(list().map((r) => r.lang)).toEqual(['en', 'fr']);
  });

  test('fills a missing photo and never replaces one', () => {
    added();
    expect(added({}, 'a.jpg').photo).toBe('a.jpg');
    expect(added({}, 'b.jpg')).toMatchObject({ photo: 'a.jpg', quantity: 3 });
  });

  test('counts the same request once, even when sent twice at the same time', async () => {
    const send = async () => add({ requestId: 'tap', quantity: 2 });
    const [one, two] = await Promise.all([send(), send()]);
    expect(two).toEqual(one);
    expect(add({ requestId: 'tap', quantity: 2 })).toEqual(one);
    expect(list()).toMatchObject([{ quantity: 2 }]);
    // Another user may use the same id.
    expect(add({ requestId: 'tap' }, null, GUEST.id).changeId).not.toBe(one.changeId);
    expect(list(GUEST.id)).toMatchObject([{ quantity: 1 }]);
  });

  test('a repeated request answers even when the card has left the catalogue', () => {
    const { changeId } = add({ requestId: 'tap' });
    ctx.db.exec('DELETE FROM cat.print');
    expect(add({ requestId: 'tap' }).changeId).toBe(changeId);
  });

  test('stores a card typed by hand', () => {
    const manual = { game: 'pokemon', name: ' Testkarte ', setName: 'Mein Set', number: '7/9', rarity: '' };
    const card = added({ manual, ownPrice: 500 });
    expect(card).toMatchObject({
      name: 'Testkarte',
      nameAlt: null,
      number: '7/9',
      rarity: null,
      lang: 'de',
      image: null,
      variantKey: 'standard',
      variant: 'Standard',
      price: { value: 500, origin: 'own', day: TODAY, flags: [] },
    });
    expect(card.set.name).toBe('Mein Set');
    expect(card.printKey).toMatch(/^manual\/[\w-]{8,}$/);
    // Two cards typed by hand are never taken for the same one, but share their set.
    const other = added({ manual, ownPrice: 500 });
    expect(other.id).not.toBe(card.id);
    expect(other.set.key).toBe(card.set.key);
    expect(added({ manual: { ...manual, setName: '' }, lang: 'ja' })).toMatchObject({
      lang: 'ja',
      set: { name: 'Ohne Set' },
      price: { value: null, origin: null, flags: [] },
    });
  });

  test.each<[string, Partial<NewEntry>]>([
    ['unknown print', { printKey: 'pokemon/nothing' }],
    ['unknown variant', { variantKey: 'gold' }],
    ['language the print does not have', { lang: 'ja' }],
    ['no card at all', { printKey: undefined }],
    ['both kinds of card', { manual: { game: 'pokemon', name: 'A', setName: 'B', number: null, rarity: null } }],
    [
      'unknown game',
      { printKey: undefined, manual: { game: 'chess', name: 'A', setName: '', number: null, rarity: null } },
    ],
    [
      'manual card without a name',
      { printKey: undefined, manual: { game: 'pokemon', name: ' ', setName: '', number: null, rarity: null } },
    ],
    [
      'manual card in an unknown language',
      {
        printKey: undefined,
        lang: 'xx',
        manual: { game: 'pokemon', name: 'A', setName: '', number: null, rarity: null },
      },
    ],
    ['no request id', { requestId: '' }],
    ['quantity 0', { quantity: 0 }],
    ['quantity 10000', { quantity: 10_000 }],
    ['half a card', { quantity: 1.5 }],
    ['unknown condition', { condition: 'XX' as never }],
    ['own price 0', { ownPrice: 0 }],
    ['own price too high', { ownPrice: 100_000_001 }],
    ['negative purchase price', { paid: -1 }],
    ['purchase price too high', { paid: 100_000_001 }],
    ['impossible day', { paidOn: '2026-02-30' }],
    ['long note', { note: 'x'.repeat(2001) }],
    ['long location', { location: 'x'.repeat(101) }],
    ['long grader', { grader: 'x'.repeat(21) }],
    ['long grade', { grade: 'x'.repeat(21) }],
  ])('refuses: %s', (_name, input) => {
    added();
    const error = failure(() => addEntry(ctx, OWNER.id, { printKey: DECIDUEYE, requestId: 'x', ...input }));
    expect(error.status).toBe(400);
    expect(error.message).toMatch(/^[A-ZÄÖÜ].*\.$/);
    expect(error.message).not.toMatch(/quantity|paid|ownPrice|location|grader|printKey|requestId/);
  });

  test('accepts the largest allowed values', () => {
    const most = {
      quantity: 9999,
      note: 'x'.repeat(2000),
      location: 'x'.repeat(100),
      grader: 'x'.repeat(20),
      grade: 'x'.repeat(20),
      ownPrice: 100_000_000,
      paid: 100_000_000,
    };
    expect(added(most)).toMatchObject(most);
    expect(failure(() => add(most)).message).toContain('9999');
  });
});

describe('editing', () => {
  test('changes the whole line, also when count is the full quantity', () => {
    const { id } = added({ quantity: 3 });
    expect(patch(id, { quantity: 2, condition: 'GD', note: 'Knick' }).rows).toMatchObject([
      { id, quantity: 2, condition: 'GD', note: 'Knick' },
    ]);
    expect(patch(id, { count: 2, condition: 'EX' }).rows).toMatchObject([{ id, quantity: 2, condition: 'EX' }]);
    expect(patch(id, { note: null }).rows).toMatchObject([{ note: null }]);
    expect(list()).toHaveLength(1);
  });

  test('splits off some pieces', () => {
    const { id, addedAt } = added({ quantity: 3, paid: 100, note: 'Tausch' }, 'a.jpg');
    const { rows, removed } = patch(id, { count: 1, condition: 'GD' });
    expect(removed).toEqual([]);
    expect(rows).toEqual(list());
    expect(rows).toMatchObject([
      { id, quantity: 2, condition: 'NM', photo: 'a.jpg' },
      { quantity: 1, condition: 'GD', paid: 100, note: 'Tausch', photo: 'a.jpg', addedAt },
    ]);
  });

  test('puts split pieces on an equal line', () => {
    const { id } = added({ quantity: 3 });
    const good = added({ condition: 'GD', quantity: 4 });
    expect(patch(id, { count: 1, condition: 'GD' }).rows).toMatchObject([
      { id, quantity: 2 },
      { id: good.id, quantity: 5 },
    ]);
  });

  test('splitting without a difference changes nothing', () => {
    const { id } = added({ quantity: 3 });
    expect(patch(id, { count: 1 }).rows).toMatchObject([{ id, quantity: 3 }]);
    expect(list()).toHaveLength(1);
  });

  test('merges lines that become equal and keeps the sum and the photo', () => {
    const a = added({ quantity: 2, condition: 'GD' }, 'a.jpg');
    const b = added({ quantity: 3 });
    expect(patch(a.id, { condition: 'NM' })).toMatchObject({
      rows: [{ id: b.id, quantity: 5, photo: 'a.jpg' }],
      removed: [a.id],
    });
    expect(list()).toHaveLength(1);
  });

  test('refuses a merge above the limit', () => {
    const a = added({ quantity: 9000, condition: 'GD' });
    added({ quantity: 1000 });
    expect(failure(() => patch(a.id, { condition: 'NM' })).status).toBe(400);
  });

  test('refuses an outdated view, also after a change within the same millisecond', () => {
    const { id, updatedAt } = added({ quantity: 3 });
    patch(id, { quantity: 4 });
    const error = failure(() => patchEntry(ctx, OWNER.id, id, { quantity: 2, seen: updatedAt }));
    expect(error.status).toBe(409);
    expect(error.message).toContain('inzwischen geändert');
  });

  test('corrects the card and falls back to its default variant', () => {
    const { id } = added({ printKey: SPINARAK, variantKey: 'reverse-holo' });
    expect(patch(id, { printKey: DECIDUEYE }).rows).toMatchObject([
      { id, printKey: DECIDUEYE, name: 'Silvarro ex', variantKey: 'holo', variant: 'Holo', price: { value: 450 } },
    ]);
    expect(patch(id, { printKey: `${DE}/120` }).rows).toMatchObject([{ variantKey: 'holo', price: { value: 25000 } }]);
    // The language follows when the new print does not exist in the old one.
    expect(patch(id, { printKey: 'pokemon/japanese/nihil-zero/012' }).rows).toMatchObject([{ lang: 'ja' }]);
    expect(patch(id, { printKey: JOHNNY }).rows).toMatchObject([{ lang: 'en', game: 'cyberpunk' }]);
  });

  test('links a card typed by hand', () => {
    const manual = { game: 'pokemon', name: 'Silvaro', setName: '?', number: null, rarity: null };
    const { id } = added({ manual, ownPrice: 700, location: 'Ordner 2' });
    expect(patch(id, { printKey: DECIDUEYE, ownPrice: null }).rows).toMatchObject([
      {
        id,
        name: 'Silvarro ex',
        location: 'Ordner 2',
        variantKey: 'holo',
        price: { value: 450, origin: 'cardmarket' },
      },
    ]);
  });

  test('corrects a card typed by hand in all its entries, and nothing else about them', () => {
    const typed = { game: 'pokemon', name: 'Pikatschu', setName: 'Promos', number: '7', rarity: null };
    const { id, printKey } = added({ manual: typed, quantity: 3, ownPrice: 500, location: 'Ordner 2' }, 'photo.jpg');
    const [, split] = patch(id, { count: 1, condition: 'LP' }).rows;
    const other = added({ manual: typed });
    const before = list();
    const right = { game: 'pokemon', name: 'Pikachu', setName: '', number: '025', rarity: 'Promo' };
    const { rows, changeId } = patch(split!.id, { manual: right, lang: 'ja' });
    const card = { printKey, name: 'Pikachu', number: '025', rarity: 'Promo', lang: 'ja', set: { name: 'Ohne Set' } };
    expect(rows).toHaveLength(2);
    expect(rows).toMatchObject([
      { ...card, id, quantity: 2, condition: 'NM', location: 'Ordner 2', photo: 'photo.jpg', price: { value: 500 } },
      { ...card, id: split!.id, quantity: 1, condition: 'LP', location: 'Ordner 2' },
    ]);
    expect(row(other.id).name).toBe('Pikatschu');
    undoChange(ctx, OWNER.id, changeId);
    expect(list()).toEqual(before);
  });

  test('a card of the catalogue is not corrected by hand', () => {
    const { id } = added();
    const manual = { game: 'pokemon', name: 'Anders', setName: '', number: null, rarity: null };
    expect(failure(() => patch(id, { manual })).message).toContain('von Hand');
  });

  test('a card without a catalogue entry stays editable', () => {
    const { id } = added({ printKey: SPINARAK });
    ctx.db.exec("DELETE FROM cat.print WHERE game = 'pokemon'");
    const full = { printKey: SPINARAK, variantKey: 'non-holo', lang: 'de' };
    expect(patch(id, { ...full, quantity: 5 }).rows).toMatchObject([{ id, quantity: 5, name: 'Webarak' }]);
    expect(failure(() => patch(id, { variantKey: 'reverse-holo' })).message).toContain('Katalog');
    expect(failure(() => patch(id, { lang: 'ja' })).status).toBe(400);
  });

  test('a retired variant stays editable', () => {
    const { id } = added({ printKey: SPINARAK, variantKey: 'reverse-holo' });
    ctx.db.exec("DELETE FROM cat.variant WHERE key = 'reverse-holo'");
    expect(patch(id, { quantity: 2, variantKey: 'reverse-holo' }).rows).toMatchObject([
      { quantity: 2, variant: 'Reverse Holo', finish: 'reverse_holo', name: 'Webarak' },
    ]);
  });

  test('remembers the day of an own price only when it changes', async () => {
    const { id } = added({ ownPrice: 100 });
    ctx.now = () => new Date('2027-01-05T12:00:00Z');
    expect(patch(id, { ownPrice: 100, quantity: 2 }).rows[0]!.price.day).toBe(TODAY);
    expect(patch(id, { ownPrice: 200 }).rows[0]!.price.day).toBe('2027-01-05');
    expect(patch(id, { ownPrice: null }).rows[0]!.price.origin).toBe('cardmarket');
  });

  test.each<[string, Omit<EntryPatch, 'seen'>]>([
    ['more pieces than there are', { count: 4, condition: 'GD' }],
    ['no piece', { count: 0 }],
    ['count together with a quantity', { count: 1, quantity: 2 }],
    ['unknown variant', { variantKey: 'gold' }],
    ['language of another print', { lang: 'ja' }],
    ['unknown print', { printKey: 'pokemon/nothing' }],
    ['card typed by hand of someone', { printKey: 'manual/123' }],
    [
      'another card and a correction of this one',
      {
        printKey: SPINARAK,
        manual: { game: 'pokemon', name: 'A', setName: '', number: null, rarity: null },
      },
    ],
    ['misspelled field', { qantity: 3 } as never],
    ['quantity 0', { quantity: 0 }],
  ])('refuses: %s', (_name, change) => {
    const { id } = added({ quantity: 3 });
    expect(failure(() => patch(id, change)).status).toBe(400);
  });
});

describe('many at once', () => {
  test('changes all of them in one step', () => {
    const ids = [added().id, added({ printKey: SPINARAK }).id];
    const { rows } = patchEntries(ctx, OWNER.id, {
      ids: [...ids, ids[0]!],
      patch: { location: 'Ordner 3', quantity: 2 },
    });
    expect(rows).toMatchObject(ids.map((id) => ({ id, location: 'Ordner 3', quantity: 2 })));
  });

  test('merges lines that become equal without losing a card', () => {
    const a = added({ location: 'A', quantity: 2 });
    const b = added({ location: 'B', quantity: 3 });
    const c = added({ location: 'C', quantity: 4 });
    expect(patchEntries(ctx, OWNER.id, { ids: [a.id, b.id], patch: { location: 'C' } })).toMatchObject({
      rows: [{ quantity: 9, location: 'C' }],
      removed: expect.any(Array),
    });
    expect(list()).toHaveLength(1);
    expect(list()[0]!.id).toBe(c.id);
  });

  test('sets a quantity before it merges', () => {
    const a = added({ location: 'A', quantity: 5 });
    const b = added({ location: 'B', quantity: 7 });
    patchEntries(ctx, OWNER.id, { ids: [a.id, b.id], patch: { location: 'B', quantity: 2 } });
    expect(list()).toMatchObject([{ quantity: 4, location: 'B' }]);
  });

  test('does all or nothing', () => {
    const own = added().id;
    const foreign = add({}, null, GUEST.id).rows[0]!.id;
    const gone = added({ condition: 'PO' }).id;
    removeEntries(ctx, OWNER.id, { ids: [gone] });
    const errors = [foreign, 999, gone].flatMap((id) => [
      failure(() => patchEntries(ctx, OWNER.id, { ids: [own, id], patch: { location: 'X' } })),
      failure(() => removeEntries(ctx, OWNER.id, { ids: [own, id] })),
      failure(() => patchEntry(ctx, OWNER.id, id, { quantity: 2, seen: NOW.toISOString() })),
    ]);
    expect(new Set(errors.map((e) => `${e.status} ${e.message}`)).size).toBe(1);
    expect(errors[0]!.status).toBe(404);
    expect(failure(() => patchEntries(ctx, OWNER.id, { ids: [], patch: {} })).status).toBe(400);
    const tooMany = Array.from({ length: 5001 }, (_, i) => i + 1);
    expect(failure(() => removeEntries(ctx, OWNER.id, { ids: tooMany })).status).toBe(400);
  });

  test('removing hides the entry and keeps the row', () => {
    const { id } = added();
    expect(removeEntries(ctx, OWNER.id, { ids: [id] })).toMatchObject({ rows: [], removed: [id] });
    expect(list()).toEqual([]);
    expect(ctx.db.prepare('SELECT quantity, removed_at FROM main.entry').all()).toEqual([
      { quantity: 1, removed_at: expect.any(String) },
    ]);
    // The same card again is a new line, not the removed one.
    expect(added().id).not.toBe(id);
  });
});

describe('a card whose only price is in dollars', () => {
  beforeEach(() => {
    ctx.db.prepare('UPDATE cat.variant SET cm_product = NULL, tcg_product = 555 WHERE cm_product = 1012').run();
    ctx.db.prepare("UPDATE cat.variant SET tcg_sub = '' WHERE tcg_product = 555").run();
  });

  test('gets it at once and not only the next morning', () => {
    const { id } = added({ printKey: SPINARAK });
    patch(id, { note: 'Tausch' });
    expect(ctx.requested).toEqual([]);
    patch(id, { printKey: DECIDUEYE });
    expect(ctx.requested).toEqual(['prices:pokemon']);
    // Now it is known that TCGplayer has no price either.
    setPrice(ctx.paths, 'tcgplayer', 555, '', null);
    added();
    expect(ctx.requested).toHaveLength(1);
  });

  test('gets it from another run when the current one began without the card', async () => {
    ctx.jobs = { ...ctx.jobs, states: () => [{ id: 'prices:pokemon', state: 'running' } as JobState] };
    added();
    expect(ctx.requested).toHaveLength(1);
    await new Promise(setImmediate);
    expect(ctx.requested).toEqual(['prices:pokemon', 'prices:pokemon']);
  });
});

describe('sealed products', () => {
  const NOT_FOR_PRODUCTS = 'Dieser Zustand passt nicht zu einem Produkt.';
  const NOT_FOR_CARDS = 'Dieser Zustand passt nicht zu einer Karte.';
  const NO_GRADING = 'Produkte haben kein Grading.';
  const typed = { game: 'pokemon', name: 'Glurak Kollektion', setName: '', number: '7', rarity: 'Promo' };
  const typedBox = { ...typed, product: 'box' as const };

  test('are sealed if nobody says anything else, whatever condition cards usually have', () => {
    settings({ defaultCondition: 'EX' });
    expect(added({ printKey: BOX })).toMatchObject({
      product: 'etb',
      name: 'Optimale Ordnung Top-Trainer-Box',
      number: null,
      rarity: null,
      condition: 'SEALED',
      grader: null,
      price: { value: 6000, origin: 'cardmarket' },
    });
    expect(added({ printKey: BOX, condition: 'OPENED' })).toMatchObject({ condition: 'OPENED' });
    expect(added()).toMatchObject({ product: null, condition: 'EX' });
  });

  test.each<[string, Partial<NewEntry>, string]>([
    ['the condition of a card', { printKey: BOX, condition: 'NM' }, NOT_FOR_PRODUCTS],
    ['the condition of a product for a card', { condition: 'SEALED' }, NOT_FOR_CARDS],
    ['a grading company', { printKey: BOX, grader: 'PSA' }, NO_GRADING],
    ['a grade', { printKey: BOX, grade: '10' }, NO_GRADING],
    ['the condition of a card for a typed product', { manual: typedBox, condition: 'PO' }, NOT_FOR_PRODUCTS],
  ])('refuse %s', (_name, input, message) => {
    const error = failure(() => add(input));
    expect([error.status, error.message]).toEqual([400, message]);
  });

  test('are held to the same rules when they are edited', () => {
    const box = added({ printKey: BOX, quantity: 2 });
    const card = added();
    expect(failure(() => patch(box.id, { condition: 'NM' })).message).toBe(NOT_FOR_PRODUCTS);
    expect(failure(() => patch(card.id, { condition: 'DAMAGED' })).message).toBe(NOT_FOR_CARDS);
    expect(failure(() => patch(box.id, { count: 1, grader: 'PSA' })).message).toBe(NO_GRADING);
    const rest = { grader: null, grade: null, location: 'Regal' };
    expect(patch(box.id, { condition: 'DAMAGED', ...rest }).rows).toMatchObject([
      { quantity: 2, condition: 'DAMAGED', ...rest },
    ]);
  });

  test('an entry that turns out to be one starts sealed and without grading, and the other way round', () => {
    settings({ defaultCondition: 'EX' });
    const { id } = added({ manual: typed, condition: 'GD', grader: 'PSA', grade: '9', note: 'Fund' });
    expect(patch(id, { printKey: BOX }).rows).toMatchObject([
      { id, product: 'etb', condition: 'SEALED', grader: null, grade: null, note: 'Fund' },
    ]);
    expect(patch(id, { printKey: DECIDUEYE }).rows).toMatchObject([{ product: null, condition: 'EX' }]);
    expect(failure(() => patch(id, { printKey: BOX, condition: 'EX' })).message).toBe(NOT_FOR_PRODUCTS);
    expect(patch(id, { printKey: BOX, condition: 'DAMAGED' }).rows).toMatchObject([{ condition: 'DAMAGED' }]);
    // Another product is in the same condition.
    expect(patch(id, { printKey: OTHER_BOX }).rows).toMatchObject([{ product: 'display', condition: 'DAMAGED' }]);
  });

  test('typed by hand they have a kind instead of number and rarity', () => {
    expect(added({ manual: typedBox, ownPrice: 4000 })).toMatchObject({
      product: 'box',
      name: 'Glurak Kollektion',
      number: null,
      rarity: null,
      variant: 'Box',
      condition: 'SEALED',
      price: { value: 4000, origin: 'own' },
    });
    expect(added({ manual: { ...typed, product: null } })).toMatchObject({ product: null, number: '7' });
    const unknown = { ...typed, product: 'plush' as never };
    expect(failure(() => add({ manual: unknown })).message).toBe('Bitte prüfen: Art des Produkts.');
  });

  test('a correction turns a typed card into one in all its entries, and back', () => {
    const { id } = added({ manual: typed, quantity: 3, condition: 'GD' });
    const split = patch(id, { count: 1, condition: 'LP', grader: 'PSA' }).rows[1]!;
    patch(split.id, { location: 'Regal' });
    const before = list();
    const { rows, changeId } = patch(id, { manual: typedBox });
    const box = { product: 'box', number: null, condition: 'SEALED', grader: null };
    expect(rows).toMatchObject([
      { id, quantity: 2, ...box },
      { id: split.id, quantity: 1, location: 'Regal', ...box },
    ]);
    undoChange(ctx, OWNER.id, changeId);
    expect(list()).toEqual(before);

    patch(id, { manual: typedBox });
    expect(patch(id, { manual: typed }).rows).toMatchObject([
      { id, product: null, number: '7', condition: 'NM' },
      { id: split.id, product: null, number: '7', condition: 'NM' },
    ]);
  });

  test('entries that a correction makes equal are joined without losing a piece', () => {
    const { id } = added({ manual: typed, quantity: 6, condition: 'GD' });
    for (const condition of ['LP', 'PO'] as const) patch(id, { count: 2, condition });
    expect(patch(id, { manual: typedBox }).rows).toMatchObject([{ quantity: 6, condition: 'SEALED' }]);
    expect(list()).toHaveLength(1);
  });

  test('a change of many entries suits all of them or none', () => {
    const ids = [added().id, added({ printKey: BOX }).id];
    const change = (patch: BulkPatch['patch'], of = ids) => patchEntries(ctx, OWNER.id, { ids: of, patch });
    expect(failure(() => change({ condition: 'EX' })).message).toBe(NOT_FOR_PRODUCTS);
    expect(failure(() => change({ condition: 'SEALED' })).message).toBe(NOT_FOR_CARDS);
    expect(failure(() => change({ grader: 'PSA' })).message).toBe(NO_GRADING);
    expect(change({ location: 'Regal', grader: null }).rows).toMatchObject([
      { location: 'Regal' },
      { location: 'Regal' },
    ]);
    expect(change({ condition: 'OPENED' }, [ids[1]!]).rows).toMatchObject([{ condition: 'OPENED' }]);
  });

  test('messages call them by their name', () => {
    const { id } = added({ printKey: BOX, quantity: 2 });
    expect(failure(() => patch(id, { count: 3 })).message).toBe('Von diesem Produkt sind nur 2 Stück eingetragen.');
    expect(failure(() => patch(id, { lang: 'ja' })).message).toBe('In dieser Sprache gibt es das Produkt nicht.');
    expect(failure(() => patch(id, { manual: typedBox })).message).toBe(
      'Nur ein von Hand eingetragenes Produkt lässt sich so ändern.',
    );
  });

  test('an opened one asks for no price, because it would not count anyway', () => {
    ctx.db
      .prepare(
        "UPDATE cat.variant SET cm_product = NULL, tcg_product = 655001, tcg_sub = 'Normal' WHERE cm_product = 5001",
      )
      .run();
    added({ printKey: BOX, condition: 'OPENED' });
    expect(ctx.requested).toEqual([]);
    added({ printKey: BOX });
    expect(ctx.requested).toEqual(['prices:pokemon']);
  });
});

test('users do not see each other', () => {
  added();
  const theirs = add({ quantity: 7 }, null, GUEST.id);
  expect(theirs.rows).toMatchObject([{ quantity: 7 }]);
  expect(list()).toMatchObject([{ quantity: 1 }]);
  expect(list(GUEST.id)).toMatchObject([{ quantity: 7 }]);
});

test('entries follow a renamed print', () => {
  const old = added();
  ctx.db.prepare('UPDATE main.entry SET print_key = ?').run('pokemon/german/perfect-order-old/012');
  expect(list()).toMatchObject([{ id: old.id, printKey: DECIDUEYE, price: { value: 450 } }]);
  expect(added()).toMatchObject({ id: old.id, quantity: 2 });
});

test('takes part in the transaction of another feature', () => {
  const outer = ctx.db.transaction((fail: boolean) => {
    added({ requestId: 'scan' });
    if (fail) throw new Error('scan could not be closed');
  });
  expect(() => outer(true)).toThrow('scan could not be closed');
  expect(list()).toEqual([]);
  outer(false);
  expect(list()).toMatchObject([{ quantity: 1 }]);
});

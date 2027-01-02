/**
 * Fills a data folder with a made-up collection, for development and screenshots.
 *
 *   node tools/demo/seed.ts <data folder> [number of cards, usually 400]
 *
 * The folder needs an imported catalogue: start the server on it once, or copy a catalog.db into it. The account is
 * called Demo, its password is DEMO_PASSWORD below. Cards, products and today's prices are real, everything in the past
 * is a random walk. An existing account is never touched.
 */
import path from 'node:path';
import { GAMES } from '#games/index.ts';
import { createApp } from '#server/app.ts';
import { snapshotDay } from '#server/collection/snapshot.ts';
import { createFolders, loadConfig, paths } from '#server/config.ts';
import type { AppContext } from '#server/context.ts';
import { openCatalogDb, openDatabases } from '#server/db/open.ts';
import type { ChangeResult } from '#shared/api.ts';
import { type CardCondition, CONDITIONS, PRODUCT_CONDITIONS, type ProductCondition } from '#shared/conditions.ts';
import { addDays, dayFromNumber, dayNumber, dayOf } from '#shared/days.ts';

export const DEMO_PASSWORD = 'demo-passwort';

const [folder, count = '400'] = process.argv.slice(2);
if (!folder) throw new Error('Aufruf: node tools/demo/seed.ts <Datenordner> [Anzahl Karten]');
const ENTRIES = Number(count);
const DAYS = 365;

// The same numbers on every run, so screenshots can be compared.
let state = 20261229;
const random = (): number => {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
const weighted = <T>(list: readonly (readonly [T, number])[]): T => {
  let rest = random() * list.reduce((sum, [, weight]) => sum + weight, 0);
  for (const [value, weight] of list) {
    rest -= weight;
    if (rest < 0) return value;
  }
  return list.at(-1)![0];
};

const p = paths(path.resolve(folder));
createFolders(p);
const db = openDatabases(p);
const today = dayOf(new Date());
const nothing = async () => {
  throw new Error('In der Beispielsammlung gibt es das nicht.');
};
const ctx: AppContext = {
  config: { ...loadConfig(), dataDir: path.resolve(folder), webDir: path.join(folder, 'no-web') },
  paths: p,
  db,
  games: GAMES,
  jobs: { run: async () => ({ ok: true, message: '' }), states: () => [], stop: async () => {} },
  recogniser: {
    state: () => ({ state: 'missing', progress: null, message: null }),
    warm: () => {},
    recognise: nothing,
    fingerprint: nothing,
    reload: async () => {},
    stop: async () => {},
  },
  net: { get: nothing, download: nothing },
  now: () => new Date(),
};

const app = await createApp(ctx);
const setup = await app.inject({
  method: 'POST',
  url: '/api/setup',
  payload: { name: 'Demo', password: DEMO_PASSWORD },
});
if (setup.statusCode !== 200) throw new Error(`Das Konto ließ sich nicht anlegen: ${setup.body}`);
const cookie = String(setup.headers['set-cookie']).split(';')[0]!;
const userId = db.prepare('SELECT id FROM main.user').pluck().get() as number;

// ---- Which cards ---------------------------------------------------------------------------------------------------

/** How many sets of a language a collector of mostly German and Japanese cards might have opened. */
const SETS: readonly (readonly [string, string, number])[] = [
  ['pokemon', 'de', 14],
  ['pokemon', 'ja', 9],
  ['pokemon', 'en', 5],
  ['pokemon', 'ko', 2],
  ['pokemon', 'zh-Hans', 2],
  ['pokemon', 'zh-Hant', 1],
  ['pokemon', 'fr', 1],
  ['cyberpunk', 'en', 6],
];
const setsOf = db.prepare(
  `SELECT id FROM cat.card_set WHERE game = ? AND lang = ? AND prints >= 20 AND released IS NOT NULL
   ORDER BY released DESC LIMIT 60`,
);
const variantsOf = db.prepare(
  `SELECT p.key AS printKey, v.key AS variantKey, p.langs, pr.value FROM cat.print p
   JOIN cat.variant v ON v.print_id = p.id
   LEFT JOIN cat.price pr ON pr.source = 'cardmarket' AND pr.product = v.cm_product AND pr.sub = v.cm_sub
   WHERE p.set_id = ? AND p.product IS NULL`,
);
interface Choice {
  printKey: string;
  variantKey: string;
  langs: string;
  value: number | null;
}
const boxes: Choice[][] = [];
for (const [game, lang, number] of SETS) {
  const ids = setsOf.pluck().all(game, lang) as number[];
  for (let i = 0; i < number && ids.length > 0; i++) {
    const [id] = ids.splice(Math.floor(random() * random() * ids.length), 1);
    boxes.push(variantsOf.all(id) as Choice[]);
  }
}
if (boxes.length === 0) throw new Error('In diesem Ordner fehlt noch der Kartenkatalog.');

const CONDITION_WEIGHTS: readonly (readonly [CardCondition, number])[] = CONDITIONS.map((condition) => [
  condition,
  { MT: 6, NM: 72, EX: 12, GD: 5, LP: 3, PL: 1, PO: 1 }[condition],
]);
const cards = Array.from({ length: ENTRIES }, () => {
  const box = pick(boxes);
  // Of three cards the most valuable is kept, as collectors do.
  const card = [pick(box), pick(box), pick(box)].sort((a, b) => (b.value ?? 0) - (a.value ?? 0))[
    random() < 0.6 ? 0 : 2
  ]!;
  const isGraded = (card.value ?? 0) > 4000 && random() < 0.12;
  const day = addDays(today, -Math.floor(DAYS * random() ** 0.8));
  return {
    day,
    payload: {
      printKey: card.printKey,
      variantKey: card.variantKey,
      lang: pick(card.langs.split(',')),
      condition: weighted(CONDITION_WEIGHTS),
      grader: isGraded ? pick(['PSA', 'BGS', 'CGC']) : null,
      grade: isGraded ? pick(['10', '9.5', '9', '8']) : null,
      quantity: weighted([
        [1, 70],
        [2, 15],
        [3, 7],
        [4, 5],
        [12, 2],
        [40, 1],
      ]),
      location: weighted([
        ['Ordner Rot', 4],
        ['Ordner Blau', 3],
        ['Box 1', 2],
        [null, 3],
      ]),
      paid: card.value !== null && random() < 0.55 ? Math.max(5, Math.round(card.value * (0.5 + random()))) : null,
      paidOn: null as string | null,
      note: random() < 0.04 ? 'Kleiner Kratzer auf der Rückseite, beim Tausch erwähnen.' : null,
    },
  };
});

// ---- And which boxes -----------------------------------------------------------------------------------------------

const sealedOf = db.prepare(
  `SELECT p.key AS printKey, v.key AS variantKey, p.langs, pr.value FROM cat.print p
   JOIN cat.card_set s ON s.id = p.set_id JOIN cat.variant v ON v.print_id = p.id
   JOIN cat.price pr ON pr.source = 'cardmarket' AND pr.product = v.cm_product AND pr.sub = v.cm_sub
   WHERE p.game = ? AND s.lang = ? AND p.product IS NOT NULL AND pr.value BETWEEN 1500 AND 60000
   ORDER BY s.released DESC, p.key LIMIT 200`,
);
const SEALED_WEIGHTS: readonly (readonly [ProductCondition, number])[] = PRODUCT_CONDITIONS.map((condition) => [
  condition,
  { SEALED: 84, DAMAGED: 8, OPENED: 8 }[condition],
]);
const shelf = [
  ['pokemon', 'de', 14],
  ['pokemon', 'en', 4],
  ['pokemon', 'ja', 3],
  ['cyberpunk', 'en', 3],
].flatMap(([game, lang, number]) => {
  const all = sealedOf.all(game, lang) as Choice[];
  return all.length === 0 ? [] : Array.from({ length: Number(number) }, () => pick(all));
});
const products = shelf.map((box) => {
  const day = addDays(today, -Math.floor(DAYS * random() ** 0.8));
  return {
    day,
    payload: {
      printKey: box.printKey,
      variantKey: box.variantKey,
      lang: pick(box.langs.split(',')),
      condition: weighted(SEALED_WEIGHTS),
      grader: null,
      grade: null,
      quantity: weighted([
        [1, 75],
        [2, 15],
        [6, 10],
      ]),
      location: weighted([
        ['Schrank', 5],
        ['Keller', 3],
        [null, 2],
      ]),
      paid: random() < 0.8 ? Math.round(box.value! * (0.6 + random() * 0.6)) : null,
      paidOn: null as string | null,
      note: null,
    },
  };
});
const entries = [...cards, ...products].sort((a, b) => a.day.localeCompare(b.day));

/** Entry id to the day it was added. Two entries with the same card or product and condition become one. */
const added = new Map<number, string>();
for (const [index, { day, payload }] of entries.entries()) {
  const answer = await app.inject({
    method: 'POST',
    url: '/api/entries',
    headers: { cookie },
    payload: { ...payload, paidOn: payload.paid === null ? null : day, requestId: `demo-${index}` },
  });
  if (answer.statusCode >= 300) throw new Error(`${payload.printKey}: ${answer.body}`);
  for (const { id } of (answer.json() as ChangeResult).rows) if (!added.has(id)) added.set(id, day);
}
const putAdded = db.prepare('UPDATE main.entry SET added_at = :at, updated_at = :at WHERE id = :id');
db.transaction(() => {
  for (const [id, day] of added) putAdded.run({ id, at: `${day}T17:30:00.000Z` });
})();
snapshotDay(ctx, today);

// ---- An invented past ----------------------------------------------------------------------------------------------

const last = dayNumber(today);
const priced = db
  .prepare(
    `SELECT DISTINCT e.id, e.added_at, e.quantity, d.value AS worth, pr.source, pr.product, pr.sub, pr.value
     FROM main.entry e JOIN main.entry_day d ON d.entry_id = e.id AND d.day = :today
     JOIN cat.print p ON p.key = e.print_key JOIN cat.variant v ON v.print_id = p.id AND v.key = e.variant_key
     LEFT JOIN cat.price pr ON pr.source = 'cardmarket' AND pr.product = v.cm_product AND pr.sub = v.cm_sub
     WHERE e.user_id = :user`,
  )
  .all({ today: last, user: userId }) as {
  id: number;
  added_at: string;
  quantity: number;
  worth: number | null;
  source: string | null;
  product: number;
  sub: string;
  value: number | null;
}[];

const catalog = openCatalogDb(p.catalogDb);
const putPrice = catalog.prepare(
  'INSERT OR REPLACE INTO price_day (source, product, sub, day, value) VALUES (?, ?, ?, ?, ?)',
);
const putDay = db.prepare('INSERT OR REPLACE INTO main.entry_day (entry_id, day, quantity, value) VALUES (?, ?, ?, ?)');
const walks = new Map<string, number[]>();
/** Factor for every day of the past year, ending with 1 today. Some cards rise, some fall, a few jump. */
const walkOf = (key: string): number[] => {
  let walk = walks.get(key);
  if (!walk) {
    const drift = 0.0003 + normal() * 0.0015;
    walk = [1];
    for (let i = 1; i <= DAYS; i++) {
      const jump = random() < 0.002 ? normal() * 0.35 : 0;
      walk.push(walk[i - 1]! * Math.exp(-(drift + normal() * 0.012 + jump)));
    }
    walks.set(key, walk);
  }
  return walk;
};

catalog.transaction(() => {
  for (const { source, product, sub, value } of priced) {
    if (source === null || value === null) continue;
    let before = 0;
    const walk = walkOf(`${product}|${sub}`);
    for (let back = DAYS; back >= 0; back--) {
      const then = Math.max(1, Math.round(value * walk[back]!));
      if (Math.abs(then - before) <= before * 0.01) continue;
      putPrice.run(source, product, sub, last - back, then);
      before = then;
    }
  }
})();
catalog.close();
db.transaction(() => {
  for (const { id, added_at, quantity, worth, product, sub } of priced) {
    const walk = walkOf(`${product}|${sub}`);
    const first = dayNumber(dayOf(new Date(added_at)));
    for (let day = first; day < last; day++)
      putDay.run(id, day, quantity, worth === null ? null : Math.max(1, Math.round(worth * walk[last - day]!)));
  }
  // The change since last week is only shown when a value is based on the same product all the time.
  db.prepare(
    `UPDATE main.entry SET facts = json_set(facts, '$.basis.since', ?) WHERE user_id = ? AND json_extract(facts, '$.basis') IS NOT NULL`,
  ).run(last - DAYS, userId);
})();

const { value, pieces } = db
  .prepare(
    `SELECT sum(quantity * value) AS value, sum(quantity) AS pieces FROM main.entry_day
     WHERE day = ? AND entry_id IN (SELECT id FROM main.entry WHERE user_id = ?)`,
  )
  .get(last, userId) as { value: number; pieces: number };
await app.close();
db.close();
console.log(
  `${added.size} Einträge mit ${pieces} Stück im Wert von ${(value / 100).toFixed(2)} € seit ${dayFromNumber(last - DAYS)}.`,
);

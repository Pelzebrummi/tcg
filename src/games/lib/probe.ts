import { existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { loadConfig } from '#server/config.ts';
import { openCatalogDb } from '#server/db/open.ts';
import { runCatalog } from '#server/jobs/catalog.ts';
import type { Work } from '#server/jobs/work.ts';
import { createNet } from '#server/net.ts';
import { runPrices } from '#server/prices/job.ts';
import { formatMoney } from '#shared/money.ts';
import { GAMES, gameById } from '../index.ts';

// Command line tool for writing a game module: node src/games/lib/probe.ts <game>
// Imports catalogue and prices exactly like the app, but into data/probe/<game>, and shows what came out.

const print = (text = '') => process.stdout.write(`${text}\n`);

const module = gameById(process.argv[2] ?? '');
if (!module) {
  print(`Aufruf: node src/games/lib/probe.ts <Spiel>, möglich sind: ${GAMES.map((game) => game.meta.id).join(', ')}`);
  process.exit(1);
}

const { dataDir, version } = loadConfig();
const dir = path.join(dataDir, 'probe', module.meta.id);
const catalogFile = path.join(dir, 'catalog.db');
mkdirSync(dir, { recursive: true });
// Downloads stay, so that trying again and again does not burden the sources.
for (const suffix of ['', '-wal', '-shm']) if (existsSync(catalogFile + suffix)) rmSync(catalogFile + suffix);

const db = openCatalogDb(catalogFile);
const work: Work = {
  db,
  catalogFile,
  module,
  net: createNet(version),
  dir: path.join(dir, 'downloads'),
  now: () => new Date(),
  signal: new AbortController().signal,
  events: { progress: () => {}, alive: () => {}, note: (message) => print(`Hinweis: ${message}`) },
};

try {
  print((await runCatalog(work)).message);
  // Without Cardmarket the prices of TCGplayer are all there is, so all of them are loaded and shown.
  const [shop, source, column] = module.prices.cardmarket
    ? ['Cardmarket', 'cardmarket', 'v.cm']
    : ['TCGplayer', 'tcgplayer', 'v.tcg'];
  const products = db.prepare('SELECT DISTINCT tcg_product FROM variant WHERE tcg_product IS NOT NULL').pluck().all();
  print((await runPrices(work, module.prices.cardmarket ? [] : (products as number[]))).message);

  const VALUED = `FROM print p JOIN card_set s ON s.id = p.set_id JOIN variant v ON v.print_id = p.id
    LEFT JOIN price c ON c.source = '${source}' AND c.product = ${column}_product AND c.sub = ${column}_sub`;
  const sets = db
    .prepare(
      `SELECT s.name, s.prints, count(*) AS variants, count(${column}_product) AS linked, count(c.value) AS valued
       ${VALUED} GROUP BY s.id ORDER BY s.prints DESC, s.name LIMIT 40`,
    )
    .all() as { name: string; prints: number; variants: number; linked: number; valued: number }[];
  print('\nKarten  Varianten  mit Produkt  mit Preis  Set');
  for (const { name, prints, variants, linked, valued } of sets) {
    print(
      [
        `${prints}`.padStart(6),
        `${variants}`.padStart(9),
        `${linked}`.padStart(11),
        `${valued}`.padStart(9),
        name,
      ].join('  '),
    );
  }

  const dearest = db
    .prepare(
      `SELECT c.value, ${column}_product AS product, p.name, p.number, v.label, s.name AS set_name
       ${VALUED} WHERE c.value IS NOT NULL ORDER BY c.value DESC LIMIT 20`,
    )
    .all() as {
    value: number;
    product: number;
    name: string;
    number: string | null;
    label: string;
    set_name: string;
  }[];
  print(`\nDie teuersten Karten zum Vergleichen, mit der Produktnummer bei ${shop}:`);
  for (const { value, product, name, number, label, set_name } of dearest) {
    print(`${formatMoney(value).padStart(12)}  ${product}  ${name}, ${number ?? 'ohne Nummer'}, ${label}, ${set_name}`);
  }
} finally {
  db.close();
}

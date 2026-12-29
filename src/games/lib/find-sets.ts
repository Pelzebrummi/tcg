import path from 'node:path';
import { loadConfig } from '#server/config.ts';
import { createCopies, needsCopy } from '#server/jobs/copies.ts';
import { readText } from '#server/jobs/read-text.ts';
import { createNet } from '#server/net.ts';
import { cardmarketSingles } from './cardmarket.ts';
import { likelyExpansions } from './expansions.ts';
import { tcgcsvClient } from './tcgcsv.ts';

// Command line tool for the set table of a new game: which numbers do TCGplayer and Cardmarket use?
//   node src/games/lib/find-sets.ts <category at tcgcsv.com>                                    lists the groups
//   node src/games/lib/find-sets.ts <category at tcgcsv.com> <game at Cardmarket> <group> ...   finds their expansions

const print = (text = '') => process.stdout.write(`${text}\n`);

const formatFactor = (factor: number) =>
  factor.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const [category, game, ...groups] = process.argv.slice(2).map(Number);
if (!category || [game, ...groups].some(Number.isNaN)) {
  print('Aufruf: node src/games/lib/find-sets.ts <Kategorie> [<Spiel bei Cardmarket> <Gruppe> ...]');
  process.exit(1);
}

const { dataDir, version } = loadConfig();
const net = createNet(version);
const { signal } = new AbortController();
const copies = createCopies({ dir: path.join(dataDir, 'probe'), net, now: () => new Date(), signal });
const text = async (url: string): Promise<string> =>
  needsCopy(url) ? (await copies.read(url)).text : ((await readText(net, url, signal)).text ?? '');
const io = { text, json: async <T>(url: string) => JSON.parse(await text(url)) as T };
const client = tcgcsvClient(io, category);
const all = await client.groups();

if (!game) {
  for (const { id, released, code, name } of all.sort((a, b) => a.id - b.id)) {
    print([`${id}`.padStart(6), released ?? ' '.repeat(10), (code ?? '').padEnd(10), name].join('  '));
  }
} else {
  const market = await cardmarketSingles(io, { game, alt: '-foil' });
  for (const group of groups) {
    const cards = (await client.products(group)).filter((product) => product.attributes.has('Number'));
    print(`\n${all.find(({ id }) => id === group)?.name ?? group}: ${cards.length} Karten bei TCGplayer`);
    const found = likelyExpansions(cards, market);
    for (const { expansion, products, share, factor, example } of found) {
      const names = `${Math.round(share * 100)} %`.padStart(5);
      const prices = factor === null ? 'keine Preise' : `Preise typisch um Faktor ${formatFactor(factor)} anders`;
      print(`  Edition ${expansion}: ${names} gleiche Namen, ${prices}, ${products} Produkte, zum Beispiel ${example}`);
    }
    if (found.length === 0) print('  Keine passende Edition bei Cardmarket gefunden.');
  }
}

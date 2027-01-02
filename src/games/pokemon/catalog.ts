import { cardsText } from '#shared/counts.ts';
import { cardmarketSealed, sealedVersion } from '../lib/cardmarket.ts';
import type { CatalogSource, CatalogWriter, SourceIo } from '../types.ts';
import { type Archive, openArchive } from './archive.ts';
import { createPrints } from './card.ts';
import {
  card,
  indexFile,
  marketplaceFile,
  movedFile,
  type RawCard,
  type RawSet,
  setFile,
  textFile,
} from './dataset.ts';
import { gather, readFile } from './knowledge.ts';
import { OVERRIDES } from './overrides.ts';
import { CARDMARKET } from './prices.ts';
import { createProducts, EXPANSIONS } from './products.ts';
import { setInput, setKey } from './sets.ts';
import { cardText } from './text.ts';

const RELEASE = 'https://github.com/cardcorpus/pokemon-card-dataset/releases/latest/download';
const FILE = 'cardcorpus-dataset.zip';
const NEEDED = /^(?:(?:sets|marketplaces|text|paintings)\/.+|cards\/german|ids\/tcgdex|[^/]+)\.json$/;
/** The major version of the dataset's format this import understands. */
const FORMAT = 2;
/** With a larger share of unreadable cards the format has probably changed. */
const MAX_ODD = 0.005;

const checksum = async (io: SourceIo): Promise<string> => {
  const line = (await io.text(`${RELEASE}/SHA256SUMS`)).split('\n').find((l) => l.trimEnd().endsWith(FILE));
  const sum = /^[0-9a-f]{64}(?=\s)/i.exec(line ?? '')?.[0];
  if (!sum) throw new Error('CardCorpus nennt keine Prüfsumme für den Datensatz.');
  return sum.toLowerCase();
};

const checkFormat = async (archive: Archive): Promise<void> => {
  const { version } = await readFile(archive, 'index.json', indexFile);
  if (Number(version.split('.')[0]) === FORMAT) return;
  throw new Error(
    `CardCorpus liefert die Kartendaten jetzt im Format ${version}. Kartei kennt nur Format ${FORMAT} und braucht ein Update.`,
  );
};

/** The readable cards of a set, without repeated ones. */
const readableCards = (set: RawSet): RawCard[] => {
  const cards = new Map<string, RawCard>();
  for (const raw of set.cards) {
    const { data } = card.safeParse(raw);
    const variants = new Set(data?.variants.map((v) => v.id));
    if (data && !cards.has(data.id) && variants.size === data.variants.length) cards.set(data.id, data);
  }
  return [...cards.values()];
};

/** English and Japanese first, because the others borrow from them. */
const setFiles = (archive: Archive): string[] => {
  const rank = (file: string) => (/^(english|japanese)\//.test(file) ? 0 : 1);
  return archive.names
    .flatMap((name) => /^sets\/([^/]+\/[^/]+)$/.exec(name)?.[1] ?? [])
    .sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : 1));
};

const load = async (archive: Archive, io: SourceIo, out: CatalogWriter): Promise<void> => {
  await checkFormat(archive);
  io.progress(0.1, 'Namen und Begriffe werden gelesen');
  const known = await gather(archive, io);
  const printOf = createPrints(known);
  const products = await createProducts(io, known);
  const files = setFiles(archive);
  let total = 0;
  let odd = 0;

  for (const [i, file] of files.entries()) {
    io.signal.throwIfAborted();
    if (i % 20 === 0) io.progress(0.3 + (0.4 * i) / files.length, `${cardsText(total)} gelesen`);
    const set = await readFile(archive, `sets/${file}`, setFile);
    // Prices and texts are extras: without them the cards are still worth having.
    const market = marketplaceFile.safeParse(await archive.json(`marketplaces/${file}`)).data?.cards;
    const texts = textFile.safeParse(await archive.json(`text/${file}`)).data?.cards;
    const textOf = new Map(texts?.map(({ id, text }) => [id, text]));
    const cards = readableCards(set);
    total += set.cards.length;
    odd += set.cards.length - cards.length;

    const input = setInput(set, known.german);
    const english = set.englishName ?? set.name;
    out.set(input);
    const printed: Parameters<CatalogWriter['text']>[1] = {};
    for (const one of cards) {
      const text = textOf.get(one.id);
      const print = printOf({ set, card: one, market: market?.[one.id], text });
      out.print(print);
      products.see(input, english, print);
      if (text) printed[print.key] = cardText(text);
    }
    out.text(setKey(set.id), printed);
    known.links.delete(set.id);
    known.tcgdex.delete(set.id);
  }

  if (odd > total * MAX_ODD) {
    throw new Error(`${odd} von ${total} Karten im Datensatz von CardCorpus sind unlesbar.`);
  }
  if (odd > 0) io.note(`${odd} unlesbare Karten im Datensatz von CardCorpus wurden ausgelassen.`);

  await products.write(out);

  for (const { from, moved, merged } of (await readFile(archive, 'moved.json', movedFile)).moved) {
    const to = moved ?? merged;
    if (from.$kind !== 'card' || !from.set || to?.$kind !== 'card' || !to.set) continue;
    out.moved(setKey(`${from.set}/${from.id}`), setKey(`${to.set}/${to.id}`));
  }
};

export const catalog: CatalogSource = {
  revision: `3 ${OVERRIDES} ${EXPANSIONS}`,
  minPrints: 200_000,
  version: async (io) => `${await checksum(io)} ${sealedVersion(await cardmarketSealed(io, CARDMARKET.game))}`,
  load: async (io, out) => {
    const file = await io.download(`${RELEASE}/${FILE}`, FILE, { sha256: await checksum(io) });
    const archive = await openArchive(file, NEEDED);
    try {
      await load(archive, io, out);
    } finally {
      archive.close();
    }
  },
};

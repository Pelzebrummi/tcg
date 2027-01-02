import { formatCount } from '#shared/counts.ts';
import { type Day, dayOf, formatDay } from '#shared/days.ts';
import { centsOf } from '#shared/money.ts';
import { marketValue, type RawPrice } from '#shared/valuation.ts';
import { type PricesInfo, readPricesInfo, writePricesInfo } from '../jobs/info.ts';
import { readText } from '../jobs/read-text.ts';
import type { Work, WorkResult } from '../jobs/work.ts';
import { SourceError } from '../net.ts';
import { type PublishedRow, writePrices } from './store.ts';

/** A file with fewer prices than this share of the last one is taken for broken. */
const LEAST_SHARE = 0.7;

export const priceFileUrl = (game: number): string =>
  `https://downloads.s3.cardmarket.com/productCatalog/priceGuide/price_guide_${game}.json`;

interface PriceFile {
  createdAt: string;
  day: Day;
  rows: ({ idProduct: number } & Record<string, unknown>)[];
}

const parseFile = (text: string, now: Date): PriceFile => {
  let content: { version?: unknown; createdAt?: unknown; priceGuides?: unknown };
  try {
    content = JSON.parse(text);
  } catch (error) {
    throw new SourceError('Die Preisdatei von Cardmarket ist unvollständig.', null, error);
  }
  const { version, createdAt, priceGuides } = content ?? {};
  const time = typeof createdAt === 'string' ? Date.parse(createdAt) : Number.NaN;
  if (version !== 1 || Number.isNaN(time) || !Array.isArray(priceGuides)) {
    throw new SourceError('Die Preisdatei von Cardmarket hat einen unbekannten Aufbau.');
  }
  // Would block every following file, because none of them could be newer.
  if (time > now.getTime() + 86_400_000) throw new SourceError('Die Preisdatei von Cardmarket stammt aus der Zukunft.');
  const rows = priceGuides.filter((row) => Number.isInteger(row?.idProduct));
  return { createdAt: createdAt as string, day: dayOf(new Date(time)), rows };
};

/**
 * For some sealed products the trend is the least anybody can ask, 0.02 €, while nobody sells them below 40 €. Cards
 * have averages of 7 and 30 days as well, and many of them are really worth that little.
 */
const withoutSlip = (raw: RawPrice): RawPrice =>
  raw.trend === 2 && raw.avg7 === null && raw.avg30 === null ? { ...raw, trend: null } : raw;

const published = function* (rows: PriceFile['rows'], alt: string): Generator<PublishedRow> {
  for (const row of rows) {
    for (const [sub, suffix] of [
      ['', ''],
      ['alt', alt],
    ] as const) {
      const cents = (name: string) => centsOf(row[name + suffix]);
      yield {
        product: row.idProduct,
        sub,
        raw: withoutSlip({
          trend: cents('trend'),
          avg7: cents('avg7'),
          avg30: cents('avg30'),
          avg: cents('avg'),
          low: cents('low'),
        }),
      };
    }
  }
};

/** Takes over Cardmarket's price file of a game completely or not at all. */
export const loadCardmarket = async (
  { db, net, module, now, signal, events }: Work,
  config: { game: number; alt: string },
): Promise<WorkResult> => {
  const game = module.meta.id;
  const known = readPricesInfo(db, game);
  const upToDate = (info: PricesInfo): WorkResult => ({
    changed: false,
    message: `Die Preise sind auf dem neuesten Stand (${formatDay(info.day)}).`,
  });

  events.progress(0.05, 'Preise werden geladen');
  const { text, etag } = await readText(net, priceFileUrl(config.game), signal, known?.file?.etag ?? undefined);
  if (text === null && known) return upToDate(known);
  const file = parseFile(text ?? '', now());
  // Rows alone prove nothing: a file may list every product without any figure from sales.
  const prices = published(file.rows, config.alt).reduce(
    (n, { raw }) => (marketValue(raw).value === null ? n : n + 1),
    0,
  );
  if (prices === 0) throw new SourceError('Die Preisdatei von Cardmarket enthält keine Preise.');
  if (known?.file) {
    const newer = Date.parse(file.createdAt) - Date.parse(known.file.createdAt);
    if (newer === 0) return upToDate(known);
    if (newer < 0) throw new SourceError('Die Preisdatei von Cardmarket ist älter als die bereits übernommene.');
    if (prices < known.file.prices * LEAST_SHARE) {
      throw new SourceError(
        `Die Preisdatei von Cardmarket enthält nur ${formatCount(prices)} statt bisher ${formatCount(known.file.prices)} Preise.`,
      );
    }
  }

  events.progress(0.3, 'Preise werden übernommen');
  db.transaction(() => {
    writePrices(db, 'cardmarket', file.day, published(file.rows, config.alt));
    writePricesInfo(db, game, {
      day: file.day,
      file: { createdAt: file.createdAt, etag, prices },
      notes: known?.notes ?? [],
    });
  }).immediate();
  return {
    changed: true,
    message: `${formatCount(prices)} Preise vom ${formatDay(file.day)} übernommen.`,
  };
};

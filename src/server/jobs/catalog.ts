import { existsSync, readdirSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { piecesText } from '#shared/counts.ts';
import { dayOf, formatDay } from '#shared/days.ts';
import { countPrints, importCatalog } from '../db/catalog-writer.ts';
import { readCatalogInfo, writeCatalogInfo } from './info.ts';
import { createSourceIo } from './source-io.ts';
import type { Work, WorkResult } from './work.ts';

const BIG_BYTES = 5_000_000;

const removeBigFiles = (dir: string): void => {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    const file = path.join(entry.parentPath, entry.name);
    if (entry.isFile() && statSync(file).size > BIG_BYTES) rmSync(file, { force: true });
  }
};

/** Imports the catalogue of a game if its source has something new. */
export const runCatalog = async (work: Work): Promise<WorkResult> => {
  const { db, module, events } = work;
  const game = module.meta.id;
  const today = dayOf(work.now());
  const notes: string[] = [];
  let isComplete = true;
  const note = (message: string) => {
    notes.push(message);
    events.note(message);
  };
  const io = createSourceIo({ ...work, events: { ...events, note } }, () => {
    isComplete = false;
  });

  io.progress(0, 'Katalog wird geprüft');
  const revision = `${module.catalog.revision}/`;
  const version = `${revision}${await module.catalog.version(io)}`;
  const known = readCatalogInfo(db, game);
  if (known?.version === version && countPrints(db, game) > 0) {
    writeCatalogInfo(db, game, { ...known, checked: today });
    return { changed: false, message: `Der Katalog ist auf dem neuesten Stand (${formatDay(known.day)}).` };
  }
  const { sets, prints, products } = await importCatalog(db, game, module.catalog.minPrints, (out) =>
    module.catalog.load(io, {
      ...out,
      set: (set) => {
        events.alive();
        out.set(set);
      },
    }),
  );
  writeCatalogInfo(db, game, { version: isComplete ? version : revision, day: today, checked: today, notes });
  if (isComplete) removeBigFiles(work.dir);
  return { changed: true, message: `${piecesText({ cards: prints, products })} aus ${sets} Sets übernommen.` };
};

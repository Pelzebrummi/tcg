import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import type { ChangeResult, ScanConfirmation, ScanInfo } from '#shared/api.ts';
import { writeTransaction } from '../collection/entries.ts';
import { addEntry } from '../collection/service.ts';
import type { AppContext } from '../context.ts';
import { badRequest, conflict, notFound } from '../http.ts';
import { getSettings } from '../settings/service.ts';
import { copyPhoto, dropFile, finishPart, photoName, writePart } from './files.ts';
import { readInfos, type ScanRow } from './info.ts';
import { createQueue, obstacle } from './queue.ts';
import { tidy } from './tidy.ts';
import { checkPhoto } from './upload.ts';
import { createWaiting } from './waiting.ts';

const HOUR = 3_600_000;
/** Longest side of a photo on the screen, in pixels. As large as the preview the phone makes itself. */
const ON_SCREEN = 800;

const gone = () => notFound('Dieses Foto ist schon bestätigt oder verworfen.');

/** The photos of all people from the moment they arrive until their card is confirmed or they are discarded. */
export const createScans = (ctx: AppContext) => {
  const { db, paths } = ctx;
  const waiting = createWaiting();
  const queue = createQueue(ctx, waiting.finished);
  let tidying: NodeJS.Timeout | undefined;

  const fileOf = (id: string): string => path.join(paths.scans, photoName(id));

  /** A scan of the person, also a closed one. Those of others do not exist for them. */
  const find = (userId: number, id: string): ScanRow => {
    const scan = db.prepare('SELECT * FROM main.scan WHERE id = ? AND user_id = ?').get(id, userId);
    if (!scan) throw gone();
    return scan as ScanRow;
  };
  const findOpen = (userId: number, id: string): ScanRow => {
    const scan = find(userId, id);
    if (scan.closed_at !== null) throw gone();
    return scan;
  };

  const infos = (userId: number, rows: readonly ScanRow[]): ScanInfo[] => {
    const message = rows.some(({ state }) => state === 'waiting') ? obstacle(ctx) : null;
    return readInfos(ctx, userId, rows).map((info) => {
      if (info.state !== 'waiting') return info;
      return info.id === queue.current() ? { ...info, state: 'working' } : { ...info, message };
    });
  };
  const info = (scan: ScanRow): ScanInfo => infos(scan.user_id, [scan])[0]!;

  /** The scan with an id that was sent before. */
  const known = (userId: number, id: string): ScanRow | undefined => {
    const scan = db.prepare('SELECT * FROM main.scan WHERE id = ?').get(id) as ScanRow | undefined;
    if (scan && scan.user_id !== userId)
      throw conflict('Das Foto konnte nicht angelegt werden. Bitte nimm es noch einmal auf.');
    return scan;
  };

  const add = async (userId: number, id: string, photo: Buffer): Promise<ScanRow> => {
    await checkPhoto(photo);
    const part = await writePart(fileOf(id), photo);
    try {
      // The phone may have sent it twice at the same time.
      const other = known(userId, id);
      if (other) return other;
      finishPart(part, fileOf(id));
      const insert = db.prepare(
        `INSERT INTO main.scan (id, user_id, state, created_at) VALUES (?, ?, 'waiting', ?) RETURNING *`,
      );
      return insert.get(id, userId, ctx.now().toISOString()) as ScanRow;
    } finally {
      dropFile(part);
    }
  };

  return {
    store: async (userId: number, id: string, photo: Buffer): Promise<ScanInfo> => {
      // Becomes a file name, so nothing else gets through.
      if (!/^[0-9a-f]{32}$/.test(id)) throw badRequest('Das Foto hat keine gültige Kennung.');
      const scan = known(userId, id) ?? (await add(userId, id, photo));
      queue.wake();
      return info(scan);
    },

    list: (userId: number): ScanInfo[] => {
      const open = db.prepare(
        'SELECT * FROM main.scan WHERE user_id = ? AND closed_at IS NULL ORDER BY created_at, id',
      );
      return infos(userId, open.all(userId) as ScanRow[]);
    },

    get: (userId: number, id: string): ScanInfo => info(findOpen(userId, id)),

    /** Answers when the recognition has ended, see Waiting. */
    getFinished: async (userId: number, id: string, left: AbortSignal): Promise<ScanInfo> => {
      if (findOpen(userId, id).state === 'waiting') {
        // Undo may have opened the scan again.
        queue.wake();
        await waiting.until(id, left);
      }
      return info(findOpen(userId, id));
    },

    /** Small enough that a phone can show dozens of them. In full size iOS would close the app for lack of memory. */
    photo: async (userId: number, id: string): Promise<Buffer> => {
      findOpen(userId, id);
      const photo = await readFile(fileOf(id)).catch((error: NodeJS.ErrnoException) => {
        throw error.code === 'ENOENT' ? notFound('Dieses Foto gibt es nicht mehr.') : error;
      });
      const small = { width: ON_SCREEN, height: ON_SCREEN, fit: 'inside', withoutEnlargement: true } as const;
      return sharp(photo).autoOrient().resize(small).jpeg({ quality: 82 }).toBuffer();
    },

    retry: (userId: number, id: string): ScanInfo => {
      findOpen(userId, id);
      db.prepare(`UPDATE main.scan SET state = 'waiting', message = NULL, result = NULL WHERE id = ?`).run(id);
      queue.wake();
      return info(findOpen(userId, id));
    },

    /** Adds the card and closes the scan. At every moment the photo belongs to one of the two, or for a while to both. */
    confirm: (userId: number, id: string, input: ScanConfirmation): ChangeResult => {
      const file = fileOf(id);
      const isOpen = find(userId, id).closed_at === null;
      const photo = isOpen && getSettings(db, userId).keepPhotos && existsSync(file) ? photoName(id) : null;
      const result = writeTransaction(db, () => {
        const close = db.prepare('UPDATE main.scan SET closed_at = ? WHERE id = ? AND closed_at IS NULL');
        close.run(ctx.now().toISOString(), id);
        // The request id makes a repetition give the first answer again instead of adding the card twice.
        const change = addEntry(ctx, userId, { ...input, requestId: `scan-${id}` }, photo);
        // A line that already has a photo keeps that one.
        if (photo && change.rows[0]?.photo === photo) copyPhoto(file, path.join(paths.photos, photo));
        return change;
      });
      waiting.finished(id);
      return result;
    },

    discard: (userId: number, id: string): void => {
      const remove = db.prepare('DELETE FROM main.scan WHERE id = ? AND user_id = ? AND closed_at IS NULL');
      if (remove.run(id, userId).changes === 0) return;
      dropFile(fileOf(id));
      waiting.finished(id);
    },

    start: (): void => {
      // First, because it may bring back photos that are waiting for the recognition.
      tidy(ctx, 'start');
      queue.wake();
      // Twice a day, because some servers are stopped every night for a backup.
      tidying = setInterval(() => tidy(ctx), 12 * HOUR).unref();
    },

    stop: (): void => {
      queue.stop();
      waiting.stop();
      clearInterval(tidying);
    },
  };
};

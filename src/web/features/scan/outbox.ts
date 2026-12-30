import { createStore as createShelf, del, delMany, entries, set } from 'idb-keyval';
import type { ScanInfo } from '#shared/api.ts';
import { ApiFailure, api, connection, isRefused, messageOf, newRequestId } from '../../app/api.ts';
import { inTime } from '../../app/queries.ts';
import { createStore } from '../../app/store.ts';
import { holdUpdates } from '../../app/update.ts';
import type { Photo } from './photo.ts';
import { keepPreview, removeScan, updateScan } from './scans.ts';

/*
 * Photos on their way to the server, sent one after the other. One that cannot be sent waits here until the server
 * answers again, also when iOS closes the app in the meantime.
 */

export interface Unsent {
  id: string;
  createdAt: string;
  preview: string;
  /** waiting: it did not work yet and is tried again. refused: the server does not take this photo. */
  state: 'sending' | 'waiting' | 'refused';
  /** What the server has answered, in German. Null when it cannot be reached. */
  message: string | null;
}

/** Oldest first. */
export const outbox = createStore<readonly Unsent[]>([]);

/** What is stored on the device. A picked file could not be read any more after a restart, plain bytes can. */
interface Stored extends Pick<Unsent, 'createdAt' | 'preview'> {
  user: number;
  /** Null when the photo is discarded and only the server has not heard of it yet. */
  bytes: ArrayBuffer | null;
}
const shelf = createShelf('kartei-photos', 'unsent');
/** A full or forbidden storage only means that the photo does not survive the end of the app. */
const ignore = () => {};

const jpegs = new Map<string, Promise<Blob>>();
/** Photos the server still has to forget. It may have them although its answer to the upload got lost. */
const discarded = new Set<string>();
let owner: number | null = null;

const isListed = (id: string) => outbox.get().some((photo) => photo.id === id);
const change = (id: string, changes: Partial<Unsent>) =>
  outbox.set(outbox.get().map((photo) => (photo.id === id ? { ...photo, ...changes } : photo)));

const dropPhoto = (id: string) => {
  jpegs.delete(id);
  outbox.set(outbox.get().filter((photo) => photo.id !== id));
  del(id, shelf).catch(ignore);
};

/** Deletes a photo here at once, and on the server as soon as that can be reached. */
export const discardUnsent = (id: string): void => {
  discarded.add(id);
  dropPhoto(id);
  if (owner !== null) {
    const stored: Stored = { user: owner, createdAt: '', preview: '', bytes: null };
    set(id, stored, shelf).catch(ignore);
  }
  void sendAll();
};
export const isDiscarded = (id: string): boolean => discarded.has(id);

/**
 * Photos the server does not have survive the end of a session, but nobody comes back after signing out. Done only when
 * all of them are gone: leaving the page would stop a deletion that is still running.
 */
export const forgetPhotos = async (): Promise<void> => {
  const ids = [...outbox.get().map(({ id }) => id), ...discarded];
  for (const id of ids) dropPhoto(id);
  discarded.clear();
  await inTime(delMany(ids, shelf));
};

const send = async ({ id, preview }: Unsent, jpeg: Promise<Blob>) => {
  const options = { repeatable: true, timeout: 60_000 };
  const scan = await api.put<ScanInfo>(`/api/scans/${id}`, await jpeg, options);
  // Discarded in the meantime.
  if (!isListed(id)) return;
  keepPreview(id, preview);
  updateScan(scan);
  dropPhoto(id);
};

const forget = async (id: string) => {
  await api.delete(`/api/scans/${id}`, { repeatable: true });
  discarded.delete(id);
  removeScan(id);
  del(id, shelf).catch(ignore);
};

const FIRST_PAUSE_MS = 2000;
const LONGEST_PAUSE_MS = 60_000;
let pause = FIRST_PAUSE_MS;
let later: ReturnType<typeof setTimeout> | undefined;
let isSending = false;

const next = () => outbox.get().find(({ state }) => state !== 'refused');
const nextRequest = () => {
  const [id] = discarded;
  if (id !== undefined) return { id, run: () => forget(id) };
  const photo = next();
  return photo && { id: photo.id, run: () => send(photo, jpegs.get(photo.id)!) };
};

const sendAll = async (): Promise<void> => {
  if (isSending) return;
  isSending = true;
  clearTimeout(later);
  for (let request = nextRequest(); request; request = nextRequest()) {
    try {
      await request.run();
      pause = FIRST_PAUSE_MS;
    } catch (error) {
      if (!(error instanceof ApiFailure) || isRefused(error)) {
        change(request.id, { state: 'refused', message: messageOf(error) });
        discarded.delete(request.id);
        continue;
      }
      // The others wait for the same reason.
      const message = error.status === 0 ? null : error.message;
      outbox.set(outbox.get().map((one) => (one.state === 'refused' ? one : { ...one, state: 'waiting', message })));
      later = setTimeout(sendAll, pause);
      pause = Math.min(pause * 2, LONGEST_PAUSE_MS);
      break;
    }
  }
  isSending = false;
};

const store = async ({ id, createdAt, preview }: Unsent, jpeg: Promise<Blob>) => {
  const bytes = await (await jpeg).arrayBuffer();
  if (owner !== null && isListed(id)) await set(id, { user: owner, createdAt, preview, bytes } satisfies Stored, shelf);
};

/** Sends a photo and returns its id. */
export const addPhoto = ({ preview, jpeg }: Photo): string => {
  const createdAt = new Date().toISOString();
  const photo: Unsent = { id: newRequestId(), createdAt, preview, state: 'sending', message: null };
  jpegs.set(photo.id, jpeg);
  outbox.set([...outbox.get(), photo]);
  store(photo, jpeg).catch(ignore);
  void sendAll();
  return photo.id;
};

let release: (() => void) | null = null;
outbox.subscribe(() => {
  if (next()) release ??= holdUpdates();
  else {
    release?.();
    release = null;
  }
});

/** Continues with the photos this person could not send the last time. */
export const openOutbox = async (user: number): Promise<void> => {
  if (owner !== null) return;
  owner = user;
  const retry = () => {
    if (!document.hidden) void sendAll();
  };
  connection.subscribe(() => connection.get() && retry());
  addEventListener('online', retry);
  document.addEventListener('visibilitychange', retry);

  const stored = await entries<string, Stored>(shelf).catch(() => []);
  const photos: Unsent[] = [];
  for (const [id, { user: whose, createdAt, preview, bytes }] of stored) {
    if (whose !== user || isListed(id)) continue;
    if (!bytes) {
      discarded.add(id);
      continue;
    }
    jpegs.set(id, Promise.resolve(new Blob([bytes], { type: 'image/jpeg' })));
    photos.push({ id, createdAt, preview, state: 'waiting', message: null });
  }
  outbox.set([...photos.sort((a, b) => a.createdAt.localeCompare(b.createdAt)), ...outbox.get()]);
  retry();
};

import type { ChangeResult, NewEntry } from '#shared/api.ts';
import { isRefused, newRequestId } from './api.ts';
import { addEntry, toastWithUndo, undoChange } from './changes.ts';
import { remembered, writeDown } from './memory.ts';
import { collectionQuery, queryClient } from './queries.ts';

/*
 * What a form has sent without getting an answer. Nobody knows whether it was carried out. So it is sent once more with
 * the same id, which the server counts only once. All this belongs to what the form is about and not to the form, which
 * can be closed, brought back, opened anew or gone with the page in the meantime.
 */

/** What a form is about. */
export interface About {
  card: string;
  /** What the form shows, for example the mark of the entry. It is another one when something may have arrived since. */
  stand: string;
}

/** The stand for a form about a new card: the collection as it was last seen, whenever the form comes on screen. */
export const collectionStand = (): string =>
  String(queryClient.getQueryState(collectionQuery.queryKey)?.dataUpdatedAt ?? 0);

interface Attempt extends About {
  content: unknown;
  /** Milliseconds. */
  at: number;
}
/** By request id. */
const attempts = remembered<Attempt>('attempts');
/** The ids of those that may still be answered. */
const running = new Set<string>();

const lostOf = (card: string) => [...attempts].filter(([id, attempt]) => attempt.card === card && !running.has(id));

/** Whether Kartei has not answered what this form has sent. */
export const isUnanswered = ({ card, stand }: About): boolean => lostOf(card).some(([, lost]) => lost.stand === stand);

/** For a form that is there again: what it has sent is as good as new, however long ago that was. */
export const renewAttempts = ({ card }: About): void => {
  for (const [id, attempt] of lostOf(card)) attempts.set(id, { ...attempt, at: Date.now() });
};

/** Once the server has said yes or no, there is nothing more to find out about an attempt. */
const settle = async <T>(id: string, work: () => Promise<T>): Promise<T> => {
  running.add(id);
  try {
    const result = await work();
    attempts.delete(id);
    return result;
  } catch (error) {
    if (isRefused(error)) attempts.delete(id);
    throw error;
  } finally {
    running.delete(id);
    // The app may be in the background by now, and the page gone in a moment.
    writeDown();
  }
};

type Send<T, R> = (content: T, requestId: string) => Promise<R>;

/** Takes back what a form has sent without an answer. By now it says something else, or again what it began with. */
export const takeBackLost = async <T>(about: About, send: Send<T, ChangeResult>): Promise<void> => {
  for (const [id, { stand, content }] of lostOf(about.card))
    if (stand === about.stand) await settle(id, async () => undoChange((await send(content as T, id)).changeId));
};

/**
 * For everything a form sends: `sendOnce(about, content, changeMany)`. However often that happens, it counts once, and
 * only what the form has said last.
 *
 * That is not so for a form that was opened later, with another stand: it shows what has arrived, and means something of
 * its own. Only a new card is taken for the same one as long as the attempt before `lasts`, in milliseconds.
 */
export const sendOnce = async <T, R extends ChangeResult>(
  about: About,
  content: T,
  send: Send<T, R>,
  lasts = 0,
): Promise<R> => {
  const text = JSON.stringify(content);
  const again = lostOf(about.card).find(
    ([, { stand, content: before, at }]) =>
      (stand === about.stand || Date.now() - at < lasts) && JSON.stringify(before) === text,
  )?.[0];
  if (!again) await takeBackLost(about, send);
  const id = again ?? newRequestId();
  attempts.set(id, { ...about, content, at: Date.now() });
  const result = await settle(id, () => send(content, id));
  // Another copy of a new card says nothing about the first one.
  for (const [before, lost] of lostOf(about.card))
    if (!lasts || JSON.stringify(lost.content) === text) attempts.delete(before);
  return result;
};

/** So long after an attempt the same card with the same details is that one. Later it is another copy. */
const SAME_CARD_MS = 10 * 60_000;

/** Adds the card of a form. What it answers with says so, once the form is closed. */
export const addCard = async (
  about: About,
  card: Omit<NewEntry, 'requestId'> & { quantity: number },
): Promise<ChangeResult & { tell: (name: string) => void }> => {
  const before = queryClient.getQueryData(collectionQuery.queryKey)?.rows ?? [];
  const result = await sendOnce(about, card, addEntry, SAME_CARD_MS);
  const [row] = result.rows;
  // An earlier attempt had arrived, but its card was deleted since. This one is about another.
  if (!row) return addCard(about, card);
  // An earlier attempt had arrived, and the collection shows its card already.
  const isOld = before.some(({ id, updatedAt }) => id === row.id && updatedAt === row.updatedAt);
  const tell = (name: string) =>
    toastWithUndo(`${card.quantity} × ${name} ${isOld ? 'war schon hinzugefügt' : 'hinzugefügt'}`, result);
  return { ...result, tell };
};

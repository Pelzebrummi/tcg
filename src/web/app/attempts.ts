import type { ChangeResult, NewEntry } from '#shared/api.ts';
import { isRefused, newRequestId } from './api.ts';
import { addEntry, toastWithUndo, undoChange } from './changes.ts';
import { remembered } from './memory.ts';
import { collectionQuery, queryClient } from './queries.ts';

/*
 * What a form has sent without getting an answer. Nobody knows whether it was carried out. So it is sent once more with
 * the same id, which the server counts only once. All this belongs to what the form is about and not to the form, which
 * can be closed, brought back, opened anew or gone with the page in the meantime.
 */

/** What a form is about. Both stay the same when it is brought back. */
export interface About {
  card: string;
  /** How things stood when the form was opened. */
  stand: string;
}

/** The stand for a form that is not about one entry: the collection as it was last seen. */
export const collectionStand = (): string =>
  String(queryClient.getQueryState(collectionQuery.queryKey)?.dataUpdatedAt ?? 0);

/** By request id. */
const attempts = remembered<About & { content: unknown }>('attempts');
/** The ids of those that may still be answered. */
const running = new Set<string>();

const lostOf = (card: string) => [...attempts].filter(([id, attempt]) => attempt.card === card && !running.has(id));

/** Whether Kartei has not answered what this form has sent. */
export const isUnanswered = ({ card, stand }: About): boolean => lostOf(card).some(([, lost]) => lost.stand === stand);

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
  }
};

/**
 * For everything a form sends: `sendOnce(about, content, changeMany)`. However often that happens, it counts once.
 *
 * If the form says something else by then, what it had said before is taken back first. That is not so for a form that
 * was opened later, with a newer stand: it shows what has arrived, and is about something more.
 */
export const sendOnce = async <T, R extends ChangeResult>(
  about: About,
  content: T,
  send: (content: T, requestId: string) => Promise<R>,
): Promise<R> => {
  const lost = lostOf(about.card);
  const text = JSON.stringify(content);
  const again = lost.find(([, attempt]) => JSON.stringify(attempt.content) === text)?.[0];
  if (!again)
    for (const [id, attempt] of lost)
      if (attempt.stand === about.stand)
        await settle(id, async () => undoChange((await send(attempt.content as T, id)).changeId));
  const id = again ?? newRequestId();
  attempts.set(id, { ...about, content });
  return settle(id, () => send(content, id));
};

/** Adds the card of a form. What it answers with says so, once the form is closed. */
export const addCard = async (
  about: About,
  card: Omit<NewEntry, 'requestId'> & { quantity: number },
): Promise<ChangeResult & { tell: (name: string) => void }> => {
  const before = queryClient.getQueryData(collectionQuery.queryKey)?.rows ?? [];
  const result = await sendOnce(about, card, addEntry);
  const [row] = result.rows;
  // An earlier attempt had arrived, but its card was deleted since. This one is about another.
  if (!row) return addCard(about, card);
  // An earlier attempt had arrived, and the collection shows its card already.
  const isOld = before.some(({ id, updatedAt }) => id === row.id && updatedAt === row.updatedAt);
  const tell = (name: string) =>
    toastWithUndo(`${card.quantity} × ${name} ${isOld ? 'war schon hinzugefügt' : 'hinzugefügt'}`, result);
  return { ...result, tell };
};

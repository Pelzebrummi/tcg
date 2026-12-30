import type { ChangeResult, ScanConfirmation, ScanInfo } from '#shared/api.ts';
import { cardName } from '#shared/names.ts';
import { api, isRefused, messageOf } from '../../app/api.ts';
import { applyChange, undoChange } from '../../app/changes.ts';
import { queryClient, scansQuery } from '../../app/queries.ts';
import { fileAway } from '../../ui/fileAway.ts';
import { toast } from '../../ui/Toaster.tsx';
import { discardUnsent, outbox } from './outbox.ts';
import { removeScan, updateScan } from './scans.ts';

/** When another photo has taken the place of the one before, a tap so soon was not meant for it. */
export const CALM_MS = 600;

/** Takes the card out of the collection again. Its photo is then among the open ones, and the list has to show it. */
const takeBack = (changeId: number, card: string): Promise<void> =>
  undoChange(changeId).then(
    () => {
      toast(`${card} entfernt, das Foto wartet wieder`);
      return queryClient.invalidateQueries({ queryKey: scansQuery.queryKey });
    },
    (error: unknown) =>
      toast(messageOf(error), {
        kind: 'error',
        ...(!isRefused(error) && { action: { label: 'Erneut versuchen', run: () => takeBack(changeId, card) } }),
      }),
  );

/** What was sent for a photo without an answer. Nobody knows whether the card was added. */
const unanswered = new Map<string, ScanConfirmation>();

/** The server counts a photo once, however often it hears of it. */
const send = async (id: string, card: ScanConfirmation): Promise<ChangeResult> => {
  unanswered.delete(id);
  try {
    return await api.post<ChangeResult>(`/api/scans/${id}/confirm`, card, { repeatable: true });
  } catch (error) {
    if (!isRefused(error)) unanswered.set(id, card);
    throw error;
  }
};

/** Puts the card of a photo into the collection. */
export const confirmPhoto = async (
  id: string,
  card: ScanConfirmation,
  picture: HTMLElement | null = null,
): Promise<void> => {
  const before = unanswered.get(id);
  if (before && JSON.stringify(before) !== JSON.stringify(card)) {
    // The form says something else by now, and the server would answer that the photo has been counted.
    const { changeId } = await send(id, before);
    unanswered.set(id, before);
    await undoChange(changeId);
  }
  const result = await send(id, card);
  // Before the next photo takes the place of this one.
  fileAway(picture);
  applyChange(result);
  removeScan(id);
  // Other photos of the same card now show one that is already owned.
  void queryClient.invalidateQueries({ queryKey: scansQuery.queryKey });
  const [row] = result.rows;
  // Gone again when it was removed before the answer arrived.
  if (!row) return;
  const added = `${card.quantity ?? 1} × ${cardName(row)}`;
  toast(`${added} hinzugefügt`, {
    action: { label: 'Rückgängig', run: () => takeBack(result.changeId, added) },
  });
};

/** A photo that is missing from the list has been counted. Sending the same once more brings the answer that got lost. */
export const findLostAnswers = async (): Promise<void> => {
  const scans = queryClient.getQueryData(scansQuery.queryKey);
  for (const [id, card] of [...unanswered])
    if (scans && !scans.some((scan) => scan.id === id)) await confirmPhoto(id, card).catch(() => {});
};

/** Deletes a photo for good, wherever it is. */
export const discardPhoto = async (id: string): Promise<void> => {
  if (outbox.get().some((photo) => photo.id === id)) discardUnsent(id);
  else await api.delete(`/api/scans/${id}`, { repeatable: true });
  removeScan(id);
};

export const recogniseAgain = async (id: string): Promise<void> =>
  updateScan(await api.post<ScanInfo>(`/api/scans/${id}/retry`, undefined, { repeatable: true }));

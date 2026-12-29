import type { ChangeResult, ScanConfirmation, ScanInfo } from '#shared/api.ts';
import { api } from '../../app/api.ts';
import { applyChange, toastWithUndo } from '../../app/changes.ts';
import { fileAway } from '../../ui/fileAway.ts';
import { dropPhoto, outbox } from './outbox.ts';
import { removeScan, updateScan } from './scans.ts';

/** When another photo has taken the place of the one before, a tap so soon was not meant for it. */
export const CALM_MS = 600;

/** Puts the card of a photo into the collection. The server counts a photo once, however often it hears of it. */
export const confirmPhoto = async (
  id: string,
  card: ScanConfirmation,
  name: string,
  picture: HTMLElement | null,
): Promise<void> => {
  const result = await api.post<ChangeResult>(`/api/scans/${id}/confirm`, card, { repeatable: true });
  // Before the next photo takes the place of this one.
  fileAway(picture);
  applyChange(result);
  removeScan(id);
  toastWithUndo(`${card.quantity ?? 1} × ${name} hinzugefügt`, result);
};

/** Deletes a photo for good, wherever it is. */
export const discardPhoto = async (id: string): Promise<void> => {
  if (outbox.get().some((photo) => photo.id === id)) dropPhoto(id);
  else await api.delete(`/api/scans/${id}`, { repeatable: true });
  removeScan(id);
};

export const recogniseAgain = async (id: string): Promise<void> =>
  updateScan(await api.post<ScanInfo>(`/api/scans/${id}/retry`));

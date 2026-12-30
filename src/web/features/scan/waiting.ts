import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import type { ScanCandidate, ScanInfo } from '#shared/api.ts';
import { ApiFailure, api, connection } from '../../app/api.ts';
import { scansQuery } from '../../app/queries.ts';
import { useStore } from '../../app/store.ts';
import { isDiscarded, outbox, type Unsent } from './outbox.ts';
import { pictureOf, removeScan, updateScan } from './scans.ts';

export type Stage =
  /** On its way to the server. */
  | 'sending'
  /** It could not be sent yet, so it waits on the device. */
  | 'unsent'
  /** The server does not take the photo. */
  | 'refused'
  | 'working'
  /** One clear match. */
  | 'sure'
  /** Several cards are possible. */
  | 'unsure'
  /** Nothing similar in the catalogue. */
  | 'none'
  | 'failed';

/** A photo whose card is not in the collection yet, wherever it is on its way. */
export interface WaitingPhoto {
  id: string;
  /** Address of the picture. */
  picture: string;
  stage: Stage;
  /** Why it takes longer or did not work, in German. */
  message: string | null;
  /** Language read from the card. */
  lang: string | null;
  /** Best first. */
  candidates: ScanCandidate[];
}

/** Only then can its card be confirmed. */
export const isOnServer = ({ stage }: WaitingPhoto): boolean => !['sending', 'unsent', 'refused'].includes(stage);

const stageOf = ({ state, certainty, candidates }: ScanInfo): Stage => {
  if (state === 'failed') return 'failed';
  if (state !== 'done') return 'working';
  if (certainty === 'none' || candidates.length === 0) return 'none';
  return certainty === 'sure' ? 'sure' : 'unsure';
};

const onServer = (scan: ScanInfo): WaitingPhoto => {
  const { id, message, lang, candidates } = scan;
  return { id, picture: pictureOf(id), stage: stageOf(scan), message, lang, candidates };
};
const onDevice = ({ id, preview, state, message }: Unsent, isConnected: boolean): WaitingPhoto => {
  // Without an answer it can take a minute until an attempt counts as failed.
  const stage = state === 'waiting' || (state === 'sending' && !isConnected) ? 'unsent' : state;
  return { id, picture: preview, stage, message, lang: null, candidates: [] };
};

const NONE: ScanInfo[] = [];

/** All photos that are not confirmed yet, oldest first. */
export const useWaitingPhotos = (): WaitingPhoto[] => {
  const { data: scans = NONE } = useQuery(scansQuery);
  const unsent = useStore(outbox);
  const isConnected = useStore(connection);
  return useMemo(() => {
    // For a moment a photo can be in both places.
    const sent = new Set(scans.map(({ id }) => id));
    return [
      ...scans.filter(({ id }) => !isDiscarded(id)).map(onServer),
      ...unsent.filter(({ id }) => !sent.has(id)).map((photo) => onDevice(photo, isConnected)),
    ];
  }, [scans, unsent, isConnected]);
};

/** The photo to look at after this one: the next one, or the first when it was the last. */
export const photoAfter = (id: string, before: readonly string[], now: readonly string[]): string | undefined =>
  before.slice(before.indexOf(id) + 1).find((other) => now.includes(other)) ?? now[0];

const isFinished = ({ state }: ScanInfo) => state === 'done' || state === 'failed';
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Waits for the result of one photo after the other. The one that is being looked at comes first. */
export const useResults = (lookingAt: string | undefined): void => {
  const { data: scans = NONE } = useQuery(scansQuery);
  const open = scans.filter((scan) => !isFinished(scan));
  const id = (open.find((scan) => scan.id === lookingAt) ?? open[0])?.id;
  useEffect(() => {
    if (!id) return;
    const left = new AbortController();
    const { signal } = left;
    const follow = async () => {
      while (!signal.aborted) {
        try {
          // The server answers when there is a result, at the latest after 25 seconds.
          const scan = await api.get<ScanInfo>(`/api/scans/${id}?wait=1`, { signal, timeout: 40_000 });
          updateScan(scan);
          if (isFinished(scan)) return;
        } catch (error) {
          if (signal.aborted) return;
          if (error instanceof ApiFailure && error.status === 404) return removeScan(id);
          await pause(3000);
        }
      }
    };
    void follow();
    return () => left.abort();
  }, [id]);
};

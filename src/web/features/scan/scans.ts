import type { ScanInfo } from '#shared/api.ts';
import { queryClient, scansQuery } from '../../app/queries.ts';

/** Small versions of the photos that were taken since the app was started. */
const previews = new Map<string, string>();
export const keepPreview = (id: string, address: string): void => void previews.set(id, address);

/** Address of a photo for the screen. */
export const pictureOf = (id: string): string => previews.get(id) ?? `/api/scans/${id}/photo`;

const change = (update: (scans: ScanInfo[]) => ScanInfo[]) => {
  const { queryKey } = scansQuery;
  const known = queryClient.getQueryData(queryKey);
  // An older answer that is still on its way must not overwrite the change.
  void queryClient.cancelQueries({ queryKey });
  queryClient.setQueryData(queryKey, update(known ?? []));
  // Photos of earlier days may be missing.
  if (!known) void queryClient.invalidateQueries({ queryKey });
};

/** Takes over what the server says about one photo. */
export const updateScan = (scan: ScanInfo): void =>
  change((scans) =>
    scans.some(({ id }) => id === scan.id)
      ? scans.map((known) => (known.id === scan.id ? scan : known))
      : [...scans, scan],
  );

/** The photo is confirmed or discarded. */
export const removeScan = (id: string): void => {
  previews.delete(id);
  change((scans) => scans.filter((scan) => scan.id !== id));
};

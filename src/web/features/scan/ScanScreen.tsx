import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from '../../app/api.ts';
import { saveSettings, scansQuery, useSettings } from '../../app/queries.ts';
import { router, useSheet } from '../../app/router.ts';
import { useWide } from '../../app/screen.ts';
import { findLostAnswers } from './confirm.ts';
import { addFiles } from './files.ts';
import { ScanDesk } from './ScanDesk.tsx';
import { ScanPhone } from './ScanPhone.tsx';
import { ScanSheet } from './ScanSheet.tsx';
import type { ScanPage } from './sheet.ts';
import { useResults, useWaitingPhotos } from './waiting.ts';

/** Photos may come from another device, or be confirmed there. */
const LOOK_MS = 5000;

/** From the photo of a card to the card in the collection. */
export default function ScanScreen() {
  const wide = useWide();
  const { seriesMode } = useSettings();
  const [isSeries, setSeries] = useState(seriesMode);
  const sheet = useSheet<ScanPage>('scan');
  const photos = useWaitingPhotos();
  const { isPending, dataUpdatedAt } = useQuery({ ...scansQuery, refetchInterval: LOOK_MS });
  useResults(sheet.data?.id);

  // biome-ignore lint/correctness/useExhaustiveDependencies: with every look at the list
  useEffect(() => void findLostAnswers(), [dataUpdatedAt]);

  useEffect(() => {
    // Saves the first photo the time the recognition needs to start. Without an answer it only takes longer.
    api.post('/api/recognition/warm').catch(() => {});
  }, []);

  const goesOn = wide || isSeries;
  const take = async (files: File[]) => {
    const [id, ...others] = await addFiles(files);
    if (id === undefined || others.length > 0 || (isSeries && !wide)) return;
    // Reading the file took a moment, in which someone may have gone on.
    const { path, sheets } = router.place();
    if (path === '/scannen' && sheets.length === 0) sheet.open({ id });
  };
  const choose = (next: boolean) => {
    setSeries(next);
    // Without the server the choice lasts until the screen is left.
    saveSettings({ seriesMode: next }).catch(() => {});
  };
  return (
    <>
      {wide ? (
        <ScanDesk photos={photos} isLoading={isPending} sheet={sheet} onFiles={take} />
      ) : (
        <ScanPhone
          photos={photos}
          isLoading={isPending}
          sheet={sheet}
          isSeries={isSeries}
          onSeries={choose}
          onFiles={take}
        />
      )}
      <ScanSheet sheet={sheet} photos={photos} goesOn={goesOn} />
    </>
  );
}

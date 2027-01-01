import { useState } from 'react';
import { useAction } from '../../app/action.ts';
import { useSheet } from '../../app/router.ts';
import { Button } from '../../ui/Button.tsx';
import { ConfirmSheet, Sheet, type SheetControl } from '../../ui/Sheet.tsx';
import { discardPhoto } from './confirm.ts';
import { PhotoPage } from './PhotoPage.tsx';
import { type ScanPage, useNextPhoto } from './sheet.ts';
import { WaitingList } from './WaitingList.tsx';
import type { Stage, WaitingPhoto } from './waiting.ts';

const PAGES = { candidates: 'Welche Karte ist es?', search: 'Karte suchen', manual: 'Selbst eintragen' };
const STAGES: Partial<Record<Stage, string>> = { unsure: PAGES.candidates, none: PAGES.search };

export interface ScanSheetProps {
  /** useSheet<ScanPage>('scan') */
  sheet: SheetControl<ScanPage>;
  photos: readonly WaitingPhoto[];
  /** After one photo the next one follows, instead of closing the sheet. */
  goesOn: boolean;
}

/** From the photo to the card in the collection, for one photo or one after the other. */
export const ScanSheet = ({ sheet, photos, goesOn }: ScanSheetProps) => {
  useNextPhoto(sheet, photos, goesOn);
  const discard = useSheet<string>('scan-discard');
  const [isDiscarding, run] = useAction();
  // The photo keeps its looks while the sheet moves on or slides out, although it is not among the others any more.
  const found = photos.find(({ id }) => id === sheet.data?.id);
  const [last, setLast] = useState(found);
  if (found && found !== last) setLast(found);

  // Asks when something would be lost: the card the photo shows, or what was entered about it.
  const drop = ({ page, card }: ScanPage, { id, stage }: WaitingPhoto) => {
    if (stage === 'none' && !page && !card) void run(() => discardPhoto(id));
    else discard.open(id);
  };

  const titleOf = ({ id, page, card }: ScanPage): string => {
    if (id === undefined) return 'Noch nicht bestätigt';
    if (page) return PAGES[page];
    return (!card && last?.id === id && STAGES[last.stage]) || 'Neue Karte';
  };
  return (
    <Sheet sheet={sheet} title={titleOf} shape="large" tall>
      {(page) => (
        <>
          {page.id === undefined && <WaitingList photos={photos} onOpen={(id) => sheet.open({ id })} />}
          {page.id !== undefined && last?.id === page.id && (
            <PhotoPage
              key={last.id}
              sheet={sheet}
              page={page}
              photo={last}
              discard={
                <Button kind="plain" busy={isDiscarding} onClick={() => drop(page, last)}>
                  Verwerfen
                </Button>
              }
            />
          )}
          <ConfirmSheet
            sheet={discard}
            title="Foto verwerfen?"
            text="Das Foto wird gelöscht. In die Sammlung kommt nichts."
            confirm="Verwerfen"
            danger
            onConfirm={(id) => void run(() => discardPhoto(id))}
          />
        </>
      )}
    </Sheet>
  );
};

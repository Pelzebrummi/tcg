import { ImagesIcon } from '@phosphor-icons/react/Images';
import { Button } from '../../ui/Button.tsx';
import { Screen } from '../../ui/Screen.tsx';
import type { SheetControl } from '../../ui/Sheet.tsx';
import { EmptyState, Waiting } from '../../ui/states.tsx';
import { useDroppedFiles } from './drop.ts';
import { PhotoPicker } from './PhotoPicker.tsx';
import css from './ScanDesk.module.css';
import type { ScanPage } from './sheet.ts';
import { WaitingList } from './WaitingList.tsx';
import type { WaitingPhoto } from './waiting.ts';

export interface ScanDeskProps {
  photos: readonly WaitingPhoto[];
  /** There may be more photos, the server has not answered yet. */
  isLoading: boolean;
  sheet: SheetControl<ScanPage>;
  onFiles: (files: File[]) => void;
}

/** Takes photos that already exist and lists the ones that wait, also those of the phone. */
export const ScanDesk = ({ photos, isLoading, sheet, onFiles }: ScanDeskProps) => {
  const isAbove = useDroppedFiles(onFiles);
  const choose = (kind: 'primary' | 'secondary') => (
    <PhotoPicker source="library" onPick={onFiles}>
      {(open) => (
        <Button kind={kind} icon={<ImagesIcon size={20} aria-hidden />} onClick={open}>
          Fotos auswählen
        </Button>
      )}
    </PhotoPicker>
  );
  return (
    <Screen title="Scannen" width="reading" actions={photos.length > 0 && choose('secondary')}>
      {photos.length === 0 && isLoading && <Waiting />}
      {photos.length === 0 && !isLoading && (
        <div className={css.empty}>
          <EmptyState
            title="Zieh Fotos deiner Karten hierher"
            text="Auch mehrere auf einmal, eine Karte pro Foto. Mit Strg+V kannst du sie einfügen, und was du mit dem iPhone fotografierst, erscheint hier von selbst."
            action={choose('primary')}
          />
        </div>
      )}
      {photos.length > 0 && (
        <>
          <WaitingList photos={photos} onOpen={(id) => sheet.open({ id })} />
          <p className={css.more}>
            Weitere Fotos kannst du hierher ziehen oder mit Strg+V einfügen. Was du mit dem iPhone fotografierst,
            erscheint hier von selbst.
          </p>
        </>
      )}
      {isAbove && (
        <div className={css.drop}>
          <p>Fotos hier ablegen</p>
        </div>
      )}
    </Screen>
  );
};

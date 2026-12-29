import { CameraIcon } from '@phosphor-icons/react/Camera';
import { FlashlightIcon } from '@phosphor-icons/react/Flashlight';
import { ImagesIcon } from '@phosphor-icons/react/Images';
import type { ReactNode } from 'react';
import { useStore } from '../../app/store.ts';
import { Button, IconButton } from '../../ui/Button.tsx';
import { TabbedPaper } from '../../ui/Paper.tsx';
import css from './Controls.module.css';
import { type CameraState, camera, setLight, setZoom, startCamera } from './camera.ts';
import { PhotoPicker } from './PhotoPicker.tsx';

/** There is no camera at all, not even another app has one. */
const isMissing = (now: CameraState) => now.state === 'blocked' && now.obstacle === 'missing';

const MODES = [
  { id: 'single', label: 'Einzeln' },
  { id: 'series', label: 'Serie' },
] as const;

interface MainButtonProps {
  now: CameraState;
  onShutter: () => void;
  onFiles: (files: File[]) => void;
}

/** The shutter, or what takes its place while there is no picture. */
const MainButton = ({ now, onShutter, onFiles }: MainButtonProps) => {
  if (now.state === 'starting' || now.state === 'live')
    return (
      <button
        type="button"
        className={css.shutter}
        aria-label="Foto aufnehmen"
        disabled={now.state === 'starting'}
        onClick={onShutter}
      />
    );
  const hasNone = isMissing(now);
  return (
    <div className={css.start}>
      {now.state === 'off' ? (
        <Button kind="primary" wide icon={<CameraIcon size={22} weight="fill" aria-hidden />} onClick={startCamera}>
          Kamera starten
        </Button>
      ) : (
        <PhotoPicker source={hasNone ? 'library' : 'camera'} onPick={onFiles}>
          {(open) => (
            <Button
              kind="primary"
              wide
              icon={hasNone ? <ImagesIcon size={22} aria-hidden /> : <CameraIcon size={22} weight="fill" aria-hidden />}
              onClick={open}
            >
              {hasNone ? 'Fotos auswählen' : 'Foto aufnehmen'}
            </Button>
          )}
        </PhotoPicker>
      )}
    </div>
  );
};

export interface ControlsProps {
  isSeries: boolean;
  onSeries: (isSeries: boolean) => void;
  onShutter: () => void;
  onFiles: (files: File[]) => void;
  /** Number of photos that are not confirmed yet. */
  waiting: number;
  /** Opens the list of them. */
  onWaiting: () => void;
  /** The photos themselves, or a hint. */
  children: ReactNode;
}

/** Everything one taps while taking photos, within reach of the thumb. */
export const Controls = ({ isSeries, onSeries, onShutter, onFiles, waiting, onWaiting, children }: ControlsProps) => {
  const now = useStore(camera);
  const light = now.state === 'live' ? now.light : null;
  const zoom = now.state === 'live' ? now.zoom : null;
  return (
    <div className={css.controls}>
      <TabbedPaper
        tabs={MODES}
        active={isSeries ? 'series' : 'single'}
        onSelect={(mode) => onSeries(mode === 'series')}
        label="Wie viele Karten"
      >
        <div className={css.content}>
          <div className={css.photos}>{children}</div>
          <div className={css.row}>
            {!isMissing(now) && (
              <PhotoPicker source="library" onPick={onFiles}>
                {(open) => (
                  <IconButton label="Aus Fotos wählen" icon={<ImagesIcon size={28} aria-hidden />} onClick={open} />
                )}
              </PhotoPicker>
            )}
            {zoom !== null && (
              <button
                type="button"
                className={css.zoom}
                aria-label="Doppelte Vergrößerung"
                aria-pressed={zoom === 2}
                onClick={() => setZoom(zoom === 2 ? 1 : 2)}
              >
                {zoom}×
              </button>
            )}
            <MainButton now={now} onShutter={onShutter} onFiles={onFiles} />
            {light !== null && (
              <div className={css.light}>
                <IconButton
                  label="Licht"
                  aria-pressed={light}
                  icon={<FlashlightIcon size={26} weight={light ? 'fill' : 'regular'} aria-hidden />}
                  onClick={() => setLight(!light)}
                />
              </div>
            )}
            {waiting > 0 && (
              <button
                type="button"
                className={css.pile}
                aria-label={`Noch nicht bestätigt: ${waiting} ${waiting === 1 ? 'Foto' : 'Fotos'}`}
                onClick={onWaiting}
              >
                <span>{waiting}</span>
              </button>
            )}
          </div>
        </div>
      </TabbedPaper>
    </div>
  );
};

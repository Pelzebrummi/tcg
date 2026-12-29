import { useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import type { SheetControl } from '../../ui/Sheet.tsx';
import { Controls } from './Controls.tsx';
import { flyTo } from './fly.ts';
import { addPhoto } from './outbox.ts';
import css from './ScanPhone.module.css';
import { Strip } from './Strip.tsx';
import type { ScanPage } from './sheet.ts';
import { takePicture } from './shutter.ts';
import { Viewfinder } from './Viewfinder.tsx';
import type { WaitingPhoto } from './waiting.ts';

/** A second tap this soon is part of the first one. */
const LOCK_MS = 400;

export interface ScanPhoneProps {
  photos: readonly WaitingPhoto[];
  /** There may be more photos, the server has not answered yet. */
  isLoading: boolean;
  sheet: SheetControl<ScanPage>;
  isSeries: boolean;
  onSeries: (isSeries: boolean) => void;
  onFiles: (files: File[]) => void;
}

/** The camera over the whole screen, with everything one needs for it below. */
export const ScanPhone = ({ photos, isLoading, sheet, isSeries, onSeries, onFiles }: ScanPhoneProps) => {
  const heading = useRef<HTMLHeadingElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const cover = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLUListElement>(null);
  const shotAt = useRef(Number.NEGATIVE_INFINITY);

  useEffect(() => {
    document.title = 'Scannen – Kartei';
    heading.current?.focus({ preventScroll: true });
  }, []);

  const shoot = () => {
    if (performance.now() - shotAt.current < LOCK_MS) return;
    const place = frame.current!.getBoundingClientRect();
    const photo = takePicture(place);
    if (!photo) return;
    shotAt.current = performance.now();
    cover.current!.animate([{ opacity: 0.8 }, { opacity: 0 }], 220);
    const id = flushSync(() => addPhoto(photo));
    if (isSeries) flyTo(strip.current!.querySelector<HTMLElement>('li:last-child img')!, place);
    else sheet.open({ id });
  };

  return (
    <>
      <h1 ref={heading} className="visually-hidden" tabIndex={-1} data-screen-title>
        Scannen
      </h1>
      <Viewfinder frame={frame} cover={cover} />
      <Controls
        isSeries={isSeries}
        onSeries={onSeries}
        onShutter={shoot}
        onFiles={onFiles}
        waiting={photos.length}
        onWaiting={() => sheet.open({})}
      >
        {photos.length > 0 && <Strip ref={strip} photos={photos} onOpen={(id) => sheet.open({ id })} />}
        {photos.length === 0 && !isLoading && (
          <p className={css.hint}>
            {isSeries
              ? 'Fotografiere eine Karte nach der anderen. Bestätigen kannst du sie, wann du willst.'
              : 'Nach jedem Foto siehst du sofort, welche Karte es ist.'}
          </p>
        )}
      </Controls>
    </>
  );
};

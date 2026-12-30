import type { Ref } from 'react';
import { useStore } from '../../app/store.ts';
import { Button } from '../../ui/Button.tsx';
import { cx } from '../../ui/cx.ts';
import { camera, startCamera } from './camera.ts';
import { OBSTACLES } from './obstacles.ts';
import css from './Viewfinder.module.css';

const HINT = {
  title: 'Karte scannen',
  text: 'Lege die Karte gerade hin und fülle mit ihr den Rahmen. Name, Set und Sprache erkennt Kartei selbst.',
  canRetry: false,
};

export interface ViewfinderProps {
  /** The frame the card belongs in. */
  frame: Ref<HTMLDivElement>;
  /** Lies over the picture and flashes when a photo is taken. */
  cover: Ref<HTMLDivElement>;
}

/** Lies over the picture of the camera and shows where the card belongs. Without a picture a card says what to do. */
export const Viewfinder = ({ frame, cover }: ViewfinderProps) => {
  const now = useStore(camera);
  const hasPicture = now.state === 'starting' || now.state === 'live';
  const { title, text, canRetry } = now.state === 'blocked' ? OBSTACLES[now.obstacle] : HINT;
  return (
    <div className={cx(css.window, now.state === 'live' && css.live)}>
      <div ref={cover} className={css.cover} />
      <div className={css.edge} />
      <div ref={frame} className={css.frame} />
      <div className={cx(css.card, hasPicture && css.away)} inert={hasPicture}>
        <h2>{title}</h2>
        <div>
          <p>{text}</p>
          {canRetry && <Button onClick={startCamera}>Erneut versuchen</Button>}
        </div>
      </div>
    </div>
  );
};

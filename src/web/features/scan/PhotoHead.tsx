import type { ReactNode } from 'react';
import css from './PhotoHead.module.css';
import { PhotoPicture } from './PhotoPicture.tsx';
import type { WaitingPhoto } from './waiting.ts';

export interface PhotoHeadProps {
  photo: WaitingPhoto;
  /** What to do now. */
  text: string;
  /** Plain buttons. */
  children: ReactNode;
}

/** The own photo above a choice, to compare with. */
export const PhotoHead = ({ photo, text, children }: PhotoHeadProps) => (
  <div className={css.head}>
    <PhotoPicture src={photo.picture} alt="Dein Foto" />
    <div className={css.text}>
      <p>{text}</p>
      <div className={css.actions}>{children}</div>
    </div>
  </div>
);

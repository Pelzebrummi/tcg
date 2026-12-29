import { useState } from 'react';
import css from './PhotoPicture.module.css';

export interface PhotoPictureProps {
  /** Address of the photo. */
  src: string;
  /** Left out where the text beside it says what it is. */
  alt?: string;
}

/** An own photo in the shape of a card. Fills the width it gets, and stays blank when it cannot be loaded. */
export const PhotoPicture = ({ src, alt = '' }: PhotoPictureProps) => {
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <span className={css.photo}>
      {failed !== src && (
        <img src={src} alt={alt} loading="lazy" decoding="async" draggable={false} onError={() => setFailed(src)} />
      )}
    </span>
  );
};

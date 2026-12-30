import { useImage } from '../../ui/useImage.ts';
import css from './PhotoPicture.module.css';

export interface PhotoPictureProps {
  /** Address of the photo. */
  src: string;
  /** Left out where the text beside it says what it is. */
  alt?: string;
}

/** An own photo in the shape of a card. Fills the width it gets, and stays blank as long as it cannot be loaded. */
export const PhotoPicture = ({ src, alt = '' }: PhotoPictureProps) => {
  const [isShown, onError] = useImage(src);
  return (
    <span className={css.photo}>
      {isShown && <img src={src} alt={alt} loading="lazy" decoding="async" draggable={false} onError={onError} />}
    </span>
  );
};

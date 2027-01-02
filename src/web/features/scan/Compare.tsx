import type { ReactNode, Ref } from 'react';
import type { CardFacts } from '#shared/card.ts';
import { useWide } from '../../app/screen.ts';
import { CardPicture } from '../../ui/CardPicture.tsx';
import css from './Compare.module.css';
import { PhotoPicture } from './PhotoPicture.tsx';
import type { WaitingPhoto } from './waiting.ts';

export interface CompareProps {
  photo: WaitingPhoto;
  /** The card that was found. While there is none, a blank card says `name`. */
  card: Pick<CardFacts, 'game' | 'product' | 'image'> | null;
  name: string;
  /** Below the photo, for example the button that discards it. */
  belowPhoto: ReactNode;
  belowCard?: ReactNode;
  cardRef?: Ref<HTMLDivElement>;
}

/** The own photo and the card that was found side by side, so that a wrong one is noticed. */
export const Compare = ({ photo, card, name, belowPhoto, belowCard, cardRef }: CompareProps) => {
  const wide = useWide();
  return (
    <div className={css.compare}>
      <div className={css.side}>
        <PhotoPicture src={photo.picture} alt="Dein Foto" />
        {belowPhoto}
      </div>
      <div className={css.side}>
        <div ref={cardRef}>
          <CardPicture
            game={card?.game ?? ''}
            product={card?.product}
            image={card?.image ?? null}
            name={name}
            width={wide ? 480 : 168}
            eager
          />
        </div>
        {belowCard}
      </div>
    </div>
  );
};

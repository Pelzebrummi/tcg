import { useRef } from 'react';
import type { VariantInfo } from '#shared/card.ts';
import type { ProductType } from '#shared/products.ts';
import { useSheet } from '../../app/router.ts';
import { CardPicture } from '../../ui/CardPicture.tsx';
import { cx } from '../../ui/cx.ts';
import css from './HeroPicture.module.css';
import { LargePicture } from './LargePicture.tsx';

export interface HeroPictureProps {
  game: string;
  product: ProductType | null;
  name: string;
  image: string | null;
  foil?: VariantInfo['foil'];
  /** The owner's photo, shown instead of the catalogue picture. */
  photo?: string | null;
}

/** The picture a page is about. A tap shows it as large as the screen allows. */
export const HeroPicture = ({ game, product, name, image, foil, photo }: HeroPictureProps) => {
  const sheet = useSheet('picture');
  const frame = useRef<HTMLButtonElement>(null);
  const source = photo && `/api/photos/${encodeURIComponent(photo)}`;
  if (!source && !image) {
    return (
      <div className={cx(css.frame, css.empty)}>
        <CardPicture game={game} product={product} image={null} name={name} width={376} />
      </div>
    );
  }
  return (
    <>
      <button
        ref={frame}
        type="button"
        className={css.frame}
        aria-label={source ? `Dein Foto von ${name} vergrößern` : `Bild von ${name} vergrößern`}
        onClick={() => sheet.open(undefined)}
      >
        {source ? (
          <img className={css.photo} src={source} alt="" draggable={false} />
        ) : (
          <CardPicture game={game} product={product} image={image} name={name} width={376} foil={foil} eager />
        )}
      </button>
      <LargePicture sheet={sheet} name={name} origin={frame}>
        {source ? (
          <img className={css.wholePhoto} src={source} alt="" draggable={false} />
        ) : (
          <div className={css.whole}>
            <CardPicture game={game} product={product} image={image} name={name} width={960} foil={foil} eager />
          </div>
        )}
      </LargePicture>
    </>
  );
};

import { type PointerEvent, useState } from 'react';
import css from './CardPicture.module.css';
import { cx } from './cx.ts';

/** Address of a card picture on the own server. */
export const pictureUrl = (game: string, image: string, width: 240 | 480 | 960): string =>
  `/api/img/${game}/${width}/${encodeURIComponent(image)}`;

export interface CardPictureProps {
  game: string;
  /** CardFacts.image or VariantInfo.image. */
  image: string | null;
  /** Shown on a blank card while there is no picture. */
  name: string;
  /** Width on screen in CSS pixels, to load a picture of the right size. Lists use about 46, details 300. */
  width: number;
  /** Lets the foil of the card shine under the finger. For large pictures only. */
  foil?: { effect: string; mask: string | null } | null;
  /** Loads at once instead of when it scrolls into view. */
  eager?: boolean;
}

/** The front of a card in its real proportions, 63 by 88 millimetres. */
export const CardPicture = ({ game, image, name, width, foil, eager }: CardPictureProps) => {
  const [failed, setFailed] = useState<string | null>(null);
  const isShown = image !== null && failed !== image;
  return (
    <span className={css.card} style={{ width }}>
      {isShown ? (
        <img
          src={pictureUrl(game, image, width > 240 ? 480 : 240)}
          srcSet={`${pictureUrl(game, image, 240)} 240w, ${pictureUrl(game, image, 480)} 480w, ${pictureUrl(game, image, 960)} 960w`}
          sizes={`${width}px`}
          alt=""
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          draggable={false}
          onError={() => setFailed(image)}
        />
      ) : (
        <span className={css.blank}>{width >= 90 && <span>{name}</span>}</span>
      )}
      {isShown && foil && <Foil game={game} mask={foil.mask} />}
    </span>
  );
};

/** Light that moves over the foil parts of a card. The mask of the card tells where foil is. */
const Foil = ({ game, mask }: { game: string; mask: string | null }) => {
  const follow = ({ currentTarget: light, clientX, clientY }: PointerEvent<HTMLSpanElement>) => {
    const box = light.getBoundingClientRect();
    light.style.setProperty('--x', String((clientX - box.left) / box.width));
    light.style.setProperty('--y', String((clientY - box.top) / box.height));
    light.toggleAttribute('data-lit', true);
  };
  const image = mask ? `url("${pictureUrl(game, mask, 480)}")` : undefined;
  return (
    <span
      className={cx(css.foil, !mask && css.sheen)}
      style={{ maskImage: image }}
      onPointerMove={follow}
      onPointerDown={follow}
      onPointerLeave={({ currentTarget }) => currentTarget.removeAttribute('data-lit')}
      aria-hidden
    />
  );
};

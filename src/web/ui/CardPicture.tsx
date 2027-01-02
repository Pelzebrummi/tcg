import { type PointerEvent, type SyntheticEvent, useState, useSyncExternalStore } from 'react';
import type { ProductType } from '#shared/products.ts';
import { createStore } from '../app/store.ts';
import css from './CardPicture.module.css';
import { cx } from './cx.ts';
import { useImage } from './useImage.ts';

/** Address of a card picture on the own server. */
export const pictureUrl = (game: string, image: string, width: 240 | 480 | 960): string =>
  `/api/img/${game}/${width}/${encodeURIComponent(image)}`;

export interface CardPictureProps {
  game: string;
  /** Kind of a product. Its picture has any format and is shown whole, in the frame of a card. */
  product?: ProductType | null;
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

/** Under which address each picture was loaded last. From there it comes at once, without a connection, too. */
const loaded = new Map<string, string>();
/** Pictures that are wider than high. The next place for one of them has the right shape before it is there. */
const landscapes = createStore<ReadonlySet<string>>(new Set());

/**
 * The front of a card in its real proportions, 63 by 88 millimetres. A card in landscape format carries data-landscape.
 * In lists it lies in the middle of a place as high as the others, a large one is as wide as what is around it. A
 * product carries data-product.
 */
export const CardPicture = ({ game, product, image, name, width, foil, eager }: CardPictureProps) => {
  const isLarge = width > 240;
  const key = `${game}/${image}`;
  const isLandscape = useSyncExternalStore(landscapes.subscribe, () => landscapes.get().has(key)) && !product;
  const [isShown, onError, hasFailed] = useImage(image);
  // The small one from the lists lies below a large one until that has arrived, and for good when it never does.
  const [hasSmall, onSmallError, hasSmallFailed] = useImage(isLarge ? image : null);
  const [arrived, setArrived] = useState<string | null>(null);
  const isBlank = (!isShown || hasFailed) && (!hasSmall || hasSmallFailed);

  const onLoad = ({ currentTarget: picture }: SyntheticEvent<HTMLImageElement>) => {
    loaded.set(key, picture.currentSrc);
    if (picture.naturalWidth > picture.naturalHeight && !isLandscape && !product)
      landscapes.set(new Set(landscapes.get()).add(key));
  };
  const onLargeLoad = (event: SyntheticEvent<HTMLImageElement>) => {
    onLoad(event);
    // Only a decoded picture is painted at once, so that nothing flickers when the small one goes.
    event.currentTarget.decode().then(
      () => setArrived(image),
      () => {},
    );
  };

  return (
    <span
      className={cx(css.place, isLandscape && !isLarge && css.upright)}
      style={{ width: isLandscape && isLarge ? '100%' : width }}
    >
      <span className={css.card} data-landscape={isLandscape || undefined} data-product={product ? '' : undefined}>
        {isBlank && <span className={css.blank}>{width >= 90 && <span>{name}</span>}</span>}
        {image !== null && hasSmall && arrived !== image && (
          <img
            key={image}
            src={loaded.get(key) ?? pictureUrl(game, image, 240)}
            alt=""
            decoding="async"
            draggable={false}
            onLoad={onLoad}
            onError={onSmallError}
          />
        )}
        {image !== null && isShown && (
          <img
            // Browsers go on painting the picture before, until the new one is there.
            className={isLarge && arrived !== null && arrived !== image ? css.before : undefined}
            src={pictureUrl(game, image, isLarge ? 480 : 240)}
            srcSet={`${pictureUrl(game, image, 240)} 240w, ${pictureUrl(game, image, 480)} 480w, ${pictureUrl(game, image, 960)} 960w`}
            sizes={`${width}px`}
            alt=""
            loading={eager ? 'eager' : 'lazy'}
            decoding="async"
            draggable={false}
            onLoad={isLarge ? onLargeLoad : onLoad}
            onError={onError}
          />
        )}
        {isShown && foil && <Foil game={game} mask={foil.mask} />}
      </span>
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

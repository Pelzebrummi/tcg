import { useRef } from 'react';
import type { ScanCandidate } from '#shared/api.ts';
import { cardName, setName } from '#shared/names.ts';
import { useAction } from '../../app/action.ts';
import { useSettings } from '../../app/queries.ts';
import { Button } from '../../ui/Button.tsx';
import { CardPicture } from '../../ui/CardPicture.tsx';
import { LangBadge } from '../../ui/LangBadge.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { WorthOf } from '../collection/Worth.tsx';
import { ownedNote } from '../entry/CardHead.tsx';
import { draftOf, variantTitle } from '../entry/draft.ts';
import { CALM_MS, confirmPhoto } from './confirm.ts';
import { PhotoPicture } from './PhotoPicture.tsx';
import css from './WaitingList.module.css';
import type { WaitingPhoto } from './waiting.ts';
import { textOf, titleOf } from './words.ts';

/** The card as it comes into the collection without further questions. */
const useUsual = () => {
  const settings = useSettings();
  return ({ print, variantKey }: ScanCandidate, lang: string | null) =>
    draftOf(print, settings, { ...(variantKey && { variantKey }), ...(lang && { lang }) });
};

interface PhotoRowProps {
  photo: WaitingPhoto;
  onOpen: () => void;
  onAccept: (best: ScanCandidate, picture: HTMLElement | null) => void;
}

const PhotoRow = ({ photo, onOpen, onAccept }: PhotoRowProps) => {
  const usual = useUsual();
  const picture = useRef<HTMLDivElement>(null);
  const best = photo.stage === 'sure' ? photo.candidates[0]! : null;
  const draft = best && usual(best, photo.lang);
  const variant = best?.print.variants.find(({ key }) => key === draft!.variantKey);
  return (
    <li className={css.row}>
      <div className={css.pictures}>
        <PhotoPicture src={photo.picture} />
        <div ref={picture}>
          <CardPicture
            game={best?.print.game ?? ''}
            product={best?.print.product}
            image={variant?.image ?? best?.print.image ?? null}
            name={titleOf(photo)}
            width={56}
          />
        </div>
      </div>
      <div className={css.text}>
        <button type="button" className={css.open} onClick={onOpen}>
          {titleOf(photo)}
        </button>
        {best ? (
          <p>
            <LangBadge game={best.print.game} lang={draft!.lang} />{' '}
            {[best.print.number, setName(best.print.set), best.print.variants.length > 1 && variantTitle(variant!)]
              .filter(Boolean)
              .join(', ')}
          </p>
        ) : (
          <p>{textOf(photo)}</p>
        )}
        {best && best.print.owned > 0 && <p className={css.owned}>{ownedNote(best.print.owned, best.print)}</p>}
      </div>
      {best && (
        <div className={css.quick}>
          <WorthOf price={variant!.price} />
          <Button aria-label={`${cardName(best.print)} übernehmen`} onClick={() => onAccept(best, picture.current)}>
            Übernehmen
          </Button>
        </div>
      )}
    </li>
  );
};

export interface WaitingListProps {
  photos: readonly WaitingPhoto[];
  onOpen: (id: string) => void;
}

/** All photos that are not confirmed yet. A clear match can be taken over as it is. */
export const WaitingList = ({ photos, onOpen }: WaitingListProps) => {
  const usual = useUsual();
  const [, run] = useAction();
  const acceptedAt = useRef(Number.NEGATIVE_INFINITY);
  const accept = ({ id, lang }: WaitingPhoto, best: ScanCandidate, picture: HTMLElement | null) => {
    // The rows below have moved up, so another card is under the finger.
    if (performance.now() - acceptedAt.current < CALM_MS) return;
    void run(async () => {
      await confirmPhoto(id, { ...usual(best, lang), printKey: best.print.key }, picture);
      acceptedAt.current = performance.now();
    });
  };
  return (
    <Paper>
      <ul>
        {photos.map((photo) => (
          <PhotoRow
            key={photo.id}
            photo={photo}
            onOpen={() => onOpen(photo.id)}
            onAccept={(best, picture) => accept(photo, best, picture)}
          />
        ))}
      </ul>
    </Paper>
  );
};

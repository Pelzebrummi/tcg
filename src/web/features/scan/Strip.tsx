import { CheckIcon } from '@phosphor-icons/react/Check';
import { CloudSlashIcon } from '@phosphor-icons/react/CloudSlash';
import { QuestionIcon } from '@phosphor-icons/react/Question';
import { WarningIcon } from '@phosphor-icons/react/Warning';
import { type ReactNode, type Ref, useLayoutEffect, useRef } from 'react';
import { cx } from '../../ui/cx.ts';
import { PhotoPicture } from './PhotoPicture.tsx';
import css from './Strip.module.css';
import type { Stage, WaitingPhoto } from './waiting.ts';
import { titleOf } from './words.ts';

const MARKS: Record<Stage, ReactNode> = {
  sending: null,
  working: null,
  unsent: <CloudSlashIcon size={13} weight="fill" />,
  refused: <WarningIcon size={13} weight="fill" />,
  sure: <CheckIcon size={12} weight="bold" />,
  unsure: <QuestionIcon size={13} weight="bold" />,
  none: <QuestionIcon size={13} weight="bold" />,
  failed: <WarningIcon size={13} weight="fill" />,
};

export interface StripProps {
  photos: readonly WaitingPhoto[];
  onOpen: (id: string) => void;
  ref: Ref<HTMLUListElement>;
}

/** Small pictures of the waiting photos, the newest at the right end. */
export const Strip = ({ photos, onOpen, ref }: StripProps) => {
  const end = useRef<HTMLLIElement>(null);
  const newest = photos.at(-1)?.id;
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a new photo leads back to the end
  useLayoutEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest', inline: 'end' });
  }, [newest]);
  return (
    <ul ref={ref} className={css.strip}>
      {photos.map((photo) => (
        <li key={photo.id} ref={photo.id === newest ? end : undefined}>
          <button type="button" aria-label={titleOf(photo)} onClick={() => onOpen(photo.id)}>
            <PhotoPicture src={photo.picture} />
            <span className={cx(css.mark, photo.stage === 'sure' && css.sure, !MARKS[photo.stage] && css.busy)}>
              {MARKS[photo.stage]}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
};

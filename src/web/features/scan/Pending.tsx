import { useAction } from '../../app/action.ts';
import { Button } from '../../ui/Button.tsx';
import { SheetFooter } from '../../ui/Sheet.tsx';
import { Compare, type CompareProps } from './Compare.tsx';
import { recogniseAgain } from './confirm.ts';
import css from './Pending.module.css';
import { isOnServer } from './waiting.ts';
import { textOf, titleOf } from './words.ts';

export interface PendingProps extends Pick<CompareProps, 'photo' | 'belowPhoto'> {
  onSearch: () => void;
}

/** A photo without a result, because it is still being looked at or because that did not work. */
export const Pending = ({ photo, belowPhoto, onSearch }: PendingProps) => {
  const [isRunning, run] = useAction();
  const text = textOf(photo);
  return (
    <div className={css.pending}>
      <Compare
        photo={photo}
        card={null}
        name={titleOf(photo)}
        belowPhoto={belowPhoto}
        belowCard={
          <Button kind="plain" disabled={!isOnServer(photo)} onClick={onSearch}>
            Karte suchen
          </Button>
        }
      />
      <p className={css.text} role="status">
        {text ?? <span className="visually-hidden">{titleOf(photo)}</span>}
      </p>
      {photo.stage === 'failed' && (
        <SheetFooter>
          <Button kind="primary" wide busy={isRunning} onClick={() => run(() => recogniseAgain(photo.id))}>
            Noch einmal versuchen
          </Button>
        </SheetFooter>
      )}
    </div>
  );
};

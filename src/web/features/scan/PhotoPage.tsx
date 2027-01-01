import { type ReactNode, useEffect, useRef } from 'react';
import { useAction } from '../../app/action.ts';
import { Button } from '../../ui/Button.tsx';
import { cx } from '../../ui/cx.ts';
import { type SheetControl, SheetFooter } from '../../ui/Sheet.tsx';
import type { AddRequest } from '../entry/draft.ts';
import { Candidates } from './Candidates.tsx';
import { ConfirmForm } from './ConfirmForm.tsx';
import { recogniseAgain } from './confirm.ts';
import { ManualPage } from './ManualPage.tsx';
import { Pending } from './Pending.tsx';
import { PhotoHead } from './PhotoHead.tsx';
import css from './PhotoPage.module.css';
import { SearchPage } from './SearchPage.tsx';
import type { ScanPage } from './sheet.ts';
import type { WaitingPhoto } from './waiting.ts';

export interface PhotoPageProps {
  sheet: SheetControl<ScanPage>;
  page: ScanPage;
  photo: WaitingPhoto;
  /** The button that discards the photo. */
  discard: ReactNode;
}

/** One page of the sheet about one photo. The first page depends on how sure the recognition is. */
export const PhotoPage = ({ sheet, page: { page, card, isNext = false }, photo, discard }: PhotoPageProps) => {
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (isNext) top.current!.scrollIntoView();
    // What had the focus went with the page before. The keyboard must not end up behind the sheet.
    if (document.activeElement === document.body) top.current!.focus({ preventScroll: true });
  }, [isNext]);

  const { id, stage, lang, candidates } = photo;
  const [isAsking, run] = useAction();
  const open = (next: Pick<ScanPage, 'page' | 'card'>) => sheet.open({ id, ...next });
  const pick = (request: AddRequest) => open({ card: request });
  const search = () => open({ page: 'search' });

  const confirm = (request: AddRequest, onWrong?: () => void) => {
    const known = candidates.find(({ print }) => print.key === request.printKey)?.print;
    return (
      <ConfirmForm photo={photo} request={request} known={known} isNext={isNext} discard={discard} onWrong={onWrong} />
    );
  };
  /** The photo with what to do now, and the cards or fields for it below or, on the desktop, beside it. */
  const beside = (text: string, content: ReactNode, action?: ReactNode) => (
    <div className={css.beside}>
      <PhotoHead photo={photo} text={text}>
        {action}
        {discard}
      </PhotoHead>
      <div className={css.content}>{content}</div>
    </div>
  );
  const choose = (from: typeof candidates, text: string) => (
    <>
      {beside(text, <Candidates candidates={from} lang={lang} onPick={pick} />)}
      <SheetFooter>
        <Button wide onClick={search}>
          Andere Karte suchen
        </Button>
      </SheetFooter>
    </>
  );
  const find = (text: string, action?: ReactNode) =>
    beside(text, <SearchPage id={id} onPick={pick} onManual={() => open({ page: 'manual' })} />, action);

  const content = () => {
    if (card) return confirm(card);
    if (page === 'manual')
      return beside('Trage ein, was auf der Karte steht. Nur der Name ist nötig.', <ManualPage id={id} />);
    if (page === 'search') return find('Suche die Karte nach Name, Set oder Nummer.');
    const [best, ...others] = candidates;
    if (page === 'candidates') return choose(others, 'Diese Karten sehen ähnlich aus. Ist die richtige dabei?');
    if (stage === 'unsure') return choose(candidates, 'Das ist nicht eindeutig. Wähle die richtige Karte.');
    if (stage === 'none') {
      // The catalogue or the picture of a new card may have arrived since.
      const again = (
        <Button kind="plain" busy={isAsking} onClick={() => run(() => recogniseAgain(id))}>
          Erneut versuchen
        </Button>
      );
      return find(
        'Im Katalog gibt es keine Karte, die so aussieht. Suche sie nach Name, Set oder Nummer. Ist sie schlecht zu sehen, verwirf das Foto und mach ein neues.',
        again,
      );
    }
    if (stage !== 'sure') return <Pending photo={photo} belowPhoto={discard} onSearch={search} />;
    const { print, variantKey } = best!;
    return confirm(
      { printKey: print.key, variantKey, lang },
      others.length > 0 ? () => open({ page: 'candidates' }) : search,
    );
  };
  return (
    <div ref={top} className={cx(css.page, isNext && css.next)} tabIndex={-1}>
      {content()}
    </div>
  );
};

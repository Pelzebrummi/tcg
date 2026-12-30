import { PencilSimpleIcon } from '@phosphor-icons/react/PencilSimple';
import { TrashIcon } from '@phosphor-icons/react/Trash';
import { XIcon } from '@phosphor-icons/react/X';
import type { CollectionRow } from '#shared/card.ts';
import { cardsText } from '#shared/counts.ts';
import { totalsOf } from '#shared/report/totals.ts';
import { useWide } from '../../app/screen.ts';
import { Button, IconButton } from '../../ui/Button.tsx';
import { Amount } from '../../ui/Price.tsx';
import css from './SelectionBar.module.css';

export interface SelectionBarProps {
  /** The chosen entries, also those a filter hides at the moment. */
  rows: readonly CollectionRow[];
  /** Whether nothing is left to choose. */
  isAll: boolean;
  onAll: (all: boolean) => void;
  onEdit: () => void;
  onRemove: () => void;
  onEnd: () => void;
}

/** Sets --selection, by which messages and the last cards keep clear of the bar. Its words break differently everywhere. */
const measure = (bar: HTMLElement) => {
  const root = document.documentElement;
  const observer = new ResizeObserver(() => {
    root.style.setProperty('--selection', `${Math.ceil(bar.getBoundingClientRect().height)}px`);
  });
  observer.observe(bar);
  return () => {
    observer.disconnect();
    root.style.removeProperty('--selection');
  };
};

/** What to do with the chosen cards, within reach of the thumb. */
export const SelectionBar = ({ rows, isAll, onAll, onEdit, onRemove, onEnd }: SelectionBarProps) => {
  const wide = useWide();
  const { pieces, value } = totalsOf(rows);
  return (
    <section ref={measure} className={css.bar} aria-label="Auswahl">
      <div className={css.chosen}>
        <p className={css.text} aria-live="polite">
          {rows.length === 0 ? (
            'Nichts ausgewählt'
          ) : (
            <>
              {cardsText(pieces)} <Amount cents={value} />
            </>
          )}
        </p>
        <Button kind="plain" onClick={() => onAll(!isAll)}>
          {isAll ? 'Keine auswählen' : 'Alle auswählen'}
        </Button>
      </div>
      <div className={css.actions}>
        <Button icon={<PencilSimpleIcon size={18} aria-hidden />} disabled={rows.length === 0} onClick={onEdit}>
          Bearbeiten
        </Button>
        <Button
          kind="danger"
          icon={<TrashIcon size={18} aria-hidden />}
          disabled={rows.length === 0}
          onClick={onRemove}
        >
          Löschen
        </Button>
      </div>
      {wide && <IconButton label="Auswahl beenden" icon={<XIcon size={16} weight="bold" />} onClick={onEnd} />}
    </section>
  );
};

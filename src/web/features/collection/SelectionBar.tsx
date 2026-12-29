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

/** What to do with the chosen cards, within reach of the thumb. */
export const SelectionBar = ({ rows, isAll, onAll, onEdit, onRemove, onEnd }: SelectionBarProps) => {
  const wide = useWide();
  const { pieces, value } = totalsOf(rows);
  return (
    <section className={css.bar} aria-label="Auswahl">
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

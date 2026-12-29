import { ListIcon } from '@phosphor-icons/react/List';
import { XIcon } from '@phosphor-icons/react/X';
import { type KeyboardEvent, type PointerEvent, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { FieldId } from '#shared/report/config.ts';
import { IconButton } from '../../ui/Button.tsx';
import { cx } from '../../ui/cx.ts';
import css from './OrderedFields.module.css';

export interface OrderedFieldsProps {
  fields: readonly { id: FieldId; label: string }[];
  /** Writes the position in front. For levels, where the first one contains all others. */
  numbered?: boolean;
  /** How many have to stay. */
  least: number;
  onChange: (ids: FieldId[]) => void;
}

interface Drag {
  from: number;
  /** Pixels between the row and its old place. */
  by: number;
  height: number;
  /** The finger is gone and the row slides into its new place. */
  isLetGo: boolean;
}

const SETTLE = 160;

const moved = (ids: readonly FieldId[], from: number, to: number): FieldId[] => {
  const next = ids.toSpliced(from, 1);
  next.splice(to, 0, ids[from]!);
  return next;
};

/** Chosen fields in an order the person decides: drag the handle at the end, or use the arrow keys on it. */
export const OrderedFields = ({ fields, numbered, least, onChange }: OrderedFieldsProps) => {
  const ids = fields.map(({ id }) => id);
  const start = useRef(0);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [said, setSaid] = useState('');
  const to = drag ? drag.from + Math.round(drag.by / drag.height) : 0;

  const move = (from: number, next: number) => {
    if (next === from || next < 0 || next >= ids.length) return;
    setSaid(`${fields[from]!.label}: Platz ${next + 1} von ${ids.length}`);
    onChange(moved(ids, from, next));
  };
  const take = (event: PointerEvent<HTMLButtonElement>, from: number) => {
    if (event.button !== 0 || drag) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    start.current = event.clientY;
    setDrag({ from, by: 0, height: event.currentTarget.closest('li')!.offsetHeight || 1, isLetGo: false });
  };
  const follow = (event: PointerEvent) => {
    if (!drag || drag.isLetGo) return;
    const highest = -drag.from * drag.height;
    const lowest = (ids.length - 1 - drag.from) * drag.height;
    setDrag({ ...drag, by: Math.min(lowest, Math.max(highest, event.clientY - start.current)) });
  };
  const letGo = () => {
    if (!drag || drag.isLetGo) return;
    setDrag({ ...drag, by: (to - drag.from) * drag.height, isLetGo: true });
    setTimeout(() => {
      // Both at once: the rows get their new order in the same picture in which they lose their shift.
      flushSync(() => {
        setDrag(null);
        move(drag.from, to);
      });
    }, SETTLE);
  };
  const press = (event: KeyboardEvent, from: number) => {
    const by = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (!by) return;
    event.preventDefault();
    move(from, from + by);
  };
  const shift = (at: number): number => {
    if (!drag) return 0;
    if (at === drag.from) return drag.by;
    if (at > drag.from && at <= to) return -drag.height;
    return at < drag.from && at >= to ? drag.height : 0;
  };

  /** Where a row would end up if the finger let go now. */
  const placeOf = (at: number): number => (at === drag?.from ? to : at + Math.sign(shift(at)));

  return (
    <>
      <ol className={cx(css.fields, drag && css.moving)}>
        {fields.map(({ id, label }, at) => (
          <li
            key={id}
            className={cx(css.field, at === drag?.from && css.taken, drag?.isLetGo && css.settling)}
            style={drag ? { transform: `translateY(${shift(at)}px)` } : undefined}
          >
            <IconButton
              label={`${label} entfernen`}
              icon={<XIcon size={15} weight="bold" />}
              disabled={ids.length <= least}
              onClick={() => onChange(ids.filter((other) => other !== id))}
            />
            {numbered && <span className={css.position}>{placeOf(at) + 1}</span>}
            <span className={css.label}>{label}</span>
            <button
              type="button"
              className={css.handle}
              aria-label={`${label} verschieben, Platz ${at + 1} von ${ids.length}`}
              title="Ziehen oder Pfeiltasten"
              // Otherwise the sheet itself would follow the finger.
              data-base-ui-swipe-ignore=""
              onPointerDown={(event) => take(event, at)}
              onPointerMove={follow}
              onPointerUp={letGo}
              onPointerCancel={letGo}
              onKeyDown={(event) => press(event, at)}
            >
              <ListIcon size={20} weight="bold" aria-hidden />
            </button>
          </li>
        ))}
      </ol>
      <p className="visually-hidden" role="status">
        {said}
      </p>
    </>
  );
};

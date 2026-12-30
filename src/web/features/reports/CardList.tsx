import type { CollectionRow } from '#shared/card.ts';
import { formatMoney } from '#shared/money.ts';
import { setName } from '#shared/names.ts';
import type { FieldId } from '#shared/report/config.ts';
import { isList, type ReportField } from '#shared/report/field.ts';
import type { ReportResult } from '#shared/report/run.ts';
import { CardRow } from '../../ui/CardRow.tsx';
import { Amount } from '../../ui/Price.tsx';
import { doubtOf } from '../collection/Worth.tsx';
import css from './CardList.module.css';
import { Cell } from './Figure.tsx';
import { useWindowRows } from './windowRows.ts';

/** Every row on the phone starts with these, so they are not repeated among the details. */
export const ALWAYS_SHOWN: readonly FieldId[] = ['name', 'set', 'number', 'lang'];
const AT_THE_END: readonly FieldId[] = ['quantity', 'price', 'value'];

/** What the cards of a row are worth, and how many there are. */
const Worth = ({ row, columns }: { row: CollectionRow; columns: readonly ReportField[] }) => {
  const shows = (id: FieldId) => columns.some((field) => field.id === id);
  const each = row.price.value;
  const amount = shows('value') ? each && each * row.quantity : shows('price') ? each : undefined;
  const times = shows('value') && shows('price') && each !== null ? ` × ${formatMoney(each)}` : ' Stück';
  const doubt = amount !== undefined && doubtOf(row);
  return (
    <span className={css.worth}>
      {amount !== undefined && <Amount cents={amount} />}
      {row.quantity > 1 && <small>{`${row.quantity}${times}`}</small>}
      {doubt && <small>{doubt}</small>}
    </span>
  );
};

const Details = ({ row, fields }: { row: CollectionRow; fields: readonly ReportField[] }) => {
  const known = fields.filter((field) => field.raw(row) !== '');
  // "Near Mint" says by itself what it is, "12.03.2026" does not.
  const isClear = (field: ReportField) => isList(field) && field.kind !== 'flag';
  const words = known.filter(isClear);
  const labelled = known.filter((field) => !isClear(field));
  return (
    <>
      {setName(row.set)}
      {words.length > 0 && <span className={css.line}>{words.map((field) => field.show(row)).join(', ')}</span>}
      {labelled.map((field) => (
        <span key={field.id} className={css.line}>
          {field.label} <Cell field={field} row={row} />
        </span>
      ))}
    </>
  );
};

/** The cards of a report on the phone. The chosen columns become lines below the name. */
export const CardList = ({ result: { rows, columns } }: { result: ReportResult }) => {
  const details = columns.filter(({ id }) => !ALWAYS_SHOWN.includes(id) && !AT_THE_END.includes(id));
  const { box, visible, style } = useWindowRows<HTMLUListElement>({
    name: 'cards',
    count: rows.length,
    size: 84,
    keyOf: (index) => rows[index]!.id,
  });
  return (
    <ul ref={box} style={style}>
      {visible.map((index) => {
        const row = rows[index]!;
        return (
          <CardRow
            key={row.id}
            card={row}
            detail={<Details row={row} fields={details} />}
            value={<Worth row={row} columns={columns} />}
            to={`/sammlung/${row.id}`}
          />
        );
      })}
    </ul>
  );
};

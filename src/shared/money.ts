/** Money is always an integer number of euro cents. `null` means "no value known", never 0. */
export type Cents = number;

const euro = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const plain = new Intl.NumberFormat('de-DE', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  useGrouping: false,
});
const signed = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', signDisplay: 'exceptZero' });

/** 123450 becomes "1.234,50 €". */
export const formatMoney = (cents: Cents): string => euro.format(cents / 100);

/** Like formatMoney, with a leading plus or minus. */
export const formatChange = (cents: Cents): string => signed.format(cents / 100);

/** 123450 becomes "1234,50", the form for tables and input fields. */
export const formatPlain = (cents: Cents): string => plain.format(cents / 100);

/**
 * Reads what a person types: "1.234,50", "1234,5", "12.50", "12 €".
 * A single dot followed by exactly three digits is a thousands separator, as usual in German.
 */
export const parseMoney = (text: string): Cents | null => {
  const t = text.replace(/[\s\u00a0€]/g, '');
  if (!/^\d[\d.,]*$/.test(t)) return null;
  const comma = t.lastIndexOf(',');
  const dot = t.lastIndexOf('.');
  let decimal = Math.max(comma, dot);
  const mark = t[decimal];
  if (decimal >= 0) {
    const repeated = t.indexOf(mark!) !== decimal;
    const onlyMark = comma < 0 || dot < 0;
    if (repeated || (onlyMark && mark === '.' && t.length - decimal === 4)) decimal = -1;
  }
  const grouped = decimal < 0 ? t : t.slice(0, decimal);
  const part = decimal < 0 ? '' : t.slice(decimal + 1);
  // "1,2,3" is no amount.
  if (!/^(\d+|\d{1,3}([.,])\d{3}(\2\d{3})*)$/.test(grouped)) return null;
  const whole = grouped.replace(/[.,]/g, '');
  if (part.length > 2 || whole.length > 9) return null;
  return Number(whole) * 100 + Number(part.padEnd(2, '0'));
};

/** 19.99 becomes 1999; anything that is not a positive number becomes null. Price files write 0 for "no value". */
export const centsOf = (amount: unknown): Cents | null => {
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) return null;
  return Math.max(1, Math.round(amount * 100));
};

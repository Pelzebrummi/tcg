import type { CollectionRow } from '#shared/card.ts';
import { formatDay } from '#shared/days.ts';
import { MARKS } from './marks.ts';
import { lineHeight, type Paper, STYLES } from './paper.ts';
import type { PdfTask } from './task.ts';

const SOURCES = { cardmarket: 'Cardmarket', tcgplayer: 'TCGplayer', own: 'eigene Preise' };

/** Day, price sources and the meaning of the signs. */
const footOf = (rows: readonly CollectionRow[], { day }: PdfTask): string => {
  const priced = rows.filter(({ price }) => price.value !== null);
  const sources = Object.entries(SOURCES)
    .filter(([origin]) => priced.some(({ price }) => price.origin === origin))
    .map(([, name]) => name);
  const signs = MARKS.filter((mark) => priced.some(({ price }) => mark.applies(price))).map(
    ({ sign, name }) => `${sign} ${name}`,
  );
  return [
    `Stand ${formatDay(day)}.`,
    ...(sources.length > 0 ? [`Preise: ${sources.join(', ')}.`] : []),
    ...(signs.length > 0 ? [`Zeichen: ${signs.join(', ')}.`] : []),
  ].join(' ');
};

/** Head and foot of all pages. The last thing to write, because only then the number of pages is known. */
export const writeMargins = (paper: Paper, rows: readonly CollectionRow[], task: PdfTask): void => {
  const { type, doc, left, right, height } = paper;
  const { small } = STYLES;
  const foot = footOf(rows, task);
  const [title, ...rest] = type.wrap(task.title, small, right - left - 10);
  for (let page = 1; page <= paper.page; page++) {
    doc.switchToPage(page - 1);
    if (page > 1) type.write(rest.length > 0 ? `${title} …` : title!, left, 32, small);
    const y = height - 30;
    const number = `Seite ${page} von ${paper.page}`;
    const lines = type.wrap(foot, small, right - left - type.width(number, small) - 12);
    for (const [i, line] of lines.entries()) type.write(line, left, y + i * lineHeight(small), small);
    paper.writeLeftOf(number, right, y, small);
  }
};

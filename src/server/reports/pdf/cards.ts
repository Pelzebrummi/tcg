import type { CollectionRow } from '#shared/card.ts';
import { formatCount, kindsText, piecesText } from '#shared/counts.ts';
import { formatMoney } from '#shared/money.ts';
import { totalFields } from '#shared/report/field.ts';
import type { Group, ReportResult } from '#shared/report/run.ts';
import type { Plan } from './columns.ts';
import type { Places } from './overview.ts';
import { ascent, COLORS, lineHeight, type Paper, writeHeading } from './paper.ts';
import { createTable } from './table.ts';
import type { Style } from './typesetter.ts';

/** Headings of the groups, one style per level. */
const NAMES: readonly Style[] = [
  { face: 'label', size: 14, color: COLORS.ink, looseDigits: true },
  { face: 'label', size: 11, color: COLORS.ink, looseDigits: true },
  { face: 'label', size: 9.5, color: COLORS.ink, looseDigits: true },
  { face: 'label', size: 8.5, color: COLORS.soft, looseDigits: true },
];

interface Heading {
  group: Group;
  depth: number;
}

/** The headings above the first card of the report. */
const firstHeadings = (groups: readonly Group[], depth = 0): Heading[] =>
  groups[0] ? [{ group: groups[0], depth }, ...firstHeadings(groups[0].children, depth + 1)] : [];

/** Every card with the chosen columns, below the headings of its groups. Returns where the groups begin. */
export const writeCards = (paper: Paper, { rows, groups, totals, columns }: ReportResult, plan: Plan): Places => {
  const { type, left, right, doc } = paper;
  const table = createTable(paper, plan);
  const places = new Map<Group, { page: number; name: string }>();
  /** Headings that wait for the first card below them, so that none stands alone at the foot of a page. */
  let waiting: Heading[] = [];
  /** The groups whose heading is printed and that go on. */
  let current: Heading[] = [];
  const bookmarks: PDFKit.PDFOutline[] = [];

  /** Number and value stand beside the name of a group. Any other sum needs a line below its cards. */
  const hasSums = groups.length > 0 && totalFields(columns).length > 0;

  const figuresOf = ({ totals: { value, withoutPrice, ...pieces } }: Group): string => {
    if (value === null) return `${piecesText(pieces)}, kein Preis`;
    const missing = withoutPrice > 0 ? `, davon ${formatCount(withoutPrice)} ohne Preis` : '';
    return `${piecesText(pieces)}${missing}, ${formatMoney(value)}`;
  };
  const figureStyle = (depth: number): Style => ({ ...NAMES[depth]!, size: Math.min(NAMES[depth]!.size, 11) });
  const nameLines = ({ group, depth }: Heading): string[] => {
    const figures = type.width(figuresOf(group), figureStyle(depth));
    return type.wrap(group.label, NAMES[depth]!, right - left - figures - 12, group.rows[0]!.lang);
  };
  const heightOf = (heading: Heading): number => {
    const style = NAMES[heading.depth]!;
    return nameLines(heading).length * lineHeight(style) + style.size * 0.8;
  };
  const heightWith = (headings: readonly Heading[], height: number): number =>
    headings.reduce((sum, heading) => sum + heightOf(heading), height);

  const writeGroupName = (heading: Heading) => {
    const { group, depth } = heading;
    const style = NAMES[depth]!;
    paper.y += style.size * 0.65;
    const place = { page: paper.page, name: `gruppe-${places.size + 1}` };
    places.set(group, place);
    doc.addNamedDestination(place.name, 'XYZ', 0, paper.y, null);
    // pdfkit counts from the right edge, and its types do not know the place on the page.
    const target = { left: doc.page.width, top: paper.y, expanded: depth === 0 };
    bookmarks[depth] = (bookmarks[depth - 1] ?? doc.outline).addItem(group.label, target);
    paper.writeLeftOf(figuresOf(group), right, paper.y + ascent(style), figureStyle(depth));
    for (const text of nameLines(heading)) {
      type.write(text, left, paper.y + ascent(style), style, group.rows[0]!.lang);
      paper.y += lineHeight(style);
    }
    paper.y += style.size * 0.15;
    paper.line(paper.y, COLORS.edge, 0.5);
    current.push(heading);
  };

  const writeRow = (row: CollectionRow) => {
    const { needed, write } = table.prepare(row);
    paper.reserve(heightWith(waiting, needed));
    waiting.forEach(writeGroupName);
    waiting = [];
    write();
  };

  const writeGroup = (group: Group, depth: number) => {
    current = current.slice(0, depth);
    waiting.push({ group, depth });
    if (group.children.length === 0) group.rows.forEach(writeRow);
    for (const child of group.children) writeGroup(child, depth + 1);
    // One card, or one group inside, has just shown the same sums.
    const isNew = group.children.length !== 1 && group.rows.length > 1;
    if (hasSums && isNew) table.writeTotals(group.totals, `Summe ${group.label}`);
  };

  const writeHead = () => {
    if (current.length > 0) paper.flow(current.map(({ group }) => group.label).join(', '), NAMES[2]!);
    table.writeHead();
  };

  const first = heightWith(firstHeadings(groups), table.prepare(rows[0]!).needed);
  writeHeading(paper, kindsText(totals), 40 + first);
  writeHead();
  paper.repeat = writeHead;
  if (groups.length === 0) rows.forEach(writeRow);
  for (const group of groups) writeGroup(group, 0);
  current = [];
  table.writeTotals(totals, hasSums ? 'Gesamtsumme' : 'Summe');
  paper.repeat = null;
  return places;
};

import { formatCount, kindsText, unitWord } from '#shared/counts.ts';
import { formatMoney } from '#shared/money.ts';
import { type TotalField, totalFields } from '#shared/report/field.ts';
import type { Group, ReportResult } from '#shared/report/run.ts';
import { ascent, COLORS, lineHeight, type Paper, STYLES, writeHeading } from './paper.ts';
import type { Style } from './typesetter.ts';

const PAD = 2.2;
const INDENT = 11;
/** One per level of grouping. */
const NAMES: readonly Style[] = [
  { face: 'label', size: 10.5, color: COLORS.ink, looseDigits: true },
  { face: 'text', size: 8, color: COLORS.ink },
  { face: 'text', size: 7.5, color: COLORS.soft },
  { face: 'text', size: 7, color: COLORS.soft },
];
/** Right ends of the columns, measured from the right margin. The chosen sums stand between the cards and the value. */
const ENDS = { sums: 196, value: 122, share: 40, page: 0 };
/** Room for the number of cards. */
const PIECES = 55;
const GAP = 14;
/** Longer names go on in a second line when the figures need the room. */
const LONG_NAME = 150;
/** Length of a bar for the whole value. Narrow pages need the room for the names. */
const BAR = 90;

const everyGroup = (groups: readonly Group[], depth = 0): { group: Group; depth: number }[] =>
  groups.flatMap((group) => [{ group, depth }, ...everyGroup(group.children, depth + 1)]);

const figureStyle = (depth: number): Style => {
  const { face, size, color } = NAMES[depth]!;
  return { face: 'label', size: face === 'label' ? size : size * 1.06, color };
};

const sumText = ({ total, format }: TotalField, { totals }: Group): string => {
  const sum = total(totals);
  return sum === null ? '–' : format(sum);
};

interface Sum {
  field: TotalField;
  /** Distance of the right end from the right margin. */
  end: number;
}

/** The sums that leave room for the names. All of them stand below the cards of each group as well. */
const sumsFor = ({ type }: Paper, { groups, columns }: ReportResult, room: number): { sums: Sum[]; end: number } => {
  const all = everyGroup(groups);
  const sums: Sum[] = [];
  let end = ENDS.sums;
  let free = room;
  for (const field of totalFields(columns).reverse()) {
    const texts = all.map(({ group, depth }) => type.width(sumText(field, group), figureStyle(depth)));
    const width = GAP + Math.max(type.width(field.label, STYLES.small), ...texts);
    if (width > free) break;
    sums.unshift({ field, end });
    end += width;
    free -= width;
  }
  return { sums, end };
};

const percent = new Intl.NumberFormat('de-DE', {
  style: 'percent',
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const listed = new Intl.ListFormat('de-DE');

const shareText = (share: number | null): string => {
  if (share === null) return '–';
  return share > 0 && share < 0.0005 ? 'unter 0,1\u00a0%' : percent.format(share);
};

/** Page of the heading of a group, and the name under which links reach it. */
export type Places = ReadonlyMap<Group, { page: number; name: string }>;

/** All groups with their figures. The returned function adds the pages of the cards once they are known. */
export const writeOverview = (paper: Paper, report: ReportResult): ((places: Places) => void) => {
  const { type, left, right, doc } = paper;
  const { groups, levels, totals } = report;
  const longest = Math.max(
    ...everyGroup(groups).map(
      ({ group: { label, rows }, depth }) => depth * INDENT + type.width(label, NAMES[depth]!, rows[0]!.lang),
    ),
  );
  const room = right - left - ENDS.sums - PIECES - Math.min(longest, LONG_NAME);
  const { sums, end: piecesEnd } = sumsFor(paper, report, room);
  const bar = right > paper.height && room - (piecesEnd - ENDS.sums) > BAR + 10 ? BAR : 0;
  const namesEnd = right - piecesEnd - PIECES - bar;
  const entries: { group: Group; page: number; y: number; style: Style }[] = [];

  const heightOf = (group: Group, depth: number): number => {
    const style = NAMES[depth]!;
    const lines = type.wrap(group.label, style, namesEnd - left - depth * INDENT, group.rows[0]!.lang);
    return lines.length * lineHeight(style) + 2 * PAD;
  };
  /** Height up to and including the first group without groups of its own. */
  const heightWithFirst = (group: Group, depth: number): number =>
    heightOf(group, depth) + (group.children[0] ? heightWithFirst(group.children[0], depth + 1) : 0);

  const head = () => {
    const y = paper.y + ascent(STYLES.small);
    paper.writeLeftOf(unitWord(totals), right - piecesEnd, y, STYLES.small);
    for (const { field, end } of sums) paper.writeLeftOf(field.label, right - end, y, STYLES.small);
    paper.writeLeftOf('Wert', right - ENDS.value, y, STYLES.small);
    paper.writeLeftOf('Anteil am Gesamtwert', right - ENDS.share, y, STYLES.small);
    paper.writeLeftOf('Seite', right - ENDS.page, y, STYLES.small);
    paper.y += lineHeight(STYLES.small) + 2;
    paper.line(paper.y, COLORS.edge, 0.6);
  };

  const write = (group: Group, depth: number) => {
    paper.reserve(heightWithFirst(group, depth));
    const style = NAMES[depth]!;
    const { lang } = group.rows[0]!;
    const { pieces, value } = group.totals;
    const x = left + depth * INDENT;
    const y = paper.y + PAD + ascent(style);
    for (const [i, line] of type.wrap(group.label, style, namesEnd - x, lang).entries())
      type.write(line, x, y + i * lineHeight(style), style, lang);
    if (bar * (group.shareOfAll ?? 0) > 0.5)
      doc
        .rect(namesEnd + 10, y - 5.5, bar * group.shareOfAll!, 5)
        .fillOpacity(depth === 0 ? 1 : 0.55)
        .fill(COLORS.pen)
        .fillOpacity(1);
    const figure = figureStyle(depth);
    paper.writeLeftOf(formatCount(pieces), right - piecesEnd, y, figure);
    for (const { field, end } of sums) paper.writeLeftOf(sumText(field, group), right - end, y, figure);
    paper.writeLeftOf(value === null ? 'kein Preis' : formatMoney(value), right - ENDS.value, y, figure);
    paper.writeLeftOf(shareText(group.shareOfAll), right - ENDS.share, y, figure);
    entries.push({ group, page: paper.page, y, style: figure });
    paper.y += heightOf(group, depth);
    paper.line(paper.y, COLORS.ruling, 0.5);
    for (const child of group.children) write(child, depth + 1);
  };

  writeHeading(paper, `Nach ${listed.format(levels.map(({ label }) => label))}`, 80);
  head();
  paper.repeat = head;
  for (const group of groups) write(group, 0);
  paper.repeat = null;
  if (levels.some(({ kind }) => kind === 'options')) {
    paper.y += 4;
    paper.flow(
      `${kindsText(totals)} mit mehreren Angaben stehen in mehreren Gruppen. Im Gesamtwert zählen sie einmal.`,
      STYLES.small,
    );
  }

  return (places) => {
    for (const { group, page, y, style } of entries) {
      const place = places.get(group)!;
      doc.switchToPage(page - 1);
      paper.writeLeftOf(String(place.page), right - ENDS.page, y, style);
      doc.goTo(left, y - 9, right - left, 12, place.name);
    }
  };
};

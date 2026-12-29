import type { CardText, CardTextBlock } from '#shared/card.ts';
import { plainText } from '../lib/plain-text.ts';
import type { TcgProduct } from '../lib/tcgcsv.ts';
import { costOf, digits, listOf, sellable } from './card.ts';
import { meta } from './meta.ts';

/** Signs in square brackets that are no keywords. */
const SIGNS = ['SPEND', 'TAP'];

const titleCase = (text: string): string => text.toLowerCase().replace(/\b[a-z]/g, (letter) => letter.toUpperCase());

/** Splits the keywords off the start of a paragraph. "[CHROME 2] When ..." has the keyword Chrome. */
const splitKeywords = (paragraph: string): { keywords: string[]; text: string } => {
  const keywords: string[] = [];
  let text = paragraph;
  for (let m = /^\[([^\]]+)\][:\s]*/.exec(text); m; m = /^\[([^\]]+)\][:\s]*/.exec(text)) {
    const word = m[1]!.replace(/\s+\d+$/, '');
    if (SIGNS.includes(word.toUpperCase())) break;
    keywords.push(titleCase(word));
    text = text.slice(m[0].length);
  }
  return { keywords, text };
};

const paragraphs = ({ attributes }: TcgProduct): string[] =>
  plainText(attributes.get('Description') ?? '')
    // The names of two printed signs, as TCGplayer spells them out.
    .replace(/\[Spend Icon:\]:?/g, '[Spend]:')
    .replaceAll(' (Street Cred)', '')
    .split('\n')
    .filter(Boolean);

const FLAVOR = /^\[flavou?r text\]\s*/i;

export const keywordsOf = (product: TcgProduct): string[] => [
  ...new Set(
    paragraphs(product)
      .filter((paragraph) => !FLAVOR.test(paragraph))
      .flatMap((paragraph) => splitKeywords(paragraph).keywords),
  ),
];

const blocksOf = (product: TcgProduct): CardTextBlock[] => {
  const blocks: CardTextBlock[] = [];
  for (const paragraph of paragraphs(product)) {
    const last = blocks.at(-1);
    if (paragraph.startsWith('•') && last?.text) {
      last.text += `\n${paragraph}`;
    } else if (FLAVOR.test(paragraph)) {
      blocks.push({ kind: 'flavor', title: null, cost: null, value: null, text: paragraph.replace(FLAVOR, '') });
    } else {
      const { keywords, text } = splitKeywords(paragraph);
      blocks.push({
        kind: keywords.length > 0 ? 'ability' : 'text',
        title: keywords.join(', ') || null,
        cost: null,
        value: null,
        text: text || null,
      });
    }
  }
  return blocks;
};

/** The printed text. Rules stay in English, as on the card. */
export const cardText = (product: TcgProduct): CardText => {
  const { attributes } = product;
  const type = attributes.get('CardType');
  const color = attributes.get('Color');
  const colors = meta.facets.find((facet) => facet.id === 'color')?.values;
  const facts: [string, string | undefined][] = [
    ['Typ', type && (meta.categories[type.toLowerCase()] ?? type)],
    ['Farbe', color && (colors?.[color] ?? color)],
    ['Kosten', attributes.has('Cost') ? String(costOf(product) ?? '–') : undefined],
    ['Stärke', attributes.get('Power')?.replace(/\b0+(?=\d)/, '')],
    ['RAM', digits(attributes.get('RAM'))?.toString()],
    ['Verkaufbar (€$)', attributes.has('Eddies') ? (sellable(product) ? 'Ja' : 'Nein') : undefined],
    ['Zugehörigkeit', listOf(attributes.get('Tags')).join(', ')],
  ];
  return {
    facts: facts.flatMap(([label, value]) => (value ? [{ label, value }] : [])),
    blocks: blocksOf(product),
  };
};

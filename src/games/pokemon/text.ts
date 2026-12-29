import type { CardText, CardTextBlock } from '#shared/card.ts';
import type { RawText } from './dataset.ts';
import { energyCost, germanType, textWithoutSymbols } from './energy.ts';

const block = (kind: CardTextBlock['kind'], parts: Partial<CardTextBlock>): CardTextBlock => ({
  kind,
  title: null,
  cost: null,
  value: null,
  text: null,
  ...parts,
});

const readable = (text: string | null | undefined): string | null => (text ? textWithoutSymbols(text) : null);

/** "Poké-Power: Regeneration". Names that already contain their label stay as they are. */
const title = (label: string | null | undefined, name: string | null | undefined): string | null => {
  const [kind, own] = [readable(label), readable(name)];
  return kind && own && !own.includes(kind) ? `${kind}: ${own}` : (own ?? kind);
};

/** Japanese cards use full-width signs: ＋20. */
const narrow = (value: string | null | undefined): string => (value ?? '').normalize('NFKC');

const byType = (values: RawText['weakness']): string =>
  (values ?? []).map(({ type, value }) => `${germanType(type)} ${narrow(value)}`.trim()).join(', ');

/** The printed text of a card with German names for everything that is a symbol or a label on the card. */
export const cardText = (raw: RawText): CardText => {
  const { hp, retreat } = raw;
  // Trainer and energy cards have a zero in the source, although nothing on them can retreat.
  const free = retreat === 0 && hp ? 'kostenlos' : '';
  const facts = [
    { label: 'KP', value: hp ? String(hp) : '' },
    { label: 'Entwickelt sich aus', value: raw.evolvesFrom ?? '' },
    { label: 'Schwäche', value: byType(raw.weakness) },
    { label: 'Resistenz', value: byType(raw.resistance) },
    { label: 'Rückzug', value: retreat ? `${retreat}× Farblos` : free },
  ].filter(({ value }) => value !== '');
  const blocks = [
    ...(raw.abilities ?? []).map((a) => block('ability', { title: title(a.label, a.name), text: readable(a.text) })),
    ...(raw.attacks ?? []).map((a) =>
      block('attack', {
        title: title(a.label, a.name),
        cost: energyCost(a.cost ?? []) || null,
        value: narrow(a.damage) || null,
        text: readable(a.text),
      }),
    ),
    ...(raw.effect ?? []).map((text) => block('text', { text: readable(text) })),
    ...(raw.rules ?? []).map((r) => block('rule', { title: readable(r.label), text: readable(r.text) })),
    block('flavor', { text: readable(raw.flavor) }),
  ].filter((b) => b.title !== null || b.text !== null);
  return { facts, blocks };
};

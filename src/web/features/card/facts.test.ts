import { expect, test } from 'vitest';
import { SAMPLE_GAMES, sampleProduct } from '#shared/report/sample.ts';
import { sampleBox, samplePrint } from '../../testing.tsx';
import { cardFacts, copyFacts } from './facts.ts';

const [pokemon, cyberpunk] = SAMPLE_GAMES;
const valuesOf = (facts: ReturnType<typeof cardFacts>, label: string) =>
  facts.filter((fact) => fact.label === label).map(({ value }) => value);

test('properties of the game are translated, and what the card already says is not repeated', () => {
  const print = samplePrint({
    attrs: { types: ['Fire', 'Water', 'Neu'], stage: 'Basis', hp: 70 },
    text: {
      facts: [
        { label: 'KP', value: '70' },
        { label: 'Rückzug', value: '1× Farblos' },
      ],
      blocks: [],
    },
  });
  const facts = cardFacts(print, pokemon!);
  expect(valuesOf(facts, 'Kartenart')).toEqual(['Pokémon']);
  expect(valuesOf(facts, 'Typ')).toEqual(['Feuer, Wasser, Neu']);
  expect(valuesOf(facts, 'KP')).toEqual(['70']);
  expect(valuesOf(facts, 'Rückzug')).toEqual(['1× Farblos']);
  expect(valuesOf(facts, 'Illustration')).toEqual(['Mika Muster']);
  expect(valuesOf(facts, 'Erschienen')).toEqual(['27.03.2026']);
});

test('the kind of card is not repeated when the card itself names it', () => {
  const text = { facts: [{ label: 'Typ', value: 'Legende' }], blocks: [] };
  const facts = cardFacts(samplePrint({ game: 'cyberpunk', category: 'legend', attrs: {}, text }), cyberpunk!);
  expect(facts.filter(({ value }) => value === 'Legende')).toEqual([{ label: 'Typ', value: 'Legende' }]);
});

test('of a product there is its type and when its set appeared, and of a copy no variant', () => {
  expect(cardFacts(sampleBox(), pokemon!)).toEqual([
    { label: 'Produktart', value: 'Top-Trainer-Box' },
    { label: 'Set erschienen', value: '27.03.2026' },
  ]);
  const copy = copyFacts(sampleProduct({ condition: 'DAMAGED' }), 1).filter(({ value }) => value);
  expect(copy.map(({ label, value }) => [label, value])).toEqual([
    ['Zustand', 'Versiegelt mit Schäden'],
    ['Hinzugefügt am', '01.12.2026'],
  ]);
});

test('yes or no is written out, 0 is a value and what is unknown is left out', () => {
  const print = samplePrint({ game: 'cyberpunk', category: 'legend', artist: null, attrs: { cost: 0, sell: false } });
  const facts = cardFacts(print, cyberpunk!);
  expect(valuesOf(facts, 'Kosten')).toEqual(['0']);
  expect(valuesOf(facts, 'Verkaufbar (€$)')).toEqual(['nein']);
  expect(valuesOf(facts, 'Farbe')).toEqual([]);
  expect(valuesOf(facts, 'Illustration')).toEqual([]);
});

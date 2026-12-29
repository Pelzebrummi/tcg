import { expect, test } from 'vitest';
import type { TcgProduct } from '../lib/tcgcsv.ts';
import { cardText, keywordsOf } from './text.ts';

const product = (attributes: Record<string, string>): TcgProduct => ({
  id: 1,
  name: 'X',
  hasImage: true,
  attributes: new Map(Object.entries(attributes)),
  finishes: [],
});

test('lists the printed facts in German', () => {
  const text = cardText(
    product({
      CardType: 'Legend',
      Color: 'Yellow',
      Cost: '0',
      Power: '6+',
      RAM: 'x2',
      Eddies: 'false',
      Tags: 'Merc;Fixer',
    }),
  );
  expect(text.facts).toEqual([
    { label: 'Typ', value: 'Legende' },
    { label: 'Farbe', value: 'Gelb' },
    { label: 'Kosten', value: '–' },
    { label: 'Stärke', value: '6+' },
    { label: 'RAM', value: '2' },
    { label: 'Verkaufbar (€$)', value: 'Nein' },
    { label: 'Zugehörigkeit', value: 'Merc, Fixer' },
  ]);
  expect(cardText(product({}))).toEqual({ facts: [], blocks: [] });
});

test('makes one block of every paragraph, with its keyword as title', () => {
  const { blocks } = cardText(
    product({
      Description:
        '[PLAY] Choose one effect.<br>• Draw 1. <br>• Discard 2.<br>[GO SOLO] <em>(Pay the cost.)</em><br>[BLOCKER]' +
        '<br>[Spend Icon:]: Lose Street Cred <em>(Street Cred)</em>.<br>[Flavour Text] It rains.',
    }),
  );
  const block = { title: null, cost: null, value: null, text: null };
  expect(blocks).toEqual([
    { ...block, kind: 'ability', title: 'Play', text: 'Choose one effect.\n• Draw 1.\n• Discard 2.' },
    { ...block, kind: 'ability', title: 'Go Solo', text: '(Pay the cost.)' },
    { ...block, kind: 'ability', title: 'Blocker' },
    { ...block, kind: 'text', text: '[Spend]: Lose Street Cred.' },
    { ...block, kind: 'flavor', text: 'It rains.' },
  ]);
});

test('counts a keyword only where the card has it, not where it is mentioned', () => {
  const keywords = (Description: string) => keywordsOf(product({ Description }));
  expect(keywords('[PLAY]\r\n<br>[Play] Draw 1.<br>[QUICK] 1 Eddies [Spend Icon:] Draw 1.')).toEqual(['Play', 'Quick']);
  expect(keywords('When this Unit uses [BLOCKER], draw 1.<br>[TAP]: Draw 1.<br>[Spend Icon:] Draw 1.')).toEqual([]);
  expect(keywords('[CHROME 2] [Call]:: Draw 1.')).toEqual(['Chrome', 'Call']);
  expect(keywordsOf(product({}))).toEqual([]);
});

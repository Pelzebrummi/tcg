import { expect, test } from 'vitest';
import { cardText } from './text.ts';

test('a Pokémon with everything a card can have', () => {
  const { facts, blocks } = cardText({
    hp: 130,
    evolvesFrom: 'Webarak',
    weakness: [{ type: 'Fire', value: '×2' }],
    resistance: [{ type: 'Fighting', value: '－20' }],
    retreat: 2,
    abilities: [{ label: 'Poké-Power', name: 'Netz', text: 'Lege 1 {Grass}-Energie an.' }],
    attacks: [{ label: null, cost: ['Grass', 'Colorless'], name: 'Stachel', damage: '30＋', text: null }],
    rules: [{ label: 'Pokémon-ex-Regel', text: 'Zwei Preiskarten.' }],
    flavor: 'Es webt.',
  });
  expect(facts).toEqual([
    { label: 'KP', value: '130' },
    { label: 'Entwickelt sich aus', value: 'Webarak' },
    { label: 'Schwäche', value: 'Feuer ×2' },
    { label: 'Resistenz', value: 'Kampf -20' },
    { label: 'Rückzug', value: '2× Farblos' },
  ]);
  const empty = { title: null, cost: null, value: null, text: null };
  expect(blocks).toEqual([
    { ...empty, kind: 'ability', title: 'Poké-Power: Netz', text: 'Lege 1 [Pflanze]-Energie an.' },
    { ...empty, kind: 'attack', title: 'Stachel', cost: 'Pflanze, Farblos', value: '30+' },
    { ...empty, kind: 'rule', title: 'Pokémon-ex-Regel', text: 'Zwei Preiskarten.' },
    { ...empty, kind: 'flavor', text: 'Es webt.' },
  ]);
});

test('a trainer card has only its text', () => {
  expect(cardText({ effect: ['Ziehe 2 Karten.'], hp: null, retreat: null, weakness: [], flavor: null })).toEqual({
    facts: [],
    blocks: [{ kind: 'text', title: null, cost: null, value: null, text: 'Ziehe 2 Karten.' }],
  });
});

test('free retreat is worth knowing', () => {
  expect(cardText({ hp: 60, retreat: 0 }).facts).toContainEqual({ label: 'Rückzug', value: 'kostenlos' });
  // The source has a zero for thousands of trainer and energy cards as well.
  expect(cardText({ hp: null, retreat: 0 }).facts).toEqual([]);
});

test('a name that contains its label is not labelled twice', () => {
  expect(cardText({ attacks: [{ label: 'GX', name: 'Sturm-GX' }] }).blocks[0]!.title).toBe('Sturm-GX');
});

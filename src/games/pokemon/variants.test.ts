import { expect, test } from 'vitest';
import { card, type RawCard, vocabularyFile } from './dataset.ts';
import { variantLabels, variantsOf } from './variants.ts';

const vocabulary = vocabularyFile.parse({
  finish: { star_dust_holo: { label: 'Star Dust Holo' } },
  edition: {},
  stamp: {
    sil_7: { label: 'Charizard 7 silhouette stamp' },
    sil: { label: 'Charizard silhouette' },
    sil_first: { label: 'Charizard silhouette first Pokémon stamp' },
    sil_energy: { label: 'Charizard silhouette starting energy stamp' },
    circle: { label: 'Alolan ninetales 14 circle stamp' },
    toys: { label: 'Toys "R" Us stamp' },
    gym_stamp: { label: 'Pokémon TCG Gym stamp' },
  },
  material: {},
  errorState: {},
  rarity: {},
  rarityTier: {},
});
const labels = variantLabels(vocabulary, (english) => (english === 'Charizard' ? 'Glurak' : english));

const picture = (letter: string) => ({ front: { image: letter.repeat(32) } });
const cardWith = (variants: object[], more: object = {}): RawCard =>
  card.parse({
    id: '1',
    name: 'Glurak',
    language: 'de',
    picture: picture('a'),
    variants: variants.map((v, i) => ({ id: `v${i}`, name: `v${i}`, ...v })),
    defaultVariant: 'v0',
    ...more,
  });
const labelsOf = (...variants: object[]) => variantsOf(cardWith(variants), labels).map((v) => v.label);

test('names finish, edition, stamp, material and misprint in German', () => {
  expect(
    labelsOf(
      { finish: 'non_holo' },
      { finish: 'poke_ball' },
      { finish: 'holo', edition: 'first_edition' },
      { finish: 'non_holo', edition: 'first_edition' },
      { finish: 'non_holo', edition: 'no_rarity' },
      { finish: 'holo', stamp: 'gym_stamp' },
      { finish: 'non_holo', stamp: 'sil' },
      { finish: 'non_holo', stamp: 'sil_7' },
      { finish: 'non_holo', material: 'jumbo' },
      { finish: 'holo', errorState: 'no_set_symbol' },
      { edition: 'shadowless' },
      {},
    ),
  ).toEqual([
    'Normal',
    'Pokéball-Muster',
    '1. Edition Holo',
    '1. Edition',
    'Normal, ohne Seltenheitssymbol',
    'Holo, Stempel „Gym“',
    'Normal, Silhouette Glurak',
    'Normal, Silhouette Glurak 7',
    'Normal, Jumbo',
    'Holo, Fehldruck: ohne Setsymbol',
    'Shadowless',
    'Standard',
  ]);
});

test('describes the marks of ready-made decks', () => {
  expect(
    labelsOf(
      { finish: 'non_holo', stamp: 'sil_first' },
      { finish: 'holo', stamp: 'sil_energy' },
      { finish: 'non_holo', stamp: 'circle' },
    ),
  ).toEqual([
    'Normal, Silhouette Glurak mit Pokéball',
    'Holo, Silhouette Glurak mit Pokéball',
    'Normal, Nummer 14 im Kreis',
  ]);
});

test('a misprint without holo is not called one with it', () => {
  const [misprint] = variantsOf(
    cardWith([{ finish: 'holo', edition: 'unlimited', errorState: 'non_holo_error' }, { finish: 'holo' }]),
    labels,
  );
  expect(misprint).toMatchObject({ label: 'Unlimited, Fehldruck: Nummer der Holo-Karte', finish: 'Normal' });
});

test('a corrected print is no misprint', () => {
  expect(
    labelsOf(
      { finish: 'non_holo', errorState: 'psychic_resistance_error' },
      { finish: 'non_holo', errorState: 'corrected_resistance' },
    ),
  ).toEqual(['Normal, Fehldruck: Resistenz gegen Psycho', 'Normal, berichtigte Resistenz']);
});

test('unknown codes keep the English name of the dataset', () => {
  expect(labelsOf({ finish: 'star_dust_holo' }, { finish: 'very_new_holo' }, { stamp: 'toys' })).toEqual([
    'Star Dust Holo',
    'Very new holo',
    'Stempel „Toys R Us“',
  ]);
});

test('a rare pattern is not the usual version of a card that also has a plain one', () => {
  const usual = (...variants: object[]) => variantsOf(cardWith(variants), labels).find((v) => v.isDefault)?.label;
  const others = [{ finish: 'poke_ball' }, { finish: 'reverse_holo' }];
  expect(usual({ finish: 'master_ball' }, ...others, { finish: 'tinsel_holo' }, { finish: 'non_holo' })).toBe(
    'Lametta-Holo',
  );
  expect(usual({ finish: 'master_ball' }, ...others, { finish: 'holo', stamp: 'gym_stamp' })).toBe(
    'Meisterball-Muster',
  );
  expect(usual({ finish: 'reverse_holo', stamp: 'gym_stamp' })).toBe('Reverse Holo');
  expect(usual({ finish: 'cosmos_holo' }, { finish: 'non_holo' })).toBe('Cosmos-Holo');
});

test('variants that would have the same label stay distinguishable', () => {
  expect(
    labelsOf(
      { finish: 'non_holo', serialCode: 'A1' },
      { finish: 'non_holo', serialCode: 'B2' },
      { finish: 'non_holo' },
      { finish: 'holo' },
      { finish: 'holo' },
      { finish: 'reverse_holo', serialCode: 'C3' },
    ),
  ).toEqual(['Normal, Code A1', 'Normal, Code B2', 'Normal', 'Holo', 'Holo (2)', 'Reverse Holo']);
});

test('a stamp every variant has is not part of the labels, but stays known', () => {
  const variants = variantsOf(
    cardWith([
      { finish: 'non_holo', stamp: 'gym_stamp' },
      { finish: 'holo', stamp: 'gym_stamp' },
    ]),
    labels,
  );
  expect(variants.map((v) => v.label)).toEqual(['Normal', 'Holo']);
  expect(variants[0]!.stamp).toBe('Stempel „Gym“');
});

test('stores a picture only when it differs from the picture of the card', () => {
  const [same, other, standIn, odd] = variantsOf(
    cardWith([
      { picture: picture('a') },
      { picture: picture('b') },
      { picture: { front: { image: 'c'.repeat(32), of: { variant: 'v1' } } } },
      { picture: { front: { image: '../../secret' } } },
    ]),
    labels,
  );
  expect([same!.image, other!.image, standIn!.image, odd!.image]).toEqual([null, 'b'.repeat(32), null, null]);
});

test('uses a foil mask only with the picture it was made for', () => {
  const foil = (image: string) => ({ effect: 'reverse', image: image.repeat(32), mask: 'f'.repeat(32) });
  const [fits, wrong, own] = variantsOf(
    cardWith([{ foil: foil('a') }, { foil: foil('b') }, { foil: foil('b'), picture: picture('b') }]),
    labels,
  );
  expect(fits!.foil).toEqual({ effect: 'reverse', mask: 'f'.repeat(32) });
  expect(wrong!.foil).toEqual({ effect: 'reverse', mask: null });
  expect(own!.foil).toEqual({ effect: 'reverse', mask: 'f'.repeat(32) });
});

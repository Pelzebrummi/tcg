import { describe, expect, test } from 'vitest';
import type { ProductType } from '#shared/products.ts';
import { pairOffers, productType, searchWords } from './sealed.ts';

describe('the kind of a product', () => {
  test.each<[category: string, name: string, type: ProductType | null]>([
    ['Pokémon Display', 'Obsidian Flames Booster Box', 'display'],
    ['Pokémon Display', 'Stellar Crown Booster Box (18 Boosters)', 'display'],
    ['Pokémon Display', 'CSV4C: Bonus Round Jumbo Booster Box', 'display'],
    ['Pokémon Display', 'Darkness Ablaze Bonus Pack Display', 'display'],
    ['Pokémon Display', 'Ascended Heroes Booster Bundle Display', 'display'],
    ['Pokémon Display', 'First Impact Booster Box (Set B)', 'display'],
    ['Pokémon Display', '151 Booster Bundle', 'bundle'],
    ['Pokémon Display', 'Surging Sparks Booster Bundle Pokémon Center Version', 'bundle'],
    ['Pokémon Display', 'Trick or Trade 2024 BOOster Bundle (120 Packs)', 'bundle'],
    ['Pokémon Display', 'Evolving Skies 6 Booster Box Case', 'case'],
    ['Pokémon Display', 'Perfect Order 24 Sleeved Booster Case', 'case'],
    ['Pokémon Booster', 'Chaos Rising Sleeved Booster', 'booster'],
    ['Pokémon Booster', 'Paldea Evolved Fun Pack (3 Cards)', 'booster'],
    ['Pokémon Elite Trainer Boxes', 'Generations Elite Trainer Box', 'etb'],
    ['Pokémon Elite Trainer Boxes', 'Primal Clash Elite Trainer Box (Kyogre)', 'etb'],
    ['Pokémon Elite Trainer Boxes', 'Hidden Fates 10 Elite Trainer Box Case', 'case'],
    ['Pokémon Box Set', 'Sword & Shield Elite Trainer Box Plus: Zacian', 'etb'],
    ['Pokémon Box Set', 'Astral Radiance Build & Battle Box', 'box'],
    ['Pokémon Box Set', 'Pitch Black Build & Battle Box Display', 'display'],
    ['Pokémon Box Set', 'Greninja GX Case File', 'box'],
    ['Pokémon Box Set', 'Pokémon Card Display Set Gift Box Eevee', 'box'],
    ['Pokémon Box Set', 'Greninja ex Battle Deck & 2 Booster Bundle', 'box'],
    ['Pokémon Box Set', 'Sword & Shield Trainer Collection Gift Box Case', 'case'],
    ['Pokémon Tins', 'Pokémon GO: Pikachu Mini Tin', 'tin'],
    ['Pokémon Tins', '151: Mini Tin Display', 'display'],
    ['Pokémon Tins', 'Back to School 2023 Pencil Case', 'tin'],
    ['Pokémon Blisters', 'Vivid Voltage: Vaporeon 3-Pack Blister', 'blister'],
    ['Pokémon Blisters', 'White Flare: Tech Sticker Collection Display', 'display'],
    ['Pokémon Theme Decks', 'WCD 2006: Eeveelutions Deck', 'deck'],
    ['Pokémon Trainer Kits', 'XY Trainer Kit', 'deck'],
    ['Cyberpunk Booster Boxes', 'Welcome to Night City - Beta Booster Box', 'display'],
    ['Cyberpunk Booster Boxes', 'Welcome to Night City - Beta 6 Booster Box Case', 'case'],
    ['Cyberpunk Starter Decks', 'The Heist - Retail Starter Deck', 'deck'],
    ['Cyberpunk Box Sets', 'Alpha Kit', 'box'],
    ['Pokémon Puzzles', 'Something nobody sells yet', 'other'],
    // TCGplayer has no categories, and its names have the kind in front.
    ['', 'Starter Deck Display: The Heist - Beta', 'display'],
    ['', 'Starter Deck: The Heist - Beta', 'deck'],
    ['', 'Pre-Release Beta - Beta Event Kit Case', 'case'],
    ['', 'Welcome to Night City - Pre-Release Kit', 'box'],
    ['', 'Welcome to Night City - Retail Booster Box', 'display'],
    ['', 'Welcome to Night City - Retail Booster Pack', 'booster'],
    ['Pokémon Coins', 'Pikachu Coin', null],
    ['Pokémon Lot', 'Lot of 100 cards', null],
    ['PCG Set', 'Obsidian Flames Master Set', null],
    ['CPK Set', 'Welcome to Night City Full Set', null],
  ])('%s, %s: %s', (category, name, type) => {
    expect(productType(category, name)).toBe(type);
  });

  test('brings the words people use for it', () => {
    expect(searchWords('etb')).toEqual(expect.arrayContaining(['ETB', 'TTB', 'Trainerbox']));
    expect(searchWords('display')).toContain('Booster Box');
    expect(searchWords('other')).toEqual([]);
  });
});

describe('the same product at the other shop', () => {
  const list = (...names: string[]) => names.map((name, i) => ({ id: i + 1, name }));
  const offer = (name: string, i: number) => ({ id: 100 + i, name, hasImage: true, attributes: new Map() });
  /** The pairs as names, so that a failure can be read. */
  const pairs = (names: string[], offers: string[], setNames: string[] = ['Obsidian Flames']) => {
    const products = list(...names);
    const found = pairOffers(products, offers.map(offer), setNames);
    return products.filter(({ id }) => found.has(id)).map(({ id, name }) => `${name} = ${found.get(id)?.name}`);
  };

  test('is found by its words, whatever their order', () => {
    expect(
      pairs(
        ['Embracing Power - Beta Starter Deck', 'Embracing Power - Retail Starter Deck'],
        ['Starter Deck: Embracing Power - Beta', 'Starter Deck Display: Embracing Power - Beta'],
        [],
      ),
    ).toEqual(['Embracing Power - Beta Starter Deck = Starter Deck: Embracing Power - Beta']);
  });
  test('is found without the name of the set, which only one of the shops writes', () => {
    expect(
      pairs(
        ['Obsidian Flames: Eiscue 1-Pack Blister', 'Obsidian Flames Pokémon Center Elite Trainer Box'],
        ['Single Pack Blister [Eiscue]', 'Obsidian Flames Pokemon Center Elite Trainer Box (Exclusive)'],
      ),
    ).toEqual([
      'Obsidian Flames: Eiscue 1-Pack Blister = Single Pack Blister [Eiscue]',
      'Obsidian Flames Pokémon Center Elite Trainer Box = Obsidian Flames Pokemon Center Elite Trainer Box (Exclusive)',
    ]);
  });
  test('tells a box from its case, its half and its bundle', () => {
    const names = ['Booster Box', 'Booster Box (18 Boosters)', '6 Booster Box Case', 'Booster Bundle', 'Booster'];
    const offers = ['Half Booster Box', 'Booster Box Case', 'Booster Pack', 'Booster Bundle', 'Booster Box'];
    const full = (name: string) => `Obsidian Flames ${name}`;
    expect(pairs(names.map(full), offers.map(full))).toEqual([
      'Obsidian Flames Booster Box = Obsidian Flames Booster Box',
      'Obsidian Flames Booster Box (18 Boosters) = Obsidian Flames Half Booster Box',
      'Obsidian Flames 6 Booster Box Case = Obsidian Flames Booster Box Case',
      'Obsidian Flames Booster Bundle = Obsidian Flames Booster Bundle',
      'Obsidian Flames Booster = Obsidian Flames Booster Pack',
    ]);
  });
  test('stays open when there are two of them on either side', () => {
    expect(pairs(['Obsidian Flames Booster Box'], ['Obsidian Flames Booster Box', 'Booster Box'])).toEqual([
      'Obsidian Flames Booster Box = Obsidian Flames Booster Box',
    ]);
    expect(pairs(['Obsidian Flames Tin'], ['The Tin', 'Tin'])).toEqual([]);
    expect(pairs(['Obsidian Flames Tin', 'Obsidian Flames: Tin'], ['Tin'])).toEqual([]);
  });
  test('is never guessed from the name of the set alone', () => {
    expect(pairs(['Obsidian Flames'], ['Obsidian Flames:'], ['Obsidian Flames'])).toEqual([
      'Obsidian Flames = Obsidian Flames:',
    ]);
    expect(pairs(['Obsidian'], ['Flames'])).toEqual([]);
  });
  test('may call a mega evolution by its letter', () => {
    expect(pairs(['MBlaziken EX Premium Collection'], ['Mega Blaziken EX Premium Collection'], [])).toHaveLength(1);
  });
});

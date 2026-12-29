import { expect, test } from 'vitest';
import { speciesFile } from './dataset.ts';
import { energyCost, nameWithoutSymbols, textWithoutSymbols } from './energy.ts';
import { fullName, germanNames } from './names.ts';

const species = speciesFile.parse({
  species: [
    { dex: 6, name: 'Charizard', names: { de: 'Glurak' } },
    { dex: 137, name: 'Porygon', names: { de: 'Porygon' } },
    { dex: 474, name: 'Porygon-Z', names: { de: 'Porygon-Z' } },
    { dex: 212, name: 'Scizor', names: { de: 'Scherox' } },
    { dex: 448, name: 'Lucario', names: { de: 'Lucario' } },
    { dex: 25, name: 'Pikachu', names: {} },
  ],
});
const names = germanNames(species, {
  cards: [
    { name: 'Mega-Lucario ex', englishName: 'Mega Lucario ex', language: 'de' },
    { name: 'Lucarios Geistesbund', englishName: 'Lucario Spirit Link', language: 'de' },
    { name: 'Dunkles Glurak', englishName: 'Dark Charizard', language: 'de' },
    { name: 'Sonderbonbon', englishName: 'Rare Candy', language: 'de' },
    { name: 'Rare Candy', englishName: 'Rare Candy', language: 'en' },
    { name: 'Wasser-Energie', englishName: 'Water Energy', language: 'de' },
    { name: 'Energietausch', englishName: 'Energy Switch', language: 'de' },
    { name: 'Energie-Umschalter', englishName: 'Energy Switch', language: 'de' },
    {
      name: 'Befehl vom Boss',
      subtitle: 'Giovanni',
      englishName: "Boss's Orders",
      englishSubtitle: 'Giovanni',
      language: 'de',
    },
  ],
});

test('uses the name another German card has', () => {
  expect(names.card('Rare Candy')).toBe('Sonderbonbon');
  expect(names.card("Boss's Orders (Giovanni)")).toBe('Befehl vom Boss (Giovanni)');
  expect(names.card("Boss's Orders")).toBe('Befehl vom Boss');
});

test('follows the pattern of German cards for Pokémon that were never printed that way', () => {
  expect(names.card('Mega Charizard ex')).toBe('Mega-Glurak ex');
  expect(names.card('Dark Porygon-Z')).toBe('Dunkles Porygon-Z');
  expect(names.card('Charizard')).toBe('Glurak');
  expect(names.card('Scizor Spirit Link')).toBe("Scherox' Geistesbund");
  expect(names.card('Grass Energy')).toBe('Pflanzen-Energie');
});

test('gives no name rather than a guessed one', () => {
  expect(names.card("Champion's Charizard")).toBeNull();
  expect(names.card('Victory Medal')).toBeNull();
  expect(names.card('Energy Switch')).toBeNull();
});

test('species without a German name keep the English one', () => {
  expect(names.species(6, 'Charizard')).toBe('Glurak');
  expect(names.species(25, 'Pikachu')).toBe('Pikachu');
  expect(names.species(9999, 'Newmon')).toBe('Newmon');
});

test('energy symbols in names become words of the language', () => {
  expect(nameWithoutSymbols('Basis-{ Grass }-Energie', 'de')).toBe('Basis-Pflanzen-Energie');
  expect(nameWithoutSymbols('{ Fairy }-Energie', 'de')).toBe('Feen-Energie');
  expect(nameWithoutSymbols('Allerlei-Energie {Grass}{Fire}', 'de')).toBe('Allerlei-Energie Pflanze/Feuer');
  expect(nameWithoutSymbols('Énergie { Water } de base', 'fr')).toBe('Énergie Eau de base');
  expect(nameWithoutSymbols('기본 {1} 에너지', 'ko')).toBe('기본 풀 에너지');
  expect(nameWithoutSymbols('Energi {G}', 'id')).toBe('Energi Grass');
  expect(nameWithoutSymbols('Energi {Daun}', 'id')).toBe('Energi Daun');
  expect(nameWithoutSymbols('Porygon-Z', 'de')).toBe('Porygon-Z');
});

test('puts the smaller second name in brackets', () => {
  expect(fullName({ name: 'Forschung des Professors', subtitle: 'Professor Eich' }, 'de')).toBe(
    'Forschung des Professors (Professor Eich)',
  );
});

test('energy symbols in texts and costs', () => {
  expect(textWithoutSymbols('Lege 1 {Fire}-Energie ab. {GX} {7}')).toBe('Lege 1 [Feuer]-Energie ab. GX [Finsternis]');
  expect(energyCost(['Grass', 'Colorless', 'Colorless'])).toBe('Pflanze, 2× Farblos');
  expect(energyCost(['[plus]'])).toBe('[plus]');
  expect(energyCost([])).toBe('');
});

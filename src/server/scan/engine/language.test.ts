import { expect, test } from 'vitest';
import { languageOf } from './language.ts';

test('tells western languages by the words on the card', () => {
  expect(languageOf(['Lege 1 Karte von deiner Hand', 'Schwäche', 'Resistenz-30', 'Rückzug', '012/088'])?.codes).toEqual(
    ['de'],
  );
  expect(languageOf(['weakness', 'resistance', 'retreat'])?.codes).toEqual(['en']);
  expect(languageOf(['Faiblesse', 'Votre adversaire pioche'])?.codes).toEqual(['fr']);
  expect(languageOf(['debolezza', 'costo di ritirata', 'il tuo avversario'])?.codes).toEqual(['it']);
  expect(languageOf(['Fraqueza', 'o Pokémon Ativo do seu oponente'])?.codes).toEqual(['pt']);
  expect(languageOf(['Kelemahan', 'Pilih 1 kartu di pegangan lawan'])?.codes).toEqual(['id']);
});

test('names both kinds of Spanish, because they use the same words', () => {
  expect(languageOf(['Debilidad', 'Retirada', 'el Pokémon Activo de tu rival'])?.codes).toEqual(['es', 'es-419']);
});

test('tells Japanese and the two Chinese scripts apart', () => {
  expect(languageOf(['相手のバトルポケモンをどくにする', 'にげる', '弱点'])?.codes).toEqual(['ja']);
  expect(languageOf(['擲1次硬幣若為反面，則這隻寶可夢也受到10點傷害', '弱點', '撤退'])?.codes).toEqual(['zh-Hant']);
  expect(languageOf(['回复这只宝可梦', '抛掷1次硬币', '弱点', '撤退'])?.codes).toEqual(['zh-Hans']);
  // Nothing in this line belongs to one script alone.
  expect(languageOf(['基本宝可梦能量'.replace(/[宝梦]/g, '可')])?.codes).toEqual(['zh-Hans', 'zh-Hant']);
});

test('forgives one wrong letter in the words of the last line', () => {
  expect(languageOf(['Schwäehe'])?.codes).toEqual(['de']);
  expect(languageOf(['debolezzo'])?.codes).toEqual(['it']);
});

test('uses the language letters behind the set code', () => {
  expect(languageOf(['G', 'SVI DE', '087/198'])).toEqual({ codes: ['de'], lead: 4 });
  expect(languageOf(['TWMFR'])?.codes).toEqual(['fr']);
  // A normal word is no set code.
  expect(languageOf(['TREE'])).toBeNull();
});

test('stays silent when there is nothing to tell', () => {
  expect(languageOf([])).toBeNull();
  expect(languageOf(['012/088', '本', '罗', '120', 'HP'])).toBeNull();
});

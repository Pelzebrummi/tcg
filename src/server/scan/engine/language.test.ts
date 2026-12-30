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
  // As many characters of the one as of the other.
  expect(languageOf(['宝可梦对战', '寶可夢對戰'])?.codes).toEqual(['zh-Hans', 'zh-Hant']);
});

test('knows a Chinese card without an effect by the amount of text, also when most of its typical characters are lost', () => {
  // Read on a slightly blurred picture of a card in traditional Chinese.
  const lines = [
    '全质面底No.0662 火花宽可萨 杂高：0.7m 粮重：16.0kg',
    '火焰',
    '抵抗力-30',
    'Illus. Sumiyoshi Kizuki',
    '腹部火袋的火力越强',
    '013/080',
    '就能飛得越快·但黏火需要花點時間',
  ];
  expect(languageOf(lines)?.codes).toEqual(['zh-Hant']);
});

test('does not take Korean text for Chinese, of which the reader knows the characters', () => {
  // Read on a photo of a Korean card.
  expect(languageOf(['歪叶.', '章国', '司明司明看', '082/076'])).toBeNull();
  expect(languageOf(['司与司明看', '弱点', '012/088'])).toBeNull();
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

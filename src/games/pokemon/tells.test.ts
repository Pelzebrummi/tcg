import { expect, test } from 'vitest';
import { germanTell } from './tells.ts';

const german = (text: string, stamp: string | null = null, language = 'en') =>
  germanTell(text, { stamp, language, species: (english) => (english === 'Charizard' ? 'Glurak' : english) });

test('translates every sentence of a hint', () => {
  expect(german('No foil anywhere on the card.')).toBe('Die Karte glänzt nirgends.');
  expect(german('No foil anywhere on the card. No 1st Edition symbol: a later print run.')).toBe(
    'Die Karte glänzt nirgends. Kein Symbol „1. Edition“: eine spätere Auflage.',
  );
  expect(german("Pikachu's cheeks are red, not yellow.")).toBe('Pikachus Wangen sind rot statt gelb.');
});

test('one sentence nobody knows leaves the whole hint as it is', () => {
  const half = 'No foil anywhere on the card. It smells of roses.';
  expect(german(half)).toBe(half);
  expect(german(half, 'Stempel „Gym“')).toBe(half);
});

test('fills in codes and numbers', () => {
  expect(german('Everything but the picture shines. The serial code at the bottom reads AUT-WSJ-4WH.')).toBe(
    'Alles außer dem Bild glänzt. Code unten auf der Karte: AUT-WSJ-4WH.',
  );
  expect(german('The e-Reader ID under the right of the picture reads C-12-a; 50b reads C-12-b.')).toBe(
    'Kennung für den e-Reader rechts unter dem Bild: C-12-a. Bei der 50b ist es C-12-b.',
  );
  expect(german('Numbered 6/61 instead of 6/11.')).toBe('Nummer 6/61 statt 6/11.');
  expect(german('Numbered DP25, the number of the 2008 card, instead of DP48.')).toBe('Nummer DP25 statt DP48.');
});

test('names the Pokémon of a deck in German', () => {
  const mark = 'A small coloured Charizard silhouette at the bottom right of the card';
  expect(german(`${mark}: the mark of the starter deck.`)).toBe(
    'Kleine farbige Silhouette von Glurak unten rechts; Karte aus einem fertigen Deck.',
  );
  expect(german(`${mark} with 15 beside it: card 15 of the Charizard deck, in the order of its guide.`)).toBe(
    'Kleine farbige Silhouette von Glurak unten rechts, daneben die 15; Karte aus einem fertigen Deck.',
  );
});

test('says what a stamp looks like and where it is', () => {
  const stamped: [text: string, stamp: string, german: string, language?: string][] = [
    [
      'The logo of the Indomaret convenience stores printed at the side of the picture, on Indonesian promos sold or given out in its shops.',
      'Stempel „Indomaret“',
      'Logo „Indomaret“ am Rand des Bildes.',
    ],
    [
      'The "Gramedia" logo of the bookshops, a pink and purple G, printed at the side of the picture, on Indonesian promos.',
      'Stempel „Gramedia“',
      'Aufdruck „Gramedia“ am Rand des Bildes.',
      'id',
    ],
    [
      'The Toys "R" Us logo stamped at the bottom right of the picture.',
      'Stempel „Toys R Us“',
      'Logo „Toys R Us“ unten rechts im Bild.',
    ],
    [
      'The Regional Championships logo plus the word "STAFF".',
      'Stempel „Staff Regional Championships“',
      'Logo „Regional Championships“ mit dem Wort „STAFF“.',
    ],
    [
      'The Pokémon League logo with "1st Place" stamped on the picture, the League Challenge prize for first place.',
      'Stempel „League Challenge 1st Place“',
      'Logo „Pokémon League“ mit „1st Place“ im Bild.',
    ],
    [
      'The Master Ball League logo printed across the card text in silver, with the event and "Top 4" below it: a prize for that placing.',
      'Stempel „Master Ball League Top Four“',
      'Logo „Master Ball League“ in Silber über dem Kartentext, darunter „Top 4“.',
    ],
    [
      '"QUARTER-FINALIST" printed below the card text, with the World Championships stamp on the picture: a prize for that placing. Numbered DP25, the number of the 2008 card, instead of DP48.',
      'Stempel „World Championships Quarter-Finalist“',
      '„QUARTER-FINALIST“ unter dem Kartentext, dazu der Stempel der Weltmeisterschaft im Bild. Nummer DP25 statt DP48.',
    ],
    [
      "The GameStop logo stamped at the bottom right of the picture, a gift with purchase. An oversized copy, several times a playing card's size.",
      'Stempel „GameStop“',
      'Logo „GameStop“ unten rechts im Bild. Übergroß, ein Mehrfaches einer normalen Karte.',
    ],
  ];
  for (const [text, stamp, expected, language] of stamped) expect(german(text, stamp, language)).toBe(expected);
});

test('names what is printed on the card in its own language', () => {
  const deck =
    'The words "Tactical Deck" in a dark box printed on the card, "Deck Taktik" in Indonesian, "แท็กติกเด็ค" in Thai and "戰術牌組" in Traditional Chinese.';
  const deckIn = (language: string) => german(deck, 'Stempel „Tactical Deck“', language);
  expect(deckIn('id')).toBe('Aufdruck „Deck Taktik“ auf der Karte.');
  expect(deckIn('zh-Hant')).toBe('Aufdruck „戰術牌組“ auf der Karte.');
  expect(deckIn('en')).toBe('Aufdruck „Tactical Deck“ auf der Karte.');

  const logo =
    'The Mega Evolution expansion logo printed on the card, "Evolusi Mega" in Indonesian and "วิวัฒนาการเมก้า" in Thai (Indonesian and Thai promos).';
  expect(german(logo, 'Stempel „Mega Evolution“', 'th')).toBe('Aufdruck „วิวัฒนาการเมก้า“ auf der Karte.');
  expect(german(logo, 'Stempel „Mega Evolution“', 'de')).toBe('Logo „Mega Evolution“ auf der Karte.');

  const movie = 'A "명탐정 피카츄" movie logo printed on the card (Korean promos).';
  expect(german(movie, 'Stempel „Detective pikachu“', 'ko')).toBe('Aufdruck „명탐정 피카츄“ auf der Karte.');
  expect(german(movie, 'Stempel „Detective pikachu“')).toBe('Logo „Detective pikachu“ auf der Karte.');
});

test('does not take a sentence about something else for one about the stamp', () => {
  const text = 'A smell of roses on the picture.';
  expect(german(text, 'Stempel „Gym“')).toBe(text);
});

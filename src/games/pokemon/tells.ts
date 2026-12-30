/** The dataset describes in English how to recognise a variant. This file says the same in German. */

const FIRST_EDITION = 'Symbol „1. Edition“';
const NO_FIRST_EDITION = 'Kein Symbol „1. Edition“';

const SENTENCES: Record<string, string> = {
  'Everything but the picture shines.': 'Alles außer dem Bild glänzt.',
  'No foil anywhere on the card.': 'Die Karte glänzt nirgends.',
  "The picture shines; the rest of the card doesn't.": 'Nur das Bild glänzt.',
  'A 1st Edition symbol, usually on the other side of the card from the set symbol (beside it on early Japanese 1st Editions).': `${FIRST_EDITION}, meist auf der anderen Seite als das Setsymbol, bei frühen japanischen Karten daneben.`,
  'No 1st Edition symbol: a later print run.': `${NO_FIRST_EDITION}: eine spätere Auflage.`,
  'A 1st Edition symbol below the picture, on the left': `${FIRST_EDITION} links unter dem Bild.`,
  'A 1st Edition symbol, and no shadow around the picture': `${FIRST_EDITION}, kein Schatten um das Bild.`,
  'A 1st Edition symbol but no rarity mark.': `${FIRST_EDITION}, aber kein Seltenheitssymbol.`,
  'No 1st Edition symbol, and a ©1999 copyright': `${NO_FIRST_EDITION}, Copyright ©1999.`,
  'No 1st Edition symbol': `${NO_FIRST_EDITION}.`,
  'Like Unlimited, but a smaller run with a 1999-2000 copyright year':
    'Wie Unlimited, aber mit Copyright 1999-2000 aus einer kleineren Auflage.',
  'Like Unlimited, but a ©1999-2000 copyright; sold in Australia':
    'Wie Unlimited, aber mit Copyright ©1999-2000; in Australien verkauft.',
  'A shadow around the picture; the main run': 'Schatten um das Bild; die Hauptauflage.',
  'No shadow around the picture': 'Kein Schatten um das Bild.',
  'A rarity symbol in the bottom right corner': 'Seltenheitssymbol unten rechts.',
  'No rarity symbol in the bottom right corner; the first print':
    'Kein Seltenheitssymbol unten rechts; die erste Auflage.',
  'No rarity mark where the card would have one.': 'Das Seltenheitssymbol fehlt.',
  "No e-Reader dot code along the card's edge.": 'Kein Punktcode für den e-Reader am Rand.',
  'Reverse foil with Poké Balls worked into it, in rows or one large ball below the picture.':
    'Folie um das Bild mit Pokébällen, in Reihen oder als ein großer Ball unter dem Bild.',
  'Reverse foil with Master Balls worked into it, the rarer twin of the Poké Ball pattern.':
    'Folie um das Bild mit Meisterbällen; seltener als das Pokéball-Muster.',
  "Reverse foil with the card's Energy symbol worked into it, behind the Pokémon or large below the picture.":
    'Folie mit dem Energiesymbol der Karte, hinter dem Pokémon oder groß unter dem Bild.',
  'Reverse foil with one large Dusk Ball below the picture.': 'Folie mit einem großen Finsterball unter dem Bild.',
  'Reverse foil with one large Friend Ball below the picture.': 'Folie mit einem großen Freundesball unter dem Bild.',
  'Reverse foil with one large Love Ball below the picture.': 'Folie mit einem großen Sympaball unter dem Bild.',
  'Reverse foil with one large Quick Ball below the picture.': 'Folie mit einem großen Flottball unter dem Bild.',
  'Reverse foil with a large Team Rocket "R" below the picture, on Team Rocket\'s Pokémon.':
    'Folie mit einem großen „R“ von Team Rocket unter dem Bild.',
  'Reverse foil scattered with small five-pointed stars.': 'Folie um das Bild mit vielen kleinen Sternen.',
  'Reverse foil in a geometric pinwheel pattern across the whole card.':
    'Folie mit einem Windradmuster über der ganzen Karte.',
  'Foil with no pattern: a plain, mirror-like silver shine without the rainbow of holo foil.':
    'Glatte Folie ohne Muster: spiegelt silbern, ohne Regenbogen.',
  'Holo foil of dots and circles of different sizes, like a night sky.':
    'Folie mit verschieden großen Punkten und Kreisen wie ein Sternenhimmel.',
  'Cosmos foil whose dots and circles are blocky, as if made of pixels, not smooth.':
    'Folie mit eckigen Punkten und Kreisen, wie aus Pixeln.',
  'Cosmos foil, dots and circles, everywhere but the picture.': 'Folie mit Punkten und Kreisen überall außer im Bild.',
  'Foil broken into irregular shards, like cracked ice or shattered glass.':
    'Folie aus unregelmäßigen Splittern wie gesprungenes Eis.',
  'Foil of crossing diagonal lines, a shiny grid, usually everywhere but the picture.':
    'Folie mit schrägem Gitter, meist überall außer im Bild.',
  'Holo foil of small blocky flecks, like confetti.': 'Folie mit kleinen eckigen Flecken wie Konfetti.',
  'Confetti foil, small blocky flecks, everywhere but the picture.':
    'Folie mit kleinen eckigen Flecken überall außer im Bild.',
  'Holo foil of fine horizontal stripes.': 'Folie mit feinen waagerechten Streifen.',
  'Tinsel foil, fine horizontal stripes, everywhere but the picture.':
    'Folie mit feinen waagerechten Streifen überall außer im Bild.',
  'Holo foil of thin vertical lines across the picture.': 'Folie mit dünnen senkrechten Linien im Bild.',
  'Holo foil with no pattern whose shine sweeps diagonally across the picture.':
    'Folie ohne Muster, der Glanz läuft schräg über das Bild.',
  "Holo foil with no pattern whose shine runs side to side, unlike sheen holo's diagonal.":
    'Folie ohne Muster, der Glanz läuft waagerecht über das Bild.',
  'Holo foil of wavy lines, like rippling water.': 'Folie mit Wellenlinien.',
  'No foil, but a glossy coat that looks a little shiny when held to the light.':
    'Keine Folie, aber glänzend beschichtet.',
  'The Play! Pokémon logo stamped on the card, usually at the bottom right of the picture.':
    'Logo „Play! Pokémon“, meist unten rechts im Bild.',
  'The 30th anniversary logo on the card.': 'Logo zum 30. Jubiläum auf der Karte.',
  'The 25th anniversary logo on the card.': 'Logo zum 25. Jubiläum auf der Karte.',
  'The Pokémon TCG Gym logo stamped on the picture, on promos given out at events of certified gym shops.':
    'Gym-Logo im Bild; Promo von Veranstaltungen in Läden.',
  "The expansion's logo stamped in foil at the bottom right of the picture.":
    'Logo der Erweiterung als Folienstempel unten rechts im Bild.',
  'The Prerelease stamp plus the word "STAFF", for the people who ran the Prerelease events.':
    'Prerelease-Stempel mit dem Wort „STAFF“.',
  'The Gem Pack logo stamped on the picture.': 'Gem-Pack-Logo im Bild.',
  'The Pokémon League logo stamped on the card, usually on the picture.': 'Logo der Pokémon-Liga, meist im Bild.',
  'A World Championships stamp on the picture: "Worlds" and the year on early cards, the World Championships logo and year on later ones.':
    'Stempel der Weltmeisterschaft mit Jahr im Bild.',
  "A Pikachu jack-o'-lantern stamped at the bottom right of the picture.":
    'Kürbis mit Pikachu-Gesicht unten rechts im Bild.',
  'A gold or silver foil snowflake stamped on the picture, on holiday calendar cards.':
    'Schneeflocke in Gold oder Silber im Bild, aus dem Adventskalender.',
  "An oversized copy, several times a playing card's size.": 'Übergroß, ein Mehrfaches einer normalen Karte.',
  'The height in the Pokédex line under the picture is wrong, where other prints of the card have it right.':
    'Falsche Größe in der Pokédex-Zeile unter dem Bild.',
  'The picture shines; a gold foil e-Reader logo at the lower left, and a number from 1 to 32.':
    'Nur das Bild glänzt; unten links ein goldenes e-Reader-Logo, Nummer 1 bis 32.',
  'Everything but the picture shines; a gold foil e-Reader logo at the lower left, and a number from 1 to 32.':
    'Alles außer dem Bild glänzt; unten links ein goldenes e-Reader-Logo, Nummer 1 bis 32.',
  'No foil anywhere; a blue e-Reader logo at the lower left, and a number above 32.':
    'Die Karte glänzt nirgends; unten links ein blaues e-Reader-Logo, Nummer über 32.',
  'Everything but the picture shines; a blue e-Reader logo at the lower left, and a number above 32.':
    'Alles außer dem Bild glänzt; unten links ein blaues e-Reader-Logo, Nummer über 32.',
  'Holo foil of many small geometric flecks, like sequins.':
    'Folie mit vielen kleinen eckigen Plättchen wie Pailletten.',
  'Holo foil scattered with stars and starbursts of different sizes.': 'Folie mit verschieden großen Sternen.',
  'Fine specks of foil, like powder, across the whole front of the card.':
    'Feine Glanzpunkte wie Puder über der ganzen Vorderseite.',
  'Foil of thin vertical lines everywhere but the picture.':
    'Folie mit dünnen senkrechten Linien überall außer im Bild.',
  'The picture moves or changes as the card tilts, under a ridged plastic face.':
    'Das Bild bewegt sich beim Kippen; geriffelte Oberfläche aus Kunststoff.',
  'Made of metal, not card stock.': 'Aus Metall statt Karton.',
  'A blank white back.': 'Weiße Rückseite ohne Druck.',
  'English text, printed in Japan.': 'Englischer Text, in Japan gedruckt.',
  'No set symbol at the lower right of the picture, where later prints of the card have one.':
    'Das Setsymbol rechts unter dem Bild fehlt; spätere Auflagen haben es.',
  'No drop shadow around the picture, thin HP and attack text, and no 1st Edition symbol; Trainers and Energy read "© 1995, 96, 98, 99 Nintendo".':
    'Kein Schatten um das Bild, dünne Schrift bei KP und Attacken, kein Symbol „1. Edition“; auf Trainern und Energien steht „© 1995, 96, 98, 99 Nintendo“.',
  'A 1st Edition symbol and a shadow around the picture: only Machamp, from the later 2-Player Starter Sets':
    'Symbol „1. Edition“ und Schatten um das Bild; aus den späteren Starter-Sets für zwei Spieler.',
  'A non-holo whose copyright line ends "©1999-2000 Wizards", from Australia\'s red-logo Fossil packs.':
    'Ohne Holo, das Copyright endet mit „©1999-2000 Wizards“; aus Australien.',
  'A rarity symbol; from booster packs': 'Mit Seltenheitssymbol; aus Boostern.',
  'No rarity symbol; a Pokémon Card Fan Club reward': 'Ohne Seltenheitssymbol; eine Prämie des Pokémon Card Fan Club.',
  'A red manji (卍) at the upper left of the picture, where later prints have a round red emblem.':
    'Rotes Manji (卍) oben links im Bild; später ist es ein rundes rotes Zeichen.',
  "The first attack's text spells out たね (Basic) where the other print shows the Basic Pokémon mark.":
    'Im Text der ersten Attacke steht たね (Basis) statt des Zeichens für Basis-Pokémon.',
  "A white border where the released card's is yellow.": 'Weißer Rand statt des gelben.',
  'Holo foil of small, tightly packed round dots, a pattern no released card uses: Base Set test prints only.':
    'Folie mit kleinen, dichten runden Punkten; nur auf Testdrucken.',
  '"For Position Only" in white letters across the picture, and "Medium" in small black type at the lower left.':
    '„For Position Only“ in Weiß über dem Bild und klein „Medium“ unten links.',
  'A black border, in plain foil on Magic: The Gathering card stock; the one known copy is still on its test sheet.':
    'Schwarzer Rand; nur ein Exemplar bekannt.',
  'A gold border, on Magic: The Gathering card stock with a Magic back.':
    'Goldener Rand und die Rückseite von Magic: The Gathering.',
  'Plain foil over the whole card, on Magic: The Gathering card stock: Blastoise test prints only.':
    'Glatte Folie über der ganzen Karte, auf dem Karton von Magic: The Gathering.',
  'A foil "winner" stamp on the picture: lowercase with a star on Wizards of the Coast cards, "WINNER" beside a Poké Ball on later ones.':
    'Folienstempel im Bild: „winner“ mit Stern auf alten Karten, „WINNER“ neben einem Pokéball auf späteren.',
  'The Professor Program logo, the word "Professor" with a Poké Ball, stamped on the card, for Pokémon Professors.':
    'Logo „Professor“ mit einem Pokéball auf der Karte.',
  "The word JUDGE printed under a Premier Ball, Ultra Ball or Master Ball League logo, on copies for the league's judges.":
    '„JUDGE“ unter dem Logo der Premier, Ultra oder Master Ball League.',
  "The fronts match Base Set except Blastoise's, which is non-holo.":
    'Die Vorderseiten gleichen dem Base Set, nur Turtok ist ohne Holo.',
  "The fronts match Base Set except Machamp's, which is non-holo and has no 1st Edition symbol.":
    'Die Vorderseiten gleichen dem Base Set, nur Machomei ist ohne Holo und ohne Symbol „1. Edition“.',
  'A gold line reading ポケモンカードゲーム デザインコンテスト 最優秀賞 (Pokémon Card Game Design Contest Grand Prize) at the bottom of the card.':
    'Goldene Zeile „ポケモンカードゲーム デザインコンテスト 最優秀賞“ unten auf der Karte.',
  'A small portrait of N in his hat, at the lower right of the picture, on the N Collection File Set promo.':
    'Kleines Porträt von N unten rechts im Bild.',
  'The "破壊の繭とディアンシー" movie logo at the bottom left of the picture and the "Pokémon the movie XY" logo at the bottom right, on the July 2014 movie sets\' Diancie.':
    'Aufdruck „破壊の繭とディアンシー“ unten links und „Pokémon the movie XY“ unten rechts im Bild.',
};

const MISPRINTS: Record<string, string> = {
  'The back is printed upside down against the front.': 'Die Rückseite steht auf dem Kopf.',
  'The stamp is upside down, in the opposite corner of the picture.':
    'Der Stempel steht kopfüber in der gegenüberliegenden Ecke des Bildes.',
  'No stamp where the card\'s other English copies have one, such as the gold "Pokémon The First Movie" stamp.':
    'Der Stempel fehlt, den die anderen englischen Exemplare haben.',
  "Printed with the surface texture meant for another print: the Traditional Chinese print's on MEGA Dream ex cards, which leaves untextured patches around the Pokémon's name and attack text, or the special art rare's on the gold N's Zoroark ex.":
    'Die fühlbare Struktur gehört zu einem anderen Druck und passt nicht zum Bild.',
  'The foil fills the faint white outline around the Pokémon that ordinary copies show.':
    'Auch der schmale Rand um das Pokémon glänzt, der sonst weiß ist.',
  'Holo foil without its star pattern, from the Dragapult ex League Battle Deck.': 'Folie ohne das Sternmuster.',
  "The wrong Energy symbol in an attack cost or the card's text, such as Fighting where Blaine's Charizard's Roaring Flames should cost Fire.":
    'Falsches Energiesymbol bei den Kosten einer Attacke oder im Text.',
  'An Energy symbol in an attack cost turned 90 degrees.':
    'Ein Energiesymbol bei den Kosten einer Attacke ist um 90 Grad gedreht.',
  'Energy cost symbols printed out of place, on a misaligned print layer.':
    'Die Energiesymbole bei den Kosten einer Attacke sind verschoben.',
  'A plain white circle where an attack cost should show an Energy symbol.':
    'Weißer Kreis statt eines Energiesymbols bei den Kosten einer Attacke.',
  'The top banner sits too high, with no space above the Energy symbol and "ENERGY".':
    'Die Kopfzeile sitzt zu hoch, über „ENERGY“ ist kein Abstand.',
  'An attack with no damage number beside it.': 'Neben einer Attacke fehlt der Schaden.',
  "Printed with another card's attacks, such as the Japanese Victini V promo with a different Victini V's.":
    'Mit den Attacken einer anderen Karte gedruckt.',
  'No HP printed at the top right.': 'Oben rechts fehlen die KP.',
  'An early jumbo with blanks where its type, attack costs, weakness, resistance and retreat cost should be.':
    'Frühe Jumbo-Karte ohne Typ, Attackenkosten, Schwäche, Resistenz und Rückzugskosten.',
  'An Uncommon diamond beside the number of a card that is Common, with a circle on corrected prints.':
    'Neben der Nummer steht die Raute für Uncommon statt des Kreises für Common.',
  'A 1st Edition symbol on a promo that should have none.':
    'Symbol „1. Edition“ auf einer Promokarte, die keines haben sollte.',
  'Only a faint outline of the 1st Edition symbol, missing the "1st" and the "d" of "Edition".':
    'Vom Symbol „1. Edition“ ist nur ein schwacher Umriss zu sehen.',
  'An ink spot turns the "1" of the 1st Edition symbol into a "d".':
    'Ein Farbfleck macht aus der „1“ im Symbol „1. Edition“ ein „d“.',
  "The Undaunted set symbol where HeartGold & SoulSilver's should be.":
    'Das Setsymbol von Undaunted statt HeartGold & SoulSilver.',
  'A slash-like gap in the set symbol.': 'Schräge Lücke im Setsymbol.',
  "The evolution box at the top left is wrong: it shows the card's own Pokémon, or a blank patch sits where a box would be on a Pokémon that doesn't evolve.":
    'Das Feld für die Entwicklung oben links zeigt das Pokémon selbst oder ist leer.',
  'The word "Stage" is missing from the evolution line at the top right, leaving a blank in "Put … on the ___ 1 card".':
    'In der Zeile zur Entwicklung oben rechts fehlt das Wort „Stage“.',
  "Another Pokémon's Pokédex entry at the bottom of the card, such as Hoppip with Skiploom's.":
    'Unten steht der Pokédex-Eintrag eines anderen Pokémon.',
  'The wrong Pokédex number in the Pokédex line.': 'Falsche Nummer in der Pokédex-Zeile.',
  "A non-holo printed with the holo card's number, such as a Dark Dragonite numbered 5/82 instead of 22/82.":
    'Ohne Holo, aber mit der Nummer der Holo-Karte.',
  'A Poké-Body symbol on what is a Poké-Power.': 'Symbol für einen Poké-Body an einer Poké-Power.',
  'The Poké-Body text spells Phanpy "Phanphy".': 'Im Text des Poké-Body steht „Phanphy“ statt „Phanpy“.',
  'A stray period in the attack text, which reads "D.efending Pokémon".':
    'Im Text der Attacke steht „D.efending Pokémon“ mit einem Punkt zu viel.',
  'The text reads "Don t", with a gap where the apostrophe should be.': 'Im Text steht „Don t“ ohne Apostroph.',
  'The text leaves out how many damage counters to put on a Pokémon.': 'Im Text fehlt die Anzahl der Schadensmarken.',
  'The copyright line spells Nintendo "Nintedo".': 'In der Copyright-Zeile steht „Nintedo“.',
  'The copyright line reads ©2012 where other prints read ©2013.': 'Copyright ©2012 statt ©2013.',
  '"Illus. Toshinao Aoki" at the lower left, though Naoyo Kimura drew the card.':
    'Unten links steht „Illus. Toshinao Aoki“, gezeichnet hat die Karte Naoyo Kimura.',
  'The art is credited to Ken Sugimori; later prints name Keiji Kinebuchi.':
    'Als Zeichner steht Ken Sugimori auf der Karte, später Keiji Kinebuchi.',
  "The corrected print, with the resistance the card should have: Fighting, on Clair's Mantine.":
    'Der berichtigte Druck mit der Resistenz gegen Kampf.',
  'A Psychic resistance where the card should resist Fighting.': 'Resistenz gegen Psycho statt gegen Kampf.',
  "Pikachu's cheeks are red, not yellow.": 'Pikachus Wangen sind rot statt gelb.',
  "The picture differs from the corrected print's: Chandelure VMAX's first Japanese print has a full line round Chandelure's head, not just between its eyes.":
    'Das Bild weicht vom berichtigten Druck ab: Die Linie läuft um den ganzen Kopf.',
  "Ninetales's right-hand flame is black, as on the 1st Edition and Shadowless prints; most unlimited copies show it blue.":
    'Die rechte Flamme ist schwarz; auf den meisten Unlimited-Karten ist sie blau.',
  "A large blue patch beside Magmar's tail that makes the flame look blue.":
    'Großer blauer Fleck neben dem Schweif, die Flamme wirkt blau.',
  'A gray background behind the Pokémon where later prints have black.':
    'Grauer Hintergrund hinter dem Pokémon; später ist er schwarz.',
  "A small red ink dot or diamond in the attack text, such as Blastoise's above Hydro Pump's Energy cost.":
    'Kleiner roter Punkt im Text der Attacke.',
  "A spot of blue ink on Vulpix's hindquarters.": 'Blauer Punkt am Hinterteil von Vulpix.',
  'A blue ink stain at the lower right of the picture.': 'Blauer Farbfleck unten rechts im Bild.',
  'A large black ink blot in the attack text, such as Clefairy\'s over the "no" of "now Asleep".':
    'Großer schwarzer Farbfleck im Text der Attacke.',
  'A small black ink dot over the "t" of "Nintendo" in the copyright line.':
    'Kleiner schwarzer Punkt über dem „t“ von „Nintendo“ in der Copyright-Zeile.',
  'A black ink dot on the "d" of the Pokémon\'s name.': 'Schwarzer Punkt auf dem „d“ im Namen.',
  'A small pink heart-shaped ink mark above the picture.': 'Kleiner rosa Fleck in Herzform über dem Bild.',
  'A vertical stain of gold border ink down the left side of the card.':
    'Senkrechter Streifen in der Farbe des Rands auf der linken Seite.',
  'A streak where the magenta ink did not print, as if the picture had been marked with a yellow highlighter.':
    'Gelber Streifen wie von einem Textmarker, weil dort die rote Farbe fehlt.',
  'Scratch-like streaks where the foil shows through the ink.':
    'Streifen wie Kratzer, in denen die Folie durchscheint.',
};

const PLACES: [english: string, german: string][] = [
  ['at the side of the picture', 'am Rand des Bildes'],
  ['at the bottom right', 'unten rechts im Bild'],
  ['at the lower right', 'unten rechts im Bild'],
  ['at the bottom left', 'unten links im Bild'],
  ['at the top right', 'oben rechts im Bild'],
  ['at the right of the picture', 'rechts im Bild'],
  ['along the bottom of the picture', 'unten im Bild'],
  ['below the picture', 'unter dem Bild'],
  ['under the picture', 'unter dem Bild'],
  ['above the text', 'über dem Text'],
  ['below the card text', 'unter dem Kartentext'],
  ['on the picture', 'im Bild'],
  ['in the picture', 'im Bild'],
];
const placeIn = (text: string): string => PLACES.find(([english]) => text.includes(english))?.[1] ?? 'auf der Karte';

const METALS: Record<string, string> = { gold: 'Gold', silver: 'Silber', bronze: 'Bronze' };
const oneOf = new Intl.ListFormat('de', { type: 'disjunction' });

interface Known {
  /** German name of the variant's stamp, for example „Stempel „GameStop““. */
  stamp: string | null;
  /** Code of the language the card is in. */
  language: string;
  species: (english: string) => string;
}

const inEnglish = new Intl.DisplayNames('en', { type: 'language' });
const LANGUAGE = /\b(?:(?:Simplified|Traditional) Chinese|English|Indonesian|Japanese|Korean|Thai)\b/;

/**
 * What stands on the card itself. Some hints are for all languages of a stamp and say after each word where it is found:
 * `"Evolusi Mega" in Indonesian and …`.
 */
const wordsOn = (text: string, language: string): string[] => {
  const words = [...text.matchAll(/"([^"]{2,})"([^"]*)/g)].map(([, word, after]) => ({
    word: `„${word}“`,
    foundIn: LANGUAGE.exec(after!)?.[0] ?? null,
  }));
  const own = words.filter(({ foundIn }) => foundIn === inEnglish.of(language));
  return (own.length > 0 ? own : words.filter(({ foundIn }) => !foundIn)).map(({ word }) => word);
};

/** Sentences that differ only in a name, a code or a place. */
const PATTERNS: [RegExp, (found: RegExpExecArray, known: Known) => string | null][] = [
  [/^The serial code at the bottom reads (\S+)\.$/, ([, code]) => `Code unten auf der Karte: ${code}.`],
  [
    /^The e-Reader ID under the right of the picture reads (\S+); (\S+) reads (\S+)\.$/,
    ([, own, other, its]) => `Kennung für den e-Reader rechts unter dem Bild: ${own}. Bei der ${other} ist es ${its}.`,
  ],
  [/^Numbered ([^\s,]+),? .*\binstead of (\S+)\.$/, ([, wrong, right]) => `Nummer ${wrong} statt ${right}.`],
  [
    /^A small coloured (.+) silhouette at the bottom right of the card(?: with (\d+) beside it)?:/,
    ([, name, number], { species }) =>
      `Kleine farbige Silhouette von ${species(name!)} unten rechts${number ? `, daneben die ${number}` : ''}; Karte aus einem fertigen Deck.`,
  ],
  [
    /^"(Trainer Deck [AB])" printed on the back, which has a red border\.$/,
    ([, name]) => `„${name}“ auf der Rückseite, die einen roten Rand hat.`,
  ],
  [
    /^"([^"]+)" printed .+, with the World Championships stamp on the picture:/,
    ([text, word]) =>
      `„${word}“ ${text.includes('below the card text') ? 'unter dem Kartentext' : 'auf der Karte'}, dazu der Stempel der Weltmeisterschaft im Bild.`,
  ],
  [
    /^The (.+) logo printed across the card text in (gold|silver|bronze), with the event and "([^"]+)" below it/,
    ([, name, metal, place]) => `Logo „${name}“ in ${METALS[metal!]} über dem Kartentext, darunter „${place}“.`,
  ],
  [/^The (.+) logo plus the word "([^"]+)"\.$/, ([, name, word]) => `Logo „${name}“ mit dem Wort „${word}“.`],
  [
    /^The ([^"]+) logo with (?:Pikachu and )?"([^"]+)" (?:printed|stamped) .+$/,
    ([text, name, word]) => `Logo „${name}“ mit „${word}“ ${placeIn(text)}.`,
  ],
  [
    /^(?:The|A|An) .*\b(?:logos?|emblem|badge|mark|stamp|oval|box|words)\b.*$/,
    ([text], { stamp, language }) => {
      const name = /^Stempel („.+“)$/.exec(stamp ?? '')?.[1];
      // What is printed on the card says more than its English name. Toys "R" Us is no such print.
      const words = wordsOn(text, language);
      if (words.length > 0 && stamp) return `Aufdruck ${oneOf.format(words)} ${placeIn(text)}.`;
      return name ? `Logo ${name} ${placeIn(text)}.` : null;
    },
  ],
];

const sentences = Object.entries({ ...SENTENCES, ...MISPRINTS }).sort(([a], [b]) => b.length - a.length);
/** Up to the first full stop another sentence follows. */
const FIRST = /^.+?\.(?= [A-Z"]|$)|^.+$/s;

/** German if every sentence is known, otherwise as it is: a hint in English is better than none. */
export const germanTell = (text: string, known: Known): string => {
  const parts: string[] = [];
  for (let rest = text.trim(); rest; ) {
    const whole = sentences.find(([english]) => rest.startsWith(english));
    const sentence = whole?.[0] ?? FIRST.exec(rest)![0];
    let german = whole?.[1] ?? null;
    for (const [pattern, say] of PATTERNS) {
      if (german !== null) break;
      const found = pattern.exec(sentence);
      if (found) german = say(found, known);
    }
    if (german === null) return text;
    parts.push(german);
    rest = rest.slice(sentence.length).trimStart();
  }
  return parts.join(' ');
};

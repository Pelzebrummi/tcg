/** German labels for the coded values of the dataset. A value without an entry keeps the dataset's English label. */

export const FINISHES: Record<string, string> = {
  non_holo: 'Normal',
  holo: 'Holo',
  reverse_holo: 'Reverse Holo',
  poke_ball: 'Pokéball-Muster',
  master_ball: 'Meisterball-Muster',
  friend_ball: 'Freundesball-Muster',
  love_ball: 'Sympaball-Muster',
  quick_ball: 'Flottball-Muster',
  dusk_ball: 'Finsterball-Muster',
  energy_symbol: 'Energiesymbol-Muster',
  team_rocket_logo_mirror_holo: 'Team-Rocket-Muster',
  stars: 'Sterne-Muster',
  rotary: 'Windrad-Muster',
  mirror_holo: 'Spiegel-Holo',
  cosmos_holo: 'Cosmos-Holo',
  pixel_cosmos_holo: 'Pixel-Cosmos-Holo',
  reverse_cosmos_holo: 'Reverse Cosmos-Holo',
  crosshatch_holo: 'Crosshatch-Holo',
  cracked_ice_holo: 'Cracked-Ice-Holo',
  confetti_holo: 'Konfetti-Holo',
  confetti_reverse_holo: 'Reverse Konfetti-Holo',
  tinsel_holo: 'Lametta-Holo',
  reverse_tinsel_holo: 'Reverse Lametta-Holo',
  vertical_line_holo: 'Linien-Holo',
  vertical_line_reverse_holo: 'Reverse Linien-Holo',
  sheen_holo: 'Sheen-Holo',
  mirage_holo: 'Mirage-Holo',
  water_web_holo: 'Wellen-Holo',
  sequin_holo: 'Pailletten-Holo',
  speckle_holo: 'Sprenkel-Holo',
  glitter_holo: 'Glitzer-Holo',
  disco_holo: 'Disco-Holo',
  starlight_holo: 'Sternenlicht-Holo',
  glossy: 'Glänzend',
  lenticular: 'Wackelbild',
};

/** Foils that lie around the picture. Cardmarket lists most of their sales in the reverse holo columns. */
const AROUND_THE_PICTURE: ReadonlySet<string> = new Set([
  'reverse_holo',
  'poke_ball',
  'master_ball',
  'friend_ball',
  'love_ball',
  'quick_ball',
  'dusk_ball',
  'energy_symbol',
  'team_rocket_logo_mirror_holo',
  'stars',
  'rotary',
  'mirror_holo',
  'glitter_holo',
]);

export const isAround = ({ finish }: { finish?: string }): boolean =>
  finish !== undefined && AROUND_THE_PICTURE.has(finish);

export const EDITIONS: Record<string, string> = {
  first_edition: '1. Edition',
  unlimited: 'Unlimited',
  shadowless: 'Shadowless',
  no_rarity: 'ohne Seltenheitssymbol',
  first_edition_no_rarity: '1. Edition ohne Seltenheitssymbol',
  first_edition_shadowed: '1. Edition mit Schatten',
  '4th_print': '4. Auflage (1999-2000)',
  fossil_1999_2000_print: 'Druck 1999-2000',
  no_e_reader: 'ohne e-Reader-Leiste',
};

export const MATERIALS: Record<string, string> = {
  jumbo: 'Jumbo',
  metal: 'Metall',
  japanese_cardstock: 'japanischer Karton',
  magic_cardstock: 'Magic-Karton',
  white_back: 'weiße Rückseite',
};

export const ERRORS: Record<string, string> = {
  incorrect_height: 'falsche Größenangabe',
  no_set_symbol: 'ohne Setsymbol',
  texture_error: 'falsche Struktur',
  energy_symbol_error: 'falsches Energiesymbol',
  inverted_stamp: 'Stempel kopfüber',
  missing_stamp_error: 'Stempel fehlt',
  redacted_print: 'Angaben fehlen',
  double_holo_error: 'doppeltes Holo',
  uncommon_rarity_error: 'falsches Seltenheitssymbol',
  upside_down_back_error: 'Rückseite kopfüber',
  no_hp_error: 'KP fehlen',
  missing_attack_damage: 'Schaden fehlt',
  red_cheeks: 'rote Wangen',
};

export const STAMPS: Record<string, string> = {
  play_pokemon_stamp: 'Stempel „Play! Pokémon“',
  '30th_anniversary_stamp': 'Stempel „30 Jahre“',
  '25th_anniversary_stamp': 'Stempel „25 Jahre“',
  gym_stamp: 'Stempel „Gym“',
  prerelease: 'Prerelease-Stempel',
  staff_prerelease: 'Prerelease-Stempel „Staff“',
  league: 'Liga-Stempel',
  winner_stamp: 'Stempel „Winner“',
  snowflake_stamp: 'Schneeflocken-Stempel',
  pikachu_jack_o_lantern_stamp: 'Stempel „Pikachu-Kürbis“',
  world_championships_stamp: 'Stempel „Weltmeisterschaft“',
};

export const STAGES: Record<string, string> = {
  Basic: 'Basis',
  'Basic Pokémon': 'Basis',
  'Stage 1': 'Phase 1',
  'Stage 2': 'Phase 2',
  MEGA: 'Mega',
  Restored: 'Restauriert',
  VMAX: 'VMAX',
  VSTAR: 'VSTAR',
  'V-UNION': 'V-UNION',
  'LV.X': 'LV.X',
  BREAK: 'TURBO',
  LEGEND: 'LEGENDE',
  Baby: 'Baby',
};

export const SUBTYPES: Record<string, string> = {
  Supporter: 'Unterstützer',
  Item: 'Item',
  Stadium: 'Stadion',
  'Stadium Card': 'Stadion',
  'Pokémon Tool': 'Ausrüstung',
  'Pokémon Tool F': 'Ausrüstung',
  'Technical Machine': 'Technische Maschine',
  "Rocket's Secret Machine": 'Rockets Geheimmaschine',
  Trainer: 'Trainer',
  'Basic Energy': 'Basis-Energie',
  'Special Energy': 'Spezial-Energie',
  'Special Energy Card': 'Spezial-Energie',
};

const FIRST_EDITION = 'Symbol „1. Edition“';
const NO_FIRST_EDITION = 'Kein Symbol „1. Edition“';

/** The dataset's most frequent hints for recognising a variant. Several of them may follow each other in one text. */
export const TELLS: Record<string, string> = {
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
};

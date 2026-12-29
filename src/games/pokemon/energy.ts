/** The dataset's names in the order of the game's own numbering, which Korean card names use. */
const TYPES = [
  'Grass',
  'Fire',
  'Water',
  'Lightning',
  'Psychic',
  'Fighting',
  'Darkness',
  'Metal',
  'Colorless',
  'Dragon',
  'Fairy',
] as const;
type EnergyType = (typeof TYPES)[number];

export const GERMAN_TYPES: Record<EnergyType, string> = {
  Grass: 'Pflanze',
  Fire: 'Feuer',
  Water: 'Wasser',
  Lightning: 'Elektro',
  Psychic: 'Psycho',
  Fighting: 'Kampf',
  Darkness: 'Finsternis',
  Metal: 'Metall',
  Colorless: 'Farblos',
  Dragon: 'Drache',
  Fairy: 'Fee',
};

/** First part of a German compound: Basis-Pflanzen-Energie. */
const COMPOUND: Record<EnergyType, string> = {
  ...GERMAN_TYPES,
  Grass: 'Pflanzen',
  Dragon: 'Drachen',
  Fairy: 'Feen',
};

export const COMPOUND_TYPES: [string, string][] = Object.entries(COMPOUND);

/** The words other cards of the language print where these print a symbol, in the order of TYPES. */
const PRINTED: Record<string, readonly string[]> = {
  fr: ['Plante', 'Feu', 'Eau', 'Électrique', 'Psy', 'Combat', 'Obscurité', 'Métal', 'Incolore', 'Dragon', 'Fée'],
  it: ['Erba', 'Fuoco', 'Acqua', 'Lampo', 'Psico', 'Lotta', 'Oscurità', 'Metallo', 'Incolore', 'Drago', 'Folletto'],
  es: ['Planta', 'Fuego', 'Agua', 'Rayo', 'Psíquica', 'Lucha', 'Oscura', 'Metálica', 'Incolora', 'Dragón', 'Hada'],
  pt: [
    'de Grama',
    'de Fogo',
    'de Água',
    'de Raios',
    'Psíquica',
    'de Luta',
    'de Escuridão',
    'de Metal',
    'Incolor',
    'Dragão',
    'de Fada',
  ],
  ko: ['풀', '불꽃', '물', '번개', '초', '격투', '악', '강철', '무색', '드래곤', '페어리'],
};

const LETTERS: Record<string, EnergyType> = {
  G: 'Grass',
  R: 'Fire',
  W: 'Water',
  L: 'Lightning',
  P: 'Psychic',
  F: 'Fighting',
  D: 'Darkness',
  M: 'Metal',
  C: 'Colorless',
  N: 'Dragon',
  Y: 'Fairy',
};

/** The dataset writes a symbol as {Grass}, { Grass }, {G} or, in Korean, {1}. */
const typeOf = (symbol: string): EnergyType | undefined =>
  TYPES.find((type) => type === symbol) ?? LETTERS[symbol] ?? TYPES[Number(symbol) - 1];

/** Energy symbols in a card's name as words: "Basis-{ Grass }-Energie" becomes "Basis-Pflanzen-Energie". */
export const nameWithoutSymbols = (name: string, lang: string): string => {
  if (!name.includes('{')) return name;
  const words = PRINTED[lang] ?? PRINTED[lang.split('-')[0]!];
  return name
    .replace(/(?:\{[^{}]*\}\s*)+/g, (run: string, at: number) => {
      const after = name.slice(at + run.length);
      const parts = [...run.matchAll(/\{\s*([^{}]*?)\s*\}/g)].map(([, symbol = '']) => {
        const type = typeOf(symbol);
        if (!type) return symbol;
        if (lang === 'de') return (after.startsWith('-') ? COMPOUND : GERMAN_TYPES)[type];
        return words?.[TYPES.indexOf(type)] ?? type;
      });
      return ` ${parts.join('/')}${after.startsWith('-') ? '' : ' '}`;
    })
    .replace(/- /g, '-')
    .replace(/\s+/g, ' ')
    .trim();
};

export const germanType = (type: string): string => GERMAN_TYPES[type as EnergyType] ?? type;

/** Energy symbols inside a card's text as German words in brackets, so that they still read as symbols. */
export const textWithoutSymbols = (text: string): string =>
  text.replace(/\{\s*([^{}]*?)\s*\}/g, (_, symbol: string) => {
    const type = typeOf(symbol);
    return type ? `[${GERMAN_TYPES[type]}]` : symbol;
  });

/** "Pflanze, 3× Farblos" */
export const energyCost = (cost: readonly string[]): string => {
  const counts = new Map<string, number>();
  for (const type of cost) counts.set(type, (counts.get(type) ?? 0) + 1);
  return [...counts].map(([type, n]) => (n > 1 ? `${n}× ${germanType(type)}` : germanType(type))).join(', ');
};

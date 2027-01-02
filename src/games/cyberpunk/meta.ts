import type { GameMeta } from '#shared/game.ts';

export const meta: GameMeta = {
  id: 'cyberpunk',
  name: 'Cyberpunk',
  languages: [
    { code: 'en', name: 'Englisch', short: 'EN' },
    { code: 'fr', name: 'Französisch', short: 'FR' },
  ],
  facets: [
    {
      id: 'color',
      label: 'Farbe',
      kind: 'option',
      values: { Red: 'Rot', Blue: 'Blau', Green: 'Grün', Yellow: 'Gelb' },
    },
    { id: 'run', label: 'Auflage', kind: 'option' },
    { id: 'cost', label: 'Kosten', kind: 'number' },
    { id: 'power', label: 'Stärke', kind: 'number' },
    { id: 'ram', label: 'RAM', kind: 'number' },
    { id: 'sell', label: 'Verkaufbar (€$)', kind: 'flag' },
    { id: 'tags', label: 'Zugehörigkeit', kind: 'options' },
    { id: 'keywords', label: 'Fähigkeit', kind: 'options' },
  ],
  categories: { legend: 'Legende', unit: 'Einheit', gear: 'Ausrüstung', program: 'Programm' },
  attribution: [
    { label: 'Kartendaten und Bilder: TCGplayer über tcgcsv.com', url: 'https://tcgcsv.com' },
    { label: 'Preise: Cardmarket', url: 'https://www.cardmarket.com/de/CyberpunkTCG' },
  ],
  requests: [
    { host: 'tcgcsv.com', about: 'Cyberpunk-Karten, versiegelte Produkte und Dollarpreise.' },
    { host: 'downloads.s3.cardmarket.com', about: 'Die Preis- und Produktlisten von Cardmarket, immer im Ganzen.' },
    { host: 'tcgplayer-cdn.tcgplayer.com', about: 'Cyberpunk-Bilder.' },
  ],
  notice:
    'Kartei ist ein inoffizielles, privates Fanprojekt. Es ist weder von CD PROJEKT RED noch von WeirdCo genehmigt oder unterstützt.',
};

import type { GameMeta } from '#shared/game.ts';
import { GERMAN_TYPES } from './energy.ts';

export const meta: GameMeta = {
  id: 'pokemon',
  name: 'Pokémon',
  languages: [
    { code: 'de', name: 'Deutsch', short: 'DE' },
    { code: 'en', name: 'Englisch', short: 'EN' },
    { code: 'ja', name: 'Japanisch', short: 'JP' },
    { code: 'ko', name: 'Koreanisch', short: 'KR' },
    { code: 'zh-Hans', name: 'Chinesisch (vereinfacht)', short: 'CN' },
    { code: 'zh-Hant', name: 'Chinesisch (traditionell)', short: 'TW' },
    { code: 'fr', name: 'Französisch', short: 'FR' },
    { code: 'it', name: 'Italienisch', short: 'IT' },
    { code: 'es', name: 'Spanisch', short: 'ES' },
    { code: 'es-419', name: 'Spanisch (Lateinamerika)', short: 'LA' },
    { code: 'pt', name: 'Portugiesisch', short: 'PT' },
    { code: 'th', name: 'Thailändisch', short: 'TH' },
    { code: 'id', name: 'Indonesisch', short: 'ID' },
    { code: 'nl', name: 'Niederländisch', short: 'NL' },
    { code: 'pl', name: 'Polnisch', short: 'PL' },
    { code: 'ru', name: 'Russisch', short: 'RU' },
  ],
  facets: [
    { id: 'species', label: 'Pokémon', kind: 'options' },
    {
      id: 'types',
      label: 'Typ',
      kind: 'options',
      values: GERMAN_TYPES,
    },
    { id: 'stage', label: 'Stufe oder Art', kind: 'option' },
    { id: 'hp', label: 'KP', kind: 'number' },
    { id: 'regulation', label: 'Regulationszeichen', kind: 'option' },
  ],
  categories: { pokemon: 'Pokémon', trainer: 'Trainer', energy: 'Energie' },
  attribution: [
    { label: 'Kartendaten und Bilder: CardCorpus (CC BY 4.0)', url: 'https://cardcorpus.com' },
    { label: 'Preise: Cardmarket', url: 'https://www.cardmarket.com/de/Pokemon' },
    { label: 'Ersatzpreise und Produktbilder: TCGplayer über tcgcsv.com', url: 'https://tcgcsv.com' },
  ],
  requests: [
    { host: 'github.com', about: 'Der Katalog aller Pokémon-Karten.' },
    { host: 'downloads.s3.cardmarket.com', about: 'Die Preis- und Produktlisten von Cardmarket, immer im Ganzen.' },
    {
      host: 'tcgcsv.com',
      about:
        'Die Produktlisten von TCGplayer, um Bilder versiegelter Produkte zu finden. Dollarpreise nur für die Pokémon-Sets, in denen dir ein Cardmarket-Preis fehlt.',
    },
    { host: 'img.cardcorpus.com', about: 'Bilder der Pokémon-Karten.' },
    { host: 'tcgplayer-cdn.tcgplayer.com', about: 'Bilder versiegelter Pokémon-Produkte.' },
  ],
  notice:
    'Kartei ist ein privates Werkzeug und steht in keiner Verbindung zu Nintendo, Creatures, GAME FREAK oder The Pokémon Company.',
};

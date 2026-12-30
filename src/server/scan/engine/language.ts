import { fold } from '#shared/text.ts';

export interface PrintedLanguage {
  /** More than one when the printed words cannot tell them apart. */
  codes: readonly string[];
  /** How clearly it is ahead of the next language. */
  lead: number;
}

/**
 * Words on many cards of one language and on hardly any card of the others, counted on the printed text of 170,000
 * cards. The first list of each language stands on nearly every card (weakness and retreat cost).
 */
const WORDS: Record<string, readonly [certain: string, common: string]> = {
  de: [
    'schwache ruckzug ruckzugskosten',
    'resistenz auf deines schadenspunkte und wenn gegners fugt ist dein diese das der zuges gegner wahrend bei lege kannst deiner attacke ablagestapel dieses von wirf nicht kopf angriff dieser munze kampfunfahig aus deine deinem preiskarten fahigkeit nimmt deinen mehr karten karte jetzt diesem mische wird zahl ziehe eine einen basis phase unterstutzer entwickelt',
  ],
  en: [
    'weakness retreat',
    'resistance your this damage opponent attack you and turn does during the from may discard more play each flip active put heads can when any attached coin out knocked prize benched into takes rule shuffle that now defending next before all search attacks with card cards trainer basic stage evolves item ability',
  ],
  es: [
    'debilidad retirada',
    'resistencia rival puntos hace los puedes mas activo las banca fuera combate cuando tus queda baraja habilidad lanza despues moneda descarta sale coge estar pasa unida hasta puede pon busca cualquier juego roba ese manera tiene mismo cantidad entrenador objeto partidario',
  ],
  fr: [
    'faiblesse retraite',
    'votre degats adversaire est une attaque cette inflige vous cartes tour les pouvez pendant main actif banc lancez dans face par supplementaires pas sur vos piece mis pour recompense chaque talent defaussez recupere maintenant lorsque defenseur melangez ensuite prochain niveau dresseur objet evolution',
  ],
  id: [
    'kelemahan resistansi mundur',
    'ini sendiri lawan pada yang kartu kerusakan dari sejumlah serangan giliran dapat energi pemain jika lalu bertarung kali pilih pegangan tidak cadangan lembar untuk menggunakan peraturan bertambah tiap dikenakan kocok dengan digunakan menjadi sisi diberikan koin akan buang depan kemudian akibat',
  ],
  it: [
    'debolezza ritirata',
    'resistenza costo tuo questo avversario danni che attacco infligge dei ogni non volta puoi viene tuoi piu due panchina esce lancia attivo testa tua mazzo per messo nel hai abilita prende scarta nella dalla rimischia poi danno prossimo difensore assegnata sola puo degli usare fino allenatore strumento',
  ],
  nl: [
    'zwakte weerstand',
    'het als van een deze schade aanval kop verdedigende aan toe munt brengt niet werp voor verlamd beurt gooi tijdens verward tegenstanders slaap toepassen aantal nog kracht elke volgende gehechte tegenstander andere wordt heeft gebruikt kies',
  ],
  pl: [
    'slabosc odpornosc odwrot',
    'jesli energii uszkodzen nie przeciwnika zadaje atak jedna mozesz tury swojej karty reki uzyc ataku talii nastepnie kart trakcie nastepnej obronca dodatkowo talie zrzuc wypadnie moze wszystkie przetasuj przeciwnik',
  ],
  pt: [
    'fraqueza recuo',
    'resistencia seu oponente pontos dos voce nao ativo sua causa uma mao seus banco descarte mais nocauteado pode habilidade baralho jogar jogue pega podera coloque moeda sair embaralhe deste seguida causara ate ligada danos agora tiver procure ele aos treinador apoiador',
  ],
};

const lists = Object.entries(WORDS).map(([code, [certain, common]]) => ({
  code,
  certain: certain.split(' '),
  common: new Set(common.split(' ')),
}));

/** Characters that only one of the two Chinese scripts uses. */
const SIMPLIFIED = /[宝梦对这伤张战于个将区选择库则弃给点备数并后场从为击掷抛币态状过时无计与]/g;
const TRADITIONAL = /[寶夢對這傷隻戰將從點擇庫鬥數棄規區備於並為丟擊擲獎幣賞與氣獲絕過給]/g;

/**
 * So many of them make a text Chinese, and so do so many Chinese characters of any kind. The reader knows no Korean
 * letters and answers with Chinese characters instead: at most 28 on a card, among them two of these. Chinese cards have
 * at least 41, but without an effect only three of these, and a slightly blurred picture loses even those.
 */
const FEWEST_TYPICAL = 5;
const FEWEST_CHINESE = 35;

/** "SVI DE", also read as SVIDE. */
const CORNER = /(?<![\p{L}\p{N}])[A-Z0-9]{3} ?(EN|DE|IT|FR|ES|PT)(?![\p{L}\p{N}])/u;

/** Whether two words differ by at most one wrong, missing or additional letter. */
const nearly = (a: string, b: string): boolean => {
  if (Math.abs(a.length - b.length) > 1) return false;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < Math.min(a.length, b.length) - start && a.at(-1 - end) === b.at(-1 - end)) end++;
  return Math.max(a.length, b.length) - start - end <= 1;
};

const count = (text: string, pattern: RegExp): number => text.match(pattern)?.length ?? 0;

/** The language of the printed text, or null when nothing in it gives a hint. */
export const languageOf = (lines: readonly string[]): PrintedLanguage | null => {
  const text = lines.join('\n');
  const points = new Map<string, number>();
  const add = (code: string, n: number) => points.set(code, (points.get(code) ?? 0) + n);

  for (const word of fold(text)
    .replaceAll('ł', 'l')
    .match(/[a-z]{3,}/g) ?? []) {
    for (const { code, certain, common } of lists) {
      if (certain.some((known) => word === known || (word.length >= 6 && nearly(word, known)))) add(code, 3);
      else if (common.has(word)) add(code, 1);
    }
  }
  const corner = CORNER.exec(text)?.[1];
  if (corner) add(corner.toLowerCase(), 4);

  const kana = count(text, /[\u3041-\u3096\u30a1-\u30fa]/g);
  // Energy symbols are read as single Chinese characters, so only a longer run is text.
  const run = Math.max(0, ...(text.match(/[\u4e00-\u9fff]+/g) ?? []).map((part) => part.length));
  if (kana >= 6) add('ja', kana);
  else if (run >= 4) {
    const simplified = count(text, SIMPLIFIED);
    const traditional = count(text, TRADITIONAL);
    if (simplified + traditional >= FEWEST_TYPICAL || count(text, /[\u4e00-\u9fff]/g) >= FEWEST_CHINESE)
      add(simplified > traditional ? 'zh-Hans' : simplified < traditional ? 'zh-Hant' : 'zh', 3 * run);
  }

  const [best, second] = [...points].sort((a, b) => b[1] - a[1]);
  if (!best) return null;
  const codes = best[0] === 'es' ? ['es', 'es-419'] : best[0] === 'zh' ? ['zh-Hans', 'zh-Hant'] : [best[0]];
  return { codes, lead: best[1] - (second?.[1] ?? 0) };
};

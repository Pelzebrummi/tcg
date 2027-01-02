# Ein weiteres Spiel hinzufügen

Ein Spiel ist ein Ordner in `src/games` und eine Zeile in `src/games/index.ts`. Mehr ist nicht nötig: Suche, Filter,
Listen, Preise und Scan richten sich nach dem, was im Ordner steht. Diese Anleitung zeigt es an One Piece. Das Beispiel
ist mit echten Daten für drei Sets erprobt, gehört aber nicht zur App.

Du brauchst Node.js 24, eine Kopie dieses Projekts und einmal `npm install`.

## Was in den Ordner gehört

| Datei | Inhalt |
| --- | --- |
| `meta.ts` | Name, Sprachen, Filter, Quellenangaben und Adressen |
| `catalog.ts` | liest die Karten ein und ordnet ihnen Preise zu |
| `index.ts` | fügt alles zusammen, dazu Scan, Bilder und Links |

Alle Felder sind in `src/games/types.ts` und `src/shared/game.ts` beschrieben. Fertige Bausteine liegen in
`src/games/lib`:

| Baustein | Aufgabe |
| --- | --- |
| `tcgcsv.ts` | Karten und Dollarpreise von TCGplayer über tcgcsv.com |
| `cardmarket.ts` | Karten, versiegelte Produkte und Preise aus den öffentlichen Dateien von Cardmarket |
| `pairing.ts` | findet zu jeder Karte das Produkt bei Cardmarket |
| `sealed.ts` | Art eines versiegelten Produkts und sein Bild bei TCGplayer |
| `names.ts` | trennt Zusätze wie „(Parallel)“ vom Kartennamen |
| `plain-text.ts` | macht aus dem Kartentext lesbaren Text |
| `tcgplayer.ts` | Kartenbilder und Links zu den Shops |

## 1. Die Nummern des Spiels finden

Drei Nummern verbinden die Quellen miteinander:

- **Kategorie bei tcgcsv.com:** steht in <https://tcgcsv.com/tcgplayer/categories> als `categoryId`. One Piece hat 68.
- **Spiel bei Cardmarket:** Magic 1, Yu-Gi-Oh! 3, Pokémon 6, Digimon 17, One Piece 18, Lorcana 19, Star Wars
  Unlimited 21, Riftbound 22, Cyberpunk 23, Gundam 24.
- **Set:** heißt bei TCGplayer Gruppe und bei Cardmarket Edition. Dafür gibt es ein Werkzeug.

Alle Gruppen anzeigen:

```
node src/games/lib/find-sets.ts 68
```

Zu einzelnen Gruppen die Edition suchen:

```
node src/games/lib/find-sets.ts 68 18 3188
```

```
OP01: Romance Dawn: 154 Karten bei TCGplayer
  Edition 5229:  94 % gleiche Namen, Preise typisch um Faktor 1,5 anders, 159 Produkte, zum Beispiel 690368
  Edition 5484:  94 % gleiche Namen, Preise typisch um Faktor 2,2 anders, 155 Produkte, zum Beispiel 768234
```

**Hier lohnt ein genauer Blick.** Cardmarket führt englische und japanische Karten als eigene Editionen mit denselben
Namen. Ein Fehler fällt später kaum auf, nur die Preise sind falsch. TCGplayer führt in dieser Kategorie englische
Karten, deshalb passt die Edition, deren Preise näher liegen. Sie steht oben. Sieh zur Sicherheit im Browser nach, die
Seite des Beispielprodukts nennt die Edition: `https://www.cardmarket.com/de/OnePiece/Products?idProduct=690368`

## 2. `src/games/onepiece/meta.ts`

```ts
import type { GameMeta } from '#shared/game.ts';

export const meta: GameMeta = {
  id: 'onepiece',
  name: 'One Piece',
  languages: [{ code: 'en', name: 'Englisch', short: 'EN' }],
  facets: [
    {
      id: 'colors',
      label: 'Farbe',
      kind: 'options',
      values: { Red: 'Rot', Green: 'Grün', Blue: 'Blau', Purple: 'Lila', Black: 'Schwarz', Yellow: 'Gelb' },
    },
    { id: 'cost', label: 'Kosten', kind: 'number' },
    { id: 'power', label: 'Stärke', kind: 'number' },
    { id: 'types', label: 'Zugehörigkeit', kind: 'options' },
  ],
  categories: { leader: 'Anführer', character: 'Charakter', event: 'Ereignis', stage: 'Ort' },
  attribution: [
    { label: 'Kartendaten und Bilder: TCGplayer über tcgcsv.com', url: 'https://tcgcsv.com' },
    { label: 'Preise: Cardmarket', url: 'https://www.cardmarket.com/de/OnePiece' },
  ],
  requests: [
    { host: 'tcgcsv.com', about: 'One-Piece-Karten und Dollarpreise.' },
    { host: 'downloads.s3.cardmarket.com', about: 'Die Preis- und Produktlisten von Cardmarket, immer im Ganzen.' },
    { host: 'tcgplayer-cdn.tcgplayer.com', about: 'One-Piece-Bilder.' },
  ],
  notice: 'Kartei ist ein privates Werkzeug und steht in keiner Verbindung zu Bandai, Shueisha oder Toei Animation.',
};
```

- `id` steht in jedem Schlüssel und darf sich nie ändern.
- Jeder Eintrag in `facets` wird zu einem Filter. `option` steht für einen Wert, `options` für mehrere, `number` für eine
  Zahl und `flag` für Ja oder Nein. Die Werte dazu liefert `attrs` in `catalog.ts`, unter derselben `id`.
- `values` übersetzt Werte. Was fehlt, erscheint so, wie es in den Daten steht.
- `requests` nennt jede Adresse, die der Server für das Spiel aufruft, und was er dort holt. Die App zeigt das unter
  „Quellen und Hinweise“. Ein Test meldet nur Adressen, die bei gar keinem Spiel stehen.

## 3. `src/games/onepiece/catalog.ts`

```ts
import { priceKey } from '#server/db/catalog-writer.ts';
import type { CardText } from '#shared/card.ts';
import { cardmarketSingles } from '../lib/cardmarket.ts';
import { splitAdditions } from '../lib/names.ts';
import { knownPairs, pairByRank } from '../lib/pairing.ts';
import { plainText } from '../lib/plain-text.ts';
import { tcgcsvClient } from '../lib/tcgcsv.ts';
import type { CatalogSource } from '../types.ts';

/** One row per set: group at TCGplayer and the English expansion at Cardmarket. */
const SETS = [
  { code: 'OP01', name: 'Romance Dawn', series: 'Booster', group: 3188, expansion: 5229 },
  { code: 'OP16', name: 'The Time of Battle', series: 'Booster', group: 24664, expansion: 6457 },
  { code: 'ST30', name: 'Starter Deck EX: Luffy & Ace', series: 'Starter Decks', group: 24678, expansion: 6608 },
];

/** TCGplayer's code, full name and rank. The higher, the rarer. */
const RARITIES: Record<string, [name: string, rank: number]> = {
  C: ['Common', 1],
  UC: ['Uncommon', 2],
  R: ['Rare', 3],
  L: ['Leader', 4],
  SR: ['Super Rare', 5],
  SEC: ['Secret Rare', 6],
  TR: ['Treasure Rare', 7],
};

/** Additions that belong to the name and do not mark a version of the card. */
const PART_OF_NAME = new Set(['Daz.Bonez', 'Bentham', 'Galdino']);

const listOf = (text = ''): string[] => text.split(';').filter(Boolean);

export const catalog: CatalogSource = {
  revision: 1,
  minPrints: 250,
  version: (io) => tcgcsvClient(io, 68).version(),
  load: async (io, out) => {
    const client = tcgcsvClient(io, 68);
    const market = await cardmarketSingles(io, { game: 18, alt: '-foil' });
    const known = knownPairs(io);
    const groups = new Map((await client.groups()).map((group) => [group.id, group]));

    for (const [i, set] of SETS.entries()) {
      io.progress(i / SETS.length, `Karten werden geladen: ${set.name}`);
      const setKey = `onepiece/${set.code}`;
      const texts: Record<string, CardText> = {};
      const released = groups.get(set.group)?.released;
      out.set({ key: setKey, lang: 'en', name: set.name, code: set.code, series: set.series, released });

      const singles = (await client.products(set.group)).filter((product) => product.attributes.has('Number'));
      for (const [number, products] of Map.groupBy(singles, (product) => product.attributes.get('Number')!)) {
        // Several products with one number are versions of one card. The one without an addition is the regular one.
        const versions = products
          .map((product) => {
            const { name, additions } = splitAdditions(product.name);
            const own = additions.filter((text) => PART_OF_NAME.has(text)).map((text) => `(${text})`);
            const label = additions.filter((text) => !PART_OF_NAME.has(text) && !/^\d+$/.test(text)).join(', ');
            return { product, name: [name, ...own].join(' '), label };
          })
          .sort((a, b) => Number(a.label !== '') - Number(b.label !== '') || a.product.id - b.product.id);
        const { product, name } = versions[0]!;
        const { attributes } = product;
        const [rarity, rarityRank] = RARITIES[attributes.get('Rarity') ?? ''] ?? [attributes.get('Rarity') ?? null, 0];
        const key = `${setKey}/${number}`;

        // For this game Cardmarket's names contain the number, so every number is paired on its own.
        const { pairs, problem } = pairByRank(
          versions.map((version) => ({
            id: priceKey(key, String(version.product.id)),
            number,
            name: `${version.name} (${number})`,
            rarityRank,
            usd: version.product.finishes[0]?.usd ?? null,
          })),
          market.filter((offer) => offer.expansion === set.expansion && offer.name.includes(`${number})`)),
          known,
        );
        if (problem) io.note(`${set.name}, ${name} ${number}: ${problem}`);

        const offer = pairs.get(priceKey(key, String(product.id)));
        const cost = attributes.get('Cost');
        const power = attributes.get('Power');
        out.print({
          key,
          setKey,
          langs: ['en'],
          name,
          number,
          rarity,
          rarityRank,
          category: attributes.get('CardType')?.toLowerCase(),
          image: String(product.id),
          attrs: {
            colors: listOf(attributes.get('Color')),
            types: listOf(attributes.get('Subtypes')),
            ...(cost && { cost: Number(cost) }),
            ...(power && { power: Number(power) }),
          },
          group: `onepiece/${number}`,
          refs: { tcgplayer: product.id, ...(offer && { cardmarket: offer }) },
          variants: versions.map((version) => {
            const id = String(version.product.id);
            const found = pairs.get(priceKey(key, id));
            return {
              key: id,
              label: version.label || 'Normal',
              image: id,
              price: {
                ...(found && { cardmarket: { product: found, alt: false } }),
                tcgplayer: { product: version.product.id, sub: version.product.finishes[0]?.sub ?? 'Normal' },
              },
            };
          }),
        });
        const text = plainText(attributes.get('Description') ?? '');
        texts[key] = {
          facts: [],
          blocks: text ? [{ kind: 'text', title: null, cost: null, value: null, text }] : [],
        };
      }
      out.text(setKey, texts);
    }
  },
};
```

Darauf kommt es an:

- **Schlüssel bleiben für immer.** Die Sammlung merkt sich Karten nur über `key`. Nimm Set und Nummer, nie eine
  Position in einer Liste. Muss sich ein Schlüssel doch ändern, melde es mit `out.moved(alt, neu)`.
- **`image` ist der Name des Bildes.** Erlaubt sind A bis Z, a bis z, Ziffern, `-` und `_`, höchstens 100 Zeichen. Sonst
  bricht der Import ab. Kein anderes Spiel darf denselben Namen verwenden, weil die Kartenerkennung ein Bild nur daran
  wiedererkennt. Produktnummern von TCGplayer passen. Bei anderen Quellen stellst du die `id` des Spiels voran. Bilder von
  Karten im Querformat dürfen quer sein, Kartei zeigt sie ganz.
- **Lieber kein Preis als ein falscher.** `pairByRank` ordnet nur zu, wenn Anzahl, Namen und Preise zusammenpassen. Sonst
  bleibt die Karte ohne Cardmarket-Preis, und `io.note` zeigt den Grund in der App unter „Daten und Preise“.
- **Was nur fehlt, wird nachgeholt.** Lässt sich etwas Entbehrliches gerade nicht laden, zum Beispiel eine Liste mit
  Bildern, melde es mit `io.incomplete`. Der Katalog gilt trotzdem, und Kartei liest ihn am nächsten Tag neu ein. Fehlt
  etwas Wichtiges, lass den Import scheitern, dann bleibt der alte Katalog.
- **Zuordnungen bleiben bestehen.** `knownPairs` liefert die bisherigen. Sie gelten weiter, solange es das Produkt unter
  diesem Namen gibt.
- `revision` erhöhst du, wenn das Modul aus derselben Quelle etwas anderes macht, zum Beispiel andere Namen. Nur dann
  lesen bereits installierte Apps den Katalog nach dem Update neu ein, obwohl sich die Quelle nicht geändert hat. Gibt es
  Dateien mit eigenen Korrekturen, gehört ihre Prüfsumme dazu, wie in `src/games/cyberpunk/catalog.ts`.
- `minPrints` schützt die Sammlung: Liefert eine Quelle weniger Karten, bleibt der alte Katalog. Setze die Zahl knapp
  unter die echte Anzahl.
- `released` ist der Tag, an dem das Set erschienen ist. Die neuesten Sets stehen in der App zuerst, und in dieser
  Reihenfolge liest die Kartenerkennung neue Bilder ein. `series` ist die Überschrift, unter der ein Set in der Liste
  steht. Ohne sie heißt sie „Weitere Sets“.
- `label`, `finish` und `edition` einer Variante zeigt die App so, wie sie im Katalog stehen, also gehören sie auf Deutsch
  hinein. Nach `finish` und `edition` kann man filtern, zum Beispiel nach „Holo“ und „1. Edition“.
- `alt` wählt die Preisspalte bei Cardmarket. Bei One Piece stehen alle Preise in der normalen Spalte. Bei Spielen, die
  Foil getrennt führen, entscheidet `inSecondColumn` aus `cardmarket.ts`.

Bei One Piece steht die Kartennummer im Produktnamen von Cardmarket, deshalb wird jede Nummer für sich zugeordnet. Fehlt
sie, übergib `pairByRank` alle Karten eines Sets auf einmal, vollständig und in der Reihenfolge der Nummern. So macht es
`src/games/cyberpunk/catalog.ts`.

### Displays, Booster und andere versiegelte Produkte

Ein Spiel kommt auch ohne sie aus. Sollen sie dabei sein, gehört ans Ende von `load`:

```ts
    for (const { id, name, type, expansion } of await cardmarketSealed(io, 18)) {
      const set = SETS.find((row) => row.expansion === expansion);
      if (!set) continue;
      out.print({
        key: `onepiece/products/${id}`,
        setKey: `onepiece/${set.code}`,
        product: type,
        langs: ['en'],
        name,
        aka: searchWords(type),
        refs: { cardmarket: id },
        variants: [productVariant(type, { cardmarket: { product: id, alt: false } })],
      });
    }
```

Dafür kommen `cardmarketSealed` aus `../lib/cardmarket.ts`, `productVariant` aus `../lib/sealed.ts` und `searchWords`
aus `#shared/products.ts` dazu.

- **`product` macht aus dem Eintrag ein Produkt,** ohne ist es eine Karte. Ein Produkt hat eigene Zustände, aber
  weder Nummer noch Seltenheit noch Grading. Bei „x von y Karten“, bei `minPrints` und in der Kartenerkennung zählt es
  nicht. Alle Arten stehen in `src/shared/products.ts`.
- **Der Schlüssel nennt kein Set.** Neue Produkte stehen oft in der Liste, bevor jemand ihr Set eingetragen hat.
  Zieht eines später um, bleibt es in der Sammlung dasselbe.
- Münzen, Kartenposten und Sets aus Einzelkarten lässt `cardmarketSealed` weg. Die Preise kommen von selbst, sie
  stehen in derselben Datei wie die der Karten.
- Die Bilder liegen bei TCGplayer. `pairOffers` aus `sealed.ts` findet dort das Produkt mit demselben Namen, wenn es
  genau eines ist. `src/games/cyberpunk/products.ts` zeigt das, und auch, wohin Produkte ohne Set gehören.
- Bei tcgcsv.com ändert sich `version` jeden Tag, deshalb kommen neue Produkte mit dem nächsten Import von selbst.
  Ändert sie sich bei einer anderen Quelle nur mit neuen Karten, gehört `sealedVersion` aus `cardmarket.ts` dazu.

## 4. `src/games/onepiece/index.ts`

```ts
import { productLinks, tcgplayerImage } from '../lib/tcgplayer.ts';
import type { GameModule } from '../types.ts';
import { catalog } from './catalog.ts';
import { meta } from './meta.ts';

const plain = (text: string): string => text.toUpperCase().replace(/[^A-Z0-9]/g, '');

export const onepiece: GameModule = {
  meta,
  catalog,
  prices: { cardmarket: { game: 18, alt: '-foil' }, tcgplayer: { categories: [68], load: 'missing' } },
  scan: {
    // Lower right corner, printed horizontally.
    region: { x0: 0.5, x1: 1.1, y0: 0.85, y1: 1.1, width: 960, turn: 0 },
    fitNumber: (number, lines) => (lines.some((line) => plain(line).includes(plain(number))) ? 1 : 0),
    readsLanguage: false,
  },
  imageUrl: tcgplayerImage,
  cardLinks: ({ refs }) => productLinks('OnePiece', refs),
};
```

- `load: 'missing'` holt Dollarpreise nur für eigene Karten ohne Cardmarket-Preis, `'always'` jeden Tag alle. Bei vielen
  Sets ist `'missing'` richtig.
- `region` ist der Bereich mit der Kartennummer: von 0 bis 1 über Breite und Höhe der Karte, etwas Rand darf dabei sein.
  `turn` dreht schrägen Text gerade. Die Werte im Beispiel sind geschätzt und nicht mit Fotos geprüft.
- `fitNumber` sagt, wie gut der gelesene Text zur Nummer passt: 1 genau, 0 gar nicht.
- `imageUrl` nennt die Adresse eines Kartenbilds. Sie muss mit `https:`, `http:` oder `data:` beginnen, denn Dateien auf
  dem Server liest Kartei so nicht.

## 5. Die eine Zeile

In `src/games/index.ts` das Spiel einbinden und in die Liste schreiben:

```ts
import { onepiece } from './onepiece/index.ts';

export const GAMES: readonly GameModule[] = [pokemon, cyberpunk, onepiece];
```

## 6. Ausprobieren

Zuerst nur den Import, ohne die App und ohne deine Sammlung zu berühren:

```
node src/games/lib/probe.ts onepiece
```

```
Hinweis: Romance Dawn, Otama OP01-006: Anzahl der Karten bei Cardmarket: 2, erwartet: 1.
263 Karten aus 3 Sets übernommen.
14.256 Preise vom 29.12.2026 übernommen.

Karten  Varianten  mit Produkt  mit Preis  Set
   125        155          154        154  The Time of Battle
   121        154          150        150  Romance Dawn
    17         34           34         34  Starter Deck EX: Luffy & Ace
```

Danach folgen die teuersten Karten. Vergleiche einige davon mit Cardmarket, denn dort schadet ein Fehler am meisten.
Hat das Spiel keine Preise von Cardmarket, stehen in beiden Listen die Produkte und Preise von TCGplayer.

- **Einzelne Hinweise sind normal.** Hier führt Cardmarket von Otama zwei Produkte und TCGplayer nur eines.
- **Betrifft ein Hinweis Namen,** gehört meist ein Zusatz zum Namen, wie bei „Mr.1 (Daz.Bonez)“. Dafür ist
  `PART_OF_NAME` da.
- **Hat ein Set gar keine Produkte,** stimmt die Nummer der Edition nicht.

Daten von tcgcsv.com liegen danach in `data/probe` und werden höchstens einmal am Tag neu geholt. Den Ordner kannst du
jederzeit löschen.

Dann die ganze App starten und <http://localhost:5173> öffnen:

```
npm run dev
```

Beim ersten Start lädt sie die Kataloge aller Spiele. Prüfe Suche, Filter und eine Karte mit mehreren Varianten.

**Der Scan kommt zuletzt.** Er erkennt eine Karte erst, wenn dein Server ihr Bild eingelesen hat. Das geschieht nach dem
Laden des Katalogs und dann jeden Tag von selbst, jedes Mal mit höchstens 1.000 Bildern und den neuesten Sets zuerst. Ein
großes Spiel braucht also mehrere Tage. Den Stand zeigt „Neue Kartenbilder“ unter „Mehr“, „Daten und Preise“, und mit
„Jetzt ausführen“ beginnt dort gleich der nächste Lauf. Prüfe den Scan danach mit ein paar eigenen Karten.

## 7. Absichern und einchecken

Schreib neben `catalog.ts` eine Datei `catalog.test.ts` mit wenigen erfundenen Karten. `fakeSource` aus
`src/games/lib/testing.ts` ersetzt dabei das Internet, `src/games/cyberpunk/catalog.test.ts` ist die Vorlage. Dann:

```
npm run check
```

Geht es nur um Abstände, Umbrüche oder die Reihenfolge der Importe, hilft `npm run format`. Läuft alles durch, kannst du
den Ordner und die Zeile einchecken.

**Nicht ins Projekt gehören** heruntergeladene Daten, Kartenbilder, Kartentexte und Zugangsdaten. Der Ordner `data` ist
deshalb ausgenommen. Nutze nur Quellen, die ihre Daten zum Herunterladen anbieten, und lies keine Webseiten aus.

## Neues Set für Cyberpunk

Neue Sets meldet die App unter „Daten und Preise“: „TCGplayer-Gruppe … noch keinem Set zugeordnet“ oder
„Cardmarket-Edition … ist noch unbekannt“. Die Karten sind dann schon da, nur ohne Preis, und die versiegelten Produkte
stehen unter „Sonderprodukte“. So bekommen sie ihren Platz:

1. `node src/games/lib/find-sets.ts 92 23 <Gruppe>` zeigt die passende Edition. Gibt es ein Set in zwei Auflagen, haben
   beide dieselben Namen und oft ähnliche Preise. Dann entscheidet die Produktseite.
2. Einen Eintrag in `src/games/cyberpunk/sets.json` ergänzen:

   ```json
   {
     "code": "MS02-BUR",
     "run": "retail",
     "name": "Edgerunners: Burn Bright",
     "series": "Block B",
     "langs": ["en"],
     "groups": [{ "id": 24982 }],
     "expansion": 6962
   }
   ```

   `code` steht am linken Rand der Karte, `run` ist `beta`, `retail` oder `promo`. Enthält eine Gruppe mehrere Sets,
   grenzen `from` und `to` die Nummern ein. `code` und `run` sind Teil des Schlüssels und bleiben danach, wie sie sind.
3. `node src/games/lib/probe.ts cyberpunk` zeigt das Ergebnis.

Karten und Produkte, die schon in der Sammlung sind, ziehen beim nächsten Import von selbst um.

Fehler in den Daten und einzelne Zuordnungen stehen in `src/games/cyberpunk/overrides.json`, immer mit dem Grund. Unter
`pairs` steht links die Produktnummer bei Cardmarket und bei `print` der Schlüssel der Karte.

Falsche und fehlende Cardmarket-Nummern von Pokémon-Karten stehen in `src/games/pokemon/overrides.json`.

Versiegelte Produkte eines neuen Pokémon-Sets finden ihren Platz von selbst: vor dem Erscheinen über ihre Namen, danach
über die Karten, die bei Cardmarket in derselben Edition stehen. Gibt es dort keine und landen die Produkte falsch,
bekommt die Edition eine Zeile in `src/games/pokemon/expansions.json`. Was eine Trainer-Box oder ein Booster auf Deutsch
heißt, steht in `src/games/pokemon/product-names.ts`.

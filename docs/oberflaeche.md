# Oberfläche

Leitfaden für alles, was man sieht. Neue Ansichten entstehen aus den Bausteinen in `src/web/ui`; alle zusammen zeigt
`http://localhost:5173/gallery.html` bei laufendem `npm run dev`.

## Idee

Die App ist eine Kartei. Alles, was man liest oder ausfüllt, steht auf einer weißen **Karteikarte**. Ihre **rote Linie**
trennt die Sache von den Einzelheiten, ihre **blaue Lineatur** trennt Zeilen und ist zugleich das Raster der Diagramme.
**Reiter** wählen aus oder ordnen: Zeiträume an der Oberkante einer Karte, die Bereiche der App als Hängeregister am
unteren Rand, die Sets einer Sammlung als Trennblätter. Hintergrund ist das Grau eines Karteischranks (RAL 7035), dunkel
Anthrazit (RAL 7016).

Auffallen darf genau das: Karte, Linie, Reiter. Alles andere bleibt ruhig.

- **Farbe** hat eine Bedeutung. Königsblau (`--pen`) heißt antippbar oder Diagramm. Grün und Rot (`--gain`, `--loss`)
  sind Gewinn und Verlust und stehen nie ohne Vorzeichen und Pfeil. Die rote Linie (`--margin`) ist nur Linie. Farben
  kommen ausschließlich aus `src/web/ui/tokens.css`, dort stehen auch die dunklen Werte.
- **Schrift:** `--font-label` (Sofia Sans Condensed) für Überschriften, Reiter und Beträge, sonst die Systemschrift.
  Größen nur aus `--size-*`. In Spalten `font-variant-numeric: tabular-nums`.
- **Keine** Versalien-Etiketten über Überschriften, keine mit Mittelpunkt verbundenen Aufzählungen, keine Pfeile in
  Knopftexten, keine Schattenkarten in Schattenkarten, keine Verläufe als Schmuck, keine Emojis.
- **Bewegung** antwortet auf eine Handlung. Nichts bewegt sich von selbst, nichts blendet beim Laden ein. Nur
  `transform` und `opacity`, Kurve `var(--ease)`.

## Bausteine

| Datei | Bausteine | Wofür |
| --- | --- | --- |
| `Screen` | `Screen` | Rahmen jeder Ansicht: Titel, Zurück, Knöpfe rechts oben, `pinned` für Suche und Filter |
| `Paper` | `Paper`, `TabbedPaper` | Karteikarte, mit Titel und roter Linie oder mit Reitern |
| `List` | `List`, `Row` | Zeilen auf einer Karte; `to` öffnet eine Ansicht, `onClick` tut etwas anderes |
| `CardRow` | `CardRow` | Zeile mit Kartenbild, Name, Sprache und Nummer |
| `Choice` | `Choices`, `Choice` | Zeilen zum Ankreuzen, mit `name` nur eine davon |
| `fields` | `Fields`, `Field` mit `TextField`, `TextArea`, `MoneyField`, `NumberField`, `DateField`, `Select`, `Segmented`, `Switch`, `Stepper`; `SearchField` | Formulare als ausgefüllte Karte |
| `Button` | `Button`, `IconButton` | Pro Ansicht höchstens ein `primary` |
| `Chip` | `Chip`, `Chips` | Filter und schnelle Auswahl |
| `Sheet` | `Sheet`, `SheetFooter`, `ConfirmSheet` | Blatt von unten, am Desktop von rechts oder in der Mitte; `SheetFooter` hält den Hauptknopf sichtbar |
| `Toaster` | `toast` | Kurze Rückmeldung, mit „Rückgängig“ statt Nachfrage |
| `fileAway` | `fileAway` | Karte fliegt in den Reiter „Sammlung“, nachdem sie hinzugefügt wurde |
| `CardPicture` | `CardPicture`, `pictureUrl` | Kartenbild in echten Maßen, leer als Karteikarte |
| `Price` | `Amount`, `Change`, `PriceNote`, `FLAGS` | Beträge, Veränderungen, Herkunft und Hinweise |
| `LangBadge` | `LangBadge` | Sprache in zwei Buchstaben |
| `SwipeRow` | `SwipeRow` | Zusätzliche Wischaktionen, die es auch woanders gibt |
| `states` | `EmptyState`, `ErrorState`, `Waiting` | Leer, Fehler, dauert länger |
| `chart` | `HistoryChart`, `BarList` | Verlauf und Vergleich |

Symbole: `import { PlusIcon } from '@phosphor-icons/react/Plus'`. Nie aus `@phosphor-icons/react`, das lädt alle 3000.

Bausteine, die mehrere Bereiche brauchen, aber mehr wissen als `ui`:

| Ordner | Bausteine | Wofür |
| --- | --- | --- |
| `features/entry` | `AddSheet`, `EditSheet`, `EntryForm`, `CardHead`, `SaveBar`, `useDraft` | Hinzufügen und Bearbeiten: Variante, Zustand, Stückzahl, Kauf, Lagerort |
| `features/filter` | `FilterBar`, `FilterSheet`, `useReportFields`, `fieldSections` | Filter für alles, was eine `ReportConfig` hat, und geordnete Feldlisten |
| `features/catalog` | `useCardSearch`, `SearchBox`, `SearchResults`; `ManualCardForm` | Karten im Katalog suchen, als Ansicht oder in einem Blatt; Karten, die der Katalog nicht kennt |
| `features/reports/link` | `reportPath(config)` | Öffnet die Auswertung mit genau diesem Filter |

Styles stehen in CSS-Modulen neben der Komponente. Ein Baustein, der etwas nicht kann, wird erweitert und nicht
nachgebaut.

## Navigation

Alles in `src/web/app/router.ts`. Jede Ansicht und jedes Blatt ist ein Schritt im Verlauf des Browsers. Dadurch schließt
die Wischgeste vom linken Rand immer genau das Oberste.

- `<Link to>` und `router.push(path)` öffnen eine Ansicht, `cardPath(key)` baut die Adresse einer Karte.
- `const edit = useSheet<Daten>('name')`, dazu `<Sheet sheet={edit} title="…">{(daten) => …}</Sheet>` und
  `edit.open(daten)`. Die Daten müssen klein und serialisierbar sein, am besten nur eine Id. Ein zweites `open` auf
  demselben Blatt führt darin eine Seite tiefer, mit Zurück-Knopf; `title` darf deshalb eine Funktion der Daten sein.
- Ansichten stehen in `src/web/app/routes.tsx` und bekommen die Teile der Adresse als Props.
- Die Seite selbst scrollt, nie ein innerer Bereich. Lange Listen: `useWindowVirtualizer` mit
  `initialOffset: router.scrollOf(place)`, damit Zurück an derselben Stelle landet.
- `useKept` behält Filter und Ähnliches, solange die Ansicht im Verlauf liegt. `usePreference` merkt sich eine
  Einstellung auf dem Gerät.

## Daten

- `useCollection()` liefert alle Einträge aus dem Speicher, auch offline. Filtern, sortieren und gruppieren passiert auf
  dem Gerät mit `src/shared/report`.
- Änderungen nur über `src/web/app/changes.ts`. Danach `toastWithUndo('…', ergebnis)`.
- Knöpfe, die mit dem Server sprechen: `const [isSaving, run] = useAction()` und `onClick={() => run(speichern)}`. Das
  fängt Doppeltipps ab und zeigt Fehler an.
- Abfragen stehen in `src/web/app/queries.ts`: `collectionQuery`, `historyQuery`, `printQuery`, `scansQuery`,
  `reportsQuery`, `statusQuery`.
- Namen: `cardName(karte)` in Listen, `fullCardName` mit dem gedruckten Namen in Klammern, wo Platz ist, ebenso
  `setName` und `fullSetName` (`src/shared/names.ts`).
- `useGame(id)`, `useSettings()`, `saveSettings()` stehen in `src/web/app/queries.ts`. Was zwischen den Spielen
  verschieden ist, kommt immer aus `GameMeta`, nie aus einer Abfrage auf `'pokemon'`.
- Fehlertexte vom Server sind deutsch und fertig: `messageOf(error)`.
- `holdUpdates()` verhindert, dass eine neue App-Version mitten in einer Aufgabe lädt. Offene Blätter tun das von selbst.

## iPhone

- Tippflächen mindestens 44 × 44 Punkte, Eingaben mindestens 16 Pixel Schrift. Beides bringen die Bausteine mit.
- `100dvh`, nie `100vh`. Abstand nach unten über `var(--bottom-inset)`.
- Hover nur in `@media (hover: hover) and (pointer: fine)`, gedrückt über `:active`.
- Kein `alert`, `confirm`, `window.print`. `crypto.randomUUID`, Kamera, Teilen und Service Worker gibt es nur mit HTTPS;
  ohne muss die Ansicht trotzdem funktionieren.
- `view-transition-name` nur für einzelne kleine Elemente, nie für Listen.

## Desktop

Ab 1024 Pixel Breite (`useWide()`): Seitenleiste statt Reiterleiste, Blätter erscheinen rechts neben dem Inhalt, Zeilen
sind dichter. Dieselben Ansichten und Adressen, aber mit Tabellen, Mehrfachauswahl und Tastatur, wo es hilft.

## Worte

Deutsch, geduzt, kurze Sätze, keine Fachwörter. Ein Knopf sagt, was passiert, und heißt überall gleich: „In die
Sammlung“, „Speichern“, „Löschen“, „Rückgängig“. Fehler sagen, was los ist und was man tun kann. Leere Listen sagen, wie
sie sich füllen. Ein fehlender Preis heißt „kein Preis“ und nie 0 €. Gezählt wird in „Karten“ (Stücke), verschiedene
Karten heißen „verschiedene Karten“.

## Prüfen

- `KARTEI_LOGIN=Demo:demo-passwort node tools/browser.ts sammlung` fotografiert eine Ansicht auf Telefon und Desktop, hell
  und dunkel, nach `.look/`. Mit `--webkit` nimmt es die Engine von Safari; unter Windows zeigt die keine
  Kartenbilder, weil ihr AVIF fehlt. Für ganze Abläufe gibt `openApp(adresse, { size, theme, engine })` eine Seite von
  Playwright zurück.
- `node tools/demo/seed.ts <Datenordner>` füllt einen Ordner mit Katalog mit einer Beispielsammlung.
  `node tools/demo/server.ts <Datenordner> --port 4300 --web 5300` startet Kartei darauf, ohne etwas herunterzuladen;
  Aufgaben und Kartenerkennung sind dabei nur gespielt.
- Tests benutzen `src/web/testing.tsx`: `show(<Ansicht />)`, `fakeServer({ 'GET /api/…': antwort })`,
  `setCollection(zeilen)`, `samplePrint()`, dazu `sampleRow()` aus `src/shared/report/sample.ts`.
- Zusätzlich zu prüfen: lange Namen, japanische und chinesische Namen, 0, 1 und 5000 Einträge, fehlende Bilder und
  Preise, Bedienung nur mit Tastatur.

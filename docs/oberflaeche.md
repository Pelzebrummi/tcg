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
| `List` | `List`, `Row` | Zeilen auf einer Karte; `to` öffnet eine Ansicht, `href` eine fremde Seite, `onClick` tut etwas anderes oder vorher noch etwas, `action` ist ein eigener Knopf am Ende der Zeile |
| `CardRow` | `CardRow` | Zeile mit Bild, Name, Sprache und der Nummer, falls es eine gibt |
| `Choice` | `Choices`, `Choice` | Zeilen zum Ankreuzen, mit `name` nur eine davon |
| `fields` | `Fields`, `Field` mit `TextField`, `TextArea`, `MoneyField`, `NumberField`, `DateField`, `Select`, `Segmented`, `Switch`, `Stepper`; `SearchField` | Formulare als ausgefüllte Karte |
| `form` | `goToNextField`, `goToProblem` | Eingabetaste springt ins nächste leere Feld, nach einem Fehler steht der Cursor im falschen Feld |
| `Button` | `Button`, `IconButton` | Pro Ansicht höchstens ein `primary` |
| `Chip` | `Chip`, `Chips` | Filter und schnelle Auswahl |
| `Sheet` | `Sheet`, `SheetFooter`, `useCloseSheet`, `ConfirmSheet` | Blatt von unten, am Desktop von rechts oder in der Mitte, mit `shape="large"` fast so groß wie das Fenster, wo man genau hinsehen muss: links das Bild, rechts in `--large-side` die Angaben; `SheetFooter` hält den Hauptknopf sichtbar |
| `Toaster` | `toast` | Kurze Rückmeldung, mit „Rückgängig“ statt Nachfrage, auch über Strg+Z. Unter dem Zeiger oder mit dem Fokus bleibt sie stehen, mit `stays` am Desktop eine Minute |
| `fileAway` | `fileAway` | Karte fliegt in den Reiter „Sammlung“, nachdem sie hinzugefügt wurde |
| `CardPicture` | `CardPicture`, `pictureUrl` | Kartenbild in echten Maßen, leer als Karteikarte. Ein großes zeigt zuerst das kleine aus der Liste und behält es ohne Verbindung. Eine Karte im Querformat trägt `data-landscape`: In Listen liegt sie in der Mitte ihres Platzes, um eine große nimmt der Platz mit `:has([data-landscape])` ihre Form an. Ein versiegeltes Produkt (`product`, im Dokument `data-product`) steht immer ganz und ungedreht auf weißem Grund |
| `Price` | `Amount`, `Change`, `PriceNote`, `GRADED_NOTE` | Beträge, Veränderungen und Herkunft, der Satz zu gegradeten Karten; Namen und Erklärungen der Hinweise stehen in `PRICE_FLAGS` in `src/shared/valuation.ts` |
| `HeroAmount` | `HeroAmount` | Der eine große Betrag einer Karteikarte, wird kleiner statt umzubrechen |
| `LangBadge` | `LangBadge` | Sprache in zwei Buchstaben |
| `SwipeRow` | `SwipeRow` | Zusätzliche Wischaktionen, höchstens eine Zeile ist offen. Tastatur und Bildschirmvorleser übergehen sie, deshalb gibt es jede auch auf der Seite dahinter |
| `Steady` | `Steady` | Was man darin ankreuzt, bleibt unter dem Finger, auch wenn darüber eine Liste mitwächst |
| `Progress` | `Progress` | Schmaler Balken für einen Anteil; die Zahlen stehen daneben |
| `states` | `EmptyState`, `ErrorState`, `Waiting` | Leer, Fehler, dauert länger |
| `chart` | `HistoryChart`, `BarList`, `BarRow` | Verlauf und Vergleich; `BarRow` ist eine einzelne Zeile für lange Listen |

Symbole: `import { PlusIcon } from '@phosphor-icons/react/Plus'`. Nie aus `@phosphor-icons/react`, das lädt alle 3000.

Bausteine, die mehrere Bereiche brauchen, aber mehr wissen als `ui`:

| Ordner | Bausteine | Wofür |
| --- | --- | --- |
| `features/entry` | `AddSheet`, `EditSheet`, `EntryForm`, `VariantChoice`, `EditionField`, `ProductConditions`, `StateNote`, `CardHead`, `SaveBar`, `useDraft` | Hinzufügen und Bearbeiten: Variante, Sprache, Zustand, Stückzahl, Kauf, Lagerort. Ein Produkt (`product`) bekommt seine eigenen Zustände, und Variante und Grading fallen weg |
| `app/useBack` | `useBack` | Zurück für Ansichten, die man von vielen Stellen öffnet |
| `features/card` | `Caption`, `ValueHead`, `useQuantity` | Set und Nummer unter dem Bild, Wert als Überschrift einer Karteikarte, Stückzahl mit einem Mal speichern |
| `features/filter` | `FilterBar`, `FilterSheet`, `useReportFields`, `fieldSections` | Filter für alles, was eine `ReportConfig` hat, und geordnete Feldlisten |
| `features/catalog` | `useCardSearch`, `useKeptCardSearch`, `SearchBox`, `SearchResults`; `ManualCardForm` | Karten und Produkte im Katalog suchen, in einem Blatt oder als Ansicht, die ihre Suche behält; selbst eintragen, was der Katalog nicht kennt |
| `features/reports/link` | `reportPath(config)` | Öffnet die Auswertung mit genau diesem Filter |

Styles stehen in CSS-Modulen neben der Komponente. Ein Baustein, der etwas nicht kann, wird erweitert und nicht
nachgebaut.

## Navigation

Alles in `src/web/app/router.ts`. Jede Ansicht und jedes Blatt ist ein Schritt im Verlauf des Browsers. Dadurch schließt
die Wischgeste vom linken Rand immer genau das Oberste.

- `<Link to>` und `router.push(path)` öffnen eine Ansicht, `cardPath(key)` baut die Adresse einer Karte,
  `setPath(key)` die eines Sets. Wer nach einer Sprache gesucht hat, gibt sie mit: `cardPath(key, lang)`.
- `const edit = useSheet<Daten>('name')`, dazu `<Sheet sheet={edit} title="…">{(daten) => …}</Sheet>` und
  `edit.open(daten)`. Die Daten müssen klein und serialisierbar sein, am besten nur eine Id. Ein zweites `open` auf
  demselben Blatt führt darin eine Seite tiefer, mit Zurück-Knopf; `title` darf deshalb eine Funktion der Daten sein.
  `edit.exchange(daten)` zeigt darin etwas anderes, zum Beispiel das nächste Foto, ohne neuen Schritt im Verlauf.
- `router.openMode('name')` lässt die Ansicht vorübergehend etwas anderes tun, zum Beispiel mehrere Karten auswählen. Auch
  das ist ein Schritt im Verlauf, und Zurück beendet ihn. Anders als unter einem Blatt scrollt die Seite dabei weiter.
- `router.finish(path, from)` zeigt `path` anstelle einer Ansicht, die ihre Aufgabe erledigt hat, und der Ansicht `from`
  darunter. Zurück führt danach zu keiner von beiden mehr.
- `router.rename(path)` ändert die Adresse der offenen Ansicht, ohne sie neu aufzubauen, für Einstellungen, die in der
  Adresse stehen. `router.backTo(passt, path)` geht über mehrere Schritte zurück zur nächsten Ansicht, die passt.
- Am Telefon merkt sich jeder Reiter, wo man in ihm war (`router.switchTab(path)`). Ein Tipp auf den offenen führt an
  seinen Anfang. `router.tab(path)` beginnt einen Bereich von vorn, wie die Seitenleiste am Desktop.
- Ansichten stehen in `src/web/app/routes.tsx` und bekommen die Teile der Adresse als Props.
- Die Seite selbst scrollt, nie ein innerer Bereich. Lange Listen: `useLongList` mit
  `initialOffset: router.scrollOf(place)`, damit Zurück an derselben Stelle landet. Sind ihre Zeilen verschieden hoch,
  gehört `rememberHeights` dazu, sonst steht dort nach Zurück oder einem Neuladen etwas anderes. Tabellen, die sich
  seitwärts schieben lassen, nehmen `useSideways`.
- Die Karten der Sammlung, auf die man schaut, bleiben mit `useSight`, wo sie sind, auch wenn daneben Einzelheiten
  erscheinen, das Fenster eine andere Breite bekommt oder ein anderes Gerät Karten hinzufügt. Das gilt auch, wenn man
  währenddessen in einer anderen Ansicht war. Beim Drehen zählt, was im alten Fenster zu sehen war: Manche Browser
  verschieben die Seite, bevor sie Bescheid geben, und nennen die neue Höhe vor der neuen Breite. Wer zurückdreht, sieht
  wieder dasselbe wie vorher.
- Wie breit die Seite ist, sagt `document.documentElement.offsetWidth`. `innerWidth` ändert sich auch, wenn jemand die
  Seite mit zwei Fingern vergrößert, und `clientWidth`, wenn ein offenes Blatt die Bildlaufleiste wegnimmt.
- Dreht man die App vom Homescreen ins Hochformat, erscheint die Statusleiste wieder, und iOS verschiebt die Seite um
  deren Höhe. `Screen` nimmt das zurück, sonst wäre der große Titel weggescrollt.
- Wer andere Karten oder eine andere Reihenfolge verlangt, beginnt wieder am Anfang der Liste. Dafür sorgt `useStartOver`.
- Ändert sich eine lange Liste im selben Moment, verschiebt nur `movePage` die Seite. Von jedem anderen Sprung erfährt
  die Liste erst mit dem nächsten Bild, und bis dahin holt sie die Seite an die alte Stelle zurück.
- Wer selbst scrollt, geht immer vor. Was die Seite festhält, hört damit auf, sobald `onScrolling` sich meldet: für den
  Finger, das Rad, die Tasten, die Bildlaufleiste und den Tipp auf den offenen Reiter. Was sie später noch einmal
  verschiebt, wartet mit `atRest`, bis sie steht, und lässt es, wenn man bis dahin irgendetwas anderes getan hat.
  `isMoving` sagt, ob sich die Seite gerade bewegt oder gleich bewegen wird.
- Was beim Scrollen oben stehen bleibt, bekommt `position: sticky; top: var(--covered)`. So viel verdecken Titelleiste
  und `pinned`. Was darunter den Fokus bekommen kann, braucht selbst ein `scroll-margin`, so hoch wie das, was oben und
  unten verdeckt.
- `useKept` behält Filter und Ähnliches, solange die Ansicht im Verlauf liegt, auch wenn iOS die Seite inzwischen neu
  lädt. Der Wert ist sofort behalten, auch wenn die Ansicht im selben Augenblick verschwindet. Mit einem dritten Wert
  gehört er zu einer Sache statt zur Ansicht, zum Beispiel zu einem Foto. `usePreference` merkt sich eine Einstellung auf
  dem Gerät, für alle offenen Fenster dieselbe.

## Daten

- `useCollection()` liefert alle Einträge aus dem Speicher, auch offline. Filtern, sortieren und gruppieren passiert auf
  dem Gerät mit `src/shared/report`. Bekommt das Fenster den Fokus zurück, fragt es, ob ein anderes Gerät etwas geändert
  hat. Was der Server aus der Sammlung ableitet, wird dann mit neu geladen und steht deshalb in `isDerived`.
- Änderungen nur über `src/web/app/changes.ts`. Danach `toastWithUndo('…', ergebnis)`. Lehnt der Server eine Änderung
  ab, ist die Sammlung schon neu geladen, wenn der Fehler kommt.
- Meldungen liegen übereinander, zu sehen ist die neueste. Ist sie weg, kommt eine mit Knopf darunter für den Rest ihrer
  Zeit wieder; mit `isKept` bleibt ihr dafür eine Minute, weil sonst etwas verloren wäre. Mit `waits` erscheint eine
  erst, wenn es an den anderen nichts mehr zu tun gibt. Solange jemand auf den Knopf zeigt oder die App im Hintergrund
  ist, läuft keine Zeit ab. Ein Finger hält sie nur an, solange er darauf liegt, denn er kann die Zeile darunter meinen.
- Spricht der Knopf einer Meldung mit dem Server, gibt `run` das Promise zurück. Bis es erledigt ist, bleibt die Meldung
  stehen, und danach sagt eine neue, was war, etwa „Rückgängig gemacht“. Sonst träfe ein zweiter Tipp die Meldung
  darunter, die dasselbe über die Änderung davor sagen kann.
- Knöpfe, die mit dem Server sprechen: `const [isSaving, run] = useAction()` und `onClick={() => run(speichern)}`. Das
  fängt Doppeltipps ab und zeigt Fehler an. Formulare, in denen etwas verloren gehen kann, nehmen stattdessen
  `const [isSaving, run] = useUnsaved(…)`.
- Ein Formular schließt erst nach der Antwort des Servers, mit `useCloseSheet()`. Bis dahin ist es `inert`, und nach
  einem Fehler steht alles noch da. Mit `seen` schickt es den Stand, den es zeigt. So überschreibt es nichts, was
  inzwischen auf einem anderen Gerät gespeichert wurde.
- Ein Blatt schließt sofort, auch mit Eingaben darin und während es speichert. `useUnsaved` sagt dann, dass nichts
  gespeichert wurde, nennt die Karte und bietet „Zurückholen“ an. Lädt iOS die Seite neu, kommt danach einmal alles
  wieder, was gerade angeboten wurde, dazu das Blatt, das offen war. „Zurückholen“ ersetzt das Blatt, das inzwischen
  offen ist. Sobald dasselbe Formular für dieselbe Karte gespeichert ist, fallen ältere Angebote dafür weg. Fügt es
  eine Karte hinzu (`isNew`), kann aber ein anderes Exemplar gemeint sein: Was schon abgeschickt war, ohne dass eine
  Antwort kam, wird dann weiter angeboten. Mit `useReturned` beginnt das Formular wieder mit dem, was darin stand,
  auch mit seinem Stand; eine Ansicht mit einem Formular behält es mit `useKept`.
- Was ein Formular schickt, geht über `sendOnce(about, …)`, eine neue Karte über `addCard(about, …)`, beide in
  `src/web/app/attempts.ts`. `about` nennt die Karte und den Stand, den das Formular zeigt. Ihn hält das Formular fest,
  wenn es sich öffnet, denn ein neuer Stand macht aus demselben Versuch einen zweiten. So zählt alles nur einmal, auch
  wenn eine Antwort verloren geht und das Formular neu geöffnet wird. Hat jemand nach einer verlorenen Antwort alles
  wieder so gestellt, wie es war, nimmt `takeBackLost(about, …)` zurück, was vielleicht doch angekommen ist. Solange
  niemand weiß, ob etwas angekommen ist, heißt es „Kartei hat nicht geantwortet“.
- Was hier gelöscht wurde (`isDeleted`), braucht keine Meldung mehr: Eine wartende Stückzahl dafür fällt einfach weg,
  und ein Formular darüber wird nicht mehr angeboten (`isOver`).
- Abfragen stehen in `src/web/app/queries.ts`: `collectionQuery`, `historyQuery`, `printQuery`, `scansQuery`,
  `priceHistoryQuery`, `reportsQuery`, `statusQuery`.
- Namen: `cardName(karte)` in Listen, `fullCardName` mit dem gedruckten Namen in Klammern, wo Platz ist, ebenso
  `setName` und `fullSetName` (`src/shared/names.ts`).
- `useGame(id)`, `useSettings()`, `saveSettings()` stehen in `src/web/app/queries.ts`. Was zwischen den Spielen
  verschieden ist, kommt immer aus `GameMeta`, nie aus einer Abfrage auf `'pokemon'`.
- Was erst später vom Server kommt, hat seinen Platz schon vorher. Beim Eintreffen rückt nichts, auch nicht am ersten
  Tag oder nach einem Fehler.
- `saveSettings()` gilt sofort und nimmt die Änderung zurück, wenn der Server sie ablehnt.
- Fehlertexte vom Server sind deutsch und fertig: `messageOf(error)`.
- `holdUpdates()` verhindert, dass eine neue App-Version mitten in einer Aufgabe lädt. Offene Blätter, ein Feld in
  Benutzung und ein eingetippter Suchbegriff tun das von selbst.

## iPhone

- Tippflächen mindestens 44 × 44 Punkte, Eingaben mindestens 16 Pixel Schrift. Beides bringen die Bausteine mit.
- Was man antippt, bleibt unter dem Finger. Wächst darüber etwas mit, hilft `Steady`.
- Was ein Tipp unter sich aufklappt, kommt mit `bringIntoView(element)` in den Blick, und das Angetippte bleibt zu sehen.
  Ein Feld, das ein Schalter hervorholt, bekommt außerdem den Fokus, nur nicht bei `isTouch()`: Dort ginge die Tastatur
  auf.
- Liegt eine vergrößerte Tippfläche mit `z-index` über einer Leiste, wird sie beim Drücken über `color` blasser, nie über
  `opacity`: Sonst fällt sie mitten im Tippen hinter die Leiste, und der Tipp geht verloren.
- `100dvh`, nie `100vh`. Abstand nach unten über `var(--bottom-inset)`.
- Hat eine feste Leiste ein Eingabefeld, hebt `useAboveKeyboard(leiste)` sie über die Tastatur. Seit iOS 27 bliebe sie
  sonst dahinter. Felder in Blättern brauchen nichts, das Blatt weicht selbst aus.
- Am oberen Rand braucht jede Ansicht eine Leiste, die beim Scrollen stehen bleibt, über die ganze Breite geht und einen
  deckenden `background-color` in der Farbe der Seite hat, sie selbst oder ein Element darin, kein Pseudo-Element und
  nichts mit `backdrop-filter`. `Screen` bringt sie mit. Findet iOS 27 vier Pixel unter dem Rand etwas anderes, zeichnet
  es die obersten 105 Pixel weich und den Titel mit. Deshalb beginnt alles, was von oben darüber kommt, erst nach
  8 Pixeln, auch wenn es durchsichtig ist. Über dem Kamerabild genügt eine Farbe, die nichts zeichnet, siehe
  `Viewfinder`.
- Hover nur in `@media (hover: hover) and (pointer: fine)`, gedrückt über `:active`.
- Kein `alert`, `confirm`, `window.print`. `crypto.randomUUID`, Kamera, Teilen und Service Worker gibt es nur mit HTTPS;
  ohne muss die Ansicht trotzdem funktionieren.
- `view-transition-name` nur für einzelne kleine Elemente, nie für Listen.
- `button` und `label` markieren nichts, wenn der Finger ruht. Was man kopieren können soll, also Namen, Nummern und
  Notizen, steht in keinem von beiden.
- Mit „Bewegung reduzieren“ dauern Animationen und Übergänge `0s`. Nichts wiederholt sich, und nichts darf auf ihr Ende
  warten.
- Ein Eingabefeld mit eigener Darstellung bekommt `visually-hidden` und steht direkt in seinem `label`. So liegt es
  unsichtbar über der ganzen Zeile, und die Tastatur bringt sie in den Blick.
- Ein Blatt mit Eingaben und Knopfleiste rollt auf dem quer gehaltenen Telefon als Ganzes, damit man das Feld über der
  Tastatur sieht. Das bringt `Sheet` mit.
- Eine Ansicht mit eigener Knopfleiste über den Reitern setzt `--action-bar` auf deren Höhe, damit Meldungen sie nicht
  verdecken: `:root:has(.leiste) { --action-bar: 72px; }`, mit `clamp()` und `1rem`, wenn die Leiste mit der Schrift
  wächst.
- Ist auf dem Telefon ein Blatt offen, kommen Meldungen von oben und nehmen den Platz seines Titels zwischen „Zurück“
  und „Schließen“ ein, denn unten lägen sie auf Zeilen und Knöpfen. Außer ihrem Knopf lassen sie dort alles durch, damit
  man das Blatt am Titel nach unten ziehen kann. Am Desktop stehen sie neben dem Blatt, in einem
  großen links neben dessen Knöpfen. Beides bringt `Sheet` mit.

### Große Schrift

Die Bedienungshilfen von iOS geben Grundgrößen von 28 bis 53 Pixeln. Dann ist `--large-text` 1px, sonst 0. Die Regeln
dafür stehen in `@container style(--large-text: 1px)` und wirken bei den üblichen Größen nicht.

- Was sonst am Ende einer Zeile steht, rückt in eine eigene darunter und bleibt dort rechts.
- Namen brechen um, feste Höhen werden zu `min-height`. Wörter, die länger sind als die Zeile, brechen von selbst.
- Leisten, die ihren Platz behalten (Kopf, Suche, Filter, Reiter, Knöpfe, Meldungen), nehmen `font-size: var(--size-bar)`.
  Das hört bei 28 Pixeln auf zu wachsen.

## Desktop

Ab 1024 Pixel Breite (`useWide()`): Seitenleiste statt Reiterleiste, Blätter erscheinen rechts neben dem Inhalt, Zeilen
sind dichter. Dieselben Ansichten und Adressen, aber mit Tabellen, Mehrfachauswahl und Tastatur, wo es hilft.

- Die Tastatur wirkt nur auf Karten, die man sieht. Ist die aktive aus dem Blick, beginnen die Pfeiltasten bei der
  ersten sichtbaren, und Entf tut nichts, außer ihre Einzelheiten stehen daneben.
- Ein Doppelklick öffnet die Karte, auf die der erste Klick ging, auch wenn inzwischen etwas anderes unter dem Zeiger
  liegt.
- Wo ein Rand abschneidet, was über ihn ragt, liegt der Rahmen für den Fokus innen: `outline-offset: -3px`.
- Manche vergrößern im Browser nur den Text, und auf dem iPad gilt die Textgröße von iOS. Breiten, in die ein Betrag
  oder ein Wort passen muss, wachsen deshalb mit `1rem`, feste Höhen von Zeilen mit `useLetterSize()`.
- Ein Kontrastdesign von Windows lässt nur seine eigenen Farben zu. Was sonst allein am Hintergrund zu erkennen ist,
  bekommt in `@media (forced-colors: active)` `Highlight` oder einen Rand.

## Worte

Deutsch, geduzt, kurze Sätze, keine Fachwörter. Ein Knopf sagt, was passiert, und heißt überall gleich: „In die
Sammlung“, „Speichern“, „Löschen“, „Rückgängig“. Fehler sagen, was los ist und was man tun kann. Leere Listen sagen, wie
sie sich füllen. Nachgefragt wird nur, wenn sonst etwas verloren ginge. Ein fehlender Preis heißt „kein Preis“ und nie 0
€. Einen Preis, den man nicht wörtlich nehmen soll, kennzeichnen `WorthOf` und `SaveBar` überall gleich. Von welchem Tag
die Preise sind, sagt `pricesFrom`, und es zählt der älteste der Spiele. Gezählt wird in „Karten“ (Stücke), verschiedene
Karten heißen „verschiedene Karten“.

Ein versiegeltes Produkt heißt „Produkt“ und nie „Karte“, hat keine Nummer und wird nicht gegradet. Gezählt wird
getrennt: „12 Karten und 3 Produkte“. Nur wo dafür kein Platz ist, steht „15 Stück“. Wer kein Produkt hat, liest davon
nichts. Die Wörter kommen aus `src/shared/counts.ts` und mit `kindWord` aus `src/shared/products.ts`, nie aus einer
Abfrage in der Ansicht. Spalten und Filter, die nur Karten füllen, lässt `src/shared/report/kind.ts` weg, sobald nur
Produkte zu sehen sind.

## Prüfen

- `KARTEI_LOGIN=Demo:demo-passwort node tools/browser.ts sammlung` fotografiert eine Ansicht auf Telefon und Desktop, hell
  und dunkel, nach `.look/`. Mit `--webkit` nimmt es die Engine von Safari; unter Windows zeigt die keine
  Kartenbilder, weil ihr AVIF fehlt. Für ganze Abläufe gibt `openApp(adresse, { size, theme, engine })` eine Seite von
  Playwright zurück.
- `node tools/demo/seed.ts <Datenordner>` füllt einen Ordner mit Katalog mit einer Beispielsammlung.
  `node tools/demo/server.ts <Datenordner> --port 4300 --web 5300` startet Kartei darauf. Aus dem Internet kommen dabei
  nur Kartenbilder; Aufgaben und Kartenerkennung sind gespielt.
- Tests benutzen `src/web/testing.tsx`: `show(<Ansicht />)`, `fakeServer({ 'GET /api/…': antwort })`,
  `setCollection(zeilen)`, `samplePrint()` und für ein Produkt `sampleBox()`, dazu `sampleRow()` und `sampleProduct()`
  aus `src/shared/report/sample.ts`.
- Auf dem Telefon auch mit 28, 34, 45 und 53 Pixeln Grundgröße prüfen und quer mit 193 Pixeln Höhe, so viel lässt die
  Tastatur übrig. Das Wichtigste davon prüft `tests/e2e/appearance.spec.ts`.
- Zusätzlich zu prüfen: lange Namen, japanische und chinesische Namen, 0, 1 und 5000 Einträge, fehlende Bilder und
  Preise, Bedienung nur mit Tastatur.

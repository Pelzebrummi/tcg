# Versiegelte Produkte: Design

Stand: 2027-01-02. Freigegeben im Gespräch („So bauen“). Ergänzt den [ersten Entwurf](2026-12-29-kartei-design.md), der
versiegelte Produkte noch ausgeschlossen hatte.

## Wozu

Kartei beantwortet, was die Sammlung wert ist. Wer Top-Trainer-Boxen, Displays und andere versiegelte Produkte besitzt,
bekommt bisher nur die halbe Antwort. Produkte lassen sich deshalb genauso suchen, eintragen und auswerten wie Karten,
mit täglichem Preis und Wertverlauf. Das gilt für Pokémon und Cyberpunk.

## Ziele

1. **Suchen:** Dasselbe Suchfeld findet Karten und Produkte, zum Beispiel „Obsidianflammen Display“ oder „ETB 151“.
2. **Eintragen:** Dasselbe Formular, mit eigenen Zuständen. Was der Katalog nicht kennt, lässt sich von Hand eintragen.
3. **Preise:** jede Nacht neu, mit demselben Verlauf und denselben Hinweisen wie bei Karten.
4. **Auswertung:** Gesamtwert, Übersicht, Sammlung, Auswertungen, PDF und CSV enthalten Produkte und lassen sich danach
   filtern und gruppieren.
5. **Nachschub:** Neue Produkte erscheinen von selbst, ohne Update von Kartei.
6. **Erweiterbar:** Auch ein weiteres Spiel bekommt Produkte über seinen Ordner in `src/games`.

## Nicht-Ziele

Münzen, Kartenposten und aus Einzelkarten zusammengestellte Sets. Erkennung von Produkten auf Fotos. Grading. Ein
Zähler, was in einem Display steckt, oder das Öffnen eines Produkts mit Übernahme der gezogenen Karten.

## Was ein Fehlschlag wäre

- Bisherige Einträge, Werte, Verläufe oder gespeicherte Auswertungen ändern sich.
- Ein geöffnetes oder beschädigtes Produkt zählt unbemerkt mit dem vollen Preis für versiegelte Ware.
- Wer eine Karte sucht, muss erst an Boxen vorbei.
- Ein Set gilt als unvollständig, weil ein Display fehlt.
- Die Kartenerkennung schlägt eine Box vor.

## Rahmenbedingungen

- Alles aus dem ersten Entwurf gilt weiter: Cent-Beträge, „kein Preis“ statt 0 €, nichts wird endgültig gelöscht, keine
  Bilder und Preise im Repository, keine persönlichen Angaben nach außen.
- Cardmarket hat je Produkt einen Preis, unabhängig von der Sprache. Die Preisdatei enthält diese Preise schon heute,
  und Kartei speichert sie schon heute. Ein Verlauf beginnt deshalb an dem Tag, an dem Kartei gestartet ist.
- `www.cardmarket.com` wird nicht abgefragt, nur verlinkt. Produktbilder kommen von TCGplayer, und die Listen von
  tcgcsv.com werden höchstens einmal in 24 Stunden geholt, unveränderte gar nicht.
- Das Update läuft auf einem Server mit echter Sammlung. Der vorhandene Katalog bleibt benutzbar, bis der neue fertig
  ist.

## Ansätze

| Weg | Dafür | Dagegen |
|---|---|---|
| **Gemeinsame Sammlung (gewählt)** | ein Gesamtwert, eine Suche, Auswertungen, Rückgängig, Offline-Betrieb und PDF gelten sofort für beides | jede Stelle, die „Karten“ zählt, muss unterscheiden |
| Eigener Bereich mit eigenem Wert | an der Sammlung ändert sich nichts | kein Wert über alles, fast jede Ansicht gäbe es doppelt |
| Nur Eintrag von Hand | wenig Arbeit | keine Suche, kein Marktpreis, kein Verlauf |

## Wie es sich verhält

**Produkt im Katalog.** Ein Produkt steht im selben Katalog wie die Karten und trägt zusätzlich seine Art. Arten sind
Display, Booster, Boosterbundle, Top-Trainer-Box, Blister, Tin, Box (auch Kollektionen), Deck, Case (mehrere Displays
oder Boxen in einem Karton) und Sonstiges. Bei Pokémon ist ein Produkt je Sprache ein eigener Eintrag wie jede Karte,
bei Cyberpunk gilt einer für alle Sprachen des Sets.

**Set.** Ein Produkt gehört zu dem Set, aus dem seine Karten stammen. Auf der Seite des Sets steht es unter den Karten
und zählt nicht bei „x von y Karten“. Produkte ohne eigenes Set, zum Beispiel „Glurak-ex-Box“, stehen unter
„Sonderprodukte“, bei Pokémon getrennt nach Serie. Zu einem angekündigten Set, das der Kartenkatalog noch nicht kennt,
gibt es die Produkte schon.

**Name.** Deutsch, wo Set und Art eindeutig zu übersetzen sind („Obsidianflammen Top-Trainer-Box“), sonst englisch wie
bei Cardmarket. Gefunden wird ein Produkt immer unter beiden Namen und unter gebräuchlichen Abkürzungen wie ETB und TTB.

**Suche.** Ein Schalter begrenzt sie auf Karten oder Produkte. Ohne ihn kommen bei gleich guten Treffern Karten zuerst,
nach einem Wort wie „Display“ die Produkte.

**Zustand.** Versiegelt (voreingestellt), versiegelt mit Schäden, geöffnet. Der voreingestellte Zustand für Karten
ändert daran nichts.

**Wert.** Der Marktpreis gilt für versiegelte Ware. Sind Abschläge eingeschaltet, gilt auch einer für Schäden;
vorbelegt sind 80 %. Ein geöffnetes Produkt hat keinen Marktpreis und zählt nur mit einem eigenen Preis. Ohne ihn steht
dort „kein Preis“, und es zählt zu denen, die im Gesamtwert fehlen.

**Sammlung.** Sobald ein Produkt darin ist, gibt es oben den Schalter „Alle, Karten, Produkte“. Gezählt wird getrennt:
„12 Karten und 3 Produkte“. Wer keine Produkte hat, sieht dieselbe Sammlung wie vorher.

**Übersicht und Auswertung.** Der Gesamtwert enthält beides, die Übersicht nennt die Anteile. Neue Angaben zum Filtern,
Gruppieren und für Spalten sind „Karte oder Produkt“ und „Produktart“.

**Von Hand.** Das Formular für Karten, die der Katalog nicht kennt, kann auch ein Produkt anlegen, mit Name, Set und
Art. Ein von Hand eingetragenes Produkt lässt sich später dem richtigen aus dem Katalog zuordnen, auch wenn es bisher
als Karte eingetragen war. Passt der Zustand dann nicht mehr, beginnt er mit „versiegelt“.

**Bild.** Von TCGplayer, wo es das Produkt dort eindeutig gibt. Sonst steht dort eine Karteikarte mit dem Namen. Das
sind bei Pokémon die meisten, bei den Top-Trainer-Boxen aber nur etwa jede zehnte.

## Woher die Produkte kommen

Aus der Produktliste, die Cardmarket neben der Preisdatei zum Herunterladen anbietet: rund 4.550 für Pokémon, 20 für
Cyberpunk. Zu welchem Set ein Produkt gehört, sagt Cardmarkets Nummer der Edition: Sie steht auch bei den Einzelkarten,
und deren Set kennt der Katalog. Bei Cyberpunk kommen Produkte dazu, die nur TCGplayer führt, zum Beispiel Displays mit
Starter Decks; sie haben einen umgerechneten Dollarpreis.

Produkte werden zusammen mit den Karten eingelesen, in einem Schritt, der ganz oder gar nicht gilt. Kartei sieht dafür
jede Woche nach, ob es neue Karten oder Produkte gibt.

## Meine Festlegungen

- Der Katalog bekommt eine Spalte dazu, statt neu aufgebaut zu werden. Die Sammlung selbst braucht keine Änderung: Ein
  Eintrag ohne Angabe ist eine Karte.
- Eine Ansicht, die nur eine Art zulässt, sagt das in ihren Worten: „Produkt“ statt „Karte“, keine Nummer, kein Grading.
- Beim gemeinsamen Bearbeiten lässt sich der Zustand nur ändern, wenn alle ausgewählten Einträge Karten oder alle
  Produkte sind.
- „Wertvollste Karten“ bleibt bei Karten. „Karten ohne Preis“ und „Karten ab 50 €“ gelten für alles und heißen deshalb
  „Ohne Preis“ und „Ab 50 €“.
- Zustände heißen „Versiegelt“, „Versiegelt mit Schäden“ und „Geöffnet“.

## Was dem Umsetzenden überlassen bleibt

Aufteilung des Codes, Gestaltung im Detail, Reihenfolge der Arbeiten und wie aus einem englischen Produktnamen ein
deutscher wird.

## Beim Bauen entschieden

Was der Entwurf offen ließ oder was sich beim Bauen anders ergab. Nach „Falls falsch“ steht, was eine andere
Entscheidung ändern würde.

**Katalog und Preise**

- Pokémon wird nur eingelesen, wenn Cardmarket auch die Listen der Einzelkarten und der Preise liefert, denn aus ihnen
  ergibt sich das Set eines Produkts. Falls falsch: Fehlt eine davon, bleibt der alte Katalog einen Versuch länger.
- Ein Set, das der Katalog noch nicht kennt, heißt so, wie mindestens die Hälfte seiner Produkte beginnt. Falls falsch:
  Seine Produkte stehen unter „Sonderprodukte“, bis die Karten da sind.
- Kennt der Katalog ein Set mit demselben Kürzel oder englischen Namen, gehören die Produkte dorthin. 60 Editionen ohne
  eigene Karten sind von Hand zugeordnet. Falls falsch: Ein Produkt steht im Nachbarset.
- Teilen sich mehrere Sets eine Edition, zum Beispiel die Decks einer Weltmeisterschaft, entscheiden die Wörter im
  Namen. Falls falsch: Ein Deck steht beim Schwesterdeck.
- In welchen Sprachen es ein Produkt gab, bleibt erhalten, auch wenn die Karten einer Sprache noch fehlen. Falls falsch:
  Ein Produkt steht in einer Sprache, in der es nie verkauft wurde.
- Ein Name wird nur deutsch angezeigt, wenn er sich ganz übersetzen lässt. Gefunden wird er auch halb übersetzt.
- Produkte von Cyberpunk behalten ihre englischen Namen, weil es das Spiel nur auf Englisch und Französisch gibt.
- Kennt niemand die Art eines Produkts, wird sie aus dem Namen erraten. Falls falsch: Ein seltsam benanntes Produkt hat
  die falsche Art.
- Ein Bild gibt es nur, wenn der ganze Name passt. Lieber fehlt eines, als dass ein falsches dasteht.
- Eine Liste von tcgcsv.com gilt erst 48 Stunden nach ihrer letzten Änderung als fertig, weil die Quelle keine Zeitzone
  nennt. Falls falsch: ein Abruf mehr für gerade geänderte Listen.
- Gespeicherte Auswertungen zu einem angekündigten Set folgen ihm, wenn es erscheint.
- Cardmarket nennt für versiegelte Ware nur den Trend und den Durchschnitt aller Verkäufe. Ist der Durchschnitt mehr als
  fünfmal so hoch, zählt er statt des Trends, und ein Trend von 0,02 € gilt als keiner. Ist einer der beiden mehr als
  doppelt so hoch wie der andere, steht „Schwankt stark“ dabei. Falls falsch: Ein selten verkauftes Produkt zählt mit
  einem älteren Preis.
- TCGplayer kündigt Karten manchmal ohne Nummer an. Sie erscheinen erst mit ihr, damit sie nicht als Produkt gelten. Aus
  demselben Grund fehlt ein Produkt, das nur TCGplayer führt und dessen Name keine Art verrät. Falls falsch: Es lässt
  sich von Hand eintragen.
- Fehlt einem neuen Katalog mehr als ein Fünftel der Karten oder Produkte, bleibt der alte. Bei wenigen Produkten dürfen
  es bis zu zehn sein, sonst kämen bei Cyberpunk wegen ein paar gestrichener Displays auch keine neuen Karten mehr.
- Sind die Produktlisten von TCGplayer nicht erreichbar, kommen neue Produkte erst einmal ohne Bild, und Kartei versucht
  es am nächsten Tag wieder. Das steht dann auch unter „Daten und Preise“.
- Die Bilder kosten beim ersten Einlesen etwa drei Minuten, weil Kartei dafür 685 Listen einzeln holt. Danach kommen nur
  die geänderten.

**Suchen und Eintragen**

- Innerhalb einer Art steht in der Suche der kürzeste Name zuerst, auf der Seite eines Sets geht es nach dem Alphabet.
  So beginnt „ETB 151“ mit der einfachen Box.
- Mit einem Wort wie „Tin“, „Box“ oder „Display“ kommen Produkte zuerst, sonst Karten, auch wenn ein Produkt nach dem
  gesuchten Set heißt. Eine Karte, die genau so heißt wie das Gesuchte, steht immer vorn.
- Die Seite eines Sets hat oben „Zu den Produkten“, weil unter 200 Karten niemand nach ihnen sucht.
- Ein Set gilt als angefangen, sobald dir ein Produkt daraus gehört.
- Bei einem geöffneten Produkt steht der eigene Preis direkt unter dem Zustand, denn nur er gibt ihm einen Wert.
- Wird es doch wieder „versiegelt“, bleibt ein eigener Preis sichtbar, und jeder Zustand sagt, dass er zählt.
- Nummer und Seltenheit, die schon dastanden, bleiben im Formular und werden erst beim Speichern weggelassen.
- Wird aus einer von Hand eingetragenen Karte ein Produkt, beginnen Zustand und Grading aller Einträge damit neu. Das
  Formular sagt es vorher. Einträge, die dadurch gleich sind, werden zusammengelegt; „Rückgängig“ trennt sie wieder.
- Beim Zuordnen einer Karte sucht Kartei auch Produkte, weil sie sich bisher nur als Karte eintragen ließen.

**Sammlung und Übersicht**

- Der Schalter „Alle, Karten, Produkte“ ist kein Filter: Er bleibt, wenn man Suche und Filter leert.
- Die Anteile in der Übersicht öffnen die Auswertung und nicht die Sammlung, wie alle Verweise dort.
- In der Liste nennt ein Produkt immer seinen Zustand und nie eine Variante.
- „15 Stück“ steht, wo für „12 Karten und 3 Produkte“ kein Platz ist: an Trennern, Gruppen und gespeicherten
  Auswertungen.
- Sind Karten und Produkte zusammen ausgewählt, lassen sich Zustand und Grading nicht ändern. Das Formular sagt warum.
- Ein paar Beschriftungen gelten jetzt für beides und heißen deshalb für alle neu: „Hinzufügen“, „Suchen“, „Ohne Preis“,
  „Ab 50 €“.

**Auswertung, PDF und CSV**

- Die erste Seite des PDF nennt Karten und Produkte in zwei Zeilen mit ihrem Wert.
- Teile einer Mischung zählen in „Stück“, zum Beispiel „Kaufpreis 56,00 € für 3 Stück“.
- Die Spalte „Art“ kommt nur in eine CSV-Datei, in der ein Produkt steht. Falls falsch: Wer die Datei nach der Stelle
  der Spalten liest, muss das anpassen.
- Wer nur Produkte auswertet, sieht keine Spalten, die nur Karten füllen, auch wenn sie gewählt sind.
- Sind nur Produkte zu sehen, heißt der Schnellfilter „Produktart“ statt „Seltenheit“.
- Ohne Produkte in der Sammlung gibt es weder den Schalter noch die Felder „Karte oder Produkt“ und „Produktart“.

**Bekannte Grenzen**

- Eine noch offene App der Vorversion kennt keine Produkte. Wer darin ein von Hand eingetragenes Produkt ändert, macht
  eine Karte daraus. Das gilt nur, bis sie das Update geladen hat.
- Zu einem ganz neuen Set rät Kartei die Sprachen seiner Produkte. War das falsch, behält ein Eintrag in dieser Sprache
  seinen letzten Preis und bekommt keinen neuen, bis er neu zugeordnet ist.
- Ein von Hand eingetragenes Produkt behält seinen eigenen Preis, wenn es später dem aus dem Katalog zugeordnet wird,
  wie bei Karten. Es zählt damit, bis das Feld leer ist.
- In der Übersicht stehen Produkte unter „Seltenheit“ bei „ohne Angabe“, damit die Summe vollständig bleibt.
- Die deutschen Namen und die 60 von Hand zugeordneten Editionen sind nur in Stichproben geprüft.
- Was es nur in Japan gab, hat trotzdem einen deutschen Eintrag, wenn Cardmarket es bei einem internationalen Set führt.
  Cardmarket nennt zu Produkten keine Sprache.
- Kommt beim allerersten Einlesen nur ein Teil der Produktliste an, fällt das nicht auf. Der Rest folgt beim nächsten
  Mal, also nach höchstens einer Woche.
- Beim gemeinsamen Bearbeiten steht nicht dabei, was ein Zustand für den Wert bedeutet. Das sagt erst die Seite des
  Eintrags.
- Zurück zur Vorversion geht es wie bisher nur mit der nächtlichen Sicherung.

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
- Das Update läuft auf einem Server mit echter Sammlung. Der vorhandene Katalog bleibt benutzbar, bis der neue fertig ist.

## Ansätze

| Weg | Dafür | Dagegen |
|---|---|---|
| **Gemeinsame Sammlung (gewählt)** | ein Gesamtwert, eine Suche, Auswertungen, Rückgängig, Offline-Betrieb und PDF gelten sofort für beides | jede Stelle, die „Karten“ zählt, muss unterscheiden |
| Eigener Bereich mit eigenem Wert | an der Sammlung ändert sich nichts | kein Wert über alles, fast jede Ansicht gäbe es doppelt |
| Nur Eintrag von Hand | wenig Arbeit | keine Suche, kein Marktpreis, kein Verlauf |

## Wie es sich verhält

**Produkt im Katalog.** Ein Produkt steht im selben Katalog wie die Karten und trägt zusätzlich seine Art. Arten sind
Display, Booster, Boosterbundle, Top-Trainer-Box, Blister, Tin, Box (auch Kollektionen), Deck, Case (mehrere Displays
oder Boxen in einem Karton) und Sonstiges. Bei Pokémon ist ein Produkt je Sprache ein eigener Eintrag wie jede Karte, bei
Cyberpunk gilt einer für alle Sprachen des Sets.

**Set.** Ein Produkt gehört zu dem Set, aus dem seine Karten stammen. Auf der Seite des Sets steht es unter den Karten
und zählt nicht bei „x von y Karten“. Produkte ohne eigenes Set, zum Beispiel „Glurak-ex-Box“, stehen unter
„Sonderprodukte“, bei Pokémon getrennt nach Serie. Zu einem angekündigten Set, das der Kartenkatalog noch nicht kennt,
gibt es die Produkte schon.

**Name.** Deutsch, wo Set und Art eindeutig zu übersetzen sind („Obsidianflammen Top-Trainer-Box“), sonst englisch wie bei
Cardmarket. Gefunden wird ein Produkt immer unter beiden Namen und unter gebräuchlichen Abkürzungen wie ETB und TTB.

**Suche.** Ein Schalter begrenzt sie auf Karten oder Produkte. Ohne ihn kommen bei gleich guten Treffern Karten zuerst.

**Zustand.** Versiegelt (voreingestellt), versiegelt mit Schäden, geöffnet. Der voreingestellte Zustand für Karten ändert
daran nichts.

**Wert.** Der Marktpreis gilt für versiegelte Ware. Sind Abschläge eingeschaltet, gilt auch einer für Schäden;
vorbelegt sind 80 %. Ein geöffnetes Produkt hat keinen Marktpreis und zählt nur mit einem eigenen Preis. Ohne ihn steht
dort „kein Preis“, und es zählt zu denen, die im Gesamtwert fehlen.

**Sammlung.** Sobald ein Produkt darin ist, gibt es oben den Schalter „Alle, Karten, Produkte“. Gezählt wird getrennt:
„12 Karten und 3 Produkte“. Wer keine Produkte hat, sieht dieselbe Sammlung wie vorher.

**Übersicht und Auswertung.** Der Gesamtwert enthält beides, die Übersicht nennt die Anteile. Neue Angaben zum Filtern,
Gruppieren und für Spalten sind „Karte oder Produkt“ und „Produktart“.

**Von Hand.** Das Formular für Karten, die der Katalog nicht kennt, kann auch ein Produkt anlegen, mit Name, Set und Art.
Ein von Hand eingetragenes Produkt lässt sich später dem richtigen aus dem Katalog zuordnen, auch wenn es bisher als
Karte eingetragen war. Passt der Zustand dann nicht mehr, beginnt er mit „versiegelt“.

**Bild.** Von TCGplayer, wo es das Produkt dort eindeutig gibt. Sonst steht dort eine Karteikarte mit dem Namen. Das sind
bei Pokémon die meisten, bei den Top-Trainer-Boxen aber nur etwa jede zehnte.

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

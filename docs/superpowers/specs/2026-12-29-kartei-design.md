# Kartei: Design

Stand: 2026-12-29. Freigegeben im Gespräch („Ja so bauen“).

## Wozu

Eine App für die eigene TCG-Sammlung, die sich auf dem iPhone wie eine native App anfühlt: Karte fotografieren,
Details sehen, bestätigen, fertig. Dahinter steht die Frage, die jederzeit beantwortet und belegt werden soll:
**Was ist meine Sammlung wert, bis hinunter zur einzelnen Karte?**

Hauptsächlich Pokémon in vielen Sprachen, dazu von Anfang an gleichwertig das Cyberpunk TCG. Weitere Spiele kommen
später per Commit dazu.

## Ziele

1. **Scannen**: Foto, Vorschlag mit Alternativen, Bestätigung mit Variante, Zustand und Stückzahl. Ohne Bestätigung wird
   nichts gespeichert.
2. **Sammlung**: jede Karte in Sprache, Variante und Zustand mit Stückzahl.
3. **Preise**: einmal täglich automatisch für alle Karten, aus kostenlosen Quellen ohne Anmeldung.
4. **Auswertung**: Gesamtwert mit Verlauf, frei filter-, sortier- und gruppierbar bis zur einzelnen Karte;
   Auswertungen speichern, als PDF und CSV ausgeben.
5. **iPhone**: installierbar, offline startbar, Gesten und Übergänge wie nativ.
6. **Desktop**: dieselbe Adresse, mit Seitenleiste und großer Tabelle für Massenbearbeitung.
7. **Betrieb**: ein Docker-Container auf Unraid, automatisch aktualisiert über Watchtower, sobald `main` eine neue
   Version hat.
8. **Erweiterbar**: ein neues TCG ist ein neuer Ordner mit einem Modul, sonst nichts.

## Nicht-Ziele der ersten Version

Handel und Verkauf, Deckbau, versiegelte Produkte (Booster, Displays), mehrere Karten auf einem Foto, Erkennung im
Browser ohne Server, Erkennung über einen Cloud-Dienst, andere App-Sprachen als Deutsch.

## Was ein Fehlschlag wäre

- Eine falsch erkannte Karte landet unbemerkt in der Sammlung.
- Der Gesamtwert stimmt nicht, weil ein kaputter oder fehlender Preis als echter Wert zählt.
- Ein Update löscht oder beschädigt die Sammlung oder lässt den Container in einer Absturzschleife zurück.
- Die App fühlt sich auf dem iPhone wie eine Webseite an.

## Rahmenbedingungen

- iPhone: Live-Kamera, Offline-Start und Installation brauchen HTTPS mit gültigem Zertifikat. Empfohlen ist Tailscale
  (`tailscale serve` auf dem Unraid-Host, Port 8443). Eigene Domain oder Cloudflare Tunnel funktionieren ebenso. Im
  LAN muss die App auch über reines HTTP bedienbar bleiben, dann ohne Live-Kamera und Offline-Start.
- Preise unterscheiden weder Zustand noch westliche Sprache. Das steht in der App und in jeder Auswertung als PDF.
- Kartenbilder, Preise und persönliche Daten gehören weder ins Repository noch ins Image.
- Netzwerkanfragen der App nennen nur den Produktnamen, keine persönlichen Angaben.
- Die offizielle Cyberpunk-Kartendatenbank verbietet automatische Zugriffe und wird nicht benutzt.

## Ansätze

### Woran die Karte erkannt wird

| Weg | Dafür | Dagegen |
|---|---|---|
| **Lokale Bildsuche auf dem Server (gewählt)** | kostenlos, Fotos bleiben zu Hause, 286 von 290 Testfotos exakt | rund 1 GB Arbeitsspeicher, etwa 300 MB einmaliger Download |
| Cloud-Dienst | wenig eigener Code | Konto, Kosten, Fotos gehen an Dritte |
| Erkennung im Browser | ohne Server möglich | große Downloads, iOS beendet solche Seiten |

### Woher die Pokémon-Karten kommen

| Quelle | Dafür | Dagegen |
|---|---|---|
| **CardCorpus (gewählt)** | 231.635 Karten in 16 Sprachen, 99 % mit Bild, Varianten, Cardmarket-Nummern; dieselben Karten-IDs wie die Bild-Fingerabdrücke | Projekt ist erst sechs Wochen alt |
| TCGdex | seit Jahren etabliert | fast nichts auf Koreanisch und Chinesisch, deutsche Bilder nur zu 72 %, mehrere Sets falsch mit Cardmarket verknüpft |
| pokemontcg.io, Scrydex | | endet am 1. März 2027, beziehungsweise kostenpflichtig |

Gegen das Risiko des jungen Projekts: Modell und Fingerabdrücke liegen als eigene Kopie in den Releases dieses
Repositorys, der Katalog liegt in `catalog.db` auf dem eigenen Server. Fällt die Quelle weg, laufen Sammlung, Preise und
Scan weiter; nur neue Sets fehlen, bis ein anderes Katalogmodul sie liefert. Dafür merkt sich der Katalog auch die
TCGdex-Nummern. Eine Kopie der Kartendaten wird nicht veröffentlicht, weil die Kartentexte den Verlagen gehören.

### Wie das Ganze läuft

| Weg | Dafür | Dagegen |
|---|---|---|
| **Ein Container mit SQLite (gewählt)** | einfachste Installation und Sicherung, Watchtower aktualisiert alles auf einmal | ein Server, kein Clusterbetrieb |
| App, Datenbank und Erkennung getrennt | einzeln austauschbar | mehrere Vorlagen in Unraid, Versionen können auseinanderlaufen |

## Wie die App aufgebaut ist

**Zwei Datenbanken in einem Ordner.** `app.db` enthält Konten, Sammlung, Auswertungen und Wertverlauf und wird täglich
gesichert. `catalog.db` enthält Karten und aktuelle Preise und lässt sich jederzeit neu aufbauen. So kann ein Import
niemals die Sammlung beschädigen oder blockieren.

**Spielmodule.** Jedes TCG liefert Sprachen, Filtermerkmale, Katalogimport, Preiszuordnung und die Stelle der
Kartennummer. Oberfläche, Auswertung und Scan kennen keine Spiele, sie lesen nur die Module.

**Eine Karte ist** Spiel + Set + Nummer in einer Sprache. **Ein Eintrag der Sammlung ist** eine Karte + Variante +
Zustand (+ Lagerort), mit Stückzahl. Gleiche Einträge werden zusammengezählt.

**Preisregel.** Marktwert = Median aus Cardmarket-Trend, 7- und 30-Tage-Schnitt. Fehlt das: Cardmarket-Durchschnitt,
dann TCGplayer (über den EZB-Kurs umgerechnet und so gekennzeichnet), dann der letzte bekannte Wert mit Datum. Reine
Angebotspreise ohne Verkauf zählen nicht zum Gesamtwert. Fehlt alles, steht dort „kein Preis“, nie 0 €. Ein eigener
Preis hat immer Vorrang. Unplausible Sprünge werden zurückgehalten und markiert. Koreanische, thailändische,
indonesische und traditionell-chinesische Karten haben keine eigenen Preise und bekommen den japanischen, als
Schätzung gekennzeichnet.

**Auswertung.** Filtern, Sortieren und Gruppieren ist ein gemeinsamer Programmteil für App und Server. Deshalb
reagiert die App sofort und auch offline, und PDF und CSV zeigen exakt dieselben Zahlen wie der Bildschirm.

**Scan.** Das iPhone verkleinert das Foto und schickt es an den Server. Der vergleicht fünf Ausschnitte mit allen
bekannten Kartenbildern, liest die gedruckte Nummer und bestimmt die Sprache. Fotos bleiben gespeichert, bis sie
bestätigt oder verworfen sind, damit nichts verloren geht. Neue Karten ohne Fingerabdruck berechnet der Server aus
dem Kartenbild selbst.

**Updates.** Vor jeder Datenbankänderung wird gesichert, jede Änderung läuft ganz oder gar nicht. Scheitert sie, bleibt
der Container mit einer Wartungsseite erreichbar, damit Watchtower die Korrektur ausliefern kann.

## So bedient es sich

**iPhone**: fünf Bereiche in der unteren Leiste: Übersicht, Sammlung, Scannen, Auswertung, Mehr. Details schieben sich
von rechts ein, Bearbeiten geschieht in Blättern von unten, Zurückwischen funktioniert überall.

**Desktop**: Seitenleiste statt unterer Leiste, Sammlung als Tabelle mit Mehrfachauswahl, Details daneben, Fotos per
Ablegen oder Einfügen.

## Meine Festlegungen

- Name „Kartei“, Port 4280, Datenordner `/config`, Image `ghcr.io/pelzebrummi/tcg`, nur `linux/amd64`.
- TypeScript überall. Server mit Fastify und SQLite, Oberfläche mit React.
- Anmeldung mit Benutzername und Passwort; das erste Konto wird beim ersten Start angelegt. Weitere Konten kann es
  anlegen, jedes hat seine eigene Sammlung.
- Kaufpreis, Kaufdatum, Lagerort und Notiz sind freiwillige Felder. Abschläge je Zustand sind einstellbar, aber
  ausgeschaltet, weil es dafür keine verlässliche Quelle gibt.
- Preisupdate um 04:30 Uhr deutscher Zeit, bei Fehlern erneut, nach einem Ausfall beim nächsten Start.
- Eigene Fotos bleiben auf Wunsch beim Eintrag, als Beleg für das konkrete Exemplar.

## Was dem Umsetzenden überlassen bleibt

Aufteilung des Codes, Bibliotheken unterhalb der genannten Ebene, Gestaltung im Detail und Reihenfolge der Arbeiten.

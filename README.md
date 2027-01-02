# Kartei

Kartei verwaltet deine Sammelkarten auf deinem eigenen Server: Pokémon in 16 Sprachen und das Cyberpunk TCG. Du
fotografierst eine Karte, prüfst den Vorschlag und bestätigst ihn. Danach steht sie mit Sprache, Variante, Zustand und
Marktpreis in der Sammlung, und du siehst jederzeit, was sie wert ist.

- **Scannen:** Dein Server erkennt die Karte auf dem Foto und nennt auch Alternativen. Gespeichert wird erst, wenn du
  bestätigst. Karten lassen sich auch ohne Foto suchen oder selbst anlegen.
- **Versiegelte Produkte:** Displays, Top-Trainer-Boxen, Booster und andere Produkte beider Spiele stehen in derselben
  Sammlung. Du suchst sie wie eine Karte und gibst an, ob sie versiegelt, beschädigt oder geöffnet sind.
- **Preise:** Jede Nacht kommen neue Marktpreise, für Karten und Produkte. Bei jedem steht, woher er stammt, und mit
  der Zeit entsteht ein Verlauf. Fehlt ein Preis, heißt das „kein Preis“ und nie 0 €.
- **Auswertung:** Gesamtwert mit Verlauf, gefiltert und gruppiert bis hinunter zur einzelnen Karte, auf Wunsch Karten
  und Produkte getrennt. Jede Auswertung lässt sich speichern und als PDF oder CSV ausgeben.
- **iPhone und Computer:** Auf dem iPhone liegt Kartei als App auf dem Home-Bildschirm und zeigt die Sammlung auch ohne
  Verbindung. Am Computer gibt es sie als große Tabelle.
- **Privat:** Sammlung und Fotos bleiben auf deinem Server. Mehrere Personen können eigene Konten haben, jede mit ihrer
  eigenen Sammlung.

## Gut zu wissen

- Cardmarket unterscheidet bei den Preisen weder den Zustand noch die westlichen Sprachen. Eine deutsche und eine
  englische Karte haben deshalb denselben Preis. Abschläge für den Zustand kannst du selbst einstellen.
- Für koreanische, thailändische, indonesische und traditionell-chinesische Karten gibt es keine eigenen Preise. Kartei
  nimmt dann den der japanischen Karte, falls es einen gibt, und kennzeichnet ihn als Schätzung.
- Der Marktpreis eines Produkts gilt für versiegelte Ware. Für beschädigte kannst du einen Abschlag einstellen,
  geöffnete zählen nur mit, wenn du ihnen selbst einen Preis gibst.
- Die Kamera erkennt nur Karten. Produkte findest du über die Suche, und nur für einen Teil von ihnen gibt es ein Bild.
- Die Oberfläche ist deutsch.

## Was du brauchst

- Einen Server mit Docker und einem 64-Bit-Prozessor von Intel oder AMD, zum Beispiel mit Unraid. Auf ARM-Geräten wie dem
  Raspberry Pi läuft das Image nicht.
- Etwa 2 GB Arbeitsspeicher und 2 GB Speicherplatz. Mit der Zeit kommen bis zu 4 GB Kartenbilder dazu.
- Für das Live-Bild der Kamera und den Start ohne Verbindung eine Adresse mit HTTPS, zum Beispiel über Tailscale. Alles
  andere geht im Heimnetz auch ohne.

## Starten

```bash
docker run -d --name kartei --restart unless-stopped \
  -p 4280:4280 \
  -v /pfad/zu/kartei:/config \
  ghcr.io/pelzebrummi/tcg:latest
```

Öffne danach `http://SERVER:4280` und lege gleich das erste Konto an. Der Server lädt inzwischen Katalog, Preise und
Kartenerkennung, das dauert einige Minuten.

Für Unraid gibt es eine Vorlage. Die **[Installationsanleitung](docs/installation.md)** führt durch alles Weitere:
Adresse mit HTTPS, iPhone, automatische Updates, Sicherung und Hilfe bei Problemen.

**Ohne Server** geht es auch: Unter Windows läuft Kartei als Programm, das sich selbst einrichtet und aktuell hält, siehe
[Kartei unter Windows](docs/desktop.md).

## Quellen und Hinweise

Die Angaben zu den Karten stammen von [CardCorpus](https://cardcorpus.com) (CC BY 4.0) und beim Cyberpunk TCG von
TCGplayer über [tcgcsv.com](https://tcgcsv.com). Versiegelte Produkte stehen in den Listen von Cardmarket, ihre Bilder
kommen von TCGplayer. Die Rechte an allen Bildern liegen bei den Verlagen. Preise kommen von Cardmarket und ersatzweise
von TCGplayer, umgerechnet zum Kurs der Europäischen Zentralbank. Die Kartenerkennung benutzt Modelle von CardCorpus
(Built with DINOv3) und PP-OCRv6. Alle Bestandteile mit ihren Lizenzen stehen in [THIRD-PARTY.md](THIRD-PARTY.md). In
diesem Repository liegen weder Bilder von Karten und Produkten noch Preislisten, beides holt jeder Server selbst.

Kartei ist ein inoffizielles, privates Projekt. Es steht in keiner Verbindung zu Nintendo, Creatures, GAME FREAK, The
Pokémon Company, CD PROJEKT RED, WeirdCo, Cardmarket oder TCGplayer und wird von keinem davon unterstützt. Alle Marken
gehören ihren Inhabern. Die Preise sind Richtwerte ohne Gewähr.

## Entwicklung

Du brauchst Node.js 24.

```bash
npm ci --ignore-scripts
npm run dev        # Server auf Port 4280, Oberfläche auf http://localhost:5173
npm run check      # Typen, Stil und Tests
npm run build      # Oberfläche nach dist, danach reicht npm start
npm run test:e2e   # ganze Abläufe im Browser, braucht den Build, Chrome und einmal npx playwright install webkit

npm run desktop:build   # Windows-Version nach dist-desktop, nur unter Windows
npm run desktop:smoke   # probiert sie aus, dabei gehen Fenster auf und zu
```

Beim ersten Start lädt der Server rund 520 MB in den Ordner `data`.

| Ordner             | Inhalt                                                                        |
| ------------------ | ----------------------------------------------------------------------------- |
| `src/games`        | ein Ordner je Spiel, siehe [Ein weiteres Spiel hinzufügen](docs/neues-tcg.md) |
| `src/shared`       | was App und Server teilen: Typen, Preisregeln, Auswertung                     |
| `src/server`       | Server mit Fastify und SQLite                                                 |
| `src/web`          | App mit React, siehe [Oberfläche](docs/oberflaeche.md)                        |
| `tools`            | Beispielsammlung, App-Symbol und Dateien der Kartenerkennung                  |
| `docker`, `unraid` | Container und Vorlage für Unraid                                              |
| `desktop`          | Launcher und Paket für Windows                                                |

Warum etwas so ist, steht im [Entwurf](docs/superpowers/specs/2026-12-29-kartei-design.md) und für versiegelte Produkte
in [einem eigenen](docs/superpowers/specs/2027-01-02-versiegelte-produkte-design.md). Jeder neue Stand auf `main` wird
geprüft, als Image gebaut und ausprobiert. Erst danach bekommt er den Namen `latest`. Anschließend entsteht daraus die
Windows-Version. Wie Releases auf beiden Wegen laufen, steht in [CLAUDE.md](CLAUDE.md).

# Kartei für Windows, Entwurf

Stand 2. Januar 2027, mit dem Nutzer abgestimmt.

## Wozu

Ein Freund ohne IT-Kenntnisse soll Kartei auf seinem PC benutzen, mit allem, was die App kann. Er bekommt eine EXE über
Discord, führt sie aus, und Kartei installiert sich und bleibt aktuell. Dauerhaft laufen muss sie nicht.

## Ziele

- Eine EXE unter 20 MB (Grenze von Discord ohne Nitro). Keine Administratorrechte, kein Docker, kein Node.js.
- Bei jedem Start sucht der Launcher nach einer neuen Version. Scheitert ein Update, läuft die alte weiter, mit der
  Sammlung von vorher. Ohne Internet startet Kartei trotzdem.
- „Handy verbinden“ zeigt einen QR-Code mit der Adresse, die gerade gilt, und erneuert ihn, wenn sie sich ändert.
- **Der Weg zum Heimserver bleibt, wie er ist:** Push auf `main`, Image, Watchtower. `ci.yml` wird nicht angefasst.
- Jeder geprüfte Stand auf `main` erscheint auf beiden Wegen. Die Regeln dafür stehen in `CLAUDE.md`.

## Nicht dabei

Mac und Linux, gemeinsame Sammlungen mehrerer PCs, Zugriff von außerhalb des WLANs, eine gekaufte Signatur.

## Wege, die zur Wahl standen

| Weg | Dafür | Dagegen |
| --- | --- | --- |
| **Eigener Launcher in C#, WebView2 als Fenster (gewählt)** | eine EXE mit 1 MB, volle Gestaltung vom ersten Moment an, Werkzeuge stecken in jedem Windows | das Aktualisieren ist eigener Code |
| Electron mit electron-builder | fertiges Aktualisieren | Installer zu groß für Discord, der kleine Web-Installer zeigt fremde Fenster, ein zweiter Browser im Paket |
| Docker Desktop | nichts zu bauen | für Laien zu viel |

Ein eigenes Repository wäre möglich, hätte aber denselben Code zweimal. Getrennt sind stattdessen die Releases: Der
Heimserver beobachtet nur das Image, Releases auf GitHub sieht er nicht.

## Aufbau

- **Launcher** (`desktop/launcher`): Fenster im Entwurf „Karteikarte“, Installation, Updates, Start und Ende des Servers.
- **Server:** derselbe wie im Image, mit `KARTEI_DESKTOP=1`. Damit hört er nur auf `localhost`, endet mit dem Launcher
  und spricht in Hinweisen nicht von Containern.
- **Handy:** Der Launcher nimmt Verbindungen an der Adresse im WLAN an und reicht sie an den Server weiter. So fragt die
  Windows-Firewall nur einmal und nach „Kartei“. Ab Werk ist das aus.
- **Pakete:** `runtime-….zip` (Node.js und Pakete) und `app-….zip` (Kartei). Ein Update ohne neue Pakete lädt nur das
  zweite. `desktop.json` nennt Version, Größen und SHA-256.

| Ordner | Vorschlag unter `%LOCALAPPDATA%` | Inhalt |
| --- | --- | --- |
| Programm, wählbar | `Programs\Kartei` | Launcher und Programm, verschwindet beim Deinstallieren |
| Sammlung, wählbar | `Kartei\daten` | Karten, Fotos, Kartenbilder, Sicherungen, bleibt immer |
| fest | `Kartei` | wo die beiden liegen, Einstellungen, Protokoll |

Die erste Karte fragt nach beiden Ordnern. Die Sammlung lässt sich später umziehen: Der alte Ordner bleibt vollständig,
bis Kartei mit dem neuen läuft. Fehlt der Ordner beim Start, etwa weil ein Laufwerk nicht angeschlossen ist, hält Kartei
an und beginnt nie still eine leere Sammlung.

## Fenster

Fenster zu heißt Kartei aus. Nur wenn das Handy verbunden sein darf, bleibt der Launcher offen und sagt das. Anders als
im Bild zeigt er beim Einrichten nicht den Kartenkatalog: Den lädt Kartei selbst im Hintergrund, und man kann sofort
anfangen.

## Grenzen

- Ohne Signatur blockt Smart App Control die EXE ganz. Ist es aus, warnt Windows höchstens.
- Die Adresse im WLAN kann wechseln. Das Handy muss dann neu scannen und sich neu anmelden.
- Über `http://` gibt es am Handy kein Live-Bild der Kamera, Fotos aufnehmen geht.

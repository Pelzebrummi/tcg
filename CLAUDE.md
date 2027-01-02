# Kartei

Sammelkarten verwalten: ein Server mit Fastify und SQLite (`src/server`), eine App mit React (`src/web`), Spiele als
Module (`src/games`). Überblick im [README](README.md), Gestaltung in [docs/oberflaeche.md](docs/oberflaeche.md).

## Regeln

- Texte der Oberfläche, Anleitungen und Commit-Betreffs sind deutsch, Code und Kommentare englisch. Die App duzt und
  benutzt keine Fachwörter.
- Nie von Code aus aufrufen: `cyberpunktcg.com`, `netdeck.gg`, `api.netdeck.gg`, `www.cardmarket.com`. `tcgcsv.com`
  höchstens einmal in 24 Stunden je Datei, auch beim Ausprobieren.
- Das Repository ist öffentlich: keine Kartenbilder, Preise, Testfotos oder persönlichen Angaben.
- Vor jedem Commit `npm run check`, nach Änderungen in `desktop/` auch `npm run desktop:check`.

## Releases: ein Stand, zwei Wege

**Ein Push auf `main` ist ein Release auf beiden Wegen.** Er geht erst hinaus, wenn der Besitzer ihn freigegeben hat.

| Weg        | Ablauf                          | Ergebnis                                                | Wer es holt                           |
| ---------- | ------------------------------- | ------------------------------------------------------- | ------------------------------------- |
| Heimserver | `.github/workflows/ci.yml`      | Image `ghcr.io/pelzebrummi/tcg:latest`                  | Watchtower auf dem Server, von selbst |
| Windows    | `.github/workflows/desktop.yml` | Release `desktop-…` mit `Kartei.exe` und `desktop.json` | der Launcher bei jedem Start          |

Der Windows-Weg beginnt erst, wenn der Ablauf `CI` auf `main` erfolgreich war. Scheitert er, bekommt der Heimserver sein
Image trotzdem. Das soll so bleiben: **Für die Windows-Version nie etwas an `ci.yml`, `Dockerfile` oder `docker/` ändern.**
Deshalb prüft `npm run check`, das auch `CI` benutzt, den Ordner `desktop/` nicht. Dafür gibt es `npm run desktop:check`.

So läuft ein Release:

1. `npm run check`, `npm run build` und `npm run test:e2e`.
2. Auf einem Windows-PC `npm run desktop:check`, `npm run desktop:build` und
   `npm run desktop:smoke`. Dabei gehen Fenster auf und zu.
3. Einen Pull Request öffnen. Dort werden Image und Windows-Version gebaut und ausprobiert.
4. Nach der Freigabe auf `main` bringen. Der Betreff des letzten Commits steht im Launcher hinter „Neu:“, also muss ihn
   verstehen, wer Kartei nur benutzt.
5. **Beide** Abläufe bis zum Ende ansehen. Ein Release ist erst fertig, wenn `latest` beim Image und das neue
   `desktop-…` da sind. Ist einer gescheitert, das sagen und beheben.

Was dabei leicht schiefgeht:

- **`latest` bei den Releases gehört der Windows-Version.** Der Launcher sucht dort nach `desktop.json`. Andere Releases,
  etwa neue Dateien der Kartenerkennung, immer mit `gh release create … --latest=false` anlegen.
- `scan-v1` nie löschen oder ändern. Beide Wege laden die Kartenerkennung von dort.
- Die Datenbank kennt nur den Weg nach vorn. Startet eine Version unter Windows nicht, nimmt der Launcher die alte samt
  der Sammlung von vorher. Auf dem Heimserver gibt es das nicht.
- Hinweise, die vom Container sprechen, stehen in `src/server/place.ts` in zwei Fassungen. Neue gehören auch dorthin.

## Windows-Version

`desktop/launcher` ist C# 5, übersetzt mit dem `csc.exe`, das in jedem Windows steckt. `desktop/build.ts` baut nach
`dist-desktop`, `desktop/smoke.ts` bedient das fertige Programm. Der Server ist derselbe wie im Image und weiß durch
`KARTEI_DESKTOP=1`, wo er läuft. Warum es so gebaut ist, steht im
[Entwurf](docs/superpowers/specs/2027-01-02-desktop-design.md).

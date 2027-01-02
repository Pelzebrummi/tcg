# Kartei unter Windows

Kartei läuft auch ohne Server, als Programm auf deinem PC mit Windows 10 oder 11. Es kann alles, was die Fassung für
Server kann. Nur wenn es offen ist, holt es Preise und lässt das Handy herein.

## Einrichten

1. Lade **[Kartei.exe](https://github.com/Pelzebrummi/tcg/releases/latest/download/Kartei.exe)** herunter und öffne sie.
2. Warnt Windows mit „Der Computer wurde durch Windows geschützt“, klicke auf **Weitere Informationen** und dann auf
   **Trotzdem ausführen**. Die Warnung kommt, weil das Programm keine gekaufte Signatur hat.
3. Wähle, wohin das Programm und wohin die Sammlung soll, oder lass die Vorschläge stehen. Klicke auf **Einrichten**.
4. Kartei lädt rund 80 MB und öffnet sich auf einen Klick. Lege dein Konto an.

Katalog, Preise und Kartenerkennung lädt Kartei danach im Hintergrund, das sind noch einmal rund 450 MB. Plane mit der
Zeit etwa 6 GB ein, dazu deine Fotos.

**Startet die Datei gar nicht?** Dann ist wahrscheinlich die **intelligente App-Steuerung** von Windows 11 an. Sie blockt
alle Programme ohne Signatur, Ausnahmen gibt es nicht. Ob sie an ist, steht unter **Windows-Sicherheit**, **App- und
Browsersteuerung**.

## Die Ordner

| Ordner    | Vorschlag                       | Was darin liegt                             |
| --------- | ------------------------------- | ------------------------------------------- |
| Programm  | `%LOCALAPPDATA%\Programs\Kartei` | Kartei selbst, rund 300 MB                  |
| Sammlung  | `%LOCALAPPDATA%\Kartei\daten`    | Karten, Fotos, Kartenbilder und Sicherungen |

Ist ein gewählter Ordner nicht leer, legt Kartei darin einen eigenen Ordner „Kartei“ an. Netzlaufwerke und OneDrive gehen
für die Sammlung nicht, dort kann sie beschädigt werden.

**Die Sammlung umziehen:** Öffne in Kartei **Mehr**, **Ordner der Sammlung**, klicke auf den Pfad und wähle den neuen
Ordner. Karten, Fotos und Sicherungen ziehen mit. Liegt im neuen Ordner schon eine Sammlung, wechselt Kartei zu ihr.

Einstellungen und Protokoll liegen immer in `%LOCALAPPDATA%\Kartei`.

## Mit dem Handy

1. Öffne in Kartei **Mehr**, **Handy verbinden** und klicke auf **Handy erlauben**.
2. Fragt Windows, ob Kartei Verbindungen annehmen darf, wähle **Zulassen**.
3. Richte die Kamera des Handys auf den QR-Code und öffne den Link. Das Handy muss im selben WLAN sein.
4. Melde dich mit deinem Konto an.

Schließt du Kartei am PC, bleibt ein kleines Fenster mit dem Code offen, und das Handy kann weitermachen. Schließt du auch
das, ist Kartei aus.

Die Adresse des PCs ändert sich manchmal. Der Code zeigt immer die, die gerade gilt: Öffnet das Handy Kartei nicht mehr,
scanne ihn neu und melde dich noch einmal an. Fotos von Karten macht das Handy über seine eigene Kamera-App. Das Live-Bild
in Kartei und die Nutzung ohne Verbindung brauchen eine Adresse mit HTTPS, und die gibt es hier nicht.

## Updates

Kartei sucht bei jedem Start nach einer neuen Version und installiert sie von selbst. Vorher sichert es die Sammlung.
Startet die neue Version nicht, läuft die alte mit dem Stand von vorher weiter. Ohne Internet startet Kartei einfach so.

## Sichern

Kartei legt jeden Tag, an dem es läuft, eine Sicherung in den Ordner der Sammlung, ohne Fotos. Die liegt aber auf
demselben PC. Kopiere den ganzen Ordner der Sammlung ab und zu auf eine externe Festplatte. Schließe Kartei vorher.

## Passwort vergessen

Schließe Kartei, öffne **Windows PowerShell** und füge das ein. Ersetze `NAME` durch den Namen des Kontos.

```powershell
$o = Get-Content "$env:LOCALAPPDATA\Kartei\ordner.json" -Encoding UTF8 | ConvertFrom-Json
$i = Get-Content "$($o.Program)\installiert.json" -Encoding UTF8 | ConvertFrom-Json
$r = "$($o.Program)\versionen\runtime-$($i.Runtime)"
$env:KARTEI_DATA = $o.Data; $env:KARTEI_DESKTOP = '1'
& "$r\node.exe" "$r\$($i.Version -replace '[^\w.]', '-')\src\server\cli\password.ts" NAME
```

Danach steht dort ein neues Passwort.

## Entfernen

Entferne Kartei unter **Einstellungen**, **Apps**, **Installierte Apps**. Die Sammlung bleibt in ihrem Ordner. Richtest du
Kartei später wieder ein und wählst denselben Ordner, ist alles wieder da.

## Wenn etwas nicht geht

- **Das Handy findet Kartei nicht.** Ist es im selben WLAN und nicht im Gastnetz? Hast du die Frage von Windows mit
  „Abbrechen“ beantwortet, öffne **Windows-Sicherheit**, **Firewall- und Netzwerkschutz**, **Zugriff von App durch
  Firewall zulassen** und setze bei Kartei die Häkchen.
- **„Die Sammlung ist nicht da“.** Der Ordner liegt wohl auf einem Laufwerk, das gerade fehlt. Schließe es an und klicke
  auf **Noch einmal versuchen**.
- **Etwas anderes.** Der Grund steht in `%LOCALAPPDATA%\Kartei\protokoll.txt`.

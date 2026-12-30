# Kartei installieren

Vom Unraid-Server bis zur App auf dem iPhone. Du brauchst etwa 2 GB freien Arbeitsspeicher und 2 GB Speicherplatz. Mit
der Zeit kommen bis zu 4 GB Kartenbilder dazu.

Die Namen der Menüs stammen aus Unraid 7. Wo hier `SERVER` steht, setzt du den Namen oder die IP-Adresse deines Servers
ein.

1. [Container anlegen](#1-container-anlegen)
2. [Erstes Konto](#2-erstes-konto)
3. [Adresse mit HTTPS](#3-adresse-mit-https)
4. [Auf das iPhone](#4-auf-das-iphone)
5. [Automatische Updates](#5-automatische-updates)
6. [Sichern und wiederherstellen](#6-sichern-und-wiederherstellen)
7. [Passwort vergessen](#7-passwort-vergessen)
8. [Auf einen anderen Server umziehen](#8-auf-einen-anderen-server-umziehen)
9. [Wenn etwas nicht geht](#9-wenn-etwas-nicht-geht)

## 1. Container anlegen

### Mit der Vorlage

1. Öffne in Unraid oben rechts das Terminal und hole die Vorlage:

   ```bash
   wget -O /boot/config/plugins/dockerMan/templates-user/my-kartei.xml https://raw.githubusercontent.com/Pelzebrummi/tcg/main/unraid/kartei.xml
   ```

2. Gehe zu **Docker**, dann **Add Container**, und wähle bei **Template** unter „User templates“ den Eintrag **kartei**.
3. Prüfe den **Datenordner**, siehe [unten](#der-datenordner), und klicke auf **Apply**.
4. Schalte in der Liste der Container **Autostart** ein. Sonst bleibt Kartei nach einem Neustart des Servers aus.

### Von Hand

Lass in **Add Container** die Vorlage weg und trage ein:

| Feld | Wert |
| --- | --- |
| Name | `kartei` |
| Repository | `ghcr.io/pelzebrummi/tcg:latest` |
| Network Type | Bridge |
| Extra Parameters (mit **Advanced View**) | `--restart unless-stopped` |
| **Add another Path, Port, …**, Typ Port | Container Port `4280`, Host Port `4280` |
| **Add another Path, Port, …**, Typ Path | Container Path `/config`, Host Path `/mnt/user/appdata/kartei`, siehe [unten](#der-datenordner) |

Auf einem anderen System mit Docker genügt:

```bash
docker run -d --name kartei --restart unless-stopped \
  -p 4280:4280 \
  -v /pfad/zu/kartei:/config \
  ghcr.io/pelzebrummi/tcg:latest
```

Kartei braucht keine Einstellungen. Möglich sind diese Variablen:

| Variable | Bedeutung | Ohne Angabe |
| --- | --- | --- |
| `PUID`, `PGID` | Benutzer und Gruppe, denen die Dateien gehören | 99 und 100, wie auf Unraid üblich |
| `UMASK` | Rechte neuer Dateien | 022 |
| `KARTEI_PORT` | Port im Container, nur im Netzwerk „Host“ von Bedeutung | 4280 |

### Der Datenordner

In `/config` liegt alles, was ein Update überstehen muss. Darin steckt eine Datenbank, und die gehört direkt auf den
Pool (die SSD), nicht hinter die gemeinsamen Freigaben unter `/mnt/user`. Dafür gibt es zwei Wege:

- **Pfad auf dem Pool:** Trage `/mnt/POOL/appdata/kartei` ein, mit dem Namen deines Pools statt `POOL`. Er steht auf der
  Seite **Main** unter **Pool Devices**, oft ist es `cache`. Ohne Pool nimmst du eine Festplatte, zum Beispiel `disk1`.
- **Freigabe mit exklusivem Zugriff:** Halte das Array an, stelle unter **Settings**, **Global Share Settings** den
  Punkt **Permit exclusive shares** auf **Yes** und starte es wieder. Die Freigabe `appdata` braucht den Pool als
  **Primary storage** und **None** als **Secondary storage**, und der Ordner `appdata` darf auf keinem anderen Laufwerk
  liegen. Steht dann in ihren Einstellungen **Exclusive access: Yes**, passt der vorgegebene Pfad. Sonst nimm den ersten
  Weg.

**Prüfe den Namen des Pools, bevor du ihn einträgst.** Gibt es ihn nicht, legt Unraid den Ordner ohne Meldung im
Arbeitsspeicher an, und beim nächsten Neustart des Servers ist alles darin weg. Gib im Terminal ein:

```bash
df -h /mnt/POOL
```

Ganz rechts muss `/mnt/POOL` stehen. Steht dort nur `/` oder kommt eine Fehlermeldung, stimmt der Name nicht.

Liegt der Ordner ungünstig, warnt die App unter **Mehr**, **Daten und Preise**, und wenn die ganze Sammlung in Gefahr
ist, auch oben auf der Übersicht. Mit einem neuen Pfad allein finge Kartei leer an. Kopiere den Ordner deshalb zuerst:

```bash
docker stop kartei
mkdir -p /mnt/POOL/appdata
docker cp kartei:/config/. /mnt/POOL/appdata/kartei-daten
```

Trage dann unter **Edit** bei `/config` den Pfad `/mnt/POOL/appdata/kartei-daten` ein und klicke auf **Apply**, damit
startet Kartei wieder. Gibt es dort kein Feld dafür, lege es mit **Add another Path, Port, …** an, wie in der Tabelle
unter [Von Hand](#von-hand). Erscheint „Deine Kartei einrichten“, stimmt der Pfad nicht. Lösche den alten Ordner erst,
wenn alles da ist.

## 2. Erstes Konto

Öffne `http://SERVER:4280` im Browser. Es erscheint „Deine Kartei einrichten“. Gib einen Namen und ein Passwort mit
mindestens 8 Zeichen ein und tippe auf **Konto anlegen**.

**Mach das sofort.** Das erste Konto verwaltet die App, und solange es fehlt, kann es jeder anlegen, der die Adresse
erreicht. Weitere Personen bekommen ihr Konto später unter **Mehr**, **Konto**. Jedes Konto hat seine eigene Sammlung.

Der Server lädt inzwischen, was er braucht. Den Fortschritt zeigt die Übersicht unter „Wird eingerichtet“:

| Was | Wie viel | Wie lange |
| --- | --- | --- |
| Kartenkatalog | 164 MB | etwa zwei Minuten |
| Preise des Tages | wenig | gleich danach |
| Kartenerkennung | 280 MB | je nach Internetanschluss |

Du kannst sofort anfangen. Sobald der Katalog da ist, lassen sich Karten suchen und eintragen. Fotos warten, bis auch
die Kartenerkennung da ist, und werden dann von selbst erkannt. Später läuft alles allein: neue Preise jede Nacht um
04:30 Uhr deutscher Zeit, neue Karten einmal pro Woche, eine Sicherung jede Nacht. War der Server aus, holt er das beim
nächsten Start nach.

## 3. Adresse mit HTTPS

Über `http://SERVER:4280` funktioniert Kartei im Heimnetz sofort. Das Live-Bild der Kamera und den Start ohne Verbindung
erlauben Browser aber nur bei einer Adresse mit `https://`.

**Lege dich fest, bevor du die App auf dem iPhone installierst.** Sie gehört fest zu ihrer Adresse. Ändert die sich
später, musst du die App löschen und neu hinzufügen. Fotos, die noch nicht beim Server angekommen sind, gehen dabei
verloren.

| Weg | Dafür | Dagegen |
| --- | --- | --- |
| **Tailscale** (empfohlen) | kostenlos, keine Domain, nichts steht offen im Internet | die Tailscale-App muss auf jedem Gerät laufen |
| Eigene Domain mit Reverse-Proxy | nichts Zusätzliches auf den Geräten | Domain, Zertifikat und Proxy wollen gepflegt werden |
| Cloudflare Tunnel | von überall erreichbar, ohne offenen Port | Cloudflare kann alles mitlesen, die Anmeldung steht öffentlich im Internet |

### Tailscale

Tailscale verbindet deine Geräte zu einem privaten Netz. Kartei bekommt darin eine Adresse mit gültigem Zertifikat.

1. Lege ein Konto auf <https://tailscale.com> an. Öffne die
   [Verwaltung](https://login.tailscale.com/admin/dns), Seite **DNS**, schalte **MagicDNS** ein und klicke unter
   **HTTPS Certificates** auf **Enable HTTPS**.
2. Installiere in Unraid unter **Apps** das Plugin **Tailscale** und melde den Server unter **Settings**, **Tailscale**
   an.
3. Öffne in der Verwaltung die Seite **Machines** und beim Server das Menü am rechten Rand:
   - Wähle **Disable Key Expiry**. **Sonst endet die Verbindung nach 180 Tagen.**
   - Ändere mit **Edit machine name** den Namen, wenn er dir nicht gefällt. Er wird Teil der Adresse und steht später in
     einem öffentlichen Verzeichnis von Zertifikaten. Er sollte also nichts verraten.
4. Gib im Terminal von Unraid ein:

   ```bash
   tailscale serve --bg --https=8443 http://localhost:4280
   ```

   Der Befehl nennt die fertige Adresse, zum Beispiel `https://server.beispiel.ts.net:8443`. Er gilt auch nach einem
   Neustart. Nimm nicht den Port 443: Den braucht Unraid für seine eigene Oberfläche, und das Plugin löscht den Eintrag
   wieder.
5. Installiere Tailscale auf dem iPhone und auf jedem Computer, der diese Adresse benutzen soll, und melde dich mit
   demselben Konto an. Wähle danach auch beim iPhone **Disable Key Expiry**.

Den Schalter **Use Tailscale** in der Vorlage des Containers lässt du aus. Er lädt Tailscale nach jedem Update neu in den
Container, und wenn das einmal nicht klappt, fehlt die Adresse.

### Eigene Domain mit Reverse-Proxy

Leite die Domain an `http://SERVER:4280` weiter. Der Proxy muss den ursprünglichen Hostnamen, das Protokoll und die
Adresse des Geräts mitgeben und Fotos bis 20 MB durchlassen. Nginx Proxy Manager, SWAG, Caddy und Traefik tun das von
sich aus. Für nginx von Hand:

```nginx
client_max_body_size 25m;

location / {
  proxy_pass http://SERVER:4280;
  proxy_set_header Host $http_host;
  proxy_set_header X-Forwarded-Proto $scheme;
  proxy_set_header X-Forwarded-For $remote_addr;
}
```

Kartei braucht eine eigene Domain oder Subdomain, zum Beispiel `kartei.example.de`. Ein Unterordner wie
`example.de/kartei` geht nicht.

Soll die Adresse nur zu Hause gelten, zeigt ihr DNS-Eintrag auf die private IP-Adresse des Proxys, und das Zertifikat
entsteht über DNS (DNS-01). Unterwegs erreichst du sie dann über ein eigenes VPN, zum Beispiel mit WireGuard. Eine
FRITZ!Box blockt solche Antworten, bis du die Domain beim **DNS-Rebind-Schutz** als Ausnahme einträgst, meist unter
**Heimnetz**, **Netzwerk**, **Netzwerkeinstellungen**.

### Cloudflare Tunnel

Der Tunnel macht Kartei ohne offenen Port von überall erreichbar. Der Preis dafür: Cloudflare entschlüsselt die
Verbindung und kann alles lesen, auch deine Sammlung, deine Fotos und dein Passwort. Außerdem kann jeder im Internet die
Seite zum Anmelden aufrufen.

- Lege das [erste Konto](#2-erstes-konto) an, bevor du den Tunnel einrichtest, und nimm ein langes Passwort.
- Trage als Ziel `http://SERVER:4280` ein.
- Setze Cloudflare Access davor. Dann sieht die Seite nur, wer sich vorher bei Cloudflare ausgewiesen hat. Kartei ist
  auf diese zusätzliche Anmeldung vorbereitet.

## 4. Auf das iPhone

1. Öffne die endgültige Adresse mit `https://` in **Safari** und melde dich an. Bei Tailscale muss die Tailscale-App
   eingeschaltet sein.
2. Tippe auf **Teilen** und dann auf **Zu Home-Bildschirm hinzufügen**, in älteren Versionen **Zum Home-Bildschirm**. Je
   nach Einstellung von Safari steckt **Teilen** hinter der Taste **Seitenmenü**. Neuere Versionen zeigen den Eintrag
   erst, wenn du in der unteren Reihe auf den Pfeil **Mehr anzeigen** tippst.
3. Lass **Als Web-App öffnen** eingeschaltet, falls iOS danach fragt, und tippe auf **Hinzufügen**.
4. Öffne Kartei ab jetzt über das neue Symbol, und melde dich an, falls sie danach fragt. Beim Scannen fragt iOS, ob die
   Kamera benutzt werden darf, nach jedem Neustart der App erneut.

Ob alles stimmt, steht in der App unter **Mehr**, **Daten und Preise** auf der Karte „Dieses Gerät“.

Auf einem Android-Gerät heißt der Punkt im Menü des Browsers **App installieren**. Am Computer reicht ein Lesezeichen.

## 5. Automatische Updates

Jede neue Version wird erst geprüft und dann als `latest` veröffentlicht. Watchtower holt sie auf deinen Server.

### Welcher Watchtower läuft?

```bash
docker ps -a --format '{{.Names}}  {{.Image}}  {{.Status}}' | grep -i watchtower
```

- **Keine Ausgabe:** Es läuft keiner. Richte ihn ein, wie unten beschrieben.
- **`nickfedor/watchtower`:** Gut, der wird gepflegt.
- **`containrrr/watchtower`:** Das ist das Original. Es wird seit Dezember 2025 nicht mehr weiterentwickelt und spricht
  eine Sprache, die Docker 29 nicht mehr versteht. Unraid bringt Docker 29 inzwischen mit. Im Protokoll steht dann
  `client version 1.25 is too old`, und **kein Container wird mehr aktualisiert**.

### Ersetzen oder neu einrichten

`nickfedor/watchtower` setzt das Original fort und versteht dieselben Einstellungen. Hast du das Original, klicke in
Unraid unter **Docker** auf sein Symbol, dann auf **Edit**, ändere **Repository** in `nickfedor/watchtower:latest` und
klicke auf **Apply**. Sonst lege einen neuen Container an:

| Feld | Wert |
| --- | --- |
| Name | `watchtower` |
| Repository | `nickfedor/watchtower:latest` |
| Extra Parameters | `--restart unless-stopped` |
| Typ Path | Container Path `/var/run/docker.sock`, Host Path `/var/run/docker.sock` |
| Typ Variable | Key `WATCHTOWER_CLEANUP`, Value `true` |

`WATCHTOWER_CLEANUP` entfernt alte Images nach einem Update. Schalte auch hier **Autostart** ein.

### Wie oft und welche Container

Ohne Angabe sieht Watchtower alle 24 Stunden nach und aktualisiert **jeden** laufenden Container. Beides stellst du mit
Variablen ein:

| Key | Value | Wirkung |
| --- | --- | --- |
| `WATCHTOWER_POLL_INTERVAL` | `600` | sieht alle 600 Sekunden nach |
| `WATCHTOWER_SCHEDULE` | `0 17 3 * * *` | sieht jede Nacht um 03:17 Uhr nach, nicht zusammen mit der ersten Variable |
| `WATCHTOWER_LABEL_ENABLE` | `true` | aktualisiert nur gekennzeichnete Container |

Steht bei deinem Watchtower unter **Post Arguments** schon `--schedule` oder `--interval`, dann ändere den Wert dort und
lass die ersten beiden Variablen weg.

Kartei trägt die Kennzeichnung schon in sich. Mit `WATCHTOWER_LABEL_ENABLE` kümmert sich Watchtower also um Kartei und
sonst um nichts, bis du anderen Containern das Label `com.centurylinklabs.watchtower.enable` mit dem Wert `true` gibst.

Unraid zeigt nach einem Update durch Watchtower manchmal weiter **update ready** an. Das ist nur die Anzeige. Welche
Version läuft, steht in der App unten auf der Seite **Mehr**.

### Wenn ein Update misslingt

Ändert eine neue Version die Datenbank, legt Kartei vorher eine Kopie in `backups` ab. Die Änderung läuft ganz oder gar
nicht. Klappt sie nicht, bleibt deine Sammlung, wie sie war. Der Container läuft weiter, gilt aber als **unhealthy**, und
`http://SERVER:4280` zeigt im Browser die Seite „Kartei macht eine Pause“ mit dem Grund und dem, was zu tun ist. Bei einem
Fehler in der neuen Version ist das nichts: Watchtower bringt die korrigierte, sobald es sie gibt.

Die App auf dem iPhone startet währenddessen wie gewohnt und zeigt den letzten Stand mit dem Hinweis **Nicht verbunden**.
Änderungen kann sie erst wieder speichern, wenn der Server läuft.

Willst du nicht warten, kehre zu einer älteren Version zurück:

1. Suche auf <https://github.com/Pelzebrummi/tcg/pkgs/container/tcg> die letzte Version, die funktioniert hat. Die Namen
   bestehen aus Tag, Uhrzeit und einer Kennung, zum Beispiel `2026.12.29-2114-6e30feb`. Die Kennung der laufenden Version
   zeigt die App unter **Mehr** hinter der Versionsnummer.
2. Trage sie in Unraid unter **Edit** bei **Repository** anstelle von `latest` ein, zum Beispiel
   `ghcr.io/pelzebrummi/tcg:2026.12.29-2114-6e30feb`, und klicke auf **Apply**.
3. Meldet Kartei unter `http://SERVER:4280`, die Datenbank stamme von einer neueren Version, dann
   [stelle](#wiederherstellen) die Datei wieder her, die die Seite nennt. Was du seitdem eingetragen hast, fehlt dann.
4. Trage später wieder `latest` ein. Solange dort eine feste Version steht, gibt es keine Updates.

## 6. Sichern und wiederherstellen

Jede Nacht legt Kartei eine geprüfte Kopie der Datenbank nach `backups` im Datenordner und behält die letzten 14. Sie
enthält Konten, Sammlung, Kaufdaten, Auswertungen und den Wertverlauf, **aber nicht deine Fotos**. Und sie liegt auf
demselben Laufwerk wie das Original.

Sichere deshalb den ganzen Datenordner auf ein anderes Laufwerk, zum Beispiel mit dem Plugin **Appdata Backup**, das den
Container dafür kurz anhält. Sieh einmal nach, ob der Datenordner dort wirklich dabei ist. Weglassen kannst du `cache`
und `models`, denn das holt sich Kartei von selbst wieder. Auch `catalog.db` entsteht neu, nur der Preisverlauf der
einzelnen Karten beginnt dann von vorn.

| Im Datenordner | Inhalt |
| --- | --- |
| `app.db` | Konten, Sammlung, Auswertungen, Wertverlauf |
| `photos` | deine Fotos zu den Karten |
| `photos-alt` | Fotos, zu denen Kartei keine Karte kennt, zum Beispiel nach dem Wiederherstellen einer Sicherung |
| `scans` | Fotos, die noch auf deine Bestätigung warten, und bestätigte noch bis zu einer Woche |
| `backups` | tägliche Kopien von `app.db` und Kopien vor einem Update |
| `catalog.db`, `models`, `cache` | Karten, Preise, Kartenerkennung, Kartenbilder |

### Wiederherstellen

Wechsle im Terminal in den Datenordner, so wie er unter **Edit** steht, und sieh nach, welche Sicherungen es gibt:

```bash
cd /mnt/user/appdata/kartei && ls backups
```

Setze in der zweiten Zeile die gewünschte ein:

```bash
alt=app-alt-$(date +%F-%H%M%S)
cp backups/kartei-2026-12-28.db neu.db &&
  docker stop kartei &&
  mkdir $alt &&
  mv app.db* $alt &&
  mv neu.db app.db
docker start kartei
```

Stimmt der Name nicht, kommt eine Fehlermeldung, und alles bleibt, wie es war. Sonst liegt die bisherige Datenbank jetzt
in einem eigenen Ordner, zum Beispiel `app-alt-2026-12-29-183000`. Willst du sie zurück, nimm in der zweiten Zeile
`app-alt-2026-12-29-183000/app.db` statt der Datei aus `backups`. Sonst kannst du den Ordner löschen.

Fotos, die nun zu keiner Karte gehören, legt Kartei in den Ordner `photos-alt`. Sie kommen von selbst zurück, sobald
wieder die passende Datenbank da ist. Von selbst gelöscht werden sie nie. Brauchst du sie nicht mehr, kannst du den
Inhalt des Ordners löschen.

## 7. Passwort vergessen

Gib im Terminal des Servers ein, mit dem Namen des Kontos statt `NAME`:

```bash
docker exec kartei node src/server/cli/password.ts NAME
```

Der Befehl nennt ein neues Passwort und meldet alle Geräte dieses Kontos ab. Ohne Namen zählt er die vorhandenen Konten
auf. Ändere das Passwort nach dem Anmelden unter **Mehr**, **Konto**. Hat die App wegen vieler Fehlversuche eine Pause
verordnet, warte bis zu 15 Minuten oder starte den Container neu.

## 8. Auf einen anderen Server umziehen

1. Öffne die App auf jedem Gerät noch einmal, damit alle Fotos beim alten Server ankommen, und halte dort den Container
   an.
2. Kopiere den ganzen Datenordner auf den neuen Server. Wem die Dateien gehören, spielt keine Rolle, das richtet Kartei
   beim Start.
3. Lege dort den Container [wie oben](#1-container-anlegen) an, mit diesem Ordner als Datenordner. Konten, Passwörter
   und Sammlung sind sofort wieder da.
4. Behalte die Adresse, dann läuft die App auf dem iPhone einfach weiter. Bei Tailscale heißt das: Benenne in der
   Verwaltung unter **Machines** erst den alten Server um, gib dann dem neuen dessen Namen und wiederhole den Befehl mit
   `tailscale serve`. Mit einer neuen Adresse musst du die App löschen und [neu hinzufügen](#4-auf-das-iphone).

Lass nie zwei Container gleichzeitig mit demselben Datenordner laufen.

## 9. Wenn etwas nicht geht

Zuerst lohnt ein Blick in die App unter **Mehr**, **Daten und Preise**. Mehr verrät das Protokoll: in Unraid ein Klick
auf das Symbol des Containers und dann auf **Logs**, sonst `docker logs kartei`.

| Was du siehst | Woran es liegt | Was hilft |
| --- | --- | --- |
| `http://SERVER:4280` öffnet sich nicht | Der Container läuft nicht, oder ein anderes Programm benutzt den Port. | Protokoll ansehen. Bei belegtem Port unter **Edit** einen anderen eintragen, zum Beispiel 4281, und ihn auch bei Tailscale oder im Proxy ändern. |
| Nach einem Neustart des Servers ist Kartei aus | **Autostart** ist nicht eingeschaltet. | In Unraid unter **Docker** einschalten. |
| Die Adresse mit HTTPS öffnet sich nicht mehr | Tailscale ist auf dem Gerät aus, der Schlüssel ist abgelaufen, oder der Eintrag fehlt. | Tailscale-App einschalten, unter **Machines** nachsehen, `tailscale serve status` im Terminal prüfen. |
| Kein Live-Bild beim Scannen | Die Adresse beginnt nicht mit `https://`, oder die Kamera ist nicht erlaubt. | [HTTPS einrichten](#3-adresse-mit-https). Kartei ganz schließen, neu öffnen und die Kamera erlauben. |
| Die Kamera bleibt auf dem iPhone schwarz | iOS gibt sie manchmal nicht frei. | Kartei ganz schließen und neu öffnen. |
| Fotos warten lange auf die Erkennung | Katalog oder Kartenerkennung fehlen noch. | Unter **Daten und Preise** nachsehen, was noch lädt oder gescheitert ist, und dort **Jetzt ausführen**. |
| „Die Anfrage kam von einer fremden Adresse.“ | Der Reverse-Proxy gibt den Hostnamen nicht weiter. | Die Zeile mit `Host` aus dem [Beispiel](#eigene-domain-mit-reverse-proxy) ergänzen. |
| Fotos lassen sich nicht hochladen, Fehler 413 | Der Reverse-Proxy lässt nur kleine Dateien durch. | `client_max_body_size 25m` setzen. |
| „Zu viele Fehlversuche.“ | Das Passwort war mehrmals falsch. Steht die Anmeldung im Internet, können es auch Fremde versucht haben. | Warten, oder [neu vergeben](#7-passwort-vergessen). Ein Gerät, auf dem du schon einmal angemeldet warst, sperren Fremde nicht aus. |
| „Kartei macht eine Pause“ | Die Datenbank lässt sich nicht öffnen: Platz fehlt, Rechte fehlen, sie ist beschädigt, oder ein Update ist misslungen. | Die Seite nennt den Grund und was zu tun ist. Mehr dazu unter [Wenn ein Update misslingt](#wenn-ein-update-misslingt) und [Wiederherstellen](#wiederherstellen). |
| Preise sind mehrere Tage alt | Eine Quelle war nicht erreichbar. | Kartei versucht es von selbst wieder. Der Grund steht unter **Daten und Preise**. |
| Warnung, dass beim nächsten Update oder Neustart alles weg ist | Der Datenordner liegt im Container oder im Arbeitsspeicher des Servers. Bei `/config` fehlt der Pfad, oder den Pool darin gibt es nicht. | Nichts neu starten und nichts ändern, sondern sofort mit dem Ordner [umziehen](#der-datenordner). |
| Warnung wegen `/mnt/user` | Der Datenordner liegt hinter den gemeinsamen Freigaben. | [Der Datenordner](#der-datenordner) |
| `disk I/O error` im Protokoll | Das Laufwerk ist voll oder defekt, oder in Unraid ist **Tunable (enable Direct IO)** eingeschaltet. | Platz schaffen. Unter **Settings**, **Global Share Settings** auf **Auto** stellen oder mit dem Datenordner [auf den Pool umziehen](#der-datenordner). |
| Der Container startet immer wieder neu | Meist reicht der Arbeitsspeicher nicht, oder `PUID` oder `PGID` ist keine Zahl. | Den Grund nennt das Protokoll. Ein Speicherlimit des Containers entfernen oder auf mindestens 2 GB setzen, `PUID` und `PGID` auf 99 und 100 lassen. |
| Unraid zeigt **update ready**, obwohl Kartei aktuell ist | Watchtower hat aktualisiert, Unraid merkt das nicht. | Nichts, oder einmal **apply update** anklicken. |

Hilft das nicht, beschreibe das Problem auf <https://github.com/Pelzebrummi/tcg/issues>. Nimm vorher Namen und Adressen
aus dem Protokoll, denn dort kann es jeder lesen.

# Fremde Bestandteile

Kartei baut auf der Arbeit vieler anderer auf. Diese Liste nennt, was im Image `ghcr.io/pelzebrummi/tcg`, in der App und
im Release `scan-v1` steckt, und woher der Server im Betrieb seine Daten holt. Sie liegt auch im Image unter
`/app/THIRD-PARTY.md`.

**Nicht enthalten** sind Bilder von Karten und Produkten, der Katalog und Preise, weder im Repository noch im Image oder
im Release. Jeder Server holt sie im Betrieb selbst bei den [Quellen](#quellen-im-betrieb) und behält sie im eigenen
Datenordner.

## Quellen im Betrieb

| Quelle                                                                                                                                | Was der Server dort holt                                              | Bedingungen                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| [CardCorpus](https://cardcorpus.com), [Datensatz auf GitHub](https://github.com/cardcorpus/pokemon-card-dataset)                      | Katalog der Pokémon-Karten                                            | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Kartei übernimmt einen Teil der Angaben und ordnet sie neu. |
| `img.cardcorpus.com`                                                                                                                  | Bilder der Pokémon-Karten                                             | Die Rechte liegen bei den Verlagen, siehe [Marken](#marken-und-karten).                                                |
| [Cardmarket](https://www.cardmarket.com)                                                                                              | Produktlisten und Preislisten                                         | Cardmarket bietet die Dateien allen zum Herunterladen an.                                                              |
| [tcgcsv.com](https://tcgcsv.com)                                                                                                      | Cyberpunk-Karten, versiegelte Produkte und Dollarpreise von TCGplayer | Der Betreiber verlangt keine Erlaubnis und bittet um höchstens einen Abruf am Tag.                                     |
| `tcgplayer-cdn.tcgplayer.com`                                                                                                         | Bilder der Cyberpunk-Karten und der versiegelten Produkte             | Die Rechte liegen bei den Verlagen, siehe [Marken](#marken-und-karten).                                                |
| [Europäische Zentralbank](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html) | Wechselkurs für Dollarpreise                                          | Frei nutzbar mit Angabe der Quelle.                                                                                    |

## Kartenerkennung

Diese Dateien liegen im Release `scan-v1` dieses Repositorys. Der Server lädt sie beim ersten Start in den Ordner
`models`, im Image sind sie nicht.

| Datei                                | Herkunft                                                                      | Lizenz             | Geändert                                                                                                                        |
| ------------------------------------ | ----------------------------------------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `gallery.bin`                        | Bildmerkmale aus dem Index des CardCorpus Scanner, keine Bilder               | CC BY 4.0          | auf 8 Bit verkleinert, zweite Ansichten weggelassen, eigenes Dateiformat, Merkmale neuerer Karten und des Cyberpunk TCG ergänzt |
| `matcher.onnx`                       | Bildvergleich des CardCorpus Scanner, abgeleitet von DINOv3 ViT-S/16 von Meta | DINOv3 License     | in das Format ONNX umgewandelt                                                                                                  |
| `det.onnx`, `rec.onnx`, `chars.json` | Texterkennung PP-OCRv6 small, the PaddlePaddle Authors                        | Apache License 2.0 | Zeichenliste als JSON                                                                                                           |
| `licences.txt`                       | alle Lizenztexte und Hinweise zu diesen Dateien                               |                    |                                                                                                                                 |

**Built with DINOv3.** `matcher.onnx` darf nur unter der
[DINOv3 License](https://github.com/facebookresearch/dinov3/blob/main/LICENSE.md) weitergegeben werden, und nur zusammen
mit ihrem Text. Er steht in `licences.txt`.

CardCorpus Scanner: Copyright 2026 The CardCorpus Authors, <https://cardcorpus.com>. PP-OCR:
<https://github.com/PaddlePaddle/PaddleOCR>.

## Schriften und Symbole

| Was                      | Wo                  | Lizenz und Hinweis                                                                                                     |
| ------------------------ | ------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Phosphor Icons           | Symbole der App     | MIT License, Copyright (c) 2020 Phosphor Icons                                                                         |
| Sofia Sans Condensed     | App und PDF-Dateien | SIL Open Font License 1.1, Copyright 2019 The Sofia Sans Project Authors (https://github.com/lettersoup/Sofia-Sans)    |
| Noto Sans                | PDF-Dateien         | SIL Open Font License 1.1, Copyright 2022 The Noto Project Authors (https://github.com/notofonts/latin-greek-cyrillic) |
| Noto Sans Thai           | PDF-Dateien         | SIL Open Font License 1.1, Copyright 2022 The Noto Project Authors (https://github.com/notofonts/thai)                 |
| Noto Sans JP, KR, SC, TC | PDF-Dateien         | SIL Open Font License 1.1, (c) 2014-2021 Adobe (http://www.adobe.com/), with Reserved Font Name 'Source'               |

Die Schriften der PDF-Dateien sind verändert: auf die benötigten Zeichen verkleinert und zu einer Datei je Schrift
zusammengefasst. In Sofia Sans Condensed sind dort außerdem alle Ziffern gleich breit. Das Symbol der App ist eine
eigene Zeichnung.

## In der App

Diese Pakete sind Teil der Webseite, die der Server ausliefert. Alle stehen unter der [MIT License](#mit-license), nur
idb-keyval unter der Apache License 2.0.

| Pakete                                                                                                                                                                  | Hinweis                                                         |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| react, react-dom, scheduler, use-sync-external-store                                                                                                                    | Copyright (c) Meta Platforms, Inc. and affiliates.              |
| @base-ui/react, @base-ui/utils                                                                                                                                          | Copyright (c) 2019 Material-UI SAS                              |
| @floating-ui/utils                                                                                                                                                      | Copyright (c) 2021-present Floating UI contributors             |
| @phosphor-icons/react                                                                                                                                                   | Copyright (c) 2020 Phosphor Icons                               |
| @tanstack/query-core, @tanstack/query-persist-client-core, @tanstack/react-query, @tanstack/react-query-persist-client, @tanstack/react-virtual, @tanstack/virtual-core | Copyright (c) 2021-present Tanner Linsley                       |
| workbox-core, workbox-precaching, workbox-routing, workbox-strategies                                                                                                   | Copyright 2018 Google LLC                                       |
| idb-keyval                                                                                                                                                              | Copyright 2016, Jake Archibald                                  |
| vite (kleiner Teil, der die Seiten nachlädt)                                                                                                                            | Copyright (c) 2019-present, VoidZero Inc. and Vite contributors |

## Im Image

**Grundlage** ist das offizielle Image `node:24-trixie-slim` mit Debian 13 und Node.js 24. Die Hinweise zu jedem Paket
von Debian liegen unter `/usr/share/doc`, die vollständigen Texte häufiger Lizenzen wie Apache 2.0, GPL 3 und LGPL 3 unter
`/usr/share/common-licenses`. Quelltexte: <https://sources.debian.org>. Die Lizenz von Node.js steht auf
<https://github.com/nodejs/node/blob/main/LICENSE>.

**Mitgelieferte Programmbibliotheken:**

- `@img/sharp-libvips-linux-x64` enthält libvips, glib, pango, librsvg, libheif, libexif, fribidi und proxy-libintl unter
  der LGPL 3, cairo unter der MPL 1.1 und weitere Bibliotheken unter der MIT License und ähnlich freien Lizenzen. Die
  README.md im Ordner des Pakets nennt jede einzelne. Alles steckt unverändert in einer eigenen Datei und lässt sich gegen
  eine andere Fassung austauschen. Quellen und Bauanleitung: <https://github.com/lovell/sharp-libvips>.
- `onnxruntime-node` enthält ONNX Runtime von Microsoft. Dessen Bestandteile stehen in
  <https://github.com/microsoft/onnxruntime/blob/main/ThirdPartyNotices.txt>.
- `better-sqlite3` enthält SQLite, das gemeinfrei ist: <https://sqlite.org/copyright.html>.

**Pakete des Servers.** Ihre Lizenztexte liegen im Image neben jedem Paket in `/app/node_modules`. Für `abstract-logging`,
`brotli`, `dfa`, `onnxruntime-common` und `onnxruntime-node`, die keinen mitbringen, gilt die
[MIT License](#mit-license) unten. Die genauen Versionen stehen in `package-lock.json`.

| Paket                                 | Lizenz            | Copyright                                                                                |
| ------------------------------------- | ----------------- | ---------------------------------------------------------------------------------------- |
| abstract-logging                      | MIT               | James Sumners                                                                            |
| adm-zip                               | MIT               | 2012 Another-D-Mention Software and other contributors                                   |
| ajv                                   | MIT               | 2015-2021 Evgeny Poberezkin                                                              |
| ajv-formats                           | MIT               | 2020 Evgeny Poberezkin                                                                   |
| atomic-sleep                          | MIT               | 2020 David Mark Clements                                                                 |
| avvio                                 | MIT               | 2016-2020 Matteo Collina; 2020-present The Fastify team                                  |
| balanced-match                        | MIT               | Julian Gruber, Isaac Z. Schlueter                                                        |
| better-sqlite3                        | MIT               | 2017 Joshua Wise                                                                         |
| brace-expansion                       | MIT               | Julian Gruber, Isaac Z. Schlueter                                                        |
| brotli                                | MIT               | Devon Govett; Dekoder 2013 Google Inc. (Apache-2.0)                                      |
| content-disposition                   | MIT               | 2014-2017 Douglas Christopher Wilson                                                     |
| cookie                                | MIT               | 2012-2014 Roman Shtylman; 2015 Douglas Christopher Wilson                                |
| define-data-property                  | MIT               | 2023 Jordan Harband                                                                      |
| define-properties                     | MIT               | 2015 Jordan Harband                                                                      |
| depd                                  | MIT               | 2014-2018 Douglas Christopher Wilson                                                     |
| dequal                                | MIT               | Luke Edwards                                                                             |
| detect-libc                           | Apache-2.0        | 2017 Lovell Fuller and others                                                            |
| dfa                                   | MIT               | Devon Govett                                                                             |
| @emnapi/runtime                       | MIT               | 2021-present Toyobayashi                                                                 |
| es-define-property                    | MIT               | 2024 Jordan Harband                                                                      |
| es-errors                             | MIT               | 2024 Jordan Harband                                                                      |
| escape-html                           | MIT               | 2012-2013 TJ Holowaychuk; 2015 Andreas Lubbe; 2015 Tiancheng Timothy Gu                  |
| escape-string-regexp                  | MIT               | Sindre Sorhus                                                                            |
| fast-decode-uri-component             | MIT               | 2018 Tomas Della Vedova; 2017 Justin Ridgewell; 2008-2009 Bjoern Hoehrmann               |
| fast-deep-equal                       | MIT               | 2017 Evgeny Poberezkin                                                                   |
| fast-json-stringify                   | MIT               | 2016-present Matteo Collina; 2016-present The Fastify team                               |
| fast-querystring                      | MIT               | 2022 Yagiz Nizipli                                                                       |
| fast-uri                              | BSD-3-Clause      | 2011-2021 Gary Court; 2021-present The Fastify team                                      |
| fastify                               | MIT               | 2016-present The Fastify team                                                            |
| fastify-plugin                        | MIT               | 2017-present The Fastify team                                                            |
| @fastify/accept-negotiator            | MIT               | 2022-present The Fastify team                                                            |
| @fastify/ajv-compiler                 | MIT               | 2022-present The Fastify team                                                            |
| @fastify/compress                     | MIT               | 2017-present The Fastify team                                                            |
| @fastify/cookie                       | MIT               | 2017-present The Fastify team                                                            |
| @fastify/deepmerge                    | MIT               | 2022-present The Fastify team                                                            |
| @fastify/error                        | MIT               | 2020-present The Fastify team                                                            |
| @fastify/fast-json-stringify-compiler | MIT               | 2022-present The Fastify team                                                            |
| @fastify/forwarded                    | MIT               | 2014-2017 Douglas Christopher Wilson; 2021-present The Fastify team                      |
| @fastify/merge-json-schemas           | MIT               | 2024-present The Fastify team                                                            |
| @fastify/proxy-addr                   | MIT               | 2014-2016 Douglas Christopher Wilson; 2021-present The Fastify team                      |
| @fastify/send                         | MIT               | 2012 TJ Holowaychuk; 2014-2022 Douglas Christopher Wilson; 2023-present The Fastify team |
| @fastify/static                       | MIT               | 2017-present The Fastify team                                                            |
| fastq                                 | ISC               | 2015-2020 Matteo Collina                                                                 |
| fflate                                | MIT               | 2026 Arjun Barrett                                                                       |
| find-my-way                           | MIT               | 2017-2019 Tomas Della Vedova                                                             |
| fontkit                               | MIT               | 2014-present Devon Govett                                                                |
| glob                                  | BlueOak-1.0.0     | Isaac Z. Schlueter and Contributors                                                      |
| global-agent                          | BSD-3-Clause      | 2026 Gajus Kuizinas                                                                      |
| globalthis                            | MIT               | 2016 Jordan Harband                                                                      |
| gopd                                  | MIT               | 2022 Jordan Harband                                                                      |
| has-property-descriptors              | MIT               | 2022 Inspect JS                                                                          |
| http-errors                           | MIT               | 2014 Jonathan Ong; 2016 Douglas Christopher Wilson                                       |
| @img/colour                           | MIT               | 2011-2016 Heather Arthur; 2016-2021 Josh Junon; 2015 Dmitry Ivanov                       |
| @img/sharp-libvips-linux-x64          | LGPL-3.0-or-later | siehe oben                                                                               |
| @img/sharp-linux-x64                  | Apache-2.0        | 2013 Lovell Fuller and others                                                            |
| inherits                              | ISC               | Isaac Z. Schlueter                                                                       |
| ipaddr.js                             | MIT               | 2011-2017 whitequark                                                                     |
| @isaacs/nonrecursive-glob-match       | BlueOak-1.0.0     | Isaac Z. Schlueter and Contributors                                                      |
| json-schema-ref-resolver              | MIT               | 2023-present The Fastify team                                                            |
| json-schema-traverse                  | MIT               | 2017 Evgeny Poberezkin                                                                   |
| light-my-request                      | BSD-3-Clause      | 2012-2014 Walmart; 2012-2017 Project contributors; 2017-present The Fastify team         |
| linebreak                             | MIT               | 2014-present Devon Govett                                                                |
| lru-cache                             | BlueOak-1.0.0     | Isaac Z. Schlueter and Contributors                                                      |
| @lukeed/ms                            | MIT               | Luke Edwards                                                                             |
| matcher                               | MIT               | Sindre Sorhus                                                                            |
| mime                                  | MIT               | 2010 Benjamin Thomas, Robert Kieffer                                                     |
| mime-db                               | MIT               | 2014 Jonathan Ong; 2015-2022 Douglas Christopher Wilson                                  |
| minimatch                             | BlueOak-1.0.0     | Isaac Z. Schlueter and Contributors                                                      |
| minipass                              | BlueOak-1.0.0     | Isaac Z. Schlueter and Contributors                                                      |
| @noble/ciphers                        | MIT               | 2022 Paul Miller; 2016 Thomas Pornin                                                     |
| @noble/hashes                         | MIT               | 2022 Paul Miller                                                                         |
| node-addon-api                        | MIT               | 2017 Node.js API collaborators                                                           |
| object-keys                           | MIT               | 2013 Jordan Harband                                                                      |
| on-exit-leak-free                     | MIT               | 2021 Matteo Collina                                                                      |
| onnxruntime-common                    | MIT               | Microsoft Corporation                                                                    |
| onnxruntime-node                      | MIT               | Microsoft Corporation                                                                    |
| path-scurry                           | BlueOak-1.0.0     | Isaac Z. Schlueter and Contributors                                                      |
| pdfkit                                | MIT               | 2014 Devon Govett                                                                        |
| pend                                  | MIT               | 2014 Andrew Kelley                                                                       |
| pino                                  | MIT               | 2016-present Matteo Collina, David Mark Clements and the Pino contributors               |
| pino-abstract-transport               | MIT               | 2021 pino                                                                                |
| pino-std-serializers                  | MIT               | Mateo Collina, David Mark Clements, James Sumners                                        |
| @pinojs/redact                        | MIT               | 2025 pinojs contributors                                                                 |
| png-js                                | MIT               | 2017 Devon Govett                                                                        |
| process-warning                       | MIT               | 2020-present The Fastify team                                                            |
| quick-format-unescaped                | MIT               | 2016-2019 David Mark Clements                                                            |
| real-require                          | MIT               | 2021 Paolo Insogna and the real-require contributors                                     |
| require-from-string                   | MIT               | Vsevolod Strukchinsky                                                                    |
| restructure                           | MIT               | 2015-present Devon Govett                                                                |
| ret                                   | MIT               | 2011 fent                                                                                |
| reusify                               | MIT               | 2015-2024 Matteo Collina                                                                 |
| rfdc                                  | MIT               | 2019 David Mark Clements                                                                 |
| safe-regex2                           | MIT               | 2019-present The Fastify team                                                            |
| safe-stable-stringify                 | MIT               | Ruben Bridgewater                                                                        |
| secure-json-parse                     | BSD-3-Clause      | 2019 Sideway Inc, and project contributors; 2019-present The Fastify team                |
| semver                                | ISC               | Isaac Z. Schlueter and Contributors                                                      |
| serialize-error                       | MIT               | Sindre Sorhus                                                                            |
| set-cookie-parser                     | MIT               | 2015 Nathan Friedly                                                                      |
| setprototypeof                        | ISC               | 2015 Wes Todd                                                                            |
| sharp                                 | Apache-2.0        | 2013 Lovell Fuller and others                                                            |
| sonic-boom                            | MIT               | 2017 Matteo Collina                                                                      |
| split2                                | ISC               | 2014-2018 Matteo Collina                                                                 |
| statuses                              | MIT               | 2014 Jonathan Ong; 2016 Douglas Christopher Wilson                                       |
| thread-stream                         | MIT               | 2021 Matteo Collina                                                                      |
| toad-cache                            | MIT               | 2023 Igor Savin                                                                          |
| toidentifier                          | MIT               | 2016 Douglas Christopher Wilson                                                          |
| tslib                                 | 0BSD              | Microsoft Corporation                                                                    |
| type-fest                             | MIT oder CC0-1.0  | Sindre Sorhus                                                                            |
| unicode-properties                    | MIT               | 2018 Devon Govett                                                                        |
| unicode-trie                          | MIT               | 2018 Devon Govett                                                                        |
| yauzl                                 | MIT               | 2014 Josh Wolfe                                                                          |
| zod                                   | MIT               | 2025 Colin McDonnell                                                                     |

BlueOak-1.0.0 ist die Blue Oak Model License: <https://blueoakcouncil.org/license/1.0.0>.

## In der Windows-Version

Sie enthält dieselben Pakete wie das Image, in der Fassung für Windows, und liegt als Release `desktop-…` in diesem
Repository. Die Lizenztexte der Pakete liegen neben jedem in `node_modules`. Dazu kommen:

| Bestandteil                               | Lizenz                                | Hinweis                                                                                                                          |
| ----------------------------------------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Node.js 24 (`node.exe`)                   | MIT und weitere                       | Der ganze Text liegt als `LICENSE-node.txt` daneben.                                                                             |
| @img/sharp-win32-x64                      | Apache-2.0 und LGPL-3.0-or-later      | 2013 Lovell Fuller and others. Enthält libvips und die oben genannten Bibliotheken in eigenen Dateien, die austauschbar bleiben. |
| Microsoft Edge WebView2 SDK (im Launcher) | [BSD-3-Clause](#bsd-3-clause-license) | Copyright (C) Microsoft Corporation. All rights reserved.                                                                        |
| qrcode-generator (im Launcher)            | [MIT](#mit-license)                   | Copyright (c) 2009 Kazuhiko Arase. „QR Code“ ist eine eingetragene Marke von DENSO WAVE INCORPORATED.                            |
| Sofia Sans Condensed (im Launcher)        | SIL Open Font License 1.1             | siehe [Schriften und Symbole](#schriften-und-symbole)                                                                            |

## Marken und Karten

Kartei ist ein inoffizielles, privates Projekt. Es wird von keinem der hier genannten Unternehmen herausgegeben,
unterstützt oder genehmigt.

- Pokémon und die Namen der Pokémon sind Marken von Nintendo, Creatures und GAME FREAK. Bilder und Texte der Karten
  gehören The Pokémon Company, Nintendo, Creatures, GAME FREAK und bei älteren Karten Wizards of the Coast.
- Cyberpunk und Cyberpunk 2077 sind Marken von CD PROJEKT. Das Cyberpunk TCG erscheint bei WeirdCo, Bilder und Texte der
  Karten gehören ihren Rechteinhabern.
- Alle anderen Namen gehören ihren jeweiligen Inhabern und dienen nur zur Beschreibung.

## Lizenztexte

### MIT License

Gilt mit den oben genannten Copyright-Hinweisen.

```text
Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the
Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

### BSD 3-Clause License

```text
Copyright (C) Microsoft Corporation. All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are
met:

   * Redistributions of source code must retain the above copyright
notice, this list of conditions and the following disclaimer.
   * Redistributions in binary form must reproduce the above
copyright notice, this list of conditions and the following disclaimer
in the documentation and/or other materials provided with the
distribution.
   * The name of Microsoft Corporation, or the names of its contributors 
may not be used to endorse or promote products derived from this
software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
"AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT
OWNER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

### Apache License 2.0

<https://www.apache.org/licenses/LICENSE-2.0>. Im Image liegt der Text zum Beispiel in
`/app/node_modules/sharp/LICENSE`.

### SIL Open Font License 1.1

<https://openfontlicense.org>. Im Image liegt der Text mit den Hinweisen zu den Schriften in
`/app/src/server/reports/fonts/OFL.txt`.

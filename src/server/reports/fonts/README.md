# Fonts of the PDF reports

All seven files are cut down versions of open fonts under the SIL Open Font License 1.1, see `OFL.txt`.

| File                        | Used for                                                             |
| --------------------------- | -------------------------------------------------------------------- |
| `noto-sans.woff`            | text in Latin, Greek and Cyrillic, common symbols                    |
| `sofia-sans-condensed.woff` | titles and large amounts, weight 600                                 |
| `noto-sans-jp.woff`         | Japanese: all characters of code page 932, and symbols of every kind |
| `noto-sans-kr.woff`         | Korean: all of code page 949 except Chinese characters               |
| `noto-sans-sc.woff`         | simplified Chinese: all of GB 2312                                   |
| `noto-sans-tc.woff`         | traditional Chinese: all of Big5                                     |
| `noto-sans-thai.woff`       | Thai                                                                 |

Together they also have every character of the card catalogue. `characters.json` lists those characters by language;
`fonts.test.ts` checks that each one can be printed.

`build.py` made the files from the npm packages of `@fontsource` (version 6.0) with fontTools 4.63 and brotli. It puts
the many small files of a package together, leaves out what is not needed and saves WOFF, because pdfkit cannot embed
WOFF2. In Sofia Sans Condensed it makes digits of equal width the standard.

Run it again when new sets bring characters that are missing. In a folder outside the project:

    npm install --ignore-scripts @fontsource/noto-sans @fontsource/noto-sans-jp @fontsource/noto-sans-kr \
      @fontsource/noto-sans-sc @fontsource/noto-sans-tc @fontsource/noto-sans-thai @fontsource/sofia-sans-condensed
    pip install fonttools brotli
    python <project>/src/server/reports/fonts/build.py node_modules/@fontsource <data folder>/catalog.db

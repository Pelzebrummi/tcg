"""Builds the fonts of the PDF from the @fontsource packages. See README.md.

    python build.py <folder of the @fontsource packages> <catalog.db>

The packages cut every typeface into many small files. This puts together one file per typeface with the characters
that are needed, and writes the characters of the catalogue to characters.json for the test.
"""

import json
import re
import sqlite3
import sys
import tempfile
from collections import defaultdict
from pathlib import Path

from fontTools import subset
from fontTools.merge import Merger
from fontTools.ttLib import TTFont

HERE = Path(__file__).parent
PACKAGES, CATALOG = Path(sys.argv[1]), Path(sys.argv[2])

HAN = set(range(0x4E00, 0xA000))
SYMBOLS = {*range(0x2010, 0x2C00), *range(0x3000, 0x3400), *range(0xFF00, 0xFFF0)}


def catalogue_characters():
    """Characters of everything a report prints about a card, by language. Latin and Cyrillic share one entry."""
    db = sqlite3.connect(f"{CATALOG.resolve().as_uri()}?mode=ro", uri=True)
    found = defaultdict(set)
    for query in (
        "SELECT langs, name, number, rarity, artist, attrs FROM print",
        "SELECT lang, name, code, series FROM card_set",
        "SELECT 'de', name_alt FROM print UNION SELECT 'de', name_alt FROM card_set",
        "SELECT DISTINCT 'de', label FROM variant",
    ):
        for langs, *texts in db.execute(query):
            lang = langs.split(",")[0]
            group = found[lang if lang in ("ja", "ko", "zh-Hans", "zh-Hant", "th") else "western"]
            for text in filter(None, texts):
                group.update(str(list(json.loads(text).values())) if text.startswith("{") else text)
    db.close()
    return {lang: "".join(sorted(chars)) for lang, chars in sorted(found.items())}


def standard(encoding):
    """All two-byte characters of a national standard, without its private ones."""
    pairs = (bytes([a, b]) for a in range(0x81, 0xFF) for b in range(0x40, 0xFF))
    return {ord(c) for pair in pairs for c in pair.decode(encoding, "ignore") if not 0xE000 <= ord(c) < 0xF900}


def use_tabular_digits(font):
    """Digits of equal width by default, so that amounts line up. The feature pnum leads back to the others."""
    gsub = font["GSUB"].table
    equal = {}
    for record in gsub.FeatureList.FeatureRecord:
        if record.FeatureTag == "tnum":
            for index in record.Feature.LookupListIndex:
                for table in gsub.LookupList.Lookup[index].SubTable:
                    equal.update(table.mapping)
    for table in font["cmap"].tables:
        table.cmap = {char: equal.get(glyph, glyph) if chr(char) in "0123456789" else glyph
                      for char, glyph in table.cmap.items()}


def rename(font, family, style):
    names = font["name"]
    # Copyright and licence stay.
    names.names = [n for n in names.names if n.nameID in (0, 13, 14) and n.platformID == 3]
    full, short = f"{family} {style}", f"{family.replace(' ', '')}-{style}"
    for id, text in {1: family, 2: style, 3: f"{full}, Kartei", 4: full, 6: short}.items():
        names.setName(text, id, 3, 1, 0x409)


def build(file, family, wanted=None, weight=400, style="Regular", shaping=False):
    """Without `wanted` everything is kept. Shaping keeps kerning and combining marks, which Han has no use for."""
    package = family.lower().replace(" ", "-")
    options = subset.Options(hinting=False, notdef_outline=True, layout_features=[], name_IDs=["*"])
    options.drop_tables += ["BASE", "STAT", "vhea", "vmtx", "gasp"]
    if shaping:
        options.layout_features = ["ccmp", "locl", "liga", "kern", "mark", "mkmk", "pnum"]
    else:
        options.drop_tables += ["GSUB", "GPOS", "GDEF"]
    # The files without a number are the large ones, the numbered ones have what is missing there.
    sources = [f for f in (PACKAGES / package / "files").glob(f"*-{weight}-normal*.woff2") if "devanagari" not in f.name]
    sources.sort(key=lambda f: [int(n) for n in re.findall(r"normal-(\d+)", f.name)])
    found, parts = set(), []
    with tempfile.TemporaryDirectory() as folder:
        for source in sources:
            font = subset.load_font(source, options)
            new = set(font.getBestCmap()) - found
            if wanted is not None:
                new &= wanted
            if not new:
                continue
            found |= new
            if weight != 400:
                use_tabular_digits(font)
            subsetter = subset.Subsetter(options)
            subsetter.populate(unicodes=new)
            subsetter.subset(font)
            font.flavor = None
            parts.append(str(Path(folder, f"{len(parts)}.ttf")))
            font.save(parts[-1])
        font = Merger().merge(parts) if len(parts) > 1 else TTFont(parts[0])
        rename(font, family, style)
        font.flavor = "woff"
        font.save(HERE / file)
        font.close()
    print(f"{file}: {len(found)} characters, {(HERE / file).stat().st_size // 1024} KB")


characters = catalogue_characters()
(HERE / "characters.json").write_text(json.dumps(characters, ensure_ascii=False, indent=2) + "\n", "utf-8", newline="\n")
used = {lang: set(map(ord, text)) for lang, text in characters.items()}

build("noto-sans.woff", "Noto Sans", shaping=True)
build("sofia-sans-condensed.woff", "Sofia Sans Condensed", weight=600, style="SemiBold", shaping=True)
build("noto-sans-thai.woff", "Noto Sans Thai", {*range(0x0E00, 0x0E80), 0x25CC}, shaping=True)
build("noto-sans-jp.woff", "Noto Sans JP", standard("cp932") | SYMBOLS | used["ja"])
build("noto-sans-kr.woff", "Noto Sans KR", standard("cp949") - HAN | used["ko"])
build("noto-sans-sc.woff", "Noto Sans SC", standard("gb2312") | used["zh-Hans"])
build("noto-sans-tc.woff", "Noto Sans TC", standard("big5") | used["zh-Hant"])

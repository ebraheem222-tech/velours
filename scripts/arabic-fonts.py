#!/usr/bin/env python3
"""
Small Arabic typefaces for the store: Readex Pro (text) and El Messiri (headlines).

    pip install fonttools brotli
    python scripts/arabic-fonts.py

Google serves each of them as one file of Arabic letters and one of Latin, both able to draw every
weight. An Arabic page needs all four, because spaces, digits and full stops are in the Latin files:
100 KB, and nothing is painted before the first two have arrived. The files made here hold what an
Arabic line is made of (the letters, spaces, digits and punctuation) in the weights the store draws:

- Readex Pro: one file for the weights 400 to 700. The first screen has two of them (text and
  buttons), so a file per weight would let the buttons flicker while theirs is on its way.
- El Messiri: one file per weight. Headlines are all one weight, and the first screen needs only that.

Every letter is drawn exactly as before: the outlines, widths and joining rules are Google's, cut and
put together, never redrawn. What is left out (Latin letters, rare signs) still comes from Google's
files, which stay next in the list of typefaces (apps/web/src/lib/fonts.ts) and are fetched only by a
page that has such a letter.

Reads assets/fonts/arabic (Google's files, as next/font fetched them in December 2026; SIL Open Font
License), writes apps/web/src/fonts/arabic: the .woff2 files and arabic.css, which declares them.
"""

import io
import logging
import tempfile
from pathlib import Path

from fontTools import subset
from fontTools.designspaceLib import AxisDescriptor, DesignSpaceDocument, SourceDescriptor
from fontTools.merge import Merger
from fontTools.ttLib import TTFont
from fontTools.varLib import build as build_variable
from fontTools.varLib import instancer

ROOT = Path(__file__).resolve().parent.parent
SOURCES = ROOT / "assets" / "fonts" / "arabic"
OUT = ROOT / "apps" / "web" / "src" / "fonts" / "arabic"

ARABIC = set(range(0x600, 0x700))
# What an Arabic line borrows from the Latin files: space, digits and punctuation. Signs that come with
# Latin words (@, #, _ and so on) are left where those words' letters are.
NOT_LETTERS = {ord(c) for c in " !\"%&'()*+,-./0123456789:;=?\u00a0\u00a9\u00ab\u00b0\u00b7\u00bb\u00d7"} | {
    ord(c) for c in "\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\u20ac\u2212"
}
# What browsers apply to text by themselves: the joining forms, ligatures, marks and kerning. Fractions,
# raised digits and the like have to be asked for, and the store's stylesheets never do.
FEATURES = ["ccmp", "locl", "isol", "init", "medi", "fina", "rlig", "liga", "clig", "calt", "kern", "mark", "mkmk"]
# Invisible signs that steer joining and direction (prices carry U+200F). They have no picture in any
# of the files; named here so that a page does not fetch another file to look for one.
STEERING = {0x200C, 0x200D, 0x200E, 0x200F, 0x2066, 0x2067, 0x2068, 0x2069}


def cut(font: TTFont, codes: set[int]) -> TTFont:
    options = subset.Options()
    options.layout_features = FEATURES
    options.name_IDs = [0, 1, 2, 5, 13, 14]  # the copyright and licence stay in every file
    options.notdef_outline = True
    options.hinting = False
    options.glyph_names = True  # for putting the two halves together; dropped when saving
    s = subset.Subsetter(options)
    s.populate(unicodes=codes)
    s.subset(font)
    return font


def at_weight(name: str, weight: int, codes: set[int], folder: Path) -> Path:
    """One of Google's files, cut to `codes` and fixed at one weight."""
    font = cut(TTFont(SOURCES / f"{name}.woff2"), codes)
    font = instancer.instantiateVariableFont(font, {"wght": weight})
    font.flavor = None
    path = folder / f"{name}-{weight}.ttf"
    font.save(path)
    return path


def whole(family: str, weight: int, folder: Path) -> TTFont:
    """The Arabic letters and the Latin file's signs in one font. No code is in both halves."""
    halves = [at_weight(f"{family}-latin", weight, NOT_LETTERS, folder), at_weight(f"{family}-arabic", weight, ARABIC, folder)]
    return Merger().merge([str(p) for p in halves])


def variable(family: str, low: int, high: int, folder: Path) -> TTFont:
    """One font for every weight from `low` to `high`; both must be weights the designer drew."""
    space = DesignSpaceDocument()
    space.addAxis(AxisDescriptor(tag="wght", name="Weight", minimum=low, default=low, maximum=high))
    for weight in (low, high):
        path = folder / f"{family}-{weight}-whole.ttf"
        whole(family, weight, folder).save(path)
        space.addSource(SourceDescriptor(path=str(path), name=str(weight), location={"Weight": weight}, familyName=family))
    font, _, _ = build_variable(space)
    return font


def save(font: TTFont, name: str) -> tuple[str, list[int]]:
    # Reopened first, so that tables are written afresh and without glyph names.
    buffer = io.BytesIO()
    font.save(buffer)
    buffer.seek(0)
    font = TTFont(buffer)
    font["post"].formatType = 3.0
    font.flavor = "woff2"
    font.save(OUT / name)
    print(f"{name:24} {(OUT / name).stat().st_size / 1024:5.1f} KB, {len(font.getGlyphOrder())} glyphs")
    return name, sorted(font.getBestCmap())


def ranges(codes: set[int]) -> str:
    out: list[list[int]] = []
    for c in sorted(codes):
        if out and c == out[-1][1] + 1:
            out[-1][1] = c
        else:
            out.append([c, c])
    return ", ".join(f"U+{a:04X}" if a == b else f"U+{a:04X}-{b:04X}" for a, b in out)


def face(family: str, weight: str, file: str, codes: set[int]) -> str:
    return (
        "@font-face {\n"
        f'  font-family: "{family}";\n'
        "  font-style: normal;\n"
        f"  font-weight: {weight};\n"
        "  font-display: swap;\n"
        f'  src: url("./{file}") format("woff2");\n'
        f"  unicode-range: {ranges(codes)};\n"
        "}\n"
    )


def main() -> None:
    logging.disable(logging.WARNING)
    OUT.mkdir(parents=True, exist_ok=True)
    rules = [
        "/*\n"
        " * Made by scripts/arabic-fonts.py; do not edit. Readex Pro and El Messiri cut to what an Arabic\n"
        " * line is made of. Every other letter comes from the full typefaces (lib/fonts.ts).\n"
        " */\n"
    ]
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp)
        # The whole Arabic block is claimed, also the few letters a typeface lacks: joined letters
        # must come from one file, and Google's files have no more of them than these.
        name, codes = save(variable("readex-pro", 400, 700, folder), "readex-pro.woff2")
        rules.append(face("Velours Readex", "400 700", name, ARABIC | set(codes) | STEERING))
        for weight in (400, 500, 600, 700):
            name, codes = save(whole("el-messiri", weight, folder), f"el-messiri-{weight}.woff2")
            rules.append(face("Velours Messiri", str(weight), name, ARABIC | set(codes) | STEERING))
    (OUT / "arabic.css").write_text("".join(rules), encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()

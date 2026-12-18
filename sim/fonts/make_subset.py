"""Make NotoSansSC-Regular-subset.ttf, the font a report's Chinese is drawn and set in (README.md says why and from what).

Usage, from the repository's root:

    python -I sim/fonts/make_subset.py <path to NotoSansSC-Regular.otf>

It keeps, of Noto Sans SC Regular, the 6,763 Chinese characters of GB 2312, the CJK punctuation (U+3000 to U+303F), the
full-width forms (U+FF00 to U+FFEF), Basic Latin, Latin-1, what the source has of Latin Extended-A, General Punctuation
(U+2010 to U+203F), − ≈ ≤ ≥ €, and every Han character or punctuation mark the Chinese catalogue writes
(web/lib/i18n/catalogue/zh.ts and zh/). It turns the CFF outlines into TrueType ones, which reportlab can embed in a PDF,
and writes the font beside this script. fontTools comes with matplotlib. Run again when the catalogue gains a character the
font lacks (sim/tests/test_report_render.py says which).
"""
from __future__ import annotations

import hashlib
import sys
import unicodedata
from pathlib import Path

from fontTools import subset
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont, newTable

HERE = Path(__file__).resolve().parent
CATALOGUE = HERE.parent.parent / "web" / "lib" / "i18n" / "catalogue"
OUT = HERE / "NotoSansSC-Regular-subset.ttf"
# github.com/notofonts/noto-cjk, commit f8d157532fbfaeda587e826d4cd5b21a49186f7c, Sans/SubsetOTF/SC/NotoSansSC-Regular.otf
SOURCE_SHA256 = "faa6c9df652116dde789d351359f3d7e5d2285a2b2a1f04a2d7244df706d5ea9"
BLOCKS = [*range(0x3000, 0x3040), *range(0xFF00, 0xFFF0)]                       # CJK punctuation, full-width forms
LATIN = [*range(0x20, 0x7F), *range(0xA0, 0x180), *range(0x2010, 0x2040),       # Basic Latin, Latin-1, Latin Extended-A,
         0x2212, 0x2248, 0x2264, 0x2265, 0x20AC]                                # General Punctuation; − ≈ ≤ ≥ €


def gb2312_hanzi() -> set[str]:
    """The 6,763 Chinese characters of GB 2312, its rows 16 to 87, from Python's own codec."""
    chars = set()
    for row in range(16, 88):
        for cell in range(1, 95):
            try:
                chars.add(bytes([0xA0 + row, 0xA0 + cell]).decode("gb2312"))
            except UnicodeDecodeError:      # the last five places of row 55 are empty
                pass
    return chars


def is_han_or_punctuation(char: str) -> bool:
    return ord(char) > 0x7F and (unicodedata.category(char).startswith("P")
                                 or unicodedata.name(char, "").startswith(("CJK UNIFIED IDEOGRAPH", "CJK COMPATIBILITY IDEOGRAPH")))


def catalogue_chars(folder: Path = CATALOGUE) -> set[str]:
    """Every Han character and punctuation mark the Chinese catalogue writes (zh.ts and the files of zh/)."""
    paths = [folder / "zh.ts", *sorted((folder / "zh").rglob("*.ts"))]
    return {char for path in paths for char in path.read_text(encoding="utf-8") if is_han_or_punctuation(char)}


def wanted() -> set[str]:
    return gb2312_hanzi() | {chr(code) for code in BLOCKS + LATIN} | catalogue_chars()


def to_truetype(font: TTFont) -> None:
    """The CFF outlines as TrueType ones (quadratic, at most one unit of the 1,000 off), which reportlab can embed; unhinted,
    so FreeType's autohinter draws them in the figures."""
    order = font.getGlyphOrder()
    glyphs = font.getGlyphSet()
    glyf = newTable("glyf")
    glyf.glyphOrder = order
    glyf.glyphs = {}
    for name in order:
        pen = TTGlyphPen(glyphs)
        glyphs[name].draw(Cu2QuPen(pen, max_err=1.0, reverse_direction=True))
        glyf.glyphs[name] = pen.glyph()
    font["glyf"] = glyf
    font["loca"] = newTable("loca")
    del font["CFF "]
    if "VORG" in font:
        del font["VORG"]
    hmtx = font["hmtx"]
    for name in order:                      # a left side bearing is its outline's left edge
        glyph = glyf[name]
        glyph.recalcBounds(glyf)
        hmtx[name] = (hmtx[name][0], glyph.xMin if glyph.numberOfContours else 0)
    maxp = font["maxp"]
    maxp.tableVersion = 0x00010000
    for field in ("maxTwilightPoints", "maxStorage", "maxFunctionDefs", "maxInstructionDefs", "maxStackElements",
                  "maxSizeOfInstructions", "maxPoints", "maxContours", "maxCompositePoints", "maxCompositeContours",
                  "maxComponentElements", "maxComponentDepth"):
        setattr(maxp, field, 0)             # the outline counts are recalculated on save
    maxp.maxZones = 1
    post = font["post"]
    post.formatType = 3.0                   # no glyph names
    post.extraNames, post.mapping = [], {}
    font["head"].glyphDataFormat = 0
    font.sfntVersion = "\x00\x01\x00\x00"


def main(source: str) -> None:
    digest = hashlib.sha256(Path(source).read_bytes()).hexdigest()
    if digest != SOURCE_SHA256:
        sys.exit(f"{source} is not the font this subset is made from (sha256 {digest}, expected {SOURCE_SHA256})")
    hanzi = gb2312_hanzi()
    assert len(hanzi) == 6763, len(hanzi)
    # fontTools' default options and its default layout features (matplotlib lays text out with them), but every entry of the
    # name table, so that the font keeps its copyright, trademark and licence (OFL.txt), and a .notdef that is drawn; the
    # source's CFF hints do not survive the TrueType outlines, so they are not kept. The bounds and maxp are recalculated for
    # the new outlines; the timestamps stay the source's, so that the same source makes the same bytes.
    options = subset.Options()
    options.name_IDs = ["*"]
    options.notdef_outline = True
    options.hinting = False
    options.recalc_bounds = True
    font = subset.load_font(source, options)
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=sorted(ord(char) for char in wanted()))
    subsetter.subset(font)
    to_truetype(font)
    subset.save_font(font, str(OUT), options)
    extra = sorted(catalogue_chars() - hanzi - {chr(code) for code in BLOCKS + LATIN})
    print(f"{OUT.name}: {OUT.stat().st_size:,} bytes, {len(font.getGlyphOrder()):,} glyphs, {len(font.getBestCmap()):,} characters; "
          f"from the catalogue beyond GB 2312 and the ranges: {' '.join(f'U+{ord(c):04X}' for c in extra) or 'none'}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])

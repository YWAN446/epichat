"""Make NotoSansSC-Regular-subset.otf, the font the report's figures draw Chinese with (README.md says why and from what).

Usage, from the repository's root:

    python -I sim/fonts/make_subset.py <path to NotoSansSC-Regular.otf>

It keeps, of Noto Sans SC Regular, the 6,763 Chinese characters of GB 2312, the CJK punctuation (U+3000 to U+303F), the
full-width forms (U+FF00 to U+FFEF) and every Han character or punctuation mark the Chinese catalogue writes
(web/lib/i18n/catalogue/zh), and writes the subset beside this script. fontTools comes with matplotlib. Run again when the
catalogue gains a character GB 2312 lacks (sim/tests/test_report_render.py says which).
"""
from __future__ import annotations

import hashlib
import sys
import unicodedata
from pathlib import Path

from fontTools import subset

HERE = Path(__file__).resolve().parent
CATALOGUE = HERE.parent.parent / "web" / "lib" / "i18n" / "catalogue" / "zh"
OUT = HERE / "NotoSansSC-Regular-subset.otf"
# github.com/notofonts/noto-cjk, commit f8d157532fbfaeda587e826d4cd5b21a49186f7c, Sans/SubsetOTF/SC/NotoSansSC-Regular.otf
SOURCE_SHA256 = "faa6c9df652116dde789d351359f3d7e5d2285a2b2a1f04a2d7244df706d5ea9"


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
    """Every Han character and punctuation mark the Chinese catalogue writes."""
    return {char for path in sorted(folder.rglob("*.ts")) for char in path.read_text(encoding="utf-8") if is_han_or_punctuation(char)}


def wanted() -> set[str]:
    blocks = {chr(code) for code in [*range(0x3000, 0x3040), *range(0xFF00, 0xFFF0)]}
    return gb2312_hanzi() | blocks | catalogue_chars()


def main(source: str) -> None:
    digest = hashlib.sha256(Path(source).read_bytes()).hexdigest()
    if digest != SOURCE_SHA256:
        sys.exit(f"{source} is not the font this subset is made from (sha256 {digest}, expected {SOURCE_SHA256})")
    hanzi = gb2312_hanzi()
    assert len(hanzi) == 6763, len(hanzi)
    # fontTools' default options (its default layout features, and the font's hints, which matplotlib 3.11 draws with), but
    # every entry of the name table, so that the subset keeps its copyright, trademark and licence (OFL.txt)
    options = subset.Options()
    options.name_IDs = ["*"]
    font = subset.load_font(source, options)
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=sorted(ord(char) for char in wanted()))
    subsetter.subset(font)
    subset.save_font(font, str(OUT), options)
    extra = sorted(catalogue_chars() - hanzi - {chr(code) for code in [*range(0x3000, 0x3040), *range(0xFF00, 0xFFF0)]})
    print(f"{OUT.name}: {OUT.stat().st_size:,} bytes, {len(font.getBestCmap()):,} characters; "
          f"from the catalogue beyond GB 2312 and the two blocks: {' '.join(f'U+{ord(c):04X}' for c in extra) or 'none'}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])

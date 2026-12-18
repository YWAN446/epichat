# The font for Chinese in a report's figures

`NotoSansSC-Regular-subset.otf` is a cut-down copy of Noto Sans SC Regular. It lets the Word and PDF downloads of a report draw Chinese in their figures and in the model's diagram.

## Why it is here

`sim/report_render.py` draws a report's figures and its diagram with matplotlib. matplotlib's own font, DejaVu Sans, has no Chinese, so without this font a report written in Chinese would show empty boxes in its pictures. `figure_png` and `diagram_png` add this font to matplotlib's font manager once and draw with the family list `["DejaVu Sans", "Noto Sans SC"]`. Latin text is still drawn in DejaVu Sans, and only the characters DejaVu Sans lacks come from this font. A figure with no Chinese is drawn exactly as before. If the file is missing, or matplotlib is older than 3.6 (the first version that falls back from one font of a list to the next), the pictures are drawn as before: Chinese shows as boxes, and nothing fails.

The PDF's text does not use this font. It uses DejaVu Sans, or reportlab's built-in STSong-Light when the text holds Chinese.

The font ships in the repository because the service does not download anything when it runs. On Vercel, the function's bundle holds every file of `sim/` except those its `excludeFiles` in `vercel.json` names (the tests, the demographics cache, `__pycache__`, `.venv`). `sim/Dockerfile` copies `sim/` whole. Either way, the font reaches the service.

## Where it came from

- Repository: https://github.com/notofonts/noto-cjk
- Commit: `f8d157532fbfaeda587e826d4cd5b21a49186f7c`
- Path: `Sans/SubsetOTF/SC/NotoSansSC-Regular.otf` (version 2.004, 8,331,336 bytes)
- sha256 of the source: `faa6c9df652116dde789d351359f3d7e5d2285a2b2a1f04a2d7244df706d5ea9`

## What it keeps

- The 6,763 Chinese characters of GB 2312 (its rows 16 to 87, as Python's `gb2312` codec reads them).
- CJK punctuation, U+3000 to U+303F.
- Full-width forms, U+FF00 to U+FFEF. Sixteen of these code points are unassigned or half-width Hangul and are not in the source.
- Every Han character and punctuation mark that the Chinese catalogue (`web/lib/i18n/catalogue/zh`) writes. On 18 December 2026 this added five marks: U+00B7 U+2013 U+201C U+201D U+2026. DejaVu Sans has all five, so it is DejaVu Sans that draws them.

That is 7,056 characters. The file is 1,795,228 bytes, with sha256 `29d5df6c5b319baacac4cd91804913e50409dc5f71d88598ea4ff719844c85eb`.

The subset is CFF OpenType, made with fontTools' default options but one: it keeps every entry of the name table, so the file carries its copyright, trademark and licence. The defaults keep the font's hints, which matplotlib 3.11 draws with (`text.hinting: default`). Dropping the hints would save 15% of the file but changes the drawing and makes small text lighter. The defaults also keep fontTools' default layout features: dropping them changes no pixel but saves only 1%.

## How to make it again

From the repository's root, with the source font downloaded from the commit above:

```
python -I sim/fonts/make_subset.py <path to NotoSansSC-Regular.otf>
```

`make_subset.py` checks the source's sha256 and writes the subset beside itself. It needs fontTools, which comes with matplotlib. The file above was made with fontTools 4.66.1. The same source and the same fontTools give the same bytes.

When the Chinese catalogue gains a character the font lacks, `sim/tests/test_report_render.py` fails and names the character. Run the script again and commit the new font.

## Licence

SIL Open Font License 1.1: `OFL.txt` is the `LICENSE` file of the noto-cjk repository at that commit, verbatim. The font's copyright notice reads "© 2014-2021 Adobe (http://www.adobe.com/)", and "Noto is a trademark of Google Inc." A modified version may not use a Reserved Font Name. The licence file names none, and the Noto CJK fonts' only one, "Source" (from Adobe's Source Han Sans), is not part of "Noto Sans SC". The subset therefore keeps that name, which is the family name matplotlib finds it by.

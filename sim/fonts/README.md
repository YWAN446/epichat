# The font for Chinese in a report

`NotoSansSC-Regular-subset.ttf` is a cut-down copy of Noto Sans SC Regular. It lets the Word and PDF downloads of a report show Chinese in their figures and in the model's diagram, and it is the font a Chinese report's PDF is set in.

## Why it is here

`sim/report_render.py` draws a report's figures and its diagram with matplotlib. matplotlib's own font, DejaVu Sans, has no Chinese, so without this font a report written in Chinese would show empty boxes in its pictures. `figure_png` and `diagram_png` add this font to matplotlib's font manager once and draw with the family list `["DejaVu Sans", "Noto Sans SC"]`, one picture at a time. Latin text is still drawn in DejaVu Sans, and only the characters DejaVu Sans lacks come from this font. A figure with no Chinese is drawn exactly as before. If the file is missing, or matplotlib is older than 3.6 (the first version that falls back from one font of a list to the next), the pictures are drawn as before: Chinese shows as boxes, and nothing fails.

The PDF's text is set in DejaVu Sans when the report has no Chinese. A Chinese report's PDF is set in this font, embedded in the file, with DejaVu Sans for a character this font lacks (a Polish Ł, say). Where a character is in neither font (a Han character outside GB 2312, a kana, a Hangul syllable), or this file is missing or cannot be read, the PDF is set in reportlab's built-in STSong-Light, which is not embedded: the reader's viewer chooses a font for it. That path prints the minus sign as "-". The Word file names no font: Word chooses one.

The font ships in the repository because the service does not download anything when it runs. On Vercel, the function's bundle holds every file of `sim/` except those its `excludeFiles` in `vercel.json` names (the tests, the demographics cache, `__pycache__`, `.venv`). `sim/Dockerfile` copies `sim/` whole. Either way, the font reaches the service.

## Where it came from

- Repository: https://github.com/notofonts/noto-cjk
- Commit: `f8d157532fbfaeda587e826d4cd5b21a49186f7c`
- Path: `Sans/SubsetOTF/SC/NotoSansSC-Regular.otf` (version 2.004, 8,331,336 bytes)
- sha256 of the source: `faa6c9df652116dde789d351359f3d7e5d2285a2b2a1f04a2d7244df706d5ea9`

## What it keeps

- The 6,763 Chinese characters of GB 2312 (its rows 16 to 87, as Python's `gb2312` codec reads them).
- CJK punctuation, U+3000 to U+303F (64).
- Full-width forms, U+FF00 to U+FFEF (224). Sixteen of these code points are unassigned or half-width Hangul and are not in the source.
- Basic Latin, U+0020 to U+007E (95), and Latin-1, U+00A0 to U+00FF (96), so that Latin words, ×, and the no-break space are set in the same font as the Chinese around them.
- What the source has of Latin Extended-A, U+0100 to U+017F: 30 of its 128 letters (Ā ā Ă ă Đ đ Ē ē Ě ě Ĩ ĩ Ī ī Ń ń Ň ň Ō ō Ŏ ŏ Œ œ Ũ ũ Ū ū Ŭ ŭ). It has no Ł or ź, for instance.
- What the source has of General Punctuation, U+2010 to U+203F: 27 of 48 code points, among them – — ‘ ’ “ ” • … ‰.
- − (U+2212), ≈ ≤ ≥, and €.
- Every Han character and punctuation mark that the Chinese catalogue writes (`web/lib/i18n/catalogue/zh.ts` and the files of `web/lib/i18n/catalogue/zh/`). On 18 December 2026 that added none: the catalogue's five marks beyond GB 2312 (· – “ ” …) are now inside the ranges above.

That is 7,304 characters, in 7,371 glyphs. The file is 2,049,500 bytes, with sha256 `d8e75a2e20f92072c2742cec111b4c3606f7267b8e27dba8360b60e48bb3c88b`.

The subset is made with fontTools' default options and its default layout features, but for three things: it keeps every entry of the name table, so the file carries its copyright, trademark and licence; it keeps a drawn `.notdef`; and it drops the hints. Then `make_subset.py` turns the source's CFF outlines into TrueType ones (quadratic curves, at most one unit of the 1,000 away from the cubic ones), because reportlab can embed only TrueType outlines in a PDF. The CFF hints cannot be carried over to TrueType outlines, so the font has none, and FreeType's autohinter draws it in the figures. Side by side, the figures drawn with it and with the hinted CFF subset differ by little, and both read cleanly.

## How to make it again

From the repository's root, with the source font downloaded from the commit above:

```
python -I sim/fonts/make_subset.py <path to NotoSansSC-Regular.otf>
```

`make_subset.py` checks the source's sha256 and writes the subset beside itself. It needs fontTools, which comes with matplotlib. The file above was made with fontTools 4.66.1. The same source and the same fontTools give the same bytes: the font keeps the source's timestamps.

When the Chinese catalogue gains a character the font lacks, `sim/tests/test_report_render.py` fails and names the character. Run the script again and commit the new font.

## Licence

SIL Open Font License 1.1: `OFL.txt` is the `LICENSE` file of the noto-cjk repository at that commit, verbatim. The font's copyright notice reads "© 2014-2021 Adobe (http://www.adobe.com/)", and "Noto is a trademark of Google Inc." A modified version may not use a Reserved Font Name. The licence file names none, and the Noto CJK fonts' only one, "Source" (from Adobe's Source Han Sans), is not part of "Noto Sans SC". The subset therefore keeps that name, which is the family name matplotlib finds it by.

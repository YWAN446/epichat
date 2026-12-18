"""Render a ReportDocument (web/lib/report/document.ts, format 1) to Word or PDF.

Figures are drawn with matplotlib (shipped with Starsim), in DejaVu Sans with
Noto Sans SC for the characters DejaVu lacks (sim/fonts/README.md). The PDF uses DejaVu
Sans from matplotlib's own data (Latin, Greek, Cyrillic, Vietnamese and more,
so a narrative in the user's language survives); a Chinese report's PDF embeds
Noto Sans SC, with DejaVu Sans for what it lacks, or takes reportlab's built-in
CJK font (the helpers in epichat.exporter) where neither has a character (PdfFonts).
"""
from __future__ import annotations

import functools
import io
import itertools
import json
import re
import threading
import unicodedata
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterator

from epichat.exporter import _has_cjk, _replace_special, _rl_register_cjk

# Chinese: in a figure or diagram Latin text stays DejaVu Sans and a character it lacks falls to Noto Sans SC; a Chinese
# report's PDF text is set in Noto Sans SC, embedded, with DejaVu Sans for a character it lacks (PdfFonts)
CJK_FONT = Path(__file__).resolve().parent / "fonts" / "NotoSansSC-Regular-subset.ttf"
FIGURE_FAMILY = ["DejaVu Sans", "Noto Sans SC"]
NOTO, DEJAVU, DEJAVU_BOLD = "NotoSansSC", "DejaVuSans", "DejaVuSans-Bold"      # their names for reportlab
_figure_rc: dict | None = None      # the figures' rcParams, once the font is added (figure_fonts)
_DRAWING = threading.Lock()         # one picture at a time (_in_figure_fonts)
_NOTO_PDF: dict = {}                # "chars": what Noto Sans SC has once registered with reportlab, None if it cannot be
_PDF_FONTS = threading.Lock()       # ... registered once (_register_noto)
_DEJAVU_REGISTERED = False
# DejaVu has the subscripts, but the exporter's convention (R₀ → R0) keeps every export alike.
_SUBSCRIPTS = {"R₀": "R0", "₀": "0", "₂": "2"}


def _register_dejavu() -> tuple[str, str]:
    """DejaVu Sans and its bold from matplotlib's data folder; no new dependency."""
    global _DEJAVU_REGISTERED
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont

    if not _DEJAVU_REGISTERED:
        import matplotlib

        folder = Path(matplotlib.get_data_path()) / "fonts" / "ttf"
        pdfmetrics.registerFont(TTFont(DEJAVU, str(folder / "DejaVuSans.ttf")))
        pdfmetrics.registerFont(TTFont(DEJAVU_BOLD, str(folder / "DejaVuSans-Bold.ttf")))
        _DEJAVU_REGISTERED = True
    return DEJAVU, DEJAVU_BOLD


def _register_noto() -> frozenset[int] | None:
    """Noto Sans SC registered with reportlab once a process, to be embedded in a Chinese report's PDF: the characters it has.
    None where the file is missing or reportlab cannot read it."""
    with _PDF_FONTS:
        if "chars" not in _NOTO_PDF:
            chars = None
            try:
                from reportlab.pdfbase import pdfmetrics
                from reportlab.pdfbase.ttfonts import TTFont

                if CJK_FONT.is_file():
                    font = TTFont(NOTO, str(CJK_FONT))
                    pdfmetrics.registerFont(font)
                    chars = frozenset(font.face.charToGlyph)
            except Exception:                        # a font reportlab cannot read: the built-in CJK font instead
                chars = None
            _NOTO_PDF["chars"] = chars
        return _NOTO_PDF["chars"]


def _latin_letter(char: str) -> bool:
    return char.isalpha() and unicodedata.name(char, "").startswith("LATIN")


def pdf_text(text: str, mode: str) -> str:
    """What the PDF prints, in a PdfFonts mode. STSong-Light lacks the exporter's special characters and the minus sign, so
    that path maps them (a sign is never lost); DejaVu Sans and Noto Sans SC print them, and only the subscripts are mapped,
    the exporter's convention (R₀ → R0) that keeps every export alike."""
    if mode == "stsong":
        return _replace_special(text).replace("\u2212", "-")
    for char, repl in _SUBSCRIPTS.items():
        text = text.replace(char, repl)
    return text


@dataclass(frozen=True)
class PdfFonts:
    """What a PDF's text is set in, by mode. "dejavu": DejaVu Sans, for a report without Chinese. "noto": Noto Sans SC,
    embedded (regular and bold the same face), with DejaVu Sans for a character it lacks. "stsong": reportlab's built-in
    STSong-Light, as before, for a Chinese report with a character neither font has, or where Noto Sans SC cannot be loaded."""
    mode: str
    regular: str
    bold: str
    noto: frozenset = frozenset()       # the characters Noto Sans SC has ("noto")

    def text(self, value: str) -> str:
        return pdf_text(value, self.mode)

    def _in_noto(self, text: str, i: int) -> bool:
        char = text[i]
        if char == "\u2019" and 0 < i < len(text) - 1 and _latin_letter(text[i - 1]) and _latin_letter(text[i + 1]):
            return False                # Noto draws it as a full-width Chinese quotation mark: in a Latin word, DejaVu's apostrophe
        return ord(char) in self.noto or char.isspace()

    def markup(self, value: str) -> str:
        """A text as reportlab paragraph markup, the one way every text of the PDF goes in: escaped, font-safe, and on the
        "noto" path each run of characters Noto Sans SC lacks set in DejaVu Sans (escaped inside its tag)."""
        text = self.text(value)
        if self.mode != "noto":
            return _escape(text)
        parts = []
        for in_noto, places in itertools.groupby(range(len(text)), key=lambda i: self._in_noto(text, i)):
            run = _escape("".join(text[i] for i in places))
            parts.append(run if in_noto else f'<font name="{DEJAVU}">{run}</font>')
        return "".join(parts)


def _printed(doc: dict) -> Iterator[str]:
    """Every text of a document its PDF can print: all but the words of its figures and diagrams, which matplotlib draws."""
    def walk(value: Any) -> Iterator[str]:
        if isinstance(value, str):
            yield value
        elif isinstance(value, list):
            for item in value:
                yield from walk(item)
        elif isinstance(value, dict):
            if value.get("kind") in ("figure", "diagram"):
                yield from walk(value.get("caption"))
            else:
                for item in value.values():
                    yield from walk(item)
    return walk(doc)


def pdf_fonts(doc: dict) -> PdfFonts:
    """The fonts of a document's PDF (PdfFonts): DejaVu Sans without Chinese; with Chinese, Noto Sans SC embedded if it or
    DejaVu Sans has every character the PDF prints, else STSong-Light. Never fails over a font."""
    if not _has_cjk(json.dumps(doc, ensure_ascii=False)):
        return PdfFonts("dejavu", *_register_dejavu())
    try:
        noto = _register_noto()
        if noto is not None:
            _register_dejavu()
            from reportlab.pdfbase import pdfmetrics

            dejavu = pdfmetrics.getFont(DEJAVU).face.charToGlyph
            fonts = PdfFonts("noto", NOTO, NOTO, noto)
            if all(ord(char) in noto or ord(char) in dejavu or char.isspace() for value in _printed(doc) for char in fonts.text(value)):
                return fonts
    except Exception:                                # any trouble with the fonts: the built-in CJK font, as before
        pass
    name = _rl_register_cjk()
    return PdfFonts("stsong", name, name)

MEDIA = {
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "pdf": "application/pdf",
}
MAX_BYTES = 2_000_000
MAX_SECTIONS = 40
MAX_LINES = 12
MAX_NODES = 40
MAX_ARROWS = 160
MAX_DIAGRAM_SIZE = 4000
MIN_DIAGRAM_SIZE = 20
DIAGRAM_PX_PER_INCH = 80        # a diagram's units are the web's pixels: 80 to the inch puts its 11.5-unit labels at about 10 pt
BLOCK_KINDS = {"paragraph", "bullets", "table", "keyValues", "figure", "diagram", "note"}
COLORS = ["#8c3b2a", "#2b5f8a", "#3b7d4f", "#b8860b", "#6a4c93", "#c0392b",
          "#16a085", "#7f8c8d", "#d35400", "#2c3e50", "#8e44ad", "#27ae60"]


def _runs_ok(runs: Any) -> bool:
    """A block's bold runs: a list of {text: str} with an optional bold that can only be true."""
    return isinstance(runs, list) and all(
        isinstance(run, dict) and isinstance(run.get("text"), str) and run.get("bold", True) is True for run in runs)


def _runs_of(text: str, runs: list[dict] | None) -> list[dict]:
    """The runs to draw: the block's own, or its plain text as one run."""
    return runs if runs else [{"text": text}]


def pdf_markup(text: str, runs: list[dict] | None, fonts: PdfFonts) -> str:
    """ReportLab paragraph markup: every run escaped and font-safe (PdfFonts.markup), the bold ones in the bold face."""
    parts = []
    for run in _runs_of(text, runs):
        safe = fonts.markup(run["text"])
        parts.append(f'<font name="{fonts.bold}">{safe}</font>' if run.get("bold") else safe)
    return "".join(parts)


def _number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and value == value and abs(value) < 1e6


def _point(value: Any) -> bool:
    return isinstance(value, list) and len(value) == 2 and all(_number(v) for v in value)


def _diagram_problems(block: dict) -> list[str]:
    """What diagram_png relies on: a size, boxes by their centre, and arrows between points with a label."""
    problems = []
    if not (_number(block.get("width")) and _number(block.get("height")) and all(MIN_DIAGRAM_SIZE <= block[k] <= MAX_DIAGRAM_SIZE for k in ("width", "height"))):
        problems.append(f"width and height must be numbers from {MIN_DIAGRAM_SIZE} to {MAX_DIAGRAM_SIZE}")
    if not isinstance(block.get("caption"), str):
        problems.append("caption must be a string")
    nodes, arrows = block.get("nodes"), block.get("arrows")
    if not (isinstance(nodes, list) and len(nodes) <= MAX_NODES and all(
            isinstance(n, dict) and isinstance(n.get("label"), str) and all(_number(n.get(k)) for k in ("x", "y", "w", "h")) and n["w"] > 0 and n["h"] > 0 for n in nodes)):
        problems.append(f"nodes must be at most {MAX_NODES} of {{label, x, y, w, h}}")
    if not (isinstance(arrows, list) and len(arrows) <= MAX_ARROWS and all(
            isinstance(a, dict) and _point(a.get("from")) and _point(a.get("to")) and _point(a.get("at")) and isinstance(a.get("label"), str)
            and a.get("anchor") in ("start", "middle", "end") and ("via" not in a or _point(a["via"])) and a.get("dashed", True) is True for a in arrows)):
        problems.append(f"arrows must be at most {MAX_ARROWS} of {{from, to, via?, label, at, anchor, dashed?: true}}")
    return problems


def validate_document(doc: Any) -> list[str]:
    """Everything the renderers rely on; the route answers 422 with these."""
    if not isinstance(doc, dict):
        return ["document must be an object"]
    problems: list[str] = []
    if doc.get("version") != 1:
        problems.append("version must be 1")
    for key in ("title", "subtitle", "generatedAt", "language"):
        if not isinstance(doc.get(key), str):
            problems.append(f"{key} must be a string")
    sections = doc.get("sections")
    if not isinstance(sections, list):
        return problems + ["sections must be a list"]
    if len(sections) > MAX_SECTIONS:
        problems.append(f"at most {MAX_SECTIONS} sections")
    for s_i, section in enumerate(sections):
        if not isinstance(section, dict) or not isinstance(section.get("heading"), str) or not isinstance(section.get("blocks"), list):
            problems.append(f"section {s_i} needs a heading and blocks")
            continue
        for b_i, block in enumerate(section["blocks"]):
            where = f"section {s_i} block {b_i}"
            kind = block.get("kind") if isinstance(block, dict) else None
            if kind not in BLOCK_KINDS:
                problems.append(f"{where}: unknown kind {kind!r}")
                continue
            if kind in ("paragraph", "note") and not isinstance(block.get("text"), str):
                problems.append(f"{where}: text must be a string")
            if kind == "bullets" and not all(isinstance(i, str) for i in block.get("items", [])):
                problems.append(f"{where}: items must be strings")
            if kind == "paragraph" and "runs" in block and not _runs_ok(block["runs"]):
                problems.append(f"{where}: runs must be a list of {{text, bold?: true}}")
            if kind == "bullets" and "itemRuns" in block:
                item_runs = block["itemRuns"]
                if not (isinstance(item_runs, list) and len(item_runs) == len(block.get("items", [])) and all(_runs_ok(r) for r in item_runs)):
                    problems.append(f"{where}: itemRuns must hold one list of runs per item")
            if kind == "keyValues" and not all(isinstance(i, list) and len(i) == 2 for i in block.get("items", [])):
                problems.append(f"{where}: items must be pairs")
            if kind == "keyValues" and "columns" in block and not (
                    isinstance(block["columns"], list) and len(block["columns"]) == 2 and all(isinstance(c, str) for c in block["columns"])):
                problems.append(f"{where}: columns must be two strings")
            if kind == "table":
                cols = block.get("columns")
                if not isinstance(cols, list) or not all(isinstance(r, list) and len(r) == len(cols) for r in block.get("rows", [])):
                    problems.append(f"{where}: rows must match columns")
            if kind == "diagram":
                problems.extend(f"{where}: {problem}" for problem in _diagram_problems(block))
            if kind == "figure":
                lines = block.get("lines")
                if not isinstance(lines, list) or len(lines) > MAX_LINES:
                    problems.append(f"{where}: at most {MAX_LINES} lines")
                else:
                    for line in lines:
                        x, y = line.get("x"), line.get("y")
                        if not isinstance(x, list) or not isinstance(y, list) or len(x) != len(y):
                            problems.append(f"{where}: x and y must be lists of equal length")
                        band = line.get("band")
                        if band is not None and not (isinstance(band, dict) and isinstance(x, list)
                                                     and all(isinstance(band.get(k), list) and len(band[k]) == len(x) for k in ("lower", "upper"))):
                            problems.append(f"{where}: a band's lower and upper must be lists as long as its line")
                spans = block.get("spans")
                if spans is not None and not (isinstance(spans, list) and all(isinstance(s, dict) and isinstance(s.get("start"), (int, float)) and isinstance(s.get("end"), (int, float)) for s in spans)):
                    problems.append(f"{where}: spans must be a list of {{start, end, label}}")
                level = block.get("level")
                if level is not None and not (isinstance(level, dict) and isinstance(level.get("value"), (int, float))):
                    problems.append(f"{where}: level must be {{value, label}}")
    if not problems and len(json.dumps(doc)) > MAX_BYTES:
        problems.append(f"document larger than {MAX_BYTES} bytes")
    return problems


def figure_fonts() -> dict:
    """The rcParams of the figures and diagrams: the family list, once Noto Sans SC is added to matplotlib's font manager (once
    a process). Empty where the font file is missing or matplotlib is older than 3.6, the first to fall back from one font of a
    list to the next: a picture is then drawn as before, Chinese as empty boxes, and never fails."""
    global _figure_rc
    if _figure_rc is None:
        rc: dict = {}
        try:
            import matplotlib
            from matplotlib import font_manager

            version = re.match(r"(\d+)\.(\d+)", matplotlib.__version__)
            if version and (int(version[1]), int(version[2])) >= (3, 6) and CJK_FONT.is_file():
                font_manager.fontManager.addfont(str(CJK_FONT))
                rc = {"font.family": FIGURE_FAMILY}
        except Exception:                            # a font matplotlib cannot read: drawn as before
            rc = {}
        _figure_rc = rc
    return _figure_rc


def _in_figure_fonts(draw):
    """Draws in the figures' fonts (figure_fonts), which reach no other plot of the process, one picture at a time: the export
    route runs in a thread pool, rc_context restores a snapshot of the process's rcParams, and pyplot is not thread-safe."""
    @functools.wraps(draw)
    def drawn(*args, **kwargs):
        import matplotlib
        with _DRAWING:
            with matplotlib.rc_context(figure_fonts()):
                return draw(*args, **kwargs)
    return drawn


def _label_width(label: str) -> int:
    """A label's width in characters, a wide one (a Chinese character, a full-width mark) counted as two."""
    return sum(2 if unicodedata.east_asian_width(char) in ("W", "F") else 1 for char in label)


@_in_figure_fonts
def figure_png(figure: dict) -> bytes:
    """The figure at 1600x700 px, one line per entry, with a legend and axis labels; a line's replicate band is shaded under it, the
    spans (measures in place) are shaded behind everything, and the level is a dashed line across."""
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    fig, ax = plt.subplots(figsize=(10.67, 4.67), dpi=150)
    lines = figure.get("lines", [])
    for span in figure.get("spans") or []:           # the measures in place, behind everything else
        ax.axvspan(span["start"], max(span["end"], span["start"] + 0.5), color="#2d2622", alpha=0.07, linewidth=0)
    level = figure.get("level")
    if level:
        ax.axhline(level["value"], color="#6b625a", linewidth=1.0, linestyle=(0, (6, 4)), label=level.get("label", ""))
    for i, line in enumerate(lines):                 # bands first, so every line stays on top of every band
        band = line.get("band")
        if band:
            ax.fill_between(line["x"], band["lower"], band["upper"], color=COLORS[i % len(COLORS)], alpha=0.18, linewidth=0)
    for i, line in enumerate(lines):
        ax.plot(line["x"], line["y"], label=line.get("label", ""), color=COLORS[i % len(COLORS)], linewidth=1.8)
    if level:
        ax.set_ylim(bottom=0)                        # a level is read against zero, as the web's figure draws it
    ax.set_xlabel(figure.get("xLabel", ""))
    ax.set_ylabel(figure.get("yLabel", ""))
    ax.grid(True, color="#ddd6cc", linewidth=0.6)
    for side in ("top", "right"):
        ax.spines[side].set_visible(False)
    if figure.get("lines"):
        ax.legend(frameon=False)
    fig.tight_layout()
    out = io.BytesIO()
    fig.savefig(out, format="png")
    plt.close(fig)
    return out.getvalue()


@_in_figure_fonts
def diagram_png(diagram: dict, dpi: int = 200) -> bytes:
    """A diagram of boxes and arrows at its own size (80 of its units to the inch): the web's drawing of the model's states
    (web/lib/report/svg.ts diagramSvg), with y running down."""
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib import patheffects
    from matplotlib.patches import FancyArrowPatch, FancyBboxPatch, Polygon
    from matplotlib.path import Path as MplPath

    ink, faint = "#2d2622", "#6b625a"
    points = 72 / DIAGRAM_PX_PER_INCH                 # a unit of the diagram, in points
    width, height = diagram["width"], diagram["height"]
    fig = plt.figure(figsize=(width / DIAGRAM_PX_PER_INCH, height / DIAGRAM_PX_PER_INCH), dpi=dpi)
    ax = fig.add_axes((0, 0, 1, 1))
    ax.set_xlim(0, width)
    ax.set_ylim(height, 0)
    ax.axis("off")
    for arrow in diagram["arrows"]:
        # the line and its head apart, so a dashed line keeps a solid head (the web's marker: 7.2 units long and wide)
        style = dict(arrowstyle="-", color=faint, linewidth=1.2 * points, shrinkA=0, shrinkB=0,
                     linestyle=(0, (5, 3)) if arrow.get("dashed") else "solid", zorder=1)
        (tx, ty), (bx, by) = arrow["to"], arrow.get("via") or arrow["from"]       # a curve arrives along the line from its bend
        length = ((tx - bx) ** 2 + (ty - by) ** 2) ** 0.5
        if length > 0:
            ux, uy = (tx - bx) / length, (ty - by) / length
            back = (tx - 7.2 * ux, ty - 7.2 * uy)
            ax.add_patch(Polygon([(tx, ty), (back[0] - 3.6 * uy, back[1] + 3.6 * ux), (back[0] + 3.6 * uy, back[1] - 3.6 * ux)],
                                 closed=True, facecolor=faint, edgecolor="none", zorder=1))
        if arrow.get("via"):
            path = MplPath([arrow["from"], arrow["via"], arrow["to"]], [MplPath.MOVETO, MplPath.CURVE3, MplPath.CURVE3])
            ax.add_patch(FancyArrowPatch(path=path, **style))
        else:
            ax.add_patch(FancyArrowPatch(posA=tuple(arrow["from"]), posB=tuple(arrow["to"]), **style))
    for node in diagram["nodes"]:
        ax.add_patch(FancyBboxPatch((node["x"] - node["w"] / 2, node["y"] - node["h"] / 2), node["w"], node["h"], boxstyle="round,pad=0,rounding_size=8",
                                    facecolor="white", edgecolor=faint, linewidth=1.0 * points, zorder=2))
        # (DejaVu is wider than the web's font: a long name is set smaller so that it stays inside its box; a Chinese one sooner)
        size = min(10.5, (node["w"] - 12) / (0.6 * max(1, _label_width(node["label"]))))
        ax.text(node["x"], node["y"], node["label"], ha="center", va="center", fontsize=size * points, color=ink, zorder=3, parse_math=False)
    halo = [patheffects.withStroke(linewidth=3 * points, foreground="white")]
    align = {"start": "left", "middle": "center", "end": "right"}
    for arrow in diagram["arrows"]:
        ax.text(arrow["at"][0], arrow["at"][1], arrow["label"], ha=align[arrow["anchor"]], va="baseline", fontsize=9 * points, color=faint,
                path_effects=halo, zorder=4, parse_math=False)
    out = io.BytesIO()
    fig.savefig(out, format="png")
    plt.close(fig)
    return out.getvalue()


def _table_rows(block: dict) -> tuple[list[str], list[list[str]], str | None]:
    if block["kind"] == "table":
        return block["columns"], block["rows"], block.get("caption")
    # a report not in English names its settings' columns; an English one, and one stored before they were named, does not
    return block.get("columns") or ["Setting", "Value"], block["items"], None


def _docx_runs(paragraph: Any, text: str, runs: list[dict] | None) -> None:
    for run in _runs_of(text, runs):
        added = paragraph.add_run(run["text"])
        if run.get("bold"):
            added.bold = True


def render_docx(doc: dict) -> bytes:
    from docx import Document
    from docx.shared import Inches

    document = Document()
    document.add_heading(doc["title"], level=1)
    document.add_paragraph().add_run(doc["subtitle"]).italic = True
    for section in doc["sections"]:
        document.add_heading(section["heading"], level=2)
        for block in section["blocks"]:
            kind = block["kind"]
            if kind == "paragraph":
                _docx_runs(document.add_paragraph(), block["text"], block.get("runs"))
            elif kind == "note":
                document.add_paragraph().add_run(block["text"]).italic = True
            elif kind == "bullets":
                item_runs = block.get("itemRuns")
                for i, item in enumerate(block["items"]):
                    _docx_runs(document.add_paragraph(style="List Bullet"), item, item_runs[i] if item_runs else None)
            elif kind in ("table", "keyValues"):
                columns, rows, caption = _table_rows(block)
                if caption:
                    document.add_paragraph().add_run(caption).bold = True
                table = document.add_table(rows=1, cols=len(columns))
                table.style = "Table Grid"
                for cell, text in zip(table.rows[0].cells, columns):
                    cell.text = str(text)
                    for paragraph in cell.paragraphs:
                        for run in paragraph.runs:
                            run.bold = True
                for row in rows:
                    for cell, text in zip(table.add_row().cells, row):
                        cell.text = str(text)
            elif kind == "figure":
                document.add_picture(io.BytesIO(figure_png(block)), width=Inches(6.3))
                document.add_paragraph().add_run(block["caption"]).italic = True
            elif kind == "diagram":
                document.add_picture(io.BytesIO(diagram_png(block)), width=Inches(min(6.3, block["width"] / DIAGRAM_PX_PER_INCH)))
                document.add_paragraph().add_run(block["caption"]).italic = True
    out = io.BytesIO()
    document.save(out)
    return out.getvalue()


def _escape(text: str) -> str:
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def render_pdf(doc: dict) -> bytes:
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.lib.units import mm
    from reportlab.platypus import (Image, KeepTogether, ListFlowable, ListItem, Paragraph, SimpleDocTemplate,
                                    Spacer, Table, TableStyle)

    fonts = pdf_fonts(doc)
    font, bold = fonts.regular, fonts.bold

    def text(value: Any) -> str:
        return fonts.markup(str(value))

    styles = {
        "title": ParagraphStyle("title", fontName=bold, fontSize=18, leading=22, spaceAfter=4),
        "subtitle": ParagraphStyle("subtitle", fontName=font, fontSize=10, leading=13, textColor=colors.HexColor("#8a8078"), spaceAfter=14),
        "h2": ParagraphStyle("h2", fontName=bold, fontSize=13, leading=16, spaceBefore=12, spaceAfter=6),
        "body": ParagraphStyle("body", fontName=font, fontSize=10, leading=14, spaceAfter=6),
        "note": ParagraphStyle("note", fontName=font, fontSize=9, leading=12, textColor=colors.HexColor("#8a8078"), spaceAfter=6),
        "cell": ParagraphStyle("cell", fontName=font, fontSize=8.5, leading=11),
        "head": ParagraphStyle("head", fontName=bold, fontSize=8.5, leading=11),
    }
    width = A4[0] - 36 * mm

    def table(columns: list[str], rows: list[list[str]], caption: str | None) -> list:
        flow: list = []
        if caption:
            flow.append(Paragraph(text(caption), styles["note"]))
        data = [[Paragraph(text(c), styles["head"]) for c in columns]]
        data += [[Paragraph(text(c), styles["cell"]) for c in row] for row in rows]
        t = Table(data, colWidths=[width / len(columns)] * len(columns), repeatRows=1)
        t.setStyle(TableStyle([
            ("LINEBELOW", (0, 0), (-1, -1), 0.4, colors.HexColor("#ddd6cc")),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
            ("TOPPADDING", (0, 0), (-1, -1), 3),
        ]))
        flow.append(t)
        flow.append(Spacer(1, 6))
        return flow

    story: list = [Paragraph(text(doc["title"]), styles["title"]), Paragraph(text(doc["subtitle"]), styles["subtitle"])]
    for section in doc["sections"]:
        story.append(Paragraph(text(section["heading"]), styles["h2"]))
        for block in section["blocks"]:
            kind = block["kind"]
            if kind == "paragraph":
                story.append(Paragraph(pdf_markup(block["text"], block.get("runs"), fonts), styles["body"]))
            elif kind == "note":
                story.append(Paragraph(text(block["text"]), styles["note"]))
            elif kind == "bullets":
                item_runs = block.get("itemRuns")
                items = [ListItem(Paragraph(pdf_markup(item, item_runs[i] if item_runs else None, fonts), styles["body"]))
                         for i, item in enumerate(block["items"])]
                story.append(ListFlowable(items, bulletType="bullet", bulletFontName=font))
            elif kind in ("table", "keyValues"):
                columns, rows, caption = _table_rows(block)
                story.extend(table(columns, rows, caption))
            elif kind == "figure":
                image = Image(io.BytesIO(figure_png(block)), width=width, height=width * 0.4375)
                story.append(KeepTogether([image, Paragraph(text(block["caption"]), styles["note"])]))
            elif kind == "diagram":
                # at its own size, or smaller to fit the page's width and, with its caption, the page's height
                wide = min(width, block["width"] / DIAGRAM_PX_PER_INCH * 72, 600 * block["width"] / block["height"])
                image = Image(io.BytesIO(diagram_png(block)), width=wide, height=wide * block["height"] / block["width"], hAlign="LEFT")
                story.append(KeepTogether([image, Paragraph(text(block["caption"]), styles["note"])]))
    out = io.BytesIO()
    SimpleDocTemplate(out, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=18 * mm, bottomMargin=18 * mm,
                      title=fonts.text(doc["title"])).build(story)
    return out.getvalue()

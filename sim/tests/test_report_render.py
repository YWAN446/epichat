"""The report renderers: a sample document to Word and PDF, read back; the route's contract."""
import hashlib
import importlib
import io
import json
from pathlib import Path

import pytest
from docx import Document
from fastapi.testclient import TestClient

import report_render as render

AUTH = {"Authorization": "Bearer test"}

SAMPLE = {
    "version": 1,
    "title": "Measles in Kenya, SIR model, one year",
    "subtitle": "EpiChat report · version 2 · 9 October 2026",
    "generatedAt": "2026-10-09T15:00:00Z",
    "language": "en",
    "sections": [
        {"id": "summary", "heading": "Summary", "blocks": [
            {"kind": "paragraph", "text": "Measles would spread fast; R₀ is high."},
            {"kind": "bullets", "items": ["one", "two"]},
        ]},
        {"id": "results", "heading": "Key results", "blocks": [
            {"kind": "table", "caption": "Results by run", "columns": ["Run", "Peak day"], "rows": [["Run 1", "Day 40"], ["Run 2", "Day 55"]]},
            {"kind": "figure", "id": "infected", "caption": "People infected over time", "xLabel": "Day", "yLabel": "People infected",
             "lines": [{"label": "Run 1", "x": [0, 1, 2, 3], "y": [0, 10, 5, 1]}, {"label": "Run 2", "x": [0, 1, 2, 3], "y": [0, 4, 2, 1]}]},
            {"kind": "note", "text": "Run 3's curve is not available."},
        ]},
        {"id": "modelled", "heading": "What was modelled", "blocks": [{"kind": "keyValues", "items": [["Country", "Kenya"], ["Agents", "10,000"]]}]},
    ],
}


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("SIM_SHARED_SECRET", "test")
    import main as module
    importlib.reload(module)
    return TestClient(module.app)


def test_validate_document_accepts_the_sample_and_names_problems():
    assert render.validate_document(SAMPLE) == []
    bad_figure = {**SAMPLE, "sections": [{"id": "x", "heading": "X", "blocks": [
        {"kind": "figure", "id": "f", "caption": "c", "xLabel": "x", "yLabel": "y", "lines": [{"label": "L", "x": [0, 1], "y": [0]}]}]}]}
    assert any("x and y" in p for p in render.validate_document(bad_figure))
    assert render.validate_document({"version": 2}) != []
    assert render.validate_document("nope") == ["document must be an object"]
    unknown = {**SAMPLE, "sections": [{"id": "s", "heading": "S", "blocks": [{"kind": "video"}]}]}
    assert any("kind" in p for p in render.validate_document(unknown))
    ragged = {**SAMPLE, "sections": [{"id": "s", "heading": "S", "blocks": [{"kind": "table", "columns": ["A", "B"], "rows": [["only one"]]}]}]}
    assert any("rows must match columns" in p for p in render.validate_document(ragged))


def test_docx_carries_headings_tables_and_a_picture():
    data = render.render_docx(SAMPLE)
    doc = Document(io.BytesIO(data))
    texts = [p.text for p in doc.paragraphs]
    assert texts[0] == SAMPLE["title"]
    assert "Key results" in texts and "What was modelled" in texts
    assert any(t.rows[0].cells[0].text == "Run" for t in doc.tables)
    assert any(t.rows[1].cells[0].text == "Country" for t in doc.tables)
    assert len(doc.inline_shapes) == 1
    assert "one" in texts and "Run 3's curve is not available." in texts


def test_pdf_renders_latin_and_cjk_text_and_paginates():
    data = render.render_pdf(SAMPLE)
    assert data.startswith(b"%PDF")
    cjk = {**SAMPLE, "sections": [{"id": "summary", "heading": "摘要", "blocks": [{"kind": "paragraph", "text": "麻疹会迅速传播。R₀ 很高。"}]}]}
    assert render.render_pdf(cjk).startswith(b"%PDF")
    long = {**SAMPLE, "sections": [{"id": "summary", "heading": "Summary", "blocks": [{"kind": "paragraph", "text": "word " * 400}] * 12}]}
    assert render.render_pdf(long).count(b"/Type /Page") >= 3


def test_figure_png_is_a_png():
    png = render.figure_png(SAMPLE["sections"][1]["blocks"][1])
    assert png.startswith(b"\x89PNG")


def test_export_route_contract(client):
    assert client.post("/export", json={"format": "pdf", "document": SAMPLE}).status_code == 401
    r = client.post("/export", json={"format": "pdf", "document": SAMPLE}, headers=AUTH)
    assert r.status_code == 200 and r.headers["content-type"] == "application/pdf" and r.content.startswith(b"%PDF")
    r = client.post("/export", json={"format": "docx", "document": SAMPLE}, headers=AUTH)
    assert r.status_code == 200 and r.headers["content-type"].startswith("application/vnd.openxmlformats")
    r = client.post("/export", json={"format": "docx", "document": {"version": 2}}, headers=AUTH)
    assert r.status_code == 422 and r.json()["error"]["kind"] == "invalid_document"
    assert client.post("/export", json={"format": "txt", "document": SAMPLE}, headers=AUTH).status_code == 422


def test_pdf_keeps_non_latin1_text_in_a_unicode_font():
    """A Polish or Vietnamese narrative must not become question marks; R₀ still reads R0 on both paths."""
    assert render.pdf_text("R₀ Łódź Việt Nam Ελλάδα Москва", "dejavu") == "R0 Łódź Việt Nam Ελλάδα Москва"
    assert render.pdf_text("R₀ 麻疹", "stsong") == render.pdf_text("R₀ 麻疹", "noto") == "R0 麻疹"
    polish = {**SAMPLE, "sections": [{"id": "summary", "heading": "Podsumowanie", "blocks": [{"kind": "paragraph", "text": "Odra rozprzestrzeniałaby się szybko w Łodzi."}]}]}
    data = render.render_pdf(polish)
    assert data.startswith(b"%PDF")
    assert b"DejaVuSans" in data
    assert b"DejaVuSans" in render.render_pdf(SAMPLE)


def _banded_figure(lower, upper):
    return {"kind": "figure", "id": "infected", "caption": "c", "xLabel": "Day", "yLabel": "People infected",
            "lines": [{"label": "Run 3", "x": [0, 1, 2], "y": [0, 10, 5], "band": {"lower": lower, "upper": upper}}]}


def test_figure_png_shades_a_band(monkeypatch):
    """Live test 2026-11-21: the Word and PDF figures shade a replicate run's 10th to 90th percentile, like the HTML one."""
    import matplotlib.axes
    shaded = []
    original = matplotlib.axes.Axes.fill_between
    monkeypatch.setattr(matplotlib.axes.Axes, "fill_between",
                        lambda self, x, y1, y2=0, **kw: shaded.append((list(x), list(y1), list(y2))) or original(self, x, y1, y2, **kw))
    png = render.figure_png(_banded_figure([0, 8, 4], [0, 12, 6]))
    assert png.startswith(b"\x89PNG")
    assert shaded == [([0, 1, 2], [0, 8, 4], [0, 12, 6])]


def test_validate_document_checks_a_band_against_its_line():
    doc = {**SAMPLE, "sections": [{"heading": "Results", "blocks": [_banded_figure([0, 8], [0, 12, 6])]}]}
    assert any("band" in p for p in render.validate_document(doc))
    ok = {**SAMPLE, "sections": [{"heading": "Results", "blocks": [_banded_figure([0, 8, 4], [0, 12, 6])]}]}
    assert render.validate_document(ok) == []


# Round-1 UI cleanup: bold runs from the report document reach Word and PDF.
BOLD_BLOCKS = [
    {"kind": "paragraph", "text": "Peak: day 40", "runs": [{"text": "Peak:", "bold": True}, {"text": " day 40"}]},
    {"kind": "bullets", "items": ["close schools", "vaccinate early"],
     "itemRuns": [[{"text": "close schools"}], [{"text": "vaccinate", "bold": True}, {"text": " early"}]]},
]


def _with_blocks(blocks):
    return {**SAMPLE, "sections": [{"id": "summary", "heading": "Summary", "blocks": blocks}]}


def test_bold_runs_reach_the_word_file():
    word = Document(io.BytesIO(render.render_docx(_with_blocks(BOLD_BLOCKS))))
    para = next(p for p in word.paragraphs if p.text == "Peak: day 40")
    assert [(r.text, bool(r.bold)) for r in para.runs] == [("Peak:", True), (" day 40", False)]
    item = next(p for p in word.paragraphs if p.text == "vaccinate early")
    assert item.style.name == "List Bullet"
    assert [(r.text, bool(r.bold)) for r in item.runs] == [("vaccinate", True), (" early", False)]
    plain_item = next(p for p in word.paragraphs if p.text == "close schools")
    assert plain_item.style.name == "List Bullet" and not any(r.bold for r in plain_item.runs)


def test_bold_runs_become_pdf_markup_in_the_bold_face_and_stay_escaped():
    runs = [{"text": "R₀ <high>:", "bold": True}, {"text": " 15 & rising"}]
    latin = render.PdfFonts("dejavu", "DejaVuSans", "DejaVuSans-Bold")
    assert render.pdf_markup("R₀ <high>: 15 & rising", runs, latin) == \
        '<font name="DejaVuSans-Bold">R0 &lt;high&gt;:</font> 15 &amp; rising'
    assert render.pdf_markup("a ** b & c", None, latin) == "a ** b &amp; c"
    assert render.validate_document(_with_blocks(BOLD_BLOCKS)) == []
    assert render.render_pdf(_with_blocks(BOLD_BLOCKS)).startswith(b"%PDF")
    cjk = _with_blocks([{"kind": "paragraph", "text": "峰值：第40天", "runs": [{"text": "峰值：", "bold": True}, {"text": "第40天"}]}])
    assert render.render_pdf(cjk).startswith(b"%PDF")


def test_a_document_without_runs_renders_as_before():
    word = Document(io.BytesIO(render.render_docx(_with_blocks([{"kind": "paragraph", "text": "a ** b"}]))))
    para = next(p for p in word.paragraphs if p.text == "a ** b")
    assert len(para.runs) == 1 and not para.runs[0].bold


@pytest.mark.parametrize("block", [
    {"kind": "paragraph", "text": "x", "runs": [{"text": 1}]},
    {"kind": "paragraph", "text": "x", "runs": [{"text": "x", "bold": "yes"}]},
    {"kind": "paragraph", "text": "x", "runs": "x"},
    {"kind": "bullets", "items": ["a", "b"], "itemRuns": [[{"text": "a"}]]},
    {"kind": "bullets", "items": ["a"], "itemRuns": [[{"text": "a", "bold": False}]]},
])
def test_malformed_runs_are_refused(block):
    assert any("runs" in problem for problem in render.validate_document(_with_blocks([block])))


def test_figure_png_draws_spans_and_a_level(monkeypatch):
    """Visualization round, 2026-12-08: measures in place are shaded and a level (Rt = 1) is a dashed line."""
    import matplotlib.axes
    spans, levels = [], []
    monkeypatch.setattr(matplotlib.axes.Axes, "axvspan", lambda self, a, b, **kw: spans.append((a, b)))
    monkeypatch.setattr(matplotlib.axes.Axes, "axhline", lambda self, y, **kw: levels.append(y))
    figure = {"kind": "figure", "id": "rt", "caption": "", "xLabel": "Day", "yLabel": "Rt", "lines": [{"label": "Run 1", "x": [0, 1, 2], "y": [2.5, 1.5, 0.8]}],
              "spans": [{"start": 1, "end": 2, "label": "contact reduction"}], "level": {"value": 1, "label": "Rt = 1"}}
    assert render.figure_png(figure)[:4] == b"\x89PNG"
    assert spans == [(1, 2)] and levels == [1]
    doc = {"version": 1, "title": "t", "subtitle": "", "generatedAt": "", "language": "en", "sections": [{"id": "results", "heading": "h", "blocks": [figure]}]}
    assert render.validate_document(doc) == []
    figure["spans"] = [{"start": "one"}]
    assert any("spans" in p for p in render.validate_document(doc))


# --- the model's diagram, drawn (2026-12-08) ---

DIAGRAM = {
    "kind": "diagram", "id": "model-diagram", "caption": "Model diagram (Run 1): the states a person passes through.", "width": 310, "height": 234,
    "nodes": [{"label": name, "x": 155, "y": 24 + 62 * i, "w": 138, "h": 28} for i, name in enumerate(["Susceptible", "Exposed", "Infectious", "Recovered"])],
    "arrows": [
        {"from": [155, 38], "to": [155, 72], "label": "infection", "at": [155, 58.5], "anchor": "middle", "dashed": True},
        {"from": [155, 100], "to": [155, 134], "label": "onset", "at": [155, 120.5], "anchor": "middle"},
        {"from": [155, 162], "to": [155, 196], "label": "recovery", "at": [155, 182.5], "anchor": "middle"},
        {"from": [224, 148], "to": [258, 148], "label": "death", "at": [262, 151.5], "anchor": "start"},
        {"from": [86, 210], "to": [86, 24], "via": [2, 117], "label": "waning", "at": [44, 120.5], "anchor": "middle"},
    ],
}
WITH_DIAGRAM = {**SAMPLE, "sections": SAMPLE["sections"] + [{"id": "modelled2", "heading": "Model", "blocks": [DIAGRAM]}]}


def test_a_diagram_is_drawn_at_its_own_size_in_word_and_pdf():
    assert render.validate_document(WITH_DIAGRAM) == []
    png = render.diagram_png(DIAGRAM, dpi=100)
    assert png.startswith(b"\x89PNG")
    width, height = int.from_bytes(png[16:20], "big"), int.from_bytes(png[20:24], "big")
    assert abs(width - 310 / 80 * 100) <= 1 and abs(height - 234 / 80 * 100) <= 1            # 80 of its units to the inch
    doc = Document(io.BytesIO(render.render_docx(WITH_DIAGRAM)))
    assert len(doc.inline_shapes) == 2
    assert doc.inline_shapes[1].width.inches == pytest.approx(310 / 80, abs=0.01)             # not stretched to the page's width
    assert DIAGRAM["caption"] in [p.text for p in doc.paragraphs]
    wide = {**DIAGRAM, "width": 900, "nodes": [{**n, "x": n["x"] + 300} for n in DIAGRAM["nodes"]]}
    shapes = Document(io.BytesIO(render.render_docx({**SAMPLE, "sections": [{"id": "m", "heading": "Model", "blocks": [wide]}]}))).inline_shapes
    assert shapes[0].width.inches == pytest.approx(6.3, abs=0.01)                             # ... and never wider than it
    pdf = render.render_pdf(WITH_DIAGRAM)
    assert pdf.startswith(b"%PDF") and pdf.count(b"/Subtype /Image") > render.render_pdf(SAMPLE).count(b"/Subtype /Image")     # one more picture


def test_a_diagram_draws_every_box_arrow_and_label(monkeypatch):
    import matplotlib.pyplot as plt
    kept = []
    monkeypatch.setattr(plt, "close", lambda fig: kept.append(fig))
    render.diagram_png(DIAGRAM, dpi=50)
    ax = kept[0].axes[0]
    kinds = [type(patch).__name__ for patch in ax.patches]
    assert kinds.count("FancyBboxPatch") == 4 and kinds.count("FancyArrowPatch") == 5 and kinds.count("Polygon") == 5
    heads = [patch.get_xy() for patch in ax.patches if type(patch).__name__ == "Polygon"]
    assert [tuple(head[0]) for head in heads] == [tuple(arrow["to"]) for arrow in DIAGRAM["arrows"]]     # the head's tip is the arrow's end
    assert all(head[1][1] < 72 for head in (heads[0],)) and heads[0][1][1] == pytest.approx(72 - 7.2)   # ... and it points down the arrow
    assert heads[4][1][0] < 86 and heads[4][1][1] > 24                                                  # a curve's head lies back along its bend
    texts = [t.get_text() for t in ax.texts]
    assert texts == ["Susceptible", "Exposed", "Infectious", "Recovered", "infection", "onset", "recovery", "death", "waning"]
    dashed = [patch.get_linestyle() for patch in ax.patches if type(patch).__name__ == "FancyArrowPatch"]
    assert dashed[0] != "solid" and dashed[1] in ("solid", "-")
    assert ax.yaxis_inverted()                                                               # y runs down, as on the web


@pytest.mark.parametrize("change, problem", [
    ({"width": 0}, "width and height"),
    ({"height": 0.3}, "width and height"),
    ({"width": 4001}, "width and height"),
    ({"arrows": [{"from": [0, 0], "to": [1, 1], "via": None, "label": "x", "at": [0, 0], "anchor": "middle"}]}, "arrows must be"),
    ({"height": "tall"}, "width and height"),
    ({"caption": None}, "caption must be a string"),
    ({"nodes": [{"label": "S", "x": 1, "y": 1, "w": 0, "h": 5}]}, "nodes must be"),
    ({"nodes": [{"label": "S", "x": 1, "y": 1, "w": 5, "h": 5}] * 41}, "nodes must be"),
    ({"arrows": [{"from": [0, 0], "to": [1], "label": "x", "at": [0, 0], "anchor": "middle"}]}, "arrows must be"),
    ({"arrows": [{"from": [0, 0], "to": [1, 1], "label": "x", "at": [0, 0], "anchor": "left"}]}, "arrows must be"),
    ({"arrows": [{"from": [0, 0], "to": [1, 1], "via": [float("nan"), 1], "label": "x", "at": [0, 0], "anchor": "middle"}]}, "arrows must be"),
    ({"arrows": [{"from": [0, 0], "to": [1, 1], "label": "x", "at": [0, 0], "anchor": "middle", "dashed": False}]}, "arrows must be"),
])
def test_a_malformed_diagram_is_refused(change, problem):
    doc = {**SAMPLE, "sections": [{"id": "m", "heading": "Model", "blocks": [{**DIAGRAM, **change}]}]}
    assert any(problem in p for p in render.validate_document(doc))


def test_a_tall_diagram_fits_a_pdf_page_and_a_label_is_never_read_as_maths():
    names = [f"State {i}" for i in range(20)]
    tall = {"kind": "diagram", "id": "model-diagram", "caption": "A chain of 20 states.", "width": 154, "height": 1226,
            "nodes": [{"label": name, "x": 77, "y": 24 + 62 * i, "w": 138, "h": 28} for i, name in enumerate(names)],
            "arrows": [{"from": [77, 38 + 62 * i], "to": [77, 72 + 62 * i], "label": "$\\frac{$", "at": [77, 58.5 + 62 * i], "anchor": "middle"} for i in range(19)]}
    doc = {**SAMPLE, "sections": [{"id": "m", "heading": "Model", "blocks": [tall]}]}
    assert render.validate_document(doc) == []
    assert render.render_pdf(doc).startswith(b"%PDF")
    assert len(Document(io.BytesIO(render.render_docx(doc))).inline_shapes) == 1


# --- multi-language stage 4: a report written in Spanish, French or Chinese (2026-12-18) ---

ENGLISH = Path(__file__).resolve().parents[2] / "web" / "tests" / "fixtures" / "english"


def _settings_block(columns=None):
    block = {"kind": "keyValues", "items": [["País", "Kenia"], ["Agentes", "10,000"]]}
    return block if columns is None else {**block, "columns": columns}


def _tiny_png() -> bytes:
    from PIL import Image
    out = io.BytesIO()
    Image.new("RGB", (16, 7), "white").save(out, format="PNG")
    return out.getvalue()


def _without_pictures(monkeypatch):
    """The text tests do not need the figures drawn: a blank picture of the same kind takes their place."""
    monkeypatch.setattr(render, "figure_png", lambda block: _tiny_png())
    monkeypatch.setattr(render, "diagram_png", lambda block, dpi=200: _tiny_png())


def _story(doc, monkeypatch):
    """What render_pdf hands reportlab: the document's title and its flowables (the PDF itself is not built)."""
    from reportlab.platypus import SimpleDocTemplate
    kept = []
    with monkeypatch.context() as patch:
        patch.setattr(SimpleDocTemplate, "build", lambda self, story, **kw: kept.append((self.title, story)))
        render.render_pdf(doc)
    return kept[0]


def _flow(item) -> list:
    """A flowable's text, in reading order: each paragraph's markup and style, a table's cells, the size of a picture."""
    from reportlab.platypus import Image, KeepTogether, ListFlowable, ListItem, Paragraph, Spacer, Table
    if isinstance(item, Paragraph):
        return [["p", item.style.name, item.text]]
    if isinstance(item, Table):
        return [["table", [[_flow(cell) for cell in row] for row in item._cellvalues]]]
    if isinstance(item, (KeepTogether, ListFlowable, ListItem)):
        content = item._content if isinstance(item, KeepTogether) else item._flowables
        return [[type(item).__name__, [x for sub in content for x in _flow(sub)]]]
    if isinstance(item, Image):
        return [["image", round(item.drawWidth, 3), round(item.drawHeight, 3)]]
    if isinstance(item, Spacer):
        return [["spacer", item.width, item.height]]
    raise TypeError(type(item).__name__)


def _pdf_text(doc, monkeypatch) -> list:
    title, story = _story(doc, monkeypatch)
    return [title, [x for item in story for x in _flow(item)]]


def _word_text(doc) -> list:
    """The Word file read back in order: each paragraph's style and text, each table's cells."""
    from docx.table import Table
    word = Document(io.BytesIO(render.render_docx(doc)))
    return [["table", [[cell.text for cell in row.cells] for row in item.rows]] if isinstance(item, Table) else [item.style.name, item.text]
            for item in word.iter_inner_content()]


def _digest(value) -> str:
    return hashlib.sha256(json.dumps(value, ensure_ascii=False).encode("utf-8")).hexdigest()


def _pdf_tables(doc, monkeypatch) -> list:
    """Each table of the PDF, as the text of its cells."""
    from reportlab.platypus import Table
    _, story = _story(doc, monkeypatch)
    return [[[cell.text for cell in row] for row in item._cellvalues] for item in story if isinstance(item, Table)]


def test_a_settings_table_takes_its_headers_from_the_document(monkeypatch):
    """A report not in English names its table of settings' columns (keyValues.columns); a document without them, as every
    English one is, keeps Setting and Value."""
    _without_pictures(monkeypatch)
    spanish = _with_blocks([_settings_block(["Parámetro", "Valor"])])
    english = _with_blocks([_settings_block()])
    assert [c.text for c in Document(io.BytesIO(render.render_docx(spanish))).tables[0].rows[0].cells] == ["Parámetro", "Valor"]
    assert [c.text for c in Document(io.BytesIO(render.render_docx(english))).tables[0].rows[0].cells] == ["Setting", "Value"]
    assert _pdf_tables(spanish, monkeypatch)[0][0] == ["Parámetro", "Valor"]
    assert _pdf_tables(english, monkeypatch)[0][0] == ["Setting", "Value"]
    chinese = _with_blocks([_settings_block(["设置", "值"])])
    assert render.validate_document(chinese) == [] and render.validate_document(english) == []
    assert _pdf_tables(chinese, monkeypatch)[0][0] == ["设置", "值"]


@pytest.mark.parametrize("columns", [["Parámetro", "Valor", "Fuente"], 7, ["Parámetro"], ["Parámetro", 2], "ab", None, []])
def test_the_headers_of_a_settings_table_are_two_strings(columns):
    block = {**_settings_block(), "columns": columns}
    assert any("columns" in problem for problem in render.validate_document(_with_blocks([block])))


# What Word and PDF said of each English recording at b973011, before a report could be written in another language (sha256 of
# _word_text and of _pdf_text): (Word, PDF).
BEFORE = {
    "area-and-fit": ("2a988dc87689c1fcc0079bff6c20f7ab1c43bba4788c1e7a7fea1b21e3a72c54", "17ac055b95ab23baf26158f806896a19f24862db6360e0bee8f0da114693a140"),
    "baseline-measures": ("616a9f52b7a594ba081fc97718f6cdf1c7d4b09232c7fe57dbb653e9ad0527ba", "3f4a5699c029d60a208bebcaaa3eb3e8bf34d59efc557a9415b5c7c91c84b129"),
    "by-age": ("2e48d8e7c2953d82a19c9a80abc53eff9b227a596775993849dfdf41f00a82d5", "55e006b3859ffd38577b68b8f9e9fe757cfc9867bd41820eb4097f4d9cc2dbcd"),
    "calibration-deaths": ("9d17d736fda3b7e824919931e9d663440aec3fe12748b1ea94267812a2ff30fe", "aa3696d51d5828ee796d81ee126822129ac27030d0df3122d2d295764a7c0f8f"),
    "calibration": ("e78443d5e10d03876a14dc27334fba16f8c897260372f22b72ea50d875db9140", "a61fc7366b4b124921e38bc0efab1b449705e9343a8fd037ec692bb53b2f9834"),
    "data-sources": ("62ca995980a2f128bcd9753e2bccf1b09a461ac6ef6153fa1db20734b53f27fb", "9785debf0cf823f9de15488dfb5076cdf4d26dcb3df243ba53b1845feb50682b"),
    "diagram-too-large": ("dc2e483dee7d84ad1fde08c7ca0b1f268bb8b42710f0cbbabca278f60f7766e8", "335b0bc7feafb87ad19c2d6c373adf528b47a65c083edc547c7f29b3b003076d"),
    "diagram": ("dad8fa2ce045c185577fd664d57a1b899a53a08240813ab1aa2cfd25799f6d0e", "36c788b2d860423a1bd1f32bed59ca190b40dfddb32148bbfec2e0a5298587f1"),
    "differences": ("03f7dd855a7a396d490be605caef80feb10b8dda64d826be57acacd92c8e2607", "e82ff7759893e0a15436b6ed75fd9a4f88f05d9b6fd1c4e34ca2c8f3686ca179"),
    "fit-band": ("04a39259efccb065a9d633b8d5e415aa320b769448417dae3a4aa60047bde07c", "f676979d9212bff591dcdd31767c301fa1831062445dc31d9815d68950007904"),
    "fit-bands-and-replicates": ("c7f09164a04fc913dab7241287fe5e202d881f9427cf2ccaf9ee1e655373654d", "e8f49f78c11ac8b8179d4e43fbdca373914384c50b401eb4bde531dc8d9020e3"),
    "library-and-measures": ("8752005239dacfdaf3a1f140b1362e61254001beceb85e79632fdbd17931963d", "d2bbb7127c6feaa0220ed554ad2d6027c89ace46c1ca16dd474b2ce8ed91bcad"),
    "no-disease": ("549c50db2654d83f6a65309bf763341883413de571f61b77d79dabe4bf3d376d", "7fcc4b359ead38f05577126253fada2dd2d52894163d2b16d3e48cb2e0482f3d"),
    "no-runs": ("e9e1fb298806f652d7857a4b7d4bdd5d4e93ee2fe70c8d49046a35bf11673fb7", "923d369cfb1c3958dc71cf4917bddbf377aecdd3f823e61cb9c1a345c2eacc96"),
    "one-run": ("344891fbf35bde3e3edd9c389c8216404cce2089fa18523d07b39d4c97a4e07c", "e521e5069c3f9448b703f178acaf9dd38e3ec50955c04ac255fff353499efe77"),
    "replicates": ("3e89289f57d522521ef35bef626ef05850a5fda8dc8dba1155e165fd8079ab47", "35ac2c34e10fa5d7b56651c6c926ce2d945f96d2221bdbdd2ac86771152c03d3"),
    "stored-before": ("06f7202b3bc8330665f02382e537524c10d5eba4170fb31c657de76a0c801460", "8475a4d2926dae6fdef6f7b57ada5f9023d324b4525bcb82e636f78f3fd2f1dc"),
    "warnings": ("2f0f689903bd2663ebb7b379b1d894da66a035b26b646f1b374984891a541511", "13bebdf024d97fd0118ba1e30473bf2a401b24f95a5b8e30f9da77996d25ce5a"),
    "web-values": ("630b969f8708253131c91200abccfc39e5950eca33b8080d5c096d88116025a2", "62b79b315036b394420750bbd0f1040b7affba6e17e60fc3646aefb5d7418f83"),
}


def _recording(name: str) -> dict:
    return json.loads((ENGLISH / f"report-branch-{name}.json.txt").read_text(encoding="utf-8"))


def test_every_english_recording_is_held():
    assert sorted(p.name.removeprefix("report-branch-").removesuffix(".json.txt") for p in ENGLISH.glob("report-branch-*.json.txt")) == sorted(BEFORE)


@pytest.mark.parametrize("name", sorted(BEFORE))
def test_an_english_report_renders_the_same_text_as_before(name, monkeypatch):
    """Each English recording of everyBranch() (web/tests/fixtures/english) says in Word and PDF what it said before: the
    paragraphs and table cells read back with python-docx, and the text of every flowable render_pdf hands reportlab."""
    _without_pictures(monkeypatch)
    doc = _recording(name)
    assert (_digest(_word_text(doc)), _digest(_pdf_text(doc, monkeypatch))) == BEFORE[name]


# --- Chinese in the figures and the diagram: sim/fonts (2026-12-18) ---

CATALOGUE = Path(__file__).resolve().parents[2] / "web" / "lib" / "i18n" / "catalogue"
MISSING_GLYPH = r"Glyph \d+ .* missing from font"

CHINESE_FIGURE = {
    "kind": "figure", "id": "rt", "caption": "再生数随时间的变化", "xLabel": "天", "yLabel": "再生数（Rt）",
    "lines": [{"label": "第 1 次运行（基线）", "x": [0, 10, 20], "y": [2.5, 1.5, 0.8], "band": {"lower": [2.2, 1.2, 0.6], "upper": [2.8, 1.8, 1.0]}},
              {"label": "第 2 次运行：疫苗接种 90%", "x": [0, 10, 20], "y": [2.4, 1.1, 0.5]}],
    "spans": [{"start": 5, "end": 15, "label": "减少接触"}], "level": {"value": 1, "label": "Rt = 1"},
}
CHINESE_DIAGRAM = {
    **DIAGRAM, "caption": "模型示意图（第 1 次运行）",
    "nodes": [{**node, "label": name} for node, name in zip(DIAGRAM["nodes"], ["易感者", "潜伏者", "感染者", "康复者"])],
    "arrows": [{**arrow, "label": name} for arrow, name in zip(DIAGRAM["arrows"], ["感染", "发病", "康复", "死亡", "免疫消退"])],
}


def _without_the_font(monkeypatch):
    """As where the font file is missing: the figures are drawn as before this font."""
    monkeypatch.setattr(render, "CJK_FONT", Path(__file__).resolve().parent / "no-such-font.otf")
    monkeypatch.setattr(render, "_figure_rc", None)


def _cmap(path) -> set[int]:
    from fontTools.ttLib import TTFont
    return set(TTFont(path, lazy=True).getBestCmap())


def test_a_chinese_figure_and_diagram_miss_no_glyph():
    import warnings
    with warnings.catch_warnings():
        warnings.filterwarnings("error", message=MISSING_GLYPH)
        assert render.figure_png(CHINESE_FIGURE).startswith(b"\x89PNG")
        assert render.diagram_png(CHINESE_DIAGRAM, dpi=50).startswith(b"\x89PNG")


@pytest.mark.parametrize("without", ["the font file", "matplotlib 3.6"])
def test_without_the_font_or_a_matplotlib_that_falls_back_a_chinese_figure_is_still_drawn(without, monkeypatch):
    """matplotlib 3.6 was the first to fall back from one font of a family list to the next; before it, or without the file,
    a picture is drawn as before this font, its Chinese as empty boxes."""
    import matplotlib
    if without == "the font file":
        _without_the_font(monkeypatch)
    else:
        monkeypatch.setattr(render, "_figure_rc", None)
        monkeypatch.setattr(matplotlib, "__version__", "3.5.3")
    with pytest.warns(UserWarning, match=MISSING_GLYPH):
        assert render.figure_png(CHINESE_FIGURE).startswith(b"\x89PNG")
    with pytest.warns(UserWarning, match=MISSING_GLYPH):
        assert render.diagram_png(CHINESE_DIAGRAM, dpi=50).startswith(b"\x89PNG")


def test_the_font_holds_gb2312_and_every_han_character_and_punctuation_mark_of_the_catalogue():
    """sim/fonts/README.md: when this fails on a character the catalogue gained, make the subset again (make_subset.py)."""
    import unicodedata
    import matplotlib
    font = _cmap(render.CJK_FONT)
    gb2312 = set()
    for row in range(16, 88):
        for cell in range(1, 95):
            try:
                gb2312.add(ord(bytes([0xA0 + row, 0xA0 + cell]).decode("gb2312")))
            except UnicodeDecodeError:
                pass
    assert len(gb2312) == 6763 and gb2312 <= font
    written = {char for path in [CATALOGUE / "zh.ts", *(CATALOGUE / "zh").rglob("*.ts")]
               for char in path.read_text(encoding="utf-8")}                    # zh.ts holds Chinese text too
    han = {c for c in written if "CJK" in unicodedata.name(c, "") and "IDEOGRAPH" in unicodedata.name(c, "")}
    punctuation = {c for c in written if ord(c) > 0x7F and unicodedata.category(c).startswith("P")}
    assert len(han) > 900 and len(punctuation) > 10
    assert sorted(c for c in han | punctuation if ord(c) not in font) == []
    # ... and every character it writes, the font or DejaVu Sans can draw
    dejavu = _cmap(Path(matplotlib.get_data_path()) / "fonts" / "ttf" / "DejaVuSans.ttf")
    assert sorted(c for c in written if c.isprintable() and ord(c) not in font | dejavu) == []


# The pixels of an English figure and diagram of the recordings at b973011, before this font: (mode, size, sha256 of the decoded
# pixels), recorded on matplotlib 3.11.2 with FreeType 2.14.3. The pixels and not the PNG's bytes, which depend on the zlib build
# too; another matplotlib or FreeType may draw other pixels, so the check runs only on those two.
PIXELS_BEFORE = {
    ("differences", "rt"): ("RGBA", (1600, 700), "a87915987d9bd0725ad5827a173310a36b99012071bca4a2c57e0a687cc8b3b5"),
    ("calibration", "calibration"): ("RGBA", (1600, 700), "c2817d131a2c4ee58b8e9ca16c8be05551937adc3a4cf10126b5b836be6a204d"),
    ("diagram", "model-diagram"): ("RGBA", (580, 585), "daa170dd0ecc9acc789a3b68110739dd26ac6561f7baf9264af375377b956cab"),
}
PIXELS_RECORDED_WITH = ("3.11.2", "2.14.3")


def _pixels(png: bytes) -> tuple:
    from PIL import Image
    image = Image.open(io.BytesIO(png))
    return image.mode, image.size, hashlib.sha256(image.tobytes()).hexdigest()


@pytest.mark.parametrize("name, block_id", sorted(PIXELS_BEFORE))
def test_an_english_picture_is_drawn_as_before(name, block_id, monkeypatch):
    import matplotlib
    from matplotlib import ft2font
    block = next(b for s in _recording(name)["sections"] for b in s["blocks"] if b.get("id") == block_id)
    draw = render.diagram_png if block["kind"] == "diagram" else render.figure_png
    png = draw(block)
    if (matplotlib.__version__, ft2font.__freetype_version__) == PIXELS_RECORDED_WITH:
        assert _pixels(png) == PIXELS_BEFORE[(name, block_id)]
    _without_the_font(monkeypatch)
    assert draw(block) == png                                  # on any matplotlib: byte for byte what it draws without the font


def test_a_chinese_name_is_set_smaller_so_that_it_stays_in_its_box(monkeypatch):
    """A wide character counts as two in a label's width: a long Chinese name leaves its box otherwise."""
    import matplotlib.pyplot as plt
    kept = []
    monkeypatch.setattr(plt, "close", lambda fig: kept.append(fig))
    names = ["易感者（尚未感染且无免疫力的人）", "潜伏者", "Susceptible", "Infectious"]
    render.diagram_png({**DIAGRAM, "nodes": [{**node, "label": name} for node, name in zip(DIAGRAM["nodes"], names)]}, dpi=100)
    figure = kept[0]
    renderer = figure.canvas.get_renderer()
    ax = figure.axes[0]
    boxes = [patch.get_window_extent(renderer) for patch in ax.patches if type(patch).__name__ == "FancyBboxPatch"]
    labels = [text.get_window_extent(renderer) for text in ax.texts[:4]]
    for name, box, label in zip(names, boxes, labels):
        assert box.x0 < label.x0 and label.x1 < box.x1, name
    sizes = [text.get_fontsize() for text in ax.texts[:4]]
    assert sizes[0] < sizes[1] and sizes[2] == sizes[3] == pytest.approx(10.5 * 72 / 80)    # an English name: as before


def test_two_pictures_drawn_at_once_keep_their_fonts(monkeypatch):
    """The export route runs in a thread pool, so two exports can draw at once. rc_context restores a snapshot of the process's
    rcParams on exit: without a lock, an English picture that ends while a Chinese one is being drawn takes the Chinese one's
    font family away (its text is drawn as boxes), and the family list stays set for the whole process afterwards."""
    import threading
    import warnings
    import matplotlib
    import matplotlib.pyplot as plt
    before = list(matplotlib.rcParams["font.family"])
    a_inside, b_inside, a_done = threading.Event(), threading.Event(), threading.Event()
    subplots = plt.subplots

    def paused_subplots(*args, **kwargs):
        if threading.current_thread().name == "english":
            a_inside.set()
            b_inside.wait(1)                                 # drawn one at a time, the Chinese one cannot start: go on
        else:
            b_inside.set()
            a_done.wait(5)
        return subplots(*args, **kwargs)

    monkeypatch.setattr(plt, "subplots", paused_subplots)
    errors = []

    def draw(figure, done=None):
        try:
            render.figure_png(figure)
        except Exception as error:                           # noqa: BLE001 (reported below)
            errors.append(error)
        if done:
            done.set()

    english = threading.Thread(target=draw, args=(SAMPLE["sections"][1]["blocks"][1], a_done), name="english")
    chinese = threading.Thread(target=lambda: a_inside.wait(5) and draw(CHINESE_FIGURE), name="chinese")
    with warnings.catch_warnings(record=True) as caught:
        warnings.simplefilter("always")
        english.start()
        chinese.start()
        english.join(20)
        chinese.join(20)
    assert not english.is_alive() and not chinese.is_alive()  # both ended
    assert b_inside.is_set()                                  # the Chinese figure was drawn
    assert errors == []
    assert [str(w.message) for w in caught if "missing from font" in str(w.message)] == []
    assert matplotlib.rcParams["font.family"] == before


# --- a Chinese report's PDF is set in the embedded Noto Sans SC (ruling R10, 2026-12-18) ---

# composeReport, in Spanish, French and Chinese, of three inputs of namedBranches() (web/tests/report/fixture.ts, at b973011)
DOCUMENTS = json.loads((Path(__file__).resolve().parent / "report_documents.json").read_text(encoding="utf-8"))
# What the PDF printed of the Spanish and French ones before (sha256 of _pdf_text, at b57538a)
SET_BEFORE = {
    "es-one-run": "2e30286e5e2666a27aee2d0cc47b8e3889a5fa977654a90912dd45036327b680",
    "fr-warnings": "1abfd4a92ae4f03bd76a2f1f2adbafaa481da73a6c41c755e7c33fd34ae5e23d",
}
WRAPPED = '<font name="DejaVuSans">'


def _chinese(*blocks) -> dict:
    return {**SAMPLE, "title": "肯尼亚的麻疹", "subtitle": "EpiChat 报告 · 第 3 版 · 2026年10月9日", "language": "zh",
            "sections": [{"id": "summary", "heading": "摘要", "blocks": list(blocks)}]}


def _texts(flow) -> list[str]:
    """Every paragraph's markup in a flowable's text (_flow), in order."""
    if isinstance(flow, list) and flow and flow[0] == "p":
        return [flow[2]]
    return [text for item in flow for text in _texts(item)] if isinstance(flow, list) else []


def _fonts_named(doc, monkeypatch) -> set[str]:
    """The fonts the PDF's text is set in: each paragraph style's, and each named in a paragraph's markup."""
    import re
    from reportlab.platypus import Paragraph
    _, story = _story(doc, monkeypatch)
    names = set()

    def visit(item):
        if isinstance(item, Paragraph):
            names.add(item.style.fontName)
            names.update(re.findall(r'<font name="([^"]+)">', item.text))
        for attr in ("_content", "_flowables"):
            for sub in getattr(item, attr, []):
                visit(sub)
        for row in getattr(item, "_cellvalues", []):
            for cell in row:
                visit(cell)
    for item in story:
        visit(item)
    return names


@pytest.mark.parametrize("name", ["en:differences", *sorted(SET_BEFORE)])
def test_an_english_spanish_or_french_report_is_set_as_before(name, monkeypatch):
    """DejaVu Sans, and the same text: the 19 English recordings hold the text (BEFORE); these hold the font, and a real Spanish
    and French report their text too."""
    _without_pictures(monkeypatch)
    doc = _recording(name.removeprefix("en:")) if name.startswith("en:") else DOCUMENTS[name]
    if name in SET_BEFORE:
        assert _digest(_pdf_text(doc, monkeypatch)) == SET_BEFORE[name]
    assert _fonts_named(doc, monkeypatch) == {"DejaVuSans", "DejaVuSans-Bold"}
    pdf = render.render_pdf(doc)
    assert b"DejaVuSans" in pdf and b"NotoSansSC" not in pdf and b"STSong" not in pdf


def test_a_chinese_report_is_set_in_the_embedded_font_and_keeps_its_signs_and_marks(monkeypatch):
    _without_pictures(monkeypatch)
    doc = DOCUMENTS["zh-differences"]
    pdf = render.render_pdf(doc)
    assert b"/FontFile2" in pdf and b"NotoSansSC" in pdf and b"STSong" not in pdf
    title, flow = _pdf_text(doc, monkeypatch)
    printed = "\n".join(_texts(flow))
    assert "−1,000（−33.3%）" in printed and "−3,000（罹患率 −15.0 个百分点）" in printed          # the minus signs
    assert "EpiChat 报告 · 第 3 版 · 2026年10月9日" in printed                                    # the subtitle's ·
    quoted = _chinese({"kind": "paragraph", "text": "“无干预措施”——Starsim 的 R₀ ≈ 2.4 × 0.5，‘基线’"})
    assert _texts(_pdf_text(quoted, monkeypatch)[1])[-1] == "“无干预措施”——Starsim 的 R0 ≈ 2.4 × 0.5，‘基线’"
    assert _fonts_named(quoted, monkeypatch) == {"NotoSansSC"}


@pytest.mark.parametrize("rare", ["镕", "あ", "한"])
def test_a_character_neither_font_has_sets_the_report_in_stsong_and_keeps_its_signs(rare, monkeypatch):
    """A Han character outside GB 2312, a kana, a Hangul syllable: today's STSong-Light path, but a minus sign prints as -."""
    _without_pictures(monkeypatch)
    doc = _chinese({"kind": "paragraph", "text": f"差异 −1,000（−33.3%）{rare}"}, {"kind": "note", "text": "罗兹 · “基线”"})
    pdf = render.render_pdf(doc)
    assert b"STSong-Light" in pdf and b"/FontFile2" not in pdf
    assert _texts(_pdf_text(doc, monkeypatch)[1])[-2:] == [f"差异 -1,000（-33.3%）{rare}", '罗兹 - "基线"']


def test_without_the_font_file_a_chinese_report_is_set_in_stsong(monkeypatch):
    _without_pictures(monkeypatch)
    monkeypatch.setattr(render, "CJK_FONT", Path(__file__).resolve().parent / "no-such-font.ttf")
    monkeypatch.setattr(render, "_NOTO_PDF", {})
    doc = _chinese({"kind": "paragraph", "text": "差异 −1,000"})
    assert b"STSong-Light" in render.render_pdf(doc)
    assert _texts(_pdf_text(doc, monkeypatch)[1])[-1] == "差异 -1,000"


def test_a_latin_letter_noto_lacks_is_set_in_dejavu_in_every_text_of_a_chinese_report(monkeypatch):
    """Ł and ź are not in the subset; DejaVu Sans has them. Every text the PDF prints goes through the one helper."""
    import re
    _without_pictures(monkeypatch)
    lodz = "罗兹（Łódź）"
    doc = {**_chinese(), "title": f"{lodz}的麻疹", "subtitle": f"EpiChat 报告 · {lodz}", "sections": [{"id": "s", "heading": lodz, "blocks": [
        {"kind": "paragraph", "text": lodz, "runs": [{"text": lodz, "bold": True}, {"text": " 之后"}]},
        {"kind": "bullets", "items": [lodz, lodz], "itemRuns": [[{"text": lodz}], [{"text": lodz, "bold": True}]]},
        {"kind": "table", "caption": lodz, "columns": [lodz, "人数"], "rows": [[lodz, "1,000"]]},
        {"kind": "keyValues", "items": [[lodz, lodz]], "columns": ["项目", lodz]},
        {"kind": "note", "text": lodz},
        {"kind": "figure", "id": "f", "caption": lodz, "xLabel": "天", "yLabel": "人", "lines": [{"label": "第 1 次运行", "x": [0, 1], "y": [0, 1]}]},
        {"kind": "diagram", **{k: v for k, v in CHINESE_DIAGRAM.items() if k != "kind"}, "caption": lodz},
    ]}]}
    assert render.validate_document(doc) == []
    texts = _texts(_pdf_text(doc, monkeypatch)[1])
    assert len([t for t in texts if "ód" in t]) == 15                                          # every text of the document
    assert all(re.findall(r"(?<!" + WRAPPED + r")[Łź]", t) == [] for t in texts)
    assert texts[0] == f'罗兹（{WRAPPED}Ł</font>ód{WRAPPED}ź</font>）的麻疹'
    pdf = render.render_pdf(doc)
    assert b"NotoSansSC" in pdf and b"DejaVuSans" in pdf and b"STSong" not in pdf


def test_the_markup_that_sets_a_letter_in_dejavu_is_escaped(monkeypatch):
    _without_pictures(monkeypatch)
    fonts = render.pdf_fonts(_chinese())
    assert fonts.mode == "noto"
    hostile = 'a<b & Ł>c</font><font name="x">'
    assert fonts.markup(hostile) == f'a&lt;b &amp; {WRAPPED}Ł</font>&gt;c&lt;/font&gt;&lt;font name="x"&gt;'
    doc = _chinese({"kind": "paragraph", "text": hostile, "runs": [{"text": hostile, "bold": True}]}, {"kind": "note", "text": hostile})
    assert render.render_pdf(doc).startswith(b"%PDF")


def test_an_apostrophe_in_a_latin_word_is_not_a_chinese_quotation_mark(monkeypatch):
    """Noto Sans SC draws U+2019 full-width, a Chinese quotation mark: between two Latin letters it is an apostrophe."""
    fonts = render.pdf_fonts(_chinese())
    assert fonts.markup("科特迪瓦（Côte d’Ivoire）") == f"科特迪瓦（Côte d{WRAPPED}’</font>Ivoire）"
    assert fonts.markup("‘基线’与 l’été") == f"‘基线’与 l{WRAPPED}’</font>été"

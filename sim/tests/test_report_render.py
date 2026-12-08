"""The report renderers: a sample document to Word and PDF, read back; the route's contract."""
import importlib
import io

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
    assert render.pdf_text("R₀ Łódź Việt Nam Ελλάδα Москва", cjk=False) == "R0 Łódź Việt Nam Ελλάδα Москва"
    assert render.pdf_text("R₀ 麻疹", cjk=True) == "R0 麻疹"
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
    assert render.pdf_markup("R₀ <high>: 15 & rising", runs, cjk=False, bold_font="DejaVuSans-Bold") == \
        '<font name="DejaVuSans-Bold">R0 &lt;high&gt;:</font> 15 &amp; rising'
    assert render.pdf_markup("a ** b & c", None, cjk=False, bold_font="DejaVuSans-Bold") == "a ** b &amp; c"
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

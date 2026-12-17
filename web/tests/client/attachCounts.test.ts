import { readFileSync } from "node:fs";

import { createElement, createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { Composer } from "@/components/Composer";
import { attachCounts, attachedNote, kindOf, sentSize } from "@/lib/client/attachCounts";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";
import { renderIn } from "../helpers/i18n";

const ATTACH_LABEL = en.chat.attach.label;

const file = (text: string, name: string, type = "") => new File([text], name, { type });

describe("counts attached in the message box (the owner, 2026-12-14)", () => {
  it("takes a CSV or text file as a table and a PNG, JPEG, WebP or GIF as a picture, and nothing else", () => {
    expect(kindOf({ name: "a.csv", type: "text/csv" })).toBe("table");
    // Windows gives a CSV the spreadsheet program's type, or none
    expect(kindOf({ name: "A.CSV", type: "application/vnd.ms-excel" })).toBe("table");
    expect(kindOf({ name: "counts.txt", type: "" })).toBe("table");
    expect(kindOf({ name: "counts.tsv", type: "" })).toBe("table");
    for (const type of ["image/png", "image/jpeg", "image/webp", "image/gif"]) expect(kindOf({ name: "shot", type })).toBe("picture");
    expect(kindOf({ name: "book.xlsx", type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })).toBeNull();
    expect(kindOf({ name: "report.pdf", type: "application/pdf" })).toBeNull();
    expect(kindOf({ name: "scan.svg", type: "image/svg+xml" })).toBeNull();
  });

  it("reads a file in the browser, without asking the server anything", async () => {
    const readPicture = vi.fn();
    const attached = await attachCounts(en, file("week,cases\n1,4\n2,9\n", "liberia.csv", "text/csv"), { readPicture });
    expect(attached).toEqual({ ok: true, kind: "table", rows: 2, text: 'Counts from the file "liberia.csv" (2 rows):\nweek: 1, 2\ncases: 4, 9' });
    expect(readPicture).not.toHaveBeenCalled();
  });

  it("writes the lines in the page's language: a file on a Chinese page, a picture on a French one (multi-language stage 3)", async () => {
    const readPicture = vi.fn(async () => ({ ok: true as const, table: { rows: 2, decimalComma: false, columns: [{ name: "", values: ["4", "9"] }] } }));
    const zh = catalogueFor("zh");
    expect(await attachCounts(zh, file("week,cases\n1,4\n2,9\n", "liberia.csv", "text/csv"), { readPicture })).toEqual({ ok: true, kind: "table", rows: 2, text: "来自文件“liberia.csv”的计数（2 行）：\nweek: 1, 2\ncases: 4, 9" });
    // a column the picture's table gives no name is named in the page's language, here and not on the server
    const fr = catalogueFor("fr");
    expect(await attachCounts(fr, file("…", "table.png", "image/png"), { readPicture })).toEqual({ ok: true, kind: "picture", rows: 2, text: `${fr.suggestions.counts.fromPicture("table.png", 2)}\ncolonne 1: 4, 9` });
    expect((await attachCounts(en, file("…", "table.png", "image/png"), { readPicture })).ok && readPicture.mock.calls.length).toBe(2);
  });

  it("has a picture read, and writes that the counts came from a picture", async () => {
    const readPicture = vi.fn(async () => ({ ok: true as const, table: { rows: 2, decimalComma: false, columns: [{ name: "cases", values: ["4", "9"] }] } }));
    const attached = await attachCounts(en, file("…", "table.png", "image/png"), { readPicture });
    expect(attached).toEqual({ ok: true, kind: "picture", rows: 2, text: 'Counts read from the picture "table.png" (2 rows):\ncases: 4, 9' });
  });

  it("passes on why a picture gave nothing, and says what it reads when the file is another kind", async () => {
    const readPicture = vi.fn(async () => ({ ok: false as const, problem: { text: "No table of counts was found in the picture.", english: true } }));
    // the route's own message, shown as it came: English, and marked so
    expect(await attachCounts(en, file("…", "chart.png", "image/png"), { readPicture })).toEqual({ ok: false, problem: { text: "No table of counts was found in the picture.", english: true } });
    const refused = await attachCounts(en, file("PK", "book.xlsx"), { readPicture });
    expect(refused).toEqual({ ok: false, problem: { text: "EpiChat reads counts from a CSV or text file, or from a picture of a table (PNG or JPEG). Save a spreadsheet as CSV first.", english: false } });
    expect(await attachCounts(en, file("hello there\n", "notes.txt"), { readPicture })).toEqual({ ok: false, problem: { text: "No column of numbers was found in notes.txt.", english: false } });
    expect(await attachCounts(en, file("", "empty.csv"), { readPicture })).toEqual({ ok: false, problem: { text: "empty.csv could not be read as a table. Use a CSV file with one row for each day or week.", english: false } });
    const ragged = await attachCounts(en, file("date,cases\n2024-01-01,1,234\n2024-01-08,987\n2024-01-15,45\n", "raw.csv"), { readPicture });
    expect(ragged).toEqual({ ok: false, problem: { text: "Line 2 of raw.csv does not line up with the other rows, so its numbers cannot be placed. Use a CSV file with the same columns in every row (a number such as 1,234 needs quotes, or no comma).", english: false } });
    const gone = Object.assign(file("x", "gone.csv"), { text: async () => Promise.reject(new Error("NotFoundError")) });
    expect(await attachCounts(en, gone, { readPicture })).toEqual({ ok: false, problem: { text: "gone.csv could not be opened. Choose the file again.", english: false } });
  });

  it("sends a picture no larger than 2,400 on its long side, and refuses one too long and narrow to read once it fits", () => {
    expect(sentSize(520, 640)).toEqual({ width: 520, height: 640 });
    expect(sentSize(4800, 3600)).toEqual({ width: 2400, height: 1800 });
    expect(sentSize(900, 2000)).toEqual({ width: 900, height: 2000 });
    expect(sentSize(900, 9000)).toBeNull();
    expect(sentSize(1300, 9000)).toEqual({ width: 347, height: 2400 });
  });

  it("says under the box what was added, and for a picture to check the numbers", () => {
    expect(attachedNote(en, { kind: "table", rows: 18 }, "liberia.csv")).toBe("Added 18 rows from liberia.csv. Say what they are (cases or deaths, where, by day or by week) and send.");
    expect(attachedNote(en, { kind: "picture", rows: 1 }, "t.png")).toBe("Read 1 row from t.png. A reading can be wrong: check every number against the picture before you send.");
    expect(attachedNote(en, { kind: "picture", rows: 3 }, "")).toBe("Read 3 rows from the picture. A reading can be wrong: check every number against the picture before you send.");
  });

  it("says what was added, and why nothing was, in the page's language, and adds the lines in it", async () => {
    const t = catalogueFor("fr");
    expect(attachedNote(t, { kind: "table", rows: 18 }, "liberia.csv")).toBe("18 lignes ajoutées depuis liberia.csv. Indiquez de quoi il s'agit (cas ou décès, où, par jour ou par semaine), puis envoyez.");
    expect(attachedNote(t, { kind: "picture", rows: 1 }, "")).toBe("1 ligne lue dans l'image. La lecture peut comporter des erreurs\u00a0: vérifiez chaque nombre par rapport à l'image avant d'envoyer.");
    const readPicture = vi.fn();
    expect(await attachCounts(t, file("PK", "book.xlsx"), { readPicture })).toEqual({ ok: false, problem: { text: t.chat.attach.unsupported, english: false } });
    expect(await attachCounts(t, file("hello there\n", "notes.txt"), { readPicture })).toEqual({ ok: false, problem: { text: "Aucune colonne de nombres n'a été trouvée dans notes.txt.", english: false } });
    expect(await attachCounts(t, file("date,cases\n2024-01-01,1,234\n", "raw.csv"), { readPicture })).toMatchObject({ ok: false, problem: { english: false, text: expect.stringMatching(/^La ligne 2 de raw\.csv /) } });
    expect(await attachCounts(t, file("week,cases\n1,4\n2,9\n", "liberia.csv", "text/csv"), { readPicture })).toEqual({ ok: true, kind: "table", rows: 2, text: "Décomptes du fichier «\u00a0liberia.csv\u00a0» (2 lignes)\u00a0:\nweek: 1, 2\ncases: 4, 9" });
    // a picture that came without a name: the refusal has the picture as its subject, in the page's language
    const words = vi.fn(async () => ({ ok: true as const, table: { rows: 2, decimalComma: false, columns: [{ name: "note", values: ["a", "b"] }] } }));
    expect(await attachCounts(t, file("…", "", "image/png"), { readPicture: words })).toEqual({ ok: false, problem: { text: "Aucune colonne de nombres n'a été trouvée dans l'image.", english: false } });
  });
});

describe("the privacy notice", () => {
  it("says a picture goes to Anthropic and is not kept, and that the simulation service receives what was typed", () => {
    const notice = readFileSync("../docs/privacy.html", "utf8").replace(/\s+/g, " ");
    expect(notice).toContain("If you attach a picture of a table of counts, Anthropic receives the picture to read its numbers into your message; EpiChat does not keep the picture.");
    expect(notice).toContain("our own simulation service, which receives the simulation settings and the text you typed in that conversation.");
  });
});

describe("the message box", () => {
  const props = { value: "", onChange: () => {}, onSubmit: () => {}, onKeyDown: () => {}, disabled: false, maxLength: 6000, inputRef: createRef<HTMLTextAreaElement>() };

  it("has the attach button, a file picker for tables and pictures, and the note under it", () => {
    const html = renderToStaticMarkup(createElement(Composer, { ...props, onAttach: () => {}, note: "Added 2 rows from a.csv." }));
    expect(html).toContain(`aria-label="${ATTACH_LABEL}"`);
    expect(html).toContain('type="file"');
    expect(html).toContain(".csv");
    expect(html).toContain("image/png");
    expect(html).toContain('role="status"');
    expect(html).toContain("Added 2 rows from a.csv.");
  });

  it("says a picture is being read, and holds Send meanwhile", () => {
    const html = renderToStaticMarkup(createElement(Composer, { ...props, value: "typed", onAttach: () => {}, attaching: true, note: null }));
    expect(html).toContain('aria-label="Reading what was attached"');
    expect(html.match(/disabled=""/g)).toHaveLength(2);
    // the status line is there before it has anything to say, so a screen reader hears the text when it comes
    expect(html).toContain('<p role="status" class="sr-only"></p>');
  });

  it("names the attach button and the reading in the page's language", () => {
    const t = catalogueFor("zh").chat.attach;
    expect(renderIn("zh", createElement(Composer, { ...props, onAttach: () => {} }))).toContain(`aria-label="${t.label}" title="${t.label}"`);
    expect(renderIn("zh", createElement(Composer, { ...props, onAttach: () => {}, attaching: true }))).toContain(`aria-label="${t.reading}"`);
  });

  it("has no attach button where nothing can be attached (the tutorial)", () => {
    const html = renderToStaticMarkup(createElement(Composer, props));
    expect(html).not.toContain('type="file"');
    expect(html).not.toContain(ATTACH_LABEL);
  });
});

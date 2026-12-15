import { createElement, createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { Composer } from "@/components/Composer";
import { ATTACH_LABEL, attachCounts, attachedNote, kindOf } from "@/lib/client/attachCounts";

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
    const attached = await attachCounts(file("week,cases\n1,4\n2,9\n", "liberia.csv", "text/csv"), { readPicture });
    expect(attached).toEqual({ ok: true, kind: "table", rows: 2, text: 'Counts from the file "liberia.csv" (2 rows):\nweek: 1, 2\ncases: 4, 9' });
    expect(readPicture).not.toHaveBeenCalled();
  });

  it("has a picture read, and writes that the counts came from a picture", async () => {
    const readPicture = vi.fn(async () => ({ ok: true as const, table: { rows: 2, columns: [{ name: "cases", values: ["4", "9"] }] } }));
    const attached = await attachCounts(file("…", "table.png", "image/png"), { readPicture });
    expect(attached).toEqual({ ok: true, kind: "picture", rows: 2, text: 'Counts read from the picture "table.png" (2 rows):\ncases: 4, 9' });
  });

  it("passes on why a picture gave nothing, and says what it reads when the file is another kind", async () => {
    const readPicture = vi.fn(async () => ({ ok: false as const, message: "No table of counts was found in the picture." }));
    expect(await attachCounts(file("…", "chart.png", "image/png"), { readPicture })).toEqual({ ok: false, message: "No table of counts was found in the picture." });
    const refused = await attachCounts(file("PK", "book.xlsx"), { readPicture });
    expect(refused).toEqual({ ok: false, message: "EpiChat reads counts from a CSV or text file, or from a picture of a table (PNG or JPEG). Save a spreadsheet as CSV first." });
    expect(await attachCounts(file("hello there\n", "notes.txt"), { readPicture })).toEqual({ ok: false, message: "No column of numbers was found in notes.txt." });
    expect(await attachCounts(file("", "empty.csv"), { readPicture })).toEqual({ ok: false, message: "empty.csv could not be read as a table. Use a CSV file with one row for each day or week." });
  });

  it("says under the box what was added, and for a picture to check the numbers", () => {
    expect(attachedNote({ kind: "table", rows: 18 }, "liberia.csv")).toBe("Added 18 rows from liberia.csv. Say what they are (cases or deaths, where, by day or by week) and send.");
    expect(attachedNote({ kind: "picture", rows: 1 }, "t.png")).toBe("Read 1 row from t.png. A reading can be wrong: check every number against the picture before you send.");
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
    const html = renderToStaticMarkup(createElement(Composer, { ...props, value: "typed", onAttach: () => {}, attaching: true }));
    expect(html).toContain("Reading the picture. This can take half a minute.");
    expect(html.match(/disabled=""/g)).toHaveLength(2);
  });

  it("has no attach button where nothing can be attached (the tutorial)", () => {
    const html = renderToStaticMarkup(createElement(Composer, props));
    expect(html).not.toContain('type="file"');
    expect(html).not.toContain(ATTACH_LABEL);
  });
});

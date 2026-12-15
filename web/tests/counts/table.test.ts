import { describe, expect, it } from "vitest";

import { MAX_COLUMNS, MAX_ROWS, MAX_TABLE_CHARS, countsBlock, isNumeric, numberOf, parseTable, withCounts } from "@/lib/counts/table";
import { CALIBRATION_POINTS } from "@/lib/sim/params";

const CSV = "week,cases,deaths\n2014-06-08,12,3\n2014-06-15,15,4\n2014-06-22,21,\n";

describe("a table of counts read from text (the owner, 2026-12-14)", () => {
  it("reads a CSV with a header row into named columns", () => {
    const table = parseTable(CSV)!;
    expect(table.rows).toBe(3);
    expect(table.columns).toEqual([
      { name: "week", values: ["2014-06-08", "2014-06-15", "2014-06-22"] },
      { name: "cases", values: ["12", "15", "21"] },
      { name: "deaths", values: ["3", "4", ""] },
    ]);
  });

  it("reads tab-separated and semicolon-separated text, a byte-order mark and Windows line ends", () => {
    expect(parseTable("﻿day\tcases\r\n1\t5\r\n2\t8\r\n")!.columns[1]).toEqual({ name: "cases", values: ["5", "8"] });
    // a semicolon file with decimal commas, as European spreadsheets save it
    const table = parseTable("date;rate\n01.06.2014;12,5\n08.06.2014;7,25\n")!;
    expect(table.columns[1]).toEqual({ name: "rate", values: ["12,5", "7,25"] });
    expect(isNumeric(table.columns[1])).toBe(true);
  });

  it("keeps a quoted cell whole, so 1,234 in quotes is one number", () => {
    const table = parseTable('week,cases\n1,"1,234"\n2,"2,050"\n')!;
    expect(table.columns[1].values).toEqual(["1,234", "2,050"]);
    expect(numberOf("1,234")).toBe("1234");
  });

  it("reads columns separated by spaces, and one number a line", () => {
    expect(parseTable("2014-06-08 12\n2014-06-15 15\n")!.columns.map((c) => c.values)).toEqual([["2014-06-08", "2014-06-15"], ["12", "15"]]);
    const single = parseTable("cases\n12\n15\n21\n")!;
    expect(single.columns).toEqual([{ name: "cases", values: ["12", "15", "21"] }]);
  });

  it("names the columns by position when the first line holds a number", () => {
    const table = parseTable("2014-06-08,12\n2014-06-15,15\n")!;
    expect(table.rows).toBe(2);
    expect(table.columns.map((c) => c.name)).toEqual(["column 1", "column 2"]);
  });

  it("refuses nothing, a table too wide and a text too long", () => {
    expect(parseTable("")).toBeNull();
    expect(parseTable(" \n \n")).toBeNull();
    expect(parseTable(Array.from({ length: MAX_COLUMNS + 1 }, (_, i) => i).join(","))).toBeNull();
    expect(parseTable("1\n".repeat(MAX_TABLE_CHARS))).toBeNull();
  });

  it("takes control characters out of a cell and shortens a long one", () => {
    const table = parseTable(`note,cases\n${"x".repeat(90)},3\nb\u0007c,4\n`)!;
    expect(table.columns[0].values[0]).toHaveLength(40);
    expect(table.columns[0].values[1]).toBe("b c");
  });

  it("reads plain numbers, thousands separators and a decimal comma, and nothing else", () => {
    expect(numberOf(" 42 ")).toBe("42");
    expect(numberOf("-3.5")).toBe("-3.5");
    expect(numberOf("12 345")).toBe("12345");
    expect(numberOf("1,234,567")).toBe("1234567");
    expect(numberOf("7,25")).toBe("7.25");
    for (const other of ["", "NA", "2014-06-08", "12 cases", "1e5", "3/4", "<5"]) expect(numberOf(other)).toBeNull();
  });

  it("takes at most the counts a fit takes", () => {
    expect(MAX_ROWS).toBe(CALIBRATION_POINTS[1]);
  });
});

describe("the lines a table adds to a message", () => {
  it("writes every column of numbers in full and a column of dates by its first and last value", () => {
    const block = countsBlock(parseTable(CSV)!, { name: "liberia.csv", source: "file" });
    expect(block).toEqual({
      ok: true,
      rows: 3,
      text: 'Counts from the file "liberia.csv" (3 rows):\nweek: 2014-06-08 to 2014-06-22\ncases: 12, 15, 21\ndeaths: 3, 4, ?\n("?" is an empty cell.)',
    });
  });

  it("says when the counts were read from a picture, writes numbers plainly and never turns an empty cell into 0", () => {
    const table = parseTable('week,cases\n1,"1,234"\n2,NA\n3,7\n')!;
    const block = countsBlock(table, { name: 'table "one".png', source: "picture" });
    expect(block.ok && block.text).toBe("Counts read from the picture \"table 'one'.png\" (3 rows):\nweek: 1, 2, 3\ncases: 1234, ?, 7\n(\"?\" is an empty cell.)");
  });

  it("gives a column that says one thing once, and leaves out an empty column", () => {
    const block = countsBlock(parseTable("country,note,cases\nLiberia,,4\nLiberia,,9\n")!, { name: "a.csv", source: "file" });
    expect(block.ok && block.text).toBe('Counts from the file "a.csv" (2 rows):\ncountry: Liberia\ncases: 4, 9');
  });

  it("refuses a table without numbers, and one with more rows than a fit takes", () => {
    expect(countsBlock(parseTable("a,b\nx,y\nz,w\n")!, { name: "words.csv", source: "file" })).toEqual({ ok: false, message: "No column of numbers was found in words.csv." });
    const long = parseTable(`cases\n${"3\n".repeat(MAX_ROWS + 1)}`)!;
    const refused = countsBlock(long, { name: "daily.csv", source: "file" });
    expect(refused.ok).toBe(false);
    expect(!refused.ok && refused.message).toContain(`daily.csv has ${MAX_ROWS + 1} rows. A fit takes at most ${MAX_ROWS} counts`);
    expect(countsBlock(parseTable(`cases\n${"3\n".repeat(MAX_ROWS)}`)!, { name: "daily.csv", source: "file" }).ok).toBe(true);
  });

  it("goes under what is typed, or alone in an empty box, and says when the message would be too long", () => {
    expect(withCounts("", "Counts…", 100)).toEqual({ ok: true, text: "Counts…" });
    expect(withCounts("Ebola in Liberia, fit to these  \n", "Counts…", 100)).toEqual({ ok: true, text: "Ebola in Liberia, fit to these\n\nCounts…" });
    const over = withCounts("x".repeat(95), "Counts…", 100);
    expect(over).toEqual({ ok: false, message: "These counts make the message 104 characters long, and a message holds 100. Shorten the table or what is typed, and attach it again." });
  });
});

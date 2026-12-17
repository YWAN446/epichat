import { Fragment, createElement, type ReactNode } from "react";
import { MARK_CLOSE, MARK_OPEN } from "@/lib/i18n/marks";

const mark = (index: number) => `${MARK_OPEN}${index}${MARK_CLOSE}`;
const MARKS = new RegExp(`${MARK_OPEN}(\\d+)${MARK_CLOSE}`);

/**
 * A catalogue entry with elements in it, such as a link or an address in bold. The entry is a function of strings, so
 * each language writes its whole sentence in its own word order; it is called here with marks, and each mark's place
 * gets its element. For the server and the browser alike. One part per value of the entry, checked when compiling.
 */
export function placed<A extends string[]>(entry: (...values: A) => string, ...parts: { [K in keyof A]: ReactNode }): ReactNode {
  const pieces = entry(...(parts.map((_, index) => mark(index)) as A)).split(MARKS);
  // split keeps each mark's number at the odd places, the words around the marks at the even ones
  const children = pieces.map((piece, index) => (index % 2 === 1 ? parts[Number(piece)] : piece)).filter((child) => child !== "");
  return createElement(Fragment, null, ...children);
}

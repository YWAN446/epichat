import { Fragment, createElement, type ReactNode } from "react";

// Characters of Unicode's private-use area, which no text of the catalogue contains.
const mark = (index: number) => `\uE000${index}\uE001`;
const MARKS = /\uE000(\d+)\uE001/;

/**
 * A catalogue entry with elements in it, such as a link or an address in bold. The entry is a function of strings, so
 * each language writes its whole sentence in its own word order; it is called here with marks, and each mark's place
 * gets its element. For the server and the browser alike.
 */
export function placed(entry: (...values: string[]) => string, ...parts: ReactNode[]): ReactNode {
  const pieces = entry(...parts.map((_, index) => mark(index))).split(MARKS);
  // split keeps each mark's number at the odd places, the words around the marks at the even ones
  const children = pieces.map((piece, index) => (index % 2 === 1 ? parts[Number(piece)] : piece)).filter((child) => child !== "");
  return createElement(Fragment, null, ...children);
}

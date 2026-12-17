import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

/** An element of the page as a test reads it: its type, its key, its props, and its children read the same way. */
export type Shape = { type: unknown; key: string | null; props: Record<string, unknown>; children: Read };
/** What a component returns, read: an element, a text, nothing, or a list of these. */
export type Read = Shape | string | number | boolean | null | undefined | Read[];

/**
 * `node` read down to the page's own elements (div, button), each function component called in place: its hooks run in the
 * render of the component that reads it, so the contexts above are its own. What a static render does not show, an element's
 * key and its handlers, can then be read.
 */
function read(node: ReactNode): Read {
  if (Array.isArray(node)) return node.map(read);
  if (!isValidElement(node)) return node as Read;
  const { type, key, props } = node as ReactElement<Record<string, unknown>>;
  if (typeof type === "function") return read((type as (props: unknown) => ReactNode)(props));
  return { type, key, props, children: read(props.children as ReactNode) };
}

/** `node` read inside `wrap` (a provider of texts, say), as the page would build it. */
export function treeOf(node: ReactNode, wrap: (child: ReactNode) => ReactNode = (child) => child): Read {
  let tree: Read = null;
  function Reader() {
    tree = read(node);
    return null;
  }
  renderToStaticMarkup(wrap(createElement(Reader)));
  return tree;
}

/** Every element of the tree that `pick` picks, in order. */
export function elementsOf(tree: Read, pick: (shape: Shape) => boolean): Shape[] {
  if (Array.isArray(tree)) return tree.flatMap((item) => elementsOf(item, pick));
  if (tree === null || typeof tree !== "object") return [];
  return [...(pick(tree) ? [tree] : []), ...elementsOf(tree.children, pick)];
}

/** The keys given twice among the elements of one list, as React would warn of them: a static render does not. */
export function duplicateKeys(tree: Read): string[] {
  if (tree === null || typeof tree !== "object") return [];
  if (!Array.isArray(tree)) return duplicateKeys(tree.children);
  const keys = tree.flatMap((item) => (item !== null && typeof item === "object" && !Array.isArray(item) && item.key !== null ? [item.key] : []));
  const twice = keys.filter((key, index) => keys.indexOf(key) !== index);
  return [...new Set(twice), ...tree.flatMap(duplicateKeys)];
}

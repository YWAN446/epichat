/**
 * A file or a picture of counts, attached in the message box (the owner, 2026-12-14). A CSV or text file is read here, in the
 * browser, and never leaves it except as the text of the message the person sends. A picture is made smaller, sent to
 * /api/counts/read for the model to transcribe, and comes back as a table; it is not stored.
 */
import { MAX_TABLE_CHARS, countsBlock, countsProblem, readTable, tableProblem, type Table } from "@/lib/counts/table";
import type { Catalogue } from "@/lib/i18n/catalogue/en";
import { ownProblem, type Problem } from "@/lib/client/problem";

/** What the file picker offers. */
export const ACCEPT = ".csv,.tsv,.tab,.txt,text/csv,text/plain,text/tab-separated-values,image/png,image/jpeg,image/webp,image/gif";

const TABLE_EXTENSIONS = /\.(csv|tsv|tab|txt)$/i;
const TABLE_TYPES = ["text/csv", "text/plain", "text/tab-separated-values"];
const PICTURE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
/** A table is read at its printed size; a longer side than this is scaled down before it is sent. */
const MAX_PICTURE_SIDE = 2400;
/** Scaled down, a long and narrow picture (a screenshot of hundreds of rows) is too small to read: it is refused instead. */
const MIN_SHORT_SIDE = 320;
const MAX_PICTURE_BYTES = 12_000_000;

export type AttachKind = "table" | "picture";

export function kindOf(file: { name: string; type: string }): AttachKind | null {
  if (PICTURE_TYPES.includes(file.type)) return "picture";
  if (TABLE_TYPES.includes(file.type) || TABLE_EXTENSIONS.test(file.name)) return "table";
  return null;
}

/** Why nothing was added: EpiChat's own sentence, or the reading route's, each in the page's language. */
export type AttachFailure = { ok: false; problem: Problem };
export type PictureRead = { ok: true; table: Table } | AttachFailure;
export type Attached = { ok: true; kind: AttachKind; text: string; rows: number } | AttachFailure;

const own = (text: string): AttachFailure => ({ ok: false, problem: ownProblem(text) });

/** The size a picture is sent at, or null when it would be too small to read once its long side fits. */
export function sentSize(width: number, height: number): { width: number; height: number } | null {
  const scale = Math.min(1, MAX_PICTURE_SIDE / Math.max(width, height));
  if (scale < 1 && Math.min(width, height) * scale < MIN_SHORT_SIDE) return null;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** The picture as a JPEG no larger than the model reads well, in base64. */
async function shrink(file: File): Promise<{ mediaType: string; data: string } | null> {
  const bitmap = await createImageBitmap(file);
  const size = sentSize(bitmap.width, bitmap.height);
  if (!size) {
    bitmap.close();
    return null;
  }
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no canvas");
  // a screenshot with a transparent background would turn black as a JPEG
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return { mediaType: "image/jpeg", data: canvas.toDataURL("image/jpeg", 0.9).split(",")[1] ?? "" };
}

/** The browser's way: shrink the picture and ask the app's route to read it. */
export async function readPicture(t: Catalogue, file: File): Promise<PictureRead> {
  let body: { mediaType: string; data: string } | null;
  try {
    body = await shrink(file);
  } catch {
    return own(t.chat.attach.pictureUnopened);
  }
  if (!body) return own(t.chat.attach.pictureTooNarrow);
  try {
    const response = await fetch("/api/counts/read", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const answer = (await response.json().catch(() => null)) as { table?: Table; message?: string } | null;
    if (response.ok && answer?.table) return { ok: true, table: answer.table };
    if (response.status === 401) return own(t.chat.attach.signedOut);
    // the route answers in the person's language, which is the page's
    return answer?.message ? { ok: false, problem: ownProblem(answer.message) } : own(t.chat.attach.pictureFailed);
  } catch {
    return own(t.chat.attach.pictureFailed);
  }
}

/** The lines a file or a picture adds to the message, or why it adds none. */
export async function attachCounts(t: Catalogue, file: File, deps: { readPicture: (t: Catalogue, file: File) => Promise<PictureRead> } = { readPicture }): Promise<Attached> {
  const kind = kindOf(file);
  if (kind === null) return own(t.chat.attach.unsupported);
  if (kind === "table") {
    if (file.size > MAX_TABLE_CHARS) return own(tableProblem(t, { ok: false, reason: "too_long" }, file.name));
    let text: string;
    try {
      text = await file.text();
    } catch {
      return own(t.chat.attach.fileUnopened(file.name));
    }
    const parsed = readTable(text);
    if (!parsed.ok) return own(tableProblem(t, parsed, file.name));
    const from = { name: file.name, source: "file" as const };
    const block = countsBlock(t, parsed.table, from);
    return block.ok ? { ok: true, kind, text: block.text, rows: block.rows } : own(countsProblem(t, block, from));
  }
  if (file.size > MAX_PICTURE_BYTES) return own(t.chat.attach.pictureTooLarge(file.name));
  const read = await deps.readPicture(t, file);
  if (!read.ok) return read;
  const from = { name: file.name, source: "picture" as const };
  const block = countsBlock(t, read.table, from);
  return block.ok ? { ok: true, kind, text: block.text, rows: block.rows } : own(countsProblem(t, block, from));
}

/** What the message box says under itself once counts are in it. */
export function attachedNote(t: Catalogue, attached: { kind: AttachKind; rows: number }, name: string): string {
  if (attached.kind === "table") return t.chat.attach.addedFromFile(attached.rows, name);
  return name ? t.chat.attach.readFromPicture(attached.rows, name) : t.chat.attach.readFromUnnamedPicture(attached.rows);
}

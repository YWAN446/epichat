/**
 * A file or a picture of counts, attached in the message box (the owner, 2026-12-14). A CSV or text file is read here, in the
 * browser, and never leaves it except as the text of the message the person sends. A picture is made smaller, sent to
 * /api/counts/read for the model to transcribe, and comes back as a table; it is not stored.
 */
import { MAX_TABLE_CHARS, countsBlock, readTable, tableProblem, type Table } from "@/lib/counts/table";

/** What the file picker offers. */
export const ACCEPT = ".csv,.tsv,.tab,.txt,text/csv,text/plain,text/tab-separated-values,image/png,image/jpeg,image/webp,image/gif";
export const ATTACH_LABEL = "Attach counts: a CSV or text file, or a picture of a table";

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

export type PictureRead = { ok: true; table: Table } | { ok: false; message: string };
export type Attached = { ok: true; kind: AttachKind; text: string; rows: number } | { ok: false; message: string };

const UNSUPPORTED = "EpiChat reads counts from a CSV or text file, or from a picture of a table (PNG or JPEG). Save a spreadsheet as CSV first.";
const PICTURE_FAILED = "The picture could not be read just now. Try again in a moment, or type or paste the counts.";
const TOO_NARROW = "The picture is too long and narrow to read at once. Cut it into parts of about 50 rows and attach them one at a time.";
const SIGNED_OUT = "Your sign-in has ended. Reload the page and sign in again.";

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
export async function readPicture(file: File): Promise<PictureRead> {
  let body: { mediaType: string; data: string } | null;
  try {
    body = await shrink(file);
  } catch {
    return { ok: false, message: "The picture could not be opened. Try a PNG or JPEG file." };
  }
  if (!body) return { ok: false, message: TOO_NARROW };
  try {
    const response = await fetch("/api/counts/read", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const answer = (await response.json().catch(() => null)) as { table?: Table; message?: string } | null;
    if (response.ok && answer?.table) return { ok: true, table: answer.table };
    if (response.status === 401) return { ok: false, message: SIGNED_OUT };
    return { ok: false, message: answer?.message ?? PICTURE_FAILED };
  } catch {
    return { ok: false, message: PICTURE_FAILED };
  }
}

/** The lines a file or a picture adds to the message, or why it adds none. */
export async function attachCounts(file: File, deps: { readPicture: (file: File) => Promise<PictureRead> } = { readPicture }): Promise<Attached> {
  const kind = kindOf(file);
  if (kind === null) return { ok: false, message: UNSUPPORTED };
  if (kind === "table") {
    if (file.size > MAX_TABLE_CHARS) return { ok: false, message: tableProblem({ ok: false, reason: "too_long" }, file.name) };
    let text: string;
    try {
      text = await file.text();
    } catch {
      return { ok: false, message: `${file.name} could not be opened. Choose the file again.` };
    }
    const parsed = readTable(text);
    if (!parsed.ok) return { ok: false, message: tableProblem(parsed, file.name) };
    const block = countsBlock(parsed.table, { name: file.name, source: "file" });
    return block.ok ? { ok: true, kind, text: block.text, rows: block.rows } : block;
  }
  if (file.size > MAX_PICTURE_BYTES) return { ok: false, message: `${file.name} is too large. Use a picture under 12 MB.` };
  const read = await deps.readPicture(file);
  if (!read.ok) return read;
  const block = countsBlock(read.table, { name: file.name || "picture", source: "picture" });
  return block.ok ? { ok: true, kind, text: block.text, rows: block.rows } : block;
}

/** What the message box says under itself once counts are in it. */
export function attachedNote(attached: { kind: AttachKind; rows: number }, name: string): string {
  const rows = `${attached.rows} ${attached.rows === 1 ? "row" : "rows"}`;
  return attached.kind === "picture"
    ? `Read ${rows} from ${name || "the picture"}. A reading can be wrong: check every number against the picture before you send.`
    : `Added ${rows} from ${name}. Say what they are (cases or deaths, where, by day or by week) and send.`;
}

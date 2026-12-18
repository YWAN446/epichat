/**
 * A downloaded report's file name, for a title in any script: `full` keeps the title's own letters, `ascii` is
 * what every browser and system can take. A title in ASCII gives both the same, as before this stage.
 */
export type FileName = { ascii: string; full: string };

/** The longest name a title gives, in characters (code points), before "-vN". */
const LONGEST = 60;

/** "sarampión-en-kenia": letters, marks and digits of any script, lower-cased, other runs to "-", at most 60 characters; "report" when nothing is left. */
function fullSlug(title: string): string {
  const words = title.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "");
  return Array.from(words).slice(0, LONGEST).join("") || "report";
}

/**
 * "measles-in-kenya-sir-model": the full name in a-z, 0-9 and "-", accents removed; a word with no letter or digit
 * left drops out with its dash, and "report" stands when nothing is left. A title in ASCII keeps the rule's result of
 * before this stage, the dash a cut can leave at the end included.
 */
export function slugOf(title: string): string {
  const words = fullSlug(title).split("-").map((word) => [word, word.normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]/g, "")]);
  return words.filter(([word, kept]) => kept || !word).map(([, kept]) => kept).join("-") || "report";
}

/** The two names of version `version` of a report titled `title`, without the extension. */
export function fileName(title: string, version: number): FileName {
  return { ascii: `${slugOf(title)}-v${version}`, full: `${fullSlug(title)}-v${version}` };
}

/** RFC 5987's value: UTF-8, every byte outside its attr-chars percent-encoded (encodeURIComponent leaves ' ( ) * as they are). */
function extValue(text: string): string {
  return `UTF-8''${encodeURIComponent(text).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`;
}

/** The Content-Disposition of a download: the ASCII name, and the full one as filename* when it differs. */
export function attachment(name: FileName, ext: string): string {
  const plain = `attachment; filename="${name.ascii}.${ext}"`;
  return name.full === name.ascii ? plain : `${plain}; filename*=${extValue(`${name.full}.${ext}`)}`;
}

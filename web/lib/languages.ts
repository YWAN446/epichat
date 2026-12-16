/**
 * The languages the questionnaire's preferred-language question suggests (the owner's list for the week of 2026-12-14): widely
 * spoken ones, by ISO 639-1 code, with the name in English and in the language itself. A language that is not here is kept as
 * the person typed it. `also` holds other names people use for a language (Bangla, Farsi, Tagalog), so that one language is
 * counted once. The answer is collected only: EpiChat's pages are in English, and the assistant is not given it.
 */
export const LANGUAGES: { code: string; name: string; native: string; also?: string[] }[] = [
  { code: "am", name: "Amharic", native: "አማርኛ" },
  { code: "ar", name: "Arabic", native: "العربية" },
  { code: "bn", name: "Bengali", native: "বাংলা", also: ["Bangla"] },
  { code: "my", name: "Burmese", native: "မြန်မာ", also: ["Myanmar"] },
  { code: "zh", name: "Chinese", native: "中文", also: ["Mandarin", "Mandarin Chinese", "汉语", "漢語", "普通话", "简体中文", "繁體中文"] },
  { code: "cs", name: "Czech", native: "Čeština" },
  { code: "nl", name: "Dutch", native: "Nederlands", also: ["Flemish"] },
  { code: "en", name: "English", native: "English" },
  { code: "tl", name: "Filipino", native: "Filipino", also: ["Tagalog", "Pilipino"] },
  { code: "fr", name: "French", native: "Français" },
  { code: "de", name: "German", native: "Deutsch" },
  { code: "el", name: "Greek", native: "Ελληνικά" },
  { code: "gu", name: "Gujarati", native: "ગુજરાતી" },
  { code: "ht", name: "Haitian Creole", native: "Kreyòl ayisyen", also: ["Kreyòl", "Creole", "Haitian"] },
  { code: "ha", name: "Hausa", native: "Hausa" },
  { code: "he", name: "Hebrew", native: "עברית" },
  { code: "hi", name: "Hindi", native: "हिन्दी", also: ["हिंदी"] },
  { code: "hu", name: "Hungarian", native: "Magyar" },
  { code: "ig", name: "Igbo", native: "Igbo" },
  { code: "id", name: "Indonesian", native: "Bahasa Indonesia" },
  { code: "it", name: "Italian", native: "Italiano" },
  { code: "ja", name: "Japanese", native: "日本語" },
  { code: "jv", name: "Javanese", native: "Basa Jawa" },
  { code: "kn", name: "Kannada", native: "ಕನ್ನಡ" },
  { code: "km", name: "Khmer", native: "ខ្មែរ", also: ["Cambodian"] },
  { code: "rw", name: "Kinyarwanda", native: "Ikinyarwanda" },
  { code: "ko", name: "Korean", native: "한국어" },
  { code: "lo", name: "Lao", native: "ລາວ", also: ["Laotian"] },
  { code: "ms", name: "Malay", native: "Bahasa Melayu", also: ["Melayu", "Bahasa Malaysia"] },
  { code: "ml", name: "Malayalam", native: "മലയാളം" },
  { code: "mr", name: "Marathi", native: "मराठी" },
  { code: "ne", name: "Nepali", native: "नेपाली" },
  { code: "om", name: "Oromo", native: "Afaan Oromoo", also: ["Oromiffa"] },
  { code: "ps", name: "Pashto", native: "پښتو", also: ["Pushto"] },
  { code: "fa", name: "Persian", native: "فارسی", also: ["Farsi"] },
  { code: "pl", name: "Polish", native: "Polski" },
  { code: "pt", name: "Portuguese", native: "Português" },
  { code: "pa", name: "Punjabi", native: "ਪੰਜਾਬੀ", also: ["Panjabi"] },
  { code: "ro", name: "Romanian", native: "Română" },
  { code: "ru", name: "Russian", native: "Русский" },
  { code: "si", name: "Sinhala", native: "සිංහල", also: ["Sinhalese"] },
  { code: "so", name: "Somali", native: "Soomaali" },
  { code: "es", name: "Spanish", native: "Español", also: ["Castellano", "Castilian"] },
  { code: "sw", name: "Swahili", native: "Kiswahili" },
  { code: "sv", name: "Swedish", native: "Svenska" },
  { code: "ta", name: "Tamil", native: "தமிழ்" },
  { code: "te", name: "Telugu", native: "తెలుగు" },
  { code: "th", name: "Thai", native: "ไทย" },
  { code: "ti", name: "Tigrinya", native: "ትግርኛ" },
  { code: "tr", name: "Turkish", native: "Türkçe" },
  { code: "uk", name: "Ukrainian", native: "Українська" },
  { code: "ur", name: "Urdu", native: "اردو" },
  { code: "uz", name: "Uzbek", native: "Oʻzbekcha", also: ["O'zbekcha", "Ozbek"] },
  { code: "vi", name: "Vietnamese", native: "Tiếng Việt" },
  { code: "xh", name: "Xhosa", native: "isiXhosa" },
  { code: "yo", name: "Yoruba", native: "Yorùbá" },
  { code: "zu", name: "Zulu", native: "isiZulu" },
];

/** The longest preferred language of a profile (the column's check in migration 0013). */
export const LANGUAGE_MAX = 40;

/** Capitals and accents do not matter ("espanol" is Español); the same on every server, whatever its locale. */
const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, " ").trim().toLowerCase();

const BY_NAME = new Map<string, string>();
for (const language of LANGUAGES) for (const name of [language.name, language.native, ...(language.also ?? [])]) if (!BY_NAME.has(fold(name))) BY_NAME.set(fold(name), language.code);
const CODES = new Set(LANGUAGES.map((language) => language.code));

/**
 * The list's code for a typed name: in English, in the language itself, or another name it goes by. A code counts only
 * exactly as stored (two small letters), which is what a saved answer sends back: "Ha" and "So" are languages of their own.
 */
export function languageCodeFor(text: string): string | null {
  const typed = text.trim();
  if (typed.length === 0) return null;
  if (CODES.has(typed)) return typed;
  return BY_NAME.get(fold(typed)) ?? null;
}

/** A suggestion's second line: the name in English and in the language itself, since some browsers show and search this line alone. */
export function languageOption(language: { name: string; native: string }): string {
  return language.native === language.name ? language.name : `${language.name} (${language.native})`;
}

/** What is kept for an answer: the list's code when the text names one of its languages, else the text as typed. */
export function languageCodeOrText(text: string): string {
  return languageCodeFor(text) ?? text.trim();
}

/** The name to show for a stored answer: the list's English name for a code, else the text as typed; "" for none. */
export function languageLabel(value: string | null): string {
  if (!value) return "";
  return LANGUAGES.find((language) => language.code === value)?.name ?? value;
}

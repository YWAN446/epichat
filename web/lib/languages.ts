/**
 * The languages the questionnaire's preferred-language question suggests (the owner's list for the week of 2026-12-14): widely
 * spoken ones, by ISO 639-1 code, with the name in English and in the language itself. A language that is not here is kept as
 * the person typed it. The answer is collected only: EpiChat's pages are in English, and the assistant is not given it.
 */
export const LANGUAGES: { code: string; name: string; native: string }[] = [
  { code: "am", name: "Amharic", native: "አማርኛ" },
  { code: "ar", name: "Arabic", native: "العربية" },
  { code: "bn", name: "Bengali", native: "বাংলা" },
  { code: "my", name: "Burmese", native: "မြန်မာ" },
  { code: "zh", name: "Chinese", native: "中文" },
  { code: "cs", name: "Czech", native: "Čeština" },
  { code: "nl", name: "Dutch", native: "Nederlands" },
  { code: "en", name: "English", native: "English" },
  { code: "tl", name: "Filipino", native: "Filipino" },
  { code: "fr", name: "French", native: "Français" },
  { code: "de", name: "German", native: "Deutsch" },
  { code: "el", name: "Greek", native: "Ελληνικά" },
  { code: "gu", name: "Gujarati", native: "ગુજરાતી" },
  { code: "ha", name: "Hausa", native: "Hausa" },
  { code: "he", name: "Hebrew", native: "עברית" },
  { code: "hi", name: "Hindi", native: "हिन्दी" },
  { code: "hu", name: "Hungarian", native: "Magyar" },
  { code: "ig", name: "Igbo", native: "Igbo" },
  { code: "id", name: "Indonesian", native: "Bahasa Indonesia" },
  { code: "it", name: "Italian", native: "Italiano" },
  { code: "ja", name: "Japanese", native: "日本語" },
  { code: "km", name: "Khmer", native: "ខ្មែរ" },
  { code: "ko", name: "Korean", native: "한국어" },
  { code: "ms", name: "Malay", native: "Bahasa Melayu" },
  { code: "mr", name: "Marathi", native: "मराठी" },
  { code: "ne", name: "Nepali", native: "नेपाली" },
  { code: "fa", name: "Persian", native: "فارسی" },
  { code: "pl", name: "Polish", native: "Polski" },
  { code: "pt", name: "Portuguese", native: "Português" },
  { code: "pa", name: "Punjabi", native: "ਪੰਜਾਬੀ" },
  { code: "ro", name: "Romanian", native: "Română" },
  { code: "ru", name: "Russian", native: "Русский" },
  { code: "so", name: "Somali", native: "Soomaali" },
  { code: "es", name: "Spanish", native: "Español" },
  { code: "sw", name: "Swahili", native: "Kiswahili" },
  { code: "sv", name: "Swedish", native: "Svenska" },
  { code: "ta", name: "Tamil", native: "தமிழ்" },
  { code: "te", name: "Telugu", native: "తెలుగు" },
  { code: "th", name: "Thai", native: "ไทย" },
  { code: "tr", name: "Turkish", native: "Türkçe" },
  { code: "uk", name: "Ukrainian", native: "Українська" },
  { code: "ur", name: "Urdu", native: "اردو" },
  { code: "vi", name: "Vietnamese", native: "Tiếng Việt" },
  { code: "yo", name: "Yoruba", native: "Yorùbá" },
  { code: "zu", name: "Zulu", native: "isiZulu" },
];

/** The longest preferred language of a profile (the column's check in migration 0013). */
export const LANGUAGE_MAX = 40;

const fold = (text: string) => text.trim().normalize("NFC").toLocaleLowerCase();

/** The list's code for a typed code or name, in English or in the language itself (capitals do not matter), or null. */
export function languageCodeFor(text: string): string | null {
  const wanted = fold(text);
  if (wanted.length === 0) return null;
  return LANGUAGES.find((language) => language.code === wanted || fold(language.name) === wanted || fold(language.native) === wanted)?.code ?? null;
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

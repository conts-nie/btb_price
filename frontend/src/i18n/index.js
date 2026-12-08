import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import enTranslation from "../locales/en/translation.json";
import kmTranslation from "../locales/km/translation.json";

export const LANG_STORAGE_KEY = "btb_language";
export const SUPPORTED_LANGUAGES = ["km", "en"];
export const DEFAULT_LANGUAGE = "km";

export function normalizeLanguage(code) {
  if (!code || typeof code !== "string") return DEFAULT_LANGUAGE;
  const lower = code.toLowerCase();
  if (lower.startsWith("en")) return "en";
  if (lower.startsWith("km")) return "km";
  return DEFAULT_LANGUAGE;
}

function getInitialLanguage() {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved) return normalizeLanguage(saved);
  } catch {
    // Ignore storage access failures in restricted environments.
  }
  return DEFAULT_LANGUAGE;
}

const initialLng = getInitialLanguage();

i18n.use(initReactI18next).init({
  resources: {
    en: { translation: enTranslation },
    km: { translation: kmTranslation },
  },
  lng: initialLng,
  fallbackLng: "en",
  supportedLngs: SUPPORTED_LANGUAGES,
  interpolation: {
    escapeValue: false,
  },
});

if (typeof document !== "undefined") {
  document.documentElement.lang = initialLng;
}

i18n.on("languageChanged", (lng) => {
  const normalized = normalizeLanguage(lng);
  try {
    localStorage.setItem(LANG_STORAGE_KEY, normalized);
  } catch {
    // Ignore storage write errors.
  }
  if (typeof document !== "undefined") {
    document.documentElement.lang = normalized;
  }
});

export default i18n;

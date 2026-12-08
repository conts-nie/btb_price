import { createContext, useCallback, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { normalizeLanguage } from "../i18n";

export const LanguageContext = createContext(null);

export function LanguageProvider({ children }) {
  const { i18n } = useTranslation();
  const lang = normalizeLanguage(i18n.resolvedLanguage || i18n.language);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback(
    (next) => {
      const normalized = normalizeLanguage(next);
      if (normalized !== lang) {
        i18n.changeLanguage(normalized);
      }
    },
    [i18n, lang]
  );

  const pickName = useCallback(
    (obj, enField = "name_en", kmField = "name_km") => {
      if (!obj) return "";
      if (lang === "km" && obj[kmField]) return obj[kmField];
      return obj[enField] || obj[kmField] || "";
    },
    [lang]
  );

  const value = useMemo(
    () => ({ lang, setLang, pickName }),
    [lang, setLang, pickName]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

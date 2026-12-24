import { useEffect, useState } from "react";
import type { CareerLanguage } from "./translations";

export function useCareerLanguage() {
  const [language, setLanguage] = useState<CareerLanguage>(() => {
    try { return localStorage.getItem("internhub-career-language") === "en" ? "en" : "my"; } catch { return "my"; }
  });
  useEffect(() => {
    try { localStorage.setItem("internhub-career-language", language); } catch { /* Selection still works without storage. */ }
  }, [language]);
  return [language, setLanguage] as const;
}

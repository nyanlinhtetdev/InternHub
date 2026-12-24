import type { CareerLanguage } from "./translations";

export function LanguagePicker({ language, onChange }: { language: CareerLanguage; onChange: (value: CareerLanguage) => void }) {
  return <div className="cp-language" role="group" aria-label="Language / ဘာသာစကား">
    <button type="button" lang="my" aria-pressed={language === "my"} onClick={() => onChange("my")}>မြန်မာ</button>
    <button type="button" lang="en" aria-pressed={language === "en"} onClick={() => onChange("en")}>English</button>
  </div>;
}

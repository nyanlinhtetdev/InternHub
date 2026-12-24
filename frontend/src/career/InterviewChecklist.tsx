import { careerCopy, type CareerLanguage } from "./translations";

export default function InterviewChecklist({ language, checked, onChange }: {
  language: CareerLanguage; checked: boolean[]; onChange: (index: number, value: boolean) => void;
}) {
  return <div className="cp-checklist" lang={language}>{careerCopy[language].checklist.map((item, index) =>
    <label key={index}><input type="checkbox" checked={checked[index] ?? false} onChange={event => onChange(index, event.target.checked)} /><span>{item}</span></label>
  )}</div>;
}

import { useId } from "react";
import { ClipboardCheck } from "lucide-react";
import type { Session } from "../account/api";
import { careerCopy, type CareerLanguage } from "./translations";
import { useInterviewDayState } from "./interviewDayState";
import InterviewChecklist from "./InterviewChecklist";
import "./career.css";

export default function InterviewDaySidebar({ session, language = "en" }: { session: Session; language?: CareerLanguage }) {
  const state = useInterviewDayState(session);
  const t = careerCopy[language];
  const id = useId();
  return <section className="cp-interview-day rounded-2xl border border-slate-200 bg-white p-4" aria-labelledby={id + "-title"}>
    <div className="cp-mode-header">
      <h2 id={id + "-title"} className="font-bold"><ClipboardCheck size={19} className="text-cyan-700" aria-hidden="true" />Interview day mode</h2>
      <button type="button" role="switch" aria-label="Interview day mode" aria-checked={state.enabled} aria-controls={id + "-checklist"} className="cp-mode-switch" onClick={() => state.setEnabled(!state.enabled)}><span /></button>
    </div>
    <p className="cp-mode-description text-xs text-slate-500" lang={language}>{state.enabled ? t.modeOn : t.modeOff}</p>
    {state.enabled && <div id={id + "-checklist"} className="cp-sidebar-checklist" lang={language}>
      <h3 className="font-semibold">{t.checklistTitle}</h3>
      <p className="cp-checklist-progress text-xs text-slate-500" role="status">{state.checked.filter(Boolean).length} / {state.checked.length} {t.complete.toLowerCase()}</p>
      <InterviewChecklist language={language} checked={state.checked} onChange={state.setChecked} />
    </div>}
  </section>;
}

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowUpRight, Check, ClipboardCheck, FileText, HelpCircle, MessageCircle, Monitor, Star, X } from "lucide-react";
import type { Session } from "../account/api";
import { DiscoveryHeader } from "../pages/Discovery";
import { careerGuides, type CareerGuide, type GuideCategory } from "./guides";
import { englishGuides } from "./guides.en";
import { careerCopy, type CareerLanguage } from "./translations";
import { LanguagePicker } from "./language";
import { useCareerLanguage } from "./useCareerLanguage";
import { useInterviewDayState } from "./interviewDayState";
import InterviewChecklist from "./InterviewChecklist";
import "./career.css";

const icons = [MessageCircle, FileText, Star, Monitor, HelpCircle, ArrowUpRight];

function GuideLesson({ guide, language, draft, onDraft, onComplete }: {
  guide: CareerGuide; language: CareerLanguage; draft: string; onDraft: (value: string) => void; onComplete: () => void;
}) {
  const t = careerCopy[language];
  const [answer, setAnswer] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const [question, options, correctAnswer, explanation] = guide.quiz;
  const correct = answer === correctAnswer;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (answer !== null) setChecked(true);
  }
  return <>
    <div className="cp-sections" lang={language}>
      {guide.sections.map(([heading, paragraph]) => <section key={heading}><h3>{heading}</h3><p>{paragraph}</p></section>)}
      <aside className="cp-sources">
        <h3>{t.sources}</h3>
        <ul>{guide.sources.map(([title, url]) => <li key={url}><a href={url} target="_blank" rel="noopener noreferrer">{title}<span className="sr-only">{t.newTab}</span></a></li>)}</ul>
        <p>{t.sourceNote}</p>
      </aside>
      <section><h3>{t.example}</h3><div className="cp-example" lang="en">{guide.example}</div></section>
      <section>
        <h3>{t.practice}</h3><p>{guide.prompt}</p>
        <label htmlFor="career-draft">{t.draft}</label>
        <textarea id="career-draft" rows={6} value={draft} onChange={event => onDraft(event.target.value)} placeholder={t.placeholder} />
        <p className="cp-small">{t.draftNote}</p>
        <h4>{t.review}</h4><ul>{guide.review.map(item => <li key={item}>{item}</li>)}</ul>
      </section>
      <form onSubmit={submit} className="cp-quiz">
        <h3>{t.quiz}</h3><p>{t.quizIntro}</p>
        <fieldset><legend>{question}</legend>
          {options.map((option, index) => <label className="cp-option" key={option}>
            <input type="radio" name="career-answer" value={index} required checked={answer === index} onChange={() => { setAnswer(index); setChecked(false); }} />
            <span>{option}</span>
          </label>)}
        </fieldset>
        <button type="submit" className="cp-primary">{t.check}</button>
        <div role="status" aria-live="polite">{checked && <div className={"cp-feedback " + (correct ? "cp-correct" : "cp-retry")}>
          <strong>{correct ? t.correct : t.retry}</strong><p>{explanation}</p>
        </div>}</div>
        {checked && correct && <><p>{t.practiceReminder}</p><button type="button" className="cp-primary" onClick={onComplete}>{t.markComplete}</button></>}
        <p className="cp-small">{t.quizNote}</p>
      </form>
    </div>
  </>;
}

export default function CareerPreparation({ session }: { session: Session }) {
  const [language, setLanguage] = useCareerLanguage();
  const t = careerCopy[language];
  const guides = language === "en" ? englishGuides : careerGuides;
  const categories: { value: GuideCategory | "All"; label: string }[] = [
    { value: "All", label: t.all }, { value: "CV", label: t.cv }, { value: "Interview", label: t.interview }, { value: "Day", label: t.day },
  ];
  const [category, setCategory] = useState<GuideCategory | "All">("All");
  const [selected, setSelected] = useState<CareerGuide | "checklist" | null>(null);
  const [completed, setCompleted] = useState<string[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const interviewDay = useInterviewDayState(session);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!selected) return;
    const dialog = dialogRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog?.showModal();
    titleRef.current?.focus();
    if (dialog) dialog.scrollTop = 0;
    return () => { dialog?.close(); document.body.style.overflow = previousOverflow; openerRef.current?.focus(); };
  }, [selected]);
  function open(value: CareerGuide | "checklist") {
    openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSelected(value);
  }
  const visible = guides.filter(guide => category === "All" || guide.cat === category);
  const lesson = selected && selected !== "checklist" ? guides.find(guide => guide.id === selected.id) ?? null : null;
  return <div className="cp-page">
    <DiscoveryHeader session={session} />
    <main className="cp-main" lang={language}>
      <div className="cp-language-row"><LanguagePicker language={language} onChange={setLanguage} /></div>
      <header className="cp-hero"><p className="cp-eyebrow">{t.eyebrow}</p><h1>{t.title}<br />{t.subtitle}</h1><p>{t.intro}</p></header>
      <div className="cp-filter-row"><div className="cp-filters" role="group" aria-label={language === "en" ? "Filter career guides" : "သင်ခန်းစာအမျိုးအစား ရွေးရန်"}>{categories.map(item => <button type="button" key={item.value} aria-pressed={category === item.value} onClick={() => setCategory(item.value)}>{item.label}</button>)}</div><p className="cp-count" role="status">{visible.length} {t.count}</p></div>
      <div className="cp-grid">{visible.map(guide => {
        const index = guides.indexOf(guide), Icon = icons[index];
        const done = completed.includes(guide.id);
        return <button type="button" key={guide.id} className={"cp-card cp-card-" + index % 3} onClick={() => open(guide)} aria-haspopup="dialog">
          <span className="cp-card-top"><span className="cp-icon"><Icon size={24} aria-hidden="true" /></span><span className={"cp-badge" + (done ? " cp-done" : "")}>{done ? <><Check size={12} aria-hidden="true" /> {t.complete}</> : guide.cat === "Day" ? t.day : guide.cat === "CV" ? t.cv : t.interview}</span></span>
          <h2>{guide.title}</h2><p>{guide.desc}</p><span className="cp-card-foot"><span>{t.practiceQuiz}</span><strong>{t.read} <ArrowUpRight size={14} aria-hidden="true" /></strong></span>
        </button>;
      })}</div>
      <aside className="cp-checklist-banner"><ClipboardCheck size={30} aria-hidden="true" /><div><h2>{t.checklistTitle}</h2><p>{t.checklistIntro}</p></div><button type="button" onClick={() => open("checklist")} aria-haspopup="dialog">{t.openChecklist}</button></aside>
      <p className="cp-small cp-session-note">{t.sessionNote}</p>
    </main>
    <dialog ref={dialogRef} className="cp-dialog" lang={language} aria-labelledby="career-guide-title" onCancel={event => { event.preventDefault(); setSelected(null); }} onClose={() => setSelected(null)}>
      <button type="button" className="cp-close" aria-label={t.close} onClick={() => setSelected(null)}><X size={23} /></button>
      <p className="cp-eyebrow">{lesson ? t.practical : t.before}</p>
      <h2 id="career-guide-title" tabIndex={-1} ref={titleRef}>{lesson ? lesson.title : t.checklistTitle}</h2>
      {lesson && <GuideLesson key={lesson.id} language={language} guide={lesson} draft={drafts[lesson.id] ?? ""} onDraft={value => setDrafts(previous => ({ ...previous, [lesson.id]: value }))} onComplete={() => { setCompleted(previous => previous.includes(lesson.id) ? previous : [...previous, lesson.id]); setSelected(null); }} />}
      {selected === "checklist" && <InterviewChecklist language={language} checked={interviewDay.checked} onChange={interviewDay.setChecked} />}
    </dialog>
  </div>;
}

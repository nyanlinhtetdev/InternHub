import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { request, type Session } from "../account/api";
import { MessageCircle, Send, X } from "lucide-react";
import "./assistant-demo.css";

type AssistantListing = { title: string; description?: string; requirements?: string | null };

const examples: AssistantListing[] = [
  { title: "Frontend Developer Intern", description: "A fictional practice role: help build website pages, fix small interface issues, and test layouts on mobile.", requirements: "Basic HTML, CSS, and JavaScript. Be ready to explain a small project you built." },
  { title: "Marketing Intern", description: "A fictional practice role: draft social posts, research an audience, and help organise a content calendar.", requirements: "Clear writing, communication, and familiarity with social media." },
  { title: "Data Analyst Intern", description: "A fictional practice role: clean spreadsheets, summarise data, and explain findings to a team.", requirements: "Spreadsheets, basic SQL, and attention to detail." },
];
type Message = { role: "user" | "assistant"; text: string; links?: { label: string; to: string }[] };
const welcome: Message = { role: "assistant", text: "Hi! What do you need help with? I can show a role’s details, help you prepare an application, or guide you around InternHub. This is a scripted demo, not live AI. I cannot review your CV, judge your eligibility, or check your application status." };

function answer(question: string, role: AssistantListing | null): Message {
  const text = question.toLowerCase();
  if (/no experience|don't have.*experience|do not have.*experience|beginner|အတွေ့အကြုံ/.test(text)) return { role: "assistant", text: "You can draw on coursework, personal projects, volunteering, or student activities you actually did. Describe your own contribution and what you learned. Be honest about tutorial-based work. Check the listing’s experience requirements; I cannot decide whether you qualify or promise an offer." };
  if (!role && /explain|involve|responsibilit|requirements|skills|ရှင်းပြ/.test(text) && !/cv|resume|profile/.test(text)) return { role: "assistant", text: "No internship is selected. Save an internship first, then choose it from the saved-internship menu above so I know which role you mean. You can still ask for help using InternHub or preparing your CV.", links: [{ label: "Explore internships", to: "/internships" }] };
  if (role && /explain|involve|responsibilit|requirements|skills|ရှင်းပြ/.test(text)) return { role: "assistant", text: `${role.title}\n\nListing description:\n${role.description || "Not specified."}\n\nStated requirements:\n${role.requirements || "Not specified."}\n\nThis demo displays the provided details; it does not generate a new explanation or translate them. Ask the employer about anything missing or unclear.` };
  if (/upload|cv|resume|profile|စီဗီ/.test(text)) return { role: "assistant", text: "Sign in with a job-seeker account and open My account. Use the CV upload control in your profile to select a PDF up to 5 MB, then check that the upload succeeded. You can also update your skills and education there. I cannot see or evaluate your CV.", links: [{ label: "Open my profile", to: "/profile" }] };
  if (/status|track|application progress/.test(text)) return { role: "assistant", text: "Open My applications to see the status of applications submitted through InternHub. This demo cannot read your personal application status. For an opportunity that uses an external application site, follow that employer’s instructions.", links: [{ label: "Open my applications", to: "/applications" }] };
  if (/interview|အင်တာဗျူး/.test(text)) return { role: "assistant", text: `For ${role ? role.title : "an internship interview"}, practise introducing yourself, describing something you personally worked on, and connecting it to the stated requirements. Prepare a few questions about supervision, working hours, and expectations. These are general practice suggestions, not confirmed employer questions.`, links: [{ label: "Open career preparation", to: "/career-preparation" }] };
  if (/prepare|before applying|documents|ပြင်ဆင်/.test(text)) return { role: "assistant", text: `Before applying for ${role ? role.title : "an internship"}:\n\n1. Read the responsibilities and requirements.\n2. Check the deadline and application method in the listing.\n3. Update your profile and check your PDF CV.\n4. Prepare any portfolio or documents specifically requested.\n5. Review your details before submitting.${role ? `\n\nStated requirements:\n${role.requirements || "Not specified. Ask the employer what is required."}` : "\n\nThis is a general checklist. You can choose a saved internship for its specific requirements."}\n\nDo not assume a document is required just because it appears in this general checklist.`, links: [{ label: "Open my profile", to: "/profile" }] };
  if (/use internhub|how.*apply|help.*app|navigate|အသုံးပြု/.test(text)) return { role: "assistant", text: "Sign in, explore internships, and open a listing to read its requirements. Save roles you want to revisit. For an internal application, follow the Apply form; for an external listing, use the original application link. Your profile, applications, and interview guides are available below.", links: [{ label: "Explore internships", to: "/internships" }, { label: "My profile", to: "/profile" }, { label: "My applications", to: "/applications" }] };
  return { role: "assistant", text: "I only have scripted demo replies. Try “Explain this role”, “What should I prepare?”, “I have no experience”, or “Help me use InternHub”. I don’t send messages to an AI service or generate personalised advice." };
}

type SavedRole = AssistantListing & { id: number; companyName?: string | null; available: boolean };
export default function AssistantDemo({ session = null }: { session?: Session | null }) {
  const [open, setOpen] = useState(false);
  const popup = useRef<HTMLDialogElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  function showChat() { popup.current?.showModal(); setOpen(true); }
  function closeChat() { popup.current?.close(); setOpen(false); launcher.current?.focus(); }
  const [sampleIndex, setSampleIndex] = useState(0);
  const token = session?.user.role === "USER" ? session.token : undefined;
  const [saved, setSaved] = useState<{ key: string; items: SavedRole[]; error: string }>({ key: "", items: [], error: "" });
  const [selectedId, setSelectedId] = useState("");
  const [refresh, setRefresh] = useState(0);
  const loadKey = open && token ? `${token}:${refresh}` : "";
  useEffect(() => {
    if (!loadKey || !token) return;
    let live = true;
    request<{ items: SavedRole[] }>("/bookmarks", "GET", undefined, token).then(result => {
      if (live) setSaved({ key: loadKey, items: result.items, error: "" });
    }).catch(() => { if (live) setSaved({ key: loadKey, items: [], error: "Could not load saved internships. Please try again." }); });
    return () => { live = false; };
  }, [loadKey, token]);
  const savedItems = saved.key === loadKey ? saved.items : [];
  const selectedSaved = savedItems.find(item => String(item.id) === selectedId && item.title !== "Unavailable internship");
  const role = selectedId ? selectedSaved || null : (!session ? examples[sampleIndex] : null);
  const [messages, setMessages] = useState<Message[]>([welcome]);
  const [draft, setDraft] = useState("");
  const conversation = useRef<HTMLDivElement>(null);
  useEffect(() => { if (conversation.current) conversation.current.scrollTop = conversation.current.scrollHeight; }, [messages]);
  function send(question: string) {
    const clean = question.trim();
    if (!clean) return;
    setMessages(old => [...old, { role: "user", text: clean }, (() => {
      const reply = answer(clean, role);
      return selectedSaved?.available === false ? { ...reply, text: "This saved internship is closed, expired, or unavailable for applications. Check its latest status before applying.\n\n" + reply.text } : reply;
    })()]);
    setDraft("");
  }
  function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); send(draft); }
  return <>
    <button ref={launcher} type="button" className="assistant-demo-launcher" onClick={showChat} aria-haspopup="dialog" aria-controls="assistant-demo-popup" aria-expanded={open}><MessageCircle size={19} aria-hidden="true" /> Chat with InternHub</button>
    <dialog ref={popup} id="assistant-demo-popup" className="assistant-demo-page assistant-demo-popup" aria-labelledby="assistant-demo-title" onClose={() => { setOpen(false); launcher.current?.focus(); }} onCancel={event => { event.preventDefault(); closeChat(); }} onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); closeChat(); } }}>
    <div className="demo-popup-header"><div><h2 id="assistant-demo-title">Application assistant</h2></div><button type="button" className="demo-popup-close" aria-label="Close chatbot" onClick={closeChat}><X size={20} aria-hidden="true" /></button></div>
    <div className="assistant-demo-main">
    <div className="demo-heading"><div><p>A little help with your next application. Predefined demo replies.</p></div><button type="button" onClick={() => { setMessages([welcome]); setDraft(""); }}>Reset chat</button></div>
    <div className="assistant-demo-layout">
      {session ? <div className="demo-saved-picker">
        <label htmlFor="demo-saved-role">Ask about a saved internship</label>
        {saved.key !== loadKey ? <p role="status">Loading saved internships…</p> : saved.error ? <><p role="alert">{saved.error}</p><button type="button" onClick={() => setRefresh(value => value + 1)}>Try again</button></> : savedItems.length ? <select id="demo-saved-role" value={selectedId} onChange={event => setSelectedId(event.target.value)}><option value="">Choose a saved internship</option>{savedItems.map(item => <option key={item.id} value={item.id} disabled={item.title === "Unavailable internship"}>{item.title}{item.companyName ? ` — ${item.companyName}` : ""}{item.available ? "" : " (unavailable)"}</option>)}</select> : <p>No saved internships yet. Save a role to ask about it here.</p>}
        <Link to="/saved" onClick={closeChat}>Manage saved internships →</Link>
      </div> : <div className="demo-role-context"><label htmlFor="demo-sample-role">Try a fictional sample role</label><select id="demo-sample-role" value={sampleIndex} onChange={event => setSampleIndex(Number(event.target.value))}>{examples.map((example, index) => <option key={example.title} value={index}>{example.title}</option>)}</select></div>}

    <section className="demo-chat" aria-label="Internship assistant demo"><div ref={conversation} className="demo-messages" role="log" aria-label="Conversation" aria-live="polite" aria-relevant="additions">{messages.map((message, i) => <article key={i} className={"demo-message " + message.role}><strong>{message.role === "assistant" ? "InternHub demo assistant" : "You"}</strong><p>{message.text}</p>{message.links && <div className="demo-answer-links">{message.links.map(link => <Link key={link.to} to={link.to} onClick={closeChat}>{link.label} →</Link>)}</div>}</article>)}</div>
      <div className="demo-suggestions" aria-label="Sample questions">{["Explain this role", "What should I prepare?", "I have no experience", "Help me use InternHub"].map(prompt => <button key={prompt} type="button" onClick={() => send(prompt)}>{prompt}</button>)}</div>
      <form onSubmit={submit} className="demo-compose"><label className="sr-only" htmlFor="demo-question">Your question</label><input id="demo-question" value={draft} maxLength={500} onChange={event => setDraft(event.target.value)} placeholder="What do you need help with?" /><button type="submit" disabled={!draft.trim()} aria-label="Send question"><Send size={18} aria-hidden="true" /></button></form>
      <p className="demo-footnote">Scripted prototype. Chat stays here until you reset it or refresh the page.</p>
    </section></div>
  </div></dialog></>;
}

import { useState, type CSSProperties, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { BookOpen, FileText, Search } from "lucide-react";
import InternshipCategories from "./InternshipCategories";
import santaLight from "../assets/christmas/santa-light.png";
import santaDark from "../assets/christmas/santa-dark.png";
import "./landing.css";

const preferenceKey = "internhub-christmax-mode-v2";

export default function LandingExperience({ header }: { header: ReactNode }) {
  const [christmax, setChristmax] = useState(() => {
    try { return localStorage.getItem(preferenceKey) !== "off"; }
    catch { return true; }
  });

  function toggleChristmax() {
    const enabled = !christmax;
    setChristmax(enabled);
    try { localStorage.setItem(preferenceKey, enabled ? "on" : "off"); }
    catch { /* The switch also works when browser storage is unavailable. */ }
  }

  return <div className={"ih-landing" + (christmax ? " ih-landing--christmax" : "")}>
    {header}
    <main>
      <section className="ih-landing-hero" aria-labelledby="landing-title">
        <div className="ih-landing-controls">
          <button type="button" className="ih-christmax-toggle" role="switch" aria-label="Christmax mode" aria-checked={christmax} onClick={toggleChristmax}>
            Christmax <span className="ih-christmax-track" aria-hidden="true"><span /></span>
          </button>
        </div>
        {christmax && <>
          <div className="ih-landing-art" aria-hidden="true">
            <img className="ih-santa-light" src={santaLight} alt="" />
            <img className="ih-santa-dark" src={santaDark} alt="" />
          </div>
          <div className="ih-landing-lights" aria-hidden="true">{Array.from({ length: 30 }, (_, i) => <i key={i} />)}</div>
          <div className="ih-landing-snow" aria-hidden="true">{Array.from({ length: 120 }, (_, i) => <i key={i} style={{
            left: `${(i * 37.31) % 100}%`, width: 3 + i % 6, height: 3 + i % 6,
            "--snow-opacity": .35 + i % 5 * .12, "--drift": `${(i % 2 ? -1 : 1) * (15 + i % 50)}px`,
            animationDuration: `${7 + i % 11}s`, animationDelay: `-${i * .87 % 18}s`,
          } as CSSProperties} />)}</div>
        </>}
        <div className="ih-landing-copy">
          <h1 id="landing-title">Discover your first<br /><span>internship</span> with<br />InternHub</h1>
          <p>Find internship opportunities in Myanmar and take the first step toward your career.</p>
          <div className="ih-landing-actions"><Link className="ih-landing-primary" to="/login">Log in to find internships</Link><Link className="ih-landing-secondary" to="/register">Create account</Link></div>
        </div>
      </section>
      <section className="ih-landing-overview" aria-labelledby="landing-overview-title">
        <span className="ih-landing-eyebrow">A little look inside</span>
        <h2 id="landing-overview-title">Your career journey, all in one place.</h2>
        <p className="ih-landing-overview-intro">From discovering a role to preparing for the interview, InternHub helps you take the next step with confidence.</p>
        <div className="ih-landing-features">
          <article><span className="ih-landing-icon"><Search aria-hidden="true" size={20} /></span><h3>Find &amp; save internships</h3><p>Explore opportunities in Myanmar. Filter by title, location, and work type, then bookmark the roles you want to revisit.</p></article>
          <article><span className="ih-landing-icon"><FileText aria-hidden="true" size={20} /></span><h3>Apply &amp; follow your progress</h3><p>Build your profile, upload your PDF CV, and apply to platform-hosted roles. Keep track of your submitted applications.</p></article>
          <article><span className="ih-landing-icon"><BookOpen aria-hidden="true" size={20} /></span><h3>Prepare for what’s next</h3><p>Explore career preparation guides and an interview checklist to help you get ready for your next opportunity.</p></article>
        </div>
        <p className="ih-landing-fineprint">For employers: company profiles, internship management, and applicant review.<br />External opportunities take you to the original source to apply.</p>
      </section>
      <div className="ih-landing-overview"><InternshipCategories /></div>
    </main>
  </div>;
}

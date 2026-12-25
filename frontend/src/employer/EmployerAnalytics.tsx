import { useEffect, useId, useState } from "react";
import { Link } from "react-router-dom";
import { BriefcaseBusiness, CalendarDays, CircleCheck, Clock3, Download, FileText } from "lucide-react";
import { request } from "../account/api";
import { badges } from "./internship";
import "./employer-analytics.css";

type Counts = { total: number; awaiting: number; selected: number; rejected: number; active: number };
type AnalyticsRow = Omit<Counts, "active"> & { id: number; title: string; location: string | null; workType: string | null; deadline: string | null; displayStatus: keyof typeof badges; active: boolean; canReview: boolean };
export type AnalyticsData = {
  generatedAt: string; start: string; end: string; timeZone: string; days: number; applicationDataAvailable: boolean;
  internships: { id: number; title: string }[]; summary: Counts; rows: AnalyticsRow[]; trend: { date: string; count: number }[];
};
const dateFormat = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Yangon", day: "numeric", month: "short", year: "numeric" });
const shortDate = (date: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short" }).format(new Date(date + "T00:00:00Z"));

function ApplicationChart({ trend, total }: { trend: AnalyticsData["trend"]; total: number }) {
  const titleId = useId();
  const max = Math.max(4, Math.ceil(Math.max(0, ...trend.map(point => point.count)) / 4) * 4);
  const width = 560, height = 230, left = 30, top = 20, plotHeight = 175;
  const step = (width - left - 8) / Math.max(1, trend.length);
  return <svg className="ea-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby={titleId}>
    <title id={titleId}>{total} applications in this period</title>
    <desc>{trend.map(point => `${point.date}: ${point.count}`).join("; ")}</desc>
    {Array.from({ length: 5 }, (_, i) => { const y = top + plotHeight - i * plotHeight / 4; return <g key={i}><line x1={left} y1={y} x2={width} y2={y} /><text x={left - 9} y={y + 3} textAnchor="end">{max * i / 4}</text></g>; })}
    {trend.map((point, index) => { const barHeight = point.count / max * plotHeight; return <g key={point.date}>
      <rect className="ea-bar" x={left + index * step + step * .17} y={top + plotHeight - barHeight} width={step * .65} height={barHeight} rx={3}><title>{shortDate(point.date)}: {point.count} applications</title></rect>
      {(index === 0 || index === trend.length - 1 || index % Math.ceil(trend.length / 5) === 0) && <text x={left + index * step + step / 2} y={height - 12} textAnchor="middle">{shortDate(point.date)}</text>}
    </g>; })}
  </svg>;
}

function exportCsv(data: AnalyticsData) {
  const lines: (string | number)[][] = [["Internship", "Current status", "Applications", "Awaiting review", "Selected", "Rejected", "Deadline (Myanmar time)", "Period start", "Period end"], ...data.rows.map(row => [row.title, row.active ? "Active" : badges[row.displayStatus][0], row.total, row.awaiting, row.selected, row.rejected, row.deadline ? dateFormat.format(new Date(row.deadline)) : "", data.start, data.end])];
  const csv = "\uFEFF" + lines.map(line => line.map(value => {
    let text = String(value);
    // Quoting alone does not stop spreadsheet software from treating text as a formula.
    if (typeof value === "string" && /^[\s]*[=+@-]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  }).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a"); link.href = url; link.download = `internhub-analytics-${data.days}days.csv`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function EmployerAnalytics({ token }: { token: string }) {
  const [days, setDays] = useState("30");
  const [internshipId, setInternshipId] = useState("");
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<{ key: string; token: string; choices: AnalyticsData["internships"]; data?: AnalyticsData; error?: boolean }>({ key: "", token: "", choices: [] });
  const query = `days=${days}` + (internshipId ? `&internshipId=${internshipId}` : "");
  const key = token + ":" + query + ":" + retry;
  useEffect(() => {
    let active = true;
    let revision = 0;
    function refresh() {
      const current = ++revision;
      void request<AnalyticsData>("/employer/analytics?" + query, "GET", undefined, token)
        .then(data => { if (active && current === revision) setState({ key, token, data, choices: data.internships }); })
        .catch(() => {
          if (active && current === revision) setState(previous => ({ key, token, error: true, choices: previous.token === token ? previous.choices : [] }));
        });
    }
    refresh();
    window.addEventListener("focus", refresh);
    return () => { active = false; window.removeEventListener("focus", refresh); };
  }, [key, query, token]);
  const data = state.key === key ? state.data : undefined;
  const failed = state.key === key && state.error;
  const choices = state.token === token ? state.choices : [];
  const summary = data?.summary;
  const metrics = summary ? [
    { label: "Applications received", value: summary.total, sub: "Submitted in the selected period", icon: FileText, tone: "violet" },
    { label: "Awaiting review", value: summary.awaiting, sub: "Current status of these applications", icon: Clock3, tone: "amber" },
    { label: "Selected applications", value: summary.selected, sub: "Selected does not mean hired", icon: CircleCheck, tone: "green" },
    { label: "Active internships", value: summary.active, sub: "Current published listings", icon: BriefcaseBusiness, tone: "blue" },
  ] : [];
  const statuses = summary ? [
    { label: "Awaiting review", count: summary.awaiting, tone: "awaiting" }, { label: "Selected", count: summary.selected, tone: "selected" }, { label: "Rejected", count: summary.rejected, tone: "rejected" },
  ] : [];
  return <div className="employer-analytics">
    <p className="ea-intro">Understand your applications. Know what needs your attention.</p>
    <div className="ea-toolbar">
      <label className="ea-filter"><CalendarDays size={16} aria-hidden="true" /><span className="sr-only">Date range</span><select aria-label="Date range" value={days} onChange={event => setDays(event.target.value)}><option value="30">Last 30 days</option><option value="7">Last 7 days</option></select></label>
      <label className="ea-filter"><BriefcaseBusiness size={16} aria-hidden="true" /><span className="sr-only">Internship</span><select aria-label="Internship" value={internshipId} onChange={event => setInternshipId(event.target.value)}><option value="">All internships</option>{choices.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
      {data && <span className="ea-period">{dateFormat.format(new Date(data.start))} – {dateFormat.format(new Date(data.end))}<br />Myanmar time (UTC+06:30)</span>}
      <button type="button" className="ea-export" disabled={!data || !data.rows.length || !data.applicationDataAvailable} onClick={() => { if (data) exportCsv(data); }}><Download size={15} aria-hidden="true" />Export CSV</button>
    </div>
    {failed ? <section className="ea-panel"><p role="alert">Unable to load analytics.</p><button type="button" className="ea-review" onClick={() => setRetry(value => value + 1)}>Try again</button></section> : !data ? <div className="ea-panel ea-loading" role="status">Loading analytics…</div> : <>
      {!data.applicationDataAvailable && <p className="ea-notice" role="status">Application analytics are available when your company is approved. Your internship inventory is shown below.</p>}
      <dl className="ea-metrics">{metrics.map(({ label, value, sub, icon: Icon, tone }) => <div className="ea-metric" key={label}><div className="ea-metric-head"><dt>{label}</dt><span className={"ea-icon ea-icon-" + tone}><Icon size={17} aria-hidden="true" /></span></div><dd>{data.applicationDataAvailable || label === "Active internships" ? value : "—"}</dd><p>{sub}</p></div>)}</dl>
      <div className="ea-charts">
        <section className="ea-panel"><div className="ea-panel-head"><div><h2>Applications over time</h2><p>Submitted applications by day</p></div><span className="ea-legend"><i />Applications</span></div><ApplicationChart trend={data.trend} total={data.summary.total} />{data.summary.total === 0 && <p className="ea-empty">{data.applicationDataAvailable ? "No applications in this period." : "Application data is unavailable until approval."}</p>}</section>
        <section className="ea-panel"><div className="ea-panel-head"><div><h2>Application status</h2><p>Current status of applications in this period</p></div></div><p className="ea-total">{data.applicationDataAvailable ? data.summary.total : "—"}<span>total applications</span></p><div className="ea-stack" aria-hidden="true">{statuses.map(item => <span key={item.tone} className={"ea-status-" + item.tone} style={{ width: `${data.summary.total ? item.count / data.summary.total * 100 : 0}%` }} />)}</div>{statuses.map(item => <div className="ea-status-row" key={item.tone}><i className={"ea-status-" + item.tone} /><span>{item.label}</span><strong>{data.applicationDataAvailable ? item.count : "—"}</strong><small>{data.summary.total ? Math.round(item.count / data.summary.total * 100) + "%" : "—"}</small></div>)}<p className="ea-status-foot">{data.applicationDataAvailable ? `${data.summary.awaiting} applications are still awaiting a decision.` : "Company approval required."}</p></section>
      </div>
      <section className="ea-panel ea-table-panel"><div className="ea-panel-head"><div><h2>Internship performance</h2><p>Compare applications and open the queue that needs a review.</p></div><span className="ea-chip">{data.rows.length} {data.rows.length === 1 ? "internship" : "internships"}</span></div>
        {data.rows.length > 0 && <p className="ea-scroll-hint">Swipe across the table to see all columns.</p>}
        {data.rows.length === 0 ? <div className="ea-empty"><p>No internships yet. Create a draft to get started.</p><Link className="ea-review" to="/employer/internships/create">Create draft</Link></div> : <div className="ea-table-scroll" role="region" aria-label="Internship performance table" tabIndex={0}><table><thead><tr><th>Internship</th><th>Status now</th><th className="ea-num">Applications</th><th className="ea-num">Awaiting review</th><th className="ea-num">Selected</th><th>Deadline</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{data.rows.map(row => <tr key={row.id}><td><Link to={`/employer/internships/${row.id}`}>{row.title}</Link><small>{[row.location, row.workType === "REMOTE" ? "Remote" : row.workType === "ONSITE" ? "On-site" : null].filter(Boolean).join(" · ") || "Not specified"}</small></td><td><span className={"ea-pill " + (row.active ? "ea-active" : "")}>{row.active ? "Active" : badges[row.displayStatus][0]}</span></td><td className="ea-num">{row.canReview ? row.total : "—"}</td><td className="ea-num ea-awaiting">{row.canReview ? row.awaiting : "—"}</td><td className="ea-num">{row.canReview ? row.selected : "—"}</td><td>{row.deadline ? dateFormat.format(new Date(row.deadline)) : "Not set"}</td><td><Link className="ea-review" to={row.canReview ? `/employer/internships/${row.id}/applicants` : `/employer/internships/${row.id}`}>{row.canReview ? "View applicants →" : "View internship →"}</Link></td></tr>)}</tbody></table></div>}
        <p className="ea-table-note">Application counts follow the selected submission period and their current status. Only applications to approved or closed listings are included. Listing status and deadlines reflect the current snapshot.</p>
      </section>
      <footer className="ea-footer"><span>Updated {dateFormat.format(new Date(data.generatedAt))} · Myanmar time</span><span className="ea-chip">Views & conversion: not tracked yet</span></footer>
    </>}
  </div>;
}

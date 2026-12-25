import { useMatch, useNavigate } from "react-router-dom";
import { useState, type FormEvent } from "react";
import { request } from "../account/api";

export type Company = {
  companyName: string;
  companyAddress: string;
  companyWebsite: string;
  registrationNumber: string | null;
  contactName: string;
  verificationStatus: string;
  createdAt: string;
};

const fields = [
  ["companyName", "Company name"],
  ["companyAddress", "Company address"],
  ["companyWebsite", "Website or social URL"],
  ["registrationNumber", "Registration number (optional)"],
  ["contactName", "Contact name"],
] as const;

type Props = { company: Company; token: string; onSaved: (company: Company) => void };

export default function CompanyEditor({ company, token, onSaved }: Props) {
  const editing = useMatch("/employer/company/edit");
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  async function save(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (busy) return;
    const values = event ? Object.fromEntries(new FormData(event.currentTarget)) : undefined;
    if (values) {
      for (const [key, label] of fields) {
        const value = String(values[key]).trim();
        if (key !== "registrationNumber" && !value) {
          setNotice(label + " is required.");
          return;
        }
        if (key === "companyWebsite" && (!URL.canParse(value) ||
            !["https:", "http:"].includes(new URL(value).protocol))) {
          setNotice("Enter an HTTP or HTTPS website or social URL.");
          return;
        }
        values[key] = value;
      }
    }
    setBusy(true);
    setNotice("");
    try {
      const result = await request<{ profile: Company }>(
        event ? "/employer/profile" : "/employer/profile/resubmit",
        event ? "PUT" : "POST", values, token
      );
      onSaved(result.profile);
      if (event) navigate("/employer/company", { replace: true });
      setNotice(event ? "Company details saved." : "Submitted for review.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-7">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">{editing ? "Edit company details" : "Company details"}</h2>
        {!editing && <button disabled={busy} className="font-semibold text-cyan-700"
          onClick={() => { setNotice(""); navigate("/employer/company/edit"); }}>Edit profile</button>}
      </div>
      {editing ? (
        <form onSubmit={save} className="mt-4 grid gap-5 sm:grid-cols-2">
          {fields.map(([key, label]) => (
            <label key={key} className="block text-sm font-medium">{label}
              <input className="field" name={key} defaultValue={company[key] ?? ""}
                type={key === "companyWebsite" ? "url" : "text"}
                required={key !== "registrationNumber"} disabled={busy} />
            </label>
          ))}
          <div className="flex gap-5 sm:col-span-2">
            <button disabled={busy} className="rounded-xl bg-cyan-700 px-4 py-2 text-white">
              {busy ? "Saving…" : "Save changes"}
            </button>
            <button type="button" disabled={busy} onClick={() => { navigate("/employer/company", { replace: true }); setNotice(""); }}>Cancel</button>
          </div>
        </form>
      ) : (
        <>
          <dl className="mt-4 grid gap-5 text-sm sm:grid-cols-2">
            {fields.map(([key, label]) => (
              <div key={key}>
                <dt className="text-slate-500">{label}</dt>
                <dd className="mt-1 font-medium wrap-anywhere">{company[key] || "—"}</dd>
              </div>
            ))}
            <div><dt className="text-slate-500">Registered</dt>
              <dd>{new Date(company.createdAt).toLocaleDateString()}</dd></div>
          </dl>
          {company.verificationStatus === "REJECTED" &&
            <button className="primary mt-6 disabled:opacity-60" disabled={busy}
              onClick={() => void save()}>Resubmit for review</button>}
        </>
      )}
      <p role="status" className="mt-2 text-sm">{notice}</p>
    </section>
  );
}

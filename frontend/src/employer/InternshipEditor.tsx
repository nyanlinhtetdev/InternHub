import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ApiError, request } from "../account/api";
import { base, secondary, type Detail, type Result } from "./internship";

import { deadlineInput, parseDeadline } from "../deadline";

type Props = {
  token: string;
  initial?: Detail;
  canSubmit: boolean;
  search: string;
  reload: () => void;
};

const fields = [
  ["title", "Title"], ["location", "Location"], ["workType", "Work type"],
  ["deadline", "Deadline (Myanmar time, UTC+06:30)"],
  ["description", "Description"], ["requirements", "Requirements"],
] as const;

export default function InternshipEditor({ token, initial, canSubmit, search, reload }: Props) {
  const navigate = useNavigate();
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const [conflict, setConflict] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || conflict) return;
    const submit = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "submit";
    if (submit && !canSubmit) return;
    const form = new FormData(event.currentTarget);
    const values: Record<string, string | boolean | null> = {};
    const invalid: Record<string, string> = {};
    for (const [key, label] of fields) {
      const value = String(form.get(key) ?? "").trim();
      if (!value && (key === "title" || submit)) invalid[key] = label + " is required.";
      if (key === "deadline" && value) {
        const date = parseDeadline(value);
        if (!Number.isFinite(date.getTime())) invalid.deadline = "Enter a valid deadline.";
        else if (submit && date.getTime() <= Date.now()) invalid.deadline = "Choose a future deadline.";
        else values.deadline = date.toISOString();
      } else if (value || draft) values[key] = value || null;
    }
    setErrors(invalid);
    setNotice("");
    if (Object.keys(invalid).length) return;
    setBusy(true);
    let current = draft;
    try {
      // Keep the created ID even if the second request fails.
      if (!current) {
        current = (await request<Result>(base, "POST", values, token)).internship;
        setDraft(current);
      }
      const path = base + "/" + current.id;
      if (submit) {
        await request<Result>(path + "/submit", "PATCH", { ...values, version: current.version }, token);
      } else if (draft) {
        await request<Result>(path, "PUT", { ...values, version: current.version }, token);
      }
      navigate(path + search, { replace: true, state: { notice: submit ? "Submitted for review." : "Draft saved." } });
    } catch (error) {
      if (error instanceof ApiError) {
        setErrors(error.fields ?? {});
        setConflict(error.status === 409);
      }
      setNotice((!initial && current ? "Draft saved. " : "") +
        (error instanceof Error ? error.message : "Unable to save changes."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} noValidate className="card max-w-3xl">
      <h2 className="text-xl font-bold">{draft ? "Edit draft" : "New internship"}</h2>
      <p className="mt-2 text-sm text-slate-600">Only a title is needed to save a private draft. Complete all fields before review.</p>
      {!canSubmit && <p className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
        Your company needs approval before submission. You can still save drafts.</p>}
      <fieldset disabled={busy} className="mt-6 grid min-w-0 gap-5 sm:grid-cols-2">
        {fields.map(([key, label]) => {
          const large = key === "description" || key === "requirements";
          const props = {
            id: key, name: key, className: "field min-w-0",
            defaultValue: key === "deadline" ? deadlineInput(draft?.deadline) : draft?.[key] ?? "",
            "aria-invalid": !!errors[key], "aria-describedby": errors[key] ? key + "-error" : undefined,
          };
          return (
            <div key={key} className={large ? "sm:col-span-2" : "min-w-0"}>
              <label htmlFor={key} className="text-sm font-semibold">{label}</label>
              {large ? <textarea {...props} rows={5} /> : key === "workType" ? (
                <select {...props}>
                  <option value="">Choose work type</option>
                  <option value="REMOTE">Remote</option>
                  <option value="ONSITE">Onsite</option>
                </select>
              ) : key === "deadline" ? <input {...props} type="datetime-local" step="any" /> : <input {...props} required={key === "title"} />}
              {errors[key] && <p role="alert" className="mt-1 text-sm text-red-700" id={key + "-error"}>{errors[key]}</p>}
            </div>
          );
        })}
      </fieldset>
      {notice && <p role="alert" className="mt-5 text-red-700">{notice}</p>}
      {conflict && draft && <div className="mt-3">
        <p>Reloading replaces your unsaved changes with the latest version.</p>
        <button type="button" className="link mt-2" onClick={() => {
          if (initial) reload();
          else navigate(base + "/" + draft.id + "/edit" + search, { replace: true });
        }}>Reload listing</button>
      </div>}
      <div className="mt-7 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-5">
        <button disabled={busy || conflict} value="draft" className={secondary}>Save as Draft</button>
        <button disabled={busy || conflict || !canSubmit} value="submit" className="primary disabled:opacity-50">Submit for Review</button>
        {!busy && <Link className="link px-2" to={base + (draft ? "/" + draft.id : "") + search}>Cancel</Link>}
      </div>
    </form>
  );
}

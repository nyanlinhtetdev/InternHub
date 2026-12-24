import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertCircle, ArrowLeft, CheckCircle2, Eye, RotateCcw } from "lucide-react";
import { createCuratedInternship, formatAdminApiError, isSafeHttpUrl, type CuratedInternshipInput, type WorkType } from "./api";
import { parseDeadline, formatDeadline, defaultListingExpiry } from "../deadline";

type Props = { token: string };

type FormState = {
  title: string;
  location: string;
  workType: WorkType | "";
  description: string;
  sourceUrl: string;
  deadline: string; // datetime-local
};

type Errors = Partial<Record<keyof FormState, string>> & { form?: string };

const initial: FormState = {
  title: "",
  location: "",
  workType: "",
  description: "",
  sourceUrl: "",
  deadline: "",
};

function isBlank(value: string) {
  return value.trim().length === 0;
}

function validate(values: FormState): { errors: Errors; payload?: CuratedInternshipInput } {
  const errors: Errors = {};
  const required: Array<keyof FormState> = [
    "title",
    "location",
    "description",
    "sourceUrl",
  ];

  for (const field of required) {
    const v = values[field];
    if (typeof v === "string" && isBlank(v)) {
      errors[field] = "This field is required.";
    }
  }

  if (!values.workType) errors.workType = "Select a work type.";
  if (values.workType && values.workType !== "REMOTE" && values.workType !== "ONSITE") {
    errors.workType = "Work type must be REMOTE or ONSITE.";
  }

  if (!errors.sourceUrl && !isSafeHttpUrl(values.sourceUrl.trim())) {
    errors.sourceUrl = "Enter a valid http(s) source URL.";
  }

  let isoDeadline = "";
  if (values.deadline) {
    const d = parseDeadline(values.deadline);
    if (Number.isNaN(d.getTime())) {
      errors.deadline = "Enter a valid deadline.";
    } else if (d.getTime() <= Date.now()) {
      errors.deadline = "Deadline must be in the future.";
    } else {
      isoDeadline = d.toISOString();
    }
  }

  if (Object.keys(errors).length > 0) return { errors };

  return {
    errors: {},
    payload: {
      title: values.title.trim(),
      location: values.location.trim(),
      workType: values.workType as WorkType,
      description: values.description.trim(),
      sourceUrl: values.sourceUrl.trim(),
      ...(isoDeadline && { deadline: isoDeadline }),
    },
  };
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p role="alert" className="mt-1 text-sm text-red-600">{message}</p>;
}

export default function AdminCreateInternship({ token }: Props) {
  const navigate = useNavigate();
  const [values, setValues] = useState<FormState>(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [preview, setPreview] = useState<CuratedInternshipInput | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const previewTitle = useRef<HTMLHeadingElement>(null);

  async function save() {
    if (!preview || submitting.current) return;
    submitting.current = true;
    setSaving(true);
    setErrors({});
    try {
      const response = await createCuratedInternship(token, preview);
      if (response.internship?.status !== "PENDING") throw new Error();
      navigate("/admin/internships", { replace: true, state: { created: response.internship.id } });
    } catch (error) {
      setErrors({ form: formatAdminApiError(error, "Unable to save the listing. Check your connection and try again.") });
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  function setField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setValues((prev) => ({ ...prev, [key]: value }));
    setPreview(null);
    setErrors((prev) => ({ ...prev, [key]: undefined, form: undefined }));
    setNotice(null);
  }

  function onPreview(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    const result = validate(values);
    setErrors(result.errors);
    if (result.payload) {
      setPreview(result.payload);
      previewTitle.current?.focus();
    }
  }

  function onReset() {
    const hasData = Object.values(values).some(value => value.trim() !== "");
    if (hasData && !window.confirm("Reset the form? All entered data will be cleared.")) return;
    setValues(initial);
    setErrors({});
    setPreview(null);
    setNotice("Form cleared.");
  }

  function onCancel() {
    navigate("/admin/internships");
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link to="/admin/internships" className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900">
            <ArrowLeft size={16} /> Back to internships
          </Link>
          <h2 className="mt-2 text-2xl font-bold text-slate-900">New Curated Internship</h2>
          <p className="mt-1 text-sm text-slate-600">Create a manual internship listing from a verified external source.</p>
        </div>
      </div>

      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <div className="flex items-start gap-2">
          <AlertCircle size={16} className="mt-0.5 shrink-0" />
          <div>
            <p className="font-medium">Save for review before publishing.</p>
            <p className="mt-1">Verify the source and application instructions. Listings that charge applicants a fee are prohibited.</p>
          </div>
        </div>
      </div>

      {notice ? <div className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-700">{notice}</div> : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <form onSubmit={onPreview} className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6" noValidate>
          <fieldset disabled={saving} className="min-w-0">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block sm:col-span-2">
              <span className="text-sm font-medium text-slate-700">Internship title *</span>
              <input value={values.title} onChange={(e) => setField("title", e.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100" placeholder="e.g. Software Engineering Intern" />
              <FieldError message={errors.title} />
            </label>

            <label className="block">
              <span className="text-sm font-medium text-slate-700">Location *</span>
              <input value={values.location} onChange={(e) => setField("location", e.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100" placeholder="e.g. Yangon or Remote" />
              <FieldError message={errors.location} />
            </label>

            <label className="block">
              <span className="text-sm font-medium text-slate-700">Work type *</span>
              <select value={values.workType} onChange={(e) => setField("workType", e.target.value as WorkType | "")} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100">
                <option value="">Select work type</option>
                <option value="REMOTE">REMOTE</option>
                <option value="ONSITE">ONSITE</option>
              </select>
              <FieldError message={errors.workType} />
            </label>

            <label className="block sm:col-span-2">
              <span className="text-sm font-medium text-slate-700">Original source URL *</span>
              <input value={values.sourceUrl} onChange={(e) => setField("sourceUrl", e.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100" placeholder="https://..." inputMode="url" />
              <FieldError message={errors.sourceUrl} />
            </label>

            <label className="block sm:col-span-2">
              <span className="text-sm font-medium text-slate-700">Deadline (optional, Myanmar time, UTC+06:30)</span>
              <input type="datetime-local" value={values.deadline} onChange={(e) => setField("deadline", e.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100" />
              <span className="mt-1 block text-xs text-slate-500">Leave blank if the source has no deadline. The listing will expire one month from today at 23:59 Myanmar time.</span>
              <FieldError message={errors.deadline} />
            </label>
            <label className="block sm:col-span-2">
              <span className="text-sm font-medium text-slate-700">Description *</span>
              <textarea value={values.description} onChange={(e) => setField("description", e.target.value)} rows={5} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100" />
              <FieldError message={errors.description} />
            </label>
          </div>

          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={onCancel} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
            <button type="button" onClick={onReset} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              <RotateCcw size={15} /> Reset
            </button>
            <button type="submit" className="inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-700 px-4 py-2 text-sm font-semibold text-white hover:bg-cyan-700">
              <Eye size={15} /> Validate & Preview
            </button>
          </div>
          </fieldset>
        </form>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h3 ref={previewTitle} tabIndex={-1} className="text-lg font-semibold text-slate-900">Preview</h3>
          <p className="mt-1 text-sm text-slate-600">Check the listing and the application destination before saving.</p>

          {!preview ? (
            <div className="mt-6 rounded-xl border border-dashed border-slate-300 p-6 text-sm text-slate-500">
              Complete the form and click <span className="font-medium text-slate-700">Validate & Preview</span>.
            </div>
          ) : (
            <div className="mt-5 space-y-4">
              <div className="rounded-xl bg-slate-50 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Listing details</p>
                <dl className="mt-3 grid gap-3 text-sm">
                  <div><dt className="text-slate-500">Title</dt><dd className="font-medium text-slate-900">{preview.title}</dd></div>
                  <div><dt className="text-slate-500">Location</dt><dd className="font-medium text-slate-900">{preview.location}</dd></div>
                  <div><dt className="text-slate-500">Work type</dt><dd className="font-medium text-slate-900">{preview.workType}</dd></div>
                  <div><dt className="text-slate-500">{preview.deadline ? "Deadline" : "Listing expires (automatic)"}</dt><dd className="font-medium text-slate-900">{formatDeadline(preview.deadline ?? defaultListingExpiry())}</dd></div>
                  <div><dt className="text-slate-500">Source URL</dt><dd className="break-all text-slate-900">{isSafeHttpUrl(preview.sourceUrl) ? <a className="text-cyan-700 underline" href={preview.sourceUrl} target="_blank" rel="noopener noreferrer">{preview.sourceUrl}</a> : preview.sourceUrl}</dd></div>
                  <div><dt className="text-slate-500">Description</dt><dd className="whitespace-pre-wrap text-slate-900">{preview.description}</dd></div>
                </dl>
              </div>

              <FieldError message={errors.form} />

              <div className="flex flex-col gap-2 sm:flex-row">
                <button type="button" disabled={saving} onClick={() => setPreview(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Edit</button>
                <button type="button" disabled={saving} onClick={save} className="inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                  <CheckCircle2 size={15} /> {saving ? "Saving..." : "Save for review"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

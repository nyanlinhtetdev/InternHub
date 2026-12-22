import { useEffect, useId, useRef, useState } from "react";
import { Upload, Trash2, FileText, ImageIcon } from "lucide-react";

type Props = {
  kind: "photo" | "cv";
  file: File | null;
  onChange: (file: File | null) => void;
  disabled?: boolean;
};

function Preview({ file }: { file: File }) {
  const imageRef = useRef<HTMLImageElement>(null);
  const pdfRef = useRef<HTMLIFrameElement>(null);
  const linkRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);

    if (imageRef.current) imageRef.current.src = url;
    if (pdfRef.current) pdfRef.current.src = url;
    if (linkRef.current) linkRef.current.href = url;

    return () => URL.revokeObjectURL(url);
  }, [file]);

  if (file.type === "application/pdf") {
    return (
      <div className="space-y-3">
        <iframe
          ref={pdfRef}
          title="CV preview"
          className="h-72 w-full rounded-xl border border-slate-200"
        />

        <a
          ref={linkRef}
          target="_blank"
          rel="noreferrer"
          className="link text-sm"
        >
          Open PDF in a new tab
        </a>
      </div>
    );
  }

  return (
    <img
      ref={imageRef}
      alt="Profile photo preview"
      className="mx-auto size-32 rounded-full object-cover"
    />
  );
}

export default function AccountFile({
  kind,
  file,
  onChange,
  disabled,
}: Props) {
  const id = useId();
  const [error, setError] = useState("");

  const photo = kind === "photo";
  const limit = photo ? 2 : 5;

  function reject(message: string) {
    onChange(null);
    setError(message);
  }

  function select(next: File) {
    const valid = photo
      ? (
          (next.type === "image/jpeg" &&
            /\.jpe?g$/i.test(next.name)) ||
          (next.type === "image/png" &&
            /\.png$/i.test(next.name))
        )
      : next.type === "application/pdf" &&
        /\.pdf$/i.test(next.name);

    if (!valid) {
      reject(
        photo
          ? "Please choose a JPG or PNG image."
          : "Please choose a PDF file."
      );
      return;
    }

    if (next.size === 0) {
      reject("This file is empty. Please choose another file.");
      return;
    }

    if (next.size > limit * 1024 * 1024) {
      reject(`Please choose a file no larger than ${limit} MB.`);
      return;
    }

    setError("");
    onChange(next);
  }

  return (
    <fieldset
      disabled={disabled}
      className="min-w-0 space-y-4 rounded-2xl border border-slate-200 bg-white p-5 disabled:opacity-60"
    >
      <legend className="px-2 text-sm font-semibold text-slate-900">
        {photo ? "Photo preview" : "Upload CV"}
      </legend>

      <div className="rounded-xl border-2 border-dashed border-slate-200 bg-slate-50 p-5 text-center">
        <div className="mx-auto mb-3 grid size-12 place-items-center rounded-xl bg-cyan-100 text-cyan-700">
          {photo ? (
            <ImageIcon size={24} aria-hidden="true" />
          ) : (
            <FileText size={24} aria-hidden="true" />
          )}
        </div>

        <p className="font-semibold text-slate-800">
          {photo ? "Preview a profile photo" : "Choose your CV"}
        </p>

        <p id={id} className="mt-1 text-sm text-slate-500">
          {photo
            ? "JPG or PNG, up to 2 MB"
            : "PDF, up to 5 MB"}
        </p>

        <label
          className={`mt-4 inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-700 px-5 py-3 text-sm font-semibold text-white transition focus-within:ring-2 focus-within:ring-cyan-400 focus-within:ring-offset-2 ${
            disabled
              ? "cursor-not-allowed"
              : "cursor-pointer hover:bg-cyan-700"
          }`}
        >
          <Upload size={17} aria-hidden="true" />

          {file
            ? "Choose another file"
            : photo
              ? "Choose photo"
              : "Choose PDF"}

          <input
            type="file"
            className="sr-only"
            aria-describedby={id}
            accept={
              photo
                ? "image/jpeg,image/png"
                : "application/pdf,.pdf"
            }
            onChange={(event) => {
              const next = event.currentTarget.files?.[0];
              event.currentTarget.value = "";

              if (next) select(next);
            }}
          />
        </label>
      </div>

      {file && (
        <div className="space-y-4">
          <div
            role="status"
            className="rounded-xl bg-cyan-50 p-4"
          >
            <p className="break-all text-sm font-semibold text-cyan-900">
              {file.name}
            </p>

            <p className="mt-1 text-xs text-cyan-700">
              {(file.size / 1048576).toFixed(2)} MB
            </p>

            <p className="mt-2 text-sm text-cyan-800">
              {photo
                ? "This photo is for preview only."
                : "Select Save changes to upload your CV."}
            </p>
          </div>

          <Preview file={file} />

          <button
            type="button"
            className="inline-flex items-center gap-2 text-sm font-semibold text-red-600 hover:text-red-700"
            onClick={() => {
              setError("");
              onChange(null);
            }}
          >
            <Trash2 size={16} aria-hidden="true" />
            Remove selection
          </button>
        </div>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-xl bg-red-50 p-3 text-sm text-red-700"
        >
          {error}
        </p>
      )}
    </fieldset>
  );
}

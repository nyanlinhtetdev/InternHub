import { useEffect, useRef, useState } from "react";
import { readAuthorizedPdf } from "../account/api";

export default function CvPreview({ token, path, name, title, close, onAccessError }: {
  token: string; path: string; name: string; title: string; close: () => void;
  onAccessError?: (error: unknown) => boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [url, setUrl] = useState("");
  const [error, setError] = useState(false);

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    let live = true;
    let objectUrl = "";
    readAuthorizedPdf(path, token).then(blob => {
      if (!live) return;
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
    }).catch(error => { if (live && !onAccessError?.(error)) setError(true); });
    return () => {
      live = false;
      element.close();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [path, token, onAccessError]);

  return (
    <dialog ref={dialog} onCancel={close} aria-label={title}
      className="m-auto w-[95vw] max-w-5xl rounded-2xl bg-white p-4 shadow-xl backdrop:bg-slate-950/60">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="font-bold wrap-anywhere">{name} &middot; {title}</h3>
        <button className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold hover:bg-slate-50" type="button" onClick={close}>Close preview</button>
      </div>
      {error ? <p role="alert">Unable to preview this CV. Try downloading it instead.</p>
        : url ? <iframe title={title} src={url} className="h-[76vh] w-full rounded-lg" />
        : <p role="status">Loading CV...</p>}
    </dialog>
  );
}

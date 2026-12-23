import { useLayoutEffect, useRef, type ReactNode } from "react";

type Props = {
  label: string;
  description?: string;
  busy?: boolean;
  onDismiss: () => void;
  children: ReactNode;
};

export default function AdminDialog({ label, description, busy, onDismiss, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const trigger = document.activeElement;
    if (dialog.showModal) dialog.showModal();
    else dialog.open = true;
    (dialog.querySelector("textarea") ?? dialog.querySelector("button"))?.focus();
    return () => {
      dialog.close?.();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);

  return (
    <dialog ref={ref} aria-modal="true" aria-label={label} aria-describedby={description}
      className="fixed inset-0 m-auto max-h-[94dvh] w-fit max-w-[94vw] overflow-y-auto rounded-2xl bg-transparent text-slate-900 backdrop:bg-slate-900/40 [&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-offset-2 [&_button:focus-visible]:outline-cyan-700"
      onCancel={event => { event.preventDefault(); if (!busy) onDismiss(); }}
      onKeyDown={event => {
        if (event.key === "Escape") {
          event.preventDefault();
          if (!busy) onDismiss();
        }
        if (event.key !== "Tab") return;
        const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
          "button, textarea, a[href], input, select"
        )).filter(control => !control.hasAttribute("disabled"));
        const first = controls[0], last = controls[controls.length - 1];
        if (!first || (event.shiftKey ? first : last) === document.activeElement) {
          event.preventDefault();
          (event.shiftKey ? last : first)?.focus();
        }
      }}>
      {children}
    </dialog>
  );
}

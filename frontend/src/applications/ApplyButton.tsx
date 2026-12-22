import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import {
  APPLICATION_STATUS_META,
  safeHttpUrl,
  type ApplicationStatus,
} from "./api";

type Props = {
  item: {
    id: number;
    sourceUrl?: string | null;
    status: string;
    available: boolean;
  };
  existingApplication?: { id: number; status: ApplicationStatus } | null;
};

const primaryClass =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed";

const appliedClass =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-5 py-3 text-sm font-semibold text-blue-800 transition hover:bg-blue-100";

export default function ApplyButton({ item, existingApplication }: Props) {
  const externalUrl = safeHttpUrl(item.sourceUrl);

  if (externalUrl) {
    return (
      <a
        className={primaryClass}
        href={externalUrl}
        target="_blank"
        rel="noreferrer"
      >
        Apply at source <ArrowRight size={16} aria-hidden="true" />
      </a>
    );
  }

  if (existingApplication) {
    const label = APPLICATION_STATUS_META[existingApplication.status].label;
    return (
      <Link className={appliedClass} to={`/applications/${existingApplication.id}`}>
        <CheckCircle2 size={16} aria-hidden="true" />
        Applied · {label}
      </Link>
    );
  }

  if (!item.available) {
    return (
      <button type="button" disabled className={primaryClass}>
        {item.status === "CLOSED" ? "Applications closed" : "Applications unavailable"}
      </button>
    );
  }

  return (
    <Link className={primaryClass} to={`/internships/${item.id}/apply`}>
      Apply now <ArrowRight size={16} aria-hidden="true" />
    </Link>
  );
}

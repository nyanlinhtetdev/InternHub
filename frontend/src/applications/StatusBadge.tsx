import { APPLICATION_STATUS_META, type ApplicationStatus } from "./api";

export default function StatusBadge({ status }: { status: ApplicationStatus }) {
  const meta = APPLICATION_STATUS_META[status];
  return (
    <span
      className={
        "inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold " +
        meta.badgeClass
      }
    >
      {meta.label}
    </span>
  );
}

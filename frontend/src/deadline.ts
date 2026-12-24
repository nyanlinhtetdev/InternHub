// Myanmar observes UTC+06:30 year-round. A datetime-local value carries no offset.
const offset = "+06:30";
const offsetMs = (6 * 60 + 30) * 60_000;
const formatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Yangon", day: "numeric", month: "short", year: "numeric",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function formatDeadline(instant?: string) {
  return instant ? formatter.format(new Date(instant)) + " MMT (UTC+06:30)" : "";
}

export function parseDeadline(input: string) {
  return new Date(input + offset);
}

export function deadlineInput(instant?: string | null) {
  if (!instant) return "";
  return new Date(Date.parse(instant) + offsetMs).toISOString().slice(0, -1)
    .replace(/:00\.000$/, "").replace(/\.000$/, "");
}

// Preview only. The server calculates the final expiry on creation.
export function defaultListingExpiry(now = new Date()) {
  const local = new Date(now.getTime() + offsetMs);
  const year = local.getUTCFullYear();
  const month = local.getUTCMonth() + 1;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const day = Math.min(local.getUTCDate(), last);
  return new Date(Date.UTC(year, month, day, 23, 59) - offsetMs).toISOString();
}

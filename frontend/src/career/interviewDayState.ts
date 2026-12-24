import { useCallback, useSyncExternalStore } from "react";
import type { Session } from "../account/api";
import { careerCopy } from "./translations";

type InterviewDayState = { enabled: boolean; checked: boolean[] };
const states = new Map<string, InterviewDayState>();
const listeners = new Set<() => void>();
function subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
function read(key: string): InterviewDayState {
  const cached = states.get(key);
  if (cached) return cached;
  const initial = { enabled: false, checked: careerCopy.en.checklist.map(() => false) };
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (saved && typeof saved === "object" && "enabled" in saved && typeof saved.enabled === "boolean" && "checked" in saved && Array.isArray(saved.checked) && saved.checked.length === initial.checked.length && saved.checked.every(value => typeof value === "boolean")) {
      initial.enabled = saved.enabled;
      initial.checked = saved.checked;
    }
  } catch { /* Use an empty checklist when storage is unavailable or invalid. */ }
  states.set(key, initial);
  return initial;
}

// Per-account state shared by the home sidebar and Career Preparation dialog.
// Only mode and checklist flags are kept, for the lifetime of this browser tab.
export function useInterviewDayState(session: Session) {
  const key = "internhub-interview-day:" + (session.user.id ?? session.user.email);
  const getSnapshot = useCallback(() => read(key), [key]);
  const state = useSyncExternalStore(subscribe, getSnapshot);
  function update(next: InterviewDayState) {
    states.set(key, next);
    try { sessionStorage.setItem(key, JSON.stringify(next)); } catch { /* In-memory state still works. */ }
    listeners.forEach(listener => listener());
  }
  return {
    ...state,
    setEnabled: (enabled: boolean) => update({ ...read(key), enabled }),
    setChecked: (index: number, checked: boolean) => update({ ...read(key), checked: read(key).checked.map((value, i) => i === index ? checked : value) }),
  };
}

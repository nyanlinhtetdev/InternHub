import { useId, useRef, useState } from "react";
import { Plus, X } from "lucide-react";

type Props = {
  defaultValue?: string;
  disabled?: boolean;
};

function normalizeSkills(values: string[]) {
  const unique = new Map<string, string>();

  for (const value of values) {
    const skill = value.trim().replace(/\s+/g, " ");

    if (!skill) continue;

    const key = skill.toLowerCase();

    if (!unique.has(key)) {
      unique.set(key, skill);
    }
  }

  return Array.from(unique.values());
}

export default function SkillsInput({
  defaultValue = "",
  disabled = false,
}: Props) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  const [skills, setSkills] = useState<string[]>(
    () => normalizeSkills(defaultValue.split(","))
  );

  const [value, setValue] = useState("");
  const [message, setMessage] = useState("");

  function addSkills(text: string) {
    const incoming = normalizeSkills(text.split(/[,\n]+/));

    if (!incoming.length) return;

    const updated = normalizeSkills([
      ...skills,
      ...incoming,
    ]);

    if (updated.length === skills.length) {
      setMessage("This skill has already been added.");
    } else {
      setMessage("");
    }

    setSkills(updated);
    setValue("");

    inputRef.current?.focus();
  }

  function removeSkill(skill: string) {
    setSkills((previous) =>
      previous.filter((item) => item !== skill)
    );

    setMessage("");
  }

  const submittedSkills = normalizeSkills([
    ...skills,
    ...value.split(/[,\n]+/),
  ]);

  return (
    <div className="min-w-0 space-y-3">

      <input
        type="hidden"
        name="skills"
        value={submittedSkills.join(", ")}
      />

      <label
        htmlFor={inputId}
        className="sr-only"
      >
        Add a skill
      </label>

      {skills.length > 0 && (
        <ul
          aria-label="Your skills"
          className="flex flex-wrap gap-2"
        >
          {skills.map((skill) => (
            <li
              key={skill.toLowerCase()}
              className="inline-flex max-w-full items-center gap-2 rounded-full border border-blue-100 bg-blue-50 py-1.5 pl-4 pr-2 text-sm font-medium text-blue-700"
            >
              <span className="min-w-0 break-words">
                {skill}
              </span>

              <button
                type="button"
                disabled={disabled}
                aria-label={`Remove ${skill}`}
                onClick={() => removeSkill(skill)}
                className="grid size-7 shrink-0 place-items-center rounded-full transition hover:bg-blue-200 disabled:opacity-50"
              >
                <X size={15} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex min-w-0 items-center gap-3">
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          value={value}
          disabled={disabled}
          autoComplete="off"
          placeholder="Add a skill"
          className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-4 py-3 text-base font-normal text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
          onChange={(event) => {
            setValue(event.target.value);
            setMessage("");
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;

            if (
              event.key === "Enter" ||
              event.key === ","
            ) {
              event.preventDefault();
              addSkills(value);
            }
          }}
          onPaste={(event) => {
            const text = event.clipboardData.getData("text");

            if (/[,\n]/.test(text)) {
              event.preventDefault();

              const input = event.currentTarget;
              const start = input.selectionStart ?? value.length;
              const end = input.selectionEnd ?? start;

              addSkills(
                value.slice(0, start) +
                text +
                value.slice(end)
              );
            }
          }}
        />

        <button
          type="button"
          disabled={disabled || !value.trim()}
          onClick={() => addSkills(value)}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus size={18} aria-hidden="true" />
          Add
        </button>
      </div>

      {message && (
        <p
          role="status"
          className="text-sm text-amber-700"
        >
          {message}
        </p>
      )}

    </div>
  );
}

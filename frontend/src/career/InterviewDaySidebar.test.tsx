import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { expect, test } from "vitest";
import InterviewDaySidebar from "./InterviewDaySidebar";
import CareerPreparation from "./CareerPreparation";
import { careerCopy } from "./translations";

function session(id: number) { return { token: "unused", user: { id, name: "Student", email: `student${id}@example.test`, role: "USER" as const } }; }

test("mode reveals the inline checklist, keeps the switch in place and preserves checks when hidden", async () => {
  localStorage.setItem("internhub-career-language", "en");
  const user = userEvent.setup();
  const { unmount } = render(<InterviewDaySidebar session={session(801)} />);
  const toggle = screen.getByRole("switch", { name: "Interview day mode" });
  expect(toggle).toHaveAttribute("aria-checked", "false");
  expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  await user.click(toggle);
  expect(screen.getByRole("switch")).toBe(toggle);
  expect(screen.getAllByRole("checkbox")).toHaveLength(5);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  await user.click(screen.getByLabelText(careerCopy.en.checklist[0]));
  await user.click(toggle);
  expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  await user.click(toggle);
  expect(screen.getByLabelText(careerCopy.en.checklist[0])).toBeChecked();
  unmount();
  render(<InterviewDaySidebar session={session(801)} />);
  expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  expect(screen.getByLabelText(careerCopy.en.checklist[0])).toBeChecked();
  const saved = JSON.parse(sessionStorage.getItem("internhub-interview-day:801")!);
  expect(saved.enabled).toBe(true);
  expect(saved.checked[0]).toBe(true);
});

test("career dialog and home widget share checks and keep different accounts separate", async () => {
  localStorage.setItem("internhub-career-language", "en");
  const user = userEvent.setup();
  const first = render(<MemoryRouter><CareerPreparation session={session(802)} /></MemoryRouter>);
  await user.click(screen.getByRole("button", { name: careerCopy.en.openChecklist }));
  await user.click(within(screen.getByRole("dialog")).getByLabelText(careerCopy.en.checklist[2]));
  first.unmount();
  // Home remains English even if Career Preparation's saved language is Myanmar.
  localStorage.setItem("internhub-career-language", "my");
  const second = render(<InterviewDaySidebar session={session(802)} />);
  await user.click(screen.getByRole("switch"));
  expect(screen.getByLabelText(careerCopy.en.checklist[2])).toBeChecked();
  expect(screen.queryByRole("group", { name: "Language / ဘာသာစကား" })).not.toBeInTheDocument();
  await user.click(screen.getByLabelText(careerCopy.en.checklist[1]));
  second.unmount();
  const other = render(<InterviewDaySidebar session={session(803)} />);
  expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await user.click(screen.getByRole("switch"));
  for (const item of screen.getAllByRole("checkbox")) expect(item).not.toBeChecked();
  other.unmount();
  render(<MemoryRouter><CareerPreparation session={session(802)} /></MemoryRouter>);
  await user.click(screen.getByRole("button", { name: careerCopy.my.openChecklist }));
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByLabelText(careerCopy.my.checklist[1])).toBeChecked();
  expect(dialog.getByLabelText(careerCopy.my.checklist[2])).toBeChecked();
});

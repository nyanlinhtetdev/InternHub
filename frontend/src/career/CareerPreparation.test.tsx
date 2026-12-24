import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, test } from "vitest";
import CareerPreparation from "./CareerPreparation";
import { englishGuides as careerGuides } from "./guides.en";
import { careerCopy } from "./translations";
import App from "../App";
import { http, HttpResponse } from "msw";
import { apiUrl, server } from "../test/server";

const session = { token: "unused", user: { id: 7, name: "Student", email: "student@example.test", role: "USER" as const } };
beforeEach(() => localStorage.removeItem("internhub-career-language"));
function setup(language = "en") { localStorage.setItem("internhub-career-language", language); render(<MemoryRouter><CareerPreparation session={session} /></MemoryRouter>); return userEvent.setup(); }

test("filters guides and retains a draft after closing, without leaking it into other guides", async () => {
  const user = setup();
  await user.click(screen.getByRole("button", { name: "CV & applications" }));
  expect(screen.getAllByRole("button", { name: /Read guide/ })).toHaveLength(2);
  await user.click(screen.getByRole("button", { name: /Build your first internship CV/ }));
  await user.type(screen.getByLabelText(careerCopy.en.draft), "My own project");
  await user.click(screen.getByRole("button", { name: "Close guide" }));
  await user.click(screen.getByRole("button", { name: /Send a thoughtful follow-up/ }));
  expect(screen.getByLabelText(careerCopy.en.draft)).toHaveValue("");
  await user.click(screen.getByRole("button", { name: "Close guide" }));
  await user.click(screen.getByRole("button", { name: /Build your first internship CV/ }));
  expect(screen.getByLabelText(careerCopy.en.draft)).toHaveValue("My own project");
  fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

test.each(careerGuides)("$title has one quiz, feedback and completion only after a correct checked answer", async guide => {
  const user = setup();
  await user.click(screen.getByRole("button", { name: new RegExp(guide.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) }));
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getAllByRole("radio")).toHaveLength(3);
  expect(dialog.queryByText(/MIN READ/)).not.toBeInTheDocument();
  for (const [title, url] of guide.sources) expect(dialog.getByRole("link", { name: new RegExp(title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) })).toHaveAttribute("href", url);
  const completion = careerCopy.en.markComplete;
  expect(dialog.queryByRole("button", { name: completion })).not.toBeInTheDocument();
  const options = dialog.getAllByRole("radio");
  await user.click(options[(guide.quiz[2] + 1) % options.length]);
  await user.click(dialog.getByRole("button", { name: careerCopy.en.check }));
  expect(dialog.getByText(careerCopy.en.retry)).toBeVisible();
  expect(dialog.getByText(guide.quiz[3])).toBeVisible();
  expect(dialog.queryByRole("button", { name: completion })).not.toBeInTheDocument();
  await user.click(options[guide.quiz[2]]);
  await user.click(dialog.getByRole("button", { name: careerCopy.en.check }));
  expect(dialog.getByRole("button", { name: completion })).toBeVisible();
  // Changing an already checked answer must invalidate completion.
  await user.click(options[(guide.quiz[2] + 1) % options.length]);
  expect(dialog.queryByRole("button", { name: completion })).not.toBeInTheDocument();
  await user.click(options[guide.quiz[2]]);
  await user.click(dialog.getByRole("button", { name: careerCopy.en.check }));
  await user.click(dialog.getByRole("button", { name: completion }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: new RegExp("COMPLETED.*" + guide.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) })).toBeVisible();
});

test("student route opens from shared navigation", async () => {
  localStorage.setItem("internhub-career-language", "en");
  const token = "test." + btoa(JSON.stringify({ userId: 7, sessionId: "career-test" })) + ".sig";
  server.use(http.post(apiUrl + "/auth/restore", () => HttpResponse.json({ success: true, token, user: session.user })));
  window.history.replaceState(null, "", "/career-preparation");
  render(<App />);
  expect(await screen.findByRole("heading", { name: /A confident first interview/ })).toBeVisible();
  expect(screen.getByRole("link", { name: "Interview Preparation" })).toHaveAttribute("aria-current", "page");
});

test("guides follow the page language without a separate selector and keep the draft", async () => {
  const user = setup();
  await user.click(screen.getByRole("button", { name: /Tell me about yourself/ }));
  const dialog = within(screen.getByRole("dialog"));
  await user.type(dialog.getByLabelText(careerCopy.en.draft), "My practice note");
  expect(dialog.queryByRole("group", { name: "Language / ဘာသာစကား" })).not.toBeInTheDocument();
  await user.click(dialog.getByRole("button", { name: careerCopy.en.close }));
  await user.click(screen.getByRole("button", { name: "မြန်မာ" }));
  await user.click(screen.getByRole("button", { name: new RegExp(careerGuides[0].title) }));
  expect(dialog.getByRole("heading", { name: careerGuides[0].title })).toBeVisible();
  expect(dialog.getByLabelText(careerCopy.my.draft)).toHaveValue("My practice note");
  await user.click(dialog.getAllByRole("radio")[1]);
  await user.click(dialog.getByRole("button", { name: careerCopy.my.check }));
  expect(dialog.getByRole("button", { name: careerCopy.my.markComplete })).toBeVisible();
  await user.click(dialog.getByRole("button", { name: careerCopy.my.markComplete }));
  expect(screen.getByRole("button", { name: new RegExp(careerCopy.my.complete + ".*" + careerGuides[0].title) })).toBeVisible();
  expect(localStorage.getItem("internhub-career-language")).toBe("my");
});

test("language selection translates filters and checklist while preserving selected items", async () => {
  const user = setup("my");
  expect(screen.getByRole("heading", { name: new RegExp(careerCopy.my.title) })).toBeVisible();
  await user.click(screen.getByRole("button", { name: careerCopy.my.openChecklist }));
  const dialog = within(screen.getByRole("dialog"));
  await user.click(dialog.getAllByRole("checkbox")[0]);
  expect(dialog.queryByRole("group", { name: "Language / ဘာသာစကား" })).not.toBeInTheDocument();
  await user.click(dialog.getByRole("button", { name: careerCopy.my.close }));
  await user.click(screen.getByRole("button", { name: "English" }));
  await user.click(screen.getByRole("button", { name: careerCopy.en.openChecklist }));
  expect(dialog.getByRole("heading", { name: careerCopy.en.checklistTitle })).toBeVisible();
  expect(dialog.getByLabelText(careerCopy.en.checklist[0])).toBeChecked();
  await user.click(dialog.getByRole("button", { name: careerCopy.en.close }));
  await user.click(screen.getByRole("button", { name: careerCopy.en.cv }));
  expect(screen.getAllByRole("button", { name: /Read guide/ })).toHaveLength(2);
  expect(localStorage.getItem("internhub-career-language")).toBe("en");
});

test("English translations cover all guides with matching quiz answers and no Myanmar lesson text", () => {
  expect(careerGuides).toHaveLength(6);
  for (const guide of careerGuides) {
    expect(guide.sections).toHaveLength(6);
    const translated = { title: guide.title, desc: guide.desc, sections: guide.sections, prompt: guide.prompt, review: guide.review, quiz: guide.quiz };
    expect(JSON.stringify(translated)).not.toMatch(/[\u1000-\u109f]/);
    expect(guide.quiz[2]).toBeGreaterThanOrEqual(0);
    expect(guide.quiz[2]).toBeLessThan(guide.quiz[1].length);
  }
});

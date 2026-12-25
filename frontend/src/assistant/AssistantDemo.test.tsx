import { expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import AssistantDemo from "./AssistantDemo";
import * as api from "../account/api";

const show = async () => {
  render(<MemoryRouter><AssistantDemo /></MemoryRouter>);
  await userEvent.click(screen.getByRole("button", { name: "Chat with InternHub" }));
};

it("offers application help without comparison or multiple-role selection", async () => {
  await show();
  const user = userEvent.setup();
  expect(screen.queryByRole("button", { name: "Compare internships" })).not.toBeInTheDocument();
  expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "I have no experience" }));
  expect(screen.getByText(/coursework, personal projects, volunteering/)).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "What should I prepare?" }));
  expect(screen.getByText(/Before applying for an internship:/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Open my profile →" })).toHaveAttribute("href", "/profile");
});

it("keeps messages on reopen, restores focus, and resets the conversation", async () => {
  await show();
  const user = userEvent.setup();
  const launcher = screen.getByRole("button", { name: "Chat with InternHub" });
  await user.type(screen.getByRole("textbox", { name: "Your question" }), "Book a flight");
  await user.click(screen.getByRole("button", { name: "Send question" }));
  expect(screen.getByText(/I only have scripted demo replies/)).toBeInTheDocument();
  await user.click(screen.getByRole("textbox", { name: "Your question" }));
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(launcher).toHaveFocus();
  await user.click(launcher);
  expect(screen.getByText("Book a flight")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Reset chat" }));
  expect(screen.queryByText("Book a flight")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Close chatbot" }));
  expect(launcher).toHaveAttribute("aria-expanded", "false");
});

const session: api.Session = { token: "demo-test-token", user: { id: 7, name: "Test User", email: "test@example.test", role: "USER" } };

it("loads saved internships only when opened and answers using the selected saved role", async () => {
  const request = vi.spyOn(api, "request").mockResolvedValue({ items: [
    { id: 12, title: "Design Intern", description: "Create accessible layouts.", requirements: "A small design portfolio.", available: true },
    { id: 13, title: "Education Intern", description: "Help prepare lesson materials.", available: false },
    { id: 14, title: "Seeded demo role", companyName: "Demo only - InternHub", description: "Fictitious listing for local testing only.", available: true },
  ] });
  render(<MemoryRouter><AssistantDemo session={session} /></MemoryRouter>);
  expect(request).not.toHaveBeenCalled();
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Chat with InternHub" }));
  await screen.findByRole("option", { name: "Design Intern" });
  expect(screen.queryByRole("option", { name: /Seeded demo role/ })).not.toBeInTheDocument();
  expect(screen.queryByText("Viewing internship")).not.toBeInTheDocument();
  expect(request).toHaveBeenCalledWith("/bookmarks", "GET", undefined, session.token);
  await user.click(screen.getByRole("button", { name: "Explain this role" }));
  expect(screen.getByText(/No internship is selected/)).toBeInTheDocument();
  expect(screen.queryByText(/Listing description:/)).not.toBeInTheDocument();
  await user.selectOptions(screen.getByRole("combobox", { name: "Ask about a saved internship" }), "12");
  await user.click(screen.getByRole("button", { name: "Explain this role" }));
  expect(screen.getByText(/Stated requirements:/)).toHaveTextContent("A small design portfolio.");
  await user.selectOptions(screen.getByRole("combobox"), "13");
  await user.click(screen.getByRole("button", { name: "What should I prepare?" }));
  expect(screen.getByText(/This saved internship is closed/)).toHaveTextContent("Education Intern");
});

it("handles empty bookmarks and retries a failed request", async () => {
  const request = vi.spyOn(api, "request").mockRejectedValueOnce(new Error("Offline")).mockResolvedValue({ items: [] });
  render(<MemoryRouter><AssistantDemo session={session} /></MemoryRouter>);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Chat with InternHub" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not load saved internships");
  await user.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText(/No saved internships available to discuss/)).toBeInTheDocument();
  expect(request).toHaveBeenCalledTimes(2);
  await user.click(screen.getByRole("button", { name: "What should I prepare?" }));
  expect(screen.getByText(/Before applying for an internship:/)).toHaveTextContent("Update your profile and check your PDF CV.");
  expect(screen.queryByText(/No internship is selected/)).not.toBeInTheDocument();
  await user.type(screen.getByRole("textbox", { name: "Your question" }), "Help with interview preparation");
  await user.click(screen.getByRole("button", { name: "Send question" }));
  expect(screen.getByText(/For an internship interview, practise/)).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Explain this role" }));
  expect(screen.getByText(/No internship is selected/)).toBeInTheDocument();
});

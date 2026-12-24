import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { expect, it } from "vitest";
import App from "../App";
import { apiUrl, server } from "../test/server";

it("keeps light/dark and Christmax independent while opening the popup on the landing page", async () => {
  server.use(http.post(apiUrl + "/auth/restore", () => new HttpResponse(null, { status: 401 })));
  render(<App />);
  const user = userEvent.setup();
  const nav = await screen.findByRole("navigation", { name: "Main navigation" });
  const seasonal = screen.getByRole("switch", { name: "Christmax mode" });
  expect(seasonal).toBeChecked();
  await user.click(within(nav).getByRole("button", { name: "Switch to dark mode" }));
  expect(document.documentElement.dataset.theme).toBe("dark");
  expect(seasonal).toBeChecked();
  await user.click(seasonal);
  expect(seasonal).not.toBeChecked();
  expect(document.documentElement.dataset.theme).toBe("dark");
  await user.click(screen.getByRole("button", { name: "Chat with InternHub" }));
  expect(screen.getByRole("dialog", { name: "Application assistant" })).toBeInTheDocument();
  expect(screen.queryByText("DEMO · NO LIVE AI")).not.toBeInTheDocument();
  expect(screen.getByText(/Scripted prototype/)).toBeInTheDocument();
  expect(location.pathname).toBe("/");
  await user.click(screen.getByRole("button", { name: "Close chatbot" }));
  await user.click(within(nav).getByRole("button", { name: "Switch to light mode" }));
  expect(document.documentElement.dataset.theme).toBe("light");
  expect(seasonal).not.toBeChecked();
});

it("uses saved roles through the authenticated API without silently selecting one", async () => {
  const token = "test." + btoa(JSON.stringify({ userId: 41, sessionId: "assistant-integration" })) + ".sig";
  let bookmarks = 0;
  server.use(
    http.post(apiUrl + "/auth/restore", () => HttpResponse.json({ success: true, token, user: { id: 41, name: "Test User", email: "user@example.test", role: "USER" } })),
    http.get(apiUrl + "/bookmarks", ({ request }) => {
      expect(request.headers.get("Authorization")).toBe("Bearer " + token);
      bookmarks++;
      return HttpResponse.json({ success: true, items: [{ id: 12, title: "Design Intern", description: "Make accessible layouts.", requirements: "A design portfolio.", companyName: "Test Studio", status: "APPROVED", available: true }] });
    }),
  );
  window.history.replaceState(null, "", "/saved");
  render(<App />);
  await screen.findByRole("heading", { name: "Saved internships" });
  await screen.findByRole("link", { name: "Design Intern" });
  expect(bookmarks).toBe(1);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Chat with InternHub" }));
  const dialog = within(screen.getByRole("dialog"));
  const picker = await dialog.findByRole("combobox", { name: "Ask about a saved internship" });
  expect(picker).toHaveValue("");
  expect(bookmarks).toBe(2);
  await user.click(dialog.getByRole("button", { name: "What should I prepare?" }));
  expect(dialog.getByText(/Before applying for an internship:/)).toBeInTheDocument();
  await user.selectOptions(picker, "12");
  await user.click(dialog.getByRole("button", { name: "Explain this role" }));
  expect(dialog.getByText(/Listing description:/)).toHaveTextContent("A design portfolio.");
  expect(location.pathname).toBe("/saved");
});

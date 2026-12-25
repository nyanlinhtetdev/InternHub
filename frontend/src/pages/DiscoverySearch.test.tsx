import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { expect, it } from "vitest";
import App from "../App";
import { apiUrl, server } from "../test/server";

it("submits keyword searches from both the filters and header and updates results", async () => {
  const queries: string[] = [];
  const session = { token: "test." + btoa(JSON.stringify({ userId: 7, sessionId: "search-test" })) + ".sig", user: { id: 7, name: "Student", email: "student@example.test", role: "USER" } };
  server.use(
    http.post(apiUrl + "/auth/restore", () => HttpResponse.json({ success: true, ...session })),
    http.get(apiUrl + "/bookmarks", () => HttpResponse.json({ success: true, items: [] })),
    http.get(apiUrl + "/applications", () => HttpResponse.json({ success: true, items: [], total: 0, page: 1, pageSize: 10 })),
    http.get(apiUrl + "/internships", ({ request }) => {
      const title = new URL(request.url).searchParams.get("title") || "";
      queries.push(title);
      const items = title === "AI Engineer" ? [{ id: 9, title: "AI/ML Engineer Intern", companyName: "River Labs", status: "APPROVED", available: true, sourceUrl: "https://example.test/apply", deadline: "2099-01-01T00:00:00Z" }] : [];
      return HttpResponse.json({ success: true, items, total: items.length, page: 1, pageSize: 9 });
    }),
  );
  window.history.replaceState(null, "", "/internships");
  render(<App />);
  const actions = userEvent.setup();
  await screen.findByRole("heading", { name: "0 internships found" });
  await actions.type(screen.getByLabelText("Role or keyword"), "AI Engineer");
  await actions.click(screen.getByRole("button", { name: "Search internships" }));
  await screen.findByRole("heading", { name: "1 internship found" });
  expect(screen.getAllByText("AI/ML Engineer Intern").length).toBeGreaterThan(0);
  await actions.type(screen.getByLabelText("Search by internship title"), "Design");
  await actions.click(screen.getByRole("button", { name: "Search", exact: true }));
  await screen.findByText("No matching internships. Try changing your filters.");
  expect(queries).toEqual(["", "AI Engineer", "Design"]);
});

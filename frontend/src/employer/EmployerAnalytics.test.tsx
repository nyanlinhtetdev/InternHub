import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { expect, test } from "vitest";
import { http, HttpResponse } from "msw";
import EmployerAnalytics from "./EmployerAnalytics";
import { analyticsFixture } from "../test/analytics";
import { apiUrl, server } from "../test/server";
import { restoreSession } from "../account/api";

const endpoint = apiUrl + "/employer/analytics";
const token = "test." + btoa(JSON.stringify({ userId: 19, sessionId: "analytics-test" })) + ".sig";
async function setup() {
  server.use(http.post(apiUrl + "/auth/restore", () => HttpResponse.json({ success: true, token, user: { id: 19, role: "EMPLOYER", name: "Test Employer", email: "analytics@example.test" } })));
  await restoreSession();
  render(<MemoryRouter><EmployerAnalytics token={token} /></MemoryRouter>);
  return userEvent.setup();
}

test("loads authenticated analytics, filters by date and owned listing, and links real applicant queues", async () => {
  const queries: string[] = [];
  server.use(http.get(endpoint, ({ request }) => {
    expect(request.headers.get("Authorization")).toBe("Bearer " + token);
    queries.push(new URL(request.url).search);
    return HttpResponse.json({ success: true, ...analyticsFixture });
  }));
  const user = await setup();
  await screen.findByRole("heading", { name: "Internship performance" });
  expect(screen.getByRole("img", { name: "8 applications in this period" })).toBeVisible();
  expect(screen.getAllByRole("link", { name: "View applicants →" })[0]).toHaveAttribute("href", "/employer/internships/30/applicants");
  expect(screen.getByText(/Myanmar time \(UTC\+06:30\)/)).toBeVisible();
  await user.selectOptions(screen.getByLabelText("Date range"), "7");
  await waitFor(() => expect(queries.at(-1)).toBe("?days=7"));
  await screen.findByRole("heading", { name: "Internship performance" });
  await user.selectOptions(screen.getByLabelText("Internship"), "30");
  await waitFor(() => expect(queries.at(-1)).toBe("?days=7&internshipId=30"));
  expect(await screen.findByRole("button", { name: "Export CSV" })).toBeEnabled();
});

test("shows an error and retries; an empty account has zero metrics and no invented data", async () => {
  server.use(http.get(endpoint, () => HttpResponse.json({ success: true, ...analyticsFixture, internships: [], rows: [], summary: { total: 0, awaiting: 0, selected: 0, rejected: 0, active: 0 }, trend: analyticsFixture.trend.map(point => ({ ...point, count: 0 })) })));
  // Put the single failure first in MSW's override order.
  server.use(http.get(endpoint, () => HttpResponse.json({ success: false }, { status: 503 }), { once: true }));
  const user = await setup();
  expect(await screen.findByRole("alert")).toHaveTextContent("Unable to load analytics.");
  await user.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("No applications in this period.")).toBeVisible();
  expect(screen.getByRole("link", { name: "Create draft" })).toHaveAttribute("href", "/employer/internships/create");
  expect(screen.getByRole("button", { name: "Export CSV" })).toBeDisabled();
  expect(screen.getByRole("img", { name: "0 applications in this period" })).toBeVisible();
});

test("unapproved employers see inventory without applicant access or misleading application totals", async () => {
  server.use(http.get(endpoint, () => HttpResponse.json({ success: true, ...analyticsFixture, applicationDataAvailable: false, summary: { total: 0, awaiting: 0, selected: 0, rejected: 0, active: 0 }, rows: [{ ...analyticsFixture.rows[0], displayStatus: "DRAFT", active: false, canReview: false, total: 0, awaiting: 0, selected: 0, rejected: 0 }] })));
  await setup();
  expect(await screen.findByText(/Application analytics are available when your company is approved/)).toBeVisible();
  expect(screen.queryByRole("link", { name: "View applicants →" })).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "View internship →" })).toHaveAttribute("href", "/employer/internships/30");
  expect(screen.getByRole("button", { name: "Export CSV" })).toBeDisabled();
});

test("keeps internship choices and the selected value after a failed filter request", async () => {
  const queries: string[] = [];
  server.use(http.get(endpoint, ({ request }) => {
    const query = new URL(request.url).search;
    queries.push(query);
    return query.includes("internshipId=30")
      ? HttpResponse.json({ success: false }, { status: 503 })
      : HttpResponse.json({ success: true, ...analyticsFixture });
  }));
  const user = await setup();
  await screen.findByRole("heading", { name: "Internship performance" });
  await user.selectOptions(screen.getByLabelText("Internship"), "30");
  await screen.findByRole("alert");
  expect(screen.getByLabelText("Internship")).toHaveValue("30");
  expect(screen.getByRole("option", { name: "Design Intern" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Export CSV" })).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(queries.filter(query => query.includes("internshipId=30"))).toHaveLength(2));
  await screen.findByRole("alert");
  await user.selectOptions(screen.getByLabelText("Internship"), "");
  await screen.findByRole("heading", { name: "Internship performance" });
  expect(queries.at(-1)).toBe("?days=30");
  expect(screen.getByLabelText("Internship")).toHaveValue("");
});

test("refreshes on focus and ignores an older refresh that finishes later", async () => {
  let calls = 0;
  let releaseOld!: () => void;
  const gate = new Promise<void>(resolve => { releaseOld = resolve; });
  const updated = {
    ...analyticsFixture,
    summary: { ...analyticsFixture.summary, total: 9, awaiting: 4 },
    rows: analyticsFixture.rows.map((row, i) => i === 0 ? { ...row, total: 7, awaiting: 3 } : row),
    trend: analyticsFixture.trend.map((point, i) => i === 29 ? { ...point, count: 9 } : point),
  };
  server.use(http.get(endpoint, async () => {
    const current = ++calls;
    if (current === 2) await gate;
    return HttpResponse.json({ success: true, ...(current < 3 ? analyticsFixture : updated) });
  }));
  await setup();
  await screen.findByRole("img", { name: "8 applications in this period" });
  fireEvent.focus(window);
  await waitFor(() => expect(calls).toBe(2));
  fireEvent.focus(window);
  await screen.findByRole("img", { name: "9 applications in this period" });
  await act(async () => { releaseOld(); await gate; });
  await waitFor(() => expect(calls).toBe(3));
  expect(screen.getByRole("img", { name: "9 applications in this period" })).toBeVisible();
});

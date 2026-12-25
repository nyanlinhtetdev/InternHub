import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { http, HttpResponse } from "msw";
import App from "../App";
import { apiUrl, server } from "../test/server";

const user = { id: 7, role: "USER", name: "Student", email: "student@example.test" };
const token = "test." + btoa(JSON.stringify({ userId: 7, sessionId: "company-profile" })) + ".sig";
const company = { id: 23, companyName: "River Labs", companyAddress: "Yangon, Myanmar", companyWebsite: "https://example.test/company", verificationStatus: "APPROVED" };
const internship = { id: 85, title: "Web Developer Intern", location: "Yangon", workType: "REMOTE", description: "Build accessible websites.", deadline: "2099-01-01T00:00:00Z" };
function setup(path = "/companies/23") {
  server.use(http.post(apiUrl + "/auth/restore", () => HttpResponse.json({ success: true, token, user })));
  window.history.replaceState(null, "", path);
  render(<App />);
  return userEvent.setup();
}

test("user company page shows verified public details and paginates open opportunities", async () => {
  const pages: string[] = [];
  server.use(http.get(apiUrl + "/companies/23", ({ request }) => {
    expect(request.headers.get("Authorization")).toBe("Bearer " + token);
    const page = new URL(request.url).searchParams.get("page")!; pages.push(page);
    return HttpResponse.json({ success: true, company, internships: [{ ...internship, id: page === "1" ? 85 : 86 }], total: 10, page: Number(page), pageSize: 9 });
  }));
  const actions = setup();
  expect(await screen.findByRole("heading", { name: "River Labs" })).toBeVisible();
  expect(screen.getByText("Verified employer")).toBeVisible();
  expect(screen.getByText("Yangon, Myanmar")).toBeVisible();
  expect(screen.getByRole("link", { name: /Visit company website/ })).toHaveAttribute("href", company.companyWebsite);
  expect(screen.getByRole("link", { name: "View internship" })).toHaveAttribute("href", "/internships/85");
  await actions.click(screen.getByRole("button", { name: "Next" }));
  await waitFor(() => expect(screen.getByRole("link", { name: "View internship" })).toHaveAttribute("href", "/internships/86"));
  expect(pages).toEqual(["1", "2"]);
});

test("an internship links users to its company profile while external listings have no company link", async () => {
  server.use(
    http.get(apiUrl + "/internships/85", () => HttpResponse.json({ success: true, item: { ...internship, companyName: company.companyName, employerId: 23, available: true, status: "APPROVED" } })),
    http.get(apiUrl + "/bookmarks", () => HttpResponse.json({ success: true, items: [] })),
    http.get(apiUrl + "/applications", () => HttpResponse.json({ success: true, items: [], total: 0, page: 1, pageSize: 10 })),
    http.get(apiUrl + "/companies/23", () => HttpResponse.json({ success: true, company, internships: [internship], total: 1, page: 1, pageSize: 9 })),
  );
  const actions = setup("/internships/85");
  const companyLink = await screen.findByRole("link", { name: "View company profile" });
  expect(screen.getByRole("link", { name: "View company profile: River Labs" })).toHaveAttribute("href", "/companies/23");
  await actions.click(companyLink);
  expect(await screen.findByRole("heading", { name: "River Labs" })).toBeVisible();
  server.use(http.get(apiUrl + "/internships/85", () => HttpResponse.json({ success: true, item: { ...internship, companyName: "External Company", employerId: null, sourceUrl: "https://example.test/apply", available: true, status: "APPROVED" } })));
  await actions.click(screen.getByRole("link", { name: "View internship" }));
  expect(await screen.findByRole("link", { name: "Apply at source" })).toHaveAttribute("href", "https://example.test/apply");
  expect(screen.queryByRole("link", { name: /View company profile/ })).not.toBeInTheDocument();
});

test("company page retries a failure, handles empty listings and blocks unsafe website links", async () => {
  server.use(http.get(apiUrl + "/companies/23", () => HttpResponse.json({ success: true, company: { ...company, companyWebsite: "javascript:alert(1)" }, internships: [], total: 0, page: 1, pageSize: 9 })));
  server.use(http.get(apiUrl + "/companies/23", () => HttpResponse.json({ success: false }, { status: 503 }), { once: true }));
  const actions = setup();
  expect(await screen.findByRole("alert")).toBeVisible();
  await actions.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("No open internships right now")).toBeVisible();
  expect(screen.queryByRole("link", { name: /Visit company website/ })).not.toBeInTheDocument();
  expect(screen.getByText("Website unavailable.")).toBeVisible();
});

test("unavailable profiles have a clear error and link back to discovery", async () => {
  server.use(http.get(apiUrl + "/companies/23", () => HttpResponse.json({ success: false }, { status: 404 })));
  setup();
  expect(await screen.findByRole("heading", { name: "Company profile unavailable" })).toBeVisible();
  expect(screen.getByRole("link", { name: "All internships" })).toHaveAttribute("href", "/internships");
  expect(screen.queryByText("Verified employer")).not.toBeInTheDocument();
});

test.each([0, 5])("out-of-range company pages can return to the first page when only %i internships remain", async total => {
  const pages: string[] = [];
  server.use(http.get(apiUrl + "/companies/23", ({ request }) => {
    const page = new URL(request.url).searchParams.get("page")!;
    pages.push(page);
    return HttpResponse.json({ success: true, company, internships: page === "1" && total ? [internship] : [], total, page: Number(page), pageSize: 9 });
  }));
  const actions = setup("/companies/23?page=2");
  await actions.click(await screen.findByRole("button", { name: "Go to first page" }));
  if (total) await screen.findByRole("link", { name: "View internship" });
  else await screen.findByText("No open internships right now");
  expect(pages).toEqual(["2", "1"]);
  expect(window.location.search).toBe("?page=1");
  expect(screen.queryByRole("button", { name: "Go to first page" })).not.toBeInTheDocument();
});

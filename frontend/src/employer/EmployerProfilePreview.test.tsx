import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { http, HttpResponse } from "msw";
import App from "../App";
import { apiUrl, server } from "../test/server";

const token = "test." + btoa(JSON.stringify({ userId: 17, sessionId: "profile-preview" })) + ".sig";
const company = { id: 31, companyName: "River Labs", companyAddress: "Yangon", companyWebsite: "https://example.test/company", verificationStatus: "APPROVED" };
function setup(path = "/employer/company", status = "APPROVED") {
  server.use(
    http.post(apiUrl + "/auth/restore", () => HttpResponse.json({ success: true, token, user: { id: 17, name: "Private contact", email: "private@example.test", role: "EMPLOYER" } })),
    http.get(apiUrl + "/employer/profile", () => HttpResponse.json({ success: true, profile: { ...company, verificationStatus: status, contactName: "Private contact", email: "private@example.test", registrationNumber: "PRIVATE-REG", createdAt: "2026-01-01T00:00:00Z" } })),
    http.get(apiUrl + "/employer/profile/preview", ({ request }) => {
      expect(request.headers.get("Authorization")).toBe("Bearer " + token);
      return HttpResponse.json({ success: true, company: { ...company, verificationStatus: status }, publiclyVisible: status === "APPROVED", internships: status === "APPROVED" ? [{ id: 85, title: "Web Developer Intern", location: "Yangon", workType: "REMOTE", description: "Build websites", deadline: "2099-01-01T00:00:00Z" }] : [], total: status === "APPROVED" ? 1 : 0, page: 1, pageSize: 9 });
    }),
  );
  window.history.replaceState(null, "", path);
  render(<App />);
  return userEvent.setup();
}

test("employer can open a public preview from Company Profile and return to editing", async () => {
  const actions = setup();
  await actions.click(await screen.findByRole("link", { name: "Preview public profile" }));
  expect(await screen.findByText("Verified employer")).toBeVisible();
  expect(screen.getByRole("heading", { name: "Public profile preview" })).toBeVisible();
  expect(screen.getByRole("link", { name: "View internship" })).toHaveAttribute("href", "/employer/internships/85");
  expect(screen.queryByText("private@example.test")).not.toBeInTheDocument();
  expect(screen.queryByText("PRIVATE-REG")).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Edit profile" })).not.toBeInTheDocument();
  await actions.click(screen.getByRole("link", { name: "Back to company profile" }));
  expect(await screen.findByText("private@example.test")).toBeVisible();
});

test("unapproved employers get a clearly private preview without a verified badge", async () => {
  setup("/employer/company/preview", "PENDING");
  expect(await screen.findByText("Private preview")).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent("Your profile is not public yet.");
  expect(screen.queryByText("Verified employer")).not.toBeInTheDocument();
  expect(screen.getByText("No open internships right now")).toBeVisible();
});

import { checkCvPreview } from "../test/preview";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, test } from "vitest";
import { apiUrl, server } from "../test/server";
import App from "../App";

const token = "test." + btoa(JSON.stringify({ userId: 3, sessionId: "emp-app-test" })) + ".sig";

const internship = {
  id: 12,
  title: "Web Developer Intern",
  companyName: "Acme Myanmar",
  location: "Yangon",
  workType: "REMOTE",
  deadline: "2099-05-01T03:30:00.000Z",
  status: "APPROVED",
  displayStatus: "APPROVED",
};

const submittedApp = {
  id: 101,
  internshipId: 12,
  status: "SUBMITTED",
  coverNote: "Excited to contribute.",
  applicantName: "Aung Aung",
  applicantEmail: "aung@example.test",
  applicantPhone: "0912345678",
  applicantUniversity: "UCSY",
  applicantMajor: "CS",
  applicantBio: "Student developer",
  applicantSkills: ["React", "Node.js"],
  applicantResumeUrl: null,
  cvOriginalName: "CV.pdf",
  decidedAt: null,
  createdAt: "2026-12-21T08:00:00.000Z",
  updatedAt: "2026-12-21T08:00:00.000Z",
};

const rejectedApp = {
  ...submittedApp,
  id: 102,
  status: "REJECTED",
  applicantName: "Su Su",
  applicantEmail: "su@example.test",
  applicantUniversity: "UIT",
  applicantSkills: ["SQL"],
  decidedAt: "2026-12-21T09:00:00.000Z",
};

beforeEach(() => {
  server.use(
    http.post(apiUrl + "/auth/restore", () =>
      HttpResponse.json({
        success: true,
        token,
        user: { id: 3, role: "EMPLOYER", name: "Owner", email: "owner@example.test" },
      })
    ),
    http.get(apiUrl + "/employer/profile", () =>
      HttpResponse.json({
        success: true,
        employer: { id: 3, companyName: "Acme Myanmar", verificationStatus: "VERIFIED" },
      })
    )
  );
});

test.each(["detail", "cv", "preview", "decision"])("403 on %s clears prior applicant information and controls", async operation => {
  const endpoint = apiUrl + "/employer/internships/12/applicants";
  const denied = () => HttpResponse.json({ success: false, message: "private server details" }, { status: 403 });
  server.use(
    http.get(endpoint, () => HttpResponse.json({ success: true, internship, items: [submittedApp], total: 1, page: 1, pageSize: 10 })),
    http.get(endpoint + "/101", () => operation === "detail" ? denied() :
      HttpResponse.json({ success: true, internship, application: submittedApp })),
    http.get(endpoint + "/101/cv", denied),
    http.patch(endpoint + "/101/status", denied),
  );
  const user = userEvent.setup();
  window.history.replaceState(null, "", "/employer/internships/12/applicants");
  render(<App />);
  await user.click(await screen.findByRole("button", { name: /aung aung/i }));
  if (operation === "cv") await user.click(await screen.findByRole("button", { name: "Download CV" }));
  if (operation === "preview") await user.click(await screen.findByRole("button", { name: "View CV" }));
  if (operation === "decision") {
    await user.click(await screen.findByRole("button", { name: /select applicant/i }));
    await user.click(screen.getByRole("button", { name: /confirm selected/i }));
  }
  expect(await screen.findByRole("alert")).toHaveTextContent("Applicant access is restricted");
  expect(screen.queryByText(/private server details|aung aung|Download CV|Select applicant/i)).toBeNull();
});

test("supports search/status filtering, renders university & skills, and requires confirmation for SUBMITTED decisions only", async () => {
  let lastQuery = "";
  let patchedBody: unknown = null;

  server.use(
    http.get(apiUrl + "/employer/internships/12/applicants", ({ request }) => {
      lastQuery = new URL(request.url).search;
      return HttpResponse.json({
        success: true,
        internship,
        items: [submittedApp, rejectedApp],
        total: 2,
        page: 1,
        pageSize: 10,
      });
    }),
    http.get(apiUrl + "/employer/internships/12/applicants/101/cv", ({ request }) => {
      expect(request.headers.get("Authorization")).toBe("Bearer " + token);
      return new HttpResponse("%PDF-1.4", { headers: { "Content-Type": "application/pdf" } });
    }),
    http.get(apiUrl + "/employer/internships/12/applicants/101", () =>
      HttpResponse.json({ success: true, internship, application: submittedApp })
    ),
    http.get(apiUrl + "/employer/internships/12/applicants/102", () =>
      HttpResponse.json({ success: true, internship, application: rejectedApp })
    ),
    http.patch(apiUrl + "/employer/internships/12/applicants/101/status", async ({ request }) => {
      patchedBody = await request.json();
      return HttpResponse.json({
        success: true,
        application: { ...submittedApp, status: "SELECTED", decidedAt: "2026-12-21T10:00:00.000Z" },
      });
    })
  );

  window.history.replaceState(null, "", "/employer/internships/12/applicants");
  render(<App />);
  const user = userEvent.setup();

  await screen.findByText("Aung Aung");
  expect(screen.getByText("UCSY")).toBeInTheDocument();
  expect(screen.getByText("React")).toBeInTheDocument();

  // Search and status filter send expected query parameters
  await user.type(screen.getByLabelText(/search by applicant name/i), "Aung");
  await user.selectOptions(screen.getByLabelText("Status"), "SUBMITTED");
  await user.click(screen.getByRole("button", { name: /^search$/i }));
  expect(lastQuery).toContain("search=Aung");
  expect(lastQuery).toContain("status=SUBMITTED");

  // Final status applicant (REJECTED) has no Select/Reject controls
  await user.click(screen.getByRole("button", { name: /su su/i }));
  await screen.findByText("Applicant details");
  expect(await screen.findAllByText("UIT")).toHaveLength(2);
  expect(screen.queryByRole("button", { name: /select applicant/i })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /reject applicant/i })).not.toBeInTheDocument();

  // SUBMITTED applicant shows Select/Reject with final-decision confirmation
  await user.click(screen.getByRole("button", { name: /aung aung/i }));
  await screen.findByRole("button", { name: /select applicant/i });
  await checkCvPreview(user, "Submitted CV");
  await user.click(screen.getByRole("button", { name: /select applicant/i }));
  await screen.findByText(/this decision is final/i);
  await user.click(screen.getByRole("button", { name: /confirm selected/i }));

  await screen.findByText("Application marked as Selected.");
  expect(patchedBody).toEqual({ status: "SELECTED" });
  expect(screen.queryByRole("button", { name: /select applicant/i })).not.toBeInTheDocument();
});

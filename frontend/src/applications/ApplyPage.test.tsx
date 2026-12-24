import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse, type RequestHandler } from "msw";
import { expect, test } from "vitest";
import { apiUrl, server } from "../test/server";
import App from "../App";

const token = "test." + btoa(JSON.stringify({ userId: 7, sessionId: "apply-test" })) + ".sig";

const listing = {
  id: 12,
  title: "Web Developer Intern",
  companyName: "Acme Myanmar",
  location: "Yangon",
  workType: "REMOTE",
  deadline: "2099-05-01T03:30:00.000Z",
  status: "APPROVED",
  available: true,
};

function setupUser(cvUploaded: boolean, item = listing, overrides: RequestHandler[] = []) {
  server.use(
    http.post(apiUrl + "/auth/restore", () =>
      HttpResponse.json({
        success: true,
        token,
        user: { id: 7, role: "USER", name: "Aung Aung", email: "aung@example.test" },
      })
    ),
    http.get(apiUrl + "/internships/12", () => HttpResponse.json({ success: true, item })),
    http.get(apiUrl + "/profile/cv/status", () =>
      HttpResponse.json({ success: true, uploaded: cvUploaded })
    ),
    http.get(apiUrl + "/applications", () =>
      HttpResponse.json({ success: true, items: [], total: 0, page: 1, pageSize: 10 })
    )
  );
  server.use(...overrides);
  window.history.replaceState(null, "", "/internships/12/apply");
  render(<App />);
  return userEvent.setup();
}

test("curated apply uses only the listing, even when internal application services are unavailable", async () => {
  const curated = { ...listing, sourceUrl: "https://source.example.test" };
  let internalRequests = 0;
  const unavailable = () => { internalRequests++; return new HttpResponse(null, { status: 503 }); };
  setupUser(false, curated, [http.get(apiUrl + "/profile/cv/status", unavailable), http.get(apiUrl + "/applications", unavailable)]);
  await screen.findByRole("navigation", { name: "Main navigation" });
  await screen.findByRole("heading", { name: "External application" });
  expect(screen.getByRole("link", { name: "Apply at source" })).toHaveAttribute("href", curated.sourceUrl);
  expect(internalRequests).toBe(0);
  expect(screen.queryByRole("button", { name: /submit application/i })).toBeNull();
});

test("shows missing-CV prompt linking to profile CV editor and disables submit", async () => {
  setupUser(false);
  await screen.findByText(/upload your cv before applying/i);
  expect(screen.getByRole("link", { name: /upload cv in profile/i })).toHaveAttribute(
    "href",
    "/edit-profile?section=cv"
  );
  expect(screen.getByRole("button", { name: /submit application/i })).toBeDisabled();
});

test("requires confirmation, sends optional cover note, and navigates to application detail", async () => {
  let submittedBody: unknown = null;
  const application = {
    id: 55,
    internshipId: 12,
    status: "SUBMITTED",
    coverNote: "Looking forward to joining.",
    applicantName: "Aung Aung",
    applicantEmail: "aung@example.test",
    applicantPhone: null,
    applicantUniversity: "UCSY",
    applicantMajor: "CS",
    applicantBio: null,
    applicantSkills: ["React"],
    applicantResumeUrl: null,
    cvOriginalName: "CV.pdf",
    decidedAt: null,
    createdAt: "2026-12-21T08:00:00.000Z",
    updatedAt: "2026-12-21T08:00:00.000Z",
    internship: listing,
  };
  const user = setupUser(true);
  server.use(
    http.post(apiUrl + "/applications", async ({ request }) => {
      submittedBody = await request.json();
      return HttpResponse.json({ success: true, application }, { status: 201 });
    }),
    http.get(apiUrl + "/applications/55", () =>
      HttpResponse.json({ success: true, application })
    )
  );

  await screen.findByLabelText(/cover note/i);
  expect(screen.queryByText(/submitted cv snapshot|profile snapshot/i)).not.toBeInTheDocument();
  const submitButton = screen.getByRole("button", { name: /submit application/i });
  expect(submitButton).toBeDisabled();

  await user.type(screen.getByLabelText(/cover note/i), "Looking forward to joining.");
  await user.click(screen.getByRole("checkbox"));
  expect(submitButton).toBeEnabled();
  await user.click(submitButton);

  await screen.findByText("Application submitted successfully.");
  await screen.findByRole("heading", { name: /submitted cv snapshot/i });
  // Wait for detail-page data load so the mocked GET /applications/55 resolves before test teardown.
  await screen.findByRole("button", { name: /download submitted cv/i });
  expect(submittedBody).toEqual({
    internshipId: 12,
    coverNote: "Looking forward to joining.",
  });
  expect(location.pathname).toBe("/applications/55");
});

test("handles 409 duplicate submission cleanly", async () => {
  const user = setupUser(true);
  server.use(
    http.post(apiUrl + "/applications", () =>
      HttpResponse.json(
        { success: false, message: "You have already applied to this internship." },
        { status: 409 }
      )
    )
  );

  await screen.findByLabelText(/cover note/i);
  await user.click(screen.getByRole("checkbox"));
  await user.click(screen.getByRole("button", { name: /submit application/i }));

  await screen.findByText(/application already submitted/i);
  expect(screen.getByRole("link", { name: /view my applications/i })).toHaveAttribute(
    "href",
    "/applications"
  );
});

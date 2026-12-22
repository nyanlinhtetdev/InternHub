import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { expect, test } from "vitest";
import App from "../App";
import { checkCvPreview } from "../test/preview";
import { apiUrl, server } from "../test/server";

test("View CV previews the signed-in student's current profile PDF", async () => {
  const token = "test." + btoa(JSON.stringify({ userId: 7, sessionId: "profile-test" })) + ".sig";
  const profile = { id: 7, role: "USER", name: "Jo Tan", email: "jo@example.test" };
  server.use(
    http.post(apiUrl + "/auth/restore", () => HttpResponse.json({ success: true, token, user: profile })),
    http.get(apiUrl + "/profile", () => HttpResponse.json({ success: true, profile })),
    http.get(apiUrl + "/profile/cv/status", () => HttpResponse.json({ success: true, uploaded: true })),
    http.get(apiUrl + "/profile/cv", ({ request }) => {
      expect(request.headers.get("Authorization")).toBe("Bearer " + token);
      return new HttpResponse("%PDF-1.4", { headers: { "Content-Type": "application/pdf" } });
    }),
  );
  window.history.replaceState(null, "", "/profile");
  render(<App />);
  await screen.findByRole("button", { name: "Download CV" });
  expect(screen.getByRole("button", { name: "Delete CV" })).toBeVisible();
  await checkCvPreview(userEvent.setup(), "Profile CV");
});

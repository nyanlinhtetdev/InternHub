import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, test } from "vitest";
import ApplyButton from "./ApplyButton";

function renderButton(props: Parameters<typeof ApplyButton>[0]) {
  render(
    <MemoryRouter>
      <ApplyButton {...props} />
    </MemoryRouter>
  );
}

test("renders external link for listings with sourceUrl", () => {
  renderButton({
    item: {
      id: 5,
      sourceUrl: "https://external.example/job",
      status: "APPROVED",
      available: true,
    },
  });
  const link = screen.getByRole("link", { name: /apply at source/i });
  expect(link).toHaveAttribute("href", "https://external.example/job");
  expect(link).toHaveAttribute("target", "_blank");
});

test("renders internal apply link for active internal listings", () => {
  renderButton({
    item: { id: 12, status: "APPROVED", available: true },
  });
  expect(screen.getByRole("link", { name: /apply now/i })).toHaveAttribute(
    "href",
    "/internships/12/apply"
  );
});

test("renders applied status link when user already applied", () => {
  renderButton({
    item: { id: 12, status: "APPROVED", available: true },
    existingApplication: { id: 44, status: "SELECTED" },
  });
  const link = screen.getByRole("link", { name: /applied · selected/i });
  expect(link).toHaveAttribute("href", "/applications/44");
});

test("renders disabled button for closed or unavailable listings", () => {
  renderButton({
    item: { id: 12, status: "CLOSED", available: false },
  });
  expect(screen.getByRole("button", { name: /applications closed/i })).toBeDisabled();
});

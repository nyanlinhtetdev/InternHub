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

test.each([
  ["https://example.test/apply", "https://example.test/apply"],
  ["apply@example.test", "mailto:apply@example.test"],
  ["+95 123 4567", "tel:+951234567"],
])("curated destination %s stays distinct from source", (contact, href) => {
  renderButton({ item: { id: 5, status: "APPROVED", available: true, sourceUrl: "https://example.test/source",
    applicationLinkOrContact: contact } });
  expect(screen.getByRole("link")).toHaveAttribute("href", href);
});

test.each(["CLOSED", "APPROVED"])("unavailable %s listing offers no external action", status => {
  renderButton({ item: { id: 5, status, available: false, sourceUrl: "https://example.test/source",
    applicationLinkOrContact: "https://example.test/apply" } });
  expect(screen.queryByRole("link")).toBeNull();
  expect(screen.getByRole("button")).toBeDisabled();
});

test("unsafe contact cannot redirect to source or internal submission", () => {
  renderButton({ item: { id: 5, status: "APPROVED", available: true, sourceUrl: "https://example.test/source",
    applicationLinkOrContact: "javascript:alert(1)" } });
  expect(screen.queryByRole("link")).toBeNull();
});

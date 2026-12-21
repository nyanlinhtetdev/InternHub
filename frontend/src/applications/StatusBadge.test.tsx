import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import StatusBadge from "./StatusBadge";

test.each([
  ["SUBMITTED", "Submitted"],
  ["SELECTED", "Selected"],
  ["REJECTED", "Rejected"],
] as const)("renders %s badge as %s", (status, label) => {
  render(<StatusBadge status={status} />);
  expect(screen.getByText(label)).toBeInTheDocument();
});

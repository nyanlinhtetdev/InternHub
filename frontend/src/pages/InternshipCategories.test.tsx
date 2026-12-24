import { expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import LandingExperience from "./LandingExperience";

it("shows eight categories and the restored app feature overview", () => {
  render(<MemoryRouter><LandingExperience header={<header>InternHub</header>} /></MemoryRouter>);
  const categories = screen.getByRole("region", { name: "Choose your category" });
  expect(categories.closest(".ih-landing-overview")).not.toBeNull();
  expect(within(categories).getAllByRole("link")).toHaveLength(8);
  expect(screen.getAllByText("Tech")).toHaveLength(2);
  expect(screen.getAllByText("Business")).toHaveLength(3);
  expect(screen.getByRole("heading", { name: "Find & save internships" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Apply & follow your progress" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Prepare for what’s next" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Explore Software Development" })).toHaveAttribute("href", "/internships?title=Developer");
  expect(screen.getByRole("link", { name: "Explore Business Development" })).toHaveAttribute("href", "/internships?title=Business+Development");
  expect(screen.getByRole("link", { name: "Explore Engineering" })).toHaveAttribute("href", "/internships?title=Engineer");
  expect(screen.getByRole("link", { name: "Explore Design" })).toHaveAttribute("href", "/internships?title=Design");
  expect(screen.getByRole("link", { name: "Explore Education" })).toHaveAttribute("href", "/internships?title=Education");
});

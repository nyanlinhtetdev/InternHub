import { beforeEach, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import LandingExperience from "./LandingExperience";

beforeEach(() => localStorage.clear());
const showLanding = () => render(<MemoryRouter><LandingExperience header={<header>InternHub</header>} /></MemoryRouter>);

it("defaults to Christmax, remembers turning it off, and keeps signup usable", async () => {
  const user = userEvent.setup();
  const view = showLanding();
  expect(screen.getByRole("switch", { name: "Christmax mode" })).toBeChecked();
  expect(view.container.querySelectorAll(".ih-landing-snow i")).toHaveLength(120);
  expect(screen.getByRole("link", { name: "Create account" })).toHaveAttribute("href", "/register");
  expect(screen.getByRole("link", { name: "Log in to find internships" })).toHaveAttribute("href", "/login");
  await user.click(screen.getByRole("switch"));
  expect(view.container.querySelector(".ih-landing-art")).not.toBeInTheDocument();
  expect(view.container.querySelector(".ih-landing-snow")).not.toBeInTheDocument();
  view.unmount();
  showLanding();
  expect(screen.getByRole("switch")).not.toBeChecked();
  await user.click(screen.getByRole("switch"));
  expect(screen.getByRole("switch")).toBeChecked();
});

it("allows switching when browser storage is unavailable", async () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("Blocked"); });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("Blocked"); });
  showLanding();
  await userEvent.click(screen.getByRole("switch"));
  expect(screen.getByRole("switch")).not.toBeChecked();
});

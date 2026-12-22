import { screen } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { expect, vi } from "vitest";

export async function checkCvPreview(user: UserEvent, title: string) {
  // jsdom does not implement the native dialog methods.
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) { this.open = true; },
    close(this: HTMLDialogElement) { this.open = false; },
  });
  const create = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:preview");
  const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  try {
    await user.click(screen.getByRole("button", { name: /view cv/i }));
    expect(await screen.findByTitle(title)).toHaveAttribute("src", "blob:preview");
    await user.click(screen.getByRole("button", { name: /close preview/i }));
    expect(revoke).toHaveBeenCalledWith("blob:preview");
  } finally {
    create.mockRestore();
    revoke.mockRestore();
    Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
    Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
  }
}

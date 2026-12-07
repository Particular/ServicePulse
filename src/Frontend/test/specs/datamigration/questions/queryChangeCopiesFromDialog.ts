import { screen, within } from "@testing-library/vue";

export function queryChangeCopiesFromDialog() {
  const dialog = screen.queryByRole("dialog", { name: /: change how far back to copy$/ });
  if (!dialog) {
    return null;
  }

  const footer = dialog.querySelector(".modal-footer") as HTMLElement;
  const primary = within(footer).queryByRole("button", { name: /^Change date/ }) as HTMLButtonElement | null;

  return {
    title: within(dialog).getByRole("heading", { level: 3 }).textContent!.trim(),
    whatHappens: [...dialog.querySelectorAll(".what-happens p")].map((line) => line.textContent!.trim()),
    error: dialog.querySelector(".dialog-error")?.textContent?.trim() ?? "",
    notice: dialog.querySelector(".changed-notice")?.textContent?.trim() ?? "",
    offersNoStartDate: within(dialog).queryByRole("radio", { name: "No start date: everything RavenDB still holds" }) !== null,
    hasDateInput: within(dialog).queryByLabelText(/^Date \(/) !== null,
    primary: primary ? { label: primary.textContent!.trim(), disabled: primary.disabled } : null,
    footerButtons: within(footer)
      .queryAllByRole("button")
      .map((button) => button.textContent!.trim()),
  };
}

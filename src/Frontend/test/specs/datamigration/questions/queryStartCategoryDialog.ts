import { screen, within } from "@testing-library/vue";

export function queryStartCategoryDialog() {
  const dialog = screen.queryByRole("dialog", { name: /: start copying$/ });
  if (!dialog) {
    return null;
  }

  const footer = dialog.querySelector(".modal-footer") as HTMLElement;
  const day = within(dialog).queryByLabelText<HTMLInputElement>(/^Copy records from \(/);

  return {
    day: day ? { value: day.value, min: day.min, max: day.max, input: day } : null,
    whatHappens: [...dialog.querySelectorAll(".what-happens p")].map((line) => line.textContent!.trim()),
    error: dialog.querySelector(".dialog-error")?.textContent?.trim() ?? "",
    footerButtons: within(footer)
      .queryAllByRole("button")
      .map((button) => button.textContent!.trim()),
  };
}

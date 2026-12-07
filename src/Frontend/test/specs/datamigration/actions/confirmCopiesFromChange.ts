import { screen, within } from "@testing-library/vue";
import userEvent from "@testing-library/user-event";

export async function confirmCopiesFromChange() {
  const dialog = screen.getByRole("dialog", { name: /: change how far back to copy$/ });
  await userEvent.click(within(dialog).getByRole("button", { name: /^Change date/ }));
}

import { screen, within } from "@testing-library/vue";
import userEvent from "@testing-library/user-event";

export async function openCancelDialog() {
  await userEvent.click(await screen.findByRole("button", { name: "Cancel migration" }));
  return screen.getByRole("dialog", { name: "Cancel the data migration?" });
}

export async function confirmCancel() {
  const dialog = await openCancelDialog();
  await userEvent.click(within(dialog).getByRole("button", { name: "Yes" }));
}

export async function declineCancel() {
  const dialog = await openCancelDialog();
  await userEvent.click(within(dialog).getByRole("button", { name: "No" }));
}

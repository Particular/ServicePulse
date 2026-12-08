import { screen, within } from "@testing-library/vue";
import userEvent from "@testing-library/user-event";

export async function openCancelConfirmation() {
  await userEvent.click(await screen.findByRole("button", { name: "Cancel migration" }));
  return screen.getByRole("group", { name: "Cancel the data migration?" });
}

export async function confirmCancel() {
  const panel = await openCancelConfirmation();
  await userEvent.click(within(panel).getByRole("button", { name: "Yes, cancel the migration" }));
}

export async function declineCancel() {
  const panel = await openCancelConfirmation();
  await userEvent.click(within(panel).getByRole("button", { name: "Keep migrating" }));
}

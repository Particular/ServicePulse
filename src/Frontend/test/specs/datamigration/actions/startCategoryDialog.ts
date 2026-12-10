import { fireEvent, screen, within } from "@testing-library/vue";
import userEvent from "@testing-library/user-event";
import { startCategory } from "./categoryActions";

export async function openStartDialog(categoryName: string) {
  await startCategory(categoryName);
  await screen.findByRole("dialog", { name: `${categoryName}: start copying` });
}

export async function pickStartDay(day: string) {
  await fireEvent.update(screen.getByLabelText(/^Copy records from \(/), day);
}

function startDialog() {
  return screen.getByRole("dialog", { name: /: start copying$/ });
}

export async function confirmStart() {
  await userEvent.click(within(startDialog()).getByRole("button", { name: "Start copying" }));
}

export async function declineStart() {
  await userEvent.click(within(startDialog()).getByRole("button", { name: "Don't start" }));
}

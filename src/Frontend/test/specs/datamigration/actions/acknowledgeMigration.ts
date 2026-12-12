import { screen, within } from "@testing-library/vue";
import userEvent from "@testing-library/user-event";

export async function openAcknowledgeConfirmation() {
  await userEvent.click(await screen.findByRole("button", { name: "Acknowledge" }));
  return screen.getByRole("group", { name: "Acknowledge the migration?" });
}

export async function confirmAcknowledge() {
  const panel = await openAcknowledgeConfirmation();
  await userEvent.click(within(panel).getByRole("button", { name: "Yes, acknowledge it" }));
}

export async function declineAcknowledge() {
  const panel = await openAcknowledgeConfirmation();
  await userEvent.click(within(panel).getByRole("button", { name: "Not yet" }));
}

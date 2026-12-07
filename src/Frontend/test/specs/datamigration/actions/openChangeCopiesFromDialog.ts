import { screen } from "@testing-library/vue";
import userEvent from "@testing-library/user-event";

export async function openChangeCopiesFromDialog(categoryName: string) {
  await userEvent.click(await screen.findByRole("button", { name: `Change date for ${categoryName}` }));
  await screen.findByRole("dialog", { name: `${categoryName}: change how far back to copy` });
}

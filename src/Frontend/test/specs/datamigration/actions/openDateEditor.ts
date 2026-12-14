import { screen } from "@testing-library/vue";
import userEvent from "@testing-library/user-event";

export async function openDateEditor(categoryName: string) {
  await userEvent.click(await screen.findByRole("button", { name: `Change date for ${categoryName}` }));
  await screen.findByLabelText(new RegExp(`^Start date for ${categoryName} \\(`));
}

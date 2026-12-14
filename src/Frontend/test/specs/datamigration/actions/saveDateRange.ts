import { screen } from "@testing-library/vue";
import userEvent from "@testing-library/user-event";

export async function saveDateRange() {
  await userEvent.click(screen.getByRole("button", { name: /^Save/ }));
}

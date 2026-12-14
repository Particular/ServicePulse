import { screen } from "@testing-library/vue";
import userEvent from "@testing-library/user-event";

export async function followBannerLink() {
  await userEvent.click(await screen.findByRole("link", { name: "View data migration" }));
}

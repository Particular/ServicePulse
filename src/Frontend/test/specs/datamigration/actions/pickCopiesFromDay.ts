import { fireEvent, screen } from "@testing-library/vue";
import userEvent from "@testing-library/user-event";

export async function pickCopiesFromDay(day: string) {
  await fireEvent.update(screen.getByLabelText(/^Start date for /), day);
}

export async function pickAllData() {
  await userEvent.click(screen.getByRole("checkbox", { name: "All data" }));
}

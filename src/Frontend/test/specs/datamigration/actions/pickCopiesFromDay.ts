import { fireEvent, screen } from "@testing-library/vue";
import userEvent from "@testing-library/user-event";

export async function pickCopiesFromDay(day: string) {
  await fireEvent.update(screen.getByLabelText(/^Date \(/), day);
}

export async function pickNoStartDate() {
  await userEvent.click(screen.getByRole("radio", { name: "No start date: everything RavenDB still holds" }));
}

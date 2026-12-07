import { screen, within } from "@testing-library/vue";
import userEvent from "@testing-library/user-event";

async function clickCategoryButton(text: string, categoryName: string) {
  await userEvent.click(await screen.findByRole("button", { name: `${text} ${categoryName}` }));
}

export const startCategory = (categoryName: string) => clickCategoryButton("Start", categoryName);
export const pauseCategory = (categoryName: string) => clickCategoryButton("Pause", categoryName);
export const resumeCategory = (categoryName: string) => clickCategoryButton("Resume", categoryName);
export const retryCategory = (categoryName: string) => clickCategoryButton("Retry", categoryName);

export async function openAbandonDialog(categoryName: string) {
  await clickCategoryButton("Abandon", categoryName);
  return screen.getByRole("dialog", { name: `Abandon ${categoryName}?` });
}

export async function confirmAbandon(categoryName: string) {
  const dialog = await openAbandonDialog(categoryName);
  await userEvent.click(within(dialog).getByRole("button", { name: "Yes" }));
}

export async function declineAbandon(categoryName: string) {
  const dialog = await openAbandonDialog(categoryName);
  await userEvent.click(within(dialog).getByRole("button", { name: "No" }));
}

import { screen, within } from "@testing-library/vue";
import userEvent from "@testing-library/user-event";

async function clickCategoryButton(text: string, categoryName: string) {
  await userEvent.click(await screen.findByRole("button", { name: `${text} ${categoryName}` }));
}

export const startCategory = (categoryName: string) => clickCategoryButton("Start", categoryName);
export const pauseCategory = (categoryName: string) => clickCategoryButton("Pause", categoryName);
export const resumeCategory = (categoryName: string) => clickCategoryButton("Resume", categoryName);
export const retryCategory = (categoryName: string) => clickCategoryButton("Retry", categoryName);

export async function openAbandonConfirmation(categoryName: string) {
  await clickCategoryButton("Abandon", categoryName);
  return screen.getByRole("group", { name: `Abandon ${categoryName}?` });
}

export async function confirmAbandon(categoryName: string) {
  const panel = await openAbandonConfirmation(categoryName);
  await userEvent.click(within(panel).getByRole("button", { name: "Yes, abandon it" }));
}

export async function declineAbandon(categoryName: string) {
  const panel = await openAbandonConfirmation(categoryName);
  await userEvent.click(within(panel).getByRole("button", { name: "Don't abandon" }));
}

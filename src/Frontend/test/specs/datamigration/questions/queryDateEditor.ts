import { screen, within } from "@testing-library/vue";

export async function queryDateEditor(name: string) {
  const card = await screen.findByRole("article", { name });
  const input = within(card).queryByLabelText(new RegExp(`^Start date for ${name} \\(`)) as HTMLInputElement | null;
  if (!input) {
    return null;
  }

  const save = within(card).getByRole("button", { name: /^Save/ }) as HTMLButtonElement;

  return {
    day: input.value,
    error: card.querySelector(".copies-from-hint")?.textContent?.trim() ?? "",
    offersAllData: within(card).queryByRole("checkbox", { name: "All data" }) !== null,
    save: { label: save.textContent!.trim(), disabled: save.disabled },
  };
}

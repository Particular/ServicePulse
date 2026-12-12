import { screen, within } from "@testing-library/vue";

export async function queryCategoryCard(name: string) {
  const card = await screen.findByRole("article", { name });
  const progressBar = within(card).queryByRole("progressbar");
  const counts = Object.fromEntries([...card.querySelectorAll(".counts > div")].map((count) => [count.querySelector("dt")!.textContent!.trim(), count.querySelector("dd")!.textContent!.trim()]));

  return {
    heading: within(card).getByRole("heading", { level: 3 }),
    state: card.querySelector(".state-badge")?.textContent?.trim() ?? "",
    actions: [...card.querySelectorAll<HTMLButtonElement>(".category-actions button")].map((button) => ({ name: button.textContent!.trim(), disabled: button.disabled })),
    note: card.querySelector(".category-note")?.textContent?.trim() ?? null,
    progress: progressBar ? { now: progressBar.getAttribute("aria-valuenow"), max: progressBar.getAttribute("aria-valuemax"), text: progressBar.getAttribute("aria-valuetext") } : null,
    timeLeft: card.querySelector(".time-left")?.textContent?.trim() ?? null,
    counts,
  };
}

export async function queryCategoryActionNames(name: string) {
  return (await queryCategoryCard(name)).actions.map((action) => action.name);
}

export function queryCategoryCardNames() {
  return screen.queryAllByRole("article").map((card) => card.querySelector("h3")?.textContent?.trim() ?? "");
}

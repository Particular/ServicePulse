import { screen, within } from "@testing-library/vue";

function rowValue(card: HTMLElement, term: string) {
  const definition = [...card.querySelectorAll(".copies-from dt")].find((element) => element.textContent?.trim() === term);
  return definition?.nextElementSibling?.querySelector("span")?.textContent?.replace(/\s+/g, " ").trim() ?? null;
}

export async function queryCategoryCopiesFrom(name: string) {
  const card = await screen.findByRole("article", { name });

  return {
    hasSection: card.querySelector(".copies-from") !== null,
    copiesFrom: rowValue(card, "Copies from"),
    progress: card.querySelector(".progress-sentence")?.textContent?.replace(/\s+/g, " ").trim() ?? null,
    notes: [...card.querySelectorAll(".copies-from-note")].map((note) => note.textContent!.trim()),
    canChange: within(card).queryByRole("button", { name: `Change date for ${name}` }) !== null,
  };
}

export function queryChangeDateButtons() {
  return screen.queryAllByRole("button", { name: /^Change date for / });
}

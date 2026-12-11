import { screen, within } from "@testing-library/vue";

function rowValue(card: HTMLElement, term: string) {
  const definition = [...card.querySelectorAll(".copies-from dt")].find((element) => element.textContent?.trim() === term);
  const value = definition?.nextElementSibling?.querySelector("span");
  if (!value) {
    return null;
  }
  const visible = value.cloneNode(true) as Element;
  visible.querySelectorAll(".visually-hidden").forEach((hidden) => hidden.remove());
  return visible.textContent!.replace(/\s+/g, " ").trim();
}

export async function queryCategoryCopiesFrom(name: string) {
  const card = await screen.findByRole("article", { name });

  return {
    hasSection: card.querySelector(".copies-from") !== null,
    copiesFrom: rowValue(card, "Date range"),
    progress: card.querySelector(".progress-sentence")?.textContent?.replace(/\s+/g, " ").trim() ?? null,
    notes: [...card.querySelectorAll(".copies-from-note")].map((note) => note.textContent!.trim()),
    canChange: within(card).queryByRole("button", { name: `Change date for ${name}` }) !== null,
  };
}

export function queryChangeDateButtons() {
  return screen.queryAllByRole("button", { name: /^Change date for / });
}

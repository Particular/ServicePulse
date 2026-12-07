import { screen, within } from "@testing-library/vue";

export async function queryMigrationOverview() {
  const phaseLine = await screen.findByRole("heading", { level: 2, name: (_name, element) => element.id === "migration-phase" });
  const overview = phaseLine.closest("section")!;

  return {
    phase: phaseLine.textContent!.trim(),
    phaseLine,
    details: [...overview.querySelectorAll(".phase-detail")].map((detail) => detail.textContent!.replace(/\s+/g, " ").trim()),
    meta: [...overview.querySelectorAll(".phase-meta > span")].map((item) => item.textContent!.replace(/\s+/g, " ").trim()),
    actions: within(overview)
      .queryAllByRole("button")
      .map((button) => ({ name: button.textContent!.trim(), disabled: (button as HTMLButtonElement).disabled })),
  };
}

export async function queryBackgroundCopySummary() {
  const heading = await screen.findByRole("heading", { level: 2, name: (_name, element) => element.id === "background-copy-heading" });
  return heading.querySelector(".section-summary")!.textContent!.trim();
}

export async function queryCancelSection() {
  const section = (await screen.findByRole("heading", { level: 2, name: "Cancel the migration" })).closest("section")!;
  const button = within(section).queryByRole("button", { name: "Cancel migration" }) as HTMLButtonElement | null;

  return {
    texts: [...section.querySelectorAll("p")].map((text) => text.textContent!.replace(/\s+/g, " ").trim()),
    button: button ? { name: button.textContent!.trim(), disabled: button.disabled } : null,
  };
}

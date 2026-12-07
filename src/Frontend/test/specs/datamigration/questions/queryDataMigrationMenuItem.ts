import { screen, within } from "@testing-library/vue";

export async function queryDataMigrationMenuItem() {
  const navBar = await screen.findByRole("navigation");
  const menuItem = within(navBar).queryByRole("link", { name: "Data migration" });
  if (!menuItem) {
    return null;
  }

  const mark = menuItem.querySelector(".tooltip-target svg");
  return {
    href: menuItem.getAttribute("href"),
    state: menuItem.querySelector(`#${menuItem.getAttribute("aria-describedby")}`)?.textContent ?? "",
    mark: mark?.classList.contains("warning") ? "warning" : mark?.classList.contains("info") ? "info" : null,
  };
}

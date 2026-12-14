import { screen } from "@testing-library/vue";

export function queryToasts() {
  return screen
    .queryAllByRole("alert")
    .filter((alert) => alert.closest(".toast-stack") !== null)
    .map((alert) => ({
      title: alert.querySelector(".toast-title")?.textContent?.trim() ?? "",
      message: alert.querySelector(".toast-message > div:not(.toast-actions)")?.textContent?.trim() ?? "",
    }));
}

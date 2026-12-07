import { screen } from "@testing-library/vue";

export function queryToasts() {
  return screen
    .queryAllByRole("alert")
    .filter((alert) => alert.closest(".Vue-Toastification__toast") !== null)
    .map((alert) => ({
      title: alert.querySelector(".toast-message strong")?.textContent?.trim() ?? "",
      message: alert.querySelector(".toast-message > span")?.textContent?.trim() ?? "",
    }));
}

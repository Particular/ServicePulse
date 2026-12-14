import { within } from "@testing-library/vue";

export function queryDashboardBanner() {
  const region = document.querySelector<HTMLElement>(".data-migration-banner");
  if (!region) {
    return null;
  }

  const banner = region.querySelector<HTMLElement>(".capability-banner");
  return {
    isLiveRegion: region.getAttribute("role") === "status",
    isShown: banner !== null,
    title: banner?.querySelector("strong")?.textContent ?? "",
    description: banner?.querySelector("p")?.textContent ?? "",
    severity: banner?.classList.contains("banner-warning") ? "warning" : banner ? "info" : null,
    link: banner ? within(banner).queryByRole("link", { name: "View data migration" }) : null,
  };
}

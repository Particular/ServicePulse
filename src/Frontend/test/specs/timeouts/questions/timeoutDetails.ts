import { screen, within } from "@testing-library/vue";

export const detailsPanel = () => screen.getByRole("region", { name: "timeout-details" });
export const payloadRegion = () => screen.getByRole("region", { name: "timeout-payload" });
export const historyEntries = () => within(screen.getByRole("region", { name: "timeout-history" })).queryAllByRole("listitem");
export const actionsRegion = () => screen.getByRole("region", { name: "timeout-actions" });
export const actionButton = (name: string) => within(actionsRegion()).getByRole("button", { name });
export const noticeText = () => screen.queryByLabelText("timeout-notice")?.textContent?.replace(/\s+/g, " ").trim();
export const restrictions = () => within(actionsRegion()).queryByRole("list", { name: "action-restrictions" });
export const dueInput = () => within(actionsRegion()).getByLabelText("New due date and time (UTC)") as HTMLInputElement;

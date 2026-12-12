import { screen } from "@testing-library/vue";

export const timeoutRows = () => screen.queryAllByRole("row", { name: "timeout-row" });
export const timeoutTab = (name: RegExp | string) => screen.getByRole("tab", { name });
export const endpointFilter = () => screen.getByRole("combobox", { name: "Filter by endpoint" });
export const sagaTypeFilter = () => screen.getByRole("combobox", { name: "Filter by saga type" });
export const timeoutTypeFilter = () => screen.getByRole("searchbox", { name: "Filter by timeout type" });
export const timeoutsCount = () => screen.queryByLabelText("timeouts-count")?.textContent?.trim();
export const timeoutGroups = () => screen.queryByRole("list", { name: "timeout-groups" });

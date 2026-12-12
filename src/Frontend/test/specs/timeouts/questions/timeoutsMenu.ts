import { screen } from "@testing-library/vue";

export const timeoutsMenuItem = () => screen.queryByRole("link", { name: /Timeouts/ });

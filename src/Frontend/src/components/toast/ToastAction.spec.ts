import { describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/vue";
import { RouterLinkStub } from "@vue/test-utils";
import ToastAction from "./ToastAction.vue";

describe("ToastAction", () => {
  test("renders a route as a link", () => {
    render(ToastAction, { props: { to: "/configuration" }, slots: { default: "Settings" }, global: { stubs: { RouterLink: RouterLinkStub } } });

    expect(screen.getByText("Settings").closest("a")).toBeInTheDocument();
  });

  test("renders a URL as a link", () => {
    render(ToastAction, { props: { href: "https://particular.net" }, slots: { default: "Support" } });

    expect(screen.getByRole("link", { name: "Support" })).toHaveAttribute("href", "https://particular.net");
  });

  test("renders a button that calls its click handler when it has no route or URL", async () => {
    const onClick = vi.fn();
    render(ToastAction, { props: { primary: true }, attrs: { onClick }, slots: { default: "Retry" } });

    const retry = screen.getByRole("button", { name: "Retry" });
    await fireEvent.click(retry);

    expect(retry).toHaveAttribute("type", "button");
    expect(retry).toHaveClass("toast-action-primary");
    expect(onClick).toHaveBeenCalledOnce();
  });
});

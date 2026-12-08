import { describe, expect, test, vi } from "vitest";
import { render, screen, userEvent } from "@component-test-utils";
import { createMemoryHistory, createRouter } from "vue-router";
import { h } from "vue";
import PageBanner from "@/components/PageBanner.vue";

const message = { title: "Data migration in progress", description: "1 of 2 categories done." };

function makeRouter() {
  const page = { render: () => h("div") };
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", component: page },
      { path: "/data-migration", component: page },
    ],
  });
}

describe("PageBanner", () => {
  test("renders the title and description as an info banner without a role by default", () => {
    const { container } = render(PageBanner, { props: { message } });

    expect(screen.getByText("Data migration in progress")).toBeInTheDocument();
    expect(screen.getByText("1 of 2 categories done.")).toBeInTheDocument();
    const banner = container.querySelector(".capability-banner");
    expect(banner).toHaveClass("banner-info");
    expect(banner).not.toHaveAttribute("role");
    expect(container.querySelector('[data-icon="circle-info"]')).not.toBeNull();
  });

  test("swaps the icon and the accent for a warning", () => {
    const { container } = render(PageBanner, { props: { message, severity: "warning" } });

    expect(container.querySelector(".capability-banner")).toHaveClass("banner-warning");
    expect(container.querySelector('[data-icon="triangle-exclamation"]')).not.toBeNull();
    expect(container.querySelector('[data-icon="circle-info"]')).toBeNull();
  });

  test("passes a role attribute through to the root", () => {
    const { container } = render(PageBanner, { props: { message }, attrs: { role: "status" } });

    expect(container.querySelector(".capability-banner")).toHaveAttribute("role", "status");
  });

  test("emits the action from the default button", async () => {
    const onAction = vi.fn();
    render(PageBanner, { props: { message, showAction: true, onAction } });

    await userEvent.setup().click(screen.getByRole("button", { name: "Get Started" }));

    expect(onAction).toHaveBeenCalledTimes(1);
  });

  test("renders the action as a router link when actionTo is set", async () => {
    const router = makeRouter();
    await router.push("/");
    render(PageBanner, { props: { message, showAction: true, actionLabel: "View migration", actionTo: "/data-migration" }, global: { plugins: [router] } });

    const link = screen.getByRole("link", { name: "View migration" });
    expect(link).toHaveAttribute("href", "/data-migration");
    expect(link).toHaveClass("banner-link");
    expect(screen.queryByRole("button", { name: "View migration" })).not.toBeInTheDocument();
  });

  test("renders the action as a router link for a route location object", async () => {
    const router = makeRouter();
    await router.push("/");
    render(PageBanner, { props: { message, showAction: true, actionLabel: "View migration", actionTo: { path: "/data-migration", query: { tab: "categories" } } }, global: { plugins: [router] } });

    expect(screen.getByRole("link", { name: "View migration" })).toHaveAttribute("href", "/data-migration?tab=categories");
  });

  test("renders the action as an external link when actionUrl is set", () => {
    render(PageBanner, { props: { message, showAction: true, actionLabel: "Read more", actionUrl: "https://docs.particular.net/servicecontrol/" } });

    const link = screen.getByRole("link", { name: "Read more" });
    expect(link).toHaveAttribute("href", "https://docs.particular.net/servicecontrol/");
    expect(link).toHaveAttribute("target", "_blank");
  });

  test("renders no action without showAction", () => {
    render(PageBanner, { props: { message, actionTo: "/data-migration" } });

    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  test("emits dismiss when dismissible", async () => {
    const onDismiss = vi.fn();
    render(PageBanner, { props: { message, dismissible: true, onDismiss } });

    await userEvent.setup().click(screen.getByRole("button", { name: "Dismiss" }));

    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

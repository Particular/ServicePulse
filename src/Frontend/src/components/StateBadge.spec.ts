import { describe, expect, test, vi } from "vitest";
import { render, screen, userEvent } from "@component-test-utils";
import StateBadge, { type StateBadgeVariant } from "@/components/StateBadge.vue";

describe("StateBadge", () => {
  test.each<[StateBadgeVariant, string]>([
    ["healthy", "Healthy"],
    ["degraded", "Degraded"],
    ["unavailable", "Unavailable"],
    ["notStarted", "Not started"],
    ["copying", "Copying"],
    ["waiting", "Waiting"],
    ["done", "Done"],
    ["failed", "Failed"],
    ["abandoned", "Abandoned"],
    ["paused", "Paused"],
  ])("renders the %s variant as a text pill", (variant, label) => {
    render(StateBadge, { props: { variant, label } });

    const badge = screen.getByText(label).closest(".state-badge")!;
    expect(badge.tagName).toBe("SPAN");
    expect(badge).toHaveClass("state-badge", variant);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  test("renders a toggle button that reports its expanded state and the region it controls", async () => {
    const onToggle = vi.fn();
    render(StateBadge, { props: { variant: "degraded", label: "Degraded", as: "button", expanded: false, controls: "primary-details", onToggle } });

    const button = screen.getByRole("button", { name: "Degraded" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveAttribute("aria-controls", "primary-details");

    await userEvent.setup().click(button);

    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  test("marks an expanded toggle button", () => {
    const { container } = render(StateBadge, { props: { variant: "healthy", label: "Healthy", as: "button", expanded: true, controls: "primary-details" } });

    expect(screen.getByRole("button", { name: "Healthy" })).toHaveAttribute("aria-expanded", "true");
    expect(container.querySelector(".state-badge-chevron")).toHaveClass("expanded");
  });
});

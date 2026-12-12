import { describe, expect, test } from "vitest";
import { render, screen } from "@component-test-utils";
import ProgressBar from "@/components/ProgressBar.vue";

describe("ProgressBar", () => {
  test("exposes the progress through ARIA attributes", () => {
    render(ProgressBar, { props: { value: 64283, max: 1900000, label: "Archived and resolved failed messages progress" } });

    const bar = screen.getByRole("progressbar", { name: "Archived and resolved failed messages progress" });
    expect(bar).toHaveAttribute("aria-valuemin", "0");
    expect(bar).toHaveAttribute("aria-valuemax", "1900000");
    expect(bar).toHaveAttribute("aria-valuenow", "64283");
    expect(bar).toHaveAttribute("aria-valuetext", "3%");
  });

  test("uses the given value text", () => {
    render(ProgressBar, { props: { value: 3, max: 100, label: "Event log progress", valueText: "3% copied" } });

    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuetext", "3% copied");
  });

  test("clamps a value above the maximum", () => {
    const { container } = render(ProgressBar, { props: { value: 150, max: 100, label: "Event log progress" } });

    const bar = screen.getByRole("progressbar");
    expect(bar).toHaveAttribute("aria-valuenow", "100");
    expect(bar).toHaveAttribute("aria-valuetext", "100%");
    expect(container.querySelector<HTMLElement>(".progress-bar")?.style.width).toBe("100%");
  });

  test("clamps a negative value to zero", () => {
    const { container } = render(ProgressBar, { props: { value: -5, max: 100, label: "Event log progress" } });

    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
    expect(container.querySelector<HTMLElement>(".progress-bar")?.style.width).toBe("0%");
  });

  test("falls back to a maximum of 100 when the maximum is not positive", () => {
    render(ProgressBar, { props: { value: 40, max: 0, label: "Event log progress" } });

    const bar = screen.getByRole("progressbar");
    expect(bar).toHaveAttribute("aria-valuemax", "100");
    expect(bar).toHaveAttribute("aria-valuenow", "40");
  });
});

import { describe, expect, test, vi } from "vitest";
import { render, screen } from "@component-test-utils";
import { defineComponent, h } from "vue";
import PlatformHealthMenuItem from "@/components/platformhealth/PlatformHealthMenuItem.vue";

const store = await vi.hoisted(async () => {
  const { ref } = await import("vue");
  return {
    severity: ref<"danger" | "warning" | "none">("none"),
    outdatedOnly: ref(false),
  };
});

vi.mock("@/composables/usePlatformHealthStoreAutoRefresh", () => ({
  default: () => ({
    store,
  }),
}));

const RouterLinkAnchor = defineComponent({
  props: { to: { type: String, required: true } },
  setup(props, { slots }) {
    return () => h("a", { href: props.to }, slots.default?.());
  },
});

describe("PlatformHealthMenuItem", () => {
  test("shows a no-issues tooltip when there are no issues", () => {
    store.severity.value = "none";
    store.outdatedOnly.value = false;

    renderMenuItem();

    const tooltipTarget = document.querySelector(".tooltip-target");

    expect(tooltipTarget).toHaveAttribute("title", "");
    expect(tooltipTarget).toHaveAttribute("data-tooltip", "Platform health: No issues detected.");
  });

  test("shows a white info exclamation and outdated tooltip when instances are only outdated", () => {
    store.severity.value = "none";
    store.outdatedOnly.value = true;

    const { container } = renderMenuItem();

    expect(screen.getByText(/Platform health/i)).toBeInTheDocument();
    const tooltipTarget = document.querySelector(".tooltip-target");

    expect(tooltipTarget).toHaveAttribute("title", "");
    expect(tooltipTarget).toHaveAttribute("data-tooltip", "Platform health: Update available. One or more platform instances are out of date.");
    expect(container.querySelector(".info")).not.toBeNull();
  });

  test("shows a warning tooltip when instances are degraded", () => {
    store.severity.value = "warning";
    store.outdatedOnly.value = false;

    const { container } = renderMenuItem();

    const tooltipTarget = document.querySelector(".tooltip-target");

    expect(tooltipTarget).toHaveAttribute("title", "");
    expect(tooltipTarget).toHaveAttribute("data-tooltip", "Platform health: Attention needed. One or more platform instances are degraded.");
    expect(container.querySelector(".warning")).not.toBeNull();
  });

  test("shows a danger tooltip when platform instances are unavailable", () => {
    store.severity.value = "danger";
    store.outdatedOnly.value = true;

    const { container } = renderMenuItem();

    const tooltipTarget = document.querySelector(".tooltip-target");

    expect(tooltipTarget).toHaveAttribute("title", "");
    expect(tooltipTarget).toHaveAttribute("data-tooltip", "Platform health: Action required. One or more platform instances are unavailable.");
    expect(container.querySelector(".danger")).not.toBeNull();
  });

  test("describes the state in text so the mark has an accessible equivalent", () => {
    store.severity.value = "warning";
    store.outdatedOnly.value = false;

    renderMenuItem();

    const link = screen.getByRole("link", { name: "Platform health" });

    expect(link).toHaveAccessibleDescription("Attention needed. One or more platform instances are degraded.");
  });
});

function renderMenuItem() {
  return render(PlatformHealthMenuItem, {
    global: {
      directives: {
        tippy: {
          mounted(el, binding) {
            el.setAttribute("data-tooltip", String(binding.value));
          },
          updated(el, binding) {
            el.setAttribute("data-tooltip", String(binding.value));
          },
        },
      },
      stubs: {
        RouterLink: RouterLinkAnchor,
      },
    },
  });
}

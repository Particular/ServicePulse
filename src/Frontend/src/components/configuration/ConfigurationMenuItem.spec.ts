import { beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen } from "@component-test-utils";
import { defineComponent, h, ref, type Ref } from "vue";
import { createPinia, setActivePinia } from "pinia";
import ConfigurationMenuItem from "@/components/configuration/ConfigurationMenuItem.vue";
import { useLicenseStore } from "@/stores/LicenseStore";
import { LicenseWarningLevel } from "@/composables/LicenseStatus";

const state = vi.hoisted(() => ({}) as { hasErrors: Ref<boolean>; displayConnectionsWarning: Ref<boolean> });

vi.mock("@/composables/useThroughputStoreAutoRefresh", () => ({
  default: () => ({ store: { hasErrors: state.hasErrors } }),
}));

vi.mock("@/composables/useConnectionsAndStatsAutoRefresh", () => ({
  default: () => ({ store: { displayConnectionsWarning: state.displayConnectionsWarning } }),
}));

const RouterLinkAnchor = defineComponent({
  props: { to: { type: String, required: true } },
  setup(props, { slots }) {
    return () => h("a", { href: props.to }, slots.default?.());
  },
});

function renderMenuItem({ licenseWarning = LicenseWarningLevel.None, connectionsWarning = false, throughputErrors = false } = {}) {
  useLicenseStore().licenseStatus.warningLevel = licenseWarning;
  state.displayConnectionsWarning.value = connectionsWarning;
  state.hasErrors.value = throughputErrors;
  return render(ConfigurationMenuItem, {
    global: {
      directives: {
        tippy: {
          mounted(el, binding) {
            el.setAttribute("data-tooltip", String(binding.value));
          },
        },
      },
      stubs: { RouterLink: RouterLinkAnchor },
    },
  });
}

describe("ConfigurationMenuItem", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    state.hasErrors = ref(false);
    state.displayConnectionsWarning = ref(false);
  });

  test("no mark and a no-issues tooltip when nothing is wrong", () => {
    const { container } = renderMenuItem();

    expect(document.querySelector(".tooltip-target")).toHaveAttribute("data-tooltip", "Configuration: No issues detected.");
    expect(container.querySelector(".danger, .warning, .info")).toBeNull();
  });

  test("a danger mark when the license is no longer valid, even when a connection also fails", () => {
    const { container } = renderMenuItem({ licenseWarning: LicenseWarningLevel.Danger, connectionsWarning: true, throughputErrors: true });

    expect(document.querySelector(".tooltip-target")).toHaveAttribute("data-tooltip", "Configuration: Action required. The license is no longer valid.");
    expect(container.querySelector(".danger")).not.toBeNull();
  });

  test("a danger mark when ServicePulse cannot connect to ServiceControl, even when the usage connection test also fails", () => {
    const { container } = renderMenuItem({ connectionsWarning: true, throughputErrors: true });

    expect(document.querySelector(".tooltip-target")).toHaveAttribute("data-tooltip", "Configuration: Action required. ServicePulse cannot connect to a ServiceControl instance.");
    expect(container.querySelector(".danger")).not.toBeNull();
  });

  test("a danger mark when a usage data connection test failed, even when the license expires soon", () => {
    const { container } = renderMenuItem({ throughputErrors: true, licenseWarning: LicenseWarningLevel.Warning });

    expect(document.querySelector(".tooltip-target")).toHaveAttribute("data-tooltip", "Configuration: Action required. A usage data connection test failed.");
    expect(container.querySelector(".danger")).not.toBeNull();
  });

  test("a warning mark when the license expires soon", () => {
    const { container } = renderMenuItem({ licenseWarning: LicenseWarningLevel.Warning });

    expect(document.querySelector(".tooltip-target")).toHaveAttribute("data-tooltip", "Configuration: Attention needed. The license expires soon.");
    expect(container.querySelector(".warning")).not.toBeNull();
    expect(container.querySelector(".danger")).toBeNull();
  });

  test("describes the state in text so the mark has an accessible equivalent", () => {
    renderMenuItem({ licenseWarning: LicenseWarningLevel.Warning });

    const link = screen.getByRole("link", { name: "Configuration" });

    expect(link).toHaveAccessibleDescription("Attention needed. The license expires soon.");
  });
});

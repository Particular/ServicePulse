import { beforeEach, describe, expect, test } from "vitest";
import { render, screen } from "@component-test-utils";
import { defineComponent, h } from "vue";
import { createPinia, setActivePinia } from "pinia";
import ThroughputMenuItem from "@/views/throughputreport/ThroughputMenuItem.vue";
import { useLicenseDetailsStore } from "@/stores/LicenseDetailsStore";
import type { Endpoint } from "@/resources/LicenseDetails";

const RouterLinkAnchor = defineComponent({
  props: { to: { type: String, required: true } },
  setup(props, { slots }) {
    return () => h("a", { href: props.to }, slots.default?.());
  },
});

function renderMenuItem({ error = null as string | null, validId = true, sizeMismatch = false } = {}) {
  const store = useLicenseDetailsStore();
  store.error = error;
  store.validId = validId;
  store.endpoints = [{ matchesLicensedSize: true }, { matchesLicensedSize: !sizeMismatch }] as Endpoint[];
  return render(ThroughputMenuItem, {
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

describe("ThroughputMenuItem", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  test("no mark and a no-issues tooltip when nothing is wrong", () => {
    const { container } = renderMenuItem();

    expect(document.querySelector(".tooltip-target")).toHaveAttribute("data-tooltip", "Usage: No issues detected.");
    expect(container.querySelector(".danger, .warning, .info")).toBeNull();
  });

  test("a danger mark when the endpoint metadata could not be loaded, even when the file does not match", () => {
    const { container } = renderMenuItem({ error: "Error fetching endpoint metadata", validId: false });

    expect(document.querySelector(".tooltip-target")).toHaveAttribute("data-tooltip", "Usage: Action required. The endpoint metadata could not be loaded.");
    expect(container.querySelector(".danger")).not.toBeNull();
  });

  test("a danger mark when the metadata file does not match the license, even when an endpoint size does not match", () => {
    const { container } = renderMenuItem({ validId: false, sizeMismatch: true });

    expect(document.querySelector(".tooltip-target")).toHaveAttribute("data-tooltip", "Usage: Action required. The endpoint metadata file does not match the current license.");
    expect(container.querySelector(".danger")).not.toBeNull();
  });

  test("a warning mark when an endpoint does not match its licensed size", () => {
    const { container } = renderMenuItem({ sizeMismatch: true });

    expect(document.querySelector(".tooltip-target")).toHaveAttribute("data-tooltip", "Usage: Attention needed. One or more endpoints do not match their licensed size.");
    expect(container.querySelector(".warning")).not.toBeNull();
    expect(container.querySelector(".danger")).toBeNull();
  });

  test("describes the state in text so the mark has an accessible equivalent", () => {
    renderMenuItem({ sizeMismatch: true });

    const link = screen.getByRole("link", { name: "Usage" });

    expect(link).toHaveAccessibleDescription("Attention needed. One or more endpoints do not match their licensed size.");
  });
});

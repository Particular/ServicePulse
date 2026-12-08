import { beforeEach, describe, expect, test } from "vitest";
import { render, screen } from "@component-test-utils";
import { defineComponent, h } from "vue";
import { createPinia, setActivePinia } from "pinia";
import DataMigrationMenuItem from "@/components/datamigration/DataMigrationMenuItem.vue";
import { useDataMigrationStore } from "@/stores/DataMigrationStore";
import { normalizeMigrationStatus, type MigrationStatusResponse } from "@/resources/DataMigration";
import { createMigrationStatusFor, type DataMigrationStatusScenario } from "../../../test/preconditions";

const RouterLinkAnchor = defineComponent({
  props: { to: { type: String, required: true } },
  setup(props, { slots }) {
    return () => h("a", { href: props.to }, slots.default?.());
  },
});

function renderMenuItem(scenario: DataMigrationStatusScenario | MigrationStatusResponse) {
  const store = useDataMigrationStore();
  store.response = normalizeMigrationStatus(typeof scenario === "string" ? createMigrationStatusFor(scenario) : scenario);
  store.availability = "available";
  return render(DataMigrationMenuItem, {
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
      stubs: { RouterLink: RouterLinkAnchor },
    },
  });
}

describe("DataMigrationMenuItem", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  test("links to the data migration page with a label", () => {
    const { getByRole } = renderMenuItem("copying");

    const link = getByRole("link", { name: "Data migration" });

    expect(link).toHaveTextContent("Data migration");
    expect(link).toHaveAttribute("href", "/data-migration");
  });

  test("an info mark and tooltip while the copy runs", () => {
    const { container } = renderMenuItem("copying");

    expect(document.querySelector(".tooltip-target")).toHaveAttribute("data-tooltip", "Data migration: Copying in the background.");
    expect(container.querySelector(".info")).not.toBeNull();
  });

  test("a warning mark when a category is Failed", () => {
    const { container } = renderMenuItem("failed");

    expect(document.querySelector(".tooltip-target")).toHaveAttribute("data-tooltip", "Data migration: Attention needed. A background category is Failed.");
    expect(container.querySelector(".warning")).not.toBeNull();
  });

  test("a warning mark when a category is Failed while another copies", () => {
    const { container } = renderMenuItem("failed-while-copying");

    expect(document.querySelector(".tooltip-target")).toHaveAttribute("data-tooltip", "Data migration: Attention needed. A background category is Failed.");
    expect(container.querySelector(".warning")).not.toBeNull();
  });

  test("a warning mark when the copier stopped on an error", () => {
    const { container } = renderMenuItem("source-unreachable");

    expect(document.querySelector(".tooltip-target")).toHaveAttribute("data-tooltip", "Data migration: Attention needed. The background copy stopped on an error.");
    expect(container.querySelector(".warning")).not.toBeNull();
  });

  test("an info mark while paused", () => {
    const { container } = renderMenuItem("paused");

    expect(document.querySelector(".tooltip-target")).toHaveAttribute("data-tooltip", "Data migration: Paused.");
    expect(container.querySelector(".info")).not.toBeNull();
  });

  test("an info mark once the migration finished", () => {
    const { container } = renderMenuItem("finished");

    expect(document.querySelector(".tooltip-target")).toHaveAttribute("data-tooltip", "Data migration: Finished. Check the result and mark the migration complete.");
    expect(container.querySelector(".info")).not.toBeNull();
    expect(container.querySelector(".warning, .danger")).toBeNull();
  });

  test("describes the state in text so the mark has an accessible equivalent", () => {
    renderMenuItem("failed");

    const link = screen.getByRole("link", { name: "Data migration" });

    expect(link).toHaveAccessibleDescription("Attention needed. A background category is Failed.");
  });
});

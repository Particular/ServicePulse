import { describe, expect, test, vi, beforeEach, afterEach } from "vitest";
import { enableAutoUnmount, mount } from "@vue/test-utils";
import ListFilterSelector from "./ListFilterSelector.vue";

const hide = vi.fn();

vi.mock("bootstrap", () => ({
  Dropdown: { getOrCreateInstance: () => ({ hide }) },
}));

enableAutoUnmount(afterEach);

function mountSelector(items: string[], selected = "") {
  return mount(ListFilterSelector, {
    props: {
      items,
      modelValue: selected,
      itemName: "endpoint",
      defaultEmptyText: "Any",
      showClear: true,
      showFilter: true,
    },
    attachTo: document.body,
  });
}

type Wrapper = ReturnType<typeof mountSelector>;

const filterInput = (wrapper: Wrapper) => wrapper.find<HTMLInputElement>("input[type=search]");
const rows = (wrapper: Wrapper) => wrapper.findAll<HTMLButtonElement>(".items-container button");
const toggleButton = (wrapper: Wrapper) => wrapper.find("button.dropdown-toggle");

describe("FEATURE: Endpoint filter keyboard selection", () => {
  beforeEach(() => {
    hide.mockClear();
  });

  describe("RULE: The list narrows as the user types", () => {
    test("EXAMPLE: Typing a filter shows only the matching endpoints straight away", async () => {
      const wrapper = mountSelector(["Sales.Endpoint", "Billing.Endpoint"]);

      await filterInput(wrapper).setValue("sales");

      expect(rows(wrapper).map((row) => row.text())).toEqual(["Sales.Endpoint"]);
    });
  });

  describe("RULE: Arrow keys move focus between the filter and the endpoints", () => {
    test("EXAMPLE: ArrowDown in the filter focuses the first endpoint", async () => {
      const wrapper = mountSelector(["Sales.Endpoint", "Billing.Endpoint"]);
      filterInput(wrapper).element.focus();

      await filterInput(wrapper).trigger("keydown", { key: "ArrowDown" });

      expect(document.activeElement).toBe(rows(wrapper)[0].element);
    });

    test("EXAMPLE: ArrowDown in the filter focuses the clear row when an endpoint is selected", async () => {
      const wrapper = mountSelector(["Sales.Endpoint", "Billing.Endpoint"], "Billing.Endpoint");

      await filterInput(wrapper).trigger("keydown", { key: "ArrowDown" });

      expect(document.activeElement?.textContent).toContain("Clear selected endpoint");
    });

    test("EXAMPLE: ArrowUp on the first endpoint returns focus to the filter", async () => {
      const wrapper = mountSelector(["Sales.Endpoint", "Billing.Endpoint"]);
      const first = rows(wrapper)[0];
      first.element.focus();

      await first.trigger("keydown", { key: "ArrowUp" });

      expect(document.activeElement).toBe(filterInput(wrapper).element);
    });

    test("EXAMPLE: ArrowUp on a later endpoint is left to Bootstrap", async () => {
      const wrapper = mountSelector(["Sales.Endpoint", "Billing.Endpoint"]);
      const second = rows(wrapper)[1];
      second.element.focus();

      await second.trigger("keydown", { key: "ArrowUp" });

      expect(document.activeElement).toBe(second.element);
    });
  });

  describe("RULE: Picking an endpoint returns focus to the dropdown button", () => {
    test("EXAMPLE: Activating an endpoint row selects it and focuses the button", async () => {
      const wrapper = mountSelector(["Sales.Endpoint", "Billing.Endpoint"]);

      await rows(wrapper)[1].trigger("click");

      expect(wrapper.emitted("update:modelValue")?.at(-1)).toEqual(["Billing.Endpoint"]);
      expect(document.activeElement).toBe(toggleButton(wrapper).element);
    });
  });

  describe("RULE: Enter in the filter picks the endpoint only when one is left", () => {
    test("EXAMPLE: Enter selects the only endpoint left after typing and closes the menu", async () => {
      const wrapper = mountSelector(["Sales.Endpoint", "Billing.Endpoint"]);
      await filterInput(wrapper).setValue("sales");

      await filterInput(wrapper).trigger("keydown", { key: "Enter" });

      expect(wrapper.emitted("update:modelValue")?.at(-1)).toEqual(["Sales.Endpoint"]);
      expect(hide).toHaveBeenCalled();
      expect(document.activeElement).toBe(toggleButton(wrapper).element);
    });

    test("EXAMPLE: Enter does nothing while several endpoints match", async () => {
      const wrapper = mountSelector(["Sales.Endpoint", "Billing.Endpoint"]);

      await filterInput(wrapper).trigger("keydown", { key: "Enter" });

      expect(wrapper.emitted("update:modelValue")).toBeUndefined();
      expect(hide).not.toHaveBeenCalled();
    });

    test("EXAMPLE: Enter keeps the only match selected when it is already the filter", async () => {
      const wrapper = mountSelector(["Sales.Endpoint", "Billing.Endpoint"], "Sales.Endpoint");
      await filterInput(wrapper).setValue("sales");

      await filterInput(wrapper).trigger("keydown", { key: "Enter" });

      expect(wrapper.emitted("update:modelValue") ?? []).not.toContainEqual([""]);
      expect(hide).toHaveBeenCalled();
    });

    test("EXAMPLE: Enter that confirms IME composition does not select the only endpoint", async () => {
      const wrapper = mountSelector(["Sales.Endpoint"]);

      await filterInput(wrapper).trigger("keydown", { key: "Enter", isComposing: true });

      expect(wrapper.emitted("update:modelValue")).toBeUndefined();
    });
  });
});

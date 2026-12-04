import { describe, expect, test, vi, beforeEach, afterEach } from "vitest";
import { mount } from "@vue/test-utils";
import ListFilterSelector from "./ListFilterSelector.vue";

const hide = vi.fn();

vi.mock("bootstrap", () => ({
  Dropdown: { getOrCreateInstance: () => ({ hide }) },
}));

function mountSelector(items: string[], selected = "") {
  const wrapper = mount(ListFilterSelector, {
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
  return wrapper;
}

function pressKey(wrapper: ReturnType<typeof mountSelector>, key: string) {
  wrapper.find(".filter-input").trigger("keydown", { key });
}

describe("FEATURE: Endpoint filter keyboard selection", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    hide.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("RULE: Arrow keys move a highlight and Enter picks the highlighted endpoint", () => {
    test("EXAMPLE: Arrow keys move the highlight and Enter selects the highlighted endpoint", async () => {
      const wrapper = mountSelector(["Sales.Endpoint", "Billing.Endpoint"]);

      pressKey(wrapper, "ArrowDown");
      pressKey(wrapper, "ArrowDown");
      pressKey(wrapper, "ArrowUp");
      await wrapper.vm.$nextTick();
      expect(wrapper.findAll(".highlighted")).toHaveLength(1);
      expect(wrapper.find(".highlighted").text()).toBe("Sales.Endpoint");

      pressKey(wrapper, "Enter");
      await wrapper.vm.$nextTick();
      expect(wrapper.emitted("update:modelValue")?.at(-1)).toEqual(["Sales.Endpoint"]);
      expect(hide).toHaveBeenCalled();
    });
  });

  describe("RULE: Enter picks an endpoint only when the choice is unambiguous", () => {
    test("EXAMPLE: Enter does nothing with several endpoints and no highlight", async () => {
      const wrapper = mountSelector(["Sales.Endpoint", "Billing.Endpoint"]);

      pressKey(wrapper, "Enter");
      await wrapper.vm.$nextTick();
      expect(wrapper.emitted("update:modelValue")).toBeUndefined();
    });

    test("EXAMPLE: Enter selects the only endpoint left after filtering", async () => {
      const wrapper = mountSelector(["Sales.Endpoint", "Billing.Endpoint"]);

      await wrapper.find("input[type=search]").setValue("sales");
      vi.advanceTimersByTime(600);
      await wrapper.vm.$nextTick();

      pressKey(wrapper, "Enter");
      await wrapper.vm.$nextTick();
      expect(wrapper.emitted("update:modelValue")?.at(-1)).toEqual(["Sales.Endpoint"]);
    });
  });

  describe("RULE: Enter never clears the current endpoint filter", () => {
    test("EXAMPLE: Enter keeps an already selected endpoint instead of clearing it", async () => {
      const wrapper = mountSelector(["Sales.Endpoint", "Billing.Endpoint"], "Sales.Endpoint");

      pressKey(wrapper, "ArrowDown");
      pressKey(wrapper, "Enter");
      await wrapper.vm.$nextTick();
      expect(wrapper.emitted("update:modelValue") ?? []).not.toContainEqual([""]);
      expect(hide).toHaveBeenCalled();
    });
  });

  describe("RULE: Enter does not pick an endpoint while IME composition is in progress", () => {
    test("EXAMPLE: Enter that confirms IME composition does not select the only endpoint", async () => {
      const wrapper = mountSelector(["Sales.Endpoint"]);

      wrapper.find(".filter-input").trigger("keydown", new KeyboardEvent("keydown", { key: "Enter", isComposing: true }));
      await wrapper.vm.$nextTick();
      expect(wrapper.emitted("update:modelValue")).toBeUndefined();
    });
  });
});

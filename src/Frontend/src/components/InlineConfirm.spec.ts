import { defineComponent, h, ref } from "vue";
import { afterEach, describe, expect, test, vi } from "vitest";
import { render, screen, within } from "@testing-library/vue";
import userEvent from "@testing-library/user-event";
import InlineConfirm from "@/components/InlineConfirm.vue";

type Props = { heading?: string; confirmLabel?: string; cancelLabel?: string; headingLevel?: 2 | 3 | 4; loading?: boolean; tone?: "danger" | "neutral" };

function renderConfirm(props: Props = {}, body = "<p>This cannot be undone.</p>") {
  return render(InlineConfirm, {
    props: { heading: "Delete it?", confirmLabel: "Yes, delete", cancelLabel: "Keep it", ...props },
    slots: { default: body },
  });
}

function renderOpenedByButton(props: Props = {}) {
  const Host = defineComponent({
    setup() {
      const open = ref(false);
      return () => [h("button", { onClick: () => (open.value = true) }, "Open"), open.value ? h(InlineConfirm, { heading: "Delete it?", confirmLabel: "Yes, delete", cancelLabel: "Keep it", ...props }, () => h("p", "This cannot be undone.")) : null];
    },
  });
  return render(Host);
}

describe("FEATURE: Inline confirmation", () => {
  describe("RULE: It is a labelled group with a heading and the body", () => {
    test("EXAMPLE: The group is named by its heading and holds the body and both buttons", () => {
      renderConfirm();

      const group = screen.getByRole("group", { name: "Delete it?" });
      expect(within(group).getByText("This cannot be undone.")).toBeInTheDocument();
      expect(within(group).getByRole("button", { name: "Yes, delete" })).toBeEnabled();
      expect(within(group).getByRole("button", { name: "Keep it" })).toBeEnabled();
    });

    test("EXAMPLE: The heading is level 3 by default", () => {
      renderConfirm();

      expect(screen.getByRole("heading", { level: 3, name: "Delete it?" })).toBeInTheDocument();
    });

    test.for([2, 4] as const)("EXAMPLE: The heading renders at level %i when asked", (headingLevel) => {
      renderConfirm({ headingLevel });

      expect(screen.getByRole("heading", { level: headingLevel, name: "Delete it?" })).toBeInTheDocument();
    });

    test("EXAMPLE: An empty body still renders the heading and buttons", () => {
      renderConfirm({}, "");

      const group = screen.getByRole("group", { name: "Delete it?" });
      expect(within(group).getAllByRole("button")).toHaveLength(2);
    });
  });

  describe("RULE: The tone sets the confirm button's variant", () => {
    test("EXAMPLE: The confirm button is danger by default", () => {
      renderConfirm();

      expect(screen.getByRole("button", { name: "Yes, delete" })).toHaveClass("btn-danger");
    });

    test("EXAMPLE: The confirm button is primary for the neutral tone", () => {
      renderConfirm({ tone: "neutral" });

      const confirm = screen.getByRole("button", { name: "Yes, delete" });
      expect(confirm).toHaveClass("btn-primary");
      expect(confirm).not.toHaveClass("btn-danger");
    });
  });

  describe("RULE: Focus lands on the heading when it appears", () => {
    test("EXAMPLE: The heading is focused when it appears and is not in the tab order", async () => {
      renderOpenedByButton();
      await userEvent.click(screen.getByRole("button", { name: "Open" }));

      const heading = screen.getByRole("heading", { name: "Delete it?" });
      expect(document.activeElement).toBe(heading);
      expect(heading).toHaveAttribute("tabindex", "-1");
    });
  });

  describe("RULE: The panel scrolls into view when it appears", () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    function spyOnScroll(prefersReducedMotion: boolean) {
      vi.spyOn(window, "matchMedia").mockImplementation((query) => ({ matches: prefersReducedMotion && query === "(prefers-reduced-motion: reduce)" }) as MediaQueryList);
      return vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(() => {});
    }

    test("EXAMPLE: The whole panel is scrolled into view with the nearest edge and animated scrolling", () => {
      const scrollIntoView = spyOnScroll(false);

      renderConfirm();

      expect(scrollIntoView).toHaveBeenCalledTimes(1);
      expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest", behavior: "smooth" });
      expect(scrollIntoView.mock.contexts[0]).toBe(screen.getByRole("group", { name: "Delete it?" }));
    });

    test("EXAMPLE: A user who prefers reduced motion gets an instant scroll", () => {
      const scrollIntoView = spyOnScroll(true);

      renderConfirm();

      expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest", behavior: "auto" });
    });
  });

  describe("RULE: Confirm and cancel are reported to the parent", () => {
    test("EXAMPLE: Clicking confirm emits confirm once and not cancel", async () => {
      const { emitted } = renderConfirm();

      await userEvent.click(screen.getByRole("button", { name: "Yes, delete" }));

      expect(emitted().confirm).toHaveLength(1);
      expect(emitted().cancel).toBeUndefined();
    });

    test("EXAMPLE: Clicking the cancel button emits cancel once and not confirm", async () => {
      const { emitted } = renderConfirm();

      await userEvent.click(screen.getByRole("button", { name: "Keep it" }));

      expect(emitted().cancel).toHaveLength(1);
      expect(emitted().confirm).toBeUndefined();
    });

    test("EXAMPLE: Clicking confirm twice emits confirm twice, so the parent must guard repeats", async () => {
      const { emitted } = renderConfirm();

      await userEvent.dblClick(screen.getByRole("button", { name: "Yes, delete" }));

      expect(emitted().confirm).toHaveLength(2);
    });
  });

  describe("RULE: Escape inside the group cancels", () => {
    test("EXAMPLE: Escape on the focused heading emits cancel once", async () => {
      const { emitted } = renderConfirm();
      screen.getByRole("heading", { name: "Delete it?" }).focus();

      await userEvent.keyboard("{Escape}");

      expect(emitted().cancel).toHaveLength(1);
      expect(emitted().confirm).toBeUndefined();
    });

    test("EXAMPLE: Escape on a button inside the group emits cancel", async () => {
      const { emitted } = renderConfirm();
      screen.getByRole("button", { name: "Yes, delete" }).focus();

      await userEvent.keyboard("{Escape}");

      expect(emitted().cancel).toHaveLength(1);
    });

    test("EXAMPLE: Escape does not reach a listener outside the group", async () => {
      let outside = 0;
      const listener = () => outside++;
      document.body.addEventListener("keydown", listener);
      renderConfirm();
      screen.getByRole("heading", { name: "Delete it?" }).focus();

      await userEvent.keyboard("{Escape}");

      document.body.removeEventListener("keydown", listener);
      expect(outside).toBe(0);
    });

    test("EXAMPLE: Other keys do not cancel", async () => {
      const { emitted } = renderConfirm();

      await userEvent.keyboard("a{Enter}");

      expect(emitted().cancel).toBeUndefined();
    });
  });

  describe("RULE: While loading, confirm shows progress and cancel is disabled", () => {
    test("EXAMPLE: A loading confirm cannot be clicked again and cancel is disabled", async () => {
      const { emitted } = renderConfirm({ loading: true });

      const confirm = screen.getByRole("button", { name: /Yes, delete/ });
      const cancel = screen.getByRole("button", { name: "Keep it" });
      await userEvent.click(confirm);
      await userEvent.click(cancel);

      expect(confirm).toBeDisabled();
      expect(cancel).toBeDisabled();
      expect(emitted().confirm).toBeUndefined();
      expect(emitted().cancel).toBeUndefined();
    });

    test("EXAMPLE: Both buttons are enabled again when loading ends", async () => {
      const { rerender } = renderConfirm({ loading: true });

      await rerender({ loading: false });

      expect(screen.getByRole("button", { name: "Yes, delete" })).toBeEnabled();
      expect(screen.getByRole("button", { name: "Keep it" })).toBeEnabled();
    });

    test("EXAMPLE: Escape while loading does not cancel", async () => {
      const { emitted } = renderConfirm({ loading: true });
      screen.getByRole("heading", { name: "Delete it?" }).focus();

      await userEvent.keyboard("{Escape}");

      expect(emitted().cancel).toBeUndefined();
    });
  });
});

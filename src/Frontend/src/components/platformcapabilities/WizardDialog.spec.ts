import { afterEach, beforeEach, describe, expect, test, vi, type Mock } from "vitest";
import { defineComponent, h } from "vue";
import { render, screen, userEvent } from "@component-test-utils";
import WizardDialog from "@/components/platformcapabilities/WizardDialog.vue";
import type { WizardPage } from "@/components/platformcapabilities/types";
import { createPinia, setActivePinia } from "pinia";

const pages: WizardPage[] = [
  { title: "Install the audit instance", content: defineComponent(() => () => h("p", "Install it")), image: { src: "/install.png", caption: "Installer" } },
  { title: "Enable auditing", content: defineComponent(() => () => h("p", "Enable it")) },
];

describe("WizardDialog", () => {
  let showModal: Mock<() => void>;

  beforeEach(() => {
    setActivePinia(createPinia());
    showModal = vi.fn<() => void>();
    HTMLDialogElement.prototype.showModal = showModal;
    HTMLDialogElement.prototype.close = vi.fn<() => void>();
  });

  afterEach(() => {
    delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).showModal;
    delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).close;
  });

  test("should open as a native modal dialog so it renders above the shell's stacking contexts", () => {
    render(WizardDialog, { props: { title: "Getting Started with Auditing", pages } });

    expect(showModal).toHaveBeenCalledOnce();
    expect(showModal.mock.contexts[0]).toBeInstanceOf(HTMLDialogElement);
    expect(showModal.mock.contexts[0]).toContainElement(screen.getByRole("heading", { name: "Getting Started with Auditing" }));
  });

  test("should render the expanded image inside the dialog so it is not hidden beneath it", async () => {
    render(WizardDialog, { props: { title: "Getting Started with Auditing", pages } });

    await userEvent.click(screen.getByRole("img", { name: "Installer" }));

    expect(showModal.mock.contexts[0]).toContainElement(screen.getByRole("dialog", { name: "Expanded image" }));
  });

  test("should close only the expanded image when Escape is pressed while it is open", async () => {
    const { emitted } = render(WizardDialog, { props: { title: "Getting Started with Auditing", pages } });
    await userEvent.click(screen.getByRole("img", { name: "Installer" }));

    await userEvent.keyboard("{Escape}");

    expect(screen.queryByRole("dialog", { name: "Expanded image" })).not.toBeInTheDocument();
    expect(emitted().close).toBeUndefined();
  });

  test("should emit close when Escape is pressed with no expanded image", async () => {
    const { emitted } = render(WizardDialog, { props: { title: "Getting Started with Auditing", pages } });

    await userEvent.keyboard("{Escape}");

    expect(emitted().close).toHaveLength(1);
  });

  test("should emit close when the last page is acknowledged", async () => {
    const { emitted } = render(WizardDialog, { props: { title: "Getting Started with Auditing", pages } });

    await userEvent.click(screen.getByRole("button", { name: /Next/ }));
    await userEvent.click(screen.getByRole("button", { name: "Got it!" }));

    expect(emitted().close).toHaveLength(1);
  });
});

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/vue";
import { createPinia, setActivePinia } from "pinia";
import ModalDialog from "./ModalDialog.vue";
import { useToastStore } from "@/stores/ToastStore";

describe("ModalDialog", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    HTMLDialogElement.prototype.showModal = vi.fn<() => void>();
  });

  afterEach(() => {
    delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).showModal;
  });

  test("hosts the toasts in its element marked aria-modal, so screen readers reach them", () => {
    render(ModalDialog, { props: { id: "test", title: "Edit" } });

    const host = useToastStore().toastHost;

    expect(host).toHaveAttribute("aria-modal", "true");
    expect(host).toContainElement(screen.getByRole("heading", { name: "Edit", hidden: true }));
  });

  test("gives the toasts back when it unmounts", () => {
    const { unmount } = render(ModalDialog, { props: { id: "test", title: "Edit" } });

    unmount();

    expect(useToastStore().toastHost).toBeUndefined();
  });
});

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen, userEvent } from "@component-test-utils";
import { createPinia, setActivePinia } from "pinia";
import ModalDialog from "@/components/ModalDialog.vue";
import { useToastStore } from "@/stores/ToastStore";

function renderDialog(props: { busy?: boolean } = {}) {
  return render(ModalDialog, {
    props: { id: "sample", title: "Sample", ...props },
    slots: { modalBody: "<p>Body</p>", modalFooter: `<template #default="{ close }"><button type="button" @click="close">Done</button></template>` },
  });
}

type User = ReturnType<typeof userEvent.setup>;

const ways: [string, (user: User) => Promise<void>][] = [
  ["Escape", (user) => user.keyboard("{Escape}")],
  ["the Close button", (user) => user.click(screen.getByRole("button", { name: "Close", hidden: true }))],
  ["a click on the backdrop", (user) => user.click(document.querySelector("dialog")!)],
  ["the footer close function", (user) => user.click(screen.getByRole("button", { name: "Done", hidden: true }))],
];

describe("ModalDialog", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    HTMLDialogElement.prototype.showModal = vi.fn<() => void>();
  });

  afterEach(() => {
    delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).showModal;
  });

  test.each(ways)("closes on %s", async (_name, act) => {
    const { emitted } = renderDialog();

    await act(userEvent.setup());

    expect(emitted().close).toHaveLength(1);
  });

  test.each(ways)("does not close on %s while busy", async (_name, act) => {
    const { emitted } = renderDialog({ busy: true });

    await act(userEvent.setup());

    expect(emitted().close).toBeUndefined();
  });

  test("disables the Close button while busy and enables it again afterwards", async () => {
    const { rerender } = renderDialog({ busy: true });
    expect(screen.getByRole("button", { name: "Close", hidden: true })).toBeDisabled();

    await rerender({ busy: false });

    expect(screen.getByRole("button", { name: "Close", hidden: true })).toBeEnabled();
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

import { describe, expect, test } from "vitest";
import { render, screen, userEvent } from "@component-test-utils";
import ModalDialog from "@/components/ModalDialog.vue";

function renderDialog(props: { busy?: boolean } = {}) {
  return render(ModalDialog, {
    props: { id: "sample", title: "Sample", ...props },
    slots: { modalBody: "<p>Body</p>", modalFooter: `<template #default="{ close }"><button type="button" @click="close">Done</button></template>` },
  });
}

type User = ReturnType<typeof userEvent.setup>;

const ways: [string, (user: User) => Promise<void>][] = [
  ["Escape", (user) => user.keyboard("{Escape}")],
  ["the Close button", (user) => user.click(screen.getByRole("button", { name: "Close" }))],
  ["a click on the backdrop", (user) => user.click(document.querySelector("dialog")!)],
  ["the footer close function", (user) => user.click(screen.getByRole("button", { name: "Done" }))],
];

describe("ModalDialog", () => {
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
    expect(screen.getByRole("button", { name: "Close" })).toBeDisabled();

    await rerender({ busy: false });

    expect(screen.getByRole("button", { name: "Close" })).toBeEnabled();
  });
});

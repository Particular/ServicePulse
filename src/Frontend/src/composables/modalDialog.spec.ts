import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { effectScope, type EffectScope } from "vue";
import { useModalDialog } from "./modalDialog";
import { useToastStore, type ToastStore } from "@/stores/ToastStore";

describe("useModalDialog", () => {
  let store: ToastStore;
  let dialog: HTMLDialogElement;
  let showModal: ReturnType<typeof vi.fn<() => void>>;

  beforeEach(() => {
    setActivePinia(createPinia());
    store = useToastStore();
    dialog = document.createElement("dialog");
    showModal = vi.fn<() => void>();
    dialog.showModal = showModal;
    document.body.append(dialog);
  });

  const scopes: EffectScope[] = [];

  afterEach(() => {
    scopes.splice(0).forEach((scope) => scope.stop());
    dialog.remove();
  });

  function useInScope() {
    const scope = effectScope();
    scopes.push(scope);
    return { scope, ...scope.run(() => useModalDialog())! };
  }

  function open(target = dialog, toastHost?: HTMLElement) {
    const opened = useInScope();
    opened.showModal(target, toastHost);
    return opened.scope;
  }

  test("opens the dialog as a modal and makes it the toast host", () => {
    open();

    expect(showModal).toHaveBeenCalledOnce();
    expect(store.toastHost).toBe(dialog);
  });

  test("makes the given element the toast host, so toasts sit inside the element marked aria-modal", () => {
    const container = document.createElement("div");
    dialog.append(container);

    open(dialog, container);

    expect(store.toastHost).toBe(container);
  });

  test("gives the toasts back when the dialog closes", () => {
    open();

    dialog.dispatchEvent(new Event("close"));

    expect(store.toastHost).toBeUndefined();
  });

  test("gives the toasts back when the owning component goes away without closing the dialog", () => {
    const scope = open();

    scope.stop();

    expect(store.toastHost).toBeUndefined();
  });

  test("keeps a dialog opened later as the toast host when an already open dialog is shown again", () => {
    showModal.mockImplementation(() => dialog.setAttribute("open", ""));
    const { showModal: show } = useInScope();
    show(dialog);
    const later = document.createElement("dialog");
    later.showModal = vi.fn<() => void>();
    open(later);

    show(dialog);

    expect(store.toastHost).toBe(later);
    expect(showModal).toHaveBeenCalledOnce();
  });

  test("leaves a dialog opened later as the toast host when an earlier one closes", () => {
    open();
    const later = document.createElement("dialog");
    later.showModal = vi.fn<() => void>();
    open(later);

    dialog.dispatchEvent(new Event("close"));

    expect(store.toastHost).toBe(later);
  });

  test("keeps the toast host when a close event arrives after the dialog was shown again", () => {
    showModal.mockImplementation(() => dialog.setAttribute("open", ""));
    const { showModal: show } = useInScope();
    show(dialog);

    dialog.removeAttribute("open");
    show(dialog);
    dialog.dispatchEvent(new Event("close"));

    expect(store.toastHost).toBe(dialog);
  });
});

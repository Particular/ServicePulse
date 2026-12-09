import { onScopeDispose } from "vue";
import { useToastStore } from "@/stores/ToastStore";

// See docs/frontend/toasts.md: toasts must render inside the topmost modal dialog to stay usable.
export function useModalDialog() {
  const store = useToastStore();
  let opened: { dialog: HTMLDialogElement; toastHost: HTMLElement } | undefined;

  function release() {
    if (!opened) return;
    opened.dialog.removeEventListener("close", release);
    store.removeToastHost(opened.toastHost);
    opened = undefined;
  }

  function showModal(dialog: HTMLDialogElement, toastHost: HTMLElement = dialog) {
    if (opened?.dialog === dialog && dialog.open) return;
    release();
    dialog.showModal?.();
    opened = { dialog, toastHost };
    dialog.addEventListener("close", release);
    store.addToastHost(toastHost);
  }

  onScopeDispose(release);

  return { showModal };
}

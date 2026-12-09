import ToastPopup from "@/components/ToastPopup.vue";
import { TYPE, useToast } from "vue-toastification";
import type { ToastComponent, ToastOptions as LegacyToastOptions } from "vue-toastification/dist/types/types";
import { showToast, type ToastType } from "@/components/toast/toastQueue";

export type { ToastType };

export interface ToastOptions {
  title?: string;
  persistent?: boolean;
}

function show(type: ToastType) {
  return (message: string, options: ToastOptions = {}) => {
    showToast({ type, message, ...options });
  };
}

export const toast = {
  success: show("success"),
  info: show("info"),
  warning: show("warning"),
  error: show("error"),
};

export function useShowToast(type: TYPE, title: string, message: string | ToastComponent, doNotUseTimeout: boolean = false, options?: LegacyToastOptions) {
  const toast = useToast();
  const content =
    typeof message === "string"
      ? {
          component: ToastPopup,
          props: {
            type: type,
            title: title,
            message: message,
          },
        }
      : message;
  toast(content, {
    timeout: doNotUseTimeout ? false : undefined,
    type: type,
    ...options,
  });
}

export const showToastAfterOperation = async (operation: () => Promise<void>, toastType: TYPE, title: string, message: string) => {
  await operation();
  useShowToast(toastType, title, message);
};

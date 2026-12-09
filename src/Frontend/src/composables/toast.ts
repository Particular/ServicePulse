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

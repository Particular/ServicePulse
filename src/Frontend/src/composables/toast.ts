import { useToastStore, type ToastType } from "@/stores/ToastStore";

export type { ToastType };

export interface ToastOptions {
  title?: string;
  persistent?: boolean;
}

function show(type: ToastType) {
  return (message: string, options: ToastOptions = {}) => {
    useToastStore().show({ type, message, ...options });
  };
}

export const toast = {
  success: show("success"),
  info: show("info"),
  warning: show("warning"),
  error: show("error"),
};

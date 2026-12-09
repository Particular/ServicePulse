import { acceptHMRUpdate, defineStore } from "pinia";
import { reactive, type VNodeChild } from "vue";

export type ToastType = "success" | "info" | "warning" | "error";

export type PauseReason = "hover" | "focus";

export interface ToastRequest {
  type: ToastType;
  title?: string;
  message?: string;
  content?: () => VNodeChild;
  persistent?: boolean;
  onClose?: () => void;
}

export interface Toast {
  readonly id: number;
  type: ToastType;
  title?: string;
  message?: string;
  content?: () => VNodeChild;
}

interface Timer {
  remaining: number;
  startedAt: number;
  handle?: ReturnType<typeof setTimeout>;
  pauses: Set<PauseReason>;
}

export const timeouts: Record<ToastType, number> = {
  success: 5000,
  info: 5000,
  warning: 10000,
  error: 10000,
};

export const useToastStore = defineStore("ToastStore", () => {
  const toasts = reactive<Toast[]>([]);
  const timers = new Map<number, Timer>();
  const closeHandlers = new Map<number, () => void>();
  let nextId = 1;
  let windowFocused = true;

  function run(id: number) {
    const timer = timers.get(id);
    if (!timer || timer.handle !== undefined || timer.pauses.size > 0 || !windowFocused) return;
    timer.startedAt = Date.now();
    timer.handle = setTimeout(() => close(id), timer.remaining);
  }

  function halt(id: number) {
    const timer = timers.get(id);
    if (!timer || timer.handle === undefined) return;
    clearTimeout(timer.handle);
    timer.handle = undefined;
    timer.remaining -= Date.now() - timer.startedAt;
  }

  function show({ type, title, message, content, persistent = false, onClose }: ToastRequest): number {
    const id = nextId++;
    toasts.push({ id, type, title, message, content });
    if (onClose) closeHandlers.set(id, onClose);
    if (!persistent) {
      timers.set(id, { remaining: timeouts[type], startedAt: 0, pauses: new Set() });
      run(id);
    }
    return id;
  }

  function update(id: number, changes: Pick<Toast, "type" | "title">) {
    const toast = toasts.find((t) => t.id === id);
    if (toast) Object.assign(toast, changes);
  }

  function close(id: number) {
    const index = toasts.findIndex((t) => t.id === id);
    if (index < 0) return;
    toasts.splice(index, 1);
    halt(id);
    timers.delete(id);
    const onClose = closeHandlers.get(id);
    closeHandlers.delete(id);
    onClose?.();
  }

  function pause(id: number, reason: PauseReason) {
    timers.get(id)?.pauses.add(reason);
    halt(id);
  }

  function resume(id: number, reason: PauseReason) {
    timers.get(id)?.pauses.delete(reason);
    run(id);
  }

  function setWindowFocused(focused: boolean) {
    windowFocused = focused;
    for (const id of timers.keys()) {
      if (focused) run(id);
      else halt(id);
    }
  }

  function clear() {
    for (const id of timers.keys()) halt(id);
    timers.clear();
    closeHandlers.clear();
    toasts.splice(0);
    windowFocused = true;
  }

  return { toasts, show, update, close, pause, resume, setWindowFocused, clear };
});

if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(useToastStore, import.meta.hot));
}

export type ToastStore = ReturnType<typeof useToastStore>;

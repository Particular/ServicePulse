import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { useToastStore, type ToastStore, type ToastType } from "./ToastStore";

function isShown(store: ToastStore, id: number) {
  return store.toasts.some((t) => t.id === id);
}

describe("ToastStore", () => {
  let store: ToastStore;

  beforeEach(() => {
    vi.useFakeTimers();
    setActivePinia(createPinia());
    store = useToastStore();
  });

  afterEach(() => {
    store.clear();
    vi.useRealTimers();
  });

  test.each<[ToastType, number]>([
    ["success", 5000],
    ["info", 5000],
    ["warning", 10000],
    ["error", 10000],
  ])("closes a %s toast after %i ms", (type, timeout) => {
    const id = store.show({ type, message: "Message" });

    vi.advanceTimersByTime(timeout - 1);
    expect(isShown(store, id)).toBe(true);

    vi.advanceTimersByTime(1);
    expect(isShown(store, id)).toBe(false);
  });

  test("keeps a persistent toast until it is closed", () => {
    const id = store.show({ type: "success", message: "Message", persistent: true });

    vi.advanceTimersByTime(60 * 60 * 1000);
    expect(isShown(store, id)).toBe(true);

    store.close(id);
    expect(isShown(store, id)).toBe(false);
  });

  test("shows toasts in the order they were raised", () => {
    store.show({ type: "info", message: "First" });
    store.show({ type: "error", message: "Second" });

    expect(store.toasts.map((t) => t.message)).toEqual(["First", "Second"]);
  });

  test("resumes a paused toast with only the time it had left", () => {
    const id = store.show({ type: "success", message: "Message" });
    vi.advanceTimersByTime(3000);

    store.pause(id, "hover");
    vi.advanceTimersByTime(60000);
    expect(isShown(store, id)).toBe(true);

    store.resume(id, "hover");
    vi.advanceTimersByTime(1999);
    expect(isShown(store, id)).toBe(true);
    vi.advanceTimersByTime(1);
    expect(isShown(store, id)).toBe(false);
  });

  test("stays paused until every pause reason has ended", () => {
    const id = store.show({ type: "success", message: "Message" });

    store.pause(id, "hover");
    store.pause(id, "focus");
    store.resume(id, "hover");
    vi.advanceTimersByTime(60000);
    expect(isShown(store, id)).toBe(true);

    store.resume(id, "focus");
    vi.advanceTimersByTime(5000);
    expect(isShown(store, id)).toBe(false);
  });

  test("pauses every toast while the window has no focus, including toasts raised meanwhile", () => {
    const before = store.show({ type: "success", message: "Before" });
    store.setWindowFocused(false);
    const during = store.show({ type: "success", message: "During" });

    vi.advanceTimersByTime(60000);
    expect(isShown(store, before)).toBe(true);
    expect(isShown(store, during)).toBe(true);

    store.setWindowFocused(true);
    vi.advanceTimersByTime(5000);
    expect(isShown(store, before)).toBe(false);
    expect(isShown(store, during)).toBe(false);
  });

  test("does not resume a hovered toast when the window regains focus", () => {
    const id = store.show({ type: "success", message: "Message" });
    store.pause(id, "hover");
    store.setWindowFocused(false);

    store.setWindowFocused(true);
    vi.advanceTimersByTime(60000);

    expect(isShown(store, id)).toBe(true);
  });

  test("calls the close handler once, whether the toast times out or is closed", () => {
    const onTimeout = vi.fn();
    const onClose = vi.fn();
    store.show({ type: "info", message: "Times out", onClose: onTimeout });
    const closed = store.show({ type: "info", message: "Closed", onClose });

    store.close(closed);
    store.close(closed);
    vi.advanceTimersByTime(5000);

    expect(onClose).toHaveBeenCalledOnce();
    expect(onTimeout).toHaveBeenCalledOnce();
  });

  test("ignores updates, pauses and closes for a toast that is not shown", () => {
    const id = store.show({ type: "info", message: "Message" });
    store.close(id);

    store.update(id, { type: "error", title: "Title" });
    store.pause(id, "hover");
    store.resume(id, "hover");
    store.close(id);

    expect(store.toasts).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  test("updates the type and title of a shown toast", () => {
    const id = store.show({ type: "warning", title: "Expiring", content: () => "Content", persistent: true });

    store.update(id, { type: "error", title: "Expired" });

    expect(store.toasts[0]).toMatchObject({ type: "error", title: "Expired" });
  });

  test("restarts the timer with the new type's timeout when the type changes", () => {
    const id = store.show({ type: "info", message: "Message" });
    vi.advanceTimersByTime(4000);

    store.update(id, { type: "error", title: undefined });
    vi.advanceTimersByTime(9999);
    expect(isShown(store, id)).toBe(true);

    vi.advanceTimersByTime(1);
    expect(isShown(store, id)).toBe(false);
  });

  test("keeps the timer running when only the title changes", () => {
    const id = store.show({ type: "info", message: "Message" });
    vi.advanceTimersByTime(4000);

    store.update(id, { type: "info", title: "Title" });
    vi.advanceTimersByTime(1000);

    expect(isShown(store, id)).toBe(false);
  });

  test("uses the most recently added toast host until it is removed", () => {
    const first = document.createElement("div");
    const second = document.createElement("div");

    store.addToastHost(first);
    store.addToastHost(second);
    expect(store.toastHost).toBe(second);

    store.removeToastHost(second);
    expect(store.toastHost).toBe(first);

    store.removeToastHost(first);
    expect(store.toastHost).toBeUndefined();
  });

  test("moves a toast host that is added again to the top", () => {
    const first = document.createElement("div");
    const second = document.createElement("div");

    store.addToastHost(first);
    store.addToastHost(second);
    store.addToastHost(first);

    expect(store.toastHost).toBe(first);
  });

  test("clears every toast without calling close handlers or leaving timers behind", () => {
    const onClose = vi.fn();
    store.show({ type: "info", message: "Message", onClose });
    store.setWindowFocused(false);

    store.clear();
    vi.advanceTimersByTime(60000);

    expect(store.toasts).toHaveLength(0);
    expect(onClose).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});

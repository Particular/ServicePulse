import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { clearToasts, closeToast, pauseToast, resumeToast, setWindowFocused, showToast, toasts, updateToast, type ToastType } from "./toastQueue";

function isShown(id: number) {
  return toasts.some((t) => t.id === id);
}

describe("toastQueue", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    clearToasts();
  });

  afterEach(() => {
    clearToasts();
    vi.useRealTimers();
  });

  test.each<[ToastType, number]>([
    ["success", 5000],
    ["info", 5000],
    ["warning", 10000],
    ["error", 10000],
  ])("closes a %s toast after %i ms", (type, timeout) => {
    const id = showToast({ type, message: "Message" });

    vi.advanceTimersByTime(timeout - 1);
    expect(isShown(id)).toBe(true);

    vi.advanceTimersByTime(1);
    expect(isShown(id)).toBe(false);
  });

  test("keeps a persistent toast until it is closed", () => {
    const id = showToast({ type: "success", message: "Message", persistent: true });

    vi.advanceTimersByTime(60 * 60 * 1000);
    expect(isShown(id)).toBe(true);

    closeToast(id);
    expect(isShown(id)).toBe(false);
  });

  test("shows toasts in the order they were raised", () => {
    showToast({ type: "info", message: "First" });
    showToast({ type: "error", message: "Second" });

    expect(toasts.map((t) => t.message)).toEqual(["First", "Second"]);
  });

  test("resumes a paused toast with only the time it had left", () => {
    const id = showToast({ type: "success", message: "Message" });
    vi.advanceTimersByTime(3000);

    pauseToast(id, "hover");
    vi.advanceTimersByTime(60000);
    expect(isShown(id)).toBe(true);

    resumeToast(id, "hover");
    vi.advanceTimersByTime(1999);
    expect(isShown(id)).toBe(true);
    vi.advanceTimersByTime(1);
    expect(isShown(id)).toBe(false);
  });

  test("stays paused until every pause reason has ended", () => {
    const id = showToast({ type: "success", message: "Message" });

    pauseToast(id, "hover");
    pauseToast(id, "focus");
    resumeToast(id, "hover");
    vi.advanceTimersByTime(60000);
    expect(isShown(id)).toBe(true);

    resumeToast(id, "focus");
    vi.advanceTimersByTime(5000);
    expect(isShown(id)).toBe(false);
  });

  test("pauses every toast while the window has no focus, including toasts raised meanwhile", () => {
    const before = showToast({ type: "success", message: "Before" });
    setWindowFocused(false);
    const during = showToast({ type: "success", message: "During" });

    vi.advanceTimersByTime(60000);
    expect(isShown(before)).toBe(true);
    expect(isShown(during)).toBe(true);

    setWindowFocused(true);
    vi.advanceTimersByTime(5000);
    expect(isShown(before)).toBe(false);
    expect(isShown(during)).toBe(false);
  });

  test("does not resume a hovered toast when the window regains focus", () => {
    const id = showToast({ type: "success", message: "Message" });
    pauseToast(id, "hover");
    setWindowFocused(false);

    setWindowFocused(true);
    vi.advanceTimersByTime(60000);

    expect(isShown(id)).toBe(true);
  });

  test("calls the close handler once, whether the toast times out or is closed", () => {
    const onTimeout = vi.fn();
    const onClose = vi.fn();
    showToast({ type: "info", message: "Times out", onClose: onTimeout });
    const closed = showToast({ type: "info", message: "Closed", onClose });

    closeToast(closed);
    closeToast(closed);
    vi.advanceTimersByTime(5000);

    expect(onClose).toHaveBeenCalledOnce();
    expect(onTimeout).toHaveBeenCalledOnce();
  });

  test("ignores updates, pauses and closes for a toast that is not shown", () => {
    const id = showToast({ type: "info", message: "Message" });
    closeToast(id);

    expect(() => {
      updateToast(id, { type: "error", title: "Title" });
      pauseToast(id, "hover");
      resumeToast(id, "hover");
      closeToast(id);
    }).not.toThrow();
    expect(toasts).toHaveLength(0);
  });

  test("updates the type and title of a shown toast", () => {
    const id = showToast({ type: "warning", title: "Expiring", content: () => "Content", persistent: true });

    updateToast(id, { type: "error", title: "Expired" });

    expect(toasts[0]).toMatchObject({ type: "error", title: "Expired" });
  });

  test("clears every toast without calling close handlers or leaving timers behind", () => {
    const onClose = vi.fn();
    showToast({ type: "info", message: "Message", onClose });
    setWindowFocused(false);

    clearToasts();
    vi.advanceTimersByTime(60000);

    expect(toasts).toHaveLength(0);
    expect(onClose).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});

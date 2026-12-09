import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/vue";
import ToastContainer from "./ToastContainer.vue";
import { createPinia, setActivePinia } from "pinia";
import { useToastStore, type ToastStore } from "@/stores/ToastStore";
import { toast } from "@/composables/toast";

describe("ToastContainer", () => {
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

  test("renders each toast as an alert that names its type, title and message", async () => {
    render(ToastContainer);

    toast.error("Could not save the redirect", { title: "Save failed" });

    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("Error:")).toHaveClass("visually-hidden");
    expect(within(alert).getByText("Save failed")).toBeInTheDocument();
    expect(within(alert).getByText("Could not save the redirect")).toBeInTheDocument();
  });

  test("renders markup in a message as text", async () => {
    render(ToastContainer);

    toast.error('Failed: <img src="x" onerror="alert(1)"><b>bold</b>');

    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText('Failed: <img src="x" onerror="alert(1)"><b>bold</b>')).toBeInTheDocument();
    expect(alert.querySelector("img, b")).toBeNull();
  });

  test("shows a toast that was raised before the container mounted", async () => {
    toast.info("Raised early");

    render(ToastContainer);

    expect(await screen.findByText("Raised early")).toBeInTheDocument();
  });

  test("removes a toast when its close button is clicked", async () => {
    render(ToastContainer);
    toast.success("Saved", { persistent: true });
    const alert = await screen.findByRole("alert");

    await fireEvent.click(within(alert).getByRole("button", { name: "Close" }));

    expect(store.toasts).toHaveLength(0);
  });

  test("keeps a toast open while the pointer is over it", async () => {
    render(ToastContainer);
    toast.success("Saved");
    const alert = await screen.findByRole("alert");

    await fireEvent.mouseEnter(alert);
    vi.advanceTimersByTime(60000);
    expect(store.toasts).toHaveLength(1);

    await fireEvent.mouseLeave(alert);
    vi.advanceTimersByTime(5000);
    expect(store.toasts).toHaveLength(0);
  });

  test("keeps a toast open while keyboard focus is inside it", async () => {
    render(ToastContainer);
    toast.success("Saved");
    const alert = await screen.findByRole("alert");
    const close = within(alert).getByRole("button", { name: "Close" });

    await fireEvent.focusIn(close);
    vi.advanceTimersByTime(60000);
    expect(store.toasts).toHaveLength(1);

    await fireEvent.focusOut(close, { relatedTarget: document.body });
    vi.advanceTimersByTime(5000);
    expect(store.toasts).toHaveLength(0);
  });

  test("keeps toasts open while the browser window has no focus", async () => {
    render(ToastContainer);
    toast.success("Saved");
    await screen.findByRole("alert");

    await fireEvent.blur(window);
    vi.advanceTimersByTime(60000);
    expect(store.toasts).toHaveLength(1);

    await fireEvent.focus(window);
    vi.advanceTimersByTime(5000);
    expect(store.toasts).toHaveLength(0);
  });

  test("clears the toasts when it unmounts", async () => {
    const { unmount } = render(ToastContainer);
    toast.info("Message", { persistent: true });
    await screen.findByRole("alert");

    unmount();

    expect(store.toasts).toHaveLength(0);
  });
});

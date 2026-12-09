import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/vue";
import { nextTick } from "vue";
import ToastContainer from "./ToastContainer.vue";
import { createPinia, setActivePinia } from "pinia";
import { useToastStore, type ToastStore } from "@/stores/ToastStore";
import { toast } from "@/composables/toast";

function addHost(store: ToastStore, place: (host: HTMLElement) => void = (host) => document.body.append(host)) {
  const host = document.createElement("div");
  place(host);
  store.addToastHost(host);
  return host;
}

describe("ToastContainer", () => {
  let store: ToastStore;

  beforeEach(() => {
    vi.useFakeTimers();
    setActivePinia(createPinia());
    store = useToastStore();
  });

  afterEach(() => {
    store.clear();
    vi.restoreAllMocks();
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

    await fireEvent.click(within(alert).getByRole("button", { name: "Close notification" }));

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
    const close = within(alert).getByRole("button", { name: "Close notification" });

    close.focus();
    vi.advanceTimersByTime(60000);
    expect(store.toasts).toHaveLength(1);

    close.blur();
    vi.advanceTimersByTime(5000);
    expect(store.toasts).toHaveLength(0);
  });

  test("keeps the timer running when focus that is not visible enters a toast, as after a mouse click", async () => {
    render(ToastContainer);
    toast.success("Saved");
    const alert = await screen.findByRole("alert");
    const close = within(alert).getByRole("button", { name: "Close notification" });
    const matches = close.matches.bind(close);
    vi.spyOn(close, "matches").mockImplementation((selector: string) => selector !== ":focus-visible" && matches(selector));

    close.focus();
    vi.advanceTimersByTime(5000);

    expect(store.toasts).toHaveLength(0);
  });

  test("never moves focus to a new toast", async () => {
    render(ToastContainer);
    const before = document.activeElement;

    toast.error("Failed");
    await screen.findByRole("alert");

    expect(document.activeElement).toBe(before);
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

  test("keeps toasts open when the window does not have focus as the container mounts", async () => {
    vi.spyOn(document, "hasFocus").mockReturnValue(false);
    render(ToastContainer);
    toast.success("Saved");
    await screen.findByRole("alert");

    vi.advanceTimersByTime(60000);

    expect(store.toasts).toHaveLength(1);
  });

  test("renders the toasts in a region named Notifications", async () => {
    render(ToastContainer);
    toast.info("Message");

    const region = screen.getByRole("region", { name: "Notifications" });

    expect(region).toContainElement(await screen.findByRole("alert"));
  });

  test("shows the toasts inside the latest toast host and back on the page when it is removed", async () => {
    render(ToastContainer);
    toast.info("Message", { persistent: true });
    await screen.findByRole("alert");

    const host = addHost(store);
    await nextTick();
    expect(host).toContainElement(screen.getByRole("alert"));

    store.removeToastHost(host);
    await nextTick();
    expect(host).not.toContainElement(screen.getByRole("alert"));
    host.remove();
  });

  test("follows the order toast hosts were added in, not their order in the page", async () => {
    render(ToastContainer);
    toast.info("Message", { persistent: true });
    await screen.findByRole("alert");

    const first = addHost(store);
    const second = addHost(store, (host) => document.body.prepend(host));
    await nextTick();
    expect(second).toContainElement(screen.getByRole("alert"));

    store.removeToastHost(second);
    await nextTick();
    expect(first).toContainElement(screen.getByRole("alert"));
    first.remove();
    second.remove();
  });

  describe("where the browser supports popovers", () => {
    let showPopover: ReturnType<typeof vi.fn<() => void>>;

    beforeEach(() => {
      showPopover = vi.fn<() => void>();
      HTMLElement.prototype.showPopover = showPopover;
      HTMLElement.prototype.hidePopover = vi.fn<() => void>();
    });

    afterEach(() => {
      delete (HTMLElement.prototype as Partial<HTMLElement>).showPopover;
      delete (HTMLElement.prototype as Partial<HTMLElement>).hidePopover;
    });

    test("shows the toast stack as a manual popover", () => {
      render(ToastContainer);

      const stack = showPopover.mock.contexts[0] as HTMLElement;
      expect(stack).toHaveAttribute("popover", "manual");
      expect(stack).toHaveAttribute("aria-label", "Notifications");
    });

    test("shows the popover again after it moves into a toast host, so it is above the dialog", async () => {
      render(ToastContainer);
      showPopover.mockClear();

      const host = addHost(store);
      await nextTick();

      expect(showPopover).toHaveBeenCalledOnce();
      expect(host).toContainElement(showPopover.mock.contexts[0] as HTMLElement);
      host.remove();
    });

    test("shows the popover again after it moves back to the page", async () => {
      render(ToastContainer);
      const host = addHost(store);
      await nextTick();
      showPopover.mockClear();

      store.removeToastHost(host);
      await nextTick();

      expect(showPopover).toHaveBeenCalledOnce();
      expect(host).not.toContainElement(showPopover.mock.contexts[0] as HTMLElement);
      host.remove();
    });

    test("shows the popover again when the same host is registered again, as when a dialog closes and reopens at once", async () => {
      render(ToastContainer);
      const host = addHost(store);
      await nextTick();
      showPopover.mockClear();

      store.removeToastHost(host);
      store.addToastHost(host);
      await nextTick();

      expect(showPopover).toHaveBeenCalledOnce();
      host.remove();
    });
  });

  test("releases the focus pause when the stack moves, since that takes focus out of it", async () => {
    render(ToastContainer);
    toast.success("Saved");
    const host = addHost(store);
    await nextTick();
    within(host).getByRole("button", { name: "Close notification" }).focus();

    host.remove();
    store.removeToastHost(host);
    await nextTick();
    vi.advanceTimersByTime(5000);

    expect(store.toasts).toHaveLength(0);
  });

  test("keeps the focus pause when an earlier toast host goes away and the stack stays where it is", async () => {
    render(ToastContainer);
    toast.success("Saved");
    const earlier = addHost(store);
    const later = addHost(store);
    await nextTick();
    within(later).getByRole("button", { name: "Close notification" }).focus();

    store.removeToastHost(earlier);
    await nextTick();
    vi.advanceTimersByTime(60000);

    expect(store.toasts).toHaveLength(1);
    earlier.remove();
    later.remove();
  });

  test("stops following window focus once it unmounts", async () => {
    const { unmount } = render(ToastContainer);
    unmount();
    toast.success("Saved");

    await fireEvent.blur(window);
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

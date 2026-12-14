import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/vue";
import { defineComponent, h, nextTick, ref } from "vue";
import ToastContainer from "./ToastContainer.vue";
import ToastNotification from "./ToastNotification.vue";
import { createPinia, setActivePinia } from "pinia";
import { useToastStore, type ToastType } from "@/stores/ToastStore";

function renderToast(initial: { open: boolean; type?: ToastType; title?: string; persistent?: boolean }) {
  const open = ref(initial.open);
  const type = ref<ToastType>(initial.type ?? "error");
  const title = ref(initial.title);
  const url = ref("https://servicecontrol:33333");
  const shown = ref(true);

  const Host = defineComponent(() => () => [
    h(ToastContainer),
    shown.value
      ? h(
          ToastNotification,
          {
            open: open.value,
            "onUpdate:open": (value: boolean) => (open.value = value),
            type: type.value,
            title: title.value,
            persistent: initial.persistent,
          },
          () => [`Could not connect to ServiceControl at ${url.value}. `, h("a", { href: "#/configuration/connections" }, "View connection settings")]
        )
      : null,
  ]);
  render(Host);

  return { open, type, title, url, shown };
}

describe("ToastNotification", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    setActivePinia(createPinia());
  });

  afterEach(() => {
    useToastStore().clear();
    vi.useRealTimers();
  });

  test("renders its slot as the toast content while open", async () => {
    renderToast({ open: true });

    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("Could not connect to ServiceControl at https://servicecontrol:33333.", { exact: false })).toBeInTheDocument();
    expect(within(alert).getByRole("link", { name: "View connection settings" })).toHaveAttribute("href", "#/configuration/connections");
  });

  test("renders its actions slot on a row of its own after the content", async () => {
    const showRetry = ref(true);
    const Host = defineComponent(() => () => [
      h(ToastContainer),
      h(
        ToastNotification,
        { open: true, type: "error" },
        {
          default: () => "Save failed.",
          actions: () => (showRetry.value ? [h("button", { type: "button" }, "Retry")] : []),
        }
      ),
    ]);
    render(Host);

    const alert = await screen.findByRole("alert");
    const row = within(alert).getByRole("button", { name: "Retry" }).parentElement!;
    expect(row).toHaveClass("toast-actions");
    expect(row).not.toContainElement(within(alert).getByText("Save failed."));
    expect(within(alert).getByText("Save failed.").compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    showRetry.value = false;
    await nextTick();
    expect(alert.querySelector(".toast-actions")).toBeNull();
  });

  test("shows nothing while closed, and shows and hides as open changes", async () => {
    const { open } = renderToast({ open: false });
    await nextTick();
    expect(screen.queryByRole("alert")).toBeNull();

    open.value = true;
    expect(await screen.findByRole("alert")).toBeInTheDocument();

    open.value = false;
    await nextTick();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("sets open to false when the close button is clicked", async () => {
    const { open } = renderToast({ open: true });
    const alert = await screen.findByRole("alert");

    await fireEvent.click(within(alert).getByRole("button", { name: "Close notification" }));

    expect(open.value).toBe(false);
  });

  test("sets open to false when it times out", async () => {
    const { open } = renderToast({ open: true, type: "error" });
    await screen.findByRole("alert");

    vi.advanceTimersByTime(10000);

    expect(open.value).toBe(false);
  });

  test("stays open past the timeout when persistent", async () => {
    const { open } = renderToast({ open: true, persistent: true });
    await screen.findByRole("alert");

    vi.advanceTimersByTime(60000);

    expect(open.value).toBe(true);
  });

  test("updates the shown toast when its type, title or slot content change", async () => {
    const { type, title, url } = renderToast({ open: true, type: "warning", title: "Expiring", persistent: true });
    await screen.findByRole("alert");

    type.value = "error";
    title.value = "Expired";
    url.value = "https://other:33333";
    await nextTick();
    await nextTick();

    const alerts = screen.getAllByRole("alert");
    expect(alerts).toHaveLength(1);
    expect(within(alerts[0]!).getByText("Error:")).toBeInTheDocument();
    expect(within(alerts[0]!).getByText("Expired")).toBeInTheDocument();
    expect(within(alerts[0]!).getByText("https://other:33333", { exact: false })).toBeInTheDocument();
  });

  test("removes its toast when it unmounts", async () => {
    const { shown } = renderToast({ open: true, persistent: true });
    await screen.findByRole("alert");

    shown.value = false;
    await nextTick();

    expect(screen.queryByRole("alert")).toBeNull();
  });
});

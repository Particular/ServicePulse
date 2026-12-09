import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { useToastStore, type ToastStore } from "@/stores/ToastStore";
import { toast } from "./toast";

describe("toast", () => {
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

  test.each(["success", "info", "warning", "error"] as const)("raises a %s toast with only a message", (type) => {
    toast[type]("Message");

    expect(store.toasts).toEqual([expect.objectContaining({ type, message: "Message", title: undefined })]);
  });

  test("passes the title through", () => {
    toast.info("Please email the report", { title: "Report Downloaded" });

    expect(store.toasts[0]).toMatchObject({ title: "Report Downloaded", message: "Please email the report" });
  });

  test("keeps a persistent toast open and closes a default one", () => {
    toast.success("Persistent", { persistent: true });
    toast.success("Default");

    vi.advanceTimersByTime(60000);

    expect(store.toasts.map((t) => t.message)).toEqual(["Persistent"]);
  });
});

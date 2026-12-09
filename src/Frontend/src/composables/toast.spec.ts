import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { clearToasts, toasts } from "@/components/toast/toastQueue";
import { toast } from "./toast";

describe("toast", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    clearToasts();
  });

  afterEach(() => {
    clearToasts();
    vi.useRealTimers();
  });

  test.each(["success", "info", "warning", "error"] as const)("raises a %s toast with only a message", (type) => {
    toast[type]("Message");

    expect(toasts).toEqual([expect.objectContaining({ type, message: "Message", title: undefined })]);
  });

  test("passes the title through", () => {
    toast.info("Please email the report", { title: "Report Downloaded" });

    expect(toasts[0]).toMatchObject({ title: "Report Downloaded", message: "Please email the report" });
  });

  test("keeps a persistent toast open and closes a default one", () => {
    toast.success("Persistent", { persistent: true });
    toast.success("Default");

    vi.advanceTimersByTime(60000);

    expect(toasts.map((t) => t.message)).toEqual(["Persistent"]);
  });
});

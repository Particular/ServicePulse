import { beforeEach, describe, expect, test, vi } from "vitest";
import { showActionFailure } from "@/components/datamigration/migrationToasts";

const mocks = vi.hoisted(() => ({ toast: { success: vi.fn(), info: vi.fn(), warning: vi.fn(), error: vi.fn() } }));

vi.mock("@/composables/toast", () => ({
  toast: mocks.toast,
}));

describe("showActionFailure", () => {
  beforeEach(() => {
    Object.values(mocks.toast).forEach((show) => show.mockReset());
  });

  test("a 409 shows the reason as information", () => {
    showActionFailure("Could not pause Event log", { ok: false, status: 409, reason: "Event log is Paused, so pause is not available." });

    expect(mocks.toast.info).toHaveBeenCalledWith("Event log is Paused, so pause is not available.", { title: "Could not pause Event log" });
  });

  test.each([null, 400, 500, 501])("a %s failure shows the reason as an error", (status) => {
    showActionFailure("Could not cancel the migration", { ok: false, status, reason: "ServiceControl did not accept the request. Try again." });

    expect(mocks.toast.error).toHaveBeenCalledWith("ServiceControl did not accept the request. Try again.", { title: "Could not cancel the migration" });
  });

  test("a 403 adds no toast to the one authFetch shows", () => {
    showActionFailure("Could not pause Event log", { ok: false, status: 403, reason: null });

    Object.values(mocks.toast).forEach((show) => expect(show).not.toHaveBeenCalled());
  });
});

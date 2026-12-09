import { beforeEach, describe, expect, test, vi } from "vitest";
import { TYPE } from "vue-toastification";
import { showActionFailure } from "@/components/datamigration/migrationToasts";

const mocks = vi.hoisted(() => ({ showToast: vi.fn() }));

vi.mock("@/composables/toast", () => ({
  useShowToast: mocks.showToast,
}));

describe("showActionFailure", () => {
  beforeEach(() => {
    mocks.showToast.mockReset();
  });

  test("a 409 shows the reason as information", () => {
    showActionFailure("Could not pause Event log", { ok: false, status: 409, reason: "Event log is Paused, so pause is not available." });

    expect(mocks.showToast).toHaveBeenCalledWith(TYPE.INFO, "Could not pause Event log", "Event log is Paused, so pause is not available.");
  });

  test.each([null, 400, 500, 501])("a %s failure shows the reason as an error", (status) => {
    showActionFailure("Could not cancel the migration", { ok: false, status, reason: "ServiceControl did not accept the request. Try again." });

    expect(mocks.showToast).toHaveBeenCalledWith(TYPE.ERROR, "Could not cancel the migration", "ServiceControl did not accept the request. Try again.");
  });

  test("a 403 adds no toast to the one authFetch shows", () => {
    showActionFailure("Could not pause Event log", { ok: false, status: 403, reason: null });

    expect(mocks.showToast).not.toHaveBeenCalled();
  });
});

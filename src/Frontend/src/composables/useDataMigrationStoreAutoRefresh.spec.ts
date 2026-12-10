import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { defineComponent, h } from "vue";
import { createPinia, setActivePinia } from "pinia";
import { makeDriverForTests, render, screen } from "@component-test-utils";
import { waitFor } from "@testing-library/vue";
import DataMigrationBanner from "@/components/datamigration/DataMigrationBanner.vue";
import useDataMigrationStoreAutoRefresh from "@/composables/useDataMigrationStoreAutoRefresh";
import { useDataMigrationStore } from "@/stores/DataMigrationStore";
import * as precondition from "../../test/preconditions";
import { mockServer } from "../../test/mock-server";
import { useEnvironmentAndVersionsStore } from "@/stores/EnvironmentAndVersionsStore";
import { minimumSCVersionForDataMigration } from "@/components/datamigration/isDataMigrationSupported";

const migrationUrl = () => `${window.defaultConfig.service_control_url}migration`;

const Consumer = defineComponent({
  setup() {
    useDataMigrationStoreAutoRefresh();
    return () => h("div");
  },
});

let statusRequests = 0;

describe("useDataMigrationStoreAutoRefresh", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    useEnvironmentAndVersionsStore().environment.sc_version = minimumSCVersionForDataMigration;
    statusRequests = 0;
    mockServer.events.on("request:start", ({ request }) => {
      if (request.method === "GET" && request.url === migrationUrl()) {
        statusRequests += 1;
      }
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    mockServer.events.removeAllListeners();
  });

  test("a consumer loads the migration without the side bar being mounted", async () => {
    await makeDriverForTests().setUp(precondition.hasDataMigrationCopying());

    render(DataMigrationBanner, { global: { stubs: { RouterLink: { template: "<a><slot /></a>" } } } });

    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Data migration in progress"));
    expect(statusRequests).toBeGreaterThan(0);
  });

  test("keeps polling while a consumer remains mounted and stops when the last one unmounts", async () => {
    await makeDriverForTests().setUp(precondition.hasDataMigrationCopying());
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const first = render(Consumer);
    const second = render(Consumer);
    await vi.advanceTimersByTimeAsync(0);
    await waitFor(() => expect(useDataMigrationStore().availability).toBe("available"));

    first.unmount();
    const before = statusRequests;
    await vi.advanceTimersByTimeAsync(11_000);
    await vi.waitFor(() => expect(statusRequests).toBeGreaterThan(before));

    second.unmount();
    await vi.advanceTimersByTimeAsync(0);
    const afterStop = statusRequests;
    await vi.advanceTimersByTimeAsync(180_000);

    expect(statusRequests).toBe(afterStop);
    expect(vi.getTimerCount()).toBe(0);
  });

  test("no migration loads once and stops the poll without leaving a timer behind", async () => {
    await makeDriverForTests().setUp(precondition.hasNoDataMigration());
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    render(Consumer);
    await vi.advanceTimersByTimeAsync(0);
    await waitFor(() => expect(useDataMigrationStore().availability).toBe("not-applicable"));
    const requests = statusRequests;

    await vi.advanceTimersByTimeAsync(600_000);

    expect(requests).toBe(1);
    expect(statusRequests).toBe(requests);
    expect(vi.getTimerCount()).toBe(0);
  });

  test("a forbidden migration stops the poll without leaving a timer behind", async () => {
    await makeDriverForTests().setUp(precondition.hasDataMigrationForbidden());
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    render(Consumer);
    await vi.advanceTimersByTimeAsync(0);
    await waitFor(() => expect(useDataMigrationStore().availability).toBe("forbidden"));
    const requests = statusRequests;

    await vi.advanceTimersByTimeAsync(600_000);

    expect(statusRequests).toBe(requests);
    expect(vi.getTimerCount()).toBe(0);
  });
});

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { flushPromises } from "@vue/test-utils";
import { TYPE } from "vue-toastification";
import { makeDriverForTests } from "@component-test-utils";
import * as precondition from "../../test/preconditions";
import { mockServer } from "../../test/mock-server";
import { migrationActionOutcomeTemplate, migrationCopiesFromOutcomeTemplate, migrationStatusTemplate } from "../../test/mocks/data-migration-template";
import type { Driver } from "../../test/driver";
import { copiesFromForbiddenText, copiesFromUnknownOutcomeText, startForbiddenText, startUnknownOutcomeText, useDataMigrationStore } from "@/stores/DataMigrationStore";
import { useAllowedRoutesStore, type ManifestEntry } from "@/stores/AllowedRoutesStore";
import { useAuthStore } from "@/stores/AuthStore";
import { useEnvironmentAndVersionsStore } from "@/stores/EnvironmentAndVersionsStore";
import { useTimestampZone } from "@/composables/timestampZone";
import { formatCopiesFrom } from "@/composables/migrationDateFormat";
import { categoryLabel, type NormalizedMigrationCategory } from "@/resources/DataMigration";
import { minimumSCVersionForDataMigration } from "@/components/datamigration/isDataMigrationSupported";

const mocks = vi.hoisted(() => ({ showToast: vi.fn() }));

vi.mock("@/composables/toast", () => ({
  useShowToast: mocks.showToast,
}));

type SetupFactory = Parameters<Driver["setUp"]>[0];

const serviceControlUrl = () => window.defaultConfig.service_control_url;
const migrationUrl = () => `${serviceControlUrl()}migration`;
const copiesFromUrl = () => `${migrationUrl()}/categories/:categoryId/copies-from`;
const categoryActionUrl = (action: string) => `${migrationUrl()}/categories/:categoryId/${action}`;
const archived = "ArchivedAndResolvedFailedMessages";

let statusRequests = 0;

function gateWithRoutes(routeKeys: string[]) {
  const auth = useAuthStore();
  auth.authEnabled = true;
  auth.isAuthenticated = true;
  auth.token = "test-token";
  const routesStore = useAllowedRoutesStore();
  routesStore.routes = new Map<string, ManifestEntry>(routeKeys.map((key) => [key, { method: "", url_template: "" }]));
  routesStore.loaded = true;
  routesStore.loadAttempted = true;
}

async function setup(...factories: SetupFactory[]) {
  const driver = makeDriverForTests();
  await factories.reduce<Promise<unknown>>((previous, factory) => previous.then(() => driver.setUp(factory)), Promise.resolve());
  return { driver, store: useDataMigrationStore() };
}

function category(store: ReturnType<typeof useDataMigrationStore>, categoryId: string): NormalizedMigrationCategory {
  const found = store.response?.categories.find((row) => row.category_id === categoryId);
  if (!found) {
    throw new Error(`No category ${categoryId}`);
  }
  return found;
}

describe("DataMigrationStore", () => {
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
    mockServer.events.removeAllListeners();
    mockServer.resetHandlers();
    useTimestampZone().zone.value = "local";
  });

  describe("availability", () => {
    test("a ServiceControl older than 7.1.0 is unsupported without a status request", async () => {
      useEnvironmentAndVersionsStore().environment.sc_version = "7.0.9";
      const { store } = await setup(precondition.hasDataMigrationCopying());

      await store.refresh();

      expect(store.availability).toBe("unsupported");
      expect(statusRequests).toBe(0);
      expect(store.showNavItem).toBe(false);
      expect(store.showDashboardBanner).toBe(false);
    });

    test("a ServiceControl version that drops below 7.1.0 after a live answer hides the migration", async () => {
      const { store } = await setup(precondition.hasDataMigrationCopying());
      await store.refresh();
      expect(store.showNavItem).toBe(true);

      useEnvironmentAndVersionsStore().environment.sc_version = "7.0.9";
      await flushPromises();

      expect(store.availability).toBe("unsupported");
      expect(store.response).toBeNull();
      expect(store.showNavItem).toBe(false);
    });

    test("a version that drops below 7.1.0 while a status request is in flight wins over its answer", async () => {
      const { store } = await setup(precondition.hasDataMigrationCopying());
      mockServer.events.on("request:start", ({ request }) => {
        if (request.url === migrationUrl()) {
          useEnvironmentAndVersionsStore().environment.sc_version = "7.0.9";
        }
      });

      await store.refresh();

      expect(store.availability).toBe("unsupported");
      expect(store.showNavItem).toBe(false);
    });

    test("a version that reaches 7.1.0 after an older one loads the migration again", async () => {
      useEnvironmentAndVersionsStore().environment.sc_version = "7.0.9";
      const { store } = await setup(precondition.hasDataMigrationCopying());
      await store.refresh();

      useEnvironmentAndVersionsStore().environment.sc_version = "7.1.0";
      await vi.waitFor(() => expect(store.availability).toBe("available"));
    });

    test("a version that has not loaded yet makes no status request until 7.1.0 arrives", async () => {
      useEnvironmentAndVersionsStore().environment.sc_version = "";
      const { store } = await setup(precondition.hasDataMigrationCopying());

      await store.refresh();
      expect(statusRequests).toBe(0);

      useEnvironmentAndVersionsStore().environment.sc_version = "7.1.0";
      await vi.waitFor(() => expect(store.availability).toBe("available"));
    });

    test("a live phase makes the migration available and polls every 5 seconds", async () => {
      const { store } = await setup(precondition.hasDataMigrationCopying());

      await store.refresh();

      expect(store.availability).toBe("available");
      expect(store.response?.phase).toBe("copying");
      expect(store.response?.copier.current_category_id).toBe("ArchivedAndResolvedFailedMessages");
      expect(store.showNavItem).toBe(true);
      expect(store.showDashboardBanner).toBe(true);
      expect(store.pollIntervalMs).toBe(5000);
      expect(store.severity).toBe("info");
      expect(store.lastLoadError).toBeNull();
    });

    test("phase none is not applicable and polls every 60 seconds", async () => {
      const { store } = await setup(precondition.hasNoDataMigration());

      await store.refresh();

      expect(store.availability).toBe("not-applicable");
      expect(store.showNavItem).toBe(false);
      expect(store.showDashboardBanner).toBe(false);
      expect(store.pollIntervalMs).toBe(60000);
      expect(store.severity).toBe("none");
    });

    test("501 from a RavenDB primary is not applicable", async () => {
      const { store } = await setup(precondition.hasDataMigrationNotSupported());

      await store.refresh();

      expect(store.availability).toBe("not-applicable");
      expect(store.response).toBeNull();
      expect(store.showNavItem).toBe(false);
    });

    test("404 from an older ServiceControl is unsupported", async () => {
      const { store } = await setup(precondition.hasOlderServiceControlWithoutMigration());

      await store.refresh();

      expect(store.availability).toBe("unsupported");
      expect(store.response).toBeNull();
      expect(store.showNavItem).toBe(false);
      expect(store.pollIntervalMs).toBe(60000);
    });

    test("403 is forbidden and stops polling", async () => {
      const { store } = await setup(precondition.hasDataMigrationForbidden());

      await store.refresh();
      await store.refresh();

      expect(store.availability).toBe("forbidden");
      expect(store.pollIntervalMs).toBe(0);
      expect(store.showNavItem).toBe(false);
      expect(statusRequests).toBe(1);
    });

    test("a manifest that denies the status route but lists another migration route is forbidden and sends no request", async () => {
      const { store } = await setup(precondition.hasDataMigrationCopying());
      gateWithRoutes(["GET /api/errors", "POST /api/migration/categories/{}/pause"]);

      await store.refresh();

      expect(store.availability).toBe("forbidden");
      expect(store.pollIntervalMs).toBe(0);
      expect(statusRequests).toBe(0);
    });

    test("a manifest without any migration route comes from an older ServiceControl and sends no request", async () => {
      const { store } = await setup(precondition.hasDataMigrationCopying());
      gateWithRoutes(["GET /api/errors"]);

      await store.refresh();

      expect(store.availability).toBe("unsupported");
      expect(store.showNavItem).toBe(false);
      expect(store.pollIntervalMs).toBe(60000);
      expect(statusRequests).toBe(0);
    });

    test("a failure before any answer is unreachable without a response", async () => {
      const { driver, store } = await setup();
      driver.mockEndpoint(migrationUrl(), { status: 500, body: {} });

      await store.refresh();

      expect(store.availability).toBe("unreachable");
      expect(store.response).toBeNull();
      expect(store.isStale).toBe(false);
      expect(store.showNavItem).toBe(false);
      expect(store.lastLoadError?.message).toBeTruthy();
      expect(store.lastLoadError?.at).toBeTruthy();
    });

    test.each([
      ["a 204 without a body", () => ({ status: 204, body: null })],
      ["a body without the copier", () => ({ status: 200, body: { phase: "copying", optional: {}, categories: [] } })],
      ["a body without the optional counts", () => ({ status: 200, body: { phase: "copying", copier: { run_state: "idle", has_error: false }, categories: [] } })],
    ])("%s is unreachable with a message that names the response", async (_name, respond) => {
      const { driver, store } = await setup();
      driver.mockEndpoint(migrationUrl(), respond());

      await store.refresh();

      expect(store.availability).toBe("unreachable");
      expect(store.response).toBeNull();
      expect(store.lastLoadError?.message).toBe("ServiceControl returned a migration status that this version of ServicePulse cannot read.");
    });

    test("a failure after a live answer keeps the last response, the nav item and the fast poll", async () => {
      const { driver, store } = await setup(precondition.hasDataMigrationCopying());
      await store.refresh();
      driver.mockEndpoint(migrationUrl(), { networkError: true });

      await store.refresh();

      expect(store.availability).toBe("unreachable");
      expect(store.response?.phase).toBe("copying");
      expect(store.isStale).toBe(true);
      expect(store.showNavItem).toBe(true);
      expect(store.showDashboardBanner).toBe(true);
      expect(store.pollIntervalMs).toBe(5000);
      expect(store.lastLoadError).not.toBeNull();

      await driver.setUp(precondition.hasDataMigrationCopying());
      await store.refresh();

      expect(store.availability).toBe("available");
      expect(store.isStale).toBe(false);
      expect(store.lastLoadError).toBeNull();
    });

    test("remembers when the last successful load happened and keeps it through failures", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      try {
        vi.setSystemTime(new Date("2026-11-18T10:00:00Z"));
        const { driver, store } = await setup(precondition.hasDataMigrationCopying());
        expect(store.lastLoadedAt).toBeNull();

        await store.refresh();
        expect(store.lastLoadedAt).toBe("2026-11-18T10:00:00.000Z");

        driver.mockEndpoint(migrationUrl(), { networkError: true });
        vi.setSystemTime(new Date("2026-11-18T10:05:00Z"));
        await store.refresh();
        vi.setSystemTime(new Date("2026-11-18T10:06:00Z"));
        await store.refresh();

        expect(store.lastLoadedAt).toBe("2026-11-18T10:00:00.000Z");
      } finally {
        vi.useRealTimers();
      }
    });

    test("forgets the last successful load when ServiceControl stops reporting a migration", async () => {
      const { driver, store } = await setup(precondition.hasDataMigrationCopying());
      await store.refresh();
      expect(store.lastLoadedAt).not.toBeNull();

      driver.mockEndpoint(migrationUrl(), { status: 501, body: migrationActionOutcomeTemplate("not_supported") });
      await store.refresh();

      expect(store.lastLoadedAt).toBeNull();
    });

    test("a finished migration keeps the nav item and the banner at info and polls every 60 seconds", async () => {
      const { store } = await setup(precondition.hasDataMigrationFinished());

      await store.refresh();

      expect(store.finished).toBe(true);
      expect(store.showNavItem).toBe(true);
      expect(store.showDashboardBanner).toBe(true);
      expect(store.pollIntervalMs).toBe(60000);
      expect(store.severity).toBe("info");
    });
  });

  describe("severity", () => {
    test.each([
      ["not started", "info", precondition.hasDataMigrationNotStarted()],
      ["waiting", "info", precondition.hasDataMigrationWaiting()],
      ["paused", "info", precondition.hasDataMigrationPaused()],
      ["cancelling", "info", precondition.hasDataMigrationCancelling()],
      ["failed", "warning", precondition.hasDataMigrationFailedOptionalCategory()],
      ["a Failed category while another copies", "warning", precondition.hasDataMigrationFailedWhileCopying()],
      ["source unreachable", "warning", precondition.hasDataMigrationSourceUnreachable()],
    ])("%s is %s", async (_name, expected, factory) => {
      const { store } = await setup(factory);

      await store.refresh();

      expect(store.severity).toBe(expected);
    });

    test("a Failed category while a cancel is pending is info, because the cancel abandons it", async () => {
      const status = precondition.createMigrationStatusFor("failed-while-copying");
      precondition.applyMigrationCancel(status, "2026-11-18T03:00:00Z");
      const { store } = await setup(precondition.hasDataMigrationStatus(status));

      await store.refresh();

      expect(store.response?.phase).toBe("cancelling");
      expect(store.optionalCategories.some((category) => category.operator_state === "failed")).toBe(true);
      expect(store.severity).toBe("info");
    });

    test.each(["cancelling", "finished"] as const)("a copier stopped on an error is not reported as stopped while the phase is %s", async (phase) => {
      const status = precondition.createMigrationStatusFor("source-unreachable");
      status.phase = phase;
      const { store } = await setup(precondition.hasDataMigrationStatus(status));

      await store.refresh();

      expect(store.response?.copier).toMatchObject({ run_state: "stopped", has_error: true });
      expect(store.copierStopped).toBe(false);
      expect(store.severity).toBe("info");
    });

    test("a copier stopped on an error is reported as stopped", async () => {
      const { store } = await setup(precondition.hasDataMigrationSourceUnreachable());

      await store.refresh();

      expect(store.copierStopped).toBe(true);
      expect(store.response?.phase).toBe("copying");
    });
  });

  describe("phase kind", () => {
    test.each([
      ["not started", "notStarted", precondition.hasDataMigrationNotStarted()],
      ["waiting", "waiting", precondition.hasDataMigrationWaiting()],
      ["copying", "copying", precondition.hasDataMigrationCopying()],
      ["paused", "paused", precondition.hasDataMigrationPaused()],
      ["cancelling", "cancelling", precondition.hasDataMigrationCancelling()],
      ["failed", "failed", precondition.hasDataMigrationFailedOptionalCategory()],
      ["finished", "finished", precondition.hasDataMigrationFinished()],
      ["a Failed category while another copies", "failedWhileCopying", precondition.hasDataMigrationFailedWhileCopying()],
      ["a copier stopped on an error", "copierStopped", precondition.hasDataMigrationSourceUnreachable()],
    ])("%s is %s", async (_name, expected, factory) => {
      const { store } = await setup(factory);

      await store.refresh();

      expect(store.phaseKind).toBe(expected);
    });

    test("is null before the first answer", async () => {
      const { store } = await setup(precondition.hasDataMigrationCopying());

      expect(store.phaseKind).toBeNull();
    });

    test("names the optional categories in a state by their labels", async () => {
      const { store } = await setup(precondition.hasDataMigrationFailedWhileCopying());

      await store.refresh();

      expect(store.namesIn("failed")).toEqual(store.optionalCategories.filter((category) => category.operator_state === "failed").map((category) => categoryLabel(category.category_id)));
      expect(store.namesIn("failed").length).toBeGreaterThan(0);
      expect(store.namesIn("abandoned")).toEqual([]);
    });
  });

  describe("derived state", () => {
    test("lists the optional categories by the kind the API reports", async () => {
      const { store } = await setup(precondition.hasDataMigrationFinished());

      await store.refresh();

      expect(store.optionalCategories.map((row) => row.category_id)).toEqual(["UnresolvedFailedMessages", "GroupComments", "EventLog", "ArchivedAndResolvedFailedMessages"]);
      expect(store.optionalCounts.abandoned).toBe(1);
    });

    test("counts every category, required and optional", async () => {
      const { store } = await setup(precondition.hasDataMigrationFinished());

      await store.refresh();

      const fixture = migrationStatusTemplate("finished");
      expect(store.allCounts).toEqual({ total: fixture.categories.length, done: fixture.categories.length - 1, abandoned: 1, failed: 0, copying: 0, waiting: 0, paused: 0, not_started: 0 });
    });

    describe("category order", () => {
      const row = (id: string, operatorState: NormalizedMigrationCategory["operator_state"], times: { started?: string; settled?: string } = {}) =>
        precondition.createMigrationCategory({
          category_id: id,
          operator_state: operatorState,
          ...(times.started ? { started_at: times.started } : {}),
          ...(times.settled ? { settled_at: times.settled } : {}),
        });

      async function orderOf(...rows: ReturnType<typeof row>[]) {
        const status = precondition.createMigrationStatus({ categories: rows, copier: { run_state: "running", current_category_id: "Copying", started_at: "2026-11-18T01:00:00Z", has_error: false } });
        const { store } = await setup(precondition.hasDataMigrationStatus(status));
        await store.refresh();
        return store.orderedCategories.map((entry) => entry.category_id);
      }

      test("puts Failed first, then Copying, Waiting, Paused, Not started, and settled rows last", async () => {
        const order = await orderOf(
          row("Done", "done", { settled: "2026-11-18T02:00:00Z" }),
          row("NotStarted", "notStarted"),
          row("Paused", "paused", { started: "2026-11-18T01:00:00Z" }),
          row("Waiting", "waiting", { started: "2026-11-18T03:00:00Z" }),
          row("Copying", "copying", { started: "2026-11-18T01:00:00Z" }),
          row("Failed", "failed", { started: "2026-11-18T01:00:00Z" })
        );

        expect(order).toEqual(["Failed", "Copying", "Waiting", "Paused", "NotStarted", "Done"]);
      });

      test("ranks a state this version does not know with the active rows, before Done and Abandoned", async () => {
        const order = await orderOf(
          row("Done", "done", { settled: "2026-11-18T02:00:00Z" }),
          row("Abandoned", "abandoned", { settled: "2026-11-18T01:00:00Z" }),
          row("Unknown", "quarantined" as NormalizedMigrationCategory["operator_state"], { started: "2026-11-18T01:00:00Z" }),
          row("Copying", "copying", { started: "2026-11-18T01:00:00Z" })
        );

        expect(order).toEqual(["Copying", "Unknown", "Done", "Abandoned"]);
      });

      test("orders a group by start time, newest first, with rows without one last and then by server order", async () => {
        const order = await orderOf(
          row("NoStartA", "copying"),
          row("Old", "copying", { started: "2026-11-18T01:00:00Z" }),
          row("New", "copying", { started: "2026-11-18T03:00:00Z" }),
          row("NoStartB", "copying"),
          row("SameA", "copying", { started: "2026-11-18T02:00:00Z" }),
          row("SameB", "copying", { started: "2026-11-18T02:00:00Z" })
        );

        expect(order).toEqual(["New", "SameA", "SameB", "Old", "NoStartA", "NoStartB"]);
      });

      test("puts Done and Abandoned together by settled time, newest first", async () => {
        const order = await orderOf(row("OldestDone", "done", { settled: "2026-11-17T01:00:00Z" }), row("Abandoned", "abandoned", { settled: "2026-11-18T05:00:00Z" }), row("NewDone", "done", { settled: "2026-11-18T06:00:00Z" }));

        expect(order).toEqual(["NewDone", "Abandoned", "OldestDone"]);
      });

      test("lists the oldest Done required category at the bottom of a finished migration", async () => {
        const { store } = await setup(precondition.hasDataMigrationFinished());

        await store.refresh();

        const order = store.orderedCategories.map((entry) => entry.category_id);
        expect(order).toHaveLength(store.response!.categories.length);
        expect(order[0]).toBe("RetryBatchHistory");
        expect(order[order.length - 1]).toBe("KnownEndpoints");
      });
    });

    describe("optional records", () => {
      test("sums processed rows and totals over the optional categories", async () => {
        const { store } = await setup(precondition.hasDataMigrationCopying());

        await store.refresh();

        const optional = store.optionalCategories;
        expect(store.optionalRecords).toEqual({
          processed: optional.reduce((sum, entry) => sum + entry.copied_count + entry.skipped_count + entry.already_present_count, 0),
          total: optional.reduce((sum, entry) => sum + (entry.source_total ?? 0), 0),
          hasTotal: true,
          atLeast: false,
          visible: true,
        });
      });

      test("reports at least when an optional category has no total", async () => {
        const { store } = await setup(precondition.hasDataMigrationStatus(precondition.createMigrationStatusFor("copying-missing-total")));

        await store.refresh();

        expect(store.optionalRecords).toMatchObject({ hasTotal: true, atLeast: true, visible: true });
        expect(store.optionalRecords.total).toBeGreaterThanOrEqual(store.optionalRecords.processed);
      });

      test("counts an empty optional category as having a total of zero", async () => {
        const status = precondition.createMigrationStatusFor("copying");
        const optional = status.categories.filter((row) => row.kind === "optional");
        optional.forEach((row, index) => {
          row.source_total = index === 0 ? 0 : (row.source_total ?? 10);
        });
        optional[0].copied_count = 0;
        optional[0].skipped_count = 0;
        optional[0].already_present_count = 0;
        const { store } = await setup(precondition.hasDataMigrationStatus(status));

        await store.refresh();

        expect(store.optionalRecords).toMatchObject({ hasTotal: true, atLeast: false, visible: true });
        expect(store.optionalRecords.total).toBe(optional.reduce((sum, row) => sum + (row.source_total ?? 0), 0));
      });

      test("is hidden when every optional category is empty", async () => {
        const status = precondition.createMigrationStatusFor("copying");
        for (const row of status.categories.filter((entry) => entry.kind === "optional")) {
          row.source_total = 0;
          row.copied_count = 0;
          row.skipped_count = 0;
          row.already_present_count = 0;
        }
        const { store } = await setup(precondition.hasDataMigrationStatus(status));

        await store.refresh();

        expect(store.optionalRecords).toMatchObject({ processed: 0, total: 0, visible: false });
      });

      test("is hidden when no optional category has a total and nothing was processed", async () => {
        const { store } = await setup(precondition.hasDataMigrationNotStarted());

        await store.refresh();

        expect(store.optionalRecords).toMatchObject({ processed: 0, hasTotal: false, visible: false });
      });
    });

    test("lists the outstanding optional categories", async () => {
      const { store } = await setup(precondition.hasDataMigrationCopying());

      await store.refresh();

      expect(store.outstanding.map((row) => row.category_id)).toEqual(["ArchivedAndResolvedFailedMessages"]);
      expect(store.isLastOutstanding("ArchivedAndResolvedFailedMessages")).toBe(true);
      expect(store.isLastOutstanding("EventLog")).toBe(false);
    });

    test("no category is the last outstanding one while two are outstanding", async () => {
      const { store } = await setup(precondition.hasDataMigrationFailedOptionalCategory());

      await store.refresh();

      expect(store.isLastOutstanding("EventLog")).toBe(false);
      expect(store.isLastOutstanding("ArchivedAndResolvedFailedMessages")).toBe(false);
    });

    test("offers cancel while the API lists it", async () => {
      const { driver, store } = await setup(precondition.hasDataMigrationCopying());
      await store.refresh();

      expect(store.canCancel).toBe(true);

      await driver.setUp(precondition.hasDataMigrationCancelling());
      await store.refresh();

      expect(store.canCancel).toBe(false);
    });

    test("offers acknowledge only while the API lists it", async () => {
      const { driver, store } = await setup(precondition.hasDataMigrationStatus({ ...precondition.createMigrationStatusFor("finished"), available_actions: [] }));
      await store.refresh();

      expect(store.canAcknowledge).toBe(false);

      await driver.setUp(precondition.hasDataMigrationStatus(precondition.createMigrationStatusFor("finished-to-acknowledge")));
      await store.refresh();

      expect(store.canAcknowledge).toBe(true);
    });

    test("withholds acknowledge when the manifest does not grant the route", async () => {
      const { store } = await setup(precondition.hasDataMigrationStatus(precondition.createMigrationStatusFor("finished-to-acknowledge")));
      gateWithRoutes(["GET /api/migration"]);

      await store.refresh();

      expect(store.canAcknowledge).toBe(false);
    });

    test("keeps the actions each category lists", async () => {
      const { store } = await setup(precondition.hasDataMigrationFailedOptionalCategory());

      await store.refresh();

      expect(category(store, "EventLog").available_actions).toEqual(["abandon"]);
      expect(category(store, archived).available_actions).toEqual(["retry", "abandon"]);
      expect(category(store, "GroupComments").available_actions).toEqual([]);
    });

    test("allows every category action without a manifest", async () => {
      const { store } = await setup(precondition.hasDataMigrationCopying());

      await store.refresh();

      expect((["start", "pause", "resume", "retry", "abandon"] as const).map((action) => store.canCallCategoryAction(action))).toEqual([true, true, true, true, true]);
    });

    test("withholds an action the manifest does not grant", async () => {
      const { store } = await setup(precondition.hasDataMigrationCopying());
      gateWithRoutes(["GET /api/migration", "POST /api/migration/cancel", "POST /api/migration/categories/{}/abandon"]);

      await store.refresh();

      expect(store.canCallCategoryAction("pause")).toBe(false);
      expect(store.canCallCategoryAction("abandon")).toBe(true);
      expect(store.canCancel).toBe(true);
      expect(store.canChangeCopiesFromRoute).toBe(false);
    });

    test("allows changing dates when the manifest grants the route", async () => {
      const { store } = await setup(precondition.hasDataMigrationCopying());
      gateWithRoutes(["GET /api/migration", "PUT /api/migration/categories/{}/copies-from"]);

      await store.refresh();

      expect(store.canChangeCopiesFromRoute).toBe(true);
    });
  });

  describe("time left", () => {
    test("is the remaining rows divided by the rate for the running category", async () => {
      const { store } = await setup(precondition.hasDataMigrationCopying());

      await store.refresh();

      expect(store.timeLeftFor(category(store, "ArchivedAndResolvedFailedMessages"))).toBeCloseTo((1900000 - 64283) / 30.1, 5);
    });

    test("is undefined for a category that is not running", async () => {
      const { store } = await setup(precondition.hasDataMigrationCopying());

      await store.refresh();

      expect(store.timeLeftFor(category(store, "EventLog"))).toBeUndefined();
    });

    test("is undefined without a total", async () => {
      const { store } = await setup(precondition.hasDataMigrationCopying({ withTotals: false }));

      await store.refresh();

      expect(store.timeLeftFor(category(store, "ArchivedAndResolvedFailedMessages"))).toBeUndefined();
    });

    test("is undefined without a rate or with a rate of zero", async () => {
      const { store } = await setup(precondition.hasDataMigrationCopying());

      await store.refresh();

      const running = category(store, "ArchivedAndResolvedFailedMessages");
      expect(store.timeLeftFor({ ...running, rows_per_second: null })).toBeUndefined();
      expect(store.timeLeftFor({ ...running, rows_per_second: 0 })).toBeUndefined();
    });

    test("is undefined once the processed rows reach the total", async () => {
      const { store } = await setup(precondition.hasDataMigrationCopying());

      await store.refresh();

      expect(store.timeLeftFor({ ...category(store, "ArchivedAndResolvedFailedMessages"), copied_count: 1899950 })).toBeUndefined();
    });

    test("is undefined while paused", async () => {
      const { store } = await setup(precondition.hasDataMigrationPaused());

      await store.refresh();

      expect(store.timeLeftFor({ ...category(store, "ArchivedAndResolvedFailedMessages"), rows_per_second: 30.1 })).toBeUndefined();
    });

    test("is undefined for a category that has not started", async () => {
      const { store } = await setup(precondition.hasDataMigrationWaiting());

      await store.refresh();

      expect(store.timeLeftFor(category(store, "EventLog"))).toBeUndefined();
    });
  });

  describe("category actions and cancel", () => {
    test("start posts no date, refreshes and shows no toast", async () => {
      const { driver, store } = await setup(precondition.hasDataMigrationNotStarted());
      const { requests } = await driver.setUp(precondition.hasDataMigrationActions());
      await store.refresh();

      const result = await store.start("GroupComments");

      expect(result).toEqual({ ok: true });
      expect(requests).toEqual([{ action: "start", categoryId: "GroupComments", body: null }]);
      expect(category(store, "GroupComments").operator_state).toBe("copying");
      expect(store.response?.phase).toBe("copying");
      expect(mocks.showToast).not.toHaveBeenCalled();
    });

    test("start from a date sends the date and returns ok", async () => {
      const { driver, store } = await setup(precondition.hasDataMigrationNotStarted());
      const { requests } = await driver.setUp(precondition.hasDataMigrationActions());
      await store.refresh();

      const result = await store.startFrom("EventLog", "2026-11-10T00:00:00Z");

      expect(result).toEqual({ ok: true });
      expect(requests).toEqual([{ action: "start", categoryId: "EventLog", body: { copies_from: "2026-11-10T00:00:00Z" } }]);
      expect(category(store, "EventLog").copy_range?.copies_from).toBe("2026-11-10T00:00:00Z");
      expect(mocks.showToast).not.toHaveBeenCalled();
    });

    test("start from the earliest date sends null", async () => {
      const { driver, store } = await setup(precondition.hasDataMigrationNotStarted());
      const { requests } = await driver.setUp(precondition.hasDataMigrationActions());
      await store.refresh();

      await store.startFrom("EventLog", null);

      expect(requests[0].body).toEqual({ copies_from: null });
      expect(category(store, "EventLog").copy_range?.copies_from).toBe("2026-11-04T00:00:00Z");
    });

    test("a refused start date returns the reason without a refresh or a toast", async () => {
      const { driver, store } = await setup(precondition.hasDataMigrationNotStarted());
      await driver.setUp(precondition.hasDataMigrationActions());
      await store.refresh();
      const requestsBefore = statusRequests;

      const result = await store.startFrom("EventLog", "2026-11-01T00:00:00Z");

      expect(result).toEqual({ ok: false, status: 400, reason: "EventLog can copy from 2026-11-04T00:00:00Z at the earliest. Older rows are past its retention period, so SQL deletes them soon after they are copied." });
      expect(statusRequests).toBe(requestsBefore);
      expect(mocks.showToast).not.toHaveBeenCalled();
    });

    test("a start that is no longer available returns the reason and refreshes", async () => {
      const { driver, store } = await setup(precondition.hasDataMigrationCopying());
      await driver.setUp(precondition.hasDataMigrationActions());
      await store.refresh();
      const requestsBefore = statusRequests;

      const result = await store.startFrom(archived, null);

      expect(result).toEqual({ ok: false, status: 409, reason: `${archived} is Copying, so start is not available.` });
      expect(statusRequests).toBe(requestsBefore + 1);
    });

    test("a forbidden start returns the permission text", async () => {
      const { store } = await setup(precondition.hasDataMigrationNotStarted(), precondition.hasDataMigrationActionFailing("start", 403));
      await store.refresh();

      expect(await store.startFrom("EventLog", null)).toEqual({ ok: false, status: 403, reason: startForbiddenText });
      expect(mocks.showToast).not.toHaveBeenCalled();
    });

    test.each([
      ["a 500", 500, 500],
      ["a network error", undefined, null],
    ])("%s on start refreshes and reports an unknown outcome", async (_name, status, expectedStatus) => {
      const { store } = await setup(precondition.hasDataMigrationNotStarted(), precondition.hasDataMigrationActionUnconfirmed("start", { status }));
      await store.refresh();
      const requestsBefore = statusRequests;

      const result = await store.startFrom("EventLog", null);

      expect(result).toEqual({ ok: false, status: expectedStatus, reason: startUnknownOutcomeText });
      expect(statusRequests).toBe(requestsBefore + 1);
    });

    test("an unexpected status on start asks to try again", async () => {
      const { store } = await setup(precondition.hasDataMigrationNotStarted(), precondition.hasDataMigrationActionFailing("start", 418, { reason: "I'm a teapot" }));
      await store.refresh();

      expect(await store.startFrom("EventLog", null)).toEqual({ ok: false, status: 418, reason: "ServiceControl did not accept the request. Try again." });
    });

    test("a one-click start that is refused shows the reason as an error", async () => {
      const { store } = await setup(precondition.hasDataMigrationNotStarted(), precondition.hasDataMigrationActionFailing("start", 404));
      await store.refresh();

      const result = await store.start("GroupComments");

      expect(result).toEqual({ ok: false, status: 404, reason: migrationActionOutcomeTemplate("no_such_category").reason });
      expect(mocks.showToast).toHaveBeenCalledWith(TYPE.ERROR, "Could not start Group comments", migrationActionOutcomeTemplate("no_such_category").reason);
    });

    test("pause posts to the category, refreshes and shows no toast", async () => {
      const { driver, store } = await setup(precondition.hasDataMigrationCopying());
      const { requests } = await driver.setUp(precondition.hasDataMigrationActions());
      await store.refresh();

      const result = await store.pause(archived);

      expect(result).toEqual({ ok: true });
      expect(requests).toEqual([{ action: "pause", categoryId: archived, body: null }]);
      expect(category(store, archived).operator_state).toBe("paused");
      expect(store.response?.phase).toBe("paused");
      expect(store.isInFlight("pause", archived)).toBe(false);
      expect(mocks.showToast).not.toHaveBeenCalled();
    });

    test("resume posts to the category and refreshes", async () => {
      const { store } = await setup(precondition.hasDataMigrationPaused(), precondition.hasDataMigrationActions());
      await store.refresh();

      const result = await store.resume(archived);

      expect(result).toEqual({ ok: true });
      expect(category(store, archived).operator_state).toBe("copying");
      expect(store.response?.phase).toBe("copying");
    });

    test("retry posts to the category and copies it again", async () => {
      const { store } = await setup(precondition.hasDataMigrationFailedOptionalCategory(), precondition.hasDataMigrationActions());
      await store.refresh();

      const result = await store.retry(archived);

      expect(result).toEqual({ ok: true });
      expect(category(store, archived).operator_state).toBe("copying");
      expect(mocks.showToast).not.toHaveBeenCalled();
    });

    test("abandon posts to the category and confirms with a toast", async () => {
      const { store } = await setup(precondition.hasDataMigrationCopying(), precondition.hasDataMigrationActions());
      await store.refresh();

      const result = await store.abandon(archived);

      expect(result).toEqual({ ok: true });
      expect(category(store, archived).operator_state).toBe("abandoned");
      expect(store.response?.phase).toBe("finished");
      expect(mocks.showToast).toHaveBeenCalledWith(TYPE.SUCCESS, "Category abandoned", "Archived and resolved failed messages is abandoned. The rows it copied stay in SQL.");
    });

    test("cancel posts, refreshes and confirms with a toast", async () => {
      const { driver, store } = await setup(precondition.hasDataMigrationCopying());
      const { requests } = await driver.setUp(precondition.hasDataMigrationActions());
      await store.refresh();

      const result = await store.cancel();

      expect(result).toEqual({ ok: true });
      expect(requests).toEqual([{ action: "cancel", categoryId: null, body: null }]);
      expect(store.response?.phase).toBe("finished");
      expect(category(store, archived).operator_state).toBe("abandoned");
      expect(mocks.showToast).toHaveBeenCalledWith(TYPE.SUCCESS, "Migration cancelled", "The remaining optional categories were abandoned.");
    });

    test("acknowledge posts, refreshes into not applicable and confirms with a toast", async () => {
      const { driver, store } = await setup(precondition.hasDataMigrationStatus(precondition.createMigrationStatusFor("finished-to-acknowledge")));
      const { requests } = await driver.setUp(precondition.hasDataMigrationActions());
      await store.refresh();

      const result = await store.acknowledge();

      expect(result).toEqual({ ok: true });
      expect(requests).toEqual([{ action: "acknowledge", categoryId: null, body: null }]);
      expect(store.availability).toBe("not-applicable");
      expect(store.showNavItem).toBe(false);
      expect(store.showDashboardBanner).toBe(false);
      expect(mocks.showToast).toHaveBeenCalledWith(TYPE.SUCCESS, "Migration marked complete", "The Data migration page and its nav item are removed.");
    });

    test("acknowledge is in flight without a category", async () => {
      const { driver, store } = await setup(precondition.hasDataMigrationStatus(precondition.createMigrationStatusFor("finished-to-acknowledge")));
      await store.refresh();
      let release: () => void = () => undefined;
      const released = new Promise<void>((resolve) => (release = resolve));
      driver.mockEndpointDynamic(`${migrationUrl()}/acknowledge`, "post", async () => {
        await released;
        return { status: 202, body: { outcome: "accepted" } };
      });

      const acknowledging = store.acknowledge();

      expect(store.isInFlight("acknowledge")).toBe(true);
      release();
      await acknowledging;
      expect(store.isInFlight("acknowledge")).toBe(false);
    });

    test("an acknowledge that is not available refreshes and shows the reason as information", async () => {
      const { store } = await setup(
        precondition.hasDataMigrationStatus(precondition.createMigrationStatusFor("finished-to-acknowledge")),
        precondition.hasDataMigrationActionFailing("acknowledge", 409, { outcome: "notAvailable", reason: "The migration is not finished." })
      );
      await store.refresh();
      const requestsBefore = statusRequests;

      const result = await store.acknowledge();

      expect(result).toEqual({ ok: false, status: 409, reason: "The migration is not finished." });
      expect(statusRequests).toBe(requestsBefore + 1);
      expect(mocks.showToast).toHaveBeenCalledWith(TYPE.INFO, "Could not mark the migration complete", "The migration is not finished.");
    });

    test("an acknowledge that cannot reach ServiceControl shows an error", async () => {
      const { store } = await setup(precondition.hasDataMigrationStatus(precondition.createMigrationStatusFor("finished-to-acknowledge")), precondition.hasDataMigrationActionUnconfirmed("acknowledge"));
      await store.refresh();

      await store.acknowledge();

      expect(mocks.showToast).toHaveBeenCalledWith(TYPE.ERROR, "Could not mark the migration complete", "ServiceControl could not be reached. Try again.");
    });

    test("marks the action and its category in flight until the request completes", async () => {
      const { driver, store } = await setup(precondition.hasDataMigrationCopying());
      await store.refresh();
      let release: () => void = () => undefined;
      const released = new Promise<void>((resolve) => (release = resolve));
      driver.mockEndpointDynamic(categoryActionUrl("pause"), "post", async () => {
        await released;
        return { status: 202, body: { outcome: "accepted" } };
      });

      const pausing = store.pause(archived);

      expect(store.isInFlight("pause", archived)).toBe(true);
      expect(store.isInFlight("pause", "EventLog")).toBe(false);
      expect(store.isInFlight("abandon", archived)).toBe(false);
      release();
      await pausing;
      expect(store.isInFlight("pause", archived)).toBe(false);
    });

    test("cancel is in flight without a category", async () => {
      const { driver, store } = await setup(precondition.hasDataMigrationCopying());
      await store.refresh();
      let release: () => void = () => undefined;
      const released = new Promise<void>((resolve) => (release = resolve));
      driver.mockEndpointDynamic(`${migrationUrl()}/cancel`, "post", async () => {
        await released;
        return { status: 202, body: { outcome: "accepted" } };
      });

      const cancelling = store.cancel();

      expect(store.isInFlight("cancel")).toBe(true);
      release();
      await cancelling;
      expect(store.isInFlight("cancel")).toBe(false);
    });

    test("a 409 refreshes and shows the reason as information", async () => {
      const { store } = await setup(precondition.hasDataMigrationPaused(), precondition.hasDataMigrationActions());
      await store.refresh();
      const requestsBefore = statusRequests;

      const result = await store.pause(archived);

      expect(result).toEqual({ ok: false, status: 409, reason: `${archived} is Paused, so pause is not available.` });
      expect(statusRequests).toBe(requestsBefore + 1);
      expect(mocks.showToast).toHaveBeenCalledWith(TYPE.INFO, "Could not pause Archived and resolved failed messages", `${archived} is Paused, so pause is not available.`);
    });

    test("a 409 without a reason says the migration changed", async () => {
      const { store } = await setup(precondition.hasDataMigrationCopying(), precondition.hasDataMigrationActionFailing("abandon", 409, { outcome: "checkpointConflict" }));
      await store.refresh();

      await store.abandon(archived);

      expect(mocks.showToast).toHaveBeenCalledWith(TYPE.INFO, "Could not abandon Archived and resolved failed messages", "The migration changed before the request arrived.");
    });

    test("a 501 shows the reason as an error", async () => {
      const { store } = await setup(precondition.hasDataMigrationCopying(), precondition.hasDataMigrationActionFailing("cancel", 501));
      await store.refresh();

      const result = await store.cancel();

      expect(result).toEqual({ ok: false, status: 501, reason: "The currently configured storage has no migration checkpoint store, so there is no background copy to control." });
      expect(mocks.showToast).toHaveBeenCalledWith(TYPE.ERROR, "Could not cancel the migration", "The currently configured storage has no migration checkpoint store, so there is no background copy to control.");
    });

    test("a 500 without a reason refreshes and shows a generic error", async () => {
      const { store } = await setup(precondition.hasDataMigrationSourceUnreachable(), precondition.hasDataMigrationActionFailing("resume", 500));
      await store.refresh();
      const requestsBefore = statusRequests;

      const result = await store.resume(archived);

      expect(result).toEqual({ ok: false, status: 500, reason: "ServiceControl did not accept the request. Try again." });
      expect(statusRequests).toBe(requestsBefore + 1);
      expect(mocks.showToast).toHaveBeenCalledWith(TYPE.ERROR, "Could not resume Archived and resolved failed messages", "ServiceControl did not accept the request. Try again.");
    });

    test("a 403 adds no toast of its own", async () => {
      const { store } = await setup(precondition.hasDataMigrationCopying(), precondition.hasDataMigrationActionFailing("pause", 403));
      await store.refresh();

      const result = await store.pause(archived);

      expect(result).toEqual({ ok: false, status: 403, reason: null });
      expect(mocks.showToast).not.toHaveBeenCalled();
    });

    test("a network error refreshes and shows an error", async () => {
      const { store } = await setup(precondition.hasDataMigrationCopying(), precondition.hasDataMigrationActionUnconfirmed("pause"));
      await store.refresh();
      const requestsBefore = statusRequests;

      const result = await store.pause(archived);

      expect(result).toEqual({ ok: false, status: null, reason: "ServiceControl could not be reached. Try again." });
      expect(statusRequests).toBe(requestsBefore + 1);
      expect(mocks.showToast).toHaveBeenCalledWith(TYPE.ERROR, "Could not pause Archived and resolved failed messages", "ServiceControl could not be reached. Try again.");
    });

    test("encodes the category id in the route", async () => {
      const { driver, store } = await setup(precondition.hasDataMigrationCopying());
      await store.refresh();
      let requested = "";
      driver.mockEndpointDynamic(categoryActionUrl("abandon"), "post", (url) => {
        requested = url.pathname;
        return Promise.resolve({ status: 202, body: { outcome: "accepted" } });
      });

      await store.abandon("Some category/with slash");

      expect(requested).toBe("/api/migration/categories/Some%20category%2Fwith%20slash/abandon");
    });
  });

  describe("concurrent requests", () => {
    function gate() {
      let release: () => void = () => undefined;
      const released = new Promise<void>((resolve) => (release = resolve));
      return { released, release };
    }

    test("a category action stays in flight when another action finishes first", async () => {
      const { driver, store } = await setup(precondition.hasDataMigrationCopying());
      await store.refresh();
      const gates: Record<string, ReturnType<typeof gate>> = { [archived]: gate(), EventLog: gate() };
      driver.mockEndpointDynamic(categoryActionUrl("pause"), "post", async (_url, params) => {
        await gates[String(params.categoryId)].released;
        return { status: 202, body: { outcome: "accepted" } };
      });

      const pausingArchived = store.pause(archived);
      const pausingEventLog = store.pause("EventLog");
      gates[archived].release();
      await pausingArchived;

      expect(store.isInFlight("pause", archived)).toBe(false);
      expect(store.isInFlight("pause", "EventLog")).toBe(true);
      gates.EventLog.release();
      await pausingEventLog;
      expect(store.isInFlight("pause", "EventLog")).toBe(false);
    });

    test("a copies-from change stays in flight when a category action finishes first", async () => {
      const { driver, store } = await setup(precondition.hasDataMigrationCopying());
      await store.refresh();
      const pauseGate = gate();
      const changeGate = gate();
      driver.mockEndpointDynamic(categoryActionUrl("pause"), "post", async () => {
        await pauseGate.released;
        return { status: 202, body: { outcome: "accepted" } };
      });
      driver.mockEndpointDynamic(copiesFromUrl(), "put", async () => {
        await changeGate.released;
        return { status: 200, body: { outcome: "unchanged" } };
      });

      const pausing = store.pause(archived);
      const changing = store.changeCopiesFrom("EventLog", "2026-11-10T00:00:00Z");
      pauseGate.release();
      await pausing;

      expect(store.isInFlight("copiesFrom", "EventLog")).toBe(true);
      changeGate.release();
      await changing;
      expect(store.isInFlight("copiesFrom", "EventLog")).toBe(false);
    });

    test("the same action on the same category stays in flight until its last request finishes", async () => {
      const { driver, store } = await setup(precondition.hasDataMigrationCopying());
      await store.refresh();
      const gates = [gate(), gate()];
      let calls = 0;
      driver.mockEndpointDynamic(categoryActionUrl("pause"), "post", async () => {
        await gates[calls++].released;
        return { status: 202, body: { outcome: "accepted" } };
      });

      const first = store.pause(archived);
      const second = store.pause(archived);
      gates[0].release();
      await first;

      expect(store.isInFlight("pause", archived)).toBe(true);
      gates[1].release();
      await second;
      expect(store.isInFlight("pause", archived)).toBe(false);
    });
  });

  describe("overlapping refreshes", () => {
    function gatedStatusResponses(responses: Array<{ gate?: Promise<void>; status?: number; body?: object }>) {
      const arrivals = responses.map(() => {
        let arrive: () => void = () => undefined;
        return { arrived: new Promise<void>((resolve) => (arrive = resolve)), arrive };
      });
      let calls = 0;
      const handler = async () => {
        const index = Math.min(calls++, responses.length - 1);
        arrivals[index].arrive();
        await responses[index].gate;
        return { status: responses[index].status ?? 200, body: responses[index].body };
      };
      return { handler, arrived: arrivals.map((arrival) => arrival.arrived) };
    }

    function gate() {
      let release: () => void = () => undefined;
      const released = new Promise<void>((resolve) => (release = resolve));
      return { released, release };
    }

    test("a poll that was answered after a newer refresh does not restore the migration", async () => {
      const finished = precondition.createMigrationStatusFor("finished-to-acknowledge");
      const none = precondition.createMigrationStatusFor("none");
      const { driver, store } = await setup(precondition.hasDataMigrationStatus(finished));
      await store.refresh();
      const stalePoll = gate();
      const gets = gatedStatusResponses([{ gate: stalePoll.released, body: finished }, { body: none }]);
      driver.mockEndpointDynamic(migrationUrl(), "get", gets.handler);
      driver.mockEndpointDynamic(`${migrationUrl()}/acknowledge`, "post", () => Promise.resolve({ status: 202, body: { outcome: "accepted" } }));

      const polling = store.refresh();
      await gets.arrived[0];
      await store.acknowledge();
      expect(store.availability).toBe("not-applicable");
      stalePoll.release();
      await polling;

      expect(store.availability).toBe("not-applicable");
      expect(store.isLive).toBe(false);
      expect(store.showNavItem).toBe(false);
      expect(store.response?.phase).toBe("none");
    });

    test("a poll that failed after a newer refresh does not mark the page unreachable", async () => {
      const copying = precondition.createMigrationStatusFor("copying");
      const { driver, store } = await setup(precondition.hasDataMigrationStatus(copying));
      await store.refresh();
      const stalePoll = gate();
      const gets = gatedStatusResponses([{ gate: stalePoll.released, status: 500, body: { message: "boom" } }, { body: copying }]);
      driver.mockEndpointDynamic(migrationUrl(), "get", gets.handler);

      const polling = store.refresh();
      await gets.arrived[0];
      await store.refresh();
      stalePoll.release();
      await polling;

      expect(store.availability).toBe("available");
      expect(store.lastLoadError).toBeNull();
    });

    test("a refresh that is superseded settles after the newest answer is applied", async () => {
      const copying = precondition.createMigrationStatusFor("copying");
      const paused = precondition.createMigrationStatusFor("paused");
      const { driver, store } = await setup(precondition.hasDataMigrationStatus(copying));
      await store.refresh();
      const slowFirst = gate();
      const slowSecond = gate();
      const gets = gatedStatusResponses([
        { gate: slowFirst.released, body: copying },
        { gate: slowSecond.released, body: paused },
      ]);
      driver.mockEndpointDynamic(migrationUrl(), "get", gets.handler);

      const first = store.refresh();
      await gets.arrived[0];
      const second = store.refresh();
      await gets.arrived[1];
      slowFirst.release();
      let firstSettled = false;
      void first.then(() => (firstSettled = true));
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(firstSettled).toBe(false);
      slowSecond.release();
      await Promise.all([first, second]);

      expect(store.response?.phase).toBe("paused");
    });
  });

  describe("changing a copies-from date", () => {
    beforeEach(() => {
      useTimestampZone().zone.value = "utc";
    });

    test("puts the date to the category's route", async () => {
      const { driver, store } = await setup(precondition.hasDataMigrationCopying());
      const { requests } = await driver.setUp(precondition.hasDataMigrationCopiesFromChanges());
      await store.refresh();

      await store.changeCopiesFrom("ArchivedAndResolvedFailedMessages", "2026-11-10T00:00:00.000Z");

      expect(requests).toEqual([{ categoryId: "ArchivedAndResolvedFailedMessages", body: { copies_from: "2026-11-10T00:00:00.000Z" } }]);
    });

    test("sends null for no start date and confirms with a toast", async () => {
      const { driver, store } = await setup(precondition.hasDataMigrationCopying(), precondition.hasDataMigrationCopyRanges({ [archived]: { accepts_no_lower_bound: true, earliest: null } }));
      const { requests } = await driver.setUp(precondition.hasDataMigrationCopiesFromChanges());
      await store.refresh();

      const result = await store.changeCopiesFrom(archived, null);

      expect(requests[0].body).toEqual({ copies_from: null });
      expect(result).toEqual({ ok: true, outcome: "changed" });
      expect(category(store, archived).copy_range?.lower_bound).toBe("none");
      expect(mocks.showToast).toHaveBeenCalledWith(TYPE.SUCCESS, "Copy date changed", "Archived and resolved failed messages copies everything RavenDB still holds.");
    });

    test("a later date refreshes and confirms with a toast", async () => {
      const { driver, store } = await setup(precondition.hasDataMigrationCopying());
      await driver.setUp(precondition.hasDataMigrationCopiesFromChanges());
      await store.refresh();
      const requestsBefore = statusRequests;

      const result = await store.changeCopiesFrom("ArchivedAndResolvedFailedMessages", "2026-11-10T00:00:00Z");

      expect(result).toEqual({ ok: true, outcome: "changed" });
      expect(statusRequests).toBe(requestsBefore + 1);
      expect(category(store, "ArchivedAndResolvedFailedMessages").copy_range?.copies_from).toBe("2026-11-10T00:00:00Z");
      expect(mocks.showToast).toHaveBeenCalledWith(TYPE.SUCCESS, "Copy date changed", `Archived and resolved failed messages copies from ${formatCopiesFrom("2026-11-10T00:00:00Z", "utc")}. Rows already copied stay in SQL.`);
      expect(store.isInFlight("copiesFrom", "ArchivedAndResolvedFailedMessages")).toBe(false);
    });

    test("an earlier date that reopens a Done category while another copies says it is waiting to copy again", async () => {
      const { driver, store } = await setup(precondition.hasDataMigrationCopying(), precondition.hasDataMigrationCopyRanges({ EventLog: { earliest: "2026-11-01T00:00:00Z" } }));
      await driver.setUp(precondition.hasDataMigrationCopiesFromChanges());
      await store.refresh();

      await store.changeCopiesFrom("EventLog", "2026-11-02T00:00:00Z");

      expect(category(store, "EventLog").operator_state).toBe("waiting");
      expect(mocks.showToast).toHaveBeenCalledWith(TYPE.SUCCESS, "Copy date changed", `Event log copies back to ${formatCopiesFrom("2026-11-02T00:00:00Z", "utc")} and is waiting to copy again.`);
    });

    test("an earlier date that reopens the Done category the copier is on says it is copying again", async () => {
      const status = migrationStatusTemplate("copying");
      status.copier = { run_state: "running", current_category_id: "EventLog", started_at: "2026-11-18T01:00:00Z", has_error: false };
      const { driver, store } = await setup(precondition.hasDataMigrationStatus(status), precondition.hasDataMigrationCopyRanges({ EventLog: { earliest: "2026-11-01T00:00:00Z" } }));
      await driver.setUp(precondition.hasDataMigrationCopiesFromChanges());
      await store.refresh();

      await store.changeCopiesFrom("EventLog", "2026-11-02T00:00:00Z");

      expect(category(store, "EventLog").operator_state).toBe("copying");
      expect(mocks.showToast).toHaveBeenCalledWith(TYPE.SUCCESS, "Copy date changed", `Event log copies back to ${formatCopiesFrom("2026-11-02T00:00:00Z", "utc")} and is copying again.`);
    });

    test("an earlier date on a running category says how far back it copies", async () => {
      const { driver, store } = await setup(precondition.hasDataMigrationCopying(), precondition.hasDataMigrationCopyRanges({ [archived]: { earliest: "2026-11-04T00:00:00Z" } }));
      await driver.setUp(precondition.hasDataMigrationCopiesFromChanges());
      await store.refresh();

      await store.changeCopiesFrom(archived, "2026-11-05T00:00:00Z");

      expect(mocks.showToast).toHaveBeenCalledWith(TYPE.SUCCESS, "Copy date changed", `Archived and resolved failed messages copies back to ${formatCopiesFrom("2026-11-05T00:00:00Z", "utc")}.`);
    });

    test("a date for a category that has not begun copying applies when it starts", async () => {
      const { driver, store } = await setup(precondition.hasDataMigrationWaiting());
      await driver.setUp(precondition.hasDataMigrationCopiesFromChanges());
      await store.refresh();

      await store.changeCopiesFrom("EventLog", "2026-11-10T00:00:00Z");

      expect(mocks.showToast).toHaveBeenCalledWith(TYPE.SUCCESS, "Copy date changed", `Event log copies from ${formatCopiesFrom("2026-11-10T00:00:00Z", "utc")} when it starts.`);
    });

    test("a date for a Failed category applies after a retry", async () => {
      const { driver, store } = await setup(precondition.hasDataMigrationFailedOptionalCategory());
      await driver.setUp(precondition.hasDataMigrationCopiesFromChanges());
      await store.refresh();

      await store.changeCopiesFrom("ArchivedAndResolvedFailedMessages", "2026-11-10T00:00:00Z");

      expect(category(store, "ArchivedAndResolvedFailedMessages").operator_state).toBe("failed");
      expect(mocks.showToast).toHaveBeenCalledWith(TYPE.SUCCESS, "Copy date changed", `Archived and resolved failed messages copies from ${formatCopiesFrom("2026-11-10T00:00:00Z", "utc")} after it is retried.`);
    });

    test("an unchanged date shows no toast", async () => {
      const { driver, store } = await setup(precondition.hasDataMigrationCopying());
      await driver.setUp(precondition.hasDataMigrationCopiesFromChanges());
      await store.refresh();

      const result = await store.changeCopiesFrom("ArchivedAndResolvedFailedMessages", "2026-11-08T00:00:00Z");

      expect(result).toEqual({ ok: true, outcome: "unchanged" });
      expect(mocks.showToast).not.toHaveBeenCalled();
    });

    test("a 400 returns the reason without a refresh", async () => {
      const { driver, store } = await setup(precondition.hasDataMigrationCopying());
      await driver.setUp(precondition.hasDataMigrationCopiesFromChanges());
      await store.refresh();
      const requestsBefore = statusRequests;

      const result = await store.changeCopiesFrom("ArchivedAndResolvedFailedMessages", "2026-11-01T00:00:00Z");

      expect(result).toEqual({
        ok: false,
        status: 400,
        reason: "ArchivedAndResolvedFailedMessages can copy from 2026-11-08T00:00:00Z at the earliest. Older rows are past its retention period, so SQL deletes them soon after they are copied.",
        outcomeUnknown: false,
      });
      expect(statusRequests).toBe(requestsBefore);
      expect(mocks.showToast).not.toHaveBeenCalled();
    });

    test("a 400 ProblemDetails returns its detail", async () => {
      const { driver, store } = await setup(precondition.hasDataMigrationCopying());
      driver.mockEndpoint(copiesFromUrl(), { method: "put", status: 400, body: { title: "One or more validation errors occurred.", detail: "The copies_from field is required." } });
      await store.refresh();

      const result = await store.changeCopiesFrom("EventLog", "2026-11-10T00:00:00Z");

      expect(result).toEqual({ ok: false, status: 400, reason: "The copies_from field is required.", outcomeUnknown: false });
    });

    test("a 404 without a body says ServiceControl cannot change dates", async () => {
      const { driver, store } = await setup(precondition.hasDataMigrationCopying());
      driver.mockEndpoint(copiesFromUrl(), { method: "put", status: 404, body: null });
      await store.refresh();

      const result = await store.changeCopiesFrom("EventLog", "2026-11-10T00:00:00Z");

      expect(result).toEqual({ ok: false, status: 404, reason: "This version of ServiceControl cannot change migration dates.", outcomeUnknown: false });
    });

    test("a 409 returns the reason and refreshes", async () => {
      const reason = "The background copy is finished, so its dates can no longer change.";
      const { driver, store } = await setup(precondition.hasDataMigrationCopying());
      await driver.setUp(precondition.hasDataMigrationCopiesFromRefused({ status: 409, outcome: "copyFinished", reason, lockAs: "copyFinished" }));
      await store.refresh();

      const result = await store.changeCopiesFrom("ArchivedAndResolvedFailedMessages", "2026-11-10T00:00:00Z");

      expect(result).toEqual({ ok: false, status: 409, reason, outcomeUnknown: false });
      expect(store.response?.phase).toBe("finished");
      expect(category(store, "ArchivedAndResolvedFailedMessages").copy_range?.lock_reason).toBe("copyFinished");
    });

    test("a 403 returns the permission text and adds no toast", async () => {
      const { driver, store } = await setup(precondition.hasDataMigrationCopying());
      driver.mockEndpoint(copiesFromUrl(), { method: "put", status: 403, body: { error: "Forbidden", message: "Denied" } });
      await store.refresh();

      const result = await store.changeCopiesFrom("EventLog", "2026-11-10T00:00:00Z");

      expect(result).toEqual({ ok: false, status: 403, reason: copiesFromForbiddenText, outcomeUnknown: false });
      expect(mocks.showToast).not.toHaveBeenCalled();
    });

    test.each([
      ["invalid_copies_from", 400],
      ["no_such_category", 404],
      ["copy_finished", 409],
      ["copy_cancelling", 409],
      ["category_abandoned", 409],
      ["category_failed", 409],
      ["copy_still_stopping", 409],
      ["checkpoint_conflict", 409],
      ["not_supported", 501],
    ] as const)("ServiceControl's %s answer returns its reason", async (name, status) => {
      const body = migrationCopiesFromOutcomeTemplate(name);
      const { driver, store } = await setup(precondition.hasDataMigrationCopying());
      driver.mockEndpoint(copiesFromUrl(), { method: "put", status, body });
      await store.refresh();
      const requestsBefore = statusRequests;

      const result = await store.changeCopiesFrom("ArchivedAndResolvedFailedMessages", "2026-11-10T00:00:00Z");

      expect(body.reason).toBeTruthy();
      expect(result).toEqual({ ok: false, status, reason: body.reason, outcomeUnknown: false });
      expect(statusRequests).toBe(requestsBefore + (status === 409 ? 1 : 0));
      expect(mocks.showToast).not.toHaveBeenCalled();
    });

    test("a 409 without a reason says the migration changed while the dialog was open", async () => {
      const { driver, store } = await setup(precondition.hasDataMigrationCopying());
      driver.mockEndpoint(copiesFromUrl(), { method: "put", status: 409, body: { outcome: "checkpointConflict" } });
      await store.refresh();

      const result = await store.changeCopiesFrom("ArchivedAndResolvedFailedMessages", "2026-11-10T00:00:00Z");

      expect(result).toEqual({ ok: false, status: 409, reason: "The migration changed while this dialog was open, so the date did not change.", outcomeUnknown: false });
    });

    test("an unexpected status asks to try again", async () => {
      const { driver, store } = await setup(precondition.hasDataMigrationCopying());
      driver.mockEndpoint(copiesFromUrl(), { method: "put", status: 418, body: { reason: "I'm a teapot" } });
      await store.refresh();
      const requestsBefore = statusRequests;

      const result = await store.changeCopiesFrom("ArchivedAndResolvedFailedMessages", "2026-11-10T00:00:00Z");

      expect(result).toEqual({ ok: false, status: 418, reason: "ServiceControl did not accept the change. Try again.", outcomeUnknown: false });
      expect(statusRequests).toBe(requestsBefore);
    });

    test.each([
      ["a 500", 500, 500],
      ["a network error", undefined, null],
    ])("%s refreshes and reports an unknown outcome", async (_name, status, expectedStatus) => {
      const { driver, store } = await setup(precondition.hasDataMigrationCopying());
      await driver.setUp(precondition.hasDataMigrationCopiesFromUnconfirmed({ status }));
      await store.refresh();
      const requestsBefore = statusRequests;

      const result = await store.changeCopiesFrom("EventLog", "2026-11-10T00:00:00Z");

      expect(result).toEqual({ ok: false, status: expectedStatus, reason: copiesFromUnknownOutcomeText, outcomeUnknown: true });
      expect(statusRequests).toBe(requestsBefore + 1);
      expect(mocks.showToast).not.toHaveBeenCalled();
    });

    test("marks the change in flight until the request completes", async () => {
      const { driver, store } = await setup(precondition.hasDataMigrationCopying());
      await store.refresh();
      let release: () => void = () => undefined;
      const released = new Promise<void>((resolve) => (release = resolve));
      driver.mockEndpointDynamic(copiesFromUrl(), "put", async () => {
        await released;
        return { status: 200, body: { outcome: "unchanged" } };
      });

      const changing = store.changeCopiesFrom("EventLog", "2026-11-10T00:00:00Z");

      expect(store.isInFlight("copiesFrom", "EventLog")).toBe(true);
      release();
      await changing;
      expect(store.isInFlight("copiesFrom", "EventLog")).toBe(false);
    });
  });
});

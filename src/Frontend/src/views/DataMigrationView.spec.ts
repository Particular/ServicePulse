import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { nextTick } from "vue";
import { makeDriverForTests, render, screen, userEvent, within } from "@component-test-utils";
import { waitFor } from "@testing-library/vue";
import { createPinia, setActivePinia } from "pinia";
import DataMigrationView from "@/views/DataMigrationView.vue";
import { useDataMigrationStore } from "@/stores/DataMigrationStore";
import { useDateFormatter } from "@/composables/dateFormatter";
import { useAllowedRoutesStore, type ManifestEntry } from "@/stores/AllowedRoutesStore";
import { useAuthStore } from "@/stores/AuthStore";
import { useTimestampZone } from "@/composables/timestampZone";
import { ApiRoutes, type RouteRef } from "@/composables/apiRoutes";
import { normalizeRouteKey } from "@/composables/routeMatching";
import { normalizeMigrationStatus, type MigrationStatusResponse } from "@/resources/DataMigration";
import type { Driver } from "../../test/driver";
import * as precondition from "../../test/preconditions";
import { mockServer } from "../../test/mock-server";
import { migrationStatusTemplate } from "../../test/mocks/data-migration-template";
import { useEnvironmentAndVersionsStore } from "@/stores/EnvironmentAndVersionsStore";
import { minimumSCVersionForDataMigration } from "@/components/datamigration/isDataMigrationSupported";

vi.mock("@/composables/toast", () => ({
  useShowToast: vi.fn(),
}));

const { replace } = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("vue-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("vue-router")>()),
  useRouter: () => ({ replace }),
}));

type SetupFactory = Parameters<Driver["setUp"]>[0];

const migrationUrl = () => `${window.defaultConfig.service_control_url}migration`;

async function renderView(...factories: SetupFactory[]) {
  const driver = makeDriverForTests();
  await factories.reduce<Promise<unknown>>((previous, factory) => previous.then(() => driver.setUp(factory)), Promise.resolve());
  const store = useDataMigrationStore();
  await store.refresh();
  const rendered = render(DataMigrationView);
  return { driver, store, user: userEvent.setup(), ...rendered };
}

function grantOnly(routes: RouteRef[]) {
  const auth = useAuthStore();
  auth.authEnabled = true;
  auth.isAuthenticated = true;
  auth.token = "test-token";
  const routesStore = useAllowedRoutesStore();
  routesStore.routes = new Map<string, ManifestEntry>(routes.map((route) => [normalizeRouteKey(route.method, route.path), { method: route.method, url_template: route.path }]));
  routesStore.loaded = true;
  routesStore.loadAttempted = true;
}

function card(name: string) {
  return screen.getByRole("article", { name });
}

function withCategory(status: MigrationStatusResponse, categoryId: string, patch: Partial<MigrationStatusResponse["categories"][number]>) {
  Object.assign(
    status.categories.find((category) => category.category_id === categoryId)!,
    patch
  );
  return status;
}

describe("DataMigrationView", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    useEnvironmentAndVersionsStore().environment.sc_version = minimumSCVersionForDataMigration;
    replace.mockClear();
    useTimestampZone().zone.value = "utc";
    const modalDisplay = document.createElement("div");
    modalDisplay.id = "modalDisplay";
    document.body.appendChild(modalDisplay);
  });

  afterEach(() => {
    mockServer.resetHandlers();
    useTimestampZone().zone.value = "local";
    document.getElementById("modalDisplay")?.remove();
  });

  describe("availability", () => {
    test("an older ServiceControl gets the not-supported message", async () => {
      await renderView(precondition.hasOlderServiceControlWithoutMigration());

      expect(screen.getByText("Data migration requires ServiceControl 7.1.0 or later.")).toBeInTheDocument();
    });

    test("an instance without a migration redirects to the root", async () => {
      await renderView(precondition.hasNoDataMigration());

      expect(replace).toHaveBeenCalledWith("/");
    });

    test("a RavenDB primary that answers 501 redirects to the root", async () => {
      await renderView(precondition.hasDataMigrationNotSupported());

      expect(replace).toHaveBeenCalledWith("/");
    });

    test("a live migration does not redirect", async () => {
      await renderView(precondition.hasDataMigrationCopying());

      expect(replace).not.toHaveBeenCalled();
    });

    test("a user without the view route is denied", async () => {
      grantOnly([ApiRoutes.viewFailedMessages, ApiRoutes.pauseMigrationCategory]);
      await renderView(precondition.hasDataMigrationCopying());

      expect(screen.getByRole("heading", { name: "Access denied" })).toBeInTheDocument();
      expect(screen.getByText("You don't have permission to view the data migration.")).toBeInTheDocument();
    });

    test("a manifest without any migration route gets the not-supported message", async () => {
      grantOnly([ApiRoutes.viewFailedMessages]);
      await renderView(precondition.hasDataMigrationCopying());

      expect(screen.getByText("Data migration requires ServiceControl 7.1.0 or later.")).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Access denied" })).not.toBeInTheDocument();
    });

    test("no answer at all shows that the status is unavailable", async () => {
      await renderView(({ driver }) => driver.mockEndpoint(migrationUrl(), { status: 500, body: null }));

      expect(screen.getByRole("heading", { name: /Data migration status unavailable/ })).toBeInTheDocument();
    });

    test("a failed poll after an answer keeps the page and says when the data was loaded", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      try {
        vi.setSystemTime(new Date("2026-11-18T10:00:00Z"));
        const { driver, store } = await renderView(precondition.hasDataMigrationCopying());
        const staleLine = screen.getAllByRole("status").find((element) => element.classList.contains("stale-line"))!;
        expect(staleLine).toBeEmptyDOMElement();

        driver.mockEndpoint(migrationUrl(), { status: 500, body: null });
        vi.setSystemTime(new Date("2026-11-18T10:05:00Z"));
        await store.refresh();

        await waitFor(() => expect(staleLine).toHaveTextContent(`ServiceControl did not answer. Showing the last known state, loaded ${useDateFormatter().formatDate("2026-11-18T10:00:00Z", { showLocalTime: false, showUtcTime: true })}.`));
        expect(screen.getByRole("heading", { name: "Copying in the background" })).toBeInTheDocument();
      } finally {
        vi.useRealTimers();
      }
    });

    test("the stale line does not change while ServiceControl stays down", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      try {
        vi.setSystemTime(new Date("2026-11-18T10:00:00Z"));
        const { driver, store } = await renderView(precondition.hasDataMigrationCopying());
        const staleLine = screen.getAllByRole("status").find((element) => element.classList.contains("stale-line"))!;
        driver.mockEndpoint(migrationUrl(), { status: 500, body: null });

        vi.setSystemTime(new Date("2026-11-18T10:05:00Z"));
        await store.refresh();
        await waitFor(() => expect(staleLine).not.toBeEmptyDOMElement());
        const firstText = staleLine.textContent;
        vi.setSystemTime(new Date("2026-11-18T10:06:00Z"));
        await store.refresh();
        await nextTick();

        expect(staleLine.textContent).toBe(firstText);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe("overview", () => {
    test("shows the phase, the point of no return and the counts", async () => {
      const { categories } = migrationStatusTemplate("copying");
      await renderView(precondition.hasDataMigrationCopying());

      expect(screen.getByRole("heading", { name: "Copying in the background" })).toBeInTheDocument();
      expect(screen.getByText(/^ServiceControl opened on SQL on .*: from here the migration can only finish or be cancelled\.$/)).toBeInTheDocument();
      expect(screen.getByText("ServiceControl keeps working as usual while it copies the remaining categories from RavenDB.")).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 2, name: `Categories ${categories.length - 1} of ${categories.length} Done, 1 Copying` })).toBeInTheDocument();
    });

    test("names the abandoned categories once the migration finished", async () => {
      await renderView(precondition.hasDataMigrationFinished());

      expect(screen.getByRole("heading", { name: "Migration finished" })).toBeInTheDocument();
      expect(screen.getByText("Archived and resolved failed messages was abandoned. Copy dates can no longer change.")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /^(Start|Pause|Resume|Retry|Abandon) |Cancel migration/ })).not.toBeInTheDocument();
    });

    test("asks for each category to be started or abandoned before any has started", async () => {
      await renderView(precondition.hasDataMigrationNotStarted());

      expect(screen.getByRole("heading", { name: "Waiting to start" })).toBeInTheDocument();
      expect(screen.getByText("No background category is copying. Start or abandon each one below. SQL retention deletes nothing until every category is Done or Abandoned.")).toBeInTheDocument();
      expect(screen.getByText(/^15 of 19 Done, 4 Not started$/)).toBeInTheDocument();
      expect(within(card("Event log")).getByText("Not started")).toBeInTheDocument();
    });

    test("names the paused categories", async () => {
      await renderView(precondition.hasDataMigrationPaused());

      expect(screen.getByRole("heading", { name: "Paused" })).toBeInTheDocument();
      expect(screen.getByText(/^Archived and resolved failed messages is paused\. RavenDB keeps deleting data older than its retention while a category is paused/)).toBeInTheDocument();
      expect(screen.getByText("18 of 19 Done, 1 Paused")).toBeInTheDocument();
    });

    test("says this version cannot copy the categories that are left", async () => {
      await renderView(precondition.hasDataMigrationWaiting());

      expect(screen.getByRole("heading", { name: "Waiting to copy" })).toBeInTheDocument();
      expect(screen.getByText("This version of ServiceControl cannot copy the categories that are left.")).toBeInTheDocument();
      expect(within(card("Group comments")).getByText("This version of ServiceControl cannot copy this category, so it cannot be started.")).toBeInTheDocument();
      expect(within(card("Event log")).getByText("This version of ServiceControl cannot copy this category, so it waits for a version that can.")).toBeInTheDocument();
    });

    test("warns about a Failed category while another copies", async () => {
      await renderView(precondition.hasDataMigrationFailedWhileCopying());

      expect(screen.getByRole("heading", { name: "Needs attention" }).querySelector(".status-icon.text-warning")).not.toBeNull();
      expect(screen.getByText("Event log is Failed. Abandon it, or cancel the remaining migration. ServiceControl keeps copying the other categories in the background.")).toBeInTheDocument();
      expect(screen.getByText("17 of 19 Done, 1 Copying, 1 Failed")).toBeInTheDocument();
    });

    test("shows a category queued behind the copying one as Waiting, with its counts and actions", async () => {
      const status = withCategory(migrationStatusTemplate("copying"), "GroupComments", { stored_state: "inProgress", operator_state: "copying", settled_at: undefined, copied_count: 1, skipped_count: 0, already_present_count: 0, source_total: 3 });
      await renderView(precondition.hasDataMigrationStatus(precondition.recomputeMigrationStatus(status)));

      const groupComments = card("Group comments");
      expect(within(groupComments).getByText("Waiting")).toBeInTheDocument();
      expect(within(groupComments).getByText("1 of 3")).toBeInTheDocument();
      expect(within(groupComments).getByRole("button", { name: "Pause Group comments" })).toBeInTheDocument();
      expect(within(groupComments).getByRole("button", { name: "Abandon Group comments" })).toBeInTheDocument();
      expect(within(card("Archived and resolved failed messages")).getByText("Copying")).toBeInTheDocument();
      expect(screen.getByText("17 of 19 Done, 1 Copying, 1 Waiting")).toBeInTheDocument();
    });

    describe("a Waiting category that must follow another", () => {
      function statusWithUnresolved(patch: Partial<MigrationStatusResponse["categories"][number]>) {
        const status = migrationStatusTemplate("copying");
        withCategory(status, "UnresolvedFailedMessages", { settled_at: undefined, ...patch });
        withCategory(status, "GroupComments", { stored_state: "blocked", operator_state: "copying", settled_at: undefined, copied_count: 0, skipped_count: 0, already_present_count: 0 });
        return precondition.hasDataMigrationStatus(precondition.recomputeMigrationStatus(status));
      }

      test.each([
        ["paused", { stored_state: "paused" as const, operator_state: "paused" as const }, "Waits for Unresolved failed messages, which is paused. Resume or abandon Unresolved failed messages to copy this category."],
        ["Failed", { stored_state: "halted" as const, operator_state: "failed" as const }, "Waits for Unresolved failed messages, which is Failed. Retry or abandon Unresolved failed messages to copy this category."],
      ])("says what it waits for when that category is %s", async (_, patch, sentence) => {
        await renderView(statusWithUnresolved(patch));

        expect(within(card("Group comments")).getByText("Waiting")).toBeInTheDocument();
        expect(within(card("Group comments")).getByText(sentence)).toBeInTheDocument();
      });

      test("says nothing extra while that category is still in the queue", async () => {
        await renderView(statusWithUnresolved({ stored_state: "inProgress", operator_state: "copying" }));

        expect(within(card("Group comments")).getByText("Waiting")).toBeInTheDocument();
        expect(within(card("Group comments")).queryByText(/^Waits for /)).not.toBeInTheDocument();
      });
    });

    test("says a cancelling migration can no longer change dates", async () => {
      await renderView(precondition.hasDataMigrationCancelling());

      expect(screen.getByText("The remaining categories are being abandoned. Copy dates can no longer change.")).toBeInTheDocument();
    });

    test("swaps the phase icon when the phase changes", async () => {
      const { store } = await renderView(precondition.hasDataMigrationCopying());
      const phaseLine = screen.getByRole("heading", { name: "Copying in the background" });
      expect(phaseLine.querySelector(".status-icon.text-info")).not.toBeNull();

      store.response = normalizeMigrationStatus(precondition.createMigrationStatusFor("failed"));

      await waitFor(() => expect(screen.getByRole("heading", { name: "Needs attention" }).querySelector(".status-icon.text-warning")).not.toBeNull());
    });

    describe("phase announcement", () => {
      const announcement = () => screen.getAllByRole("status").find((element) => element.classList.contains("phase-announcement"))!;

      test("says nothing on first load", async () => {
        await renderView(precondition.hasDataMigrationCopying());

        expect(announcement()).toBeEmptyDOMElement();
      });

      test("announces a poll that turns the phase into Needs attention", async () => {
        const { store } = await renderView(precondition.hasDataMigrationCopying());

        store.response = normalizeMigrationStatus(precondition.createMigrationStatusFor("failed"));

        await waitFor(() => expect(announcement()).toHaveTextContent("Needs attention"));
      });

      test("announces that the background copy stopped", async () => {
        const { store } = await renderView(precondition.hasDataMigrationCopying());

        store.response = normalizeMigrationStatus(precondition.createMigrationStatusFor("source-unreachable"));

        await waitFor(() => expect(announcement()).toHaveTextContent("The background copy stopped"));
      });

      test("does not announce a poll that changes counts and times but not the phase title", async () => {
        const { store } = await renderView(precondition.hasDataMigrationCopying());
        const next = migrationStatusTemplate("copying");
        withCategory(next, "ArchivedAndResolvedFailedMessages", { copied_count: 5, last_progress_at: "2026-11-18T09:00:00Z" });

        store.response = normalizeMigrationStatus(next);
        await nextTick();

        expect(announcement()).toBeEmptyDOMElement();
      });

      test("is polite and hidden from sight", async () => {
        await renderView(precondition.hasDataMigrationCopying());

        expect(announcement()).toHaveAttribute("aria-live", "polite");
        expect(announcement()).toHaveClass("visually-hidden");
      });
    });

    test("shows the copier error to a manager", async () => {
      await renderView(precondition.hasDataMigrationSourceUnreachable());

      expect(screen.getByRole("heading", { name: "The background copy stopped" })).toBeInTheDocument();
      expect(screen.getByText("It stopped on an error. Resume the category to try again, or cancel the remaining migration.")).toBeInTheDocument();
      expect(within(screen.getByRole("region", { name: "Background copy error" })).getByText(migrationStatusTemplate("stopped.manage").copier.last_error!)).toBeInTheDocument();
    });

    test("tells a reader the copier recorded an error without its details", async () => {
      await renderView(precondition.hasDataMigrationSourceUnreachable({ reader: true }));

      expect(screen.getByRole("heading", { name: "The background copy stopped" })).toBeInTheDocument();
      expect(within(screen.getByRole("region", { name: "Background copy error" })).getByText("An error was recorded. Details are in the ServiceControl log.")).toBeInTheDocument();
    });

    test("offers Resume on the stopped category and Cancel on the overview", async () => {
      await renderView(precondition.hasDataMigrationSourceUnreachable());

      expect(screen.getByRole("button", { name: "Resume Archived and resolved failed messages" })).toBeEnabled();
      expect(screen.getByRole("button", { name: "Cancel migration" })).toBeEnabled();
    });
  });

  describe("category actions", () => {
    const archivedName = "Archived and resolved failed messages";
    const heading = (name: string) => within(card(name)).getByRole("heading", { name });

    test("pausing moves focus to the card heading and the card offers Resume", async () => {
      const { user } = await renderView(precondition.hasDataMigrationCopying(), precondition.hasDataMigrationActions());

      await user.click(screen.getByRole("button", { name: `Pause ${archivedName}` }));

      await waitFor(() => expect(document.activeElement).toBe(heading(archivedName)));
      expect(within(card(archivedName)).getByText("Paused")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: `Resume ${archivedName}` })).toBeEnabled();
      expect(screen.queryByRole("button", { name: `Pause ${archivedName}` })).not.toBeInTheDocument();
    });

    test("the heading is described by the state badge, so focus on it reads the new state", async () => {
      const { user } = await renderView(precondition.hasDataMigrationCopying(), precondition.hasDataMigrationActions());
      expect(heading(archivedName)).toHaveAccessibleDescription("Copying");

      await user.click(screen.getByRole("button", { name: `Pause ${archivedName}` }));

      await waitFor(() => expect(document.activeElement).toBe(heading(archivedName)));
      expect(heading(archivedName)).toHaveAccessibleDescription("Paused");
    });

    test("a refused pause keeps focus on the button", async () => {
      const { user } = await renderView(precondition.hasDataMigrationCopying(), precondition.hasDataMigrationActionFailing("pause", 409));

      await user.click(screen.getByRole("button", { name: `Pause ${archivedName}` }));

      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: `Pause ${archivedName}` })));
    });

    test("resuming moves focus to the card heading", async () => {
      const { user } = await renderView(precondition.hasDataMigrationPaused(), precondition.hasDataMigrationActions());

      await user.click(screen.getByRole("button", { name: `Resume ${archivedName}` }));

      await waitFor(() => expect(document.activeElement).toBe(heading(archivedName)));
      expect(screen.getByRole("heading", { name: "Copying in the background" })).toBeInTheDocument();
    });

    test("starting a category without a date starts it at once", async () => {
      const { driver } = await renderView(precondition.hasDataMigrationNotStarted());
      const { requests } = await driver.setUp(precondition.hasDataMigrationActions());
      const user = userEvent.setup();

      await user.click(screen.getByRole("button", { name: "Start Group comments" }));

      await waitFor(() => expect(document.activeElement).toBe(heading("Group comments")));
      expect(requests).toEqual([{ action: "start", categoryId: "GroupComments", body: null }]);
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(within(card("Group comments")).getByText("Copying")).toBeInTheDocument();
    });

    test("starting a category with a date asks for the day first", async () => {
      const { user } = await renderView(precondition.hasDataMigrationNotStarted(), precondition.hasDataMigrationActions());

      await user.click(screen.getByRole("button", { name: "Start Event log" }));

      expect(screen.getByRole("dialog", { name: "Event log: start copying" })).toBeInTheDocument();
    });

    test("closing the start dialog without starting focuses the Start button", async () => {
      const { user } = await renderView(precondition.hasDataMigrationNotStarted(), precondition.hasDataMigrationActions());

      await user.click(screen.getByRole("button", { name: "Start Event log" }));
      await user.click(screen.getByRole("button", { name: "Don't start" }));

      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Start Event log" })));
    });

    test("starting from the dialog focuses the card heading", async () => {
      const { user } = await renderView(precondition.hasDataMigrationNotStarted(), precondition.hasDataMigrationActions());

      await user.click(screen.getByRole("button", { name: "Start Event log" }));
      await user.click(screen.getByRole("button", { name: "Start copying" }));

      await waitFor(() => expect(document.activeElement).toBe(heading("Event log")));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    test("a Failed category offers Retry and Abandon, and one that cannot be retried only Abandon", async () => {
      await renderView(precondition.hasDataMigrationFailedOptionalCategory());

      expect(
        within(card(archivedName))
          .getAllByRole("button", { name: new RegExp(`^(Start|Pause|Resume|Retry|Abandon) ${archivedName}$`) })
          .map((button) => button.textContent?.trim())
      ).toEqual(["Retry", "Abandon"]);
      expect(
        within(card("Event log"))
          .getAllByRole("button", { name: /^(Start|Pause|Resume|Retry|Abandon) Event log$/ })
          .map((button) => button.textContent?.trim())
      ).toEqual(["Abandon"]);
    });

    test("retrying moves focus to the card heading", async () => {
      const { user } = await renderView(precondition.hasDataMigrationFailedOptionalCategory(), precondition.hasDataMigrationActions());

      await user.click(screen.getByRole("button", { name: `Retry ${archivedName}` }));

      await waitFor(() => expect(document.activeElement).toBe(heading(archivedName)));
      expect(within(card(archivedName)).getByText("Copying")).toBeInTheDocument();
    });

    test("abandon asks first and says it is final", async () => {
      const { user } = await renderView(precondition.hasDataMigrationCopying(), precondition.hasDataMigrationActions());

      await user.click(screen.getByRole("button", { name: `Abandon ${archivedName}` }));
      const panel = screen.getByRole("group", { name: `Abandon ${archivedName}?` });

      expect(within(panel).getByText("The rows it copied stay in SQL, and the rest are not copied. Abandon is final: nothing copies this category again.")).toBeInTheDocument();
    });

    test("declining the abandon keeps the category", async () => {
      const { user, store } = await renderView(precondition.hasDataMigrationCopying(), precondition.hasDataMigrationActions());

      await user.click(screen.getByRole("button", { name: `Abandon ${archivedName}` }));
      await user.click(screen.getByRole("button", { name: "Don't abandon" }));

      expect(screen.queryByRole("group", { name: `Abandon ${archivedName}?` })).not.toBeInTheDocument();
      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: `Abandon ${archivedName}` })));
      expect(store.response?.categories.find((category) => category.category_id === "ArchivedAndResolvedFailedMessages")?.operator_state).toBe("copying");
    });

    test("the abandon confirmation goes away when a refresh removes the action, and focus moves to the heading", async () => {
      const { user, store } = await renderView(precondition.hasDataMigrationCopying());

      await user.click(screen.getByRole("button", { name: `Abandon ${archivedName}` }));
      expect(screen.getByRole("group", { name: `Abandon ${archivedName}?` })).toBeInTheDocument();

      const finishedCopy = migrationStatusTemplate("copying");
      withCategory(finishedCopy, "ArchivedAndResolvedFailedMessages", { stored_state: "complete", operator_state: "done", available_actions: [] });
      store.response = normalizeMigrationStatus(precondition.recomputeMigrationStatus(finishedCopy));

      await waitFor(() => expect(screen.queryByRole("group", { name: `Abandon ${archivedName}?` })).not.toBeInTheDocument());
      expect(screen.queryByRole("button", { name: "Yes, abandon it" })).not.toBeInTheDocument();
      await waitFor(() => expect(document.activeElement).toBe(heading(archivedName)));
    });

    test("a refresh that removes abandon does not move focus when it was outside the confirmation", async () => {
      const { user, store } = await renderView(precondition.hasDataMigrationCopying());

      await user.click(screen.getByRole("button", { name: `Abandon ${archivedName}` }));
      screen.getByRole("button", { name: `Details for ${archivedName}` }).focus();

      const withoutAbandon = migrationStatusTemplate("copying");
      withCategory(withoutAbandon, "ArchivedAndResolvedFailedMessages", { available_actions: ["pause"] });
      store.response = normalizeMigrationStatus(withoutAbandon);

      await waitFor(() => expect(screen.queryByRole("group", { name: `Abandon ${archivedName}?` })).not.toBeInTheDocument());
      expect(document.activeElement).toBe(screen.getByRole("button", { name: `Details for ${archivedName}` }));
    });

    test("confirming the abandon focuses the card heading", async () => {
      const { user } = await renderView(precondition.hasDataMigrationCopying(), precondition.hasDataMigrationActions());

      await user.click(screen.getByRole("button", { name: `Abandon ${archivedName}` }));
      await user.click(screen.getByRole("button", { name: "Yes, abandon it" }));

      await waitFor(() => expect(document.activeElement).toBe(heading(archivedName)));
      expect(within(card(archivedName)).getByText("Abandoned")).toBeInTheDocument();
    });

    test("a user without the manage routes sees the actions disabled", async () => {
      grantOnly([ApiRoutes.viewMigration]);
      await renderView(precondition.hasDataMigrationCopying());

      expect(screen.getByRole("button", { name: `Pause ${archivedName}` })).toBeDisabled();
      expect(screen.getByRole("button", { name: `Abandon ${archivedName}` })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Cancel migration" })).toBeDisabled();
    });

    test("each action follows its own route in the manifest", async () => {
      grantOnly([ApiRoutes.viewMigration, ApiRoutes.pauseMigrationCategory]);
      await renderView(precondition.hasDataMigrationCopying());

      expect(screen.getByRole("button", { name: `Pause ${archivedName}` })).toBeEnabled();
      expect(screen.getByRole("button", { name: `Abandon ${archivedName}` })).toBeDisabled();
    });
  });

  describe("cancel", () => {
    test("cancel asks first and says what is lost", async () => {
      const { user } = await renderView(precondition.hasDataMigrationCopying(), precondition.hasDataMigrationActions());

      await user.click(screen.getByRole("button", { name: "Cancel migration" }));
      const panel = screen.getByRole("group", { name: "Cancel the data migration?" });

      expect(within(panel).getByText("Cancel keeps ServiceControl on SQL. It does not move the instance back to RavenDB. The categories still outstanding (Archived and resolved failed messages) are abandoned, which is final.")).toBeInTheDocument();
      expect(within(panel).getByText("The activity feed will not show events from before the migration.")).toBeInTheDocument();
    });

    test("declining the cancel keeps the migration running", async () => {
      const { user, store } = await renderView(precondition.hasDataMigrationCopying(), precondition.hasDataMigrationActions());

      await user.click(screen.getByRole("button", { name: "Cancel migration" }));
      await user.click(screen.getByRole("button", { name: "Keep migrating" }));

      expect(screen.queryByRole("group", { name: "Cancel the data migration?" })).not.toBeInTheDocument();
      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel migration" })));
      expect(store.response?.phase).toBe("copying");
    });

    test("confirming the cancel finishes the migration and focuses the phase line", async () => {
      const { user } = await renderView(precondition.hasDataMigrationCopying(), precondition.hasDataMigrationActions());

      await user.click(screen.getByRole("button", { name: "Cancel migration" }));
      await user.click(screen.getByRole("button", { name: "Yes, cancel the migration" }));

      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Migration finished" })));
    });
  });

  describe("cancel that the migration outran", () => {
    test("a cancel refused because the migration finished moves focus to the phase line", async () => {
      const { driver, user } = await renderView(precondition.hasDataMigrationCopying(), precondition.hasDataMigrationActions());

      await user.click(screen.getByRole("button", { name: "Cancel migration" }));
      await driver.setUp(precondition.hasDataMigrationFinished());
      await driver.setUp(precondition.hasDataMigrationActionFailing("cancel", 409, { outcome: "notAvailable", reason: "The migration is finished, so cancel is not available." }));
      await user.click(screen.getByRole("button", { name: "Yes, cancel the migration" }));

      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Migration finished" })));
      expect(screen.queryByRole("group", { name: "Cancel the data migration?" })).not.toBeInTheDocument();
    });

    test("a refused cancel that leaves Cancel on offer returns focus to the Cancel button", async () => {
      const { user } = await renderView(precondition.hasDataMigrationCopying(), precondition.hasDataMigrationActionFailing("cancel", 500));

      await user.click(screen.getByRole("button", { name: "Cancel migration" }));
      await user.click(screen.getByRole("button", { name: "Yes, cancel the migration" }));

      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel migration" })));
    });
  });

  describe("background categories", () => {
    test("shows the progress bar with its values for a category with a total", async () => {
      await renderView(precondition.hasDataMigrationCopying());

      const bar = within(card("Archived and resolved failed messages")).getByRole("progressbar", { name: "Archived and resolved failed messages progress" });

      expect(bar).toHaveAttribute("aria-valuemin", "0");
      expect(bar).toHaveAttribute("aria-valuemax", "100");
      expect(bar).toHaveAttribute("aria-valuenow", "3");
      expect(bar).toHaveAttribute("aria-valuetext", "3%");
    });

    test("shows no percentage without a total but keeps the counts", async () => {
      await renderView(precondition.hasDataMigrationCopying({ withTotals: false }));

      const archived = card("Archived and resolved failed messages");

      expect(within(archived).queryByRole("progressbar")).not.toBeInTheDocument();
      expect(within(archived).queryByText(/%$/)).not.toBeInTheDocument();
      expect(within(archived).getByText("64,233")).toBeInTheDocument();
    });

    test("shows the time left for the running category with a total", async () => {
      await renderView(precondition.hasDataMigrationCopying());

      expect(within(card("Archived and resolved failed messages")).getByText("About 17 hours left")).toBeInTheDocument();
      expect(within(card("Event log")).queryByText(/left$/)).not.toBeInTheDocument();
    });

    test("shows less than a minute when almost done", async () => {
      const status = withCategory(precondition.createMigrationStatusFor("copying"), "ArchivedAndResolvedFailedMessages", { copied_count: 1899940, rows_per_second: 30 });
      await renderView(precondition.hasDataMigrationStatus(status));

      expect(within(card("Archived and resolved failed messages")).getByText("Less than a minute left")).toBeInTheDocument();
    });

    test.each([
      ["without a total", precondition.hasDataMigrationCopying({ withTotals: false })],
      ["without a rate", precondition.hasDataMigrationStatus(withCategory(precondition.createMigrationStatusFor("copying"), "ArchivedAndResolvedFailedMessages", { rows_per_second: undefined }))],
      ["while paused", precondition.hasDataMigrationPaused()],
      ["for a category that has not started", precondition.hasDataMigrationWaiting()],
    ])("shows no time left %s", async (_name, factory) => {
      await renderView(factory);

      expect(screen.queryByText(/left$/)).not.toBeInTheDocument();
    });

    test("lists skip reasons in the Details panel and marks harmless ones", async () => {
      const { user } = await renderView(precondition.hasDataMigrationFailedOptionalCategory());
      const archived = card("Archived and resolved failed messages");
      const toggle = within(archived).getByRole("button", { name: "Details for Archived and resolved failed messages" });

      expect(toggle).toHaveAttribute("aria-expanded", "false");
      expect(within(archived).queryByText("Past the retention period: 3 (harmless)")).not.toBeVisible();
      await user.click(toggle);

      expect(toggle).toHaveAttribute("aria-expanded", "true");
      expect(document.getElementById(toggle.getAttribute("aria-controls")!)).toBeVisible();
      expect(within(archived).getByRole("heading", { level: 4, name: "Skip reasons (16)" })).toBeVisible();
      expect(within(archived).getByText("Past the retention period: 3 (harmless)")).toBeVisible();
      expect(within(archived).getByText("Required value missing: 10")).toBeVisible();
    });

    test("the Details toggle shows the counts and hides them again", async () => {
      const { user } = await renderView(precondition.hasDataMigrationCopying());
      const archived = card("Archived and resolved failed messages");
      const toggle = within(archived).getByRole("button", { name: "Details for Archived and resolved failed messages" });
      const counts = archived.querySelector(".counts")!;

      expect(toggle).toHaveAttribute("aria-expanded", "false");
      expect(counts).not.toBeVisible();
      await user.click(toggle);

      expect(toggle).toHaveAttribute("aria-expanded", "true");
      expect(counts).toBeVisible();
      expect(within(archived).getByText("Already present")).toBeVisible();
      await user.click(toggle);

      expect(toggle).toHaveAttribute("aria-expanded", "false");
      expect(counts).not.toBeVisible();
    });

    test("shows the recorded error to a manager", async () => {
      await renderView(precondition.hasDataMigrationFailedOptionalCategory());

      const eventLog = migrationStatusTemplate("failed.manage").categories.find((category) => category.category_id === "EventLog")!;
      expect(within(card("Event log")).getByText(eventLog.last_error!)).toBeInTheDocument();
    });

    test("a category error has the visible heading Error and is not a landmark named just Error", async () => {
      const status = migrationStatusTemplate("failed.manage");
      withCategory(status, "ArchivedAndResolvedFailedMessages", { operator_state: "failed", stored_state: "halted", has_error: true, last_error: "Archive copy failed.", available_actions: ["retry", "abandon"] });
      await renderView(precondition.hasDataMigrationStatus(status));

      expect(within(card("Event log")).getByRole("heading", { name: "Error" })).toBeInTheDocument();
      expect(within(card("Archived and resolved failed messages")).getByRole("heading", { name: "Error" })).toBeInTheDocument();
      expect(screen.queryAllByRole("region", { name: "Error" })).toHaveLength(0);
    });

    test("tells a reader an error was recorded without its details", async () => {
      await renderView(precondition.hasDataMigrationFailedOptionalCategory({ reader: true }));

      expect(within(card("Event log")).getByText("An error was recorded. Details are in the ServiceControl log.")).toBeInTheDocument();
    });

    test("renders a background category this version does not know under its id", async () => {
      const status = precondition.createMigrationStatusFor("copying");
      status.categories.push(precondition.createMigrationCategory({ category_id: "SagaSnapshots", order: 5, copy_range: { lower_bound: "none", changeable: true, accepts_no_lower_bound: true } }));
      await renderView(precondition.hasDataMigrationStatus(precondition.recomputeMigrationStatus(status)));

      expect(within(card("SagaSnapshots")).getByText("No start date: everything RavenDB still holds")).toBeInTheDocument();
      expect(within(card("SagaSnapshots")).getByRole("button", { name: "Pause SagaSnapshots" })).toBeInTheDocument();
    });

    test("shows no start date for a category without a retention period", async () => {
      await renderView(precondition.hasDataMigrationCopying(), precondition.hasDataMigrationCategoryWithoutRetention());

      expect(within(card("Archived and resolved failed messages")).getByText("No start date: everything RavenDB still holds")).toBeInTheDocument();
    });
  });

  describe("one list of categories", () => {
    const rowNames = () =>
      screen.getAllByRole("article").map((row) =>
        row
          .getAttribute("aria-labelledby")!
          .replace(/^migration-category-/, "")
          .replace(/-heading$/, "")
      );

    test("animates reordering with the category-reorder move class", async () => {
      const { container } = await renderView(precondition.hasDataMigrationCopying());

      const list = container.querySelector("transition-group-stub");
      expect(list).toHaveAttribute("name", "category-reorder");
      expect(list).toHaveClass("category-list");
      expect(within(list as HTMLElement).getAllByRole("article")).toHaveLength(screen.getAllByRole("article").length);
    });

    test("highlights a row whose state changed after a refresh and not on first render", async () => {
      const { container, store } = await renderView(precondition.hasDataMigrationCopying());
      expect(container.querySelector(".row-flash")).toBeNull();

      const paused = migrationStatusTemplate("copying");
      withCategory(paused, "ArchivedAndResolvedFailedMessages", { stored_state: "paused", operator_state: "paused", available_actions: ["resume", "abandon"] });
      store.response = normalizeMigrationStatus(precondition.recomputeMigrationStatus(paused));

      await waitFor(() => expect(within(card("Archived and resolved failed messages")).getByText("Paused")).toBeInTheDocument());
      expect(container.querySelectorAll(".row-flash")).toHaveLength(1);
      expect(card("Archived and resolved failed messages").querySelector(".row-flash")).not.toBeNull();
    });

    test("does not highlight a row when a refresh leaves its state unchanged", async () => {
      const { container, store } = await renderView(precondition.hasDataMigrationCopying());

      store.response = normalizeMigrationStatus(precondition.createMigrationStatusFor("copying"));
      await store.refresh();

      expect(container.querySelector(".row-flash")).toBeNull();
    });

    test("renders every category under one heading and has no separate sections", async () => {
      await renderView(precondition.hasDataMigrationCopying());

      expect(screen.getByRole("heading", { level: 2, name: /^Categories/ })).toBeInTheDocument();
      expect(screen.queryByText("Background copy")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Offline copy/ })).not.toBeInTheDocument();
      expect(rowNames()).toHaveLength(migrationStatusTemplate("copying").categories.length);
    });

    test("lists a Failed category above a Copying one and the Done categories last", async () => {
      await renderView(precondition.hasDataMigrationFailedWhileCopying());

      const names = rowNames();
      expect(names.slice(0, 2)).toEqual(["EventLog", "ArchivedAndResolvedFailedMessages"]);
      expect(within(card("Event log")).getByText("Failed")).toBeInTheDocument();
      expect(within(card("Archived and resolved failed messages")).getByText("Copying")).toBeInTheDocument();
    });

    test("lists Done and Abandoned categories by settled time, newest first", async () => {
      await renderView(precondition.hasDataMigrationFinished());

      const names = rowNames();
      const settled = migrationStatusTemplate("finished")
        .categories.filter((category) => category.settled_at)
        .sort((first, second) => Date.parse(second.settled_at!) - Date.parse(first.settled_at!))
        .map((category) => category.category_id);
      expect(names).toEqual(settled);
      expect(names[names.length - 1]).toBe("KnownEndpoints");
    });

    test("shows a required category with its label, Done badge and Details only", async () => {
      await renderView(precondition.hasDataMigrationCopying());

      const row = card("Known endpoints");

      expect(within(row).getByText("Done")).toBeInTheDocument();
      expect(
        within(row)
          .getAllByRole("button")
          .map((button) => button.getAttribute("aria-label"))
      ).toEqual(["Details for Known endpoints"]);
      expect(within(row).queryByText(/copied|of \d/)).not.toBeInTheDocument();
      expect(within(row).queryByRole("progressbar")).not.toBeInTheDocument();
    });

    test("reveals the counts and settled time of a required category in Details", async () => {
      await renderView(precondition.hasDataMigrationCopying());

      await userEvent.click(screen.getByRole("button", { name: "Details for Known endpoints" }));

      const row = card("Known endpoints");
      expect(within(row).getByText("Copied")).toBeVisible();
      expect(within(row).getByText("Settled")).toBeVisible();
    });

    test("shows a category without a kind the same way", async () => {
      await renderView(precondition.hasDataMigrationFinished());

      const row = card("RetryBatchHistory");

      expect(within(row).getByText("Done")).toBeInTheDocument();
      expect(
        within(row)
          .getAllByRole("button")
          .map((button) => button.getAttribute("aria-label"))
      ).toEqual(["Details for RetryBatchHistory"]);
    });
  });

  describe("counts", () => {
    test("shows processed of the total on a copying row", async () => {
      await renderView(precondition.hasDataMigrationCopying());

      expect(within(card("Archived and resolved failed messages")).getByText("64,283 of 1,900,000")).toBeInTheDocument();
    });

    test("shows only the skipped count on a Done row", async () => {
      await renderView(precondition.hasDataMigrationCopying());

      expect(within(card("Event log")).getByText("12 skipped")).toBeInTheDocument();
      expect(within(card("Group comments")).queryByText(/copied|of \d|skipped/)).not.toBeInTheDocument();
    });

    test("shows zero of the total on a not started row that has a total", async () => {
      await renderView(precondition.hasDataMigrationStatus(withCategory(precondition.createMigrationStatusFor("not-started"), "EventLog", { source_total: 118000 })));

      expect(within(card("Event log")).getByText("0 of 118,000")).toBeInTheDocument();
    });

    test("falls back to processed copied when the category has no total", async () => {
      await renderView(precondition.hasDataMigrationCopying({ withTotals: false }));

      expect(within(card("Archived and resolved failed messages")).getByText("64,283 copied")).toBeInTheDocument();
    });

    test("shows nothing for a category that has not started", async () => {
      await renderView(precondition.hasDataMigrationNotStarted());

      expect(within(card("Event log")).queryByText(/copied|of \d/)).not.toBeInTheDocument();
    });

    test("states the records over all optional categories", async () => {
      await renderView(precondition.hasDataMigrationCopying());

      const optional = migrationStatusTemplate("copying").categories.filter((category) => category.kind === "optional");
      expect(optional.length).toBeGreaterThan(0);
      expect(screen.getByText(/^187,710 of 2,023,\d{3} records$/)).toBeInTheDocument();
    });

    test("says at least when an optional category has no total", async () => {
      await renderView(precondition.hasDataMigrationStatus(precondition.createMigrationStatusFor("copying-missing-total")));

      expect(screen.getByText(/^187,710 of at least 188,\d{3} records$/)).toBeInTheDocument();
    });

    test("shows no records line when nothing has a total and nothing was processed", async () => {
      await renderView(precondition.hasDataMigrationNotStarted());

      expect(screen.queryByText(/records/)).not.toBeInTheDocument();
    });
  });

  describe("acknowledge", () => {
    const finishedToAcknowledge = () => precondition.hasDataMigrationStatus(precondition.createMigrationStatusFor("finished-to-acknowledge"));

    test("is offered when the API lists it", async () => {
      await renderView(finishedToAcknowledge());

      const overview = screen.getByRole("region", { name: /Migration finished/ });
      expect(within(overview).getByRole("button", { name: "Mark migration complete" })).toBeEnabled();
      expect(screen.queryByRole("button", { name: "Cancel migration" })).not.toBeInTheDocument();
    });

    test("is not offered when the API does not list it", async () => {
      await renderView(precondition.hasDataMigrationStatus({ ...precondition.createMigrationStatusFor("finished"), available_actions: [] }));

      expect(screen.queryByRole("button", { name: "Mark migration complete" })).not.toBeInTheDocument();
    });

    test("asks first and says what goes away", async () => {
      const { user } = await renderView(finishedToAcknowledge(), precondition.hasDataMigrationActions());

      await user.click(screen.getByRole("button", { name: "Mark migration complete" }));

      const panel = screen.getByRole("group", { name: "Mark the migration complete?" });
      expect(within(panel).getByText("The Data migration page and its nav item will no longer be available.")).toBeInTheDocument();
      expect(within(panel).getByRole("button", { name: "Yes, mark it complete" })).toBeInTheDocument();
      await waitFor(() => expect(document.activeElement).toBe(within(panel).getByRole("heading", { name: "Mark the migration complete?" })));
    });

    test.each([
      ["Not yet", (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("button", { name: "Not yet" }))],
      ["Escape", (user: ReturnType<typeof userEvent.setup>) => user.keyboard("{Escape}")],
    ])("backing out with %s keeps the page and returns focus to the button", async (_name, backOut) => {
      const { user, store } = await renderView(finishedToAcknowledge(), precondition.hasDataMigrationActions());
      await user.click(screen.getByRole("button", { name: "Mark migration complete" }));

      await backOut(user);

      expect(screen.queryByRole("group", { name: "Mark the migration complete?" })).not.toBeInTheDocument();
      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Mark migration complete" })));
      expect(store.response?.phase).toBe("finished");
    });

    test("confirming redirects to the root", async () => {
      const { user, store } = await renderView(finishedToAcknowledge(), precondition.hasDataMigrationActions());

      await user.click(screen.getByRole("button", { name: "Mark migration complete" }));
      await user.click(screen.getByRole("button", { name: "Yes, mark it complete" }));

      await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
      expect(store.availability).toBe("not-applicable");
      expect(screen.queryByRole("button", { name: "Mark migration complete" })).not.toBeInTheDocument();
    });

    test("a refused acknowledge keeps the section and returns focus to the button", async () => {
      const { user } = await renderView(finishedToAcknowledge(), precondition.hasDataMigrationActionFailing("acknowledge", 409, { outcome: "notAvailable", reason: "The migration is not finished." }));

      await user.click(screen.getByRole("button", { name: "Mark migration complete" }));
      await user.click(screen.getByRole("button", { name: "Yes, mark it complete" }));

      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Mark migration complete" })));
    });

    test("is disabled without the route", async () => {
      await renderView(finishedToAcknowledge());
      grantOnly([ApiRoutes.viewMigration]);
      await useDataMigrationStore().refresh();

      await waitFor(() => expect(screen.getByRole("button", { name: "Mark migration complete" })).toBeDisabled());
    });
  });
});

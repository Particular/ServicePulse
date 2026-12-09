import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { makeDriverForTests, render, screen, userEvent } from "@component-test-utils";
import { fireEvent, waitFor } from "@testing-library/vue";
import { createPinia, setActivePinia } from "pinia";
import StartCategoryDialog from "@/components/datamigration/StartCategoryDialog.vue";
import { startOfDay } from "@/components/datamigration/copiesFrom";
import { formatCopiesFrom, formatDay } from "@/composables/migrationDateFormat";
import { useDateFormatter } from "@/composables/dateFormatter";
import { startForbiddenText, startUnknownOutcomeText, useDataMigrationStore } from "@/stores/DataMigrationStore";
import { useTimestampZone } from "@/composables/timestampZone";
import type { Driver } from "../../../test/driver";
import * as precondition from "../../../test/preconditions";
import { mockServer } from "../../../test/mock-server";
import { categoryLabel } from "@/resources/DataMigration";
import { useEnvironmentAndVersionsStore } from "@/stores/EnvironmentAndVersionsStore";
import { minimumSCVersionForDataMigration } from "@/components/datamigration/isDataMigrationSupported";

type SetupFactory = Parameters<Driver["setUp"]>[0];

const eventLog = "EventLog";
const utc = (iso: string) => formatCopiesFrom(iso, "utc");

async function openDialog(factories: SetupFactory[], categoryId = eventLog) {
  const driver = makeDriverForTests();
  await factories.reduce<Promise<unknown>>((previous, factory) => previous.then(() => driver.setUp(factory)), Promise.resolve());
  const { requests } = await driver.setUp(precondition.hasDataMigrationActions());
  const store = useDataMigrationStore();
  await store.refresh();
  const rendered = render(StartCategoryDialog, { props: { categoryId, label: categoryLabel(categoryId) } });
  return { driver, store, requests, user: userEvent.setup(), ...rendered };
}

const dateInput = () => screen.getByLabelText<HTMLInputElement>(/^Copy rows from \(/);
const primary = () => screen.getByRole("button", { name: "Start copying" });
const whatHappens = () => document.querySelector(".what-happens")!.textContent!;
const alertText = () => screen.getByRole("alert").textContent!.trim();

async function pick(day: string) {
  await fireEvent.update(dateInput(), day);
}

describe("StartCategoryDialog", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    useEnvironmentAndVersionsStore().environment.sc_version = minimumSCVersionForDataMigration;
    useTimestampZone().zone.value = "utc";
  });

  afterEach(() => {
    mockServer.resetHandlers();
    useTimestampZone().zone.value = "local";
  });

  test("names the category, picks the earliest day and focuses it", async () => {
    await openDialog([precondition.hasDataMigrationNotStarted()]);

    expect(screen.getByRole("dialog", { name: "Event log: start copying" })).toBeInTheDocument();
    expect(dateInput()).toHaveValue("2026-11-04");
    expect(dateInput()).toHaveAttribute("min", "2026-11-04");
    expect(dateInput()).toHaveAttribute("max", "2026-11-18");
    await waitFor(() => expect(document.activeElement).toBe(dateInput()));
  });

  test("starting from the earliest day sends no date", async () => {
    const { requests, user, emitted } = await openDialog([precondition.hasDataMigrationNotStarted()]);

    expect(whatHappens()).toContain(`Event log copies every row from ${utc("2026-11-04T00:00:00Z")}, one retention period ago, starting with the newest rows.`);
    expect(whatHappens()).toContain("You can move the date in either direction until the whole background copy is finished.");
    expect(screen.queryByRole("button", { name: /^Use / })).not.toBeInTheDocument();
    await user.click(primary());

    await waitFor(() => expect(emitted().started).toHaveLength(1));
    expect(requests).toEqual([{ action: "start", categoryId: eventLog, body: { copies_from: null } }]);
  });

  test("a later day sends its start and says older rows are not copied", async () => {
    const { requests, user } = await openDialog([precondition.hasDataMigrationNotStarted()]);

    await pick("2026-11-10");

    expect(whatHappens()).toContain(`Event log copies rows from ${utc("2026-11-10T00:00:00Z")} to the newest, starting with the newest rows. Older rows are not copied.`);
    expect(
      screen.getByText(
        `That is ${useDateFormatter().formatDate("2026-11-10T00:00:00Z", { showLocalTime: true, showUtcTime: false })} local time, ${useDateFormatter().formatDate("2026-11-10T00:00:00Z", { showLocalTime: false, showUtcTime: true })} UTC.`,
        { exact: false }
      )
    ).toBeInTheDocument();
    await user.click(primary());

    await waitFor(() => expect(requests).toEqual([{ action: "start", categoryId: eventLog, body: { copies_from: "2026-11-10T00:00:00Z" } }]));
  });

  test("the earliest day can be picked again from its hint", async () => {
    const { user } = await openDialog([precondition.hasDataMigrationNotStarted()]);

    await pick("2026-11-10");
    await user.click(screen.getByRole("button", { name: `Use ${formatDay("2026-11-04")}` }));

    expect(dateInput()).toHaveValue("2026-11-04");
  });

  test.each([
    ["before the earliest day", "2026-11-01", `Pick ${formatDay("2026-11-04")} or later.`],
    ["after the latest day", "2026-11-20", `Pick ${formatDay("2026-11-18")} or earlier.`],
    ["empty", "", "Enter a date."],
  ])("a day %s is refused under the input", async (_name, day, error) => {
    await openDialog([precondition.hasDataMigrationNotStarted()]);

    await pick(day);

    expect(screen.getByText(error)).toBeInTheDocument();
    expect(dateInput()).toHaveAttribute("aria-invalid", "true");
    expect(primary()).toBeDisabled();
    expect(whatHappens().trim()).toBe("");
  });

  test("clamps the start of the earliest day to the earliest instant and sends no date", async () => {
    const { requests, user } = await openDialog([precondition.hasDataMigrationNotStarted(), precondition.hasDataMigrationCopyRanges({ [eventLog]: { earliest: "2026-11-04T06:00:00Z" } })]);

    expect(screen.getByText(`Rows from earlier that day are past the retention period, so the copy starts at ${utc("2026-11-04T06:00:00Z")}.`, { exact: false })).toBeInTheDocument();
    await user.click(primary());

    await waitFor(() => expect(requests).toEqual([{ action: "start", categoryId: eventLog, body: { copies_from: null } }]));
  });

  test("picks the day in local time when the page shows local time", async () => {
    useTimestampZone().zone.value = "local";
    const { requests, user } = await openDialog([precondition.hasDataMigrationNotStarted(), precondition.hasDataMigrationCopyRanges({ [eventLog]: { earliest: "2026-11-02T00:00:00Z" } })]);

    expect(screen.getByLabelText("Copy rows from (local time)")).toBeInTheDocument();
    await pick("2026-11-12");
    await user.click(primary());

    await waitFor(() => expect(requests).toEqual([{ action: "start", categoryId: eventLog, body: { copies_from: startOfDay("2026-11-12", "local") } }]));
  });

  test("a category without an earliest date copies everything RavenDB still holds", async () => {
    const { requests, user } = await openDialog([precondition.hasDataMigrationNotStarted(), precondition.hasDataMigrationCopyRanges({ [eventLog]: { earliest: null, accepts_no_lower_bound: true } })]);

    expect(dateInput()).toHaveValue("");
    expect(whatHappens()).toContain("Event log copies everything RavenDB still holds, starting with the newest rows.");
    await user.click(primary());

    await waitFor(() => expect(requests).toEqual([{ action: "start", categoryId: eventLog, body: { copies_from: null } }]));
  });

  test("says a running copy restarts to apply the start", async () => {
    const status = precondition.createMigrationStatusFor("not-started");
    precondition.applyCategoryAction(status, "GroupComments", "start", "2026-11-18T03:00:00Z");

    await openDialog([precondition.hasDataMigrationStatus(status)]);

    expect(whatHappens()).toContain("The running copy stops and starts again to apply the start.");
  });

  test("a refused date keeps the dialog open with the reason and focuses the date", async () => {
    const reason = "EventLog can copy from 2026-11-04T00:00:00Z at the earliest.";
    const { driver, user, emitted } = await openDialog([precondition.hasDataMigrationNotStarted()]);
    await driver.setUp(precondition.hasDataMigrationActionFailing("start", 400, { outcome: "invalidCopiesFrom", reason }));

    await pick("2026-11-10");
    await user.click(primary());

    await waitFor(() => expect(alertText()).toBe(reason));
    expect(emitted().started).toBeUndefined();
    expect(dateInput()).toHaveValue("2026-11-10");
    await waitFor(() => expect(document.activeElement).toBe(dateInput()));
  });

  test("a start that is no longer available swaps to the locked sentence and focuses Close", async () => {
    const reason = "EventLog is Done, so start is not available.";
    const { driver, user } = await openDialog([precondition.hasDataMigrationNotStarted()]);
    await driver.setUp(precondition.hasDataMigrationCopying());
    await driver.setUp(precondition.hasDataMigrationActionFailing("start", 409, { outcome: "notAvailable", reason }));

    await user.click(primary());

    await waitFor(() => expect(screen.getByText("Event log can no longer be started. The page shows its current state.")).toBeInTheDocument());
    expect(alertText()).toBe(reason);
    expect(screen.queryByRole("button", { name: "Start copying" })).not.toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByText("Close", { selector: ".modal-footer .button-text" }).closest("button")));
  });

  test("a forbidden start says so", async () => {
    const { driver, user } = await openDialog([precondition.hasDataMigrationNotStarted()]);
    await driver.setUp(precondition.hasDataMigrationActionFailing("start", 403));

    await user.click(primary());

    await waitFor(() => expect(alertText()).toBe(startForbiddenText));
  });

  test.each([
    ["a 503", { status: 503 }],
    ["a network error", {}],
  ])("%s says the outcome is unknown", async (_name, options) => {
    const { driver, user } = await openDialog([precondition.hasDataMigrationNotStarted()]);
    await driver.setUp(precondition.hasDataMigrationActionUnconfirmed("start", options));

    await user.click(primary());

    await waitFor(() => expect(alertText()).toBe(startUnknownOutcomeText));
  });

  test("a category that cannot start shows the locked sentence and only Close", async () => {
    await openDialog([precondition.hasDataMigrationCopying()], "ArchivedAndResolvedFailedMessages");

    expect(screen.getByText("Archived and resolved failed messages can no longer be started. The page shows its current state.")).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Copy rows from/)).not.toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByText("Close", { selector: ".modal-footer .button-text" }).closest("button")));
  });

  test("Escape closes the dialog", async () => {
    const { user, emitted } = await openDialog([precondition.hasDataMigrationNotStarted()]);

    await user.keyboard("{Escape}");

    expect(emitted().close).toHaveLength(1);
  });

  describe("while the request runs", () => {
    async function startPending() {
      const opened = await openDialog([precondition.hasDataMigrationNotStarted()]);
      const { release } = await opened.driver.setUp(precondition.hasDataMigrationRequestPending("start"));
      await opened.user.click(primary());
      await waitFor(() => expect(screen.getByRole("button", { name: "Don't start" })).toBeDisabled());
      return { ...opened, release };
    }

    test("Don't start is disabled", async () => {
      const { release } = await startPending();

      expect(screen.getByRole("button", { name: "Don't start" })).toBeDisabled();
      release({ status: 409, body: { outcome: "notAvailable", reason: "no" } });
    });

    test("Escape, the Close button and the backdrop do not close the dialog", async () => {
      const { user, emitted, release } = await startPending();

      await user.keyboard("{Escape}");
      await user.click(screen.getByRole("button", { name: "Close" }));
      await user.click(document.querySelector("dialog")!);

      expect(emitted().close).toBeUndefined();
      release({ status: 409, body: { outcome: "notAvailable", reason: "no" } });
    });

    test("a refusal that arrives is shown because the dialog is still open", async () => {
      const { release } = await startPending();

      release({ status: 400, body: { outcome: "invalidCopiesFrom", reason: "That day is too early." } });

      await waitFor(() => expect(alertText()).toBe("That day is too early."));
      expect(screen.getByRole("button", { name: "Don't start" })).toBeEnabled();
    });
  });

  test("Don't start closes the dialog without a request", async () => {
    const { requests, user, emitted } = await openDialog([precondition.hasDataMigrationNotStarted()]);

    await user.click(screen.getByRole("button", { name: "Don't start" }));

    expect(emitted().close).toHaveLength(1);
    expect(requests).toEqual([]);
  });
});

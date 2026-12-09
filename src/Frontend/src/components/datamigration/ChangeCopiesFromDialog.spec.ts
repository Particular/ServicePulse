import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { TYPE } from "vue-toastification";
import { makeDriverForTests, render, screen, userEvent } from "@component-test-utils";
import { fireEvent, waitFor } from "@testing-library/vue";
import { createPinia, setActivePinia } from "pinia";
import ChangeCopiesFromDialog from "@/components/datamigration/ChangeCopiesFromDialog.vue";
import { startOfDay, unchangedDraftLine } from "@/components/datamigration/copiesFrom";
import { formatCopiesFrom } from "@/composables/migrationDateFormat";
import { useDateFormatter } from "@/composables/dateFormatter";
import { copiesFromUnknownOutcomeText, useDataMigrationStore } from "@/stores/DataMigrationStore";
import { useTimestampZone } from "@/composables/timestampZone";
import type { Driver } from "../../../test/driver";
import * as precondition from "../../../test/preconditions";
import { mockServer } from "../../../test/mock-server";
import { categoryLabel } from "@/resources/DataMigration";
import { useEnvironmentAndVersionsStore } from "@/stores/EnvironmentAndVersionsStore";
import { minimumSCVersionForDataMigration } from "@/components/datamigration/isDataMigrationSupported";

type SetupFactory = Parameters<Driver["setUp"]>[0];

const mocks = vi.hoisted(() => ({ showToast: vi.fn() }));

vi.mock("@/composables/toast", () => ({
  useShowToast: mocks.showToast,
}));

const archived = "ArchivedAndResolvedFailedMessages";
const utc = (iso: string) => formatCopiesFrom(iso, "utc");

async function openDialog(factories: SetupFactory[], categoryId = archived) {
  const driver = makeDriverForTests();
  const results = await factories.reduce<Promise<unknown[]>>(async (previous, factory) => [...(await previous), await driver.setUp(factory)], Promise.resolve([]));
  const recorder = results.find((result): result is { requests: { categoryId: string; body: unknown }[] } => typeof result === "object" && result !== null && "requests" in result);
  const requests = recorder?.requests ?? [];
  const store = useDataMigrationStore();
  await store.refresh();
  const rendered = render(ChangeCopiesFromDialog, { props: { categoryId, label: categoryLabel(categoryId) } });
  return { driver, store, requests, user: userEvent.setup(), ...rendered };
}

const dateInput = () => screen.getByLabelText<HTMLInputElement>(/^Date \(/);
const primary = () => screen.getByRole("button", { name: /^Change date/ });
const whatHappens = () => document.querySelector(".what-happens")!.textContent!;
const alertText = () => screen.getByRole("alert").textContent!.trim();

async function pick(day: string) {
  await fireEvent.update(dateInput(), day);
}

describe("ChangeCopiesFromDialog", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    mocks.showToast.mockReset();
    useEnvironmentAndVersionsStore().environment.sc_version = minimumSCVersionForDataMigration;
    useTimestampZone().zone.value = "utc";
  });

  afterEach(() => {
    mockServer.resetHandlers();
    useTimestampZone().zone.value = "local";
  });

  test("names the category in the heading and focuses the date on open", async () => {
    await openDialog([precondition.hasDataMigrationCopying()]);

    expect(screen.getByRole("heading", { name: "Archived and resolved failed messages: change how far back to copy" })).toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toBe(dateInput()));
  });

  test("limits the date input to the earliest and latest days", async () => {
    await openDialog([precondition.hasDataMigrationCopying()]);

    expect(dateInput()).toHaveAttribute("min", "2026-11-08");
    expect(dateInput()).toHaveAttribute("max", "2026-11-18");
    expect(dateInput()).toHaveValue("2026-11-08");
  });

  test("an untouched dialog sends nothing and shows no error", async () => {
    const { requests, user } = await openDialog([precondition.hasDataMigrationCopying(), precondition.hasDataMigrationCopiesFromChanges()]);

    expect(primary()).toBeDisabled();
    await user.click(primary());

    expect(requests).toEqual([]);
    expect(whatHappens()).toContain(unchangedDraftLine);
    expect(alertText()).toBe("");
    expect(dateInput()).not.toHaveAttribute("aria-invalid");
  });

  test("an untouched dialog shows no error when the stored day is before the earliest day", async () => {
    await openDialog([precondition.hasDataMigrationCopying(), precondition.hasDataMigrationCopyRanges({ [archived]: { earliest: "2026-11-09T00:00:00Z" } })]);

    expect(dateInput()).toHaveValue("2026-11-08");
    expect(dateInput()).toHaveAttribute("min", "2026-11-09");
    expect(screen.queryByText(/or later\./)).not.toBeInTheDocument();
    expect(primary()).toBeDisabled();
  });

  test("picking the stored day again keeps the change disabled", async () => {
    await openDialog([precondition.hasDataMigrationCopying()]);

    await pick("2026-11-12");
    expect(primary()).toBeEnabled();
    await pick("2026-11-08");

    expect(primary()).toBeDisabled();
    expect(whatHappens()).toContain(unchangedDraftLine);
  });

  test("a day before the earliest day is refused under the input", async () => {
    await openDialog([precondition.hasDataMigrationCopying()]);

    await pick("2026-11-01");

    expect(dateInput()).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText(/^Pick .* or later\.$/)).toBeInTheDocument();
    expect(primary()).toBeDisabled();
  });

  test("offers no start date only when the category accepts it", async () => {
    await openDialog([precondition.hasDataMigrationCopying()]);

    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  });

  test("offers no start date, selected, for a category without a retention period", async () => {
    await openDialog([precondition.hasDataMigrationCopying(), precondition.hasDataMigrationCategoryWithoutRetention()]);

    expect(screen.getByRole("group", { name: "Copy rows from" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "No start date: everything RavenDB still holds" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "A date" })).not.toBeChecked();
  });

  test("picking a date while No start date is selected switches to A date", async () => {
    await openDialog([precondition.hasDataMigrationCopying(), precondition.hasDataMigrationCategoryWithoutRetention()]);

    await pick("2026-11-12");

    expect(screen.getByRole("radio", { name: "A date" })).toBeChecked();
    expect(primary()).toBeEnabled();
  });

  test("no start date sends null, and switching back to the stored day leaves the draft unchanged", async () => {
    const { requests, user } = await openDialog([precondition.hasDataMigrationCopying(), precondition.hasDataMigrationCopyRanges({ [archived]: { accepts_no_lower_bound: true, earliest: null } }), precondition.hasDataMigrationCopiesFromChanges()]);
    const noStartDate = () => screen.getByRole("radio", { name: "No start date: everything RavenDB still holds" });

    expect(screen.getByRole("radio", { name: "A date" })).toBeChecked();
    await user.click(noStartDate());
    expect(primary()).toBeEnabled();
    expect(whatHappens()).toContain(`The copy continues past ${utc("2026-11-08T00:00:00Z")} until RavenDB has nothing older. Rows already copied are not read again.`);

    await user.click(screen.getByRole("radio", { name: "A date" }));
    expect(primary()).toBeDisabled();
    expect(whatHappens()).toContain(unchangedDraftLine);

    await user.click(noStartDate());
    await user.click(primary());

    await waitFor(() => expect(requests).toEqual([{ categoryId: archived, body: { copies_from: null } }]));
  });

  test("a later date says copied rows stay and where the copy stops", async () => {
    await openDialog([precondition.hasDataMigrationCopying()]);

    await pick("2026-11-12");

    expect(whatHappens()).toContain(`Rows from before ${utc("2026-11-12T00:00:00Z")} are not copied. Rows already copied stay in SQL, including any from before ${utc("2026-11-12T00:00:00Z")}.`);
    expect(whatHappens()).toContain(`The copy stops at ${utc("2026-11-12T00:00:00Z")} instead of ${utc("2026-11-08T00:00:00Z")}.`);
    expect(whatHappens()).toContain("The running copy stops and starts again to apply the new date.");
  });

  test("an earlier date on a Done category says it copies again", async () => {
    await openDialog([precondition.hasDataMigrationCopying(), precondition.hasDataMigrationCopyRanges({ EventLog: { earliest: "2026-11-01T00:00:00Z" } })], "EventLog");

    await pick("2026-11-02");

    expect(whatHappens()).toContain(`The copy continues past ${utc("2026-11-04T00:00:00Z")} back to ${utc("2026-11-02T00:00:00Z")}. Rows already copied are not read again.`);
    expect(whatHappens()).toContain(`This category is Done. It goes back to Copying and continues from ${utc("2026-11-04T00:00:20Z")}.`);
  });

  test("a Failed category that can be retried keeps its state", async () => {
    await openDialog([precondition.hasDataMigrationFailedOptionalCategory()]);

    await pick("2026-11-12");

    expect(whatHappens()).toContain("This category stays Failed until it is retried or abandoned. The new date applies after a retry.");
  });

  test("a paused category applies the date on resume", async () => {
    await openDialog([precondition.hasDataMigrationPaused()]);

    await pick("2026-11-12");

    expect(whatHappens()).toContain("This category is paused. The new date applies when you resume it.");
    expect(whatHappens()).not.toContain("The running copy stops");
  });

  test("a stopped copy starts again", async () => {
    await openDialog([precondition.hasDataMigrationSourceUnreachable()]);

    await pick("2026-11-12");

    expect(whatHappens()).toContain("The copy stopped on an error. Changing the date starts it again.");
  });

  test("a change that finishes the migration says so on the button", async () => {
    await openDialog([precondition.hasDataMigrationCopying()]);

    await pick("2026-11-16");

    expect(primary()).toHaveTextContent("Change date and finish the migration");
    expect(whatHappens()).toContain("This is the last category still to finish.");
  });

  test("sends the start of the picked UTC day", async () => {
    const { requests, user } = await openDialog([precondition.hasDataMigrationCopying(), precondition.hasDataMigrationCopiesFromChanges()]);

    await pick("2026-11-12");
    expect(
      screen.getByText(
        `That is ${useDateFormatter().formatDate("2026-11-12T00:00:00Z", { showLocalTime: true, showUtcTime: false })} local time, ${useDateFormatter().formatDate("2026-11-12T00:00:00Z", { showLocalTime: false, showUtcTime: true })} UTC.`,
        { exact: false }
      )
    ).toBeInTheDocument();
    await user.click(primary());

    await waitFor(() => expect(requests).toEqual([{ categoryId: archived, body: { copies_from: "2026-11-12T00:00:00Z" } }]));
  });

  test("a changed date confirms with a toast", async () => {
    const { user, emitted } = await openDialog([precondition.hasDataMigrationCopying(), precondition.hasDataMigrationCopiesFromChanges()]);

    await pick("2026-11-12");
    await user.click(primary());

    await waitFor(() => expect(emitted().changed).toHaveLength(1));
    expect(mocks.showToast).toHaveBeenCalledWith(TYPE.SUCCESS, "Copy date changed", `Archived and resolved failed messages copies from ${utc("2026-11-12T00:00:00Z")}. Rows already copied stay in SQL.`);
  });

  test("a refused date shows no toast", async () => {
    const { user } = await openDialog([precondition.hasDataMigrationCopying(), precondition.hasDataMigrationCopiesFromRefused({ status: 400, outcome: "invalidCopiesFrom", reason: "The date is out of range." })]);

    await pick("2026-11-12");
    await user.click(primary());

    await waitFor(() => expect(alertText()).toContain("The date is out of range."));
    expect(mocks.showToast).not.toHaveBeenCalled();
  });

  test("clamps the start of the earliest day to the earliest instant", async () => {
    const { requests, user } = await openDialog([
      precondition.hasDataMigrationCopying(),
      precondition.hasDataMigrationCopyRanges({ [archived]: { copies_from: "2026-11-10T01:40:03Z", earliest: "2026-11-08T06:00:00Z" } }),
      precondition.hasDataMigrationCopiesFromChanges(),
    ]);

    await pick("2026-11-08");
    expect(screen.getByText(`Rows from earlier that day are past the retention period, so the copy starts at ${utc("2026-11-08T06:00:00Z")}.`, { exact: false })).toBeInTheDocument();
    await user.click(primary());

    await waitFor(() => expect(requests).toEqual([{ categoryId: archived, body: { copies_from: "2026-11-08T06:00:00Z" } }]));
  });

  test("sends the start of the picked local day in local time", async () => {
    useTimestampZone().zone.value = "local";
    const { requests, user } = await openDialog([precondition.hasDataMigrationCopying(), precondition.hasDataMigrationCopyRanges({ [archived]: { earliest: "2026-11-06T00:00:00Z" } }), precondition.hasDataMigrationCopiesFromChanges()]);
    const sent = startOfDay("2026-11-12", "local");

    expect(screen.getByLabelText("Date (local time)")).toBeInTheDocument();
    await pick("2026-11-12");
    await user.click(primary());

    await waitFor(() => expect(requests).toEqual([{ categoryId: archived, body: { copies_from: sent } }]));
  });

  test("a refused date keeps the dialog open with the reason", async () => {
    const reason = "ArchivedAndResolvedFailedMessages can copy from 2026-11-08T00:00:00Z at the earliest.";
    const { user, emitted } = await openDialog([precondition.hasDataMigrationCopying(), precondition.hasDataMigrationCopiesFromRefused({ status: 400, outcome: "invalidCopiesFrom", reason })]);

    await pick("2026-11-12");
    await user.click(primary());

    await waitFor(() => expect(alertText()).toBe(reason));
    expect(emitted().changed).toBeUndefined();
    expect(dateInput()).toHaveValue("2026-11-12");
    await waitFor(() => expect(document.activeElement).toBe(dateInput()));
  });

  test("a change refused because the migration finished swaps to the lock sentence", async () => {
    const reason = "The background copy is finished, so its dates can no longer change.";
    const { user } = await openDialog([precondition.hasDataMigrationCopying(), precondition.hasDataMigrationCopiesFromRefused({ status: 409, outcome: "copyFinished", reason, lockAs: "copyFinished" })]);

    await pick("2026-11-12");
    await user.click(primary());

    await waitFor(() => expect(screen.getByText("The migration is finished, so this date can no longer change.")).toBeInTheDocument());
    expect(alertText()).toBe(reason);
    expect(screen.getByText("Close", { selector: ".modal-footer .button-text" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Change date/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^Date \(/)).not.toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByText("Close", { selector: ".modal-footer .button-text" }).closest("button")));
  });

  test.each([
    ["a 503", { status: 503 }],
    ["a network error", {}],
  ])("%s says the outcome is unknown", async (_name, options) => {
    const { user } = await openDialog([precondition.hasDataMigrationCopying(), precondition.hasDataMigrationCopiesFromUnconfirmed(options)]);

    await pick("2026-11-12");
    await user.click(primary());

    await waitFor(() => expect(alertText()).toBe(copiesFromUnknownOutcomeText));
  });

  test("tells the administrator when the date changed while the dialog was open", async () => {
    const { store } = await openDialog([precondition.hasDataMigrationCopying()]);

    store.response!.categories.find((row) => row.category_id === archived)!.copy_range!.copies_from = "2026-11-10T00:00:00Z";

    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(`The date changed while this dialog was open. It now copies from ${utc("2026-11-10T00:00:00Z")}.`));
    expect(dateInput()).toHaveValue("2026-11-10");
  });

  test("keeps an edited draft when the date changes underneath", async () => {
    const { store } = await openDialog([precondition.hasDataMigrationCopying()]);

    await pick("2026-11-12");
    store.response!.categories.find((row) => row.category_id === archived)!.copy_range!.copies_from = "2026-11-10T00:00:00Z";

    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("The date changed while this dialog was open."));
    expect(dateInput()).toHaveValue("2026-11-12");
  });

  test("Escape closes the dialog", async () => {
    const { user, emitted } = await openDialog([precondition.hasDataMigrationCopying()]);

    await user.keyboard("{Escape}");

    expect(emitted().close).toHaveLength(1);
  });

  describe("while the request runs", () => {
    async function changePending() {
      const opened = await openDialog([precondition.hasDataMigrationCopying()]);
      const { release } = await opened.driver.setUp(precondition.hasDataMigrationRequestPending("copiesFrom"));
      await pick("2026-11-12");
      await opened.user.click(screen.getByRole("button", { name: "Change date" }));
      await waitFor(() => expect(screen.getByRole("button", { name: "Keep current date" })).toBeDisabled());
      return { ...opened, release };
    }

    test("Escape, the Close button and the backdrop do not close the dialog", async () => {
      const { user, emitted, release } = await changePending();

      await user.keyboard("{Escape}");
      await user.click(screen.getByRole("button", { name: "Close" }));
      await user.click(document.querySelector("dialog")!);

      expect(emitted().close).toBeUndefined();
      release({ status: 409, body: { outcome: "copyFinished", reason: "no" } });
    });

    test("a refusal that arrives is shown because the dialog is still open", async () => {
      const { release } = await changePending();

      release({ status: 400, body: { outcome: "invalidCopiesFrom", reason: "That day is too early." } });

      await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("That day is too early."));
      expect(screen.getByRole("button", { name: "Keep current date" })).toBeEnabled();
    });
  });

  test("Keep current date closes the dialog", async () => {
    const { user, emitted } = await openDialog([precondition.hasDataMigrationCopying()]);

    await user.click(screen.getByRole("button", { name: "Keep current date" }));

    expect(emitted().close).toHaveLength(1);
  });
});

import { afterEach, beforeEach, expect } from "vitest";
import { waitFor } from "@testing-library/vue";
import { test, describe } from "../../drivers/vitest/driver";
import * as precondition from "../../preconditions";
import { useTimestampZone } from "@/composables/timestampZone";
import { formatCopiesFrom } from "@/composables/migrationDateFormat";
import { copiesFromUnknownOutcomeText } from "@/stores/DataMigrationStore";
import { queryCategoryCopiesFrom, queryChangeDateButtons } from "./questions/queryCategoryCopiesFrom";
import { queryCategoryCard } from "./questions/queryCategoryCard";
import { queryChangeCopiesFromDialog } from "./questions/queryChangeCopiesFromDialog";
import { queryMigrationOverview } from "./questions/queryMigrationOverview";
import { queryDashboardBanner } from "./questions/queryDashboardBanner";
import { queryToasts } from "./questions/queryToasts";
import { openChangeCopiesFromDialog } from "./actions/openChangeCopiesFromDialog";
import { pickCopiesFromDay, pickNoStartDate } from "./actions/pickCopiesFromDay";
import { confirmCopiesFromChange } from "./actions/confirmCopiesFromChange";

const archived = "Archived and resolved failed messages";
const utc = (iso: string) => formatCopiesFrom(iso, "utc");
const now = () => new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

describe("FEATURE: Changing how far back a background category copies", () => {
  beforeEach(() => {
    useTimestampZone().zone.value = "utc";
  });

  afterEach(() => {
    useTimestampZone().zone.value = "local";
  });

  describe("RULE: A later date stops the copy sooner and keeps the rows already copied", () => {
    test("EXAMPLE: The running category stops at the new date", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());
      const { requests } = await driver.setUp(precondition.hasDataMigrationCopiesFromChanges());

      await driver.goTo("data-migration");
      await openChangeCopiesFromDialog(archived);
      await pickCopiesFromDay("2026-11-12");
      expect(queryChangeCopiesFromDialog()?.whatHappens).toContain(`Records from before ${utc("2026-11-12T00:00:00Z")} are not copied. Records already copied stay in the SQL database, including any from before ${utc("2026-11-12T00:00:00Z")}.`);
      await confirmCopiesFromChange();

      await waitFor(async () => expect((await queryCategoryCopiesFrom(archived)).progress).toBe(`Copied back to ${utc("2026-11-15T09:27:51Z")}, stopping at ${utc("2026-11-12T00:00:00Z")}.`));
      await waitFor(() => expect(queryChangeCopiesFromDialog()).toBeNull());
      expect(requests).toEqual([{ categoryId: "ArchivedAndResolvedFailedMessages", body: { copies_from: "2026-11-12T00:00:00Z" } }]);
      expect((await queryCategoryCard(archived)).counts.Copied).toBe("64,233");
      await waitFor(() => expect(queryToasts()).toContainEqual({ title: "Copy date changed", message: `${archived} copies from ${utc("2026-11-12T00:00:00Z")}. Records already copied stay in the SQL database.` }));
    });
  });

  describe("RULE: An earlier date reopens a Done category", () => {
    test("EXAMPLE: Event log waits to copy again behind the running category and the Dashboard count drops", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());
      await driver.setUp(precondition.hasDataMigrationCopyRanges({ EventLog: { earliest: "2026-11-01T00:00:00Z" } }));
      await driver.setUp(precondition.hasDataMigrationCopiesFromChanges());

      await driver.goTo("data-migration");
      await openChangeCopiesFromDialog("Event log");
      await pickCopiesFromDay("2026-11-02");
      await confirmCopiesFromChange();

      await waitFor(async () => expect((await queryCategoryCard("Event log")).state).toBe("Waiting"));
      await waitFor(() => expect(queryToasts()).toContainEqual({ title: "Copy date changed", message: `Event log copies back to ${utc("2026-11-02T00:00:00Z")} and is waiting to copy again.` }));

      await driver.goTo("dashboard");

      await waitFor(() => expect(queryDashboardBanner()?.description).toBe("ServiceControl is copying data from RavenDB in the background. 2 of 4 categories done."));
    });
  });

  describe("RULE: A Failed category that can be retried keeps its state", () => {
    test("EXAMPLE: The date applies after a retry", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationFailedOptionalCategory());
      await driver.setUp(precondition.hasDataMigrationCopiesFromChanges());

      await driver.goTo("data-migration");
      await openChangeCopiesFromDialog(archived);
      await pickCopiesFromDay("2026-11-12");
      expect(queryChangeCopiesFromDialog()?.whatHappens).toContain("This category stays Failed until it is retried or abandoned. The new date applies after a retry.");
      await confirmCopiesFromChange();

      await waitFor(() => expect(queryToasts()).toContainEqual({ title: "Copy date changed", message: `${archived} copies from ${utc("2026-11-12T00:00:00Z")} after it is retried.` }));
      expect((await queryCategoryCard(archived)).state).toBe("Failed");
    });
  });

  describe("RULE: A change that finishes the migration says so", () => {
    test("EXAMPLE: The button names the finish and the page shows the migration finished once the copy settles", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());
      await driver.setUp(precondition.hasDataMigrationCopiesFromChanges());

      await driver.goTo("data-migration");
      await openChangeCopiesFromDialog(archived);
      await pickCopiesFromDay("2026-11-16");
      expect(queryChangeCopiesFromDialog()?.primary?.label).toBe("Change date and finish the migration");
      await confirmCopiesFromChange();
      await waitFor(async () => expect((await queryCategoryCopiesFrom(archived)).progress).toBe(`Copied back to ${utc("2026-11-15T09:27:51Z")}. Done when the copy next runs.`));

      await driver.setUp(precondition.hasDataMigrationStatus(precondition.settleMigrationCategory(precondition.dataMigrationMockStatus(), "ArchivedAndResolvedFailedMessages", now())));
      await driver.goTo("data-migration");

      await waitFor(async () => expect((await queryMigrationOverview()).phase).toBe("Migration finished"));
      expect((await queryMigrationOverview()).details[0]).toBe("Every category was copied. Copy dates can no longer change.");
      expect(queryChangeDateButtons()).toHaveLength(0);
    });
  });

  describe("RULE: Only a category without a retention period offers no start date", () => {
    test("EXAMPLE: A category without a retention period offers no start date", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());
      await driver.setUp(precondition.hasDataMigrationCopyRanges({ ArchivedAndResolvedFailedMessages: { accepts_no_lower_bound: true, earliest: null } }));

      await driver.goTo("data-migration");
      await openChangeCopiesFromDialog(archived);

      expect(queryChangeCopiesFromDialog()?.offersNoStartDate).toBe(true);
    });

    test("EXAMPLE: A category with a retention period needs a date", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());
      await driver.setUp(precondition.hasDataMigrationCopyRanges({ ArchivedAndResolvedFailedMessages: { accepts_no_lower_bound: true, earliest: null } }));

      await driver.goTo("data-migration");
      await openChangeCopiesFromDialog("Event log");

      expect(queryChangeCopiesFromDialog()?.offersNoStartDate).toBe(false);
    });

    test("EXAMPLE: Picking no start date copies everything RavenDB holds", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());
      await driver.setUp(precondition.hasDataMigrationCopyRanges({ ArchivedAndResolvedFailedMessages: { accepts_no_lower_bound: true, earliest: null } }));
      const { requests } = await driver.setUp(precondition.hasDataMigrationCopiesFromChanges());

      await driver.goTo("data-migration");
      await openChangeCopiesFromDialog(archived);
      await pickNoStartDate();
      expect(queryChangeCopiesFromDialog()?.whatHappens).toContain(`The copy continues past ${utc("2026-11-08T00:00:00Z")} until RavenDB has nothing older. Records already copied are not read again.`);
      await confirmCopiesFromChange();

      await waitFor(async () => expect((await queryCategoryCopiesFrom(archived)).copiesFrom).toBe("No limit: everything RavenDB holds"));
      expect(requests).toEqual([{ categoryId: "ArchivedAndResolvedFailedMessages", body: { copies_from: null } }]);
      await waitFor(() => expect(queryToasts()).toContainEqual({ title: "Copy date changed", message: `${archived} copies everything RavenDB holds.` }));
    });
  });

  describe("RULE: Dates are locked once nothing can change them", () => {
    test.for([
      ["finished", precondition.hasDataMigrationFinished()],
      ["being cancelled", precondition.hasDataMigrationCancelling()],
    ] as const)("EXAMPLE: A migration that is %s offers no Change date and says so once", async ([, migration], { driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(migration);

      await driver.goTo("data-migration");

      await waitFor(async () => expect((await queryMigrationOverview()).details[0]).toMatch(/Copy dates can no longer change\.$/));
      expect(queryChangeDateButtons()).toHaveLength(0);
      expect((await queryCategoryCopiesFrom("Event log")).notes).toEqual([]);
    });

    test("EXAMPLE: An abandoned category says its date can no longer change", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationStatus(precondition.lockMigrationCategory(precondition.createMigrationStatusFor("copying"), "EventLog", "categoryAbandoned", now())));

      await driver.goTo("data-migration");

      const eventLog = await queryCategoryCopiesFrom("Event log");
      expect(eventLog.canChange).toBe(false);
      expect(eventLog.notes).toContain("This category is abandoned, so its date can no longer change.");
    });

    test("EXAMPLE: A Failed category that cannot be retried says it can only be abandoned", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationFailedOptionalCategory());

      await driver.goTo("data-migration");

      const eventLog = await queryCategoryCopiesFrom("Event log");
      expect(eventLog.canChange).toBe(false);
      expect(eventLog.notes).toContain("This category is Failed and cannot be retried, so its date can no longer change.");
      expect((await queryCategoryCopiesFrom(archived)).canChange).toBe(true);
    });
  });

  describe("RULE: A refused change keeps the dialog open with the reason", () => {
    test("EXAMPLE: A date before the earliest date ServiceControl accepts", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());
      await driver.setUp(precondition.hasDataMigrationCopiesFromChanges());

      await driver.goTo("data-migration");
      await openChangeCopiesFromDialog(archived);
      await driver.setUp(precondition.hasDataMigrationCopyRanges({ ArchivedAndResolvedFailedMessages: { earliest: "2026-11-11T00:00:00Z" } }));
      await pickCopiesFromDay("2026-11-10");
      await confirmCopiesFromChange();

      await waitFor(() => expect(queryChangeCopiesFromDialog()?.error).toMatch(/^ArchivedAndResolvedFailedMessages can copy from 2026-11-11T00:00:00Z at the earliest\./));
      expect(queryChangeCopiesFromDialog()?.primary?.label).toBe("Change date");
    });

    test("EXAMPLE: The migration finished while the dialog was open", async ({ driver }) => {
      const reason = "The background copy is finished, so its dates can no longer change.";
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());
      await driver.setUp(precondition.hasDataMigrationCopiesFromRefused({ status: 409, outcome: "copyFinished", reason, lockAs: "copyFinished" }));

      await driver.goTo("data-migration");
      await openChangeCopiesFromDialog(archived);
      await pickCopiesFromDay("2026-11-12");
      await confirmCopiesFromChange();

      await waitFor(() => {
        const dialog = queryChangeCopiesFromDialog();
        expect(dialog?.error).toBe(reason);
        expect(dialog?.whatHappens).toEqual(["The migration is finished, so this date can no longer change."]);
        expect(dialog?.footerButtons).toEqual(["Close"]);
      });
    });
  });

  describe("RULE: An unconfirmed change says the outcome is unknown", () => {
    test("EXAMPLE: A gateway timeout while the copy stops", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());
      await driver.setUp(precondition.hasDataMigrationCopiesFromUnconfirmed({ status: 504 }));

      await driver.goTo("data-migration");
      await openChangeCopiesFromDialog(archived);
      await pickCopiesFromDay("2026-11-12");
      await confirmCopiesFromChange();

      await waitFor(() => expect(queryChangeCopiesFromDialog()?.error).toBe(copiesFromUnknownOutcomeText));
      expect(queryToasts()).toEqual([]);
    });
  });
});

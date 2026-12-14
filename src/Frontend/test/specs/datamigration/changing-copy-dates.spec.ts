import { afterEach, beforeEach, expect } from "vitest";
import { waitFor } from "@testing-library/vue";
import { test, describe } from "../../drivers/vitest/driver";
import * as precondition from "../../preconditions";
import { useTimestampZone } from "@/composables/timestampZone";
import { formatMigrationDateTime } from "@/composables/migrationDateFormat";
import { copiesFromUnknownOutcomeText } from "@/stores/DataMigrationStore";
import { queryCategoryCopiesFrom, queryChangeDateButtons } from "./questions/queryCategoryCopiesFrom";
import { queryCategoryCard } from "./questions/queryCategoryCard";
import { queryDateEditor } from "./questions/queryDateEditor";
import { queryMigrationOverview } from "./questions/queryMigrationOverview";
import { queryDashboardBanner } from "./questions/queryDashboardBanner";
import { queryToasts } from "./questions/queryToasts";
import { openDateEditor } from "./actions/openDateEditor";
import { pickAllData, pickCopiesFromDay } from "./actions/pickCopiesFromDay";
import { saveDateRange } from "./actions/saveDateRange";

const archived = "Archived and resolved failed messages";
const utc = (iso: string) => formatMigrationDateTime(iso, "utc");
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
      await openDateEditor(archived);
      await pickCopiesFromDay("2026-11-12");
      await saveDateRange();

      await waitFor(async () => expect((await queryCategoryCopiesFrom(archived)).progress).toBe(`Copied back to ${utc("2026-11-15T09:27:51Z")}, stopping at ${utc("2026-11-12T00:00:00Z")}.`));
      await waitFor(async () => expect(await queryDateEditor(archived)).toBeNull());
      expect((await queryCategoryCopiesFrom(archived)).copiesFrom).toBe(`Today → ${utc("2026-11-12T00:00:00Z")}`);
      expect(requests).toEqual([{ categoryId: "ArchivedAndResolvedFailedMessages", body: { copies_from: "2026-11-12T00:00:00Z" } }]);
      expect((await queryCategoryCard(archived)).counts.Copied).toBe("64,233");
      expect(queryToasts()).toEqual([]);
    });
  });

  describe("RULE: An earlier date reopens a Done category", () => {
    test("EXAMPLE: Event log waits to copy again behind the running category and the Dashboard count drops", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());
      await driver.setUp(precondition.hasDataMigrationCopyRanges({ EventLog: { earliest: "2026-11-01T00:00:00Z" } }));
      await driver.setUp(precondition.hasDataMigrationCopiesFromChanges());

      await driver.goTo("data-migration");
      await openDateEditor("Event log");
      await pickCopiesFromDay("2026-11-02");
      await saveDateRange();

      await waitFor(async () => expect((await queryCategoryCard("Event log")).state).toBe("Waiting"));

      await driver.goTo("dashboard");

      await waitFor(() => expect(queryDashboardBanner()?.description).toBe("ServiceControl is copying your data in the background. 2 of 4 categories done."));
    });
  });

  describe("RULE: A Failed category that can be retried keeps its state", () => {
    test("EXAMPLE: The date applies after a retry", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationFailedOptionalCategory());
      const { requests } = await driver.setUp(precondition.hasDataMigrationCopiesFromChanges());

      await driver.goTo("data-migration");
      await openDateEditor(archived);
      await pickCopiesFromDay("2026-11-12");
      await saveDateRange();

      await waitFor(async () => expect(await queryDateEditor(archived)).toBeNull());
      expect(requests).toEqual([{ categoryId: "ArchivedAndResolvedFailedMessages", body: { copies_from: "2026-11-12T00:00:00Z" } }]);
      expect((await queryCategoryCard(archived)).state).toBe("Failed");
    });
  });

  describe("RULE: A change that finishes the migration says so", () => {
    test("EXAMPLE: The button names the finish and the page shows the migration finished once the copy settles", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());
      await driver.setUp(precondition.hasDataMigrationCopiesFromChanges());

      await driver.goTo("data-migration");
      await openDateEditor(archived);
      await pickCopiesFromDay("2026-11-16");
      expect((await queryDateEditor(archived))?.save.label).toBe("Save and finish the migration");
      await saveDateRange();
      await waitFor(async () => expect((await queryCategoryCopiesFrom(archived)).progress).toBe(`Copied back to ${utc("2026-11-15T09:27:51Z")}. Done when the copy next runs.`));

      await driver.setUp(precondition.hasDataMigrationStatus(precondition.settleMigrationCategory(precondition.dataMigrationMockStatus(), "ArchivedAndResolvedFailedMessages", now())));
      await driver.goTo("data-migration");

      await waitFor(async () => expect((await queryMigrationOverview()).phase).toBe("Migration finished"));
      expect((await queryMigrationOverview()).details[0]).toBe("Every category was copied.");
      expect(queryChangeDateButtons()).toHaveLength(0);
    });
  });

  describe("RULE: Only a category without a retention period offers All data", () => {
    test("EXAMPLE: A category without a retention period offers All data", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());
      await driver.setUp(precondition.hasDataMigrationCopyRanges({ ArchivedAndResolvedFailedMessages: { accepts_no_lower_bound: true, earliest: null } }));

      await driver.goTo("data-migration");
      await openDateEditor(archived);

      expect((await queryDateEditor(archived))?.offersAllData).toBe(true);
    });

    test("EXAMPLE: A category with a retention period needs a date", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());
      await driver.setUp(precondition.hasDataMigrationCopyRanges({ ArchivedAndResolvedFailedMessages: { accepts_no_lower_bound: true, earliest: null } }));

      await driver.goTo("data-migration");
      await openDateEditor("Event log");

      expect((await queryDateEditor("Event log"))?.offersAllData).toBe(false);
    });

    test("EXAMPLE: Picking All data copies everything RavenDB holds", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());
      await driver.setUp(precondition.hasDataMigrationCopyRanges({ ArchivedAndResolvedFailedMessages: { accepts_no_lower_bound: true, earliest: null } }));
      const { requests } = await driver.setUp(precondition.hasDataMigrationCopiesFromChanges());

      await driver.goTo("data-migration");
      await openDateEditor(archived);
      await pickAllData();
      await saveDateRange();

      await waitFor(async () => expect((await queryCategoryCopiesFrom(archived)).copiesFrom).toBe("All data"));
      expect(requests).toEqual([{ categoryId: "ArchivedAndResolvedFailedMessages", body: { copies_from: null } }]);
    });
  });

  describe("RULE: Dates are locked once nothing can change them", () => {
    test.for([
      ["finished", precondition.hasDataMigrationFinished()],
      ["being cancelled", precondition.hasDataMigrationCancelling()],
    ] as const)("EXAMPLE: A migration that is %s offers no Change date", async ([, migration], { driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(migration);

      await driver.goTo("data-migration");

      const eventLog = await queryCategoryCopiesFrom("Event log");
      expect(queryChangeDateButtons()).toHaveLength(0);
      expect(eventLog.notes).toEqual([]);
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

  describe("RULE: A refused change keeps the editor open with the reason", () => {
    test("EXAMPLE: A date before the earliest date ServiceControl accepts", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());
      await driver.setUp(precondition.hasDataMigrationCopiesFromChanges());

      await driver.goTo("data-migration");
      await openDateEditor(archived);
      await driver.setUp(precondition.hasDataMigrationCopyRanges({ ArchivedAndResolvedFailedMessages: { earliest: "2026-11-11T00:00:00Z" } }));
      await pickCopiesFromDay("2026-11-10");
      await saveDateRange();

      await waitFor(async () => expect((await queryDateEditor(archived))?.error).toMatch(/^ArchivedAndResolvedFailedMessages can copy from 2026-11-11T00:00:00Z at the earliest\./));
      expect((await queryDateEditor(archived))?.save.label).toBe("Save");
    });

    test("EXAMPLE: The migration finished while the date was being changed", async ({ driver }) => {
      const reason = "The background copy is finished, so its dates can no longer change.";
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());
      await driver.setUp(precondition.hasDataMigrationCopiesFromRefused({ status: 409, outcome: "copyFinished", reason, lockAs: "copyFinished" }));

      await driver.goTo("data-migration");
      await openDateEditor(archived);
      await pickCopiesFromDay("2026-11-12");
      await saveDateRange();

      await waitFor(() => expect(queryToasts()).toContainEqual({ title: "Could not change the date", message: reason }));
      expect(await queryDateEditor(archived)).toBeNull();
      expect((await queryCategoryCopiesFrom(archived)).canChange).toBe(false);
    });
  });

  describe("RULE: An unconfirmed change says the outcome is unknown", () => {
    test("EXAMPLE: A gateway timeout while the copy stops", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());
      await driver.setUp(precondition.hasDataMigrationCopiesFromUnconfirmed({ status: 504 }));

      await driver.goTo("data-migration");
      await openDateEditor(archived);
      await pickCopiesFromDay("2026-11-12");
      await saveDateRange();

      await waitFor(async () => expect((await queryDateEditor(archived))?.error).toBe(copiesFromUnknownOutcomeText));
      expect(queryToasts()).toEqual([]);
    });
  });
});

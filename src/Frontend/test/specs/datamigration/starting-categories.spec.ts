import { afterEach, beforeEach, expect } from "vitest";
import { screen, waitFor } from "@testing-library/vue";
import { test, describe } from "../../drivers/vitest/driver";
import * as precondition from "../../preconditions";
import { useTimestampZone } from "@/composables/timestampZone";
import { formatCopiesFrom } from "@/composables/migrationDateFormat";
import { startUnknownOutcomeText } from "@/stores/DataMigrationStore";
import { queryCategoryActionNames, queryCategoryCard } from "./questions/queryCategoryCard";
import { queryCategoryCopiesFrom } from "./questions/queryCategoryCopiesFrom";
import { queryMigrationOverview } from "./questions/queryMigrationOverview";
import { queryStartCategoryDialog } from "./questions/queryStartCategoryDialog";
import { queryToasts } from "./questions/queryToasts";
import { startCategory } from "./actions/categoryActions";
import { confirmStart, declineStart, openStartDialog, pickStartDay } from "./actions/startCategoryDialog";

const archived = "Archived and resolved failed messages";
const utc = (iso: string) => formatCopiesFrom(iso, "utc");
const now = () => new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

describe("FEATURE: Starting a background category", () => {
  beforeEach(() => {
    useTimestampZone().zone.value = "utc";
  });

  afterEach(() => {
    useTimestampZone().zone.value = "local";
  });

  describe("RULE: A category without a date starts in one click", () => {
    test.for([
      ["Unresolved failed messages", "UnresolvedFailedMessages"],
      ["Group comments", "GroupComments"],
    ] as const)("EXAMPLE: Starting %s copies it without asking", async ([name, categoryId], { driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationNotStarted());
      const { requests } = await driver.setUp(precondition.hasDataMigrationActions());

      await driver.goTo("data-migration");
      await startCategory(name);

      await waitFor(async () => {
        const card = await queryCategoryCard(name);
        expect(card.state).toBe("Copying");
        expect(card.actions.map((action) => action.name)).toEqual(["Pause", "Abandon"]);
        expect(document.activeElement).toBe(card.heading);
      });
      expect(queryStartCategoryDialog()).toBeNull();
      expect((await queryMigrationOverview()).phase).toBe("Copying in the background");
      expect(requests).toEqual([{ action: "start", categoryId, body: null }]);
      expect(queryToasts()).toEqual([]);
    });

    test("EXAMPLE: An unreachable ServiceControl shows an error", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationNotStarted());
      await driver.setUp(precondition.hasDataMigrationActionUnconfirmed("start"));

      await driver.goTo("data-migration");
      await startCategory("Group comments");

      await waitFor(() => expect(queryToasts()).toContainEqual({ title: "Could not start Group comments", message: "ServiceControl could not be reached. Try again." }));
    });
  });

  describe("RULE: A category with a date asks for the day to copy from", () => {
    test("EXAMPLE: The dialog offers the days from the earliest to when ServiceControl opened on SQL, starting at the earliest", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationNotStarted());

      await driver.goTo("data-migration");
      expect((await queryCategoryCopiesFrom("Event log")).copiesFrom).toBe(`Chosen when it starts (default ${utc("2026-11-04T00:00:00Z")})`);
      await openStartDialog("Event log");

      const dialog = queryStartCategoryDialog();
      expect(dialog?.day).toMatchObject({ value: "2026-11-04", min: "2026-11-04", max: "2026-11-18" });
      expect(document.activeElement).toBe(dialog?.day?.input);
      expect(dialog?.whatHappens).toEqual([
        `Event log copies every row from ${utc("2026-11-04T00:00:00Z")}, one retention period ago, starting with the newest rows. That is everything RavenDB still holds within the retention period.`,
        "You can move the date in either direction until the whole background copy is finished.",
      ]);
      expect(dialog?.footerButtons).toEqual(["Start copying", "Don't start"]);
    });

    test("EXAMPLE: Starting from the earliest day leaves the date to ServiceControl", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationNotStarted());
      const { requests } = await driver.setUp(precondition.hasDataMigrationActions());

      await driver.goTo("data-migration");
      await openStartDialog("Event log");
      await confirmStart();

      await waitFor(async () => {
        const card = await queryCategoryCard("Event log");
        expect(card.state).toBe("Copying");
        expect(document.activeElement).toBe(card.heading);
      });
      expect(queryStartCategoryDialog()).toBeNull();
      expect(requests).toEqual([{ action: "start", categoryId: "EventLog", body: { copies_from: null } }]);
      const eventLog = await queryCategoryCopiesFrom("Event log");
      expect(eventLog.copiesFrom).toBe(utc("2026-11-04T00:00:00Z"));
      expect(eventLog.canChange).toBe(true);
    });

    test("EXAMPLE: A later day sends the start of that day", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationNotStarted());
      const { requests } = await driver.setUp(precondition.hasDataMigrationActions());

      await driver.goTo("data-migration");
      await openStartDialog(archived);
      await pickStartDay("2026-11-10");
      expect(queryStartCategoryDialog()?.whatHappens[0]).toBe(`${archived} copies rows from ${utc("2026-11-10T00:00:00Z")} to the newest, starting with the newest rows. Older rows are not copied.`);
      await confirmStart();

      await waitFor(async () => expect((await queryCategoryCopiesFrom(archived)).copiesFrom).toBe(utc("2026-11-10T00:00:00Z")));
      expect(requests).toEqual([{ action: "start", categoryId: "ArchivedAndResolvedFailedMessages", body: { copies_from: "2026-11-10T00:00:00Z" } }]);
    });

    test("EXAMPLE: A category without a retention period starts with everything RavenDB still holds", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationNotStarted());
      await driver.setUp(precondition.hasDataMigrationCopyRanges({ ArchivedAndResolvedFailedMessages: { accepts_no_lower_bound: true, earliest: null } }));
      const { requests } = await driver.setUp(precondition.hasDataMigrationActions());

      await driver.goTo("data-migration");
      expect((await queryCategoryCopiesFrom(archived)).copiesFrom).toBe("Chosen when it starts");
      await openStartDialog(archived);
      expect(queryStartCategoryDialog()?.whatHappens[0]).toBe(`${archived} copies everything RavenDB still holds, starting with the newest rows.`);
      await confirmStart();

      await waitFor(async () => expect((await queryCategoryCopiesFrom(archived)).copiesFrom).toBe("No start date: everything RavenDB still holds"));
      expect(requests).toEqual([{ action: "start", categoryId: "ArchivedAndResolvedFailedMessages", body: { copies_from: null } }]);
    });

    test("EXAMPLE: Not starting sends nothing and returns to the Start button", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationNotStarted());
      const { requests } = await driver.setUp(precondition.hasDataMigrationActions());

      await driver.goTo("data-migration");
      await openStartDialog("Event log");
      await declineStart();

      await waitFor(() => expect(queryStartCategoryDialog()).toBeNull());
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Start Event log" }));
      expect((await queryCategoryCard("Event log")).state).toBe("Not started");
      expect(requests).toEqual([]);
    });
  });

  describe("RULE: A refused start keeps the dialog open with the reason", () => {
    test("EXAMPLE: A day before the earliest day ServiceControl accepts", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationNotStarted());
      await driver.setUp(precondition.hasDataMigrationActions());

      await driver.goTo("data-migration");
      await openStartDialog(archived);
      await driver.setUp(precondition.hasDataMigrationCopyRanges({ ArchivedAndResolvedFailedMessages: { earliest: "2026-11-11T00:00:00Z" } }));
      await pickStartDay("2026-11-10");
      await confirmStart();

      await waitFor(() => expect(queryStartCategoryDialog()?.error).toMatch(/^ArchivedAndResolvedFailedMessages can copy from 2026-11-11T00:00:00Z at the earliest\./));
      expect(queryStartCategoryDialog()?.footerButtons).toEqual(["Start copying", "Don't start"]);
      expect(queryToasts()).toEqual([]);
    });

    test("EXAMPLE: A category someone else abandoned while the dialog was open", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationNotStarted());
      await driver.setUp(precondition.hasDataMigrationActions());

      await driver.goTo("data-migration");
      await openStartDialog("Event log");
      await driver.setUp(precondition.hasDataMigrationStatus(precondition.lockMigrationCategory(precondition.createMigrationStatusFor("not-started"), "EventLog", "categoryAbandoned", now())));
      await confirmStart();

      await waitFor(() => {
        const dialog = queryStartCategoryDialog();
        expect(dialog?.error).toBe("EventLog is Abandoned, so start is not available.");
        expect(dialog?.whatHappens).toEqual(["Event log can no longer be started. The page shows its current state."]);
        expect(dialog?.footerButtons).toEqual(["Close"]);
      });
      expect((await queryCategoryCard("Event log")).state).toBe("Abandoned");
    });
  });

  describe("RULE: An unconfirmed start says the outcome is unknown", () => {
    test("EXAMPLE: ServiceControl cannot be reached", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationNotStarted());
      await driver.setUp(precondition.hasDataMigrationActionUnconfirmed("start"));

      await driver.goTo("data-migration");
      await openStartDialog("Event log");
      await confirmStart();

      await waitFor(() => expect(queryStartCategoryDialog()?.error).toBe(startUnknownOutcomeText));
      expect(queryToasts()).toEqual([]);
    });
  });

  describe("RULE: A category this version cannot copy cannot be started", () => {
    test("EXAMPLE: It offers only Abandon and says why", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationWaiting());

      await driver.goTo("data-migration");

      const card = await queryCategoryCard("Unresolved failed messages");
      expect(card.state).toBe("Not started");
      expect(card.note).toBe("This version of ServiceControl cannot copy this category, so it cannot be started.");
      expect(await queryCategoryActionNames("Unresolved failed messages")).toEqual(["Abandon"]);
    });
  });
});

import { afterEach, beforeEach, expect } from "vitest";
import { screen, waitFor, within } from "@testing-library/vue";
import { test, describe } from "../../drivers/vitest/driver";
import * as precondition from "../../preconditions";
import { useTimestampZone } from "@/composables/timestampZone";
import { formatCopiesFrom } from "@/components/datamigration/copiesFrom";
import { queryCategoryActionNames, queryCategoryCard } from "./questions/queryCategoryCard";
import { queryCategoryCopiesFrom } from "./questions/queryCategoryCopiesFrom";
import { queryBackgroundCopySummary, queryMigrationOverview } from "./questions/queryMigrationOverview";
import { queryToasts } from "./questions/queryToasts";
import { confirmAbandon, declineAbandon, openAbandonDialog, retryCategory } from "./actions/categoryActions";

const archived = "Archived and resolved failed messages";
const utc = (iso: string) => formatCopiesFrom(iso, "utc");

describe("FEATURE: Retrying and abandoning a background category", () => {
  beforeEach(() => {
    useTimestampZone().zone.value = "utc";
  });

  afterEach(() => {
    useTimestampZone().zone.value = "local";
  });

  describe("RULE: Only a Failed category that can be retried offers Retry", () => {
    test("EXAMPLE: The Failed archive offers Retry and the Failed event log does not", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasDataMigrationFailedOptionalCategory());

      await driver.goTo("data-migration");

      expect(await queryCategoryActionNames(archived)).toEqual(["Retry", "Abandon"]);
      expect(await queryCategoryActionNames("Event log")).toEqual(["Abandon"]);
    });

    test("EXAMPLE: Retrying copies the category again from its date", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasDataMigrationFailedOptionalCategory());
      const { requests } = await driver.setUp(precondition.hasDataMigrationActions());

      await driver.goTo("data-migration");
      await retryCategory(archived);

      await waitFor(async () => {
        const card = await queryCategoryCard(archived);
        expect(card.state).toBe("Copying");
        expect(card.actions.map((action) => action.name)).toEqual(["Pause", "Abandon"]);
        expect(card.counts.Copied).toBe("0");
        expect(document.activeElement).toBe(card.heading);
      });
      expect((await queryCategoryCopiesFrom(archived)).copiesFrom).toBe(utc("2026-11-08T00:00:00Z"));
      expect((await queryMigrationOverview()).phase).toBe("Needs attention");
      expect(requests).toEqual([{ action: "retry", categoryId: "ArchivedAndResolvedFailedMessages", body: null }]);
      expect(queryToasts()).toEqual([]);
    });
  });

  describe("RULE: Abandon asks for confirmation and says it is final", () => {
    test("EXAMPLE: The dialog says the copied rows stay and nothing copies the category again", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasDataMigrationFailedOptionalCategory());

      await driver.goTo("data-migration");
      const dialog = await openAbandonDialog("Event log");

      expect(within(dialog).getByText("The rows it copied stay in SQL, and the rest are not copied. Abandon is final: nothing copies this category again.")).toBeInTheDocument();
    });

    test("EXAMPLE: Declining keeps the category", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasDataMigrationFailedOptionalCategory());
      const { requests } = await driver.setUp(precondition.hasDataMigrationActions());

      await driver.goTo("data-migration");
      await declineAbandon("Event log");

      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect((await queryCategoryCard("Event log")).state).toBe("Failed");
      expect(requests).toEqual([]);
    });
  });

  describe("RULE: A confirmed abandon settles the category", () => {
    test("EXAMPLE: The Failed event log is abandoned and the archive still needs attention", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasDataMigrationFailedOptionalCategory());
      const { requests } = await driver.setUp(precondition.hasDataMigrationActions());

      await driver.goTo("data-migration");
      await confirmAbandon("Event log");

      await waitFor(async () => {
        const card = await queryCategoryCard("Event log");
        expect(card.state).toBe("Abandoned");
        expect(card.actions).toEqual([]);
        expect(document.activeElement).toBe(card.heading);
      });
      const overview = await queryMigrationOverview();
      expect(overview.phase).toBe("Needs attention");
      expect(overview.details[0]).toBe(`${archived} is Failed. Retry or abandon it, or cancel the remaining migration.`);
      expect(requests).toEqual([{ action: "abandon", categoryId: "EventLog", body: null }]);
      await waitFor(() => expect(queryToasts()).toContainEqual({ title: "Category abandoned", message: "Event log is abandoned. The rows it copied stay in SQL." }));
    });

    test("EXAMPLE: A category abandoned before it started copied nothing", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasDataMigrationNotStarted());
      await driver.setUp(precondition.hasDataMigrationActions());

      await driver.goTo("data-migration");
      await confirmAbandon("Event log");

      await waitFor(async () => expect((await queryCategoryCard("Event log")).state).toBe("Abandoned"));
      const eventLog = await queryCategoryCopiesFrom("Event log");
      expect(eventLog.copiesFrom).toBe("Nothing: abandoned before it started");
      expect(eventLog.canChange).toBe(false);
      expect(await queryBackgroundCopySummary()).toBe("0 of 4 Done, 3 Not started, 1 Abandoned");
    });
  });
});

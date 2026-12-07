import { afterEach, beforeEach, expect } from "vitest";
import { screen, waitFor } from "@testing-library/vue";
import userEvent from "@testing-library/user-event";
import { test, describe } from "../../drivers/vitest/driver";
import * as precondition from "../../preconditions";
import { migrationStatusTemplate } from "../../mocks/data-migration-template";
import { useTimestampZone } from "@/composables/timestampZone";
import { formatCopiesFrom } from "@/components/datamigration/copiesFrom";
import { queryBackgroundCopySummary, queryCancelSection, queryMigrationOverview } from "./questions/queryMigrationOverview";
import { queryCategoryCard, queryCategoryCardNames } from "./questions/queryCategoryCard";
import { queryCategoryCopiesFrom } from "./questions/queryCategoryCopiesFrom";

const utc = (iso: string) => formatCopiesFrom(iso, "utc");

describe("FEATURE: Viewing migration progress", () => {
  beforeEach(() => {
    useTimestampZone().zone.value = "utc";
  });

  afterEach(() => {
    useTimestampZone().zone.value = "local";
  });

  describe("RULE: The overview says what the migration is doing", () => {
    test("EXAMPLE: A running copy shows the phase, the copier and the counts", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasDataMigrationCopying());

      await driver.goTo("data-migration");

      const overview = await queryMigrationOverview();
      expect(overview.phase).toBe("Copying in the background");
      expect(overview.details[0]).toBe("ServiceControl keeps working as usual while it copies the remaining categories from RavenDB.");
      expect(overview.meta).toHaveLength(2);
      expect(overview.meta[0]).toMatch(/^Started /);
      expect(overview.meta[1]).toMatch(/^Last progress /);
      expect(await queryBackgroundCopySummary()).toBe("3 of 4 Done, 1 Copying");
      const { required } = migrationStatusTemplate("copying");
      expect(await screen.findByRole("button", { name: /Offline copy/ })).toHaveTextContent(`${required.total} categories, all Done`);
      const cancel = await queryCancelSection();
      expect(cancel.texts[0]).toMatch(/^ServiceControl opened on SQL on .*: from here the migration can only finish or be cancelled\.$/);
      expect(cancel.texts[1]).toBe("Cancel abandons every category that is still outstanding.");
      expect(cancel.button).toEqual({ name: "Cancel migration", disabled: false });
      expect(overview.actions).toEqual([]);
    });

    test("EXAMPLE: A migration where no category started asks to start or abandon each one", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasDataMigrationNotStarted());

      await driver.goTo("data-migration");

      const overview = await queryMigrationOverview();
      expect(overview.phase).toBe("Waiting to start");
      expect(overview.details[0]).toBe("No background category is copying. Start or abandon each one below. SQL retention deletes nothing until every category is Done or Abandoned.");
      expect(await queryBackgroundCopySummary()).toBe("0 of 4 Done, 4 Not started");
      expect((await queryCancelSection()).button).toEqual({ name: "Cancel migration", disabled: false });
      const names = ["Unresolved failed messages", "Group comments", "Event log", "Archived and resolved failed messages"];
      expect(queryCategoryCardNames()).toEqual(names);
      const cards = await Promise.all(names.map((name) => queryCategoryCard(name)));
      expect(cards.map((card) => ({ state: card.state, actions: card.actions.map((action) => action.name) }))).toEqual(names.map(() => ({ state: "Not started", actions: ["Start", "Abandon"] })));
    });

    test("EXAMPLE: A paused category names it and warns that RavenDB keeps deleting", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasDataMigrationPaused());

      await driver.goTo("data-migration");

      const overview = await queryMigrationOverview();
      expect(overview.phase).toBe("Paused");
      expect(overview.details[0]).toBe("Archived and resolved failed messages is paused. RavenDB keeps deleting data older than its retention while a category is paused; whatever expires before the copy reaches it is not copied.");
      expect(await queryBackgroundCopySummary()).toBe("3 of 4 Done, 1 Paused");
    });

    test("EXAMPLE: Categories this version cannot copy leave the migration waiting", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasDataMigrationWaiting());

      await driver.goTo("data-migration");

      const overview = await queryMigrationOverview();
      expect(overview.phase).toBe("Waiting to copy");
      expect(overview.details[0]).toBe("This version of ServiceControl cannot copy the categories that are left.");
      expect(await queryBackgroundCopySummary()).toBe("0 of 4 Done, 2 Not started, 2 Copying");
    });

    test("EXAMPLE: A finished migration names what was abandoned", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasDataMigrationFinished());

      await driver.goTo("data-migration");

      const overview = await queryMigrationOverview();
      expect(overview.phase).toBe("Migration finished");
      expect(overview.details[0]).toBe("Archived and resolved failed messages was abandoned. Copy dates can no longer change.");
      expect(overview.details[1]).toContain("--migration-verify");
      expect(overview.actions).toEqual([]);
    });
  });

  describe("RULE: Background categories come first, in the order the API reports them", () => {
    test("EXAMPLE: Every background category gets a card", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasDataMigrationCopying());

      await driver.goTo("data-migration");

      await waitFor(() => expect(queryCategoryCardNames()).toEqual(["Unresolved failed messages", "Group comments", "Event log", "Archived and resolved failed messages"]));
    });

    test("EXAMPLE: The offline categories are collapsed when every one is Done", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasDataMigrationCopying());

      await driver.goTo("data-migration");

      const toggle = await screen.findByRole("button", { name: /Offline copy/ });
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      await userEvent.click(toggle);
      expect(screen.getByRole("rowheader", { name: "Known endpoints" })).toBeVisible();
    });
  });

  describe("RULE: A percentage needs a total from ServiceControl", () => {
    test("EXAMPLE: With a total the running category shows its percentage and the time left", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasDataMigrationCopying());

      await driver.goTo("data-migration");

      const archived = await queryCategoryCard("Archived and resolved failed messages");
      expect(archived.state).toBe("Copying");
      expect(archived.progress).toEqual({ now: "3", max: "100", text: "3%" });
      expect(archived.timeLeft).toBe("About 17 hours left");
      expect(archived.counts).toEqual(expect.objectContaining({ Copied: "64,233", Skipped: "0", "Already present": "50" }));

      const eventLog = await queryCategoryCard("Event log");
      expect(eventLog.progress).toBeNull();
      expect(eventLog.timeLeft).toBeNull();
    });

    test("EXAMPLE: Without a total there is no percentage and no time left, but the counts remain", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasDataMigrationCopying({ withTotals: false }));

      await driver.goTo("data-migration");

      const archived = await queryCategoryCard("Archived and resolved failed messages");
      expect(archived.progress).toBeNull();
      expect(archived.timeLeft).toBeNull();
      expect(archived.counts.Copied).toBe("64,233");
    });

    test("EXAMPLE: A paused copy shows no time left", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasDataMigrationPaused());

      await driver.goTo("data-migration");

      const archived = await queryCategoryCard("Archived and resolved failed messages");
      expect(archived.state).toBe("Paused");
      expect(archived.timeLeft).toBeNull();
    });
  });

  describe("RULE: Progress reads as dates", () => {
    test("EXAMPLE: A running category says how far back it copied and where it stops", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasDataMigrationCopying());

      await driver.goTo("data-migration");

      const archived = await queryCategoryCopiesFrom("Archived and resolved failed messages");
      expect(archived.copiesFrom).toBe(utc("2026-11-08T00:00:00Z"));
      expect(archived.progress).toBe(`Copied back to ${utc("2026-11-15T09:27:51Z")}, stopping at ${utc("2026-11-08T00:00:00Z")}.`);
    });

    test("EXAMPLE: A Done category says how far back it copied", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasDataMigrationCopying());

      await driver.goTo("data-migration");

      const eventLog = await queryCategoryCopiesFrom("Event log");
      expect(eventLog.progress).toBe(`Copied back to ${utc("2026-11-04T00:00:20Z")}.`);
    });

    test.for([
      ["Event log", "2026-11-04T00:00:00Z"],
      ["Archived and resolved failed messages", "2026-11-08T00:00:00Z"],
    ] as const)("EXAMPLE: %s before it starts shows the day it starts from by default and no Change date", async ([name, earliest], { driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasDataMigrationNotStarted());

      await driver.goTo("data-migration");

      const category = await queryCategoryCopiesFrom(name);
      expect(category.copiesFrom).toBe(`Chosen when it starts (default ${utc(earliest)})`);
      expect(category.progress).toBeNull();
      expect(category.notes).toEqual([]);
      expect(category.canChange).toBe(false);
    });

    test("EXAMPLE: A dated category this version cannot copy keeps its date and says it waits", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasDataMigrationWaiting());

      await driver.goTo("data-migration");

      const eventLog = await queryCategoryCopiesFrom("Event log");
      expect(eventLog.copiesFrom).toBe(utc("2026-11-04T00:00:00Z"));
      expect(eventLog.progress).toBeNull();
      expect(eventLog.canChange).toBe(true);
      expect((await queryCategoryCard("Event log")).note).toBe("This version of ServiceControl cannot copy this category, so it waits for a version that can.");
    });

    test("EXAMPLE: An offline category has no date", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasDataMigrationCopying());

      await driver.goTo("data-migration");

      await screen.findByRole("button", { name: /Offline copy/ });
      expect(document.querySelectorAll(".required-categories .copies-from")).toHaveLength(0);
    });
  });
});

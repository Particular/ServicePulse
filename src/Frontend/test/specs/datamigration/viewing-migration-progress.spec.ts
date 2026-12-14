import { afterEach, beforeEach, expect } from "vitest";
import { screen, waitFor } from "@testing-library/vue";
import { test, describe } from "../../drivers/vitest/driver";
import * as precondition from "../../preconditions";
import { migrationStatusTemplate } from "../../mocks/data-migration-template";
import { categoryLabel } from "@/resources/DataMigration";
import { useTimestampZone } from "@/composables/timestampZone";
import { formatMigrationDateTime } from "@/composables/migrationDateFormat";
import { queryCategoriesSummary, queryCancelSection, queryMigrationOverview } from "./questions/queryMigrationOverview";
import { queryCategoryCard, queryCategoryCardNames } from "./questions/queryCategoryCard";
import { queryCategoryCopiesFrom } from "./questions/queryCategoryCopiesFrom";

const utc = (iso: string) => formatMigrationDateTime(iso, "utc");

async function summaryOf(name: string) {
  const row = await screen.findByRole("article", { name });
  return row.querySelector(".category-summary")?.textContent?.trim() ?? null;
}

describe("FEATURE: Viewing migration progress", () => {
  beforeEach(() => {
    useTimestampZone().zone.value = "utc";
  });

  afterEach(() => {
    useTimestampZone().zone.value = "local";
  });

  describe("RULE: An instance without a migration has no Data migration page", () => {
    test("EXAMPLE: Opening the page redirects to the root", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasNoDataMigration());

      await driver.goTo("data-migration");

      await waitFor(() => expect(window.location.hash).not.toContain("data-migration"));
      expect(screen.queryByRole("heading", { name: "Data migration" })).not.toBeInTheDocument();
    });
  });

  describe("RULE: The overview says what the migration is doing", () => {
    test("EXAMPLE: A running copy shows the phase, the copier and the counts", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());

      await driver.goTo("data-migration");

      const overview = await queryMigrationOverview();
      expect(overview.phase).toBe("Copying in the background");
      expect(overview.details[0]).toBe("ServiceControl keeps working as usual while it copies the remaining categories from RavenDB.");
      expect(overview.meta).toHaveLength(2);
      const started = [...migrationStatusTemplate("copying").categories.map((category) => category.started_at)].filter(Boolean).sort()[0]!;
      expect(overview.meta[0]).toBe(`Started ${utc(started)}`);
      expect(overview.meta[1]).toMatch(/^Last progress /);
      const { categories } = migrationStatusTemplate("copying");
      expect(await queryCategoriesSummary()).toBe(`${categories.length - 1} of ${categories.length} Done, 1 Copying`);
      expect(overview.records).toBe("187,710 of 2,023,815 records");
      const cancel = await queryCancelSection();
      expect(cancel.texts[0]).toBe(`ServiceControl opened on SQL on ${utc(migrationStatusTemplate("copying").host_opened_at!)}: from here the migration can only finish or be cancelled.`);
      expect(cancel.texts[1]).toBe("Cancel abandons every category that is still outstanding.");
      expect(cancel.button).toEqual({ name: "Cancel migration", disabled: false });
      expect(overview.actions).toEqual([]);
    });

    test("EXAMPLE: A migration where no category started asks to start or abandon each one", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationNotStarted());

      await driver.goTo("data-migration");

      const overview = await queryMigrationOverview();
      expect(overview.phase).toBe("Waiting to start");
      expect(overview.details[0]).toBe("No data category is copying. Start or abandon each one below to complete the migration.");
      expect(await queryCategoriesSummary()).toBe("15 of 19 Done, 4 Not started");
      expect((await queryCancelSection()).button).toEqual({ name: "Cancel migration", disabled: false });
      const names = ["Unresolved failed messages", "Group comments", "Event log", "Archived and resolved failed messages"];
      expect(overview.records).toBeNull();
      expect(queryCategoryCardNames().slice(0, 4)).toEqual(names);
      const cards = await Promise.all(names.map((name) => queryCategoryCard(name)));
      expect(cards.map((card) => ({ state: card.state, actions: card.actions.map((action) => action.name) }))).toEqual(names.map(() => ({ state: "Not started", actions: ["Start", "Abandon"] })));
    });

    test("EXAMPLE: A paused category names it and warns that RavenDB keeps deleting", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationPaused());

      await driver.goTo("data-migration");

      const overview = await queryMigrationOverview();
      expect(overview.phase).toBe("Paused");
      expect(overview.details[0]).toBe("Archived and resolved failed messages is paused. RavenDB keeps deleting data older than its retention while a category is paused; whatever expires before the copy reaches it is not copied.");
      expect(await queryCategoriesSummary()).toBe("18 of 19 Done, 1 Paused");
    });

    test("EXAMPLE: Categories this version cannot copy leave the migration waiting", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationWaiting());

      await driver.goTo("data-migration");

      const overview = await queryMigrationOverview();
      expect(overview.phase).toBe("Waiting to copy");
      expect(overview.details[0]).toBe("This version of ServiceControl cannot copy the categories that are left.");
      expect(await queryCategoriesSummary()).toBe("15 of 19 Done, 2 Not started, 2 Waiting");
    });

    test("EXAMPLE: A finished migration names what was abandoned", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationFinished());

      await driver.goTo("data-migration");

      const overview = await queryMigrationOverview();
      expect(overview.phase).toBe("Migration finished");
      expect(overview.details[0]).toBe("Archived and resolved failed messages was abandoned.");
      expect(overview.details).toHaveLength(1);
      expect(overview.actions.map((action) => action.name)).toEqual(["Acknowledge"]);
    });
  });

  describe("RULE: Every category sits in one list, with problems first and settled categories last", () => {
    test("EXAMPLE: A Failed category is listed above the Copying one and Done categories come last, newest first", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationFailedWhileCopying());

      await driver.goTo("data-migration");

      await waitFor(() => expect(queryCategoryCardNames().slice(0, 2)).toEqual(["Event log", "Archived and resolved failed messages"]));
      const names = queryCategoryCardNames();
      const settled = migrationStatusTemplate("copying")
        .categories.filter((category) => category.operator_state === "done" && category.category_id !== "EventLog")
        .sort((first, second) => Date.parse(second.settled_at!) - Date.parse(first.settled_at!))
        .map((category) => categoryLabel(category.category_id));
      expect(names.slice(2)).toEqual(settled);
      expect(await queryCategoriesSummary()).toBe("17 of 19 Done, 1 Copying, 1 Failed");
    });

    test("EXAMPLE: A finished migration lists the most recently settled category first and the oldest Done last", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationFinished());

      await driver.goTo("data-migration");

      await waitFor(() => expect(queryCategoryCardNames()).toHaveLength(20));
      const names = queryCategoryCardNames();
      expect(names[0]).toBe("RetryBatchHistory");
      expect(names[names.length - 1]).toBe("Endpoints");
    });

    test("EXAMPLE: Required categories show their label, Done and Details", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());

      await driver.goTo("data-migration");

      const knownEndpoints = await queryCategoryCard("Endpoints");
      expect(knownEndpoints.state).toBe("Done");
      expect(knownEndpoints.actions).toEqual([]);
      expect(knownEndpoints.progress).toBeNull();
      expect(await summaryOf("Endpoints")).toBeNull();
      expect(screen.getByRole("button", { name: "Details for Endpoints" })).toBeInTheDocument();
      expect(Object.keys(knownEndpoints.counts)).toEqual(expect.arrayContaining(["Copied", "Skipped", "Already present", "Completed"]));
      expect(screen.queryByRole("button", { name: /Offline copy/ })).not.toBeInTheDocument();
    });
  });

  describe("RULE: Every absolute date and time uses the medium date and short time format", () => {
    test("EXAMPLE: The Started and Completed dates of a row include the date and no seconds", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());

      await driver.goTo("data-migration");

      const knownEndpoints = migrationStatusTemplate("copying").categories.find((category) => category.category_id === "KnownEndpoints")!;
      const card = await queryCategoryCard("Endpoints");
      expect(card.counts.Started).toBe(utc(knownEndpoints.started_at!));
      expect(card.counts.Completed).toBe(utc(knownEndpoints.settled_at!));
      expect(card.counts.Completed).toMatch(/^[A-Z][a-z]{2} \d{1,2}, \d{4}, \d{1,2}:\d{2}\s[AP]M$/);
    });
  });

  describe("RULE: Optional rows say how many records are processed of the total", () => {
    test("EXAMPLE: A category with a total reads processed of total and skipped", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());

      await driver.goTo("data-migration");

      expect(await summaryOf("Archived and resolved failed messages")).toBe("64,283 of 1,900,000");
      expect(await summaryOf("Event log")).toBe("12 skipped");
    });

    test("EXAMPLE: A category without a total reads processed copied", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationStatus(precondition.createMigrationStatusFor("copying-missing-total")));

      await driver.goTo("data-migration");

      expect(await summaryOf("Archived and resolved failed messages")).toBe("64,283 copied");
      expect((await queryMigrationOverview()).records).toMatch(/^187,710 of at least 188,\d{3} records$/);
    });

    test("EXAMPLE: With every total known the overview states the records without at least", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());

      await driver.goTo("data-migration");

      expect((await queryMigrationOverview()).records).toBe("187,710 of 2,023,815 records");
    });
  });

  describe("RULE: A percentage needs a total from ServiceControl", () => {
    test("EXAMPLE: With a total the running category shows its percentage and the time left", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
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
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying({ withTotals: false }));

      await driver.goTo("data-migration");

      const archived = await queryCategoryCard("Archived and resolved failed messages");
      expect(archived.progress).toBeNull();
      expect(archived.timeLeft).toBeNull();
      expect(archived.counts.Copied).toBe("64,233");
    });

    test("EXAMPLE: A paused copy shows no time left", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationPaused());

      await driver.goTo("data-migration");

      const archived = await queryCategoryCard("Archived and resolved failed messages");
      expect(archived.state).toBe("Paused");
      expect(archived.timeLeft).toBeNull();
    });
  });

  describe("RULE: Progress reads as dates", () => {
    test("EXAMPLE: A running category says how far back it copied and where it stops", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());

      await driver.goTo("data-migration");

      const archived = await queryCategoryCopiesFrom("Archived and resolved failed messages");
      expect(archived.copiesFrom).toBe(`Today → ${utc("2026-11-08T00:00:00Z")}`);
      expect(archived.progress).toBe(`Copied back to ${utc("2026-11-15T09:27:51Z")}, stopping at ${utc("2026-11-08T00:00:00Z")}.`);
    });

    test("EXAMPLE: A Done category says how far back it copied", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());

      await driver.goTo("data-migration");

      const eventLog = await queryCategoryCopiesFrom("Event log");
      expect(eventLog.progress).toBe(`Copied back to ${utc("2026-11-04T00:00:20Z")}.`);
    });

    test.for(["Event log", "Archived and resolved failed messages"])("EXAMPLE: %s before it starts shows no date range and no Change date", async (name, { driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationNotStarted());

      await driver.goTo("data-migration");

      const category = await queryCategoryCopiesFrom(name);
      expect(category.copiesFrom).toBeNull();
      expect(category.progress).toBeNull();
      expect(category.notes).toEqual([]);
      expect(category.canChange).toBe(false);
    });

    test("EXAMPLE: A dated category this version cannot copy keeps its date and says it waits", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationWaiting());

      await driver.goTo("data-migration");

      const eventLog = await queryCategoryCopiesFrom("Event log");
      expect(eventLog.copiesFrom).toBe(`Today → ${utc("2026-11-04T00:00:00Z")}`);
      expect(eventLog.progress).toBeNull();
      expect(eventLog.canChange).toBe(true);
      expect((await queryCategoryCard("Event log")).note).toBe("This version of ServiceControl cannot copy this category, so it waits for a version that can.");
    });

    test("EXAMPLE: A required category has no date", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());

      await driver.goTo("data-migration");

      const row = await screen.findByRole("article", { name: "Endpoints" });
      expect(row.querySelector(".copies-from")).toBeNull();
    });
  });
});

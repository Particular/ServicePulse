import { expect } from "vitest";
import { waitFor } from "@testing-library/vue";
import { test, describe } from "../../drivers/vitest/driver";
import * as precondition from "../../preconditions";
import { queryCategoryActionNames, queryCategoryCard } from "./questions/queryCategoryCard";
import { queryMigrationOverview } from "./questions/queryMigrationOverview";
import { queryToasts } from "./questions/queryToasts";
import { startCategory } from "./actions/categoryActions";

describe("FEATURE: Starting a background category", () => {
  describe("RULE: A category starts in one click", () => {
    test.for([
      ["Unresolved failed messages", "UnresolvedFailedMessages"],
      ["Group comments", "GroupComments"],
      ["Event log", "EventLog"],
      ["Archived and resolved failed messages", "ArchivedAndResolvedFailedMessages"],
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

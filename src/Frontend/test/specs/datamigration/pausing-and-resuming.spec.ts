import { expect } from "vitest";
import { screen, waitFor } from "@testing-library/vue";
import { test, describe } from "../../drivers/vitest/driver";
import * as precondition from "../../preconditions";
import { queryCancelSection, queryMigrationOverview } from "./questions/queryMigrationOverview";
import { queryCategoryActionNames, queryCategoryCard } from "./questions/queryCategoryCard";
import { queryDataMigrationMenuItem } from "./questions/queryDataMigrationMenuItem";
import { queryToasts } from "./questions/queryToasts";
import { pauseCategory, resumeCategory } from "./actions/categoryActions";

const archived = "Archived and resolved failed messages";

describe("FEATURE: Pausing and resuming a background category", () => {
  describe("RULE: An administrator can pause a copying category without confirming", () => {
    test("EXAMPLE: Pausing shows the category paused and offers Resume", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());
      const { requests } = await driver.setUp(precondition.hasDataMigrationActions());

      await driver.goTo("data-migration");
      await pauseCategory(archived);

      await waitFor(async () => {
        const card = await queryCategoryCard(archived);
        expect(card.state).toBe("Paused");
        expect(card.actions.map((action) => action.name)).toEqual(["Resume", "Abandon"]);
        expect(document.activeElement).toBe(card.heading);
      });
      expect((await queryMigrationOverview()).phase).toBe("Paused");
      expect(requests).toEqual([{ action: "pause", categoryId: "ArchivedAndResolvedFailedMessages", body: null }]);
      expect(queryToasts()).toEqual([]);
    });

    test("EXAMPLE: The menu item follows the paused state", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());
      await driver.setUp(precondition.hasDataMigrationActions());

      await driver.goTo("data-migration");
      await pauseCategory(archived);

      await waitFor(async () => expect((await queryDataMigrationMenuItem())?.state).toBe("Paused."));
    });
  });

  describe("RULE: Pausing the copying category lets the next waiting one copy", () => {
    test("EXAMPLE: Group comments moves from Waiting to Copying when Archived is paused", async ({ driver }) => {
      const status = precondition.createMigrationStatusFor("copying");
      Object.assign(
        status.categories.find((category) => category.category_id === "GroupComments")!,
        { stored_state: "inProgress", operator_state: "copying", settled_at: undefined }
      );
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationStatus(precondition.recomputeMigrationStatus(status)));
      await driver.setUp(precondition.hasDataMigrationActions());

      await driver.goTo("data-migration");
      await waitFor(async () => expect((await queryCategoryCard("Group comments")).state).toBe("Waiting"));
      await pauseCategory(archived);

      await waitFor(async () => {
        expect((await queryCategoryCard(archived)).state).toBe("Paused");
        expect((await queryCategoryCard("Group comments")).state).toBe("Copying");
      });
    });
  });

  describe("RULE: An administrator can resume a paused category", () => {
    test("EXAMPLE: Resuming returns the category to copying", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationPaused());
      const { requests } = await driver.setUp(precondition.hasDataMigrationActions());

      await driver.goTo("data-migration");
      await resumeCategory(archived);

      await waitFor(async () => {
        const card = await queryCategoryCard(archived);
        expect(card.state).toBe("Copying");
        expect(card.actions.map((action) => action.name)).toEqual(["Pause", "Abandon"]);
      });
      expect((await queryMigrationOverview()).phase).toBe("Copying in the background");
      expect(requests).toEqual([{ action: "resume", categoryId: "ArchivedAndResolvedFailedMessages", body: null }]);
    });
  });

  describe("RULE: An administrator can resume a category whose copy stopped on an error", () => {
    test("EXAMPLE: Resuming the stopped category starts the copy again", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationSourceUnreachable());
      const { requests } = await driver.setUp(precondition.hasDataMigrationActions());

      await driver.goTo("data-migration");
      await waitFor(async () => {
        const overview = await queryMigrationOverview();
        expect(overview.phase).toBe("The background copy stopped");
        expect(overview.details[0]).toBe("It stopped on an error. Resume the category to try again, or cancel the remaining migration.");
        expect((await queryCancelSection()).button).toEqual({ name: "Cancel migration", disabled: false });
      });
      expect(await queryCategoryActionNames(archived)).toEqual(["Resume", "Pause", "Abandon"]);
      await resumeCategory(archived);

      await waitFor(async () => {
        const card = await queryCategoryCard(archived);
        expect(card.actions.map((action) => action.name)).toEqual(["Pause", "Abandon"]);
        expect(document.activeElement).toBe(card.heading);
      });
      const overview = await queryMigrationOverview();
      expect(overview.phase).toBe("Copying in the background");
      expect(overview.details[0]).toBe("ServiceControl keeps working as usual while it copies the remaining categories from RavenDB.");
      expect(requests).toEqual([{ action: "resume", categoryId: "ArchivedAndResolvedFailedMessages", body: null }]);
      expect(queryToasts()).toEqual([]);
    });
  });

  describe("RULE: A refused action says why", () => {
    test("EXAMPLE: A category someone else already paused shows the reason as information and the current state", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());
      await driver.setUp(precondition.hasDataMigrationActions());

      await driver.goTo("data-migration");
      await screen.findByRole("button", { name: `Pause ${archived}` });
      await driver.setUp(precondition.hasDataMigrationPaused());
      await pauseCategory(archived);

      await waitFor(() => expect(queryToasts()).toContainEqual({ title: `Could not pause ${archived}`, message: "ArchivedAndResolvedFailedMessages is Paused, so pause is not available." }));
      expect((await queryCategoryCard(archived)).state).toBe("Paused");
    });

    test("EXAMPLE: A server error shows an error and keeps focus on the button", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationPaused());
      await driver.setUp(precondition.hasDataMigrationActionFailing("resume", 500));

      await driver.goTo("data-migration");
      await resumeCategory(archived);

      await waitFor(() => expect(queryToasts()).toContainEqual({ title: `Could not resume ${archived}`, message: "ServiceControl did not accept the request. Try again." }));
      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: `Resume ${archived}` })));
    });
  });
});

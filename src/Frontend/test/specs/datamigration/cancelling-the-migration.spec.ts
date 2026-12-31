import { expect } from "vitest";
import { screen, waitFor, within } from "@testing-library/vue";
import { test, describe } from "../../drivers/vitest/driver";
import * as precondition from "../../preconditions";
import { queryMigrationOverview } from "./questions/queryMigrationOverview";
import { queryCategoryCard } from "./questions/queryCategoryCard";
import { queryDashboardBanner } from "./questions/queryDashboardBanner";
import { queryToasts } from "./questions/queryToasts";
import { confirmCancel, declineCancel, openCancelConfirmation } from "./actions/cancelMigration";

describe("FEATURE: Cancelling the data migration", () => {
  describe("RULE: Cancel asks for confirmation and says the loss is final", () => {
    test.for([
      ["copying", precondition.hasDataMigrationCopying(), "Archived and resolved failed messages"],
      ["paused", precondition.hasDataMigrationPaused(), "Archived and resolved failed messages"],
      ["not started", precondition.hasDataMigrationNotStarted(), "Unresolved failed messages, Group comments, Event log and Archived and resolved failed messages"],
      ["waiting", precondition.hasDataMigrationWaiting(), "Unresolved failed messages, Group comments, Event log and Archived and resolved failed messages"],
    ] as const)("EXAMPLE: The confirmation names the %s categories and the missing history", async ([, migration, outstanding], { driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(migration);

      await driver.goTo("data-migration");
      const panel = await openCancelConfirmation();
      expect(screen.queryByRole("button", { name: "Cancel migration" })).not.toBeInTheDocument();
      expect(document.activeElement).toBe(within(panel).getByRole("heading", { level: 2, name: "Cancel the data migration?" }));

      expect(
        within(panel).getByText(
          `Cancel does not roll back and reopening ServiceControl on your original database will cause the loss of any data ingested since it started. The categories still outstanding (${outstanding}) will be abandoned, which cannot be undone.`
        )
      ).toBeInTheDocument();
      expect(within(panel).getByText("The activity feed will not show events from before the migration.")).toBeInTheDocument();
    });

    test("EXAMPLE: Declining keeps the migration running", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());
      const { requests } = await driver.setUp(precondition.hasDataMigrationActions());

      await driver.goTo("data-migration");
      await declineCancel();

      expect(screen.queryByRole("group", { name: "Cancel the data migration?" })).not.toBeInTheDocument();
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel migration" }));
      expect((await queryMigrationOverview()).phase).toBe("Copying in the background");
      expect(requests).toEqual([]);
    });
  });

  describe("RULE: A confirmed cancel abandons the outstanding categories", () => {
    test("EXAMPLE: The migration finishes with the outstanding category abandoned", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());
      const { requests } = await driver.setUp(precondition.hasDataMigrationActions());

      await driver.goTo("data-migration");
      await confirmCancel();

      await waitFor(async () => {
        const overview = await queryMigrationOverview();
        expect(overview.phase).toBe("Migration finished");
        expect(overview.details[0]).toBe("Archived and resolved failed messages was abandoned.");
        expect(document.activeElement).toBe(overview.phaseLine);
      });
      const archived = await queryCategoryCard("Archived and resolved failed messages");
      expect(archived.state).toBe("Abandoned");
      expect(archived.actions).toEqual([]);
      expect(requests).toEqual([{ action: "cancel", categoryId: null, body: null }]);
      await waitFor(() => expect(queryToasts()).toContainEqual({ title: "Cancelling the migration", message: "The remaining categories are being abandoned." }));
    });

    test("EXAMPLE: The Dashboard banner asks to check the result once the migration finished", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());
      await driver.setUp(precondition.hasDataMigrationActions());

      await driver.goTo("data-migration");
      await confirmCancel();
      await waitFor(async () => expect((await queryMigrationOverview()).phase).toBe("Migration finished"));
      await driver.goTo("dashboard");

      await waitFor(() => {
        const banner = queryDashboardBanner();
        expect(banner?.title).toBe("Data migration finished");
        expect(banner?.severity).toBe("info");
      });
    });
  });

  describe("RULE: A failed cancel leaves the migration running and returns to the Cancel button", () => {
    test("EXAMPLE: A server error closes the confirmation, shows the error and focuses Cancel migration", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());
      await driver.setUp(precondition.hasDataMigrationActionFailing("cancel", 500));

      await driver.goTo("data-migration");
      await confirmCancel();

      await waitFor(() => expect(queryToasts()).toContainEqual({ title: "Could not cancel the migration", message: "ServiceControl did not accept the request. Try again." }));
      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel migration" })));
      expect(screen.queryByRole("group", { name: "Cancel the data migration?" })).not.toBeInTheDocument();
      expect((await queryMigrationOverview()).phase).toBe("Copying in the background");
    });
  });
});

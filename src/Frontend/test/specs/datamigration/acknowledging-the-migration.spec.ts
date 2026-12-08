import { expect } from "vitest";
import { screen, waitFor, within } from "@testing-library/vue";
import { test, describe } from "../../drivers/vitest/driver";
import * as precondition from "../../preconditions";
import { queryAcknowledgeSection, queryMigrationOverview } from "./questions/queryMigrationOverview";
import { queryDashboardBanner } from "./questions/queryDashboardBanner";
import { queryDataMigrationMenuItem } from "./questions/queryDataMigrationMenuItem";
import { queryToasts } from "./questions/queryToasts";
import { confirmAcknowledge, declineAcknowledge, openAcknowledgeConfirmation } from "./actions/acknowledgeMigration";

const finishedToAcknowledge = () => precondition.hasDataMigrationStatus(precondition.createMigrationStatusFor("finished-to-acknowledge"));

describe("FEATURE: Acknowledging the finished data migration", () => {
  describe("RULE: The section is offered only when ServiceControl lists acknowledge", () => {
    test("EXAMPLE: A finished migration that lists acknowledge offers Mark migration complete", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(finishedToAcknowledge());

      await driver.goTo("data-migration");

      const section = await queryAcknowledgeSection();
      expect(section.texts).toEqual(["Once you have checked the result, mark the migration complete. That removes the Data migration page and its nav item."]);
      expect(section.button).toEqual({ name: "Mark migration complete", disabled: false });
      expect(screen.queryByRole("button", { name: "Cancel migration" })).not.toBeInTheDocument();
    });

    test("EXAMPLE: A finished migration that does not list acknowledge offers nothing", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationStatus({ ...precondition.createMigrationStatusFor("finished"), available_actions: [] }));

      await driver.goTo("data-migration");

      expect((await queryMigrationOverview()).phase).toBe("Migration finished");
      expect(screen.queryByRole("button", { name: "Mark migration complete" })).not.toBeInTheDocument();
    });

    test("EXAMPLE: A running migration offers Cancel and not Mark migration complete", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());

      await driver.goTo("data-migration");

      expect(await screen.findByRole("button", { name: "Cancel migration" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Mark migration complete" })).not.toBeInTheDocument();
    });
  });

  describe("RULE: Acknowledge confirms in place and can be backed out of", () => {
    test("EXAMPLE: The confirmation replaces the section and takes focus", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(finishedToAcknowledge());

      await driver.goTo("data-migration");
      const panel = await openAcknowledgeConfirmation();

      expect(screen.queryByRole("button", { name: "Mark migration complete" })).not.toBeInTheDocument();
      expect(document.activeElement).toBe(within(panel).getByRole("heading", { level: 3, name: "Mark the migration complete?" }));
      expect(within(panel).getByText("The Data migration page and its nav item will no longer be available.")).toBeInTheDocument();
      expect(within(panel).getByRole("button", { name: "Yes, mark it complete" })).toBeInTheDocument();
    });

    test("EXAMPLE: Backing out sends nothing and returns focus to the button", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(finishedToAcknowledge());
      const { requests } = await driver.setUp(precondition.hasDataMigrationActions());

      await driver.goTo("data-migration");
      await declineAcknowledge();

      expect(screen.queryByRole("group", { name: "Mark the migration complete?" })).not.toBeInTheDocument();
      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Mark migration complete" })));
      expect(requests).toEqual([]);
    });
  });

  describe("RULE: A confirmed acknowledge removes the page and the nav item", () => {
    test("EXAMPLE: The page redirects to the root, the nav item and the banner go away, and a toast confirms", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(finishedToAcknowledge());
      const { requests } = await driver.setUp(precondition.hasDataMigrationActions());

      await driver.goTo("data-migration");
      await confirmAcknowledge();

      await waitFor(() => expect(window.location.hash).not.toContain("data-migration"));
      expect(requests).toEqual([{ action: "acknowledge", categoryId: null, body: null }]);
      await waitFor(async () => expect(await queryDataMigrationMenuItem()).toBeNull());
      await waitFor(() => expect(queryToasts()).toContainEqual({ title: "Migration marked complete", message: "The Data migration page and its nav item are removed." }));
      await waitFor(() => expect(queryDashboardBanner()?.isShown).toBe(false));
    });
  });

  describe("RULE: A refused acknowledge leaves the migration finished and returns to the button", () => {
    test("EXAMPLE: A 409 shows an information toast and focuses Mark migration complete", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(finishedToAcknowledge());
      await driver.setUp(precondition.hasDataMigrationActionFailing("acknowledge", 409, { outcome: "notAvailable", reason: "The migration is not finished, so there is nothing to mark complete." }));

      await driver.goTo("data-migration");
      await confirmAcknowledge();

      await waitFor(() => expect(queryToasts()).toContainEqual({ title: "Could not mark the migration complete", message: "The migration is not finished, so there is nothing to mark complete." }));
      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Mark migration complete" })));
      expect(screen.queryByRole("group", { name: "Mark the migration complete?" })).not.toBeInTheDocument();
      expect((await queryMigrationOverview()).phase).toBe("Migration finished");
    });
  });
});

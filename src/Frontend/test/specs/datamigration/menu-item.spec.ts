import { expect, vi } from "vitest";
import { createOidcMock } from "../../mocks/oidc-client-mock";

vi.mock("oidc-client-ts", () => createOidcMock());

import { screen, waitFor } from "@testing-library/vue";
import { flushPromises } from "@vue/test-utils";
import { ApiRoutes } from "@/composables/apiRoutes";
import { test, describe } from "../../drivers/vitest/driver";
import * as precondition from "../../preconditions";
import { minimumSCVersionForDataMigration } from "@/components/datamigration/isDataMigrationSupported";
import { queryDataMigrationMenuItem } from "./questions/queryDataMigrationMenuItem";
import { migrationStatusAnswered } from "./questions/migrationStatusAnswered";

describe("FEATURE: Data migration menu item", () => {
  describe("RULE: The menu item shows while a migration exists", () => {
    test("EXAMPLE: A running copy shows the item with an information mark", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());

      await driver.goTo("dashboard");

      await waitFor(async () => {
        const menuItem = await queryDataMigrationMenuItem();
        expect(menuItem?.href).toBe("#/data-migration");
        expect(menuItem?.mark).toBe("info");
        expect(menuItem?.state).toBe("Copying in the background.");
      });
    });

    test("EXAMPLE: A migration waiting to start shows an information mark", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationNotStarted());

      await driver.goTo("dashboard");

      await waitFor(async () => {
        const menuItem = await queryDataMigrationMenuItem();
        expect(menuItem?.mark).toBe("info");
        expect(menuItem?.state).toBe("Waiting to start.");
      });
    });

    test("EXAMPLE: A paused category shows an information mark", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationPaused());

      await driver.goTo("dashboard");

      await waitFor(async () => {
        const menuItem = await queryDataMigrationMenuItem();
        expect(menuItem?.mark).toBe("info");
        expect(menuItem?.state).toBe("Paused.");
      });
    });

    test("EXAMPLE: A Failed category shows a warning mark", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationFailedOptionalCategory());

      await driver.goTo("dashboard");

      await waitFor(async () => {
        const menuItem = await queryDataMigrationMenuItem();
        expect(menuItem?.mark).toBe("warning");
        expect(menuItem?.state).toBe("Attention needed. A background category is Failed.");
      });
    });

    test("EXAMPLE: A Failed category while another copies shows a warning mark", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationFailedWhileCopying());

      await driver.goTo("dashboard");

      await waitFor(async () => {
        const menuItem = await queryDataMigrationMenuItem();
        expect(menuItem?.mark).toBe("warning");
        expect(menuItem?.state).toBe("Attention needed. A background category is Failed.");
      });
    });

    test("EXAMPLE: A copier that cannot reach RavenDB shows a warning mark", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationSourceUnreachable());

      await driver.goTo("dashboard");

      await waitFor(async () => {
        const menuItem = await queryDataMigrationMenuItem();
        expect(menuItem?.mark).toBe("warning");
        expect(menuItem?.state).toBe("Attention needed. The background copy stopped on an error.");
      });
    });

    test("EXAMPLE: A finished migration keeps the item with an information mark", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationFinished());

      await driver.goTo("dashboard");

      await waitFor(async () => {
        const menuItem = await queryDataMigrationMenuItem();
        expect(menuItem).not.toBeNull();
        expect(menuItem?.mark).toBe("info");
        expect(menuItem?.state).toBe("Finished. Check the result and mark the migration complete.");
      });
    });
  });

  describe("RULE: The menu item stays hidden when there is nothing to show", () => {
    test.for([
      ["no migration", precondition.hasNoDataMigration()],
      ["a RavenDB primary that answers 501", precondition.hasDataMigrationNotSupported()],
      ["an older ServiceControl that answers 404", precondition.hasOlderServiceControlWithoutMigration()],
      ["a 403 from ServiceControl", precondition.hasDataMigrationForbidden()],
    ] as const)("EXAMPLE: %s hides the item", async ([, migration], { driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(migration);
      const answered = migrationStatusAnswered();

      await driver.goTo("dashboard");
      await answered;

      expect(await queryDataMigrationMenuItem()).toBeNull();
    });

    test("EXAMPLE: A user whose permissions exclude the migration status sees no item", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());
      await driver.setUp(precondition.hasAuthenticationEnabled());
      await driver.setUp(precondition.hasAllowedRoutes([ApiRoutes.viewHeartbeats, ApiRoutes.viewFailedMessages, ApiRoutes.viewCustomChecks, ApiRoutes.viewEventLog], [], minimumSCVersionForDataMigration));

      await driver.goTo("dashboard");

      await screen.findByRole("link", { name: "Heartbeats Menu Item" });
      await flushPromises();
      expect(await queryDataMigrationMenuItem()).toBeNull();
    });
  });
});

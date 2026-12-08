import { expect, vi } from "vitest";
import { createOidcMock } from "../../mocks/oidc-client-mock";

vi.mock("oidc-client-ts", () => createOidcMock());

import { screen, waitFor } from "@testing-library/vue";
import { flushPromises } from "@vue/test-utils";
import { test, describe } from "../../drivers/vitest/driver";
import * as precondition from "../../preconditions";
import { minimumSCVersionForDataMigration } from "@/components/datamigration/isDataMigrationSupported";
import { ApiRoutes, type RouteRef } from "@/composables/apiRoutes";
import { queryAcknowledgeSection, queryCancelSection } from "./questions/queryMigrationOverview";
import { queryCategoryCard } from "./questions/queryCategoryCard";
import { queryDashboardBanner } from "./questions/queryDashboardBanner";
import { queryCategoryCopiesFrom, queryChangeDateButtons } from "./questions/queryCategoryCopiesFrom";
import { queryPermissionAreas, queryPermissionRows } from "./questions/queryUserPermissions";
import { serviceControlVersionLoaded } from "./questions/serviceControlVersionLoaded";

const allRoutes: RouteRef[] = Object.values(ApiRoutes);
const readerRoutes = allRoutes.filter((route) => route.method === "GET");
const migrationRoutes: RouteRef[] = [
  ApiRoutes.viewMigration,
  ApiRoutes.startMigrationCategory,
  ApiRoutes.pauseMigrationCategory,
  ApiRoutes.resumeMigrationCategory,
  ApiRoutes.retryMigrationCategory,
  ApiRoutes.abandonMigrationCategory,
  ApiRoutes.cancelMigration,
  ApiRoutes.acknowledgeMigration,
  ApiRoutes.changeMigrationCopiesFrom,
];
const routesBeforeMigration = allRoutes.filter((route) => !migrationRoutes.includes(route));

describe("FEATURE: Data migration permissions", () => {
  describe("RULE: Readers see the migration but cannot act on it", () => {
    test("EXAMPLE: Cancel and the category actions are shown disabled", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());
      await driver.setUp(precondition.hasAuthenticationEnabled());
      await driver.setUp(precondition.hasAllowedRoutes(readerRoutes, ["reader"], minimumSCVersionForDataMigration));

      await driver.goTo("data-migration");

      await waitFor(async () => expect((await queryCancelSection()).button).toEqual({ name: "Cancel migration", disabled: true }));
      expect((await queryCategoryCard("Archived and resolved failed messages")).actions).toEqual([
        { name: "Pause", disabled: true },
        { name: "Abandon", disabled: true },
      ]);
    });

    test("EXAMPLE: Mark migration complete is shown disabled", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationStatus(precondition.createMigrationStatusFor("finished-to-acknowledge")));
      await driver.setUp(precondition.hasAuthenticationEnabled());
      await driver.setUp(precondition.hasAllowedRoutes(readerRoutes, ["reader"], minimumSCVersionForDataMigration));

      await driver.goTo("data-migration");

      await waitFor(async () => expect((await queryAcknowledgeSection()).button).toEqual({ name: "Mark migration complete", disabled: true }));
    });

    test("EXAMPLE: A user who may start but not abandon gets only Start", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationNotStarted());
      await driver.setUp(precondition.hasAuthenticationEnabled());
      await driver.setUp(precondition.hasAllowedRoutes([...readerRoutes, ApiRoutes.startMigrationCategory], [], minimumSCVersionForDataMigration));

      await driver.goTo("data-migration");

      await waitFor(async () =>
        expect((await queryCategoryCard("Group comments")).actions).toEqual([
          { name: "Start", disabled: false },
          { name: "Abandon", disabled: true },
        ])
      );
    });
  });

  describe("RULE: Readers see dates but cannot change them", () => {
    test("EXAMPLE: A reader sees the sentence in place of the Change date button", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());
      await driver.setUp(precondition.hasAuthenticationEnabled());
      await driver.setUp(precondition.hasAllowedRoutes(readerRoutes, ["reader"], minimumSCVersionForDataMigration));

      await driver.goTo("data-migration");

      const archived = await queryCategoryCopiesFrom("Archived and resolved failed messages");
      expect(archived.copiesFrom).not.toBeNull();
      expect(archived.notes).toContain("Only administrators can change this date.");
      expect(queryChangeDateButtons()).toHaveLength(0);
    });

    test("EXAMPLE: An administrator gets a Change date button on each changeable card", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());
      await driver.setUp(precondition.hasAuthenticationEnabled());
      await driver.setUp(precondition.hasAllowedRoutes(allRoutes, ["admin"], minimumSCVersionForDataMigration));

      await driver.goTo("data-migration");

      await waitFor(() => expect(queryChangeDateButtons()).toHaveLength(2));
    });
  });

  describe("RULE: A manifest without the migration routes hides the migration", () => {
    test("EXAMPLE: The Dashboard shows no banner", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());
      await driver.setUp(precondition.hasAuthenticationEnabled());
      await driver.setUp(precondition.hasAllowedRoutes(routesBeforeMigration, ["admin"], minimumSCVersionForDataMigration));

      await driver.goTo("dashboard");

      await screen.findByRole("link", { name: "Heartbeats Menu Item" });
      await flushPromises();
      expect(queryDashboardBanner()?.isShown).toBe(false);
    });

    test("EXAMPLE: The page reports an older ServiceControl rather than denied access", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasOlderServiceControlWithoutMigration());
      await driver.setUp(precondition.hasAuthenticationEnabled());
      await driver.setUp(precondition.hasAllowedRoutes(routesBeforeMigration, ["admin"], minimumSCVersionForDataMigration));

      await driver.goTo("data-migration");

      expect(await screen.findByText("Data migration requires ServiceControl 7.1.0 or later.")).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Access denied" })).not.toBeInTheDocument();
    });
  });

  describe("RULE: A user ServiceControl refuses sees that access is denied", () => {
    test("EXAMPLE: The page says access is denied", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationForbidden());

      await driver.goTo("data-migration");

      expect(await screen.findByRole("heading", { name: "Access denied" })).toBeInTheDocument();
    });
  });

  describe("RULE: User Permissions lists the Data migration capabilities", () => {
    test("EXAMPLE: A user who may view and pause sees each capability", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());
      await driver.setUp(precondition.hasAuthenticationEnabled());
      await driver.setUp(precondition.hasAllowedRoutes([...readerRoutes, ApiRoutes.pauseMigrationCategory], [], minimumSCVersionForDataMigration));

      await driver.goTo("/configuration/user-permissions");

      await waitFor(async () =>
        expect(await queryPermissionRows("Data migration")).toEqual([
          { capability: "View", allowed: true },
          { capability: "Start", allowed: false },
          { capability: "Pause", allowed: true },
          { capability: "Resume", allowed: false },
          { capability: "Retry", allowed: false },
          { capability: "Abandon", allowed: false },
          { capability: "Cancel", allowed: false },
          { capability: "Mark complete", allowed: false },
          { capability: "Change dates", allowed: false },
        ])
      );
      const areas = await queryPermissionAreas();
      expect(areas.indexOf("Data migration")).toBe(areas.indexOf("Event log") + 1);
    });

    test("EXAMPLE: ServiceControl 7.0.9 leaves the group out", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());
      await driver.setUp(precondition.hasAuthenticationEnabled());
      await driver.setUp(precondition.hasAllowedRoutes(allRoutes, ["admin"], "7.0.9"));

      await driver.goTo("/configuration/user-permissions");
      await serviceControlVersionLoaded("7.0.9");

      await waitFor(async () => expect(await queryPermissionAreas()).toContain("Event log"));
      expect(await queryPermissionAreas()).not.toContain("Data migration");
    });
  });
});

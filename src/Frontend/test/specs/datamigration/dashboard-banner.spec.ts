import { expect } from "vitest";
import { screen, waitFor } from "@testing-library/vue";
import { test, describe } from "../../drivers/vitest/driver";
import * as precondition from "../../preconditions";
import { queryDashboardBanner } from "./questions/queryDashboardBanner";
import { migrationStatusAnswered } from "./questions/migrationStatusAnswered";
import { followBannerLink } from "./actions/followBannerLink";

describe("FEATURE: Data migration banner on the Dashboard", () => {
  describe("RULE: The banner says what the migration is doing", () => {
    test("EXAMPLE: A running copy shows how many categories are done", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());

      await driver.goTo("dashboard");

      await waitFor(() => {
        const banner = queryDashboardBanner();
        expect(banner?.title).toBe("Data migration in progress");
        expect(banner?.description).toBe("ServiceControl is copying data from RavenDB in the background. 3 of 4 categories done.");
        expect(banner?.severity).toBe("info");
        expect(banner?.isLiveRegion).toBe(true);
      });
    });

    test("EXAMPLE: No started category asks to start or abandon each one", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationNotStarted());

      await driver.goTo("dashboard");

      await waitFor(() => {
        const banner = queryDashboardBanner();
        expect(banner?.title).toBe("Data migration waiting to start");
        expect(banner?.description).toBe("4 of 4 background categories are not started. Start or abandon them on the Data migration page.");
        expect(banner?.severity).toBe("info");
      });
    });

    test("EXAMPLE: A paused category warns that RavenDB keeps deleting", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationPaused());

      await driver.goTo("dashboard");

      await waitFor(() => {
        const banner = queryDashboardBanner();
        expect(banner?.title).toBe("Data migration paused");
        expect(banner?.description).toBe("Archived and resolved failed messages is paused. RavenDB keeps deleting data older than its retention while a category is paused; whatever expires before the copy reaches it is not copied.");
        expect(banner?.severity).toBe("info");
      });
    });

    test("EXAMPLE: A migration being cancelled says so", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCancelling());

      await driver.goTo("dashboard");

      await waitFor(() => expect(queryDashboardBanner()?.title).toBe("Data migration is being cancelled"));
    });

    test("EXAMPLE: Failed categories are a warning that names them", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationFailedOptionalCategory());

      await driver.goTo("dashboard");

      await waitFor(() => {
        const banner = queryDashboardBanner();
        expect(banner?.title).toBe("Data migration needs attention");
        expect(banner?.severity).toBe("warning");
        expect(banner?.description).toBe("Event log and Archived and resolved failed messages are Failed. Retry or abandon them, or cancel the remaining migration.");
      });
    });

    test("EXAMPLE: A Failed category while another copies is a warning", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationFailedWhileCopying());

      await driver.goTo("dashboard");

      await waitFor(() => {
        const banner = queryDashboardBanner();
        expect(banner?.title).toBe("Data migration needs attention");
        expect(banner?.severity).toBe("warning");
        expect(banner?.description).toBe("Event log is Failed. Abandon it, or cancel the remaining migration. ServiceControl keeps copying the other categories in the background.");
      });
    });

    test("EXAMPLE: A finished migration asks to check the result and mark it complete", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationStatus(precondition.createMigrationStatusFor("finished-to-acknowledge")));

      await driver.goTo("dashboard");

      await waitFor(() => {
        const banner = queryDashboardBanner();
        expect(banner?.title).toBe("Data migration finished");
        expect(banner?.description).toBe("Check the result and mark the migration complete on the Data migration page.");
        expect(banner?.severity).toBe("info");
        expect(banner?.link).not.toBeNull();
      });
    });

    test("EXAMPLE: A copier that cannot reach RavenDB is a warning", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationSourceUnreachable());

      await driver.goTo("dashboard");

      await waitFor(() => {
        const banner = queryDashboardBanner();
        expect(banner?.title).toBe("Data migration cannot reach RavenDB");
        expect(banner?.description).toBe("The background copy stopped. Resume the category to try again, or cancel the remaining migration.");
        expect(banner?.severity).toBe("warning");
      });
    });
  });

  describe("RULE: The banner leads to the Data migration page", () => {
    test("EXAMPLE: Following the banner opens the page", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasDataMigrationCopying());

      await driver.goTo("dashboard");
      await followBannerLink();

      expect(await screen.findByRole("heading", { name: "Copying in the background" }, { timeout: 10000 })).toBeInTheDocument();
    });
  });

  describe("RULE: The banner hides when there is nothing to act on", () => {
    test.for([
      ["no migration", precondition.hasNoDataMigration()],
      ["an older ServiceControl", precondition.hasOlderServiceControlWithoutMigration()],
      ["a 403 from ServiceControl", precondition.hasDataMigrationForbidden()],
    ] as const)("EXAMPLE: %s shows no banner", async ([, migration], { driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(migration);
      const answered = migrationStatusAnswered();

      await driver.goTo("dashboard");
      await answered;

      expect(queryDashboardBanner()?.isShown).toBe(false);
    });
  });
});

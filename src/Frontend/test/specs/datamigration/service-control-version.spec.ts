import { expect, vi } from "vitest";
import { createOidcMock } from "../../mocks/oidc-client-mock";

vi.mock("oidc-client-ts", () => createOidcMock());

import { screen, waitFor } from "@testing-library/vue";
import { test, describe } from "../../drivers/vitest/driver";
import * as precondition from "../../preconditions";
import { queryDataMigrationMenuItem } from "./questions/queryDataMigrationMenuItem";
import { serviceControlVersionLoaded } from "./questions/serviceControlVersionLoaded";

describe("FEATURE: Data migration needs ServiceControl 7.1.0 or later", () => {
  describe("RULE: An older ServiceControl hides the migration even when it reports one", () => {
    test("EXAMPLE: ServiceControl 7.0.9 shows the minimum version and no menu item", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasServiceControlMainInstance("7.0.9"));
      await driver.setUp(precondition.hasDataMigrationCopying());

      await driver.goTo("data-migration");

      expect(await screen.findByText("Data migration requires ServiceControl 7.1.0 or later.")).toBeInTheDocument();
      expect(await queryDataMigrationMenuItem()).toBeNull();
    });
  });

  describe("RULE: ServiceControl 7.1.0 or later shows the migration", () => {
    test.for(["7.1.0-alpha.1", "8.0.0"])("EXAMPLE: ServiceControl %s shows the menu item", async (version, { driver }) => {
      await driver.setUp(precondition.serviceControlWithDataMigration);
      await driver.setUp(precondition.hasServiceControlMainInstance(version));
      await driver.setUp(precondition.hasDataMigrationCopying());

      await driver.goTo("dashboard");
      await serviceControlVersionLoaded(version);

      await waitFor(async () => expect((await queryDataMigrationMenuItem())?.state).toBe("Copying in the background."));
    });
  });
});

import * as precondition from ".";
import type { SetupFactoryOptions } from "../driver";
import { minimumSCVersionForDataMigration } from "@/components/datamigration/isDataMigrationSupported";

export const serviceControlWithDataMigration = async ({ driver }: SetupFactoryOptions) => {
  await driver.setUp(precondition.serviceControlWithMonitoring);
  await driver.setUp(precondition.hasServiceControlMainInstance(minimumSCVersionForDataMigration));
};

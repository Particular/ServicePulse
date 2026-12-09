import { useEnvironmentAndVersionsStore } from "@/stores/EnvironmentAndVersionsStore";

export const minimumSCVersionForDataMigration = "7.1.0";

export function useIsDataMigrationSupported() {
  return useEnvironmentAndVersionsStore().serviceControlIsGreaterThan(minimumSCVersionForDataMigration);
}

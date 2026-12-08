import { computed } from "vue";
import { useEnvironmentAndVersionsStore } from "@/stores/EnvironmentAndVersionsStore";

export const minimumSCVersionForDataMigration = "7.1.0";

export function useIsDataMigrationSupported() {
  return useEnvironmentAndVersionsStore().serviceControlIsGreaterThan(minimumSCVersionForDataMigration);
}

export function useIsServiceControlTooOldForDataMigration() {
  const environmentStore = useEnvironmentAndVersionsStore();
  const isSupported = useIsDataMigrationSupported();
  // An empty version has not loaded yet; the manifest and the 404 still detect an older ServiceControl
  return computed(() => environmentStore.environment.sc_version !== "" && !isSupported.value);
}

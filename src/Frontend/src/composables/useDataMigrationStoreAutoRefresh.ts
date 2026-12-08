import { watch } from "vue";
import { useStoreAutoRefresh } from "./useAutoRefresh";
import { idlePollIntervalMs, useDataMigrationStore } from "@/stores/DataMigrationStore";

const { autoRefresh, updateInterval } = useStoreAutoRefresh("dataMigration", useDataMigrationStore, idlePollIntervalMs);

export default function useDataMigrationStoreAutoRefresh() {
  const { store } = autoRefresh();
  watch(() => store.pollIntervalMs, updateInterval, { immediate: true });
  return { store };
}

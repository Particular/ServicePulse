import { useStoreAutoRefresh } from "./useAutoRefresh";
import { useDataMigrationStore } from "@/stores/DataMigrationStore";

const { autoRefresh, updateInterval: setPollInterval } = useStoreAutoRefresh("dataMigration", useDataMigrationStore, 5000);

// A timer treats 0 as "run now", so a stopped poll waits the longest delay setTimeout accepts
const stoppedIntervalMs = 2_147_483_647;

export function updateInterval(intervalMs: number) {
  setPollInterval(intervalMs > 0 ? intervalMs : stoppedIntervalMs);
}

export default autoRefresh;

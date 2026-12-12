import { useTimeoutsStore } from "@/stores/TimeoutsStore";
import { useStoreAutoRefresh } from "./useAutoRefresh";

// Refreshes the overdue count that drives the menu badge.
export default useStoreAutoRefresh("timeouts", useTimeoutsStore, 5000).autoRefresh;

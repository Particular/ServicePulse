import { acceptHMRUpdate, defineStore } from "pinia";
import { ref } from "vue";
import serviceControlClient from "@/components/serviceControlClient";
import { HttpError } from "@/utils/HttpError";
import type { TimeoutFilters, TimeoutGroup, TimeoutGroupBy, TimeoutItem, TimeoutListStatus, TimeoutProtocols } from "@/resources/Timeout";

export const timeoutProtocolName = "saga-timeouts";
export const timeoutsPerPage = 20;

type RawGroup = { name?: string; key?: string; endpointName?: string; sagaType?: string; count?: number };

export function normalizeGroups(data: unknown): TimeoutGroup[] {
  if (!Array.isArray(data)) return [];
  return (data as RawGroup[])
    .map((g) => ({ name: g.name ?? g.key ?? g.endpointName ?? g.sagaType ?? "", count: g.count ?? 0 }))
    .filter((g) => g.name !== "")
    .sort((a, b) => a.name.localeCompare(b.name));
}

export const useTimeoutsStore = defineStore("TimeoutsStore", () => {
  // undefined until the protocol check has completed; the component is active only when it reports saga-timeouts.
  const protocolSupported = ref<boolean | undefined>(undefined);
  const overdueCount = ref(0);

  const status = ref<TimeoutListStatus>("pending");
  const filters = ref<TimeoutFilters>({ endpoint: "", sagaType: "", timeoutType: "" });
  const pageNumber = ref(1);
  const items = ref<TimeoutItem[]>([]);
  const totalCount = ref(0);
  const loading = ref(false);
  const failedToLoad = ref(false);
  const tabCounts = ref<Record<TimeoutListStatus, number | undefined>>({ pending: undefined, overdue: undefined, failed: undefined, all: undefined });
  const groupBy = ref<TimeoutGroupBy | "none">("none");
  const endpointGroups = ref<TimeoutGroup[]>([]);
  const sagaTypeGroups = ref<TimeoutGroup[]>([]);

  let protocolRequest: Promise<void> | undefined;

  function ensureProtocol() {
    return (protocolRequest ??= loadProtocol());
  }

  async function loadProtocol() {
    try {
      const [, data] = await serviceControlClient.fetchTypedFromServiceControl<TimeoutProtocols>("timeouts/protocol");
      protocolSupported.value = !!data?.protocols?.some((p) => p.name === timeoutProtocolName && p.versions?.some((v) => v.startsWith("1.")));
    } catch (e) {
      // 404 means the component is not active, which is the normal state without saga timeouts.
      // Other errors leave the check retryable.
      if (!(e instanceof HttpError) || e.status !== 404) {
        protocolRequest = undefined;
        protocolSupported.value = undefined;
        return;
      }
      protocolSupported.value = false;
    }
  }

  function buildQuery(listStatus: TimeoutListStatus, page: number, perPage: number) {
    const params = new URLSearchParams({ status: listStatus, page: String(page), perPage: String(perPage) });
    if (filters.value.endpoint) params.set("endpoint", filters.value.endpoint);
    if (filters.value.sagaType) params.set("sagaType", filters.value.sagaType);
    if (filters.value.timeoutType) params.set("timeoutType", filters.value.timeoutType);
    return params.toString();
  }

  async function fetchCount(listStatus: TimeoutListStatus, applyFilters: boolean) {
    const query = applyFilters ? buildQuery(listStatus, 1, 1) : `status=${listStatus}&page=1&perPage=1`;
    const [response] = await serviceControlClient.fetchTypedFromServiceControl<TimeoutItem[]>(`timeouts?${query}`);
    return parseInt(response.headers.get("Total-Count") ?? "0");
  }

  // Drives the menu badge: the overdue count is not affected by the overview filters.
  async function refreshOverdueCount() {
    await ensureProtocol();
    if (!protocolSupported.value) return;
    try {
      overdueCount.value = await fetchCount("overdue", false);
    } catch {
      // The badge keeps its last value when a refresh fails.
    }
  }

  // Tracks the latest list request so a slow earlier response cannot overwrite a newer one.
  let listRequest = 0;

  async function refreshList() {
    const request = ++listRequest;
    loading.value = items.value.length === 0;
    try {
      const [response, data] = await serviceControlClient.fetchTypedFromServiceControl<TimeoutItem[]>(`timeouts?${buildQuery(status.value, pageNumber.value, timeoutsPerPage)}`);
      if (request !== listRequest) return;
      items.value = data;
      totalCount.value = parseInt(response.headers.get("Total-Count") ?? "0");
      failedToLoad.value = false;
    } catch {
      if (request !== listRequest) return;
      failedToLoad.value = true;
    } finally {
      if (request === listRequest) loading.value = false;
    }
  }

  async function refreshTabCounts() {
    const statuses: TimeoutListStatus[] = ["pending", "overdue", "failed", "all"];
    await Promise.all(
      statuses.map(async (s) => {
        try {
          tabCounts.value[s] = await fetchCount(s, true);
        } catch {
          // Leave the previous count in place.
        }
      })
    );
    overdueCount.value = tabCounts.value.overdue ?? overdueCount.value;
  }

  async function refreshGroups() {
    const load = async (by: TimeoutGroupBy) => {
      try {
        const [, data] = await serviceControlClient.fetchTypedFromServiceControl<unknown>(`timeouts/groups?by=${by}`);
        return normalizeGroups(data);
      } catch {
        return undefined;
      }
    };
    const [endpoints, sagaTypes] = await Promise.all([load("endpoint"), load("sagaType")]);
    if (endpoints) endpointGroups.value = endpoints;
    if (sagaTypes) sagaTypeGroups.value = sagaTypes;
  }

  async function refreshOverview() {
    await ensureProtocol();
    if (!protocolSupported.value) return;
    await Promise.all([refreshList(), refreshTabCounts(), refreshGroups()]);
  }

  function setStatus(newStatus: TimeoutListStatus) {
    status.value = newStatus;
    pageNumber.value = 1;
    return refreshList();
  }

  function setFilters(newFilters: Partial<TimeoutFilters>) {
    filters.value = { ...filters.value, ...newFilters };
    pageNumber.value = 1;
    return Promise.all([refreshList(), refreshTabCounts()]);
  }

  function setPage(page: number) {
    pageNumber.value = page;
    return refreshList();
  }

  return {
    protocolSupported,
    overdueCount,
    status,
    filters,
    pageNumber,
    items,
    totalCount,
    loading,
    failedToLoad,
    tabCounts,
    groupBy,
    endpointGroups,
    sagaTypeGroups,
    ensureProtocol,
    refresh: refreshOverdueCount,
    refreshOverdueCount,
    refreshList,
    refreshTabCounts,
    refreshGroups,
    refreshOverview,
    setStatus,
    setFilters,
    setPage,
  };
});

if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(useTimeoutsStore, import.meta.hot));
}

export type TimeoutsStore = ReturnType<typeof useTimeoutsStore>;
